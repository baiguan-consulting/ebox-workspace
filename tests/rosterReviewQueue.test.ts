import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceContext, type Workspace } from "../src/context";
import { rosterQueue, rosterQueueEntries } from "../src/documentQueue";
import {
  requestRosterReview,
  resolveRosterReviewTarget,
  type RosterReviewTarget,
} from "../src/rosterQueueNavigation";
import {
  RosterReviewQueue,
  RosterReviewQueueList,
} from "../src/RosterReviewQueue";
import ImportWizard from "../src/ImportWizard";
import type { SavedImport } from "../src/onboardingRules";
import { createFlow, type Role } from "../src/workflow";

function saved(id = "a", processedLines: number[] = []): SavedImport {
  const rows = Array.from({ length: 3 }, () => [
    "SECRET_ID",
    "SECRET_NAME",
    "it",
    "it",
    "2000-01-01",
    "2026-12-04",
  ]);
  return {
    id,
    version: 2,
    source: "NAME_SAME.csv",
    headers: ["id", "name", "department", "job", "birth", "joined"],
    rows,
    originalRows: rows.map((r) => [...r]),
    mapping: { id: 0, name: 1, department: 2, job: 3, birth: 4, joined: 5 },
    audit: [
      {
        line: 2,
        field: "name",
        before: "SECRET_BEFORE",
        after: "SECRET_AFTER",
        reason: "SECRET_REASON",
      },
    ],
    processedLines,
    batchId: id === "b" ? "ONB-TEST" : undefined,
  };
}
const records = () => [saved(), saved("b", [2]), saved("done", [2, 3, 4])];
const target = (id = "a", role: Role = "hr"): RosterReviewTarget => ({
  id,
  role,
  version: 2,
  request: 1,
});
test("W1.3 entries exactly match original saved-review and remaining-row counts", () => {
  const list = rosterQueueEntries("hr", records(), false)!;
  assert.equal(list.length, 2);
  assert.deepEqual(rosterQueue("hr", records(), false), {
    reviews: 2,
    rows: 5,
  });
  assert.equal(
    list.reduce((s, r) => s + r.remaining, 0),
    5,
  );
});
test("W1.3 projection omits complete records without guessing issue validity", () => {
  const list = rosterQueueEntries("hr", records(), false)!;
  assert.deepEqual(
    list.map((r) => r.id),
    ["a", "b"],
  );
  assert.equal(list[1].processed, 1);
  assert.equal(list[1].total, 3);
  assert.equal(list[1].batchId, "ONB-TEST");
});
test("W1.3 same source names remain separate by complete record IDs", () => {
  const list = rosterQueueEntries("hr", records(), false)!;
  assert.equal(list[0].source, list[1].source);
  assert.notEqual(list[0].id, list[1].id);
  assert.equal(
    resolveRosterReviewTarget("hr", records(), false, target("b"))!.id,
    "b",
  );
});
test("W1.3 returned metadata excludes raw rows and audits without mutation", () => {
  const r = records(),
    before = JSON.stringify(r),
    list = rosterQueueEntries("hr", r, false)!;
  assert.deepEqual(Object.keys(list[0]).sort(), [
    "batchId",
    "id",
    "processed",
    "remaining",
    "source",
    "total",
    "version",
  ]);
  assert.doesNotMatch(JSON.stringify(list), /SECRET_/);
  list[0].source = "changed";
  assert.equal(JSON.stringify(r), before);
});
for (const role of ["manager", "successor", "employee", "admin" as Role])
  test(`W1.3 ${role} does not enumerate or resolve injected review records`, () => {
    const r = new Proxy([] as SavedImport[], {
      get() {
        throw Error("records accessed");
      },
    });
    assert.equal(rosterQueueEntries(role, r, false), null);
    assert.equal(
      resolveRosterReviewTarget(role, r, false, target("a", role)),
      null,
    );
  });
test("W1.3 failed or unknown health hides records before reading them", () => {
  const r = new Proxy([] as SavedImport[], {
    get() {
      throw Error("records accessed");
    },
  });
  for (const health of [true, undefined as unknown as boolean]) {
    assert.equal(rosterQueueEntries("hr", r, health), null);
    assert.equal(resolveRosterReviewTarget("hr", r, health, target()), null);
  }
});
test("W1.3 healthy empty imports return an empty list rather than failure", () => {
  assert.deepEqual(rosterQueueEntries("hr", undefined, false), []);
  assert.deepEqual(rosterQueueEntries("hr", [], false), []);
  assert.equal(rosterQueueEntries("hr", [], true), null);
});
test("W1.3 destination returns the original exact saved version, not a copy", () => {
  const r = records();
  assert.equal(resolveRosterReviewTarget("hr", r, false, target()), r[0]);
});
test("W1.3 missing, complete or changed-version destinations never fall back", () => {
  for (const id of ["missing", "done"])
    assert.equal(
      resolveRosterReviewTarget("hr", records(), false, target(id)),
      null,
    );
  assert.equal(
    resolveRosterReviewTarget("hr", records(), false, {
      ...target(),
      version: 1,
    }),
    null,
  );
  const r = records();
  r[0].processedLines = [2, 3, 4];
  assert.equal(resolveRosterReviewTarget("hr", r, false, target()), null);
});
test("W1.3 role binding and invalid request counters fail closed", () => {
  assert.equal(
    resolveRosterReviewTarget("hr", records(), false, target("a", "manager")),
    null,
  );
  for (const request of [
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
  ])
    assert.equal(
      resolveRosterReviewTarget("hr", records(), false, {
        ...target(),
        request,
      }),
      null,
    );
});
test("W1.3 denied, unhealthy, complete and stale requests never confirm", () => {
  let n = 0;
  const confirm = () => {
      n++;
      return true;
    },
    apply = () => n++;
  for (const role of ["manager", "successor", "employee", "admin" as Role])
    assert.equal(
      requestRosterReview(role, records(), false, "a", 2, confirm, apply),
      false,
    );
  for (const [id, version, failed] of [
    ["a", 2, true],
    ["done", 2, false],
    ["missing", 2, false],
    ["a", 1, false],
  ] as const)
    assert.equal(
      requestRosterReview("hr", records(), failed, id, version, confirm, apply),
      false,
    );
  assert.equal(n, 0);
});
test("W1.3 malformed IDs and versions never prompt or apply", () => {
  let n = 0;
  const f = () => {
    n++;
    return true;
  };
  for (const id of [
    "",
    " ",
    " a",
    "a ",
    "x".repeat(161),
    null as unknown as string,
  ])
    assert.equal(
      requestRosterReview("hr", records(), false, id, 2, f, f),
      false,
    );
  for (const version of [0, -1, 1.5, NaN, Infinity])
    assert.equal(
      requestRosterReview("hr", records(), false, "a", version, f, f),
      false,
    );
  assert.equal(n, 0);
});
test("W1.3 cancelled request preserves original UI and applies nothing", () => {
  const calls: string[] = [];
  assert.equal(
    requestRosterReview(
      "hr",
      records(),
      false,
      "a",
      2,
      () => {
        calls.push("confirm");
        return false;
      },
      () => calls.push("apply"),
    ),
    false,
  );
  assert.deepEqual(calls, ["confirm"]);
});
test("W1.3 accepted request confirms once and passes ID/version metadata only", () => {
  const calls: unknown[] = [];
  assert.equal(
    requestRosterReview(
      "hr",
      records(),
      false,
      "a",
      2,
      () => {
        calls.push("confirm");
        return true;
      },
      (r) => calls.push(r),
    ),
    true,
  );
  assert.deepEqual(calls, ["confirm", { id: "a", version: 2 }]);
});
function render(
  role: Role = "hr",
  closed = false,
  vi = false,
  failed: boolean | undefined = false,
  connected = true,
) {
  const flow = createFlow();
  flow.imports = records();
  return renderToStaticMarkup(
    createElement(
      WorkspaceContext.Provider,
      {
        value: {
          role,
          flow,
          flowReadFailed: failed,
          t: (zh: string, vn: string) => (vi ? vn : zh),
          openRosterReview: connected
            ? () => {
                throw Error("SSR navigate");
              }
            : undefined,
        } as Workspace,
      },
      createElement(closed ? RosterReviewQueue : RosterReviewQueueList),
    ),
  );
}
test("W1.3 closed details mount no source names, record rows or row actions", () => {
  const html = render("hr", true);
  assert.match(html, /查看名单审核续办明细/);
  assert.doesNotMatch(html, /NAME_|ONB-TEST|<li|<button/);
});
test("W1.3 HR details contain original names/IDs/counts but no row-level data", () => {
  const html = render();
  assert.equal((html.match(/<li/g) ?? []).length, 2);
  assert.match(html, /NAME_SAME.csv/);
  assert.match(html, /ONB-TEST/);
  assert.match(html, /已处理 1 \/ 3/);
  assert.doesNotMatch(html, /SECRET_|<input|<textarea|<form/);
});
test("W1.3 other identities and unhealthy views render no detail markup", () => {
  for (const role of ["manager", "successor", "employee"] as const)
    assert.equal(render(role), "");
  assert.equal(render("hr", false, false, true), "");
  const flow = createFlow();
  assert.equal(
    renderToStaticMarkup(
      createElement(
        WorkspaceContext.Provider,
        { value: { role: "hr", flow, t: (s: string) => s } as Workspace },
        createElement(RosterReviewQueueList),
      ),
    ),
    "",
  );
});
test("W1.3 absent callback disables all detail actions", () => {
  assert.equal(
    (render("hr", false, false, false, false).match(/disabled=""/g) ?? [])
      .length,
    2,
  );
});
test("W1.3 Vietnamese details state row-count and local-review boundaries", () => {
  const html = render("hr", false, true);
  for (const text of [
    "Mở đợt đã lưu",
    "Đợt kiểm tra",
    "không phải số người có thể thêm",
    "không hiện mã",
  ])
    assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /打开原保存记录/);
});
test("W1.3 original wizard denies roles and unknown health before reading flow", () => {
  for (const role of ["manager", "successor", "employee", "hr"] as const) {
    const workspace = {
      role,
      flowReadFailed: role === "hr" ? undefined : false,
      get flow() {
        throw Error("flow read");
      },
    } as Workspace;
    assert.equal(
      renderToStaticMarkup(
        createElement(
          WorkspaceContext.Provider,
          { value: workspace },
          createElement(ImportWizard, {
            close: () => {
              throw Error("close");
            },
          }),
        ),
      ),
      "",
    );
  }
});
test("W1.3 UI target consumes once through original resume, no new domain writes", () => {
  const wizard = readFileSync("src/ImportWizard.tsx", "utf8"),
    app = readFileSync("src/App.tsx", "utf8");
  assert.match(wizard, /consumedTarget.current === rosterReviewTarget.request/);
  assert.match(wizard, /resolveRosterReviewTarget\(/);
  assert.match(wizard, /resume\(record\)/);
  assert.match(wizard, /\[targetFocus\]/);
  assert.match(wizard, /setAck\(false\)/);
  assert.match(app, /setImportOpenState\(value\)/);
  assert.ok(
    (app.match(/setRosterReviewTarget\(undefined\)/g) ?? []).length >= 5,
  );
  const source =
    readFileSync("src/rosterQueueNavigation.ts", "utf8") +
    readFileSync("src/RosterReviewQueue.tsx", "utf8");
  assert.doesNotMatch(
    source,
    /localStorage|indexedDB|\.act\(|commitImport|saveImport|resetWorkspace|setEmployees/,
  );
});
