import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceContext, type Workspace } from "../src/context";
import {
  knowledgeQueue,
  knowledgeSourceEntries,
  type KnowledgeQueueReader,
} from "../src/documentQueue";
import {
  requestKnowledgeSourceNavigation,
  resolveKnowledgeSourceTarget,
  type KnowledgeSourceTarget,
} from "../src/knowledgeSourceNavigation";
import {
  KnowledgeSourceQueue,
  KnowledgeSourceQueueList,
} from "../src/KnowledgeSourceQueue";
import type { Asset, Revision } from "../src/knowledge";
import type { Role } from "../src/workflow";

function asset(id: string, creator: Asset["creator"] = "hr"): Asset {
  return {
    id,
    creator,
    name: `NAME_${id}.txt`,
    kind: "txt",
    at: "2026-12-04T00:00:00Z",
    text: "SECRET_BODY",
    hash: "SECRET_HASH",
  };
}
function reader(): KnowledgeQueueReader {
  return {
    status: "ready",
    busy: false,
    day: "2026-12-04",
    articles: [],
    assets: [
      asset("hr-a"),
      asset("hr-b"),
      asset("manager-a", "manager"),
      { ...asset("rejected"), rejected: "SECRET_REASON" },
      asset("used"),
    ],
    revisions: [
      {
        id: "r",
        sourceIds: ["used"],
        status: "superseded",
        author: "hr",
        articleId: "a",
        number: 1,
      } as Revision,
    ],
  };
}
const target = (
  assetId = "hr-a",
  role: Role = "hr",
): KnowledgeSourceTarget => ({ role, assetId, request: 1 });
for (const role of ["hr", "manager"] as const)
  test(`W1.2 ${role} source details exactly match original intake count`, () => {
    const s = reader(),
      entries = knowledgeSourceEntries(role, s)!;
    assert.equal(entries.length, role === "hr" ? 2 : 1);
    assert.equal(entries.length, knowledgeQueue(role, s)!.intake);
    assert.equal(
      entries.some((a) => a.id === "rejected" || a.id === "used"),
      false,
    );
  });
test("W1.2 every linked revision state excludes an original from intake", () => {
  for (const status of [
    "draft",
    "review",
    "published",
    "superseded",
  ] as const) {
    const s = reader();
    s.revisions[0].status = status;
    assert.equal(
      knowledgeSourceEntries("hr", s)!.some((a) => a.id === "used"),
      false,
    );
  }
});
test("W1.2 source projection is a new metadata-only value without mutation", () => {
  const s = reader(),
    before = JSON.stringify(s),
    list = knowledgeSourceEntries("hr", s)!;
  assert.deepEqual(Object.keys(list[0]).sort(), ["at", "id", "kind", "name"]);
  assert.doesNotMatch(JSON.stringify(list), /SECRET_/);
  list[0].name = "CHANGED";
  assert.equal(JSON.stringify(s), before);
});
for (const role of ["successor", "employee", "admin" as Role])
  test(`W1.2 ${role} never enumerates or resolves raw source getters`, () => {
    const s = {
      get status() {
        throw Error("status accessed");
      },
      get busy() {
        throw Error("busy accessed");
      },
    } as KnowledgeQueueReader;
    assert.equal(knowledgeSourceEntries(role, s), null);
    assert.equal(
      resolveKnowledgeSourceTarget(role, s, target("hr-a", role)),
      null,
    );
  });
test("W1.2 loading and blocked readers hide cached source metadata", () => {
  assert.equal(knowledgeSourceEntries("hr", null), null);
  for (const status of ["loading", "blocked"] as const) {
    const s = {
      status,
      get assets() {
        throw Error("stale asset read");
      },
    } as KnowledgeQueueReader;
    assert.equal(knowledgeSourceEntries("hr", s), null);
  }
});
test("W1.2 ready empty differs from read failure", () => {
  assert.deepEqual(
    knowledgeSourceEntries("hr", { ...reader(), assets: [] }),
    [],
  );
  assert.equal(
    knowledgeSourceEntries("hr", { ...reader(), status: "blocked" }),
    null,
  );
});
test("W1.2 resolver opens only the exact presently owned pending original", () => {
  assert.equal(
    resolveKnowledgeSourceTarget("hr", reader(), target())!.id,
    "hr-a",
  );
  assert.equal(
    resolveKnowledgeSourceTarget(
      "manager",
      reader(),
      target("manager-a", "manager"),
    )!.id,
    "manager-a",
  );
  for (const id of ["missing", "used", "rejected", "manager-a"])
    assert.equal(
      resolveKnowledgeSourceTarget("hr", reader(), target(id)),
      null,
    );
});
test("W1.2 changed creator, rejection and newly linked source invalidate targets", () => {
  const s = reader();
  s.assets[0].creator = "manager";
  assert.equal(resolveKnowledgeSourceTarget("hr", s, target()), null);
  s.assets[0].creator = "hr";
  s.assets[0].rejected = "rejected";
  assert.equal(resolveKnowledgeSourceTarget("hr", s, target()), null);
  delete s.assets[0].rejected;
  s.revisions[0].sourceIds.push("hr-a");
  assert.equal(resolveKnowledgeSourceTarget("hr", s, target()), null);
});
test("W1.2 role binding, non-ready and busy fail closed at destination", () => {
  assert.equal(
    resolveKnowledgeSourceTarget("manager", reader(), target()),
    null,
  );
  assert.equal(resolveKnowledgeSourceTarget("hr", null, target()), null);
  for (const status of ["loading", "blocked"] as const)
    assert.equal(
      resolveKnowledgeSourceTarget("hr", { ...reader(), status }, target()),
      null,
    );
  assert.equal(
    resolveKnowledgeSourceTarget("hr", { ...reader(), busy: true }, target()),
    null,
  );
});
test("W1.2 invalid transient requests do not resolve", () => {
  for (const request of [
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
  ])
    assert.equal(
      resolveKnowledgeSourceTarget("hr", reader(), { ...target(), request }),
      null,
    );
});
test("W1.2 navigation rejects role and unhealthy business before confirmation", () => {
  let n = 0;
  const f = () => {
    n++;
    return true;
  };
  for (const role of ["employee", "successor", "admin" as Role])
    assert.equal(
      requestKnowledgeSourceNavigation(role, "hr-a", false, f, f),
      false,
    );
  assert.equal(
    requestKnowledgeSourceNavigation("hr", "hr-a", true, f, f),
    false,
  );
  assert.equal(n, 0);
});
test("W1.2 navigation rejects malformed IDs before confirmation", () => {
  let n = 0;
  for (const id of [
    "",
    " ",
    " hr-a",
    "hr-a ",
    "x".repeat(161),
    null as unknown as string,
  ])
    assert.equal(
      requestKnowledgeSourceNavigation(
        "hr",
        id,
        false,
        () => {
          n++;
          return true;
        },
        () => n++,
      ),
      false,
    );
  assert.equal(n, 0);
});
test("W1.2 cancelled navigation applies no selection or purpose", () => {
  const calls: string[] = [];
  assert.equal(
    requestKnowledgeSourceNavigation(
      "hr",
      "hr-a",
      false,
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
test("W1.2 accepted navigation confirms once and passes only original ID", () => {
  const calls: string[] = [];
  assert.equal(
    requestKnowledgeSourceNavigation(
      "hr",
      "hr-a",
      false,
      () => {
        calls.push("confirm");
        return true;
      },
      (id) => calls.push(id),
    ),
    true,
  );
  assert.deepEqual(calls, ["confirm", "hr-a"]);
});
function render(
  role: Role = "hr",
  vi = false,
  busy = false,
  connected = true,
  closed = false,
  status: KnowledgeQueueReader["status"] = "ready",
) {
  const s = { ...reader(), busy, status };
  return renderToStaticMarkup(
    createElement(
      WorkspaceContext.Provider,
      {
        value: {
          role,
          t: (zh: string, vn: string) => (vi ? vn : zh),
          openKnowledgeSource: connected
            ? () => {
                throw Error("SSR must not navigate");
              }
            : undefined,
        } as Workspace,
      },
      createElement(closed ? KnowledgeSourceQueue : KnowledgeSourceQueueList, {
        reader: s,
      }),
    ),
  );
}
test("W1.2 collapsed source details lazily mount no source names or rows", () => {
  const html = render("hr", false, false, true, true);
  assert.match(html, /查看原资料待整理明细/);
  assert.doesNotMatch(html, /NAME_|<li|<button/);
});
test("W1.2 HR details expose own unprocessed names but no body/hash/reasons", () => {
  const html = render();
  assert.equal((html.match(/<li/g) ?? []).length, 2);
  assert.match(html, /NAME_hr-a.txt/);
  assert.match(html, /资料编号/);
  assert.doesNotMatch(
    html,
    /NAME_manager|NAME_used|NAME_rejected|SECRET_|<input|<textarea|<form/,
  );
});
test("W1.2 manager source list never discloses other authors even for review", () => {
  const html = render("manager");
  assert.equal((html.match(/<li/g) ?? []).length, 1);
  assert.match(html, /NAME_manager-a/);
  assert.doesNotMatch(html, /NAME_hr|NAME_used|NAME_rejected/);
});
test("W1.2 denied and failed detail components render nothing", () => {
  for (const role of ["employee", "successor"] as const)
    assert.equal(render(role), "");
  for (const status of ["loading", "blocked"] as const)
    assert.equal(render("hr", false, false, true, false, status), "");
});
test("W1.2 busy or unconnected source list disables every row action", () => {
  assert.equal(
    (render("hr", false, true).match(/disabled=""/g) ?? []).length,
    2,
  );
  assert.equal(
    (render("hr", false, false, false).match(/disabled=""/g) ?? []).length,
    2,
  );
});
test("W1.2 Vietnamese source list distinguishes explicit purpose from automation", () => {
  const html = render("hr", true);
  for (const text of [
    "Mã nguồn",
    "Mở nguồn",
    "tri thức công ty",
    "không tự biên soạn",
    "không nhập dữ liệu cá nhân thật",
  ])
    assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /打开原资料/);
});
test("W1.2 UI integration consumes once, resets routing context and uses no new stores", () => {
  const router = readFileSync("src/FileIntakeRouter.tsx", "utf8"),
    panel = readFileSync("src/KnowledgePanel.tsx", "utf8"),
    app = readFileSync("src/App.tsx", "utf8");
  assert.match(
    router,
    /resolveKnowledgeSourceTarget\(\s*role,\s*knowledge,\s*knowledgeSourceTarget/,
  );
  assert.match(
    router,
    /consumedSource.current === knowledgeSourceTarget.request/,
  );
  assert.match(router, /setSourceRequest\(undefined\)/);
  assert.match(panel, /sourceTarget.request === consumedSource.current/);
  assert.match(panel, /\[sourceFocus\]/);
  assert.ok(
    (app.match(/setKnowledgeSourceTarget\(undefined\)/g) ?? []).length >= 5,
  );
  const fresh =
    readFileSync("src/knowledgeSourceNavigation.ts", "utf8") +
    readFileSync("src/KnowledgeSourceQueue.tsx", "utf8");
  assert.doesNotMatch(
    fresh,
    /localStorage|indexedDB|runKnowledge|\.act\(|setEmployees|resetWorkspace/,
  );
});
