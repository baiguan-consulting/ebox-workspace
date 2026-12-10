import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceContext, type Workspace } from "../src/context";
import {
  knowledgeQueue,
  knowledgeVersionEntries,
  type KnowledgeQueueReader,
} from "../src/documentQueue";
import {
  requestKnowledgeVersionNavigation,
  resolveKnowledgeQueueTarget,
  type KnowledgeVersionTarget,
} from "../src/knowledgeQueueNavigation";
import {
  KnowledgeVersionQueue,
  KnowledgeVersionQueueList,
} from "../src/KnowledgeVersionQueue";
import type { Revision } from "../src/knowledge";
import type { Role } from "../src/workflow";

function r(
  id: string,
  author: Revision["author"],
  status: Revision["status"],
  end = "",
): Revision {
  return {
    id,
    articleId: id,
    number: 1,
    title: `TITLE_${id}`,
    author,
    status,
    end,
    start: "2026-12-01",
    body: "SECRET_BODY",
    tags: "SECRET_TAGS",
    category: "welfare",
    audience: "all",
    sourceIds: ["SECRET_ASSET"],
    sourceLabel: "SECRET_SOURCE",
    sourceLocation: "SECRET_LOCATION",
    sourcesConfirmed: true,
    reason: "SECRET_REASON",
  };
}
function reader(): KnowledgeQueueReader {
  const revisions = [
    r("hr-draft", "hr", "draft"),
    r("hr-review", "hr", "review"),
    r("hr-expired", "hr", "published", "2026-12-03"),
    r("hr-followed", "hr", "published", "2026-12-03"),
    { ...r("hr-follow-up", "hr", "draft"), articleId: "hr-followed" },
    r("hr-withdrawn", "hr", "published"),
    r("hr-effective", "hr", "published"),
    {
      ...r("hr-old", "hr", "superseded", "2026-12-02"),
      articleId: "hr-expired",
    },
    r("manager-draft", "manager", "draft"),
    r("manager-review", "manager", "review"),
    r("manager-expired", "manager", "published", "2026-12-03"),
  ];
  return {
    status: "ready",
    busy: false,
    day: "2026-12-04",
    assets: [],
    revisions,
    articles: revisions
      .filter((v) => v.id === v.articleId)
      .map((v) => ({
        id: v.articleId,
        owner: v.author,
        current: v.status === "published" ? v.id : undefined,
        withdrawn: v.id === "hr-withdrawn",
      })),
  };
}
for (const role of ["hr", "manager"] as const)
  test(`W1.1 ${role} detail membership exactly matches aggregate version counts`, () => {
    const s = reader(),
      count = knowledgeQueue(role, s)!;
    const entries = knowledgeVersionEntries(role, s)!;
    for (const [stage, key] of [
      ["draft", "drafts"],
      ["review", "review"],
      ["submitted", "submitted"],
      ["maintenance", "maintenance"],
    ] as const)
      assert.equal(entries.filter((e) => e.stage === stage).length, count[key]);
    assert.equal(entries.length, role === "hr" ? 5 : 4);
  });
test("W1.1 independent review and submitted entries never imply self review", () => {
  const hr = knowledgeVersionEntries("hr", reader())!,
    manager = knowledgeVersionEntries("manager", reader())!;
  assert.equal(hr.find((e) => e.id === "hr-review")!.stage, "submitted");
  assert.equal(manager.find((e) => e.id === "hr-review")!.stage, "review");
  assert.equal(
    manager.find((e) => e.id === "manager-review")!.stage,
    "submitted",
  );
  assert.equal(
    hr.some((e) => e.id.startsWith("manager")),
    false,
  );
});
test("W1.1 details exclude old, effective and already-followed current versions", () => {
  const ids = knowledgeVersionEntries("hr", reader())!.map((e) => e.id);
  for (const id of ["hr-old", "hr-effective", "hr-followed"])
    assert.equal(ids.includes(id), false);
  assert.ok(
    ids.includes("hr-expired") &&
      ids.includes("hr-withdrawn") &&
      ids.includes("hr-follow-up"),
  );
});
test("W1.1 projection returns only safe identity metadata and never mutates inputs", () => {
  const s = reader(),
    before = JSON.stringify(s),
    entries = knowledgeVersionEntries("hr", s)!;
  assert.equal(JSON.stringify(s), before);
  assert.deepEqual(Object.keys(entries[0]).sort(), [
    "articleId",
    "id",
    "number",
    "stage",
    "title",
  ]);
  assert.doesNotMatch(JSON.stringify(entries), /SECRET_/);
});
for (const role of ["successor", "employee", "admin" as Role])
  test(`W1.1 ${role} cannot enumerate or resolve injected queue data`, () => {
    const forbidden = {
      get status() {
        throw Error("status read");
      },
      get busy() {
        throw Error("busy read");
      },
    } as KnowledgeQueueReader;
    assert.equal(knowledgeVersionEntries(role, forbidden), null);
    assert.equal(
      resolveKnowledgeQueueTarget(role, forbidden, {
        role,
        revisionId: "hr-draft",
        request: 1,
      }),
      null,
    );
  });
test("W1.1 loading or failed projections do not enumerate stale titles", () => {
  assert.equal(knowledgeVersionEntries("hr", null), null);
  for (const status of ["loading", "blocked"] as const)
    assert.equal(
      knowledgeVersionEntries("hr", {
        status,
        get revisions() {
          throw Error("stale read");
        },
      } as KnowledgeQueueReader),
      null,
    );
});
function target(
  revisionId = "hr-draft",
  role: Role = "hr",
): KnowledgeVersionTarget {
  return { revisionId, role, request: 1 };
}
test("W1.1 destination resolves only a presently permitted original version", () => {
  assert.equal(
    resolveKnowledgeQueueTarget("hr", reader(), target())!.id,
    "hr-draft",
  );
  assert.equal(
    resolveKnowledgeQueueTarget(
      "manager",
      reader(),
      target("hr-review", "manager"),
    )!.stage,
    "review",
  );
  assert.equal(
    resolveKnowledgeQueueTarget("hr", reader(), target("manager-draft")),
    null,
  );
});
test("W1.1 stale, missing and orphaned destinations do not fall back to another version", () => {
  const s = reader();
  for (const id of ["missing", "hr-old", "hr-effective", "hr-followed"])
    assert.equal(resolveKnowledgeQueueTarget("hr", s, target(id)), null);
  s.articles = s.articles.filter((a) => a.id !== "hr-draft");
  assert.equal(resolveKnowledgeQueueTarget("hr", s, target()), null);
});
test("W1.1 changed ownership, role, read status or busy state fails closed at destination", () => {
  const s = reader();
  assert.equal(resolveKnowledgeQueueTarget("manager", s, target()), null);
  for (const status of ["loading", "blocked"] as const)
    assert.equal(
      resolveKnowledgeQueueTarget("hr", { ...s, status }, target()),
      null,
    );
  assert.equal(
    resolveKnowledgeQueueTarget("hr", { ...s, busy: true }, target()),
    null,
  );
  s.revisions.find((v) => v.id === "hr-draft")!.author = "manager";
  assert.equal(resolveKnowledgeQueueTarget("hr", s, target()), null);
});
test("W1.1 invalid request counters do not resolve", () => {
  for (const request of [0, -1, NaN, Infinity, 1.5])
    assert.equal(
      resolveKnowledgeQueueTarget("hr", reader(), { ...target(), request }),
      null,
    );
});
test("W1.1 denied navigation and corrupt business state never confirm or apply", () => {
  let calls = 0;
  const f = () => {
    calls++;
    return true;
  };
  for (const role of ["successor", "employee", "admin" as Role])
    assert.equal(
      requestKnowledgeVersionNavigation(role, "hr-draft", false, f, f),
      false,
    );
  assert.equal(
    requestKnowledgeVersionNavigation("hr", "hr-draft", true, f, f),
    false,
  );
  assert.equal(calls, 0);
});
test("W1.1 invalid ID navigation is rejected before confirmation", () => {
  let calls = 0;
  for (const id of [
    "",
    " ",
    " hr-draft",
    "hr-draft ",
    "x".repeat(161),
    null as unknown as string,
  ])
    assert.equal(
      requestKnowledgeVersionNavigation(
        "hr",
        id,
        false,
        () => {
          calls++;
          return true;
        },
        () => {
          calls++;
        },
      ),
      false,
    );
  assert.equal(calls, 0);
});
test("W1.1 cancelled navigation preserves existing UI and applies nothing", () => {
  const calls: string[] = [];
  assert.equal(
    requestKnowledgeVersionNavigation(
      "hr",
      "hr-draft",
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
test("W1.1 accepted navigation confirms once and passes only the original ID", () => {
  const calls: string[] = [];
  assert.equal(
    requestKnowledgeVersionNavigation(
      "hr",
      "hr-draft",
      false,
      () => {
        calls.push("confirm");
        return true;
      },
      (id) => calls.push(id),
    ),
    true,
  );
  assert.deepEqual(calls, ["confirm", "hr-draft"]);
});
function render(
  role: Role = "hr",
  vi = false,
  busy = false,
  connected = true,
  closed = false,
) {
  const s = reader();
  s.busy = busy;
  return renderToStaticMarkup(
    createElement(
      WorkspaceContext.Provider,
      {
        value: {
          role,
          t: (zh: string, vn: string) => (vi ? vn : zh),
          openKnowledgeVersion: connected
            ? () => {
                throw Error("SSR must not navigate");
              }
            : undefined,
        } as Workspace,
      },
      createElement(
        closed ? KnowledgeVersionQueue : KnowledgeVersionQueueList,
        { reader: s },
      ),
    ),
  );
}
test("W1.1 collapsed details mount no rows or hidden titles", () => {
  const html = render("hr", false, false, true, true);
  assert.match(html, /查看知识版本待办明细/);
  assert.doesNotMatch(html, /TITLE_|<li|<select/);
});
test("W1.1 HR list contains only owned eligible titles and original IDs", () => {
  const html = render();
  assert.equal((html.match(/<li/g) ?? []).length, 5);
  assert.match(html, /TITLE_hr-draft/);
  assert.match(html, /版本编号/);
  assert.doesNotMatch(
    html,
    /TITLE_manager|TITLE_hr-old|TITLE_hr-effective|TITLE_hr-followed|SECRET_|<textarea|<input|<form/,
  );
  assert.equal((html.match(/打开原版本：/g) ?? []).length, 5);
});
test("W1.1 manager list discloses review title but not unrelated HR drafts or maintenance", () => {
  const html = render("manager");
  assert.equal((html.match(/<li/g) ?? []).length, 4);
  assert.match(html, /TITLE_hr-review/);
  assert.match(html, /TITLE_manager-draft/);
  assert.doesNotMatch(
    html,
    /TITLE_hr-draft|TITLE_hr-expired|TITLE_hr-follow-up|SECRET_/,
  );
});
test("W1.1 successor and employee detail components disclose nothing", () => {
  for (const role of ["successor", "employee"] as const)
    assert.equal(render(role), "");
});
test("W1.1 busy or absent navigation disables all row actions", () => {
  assert.equal(
    (render("hr", false, true).match(/disabled=""/g) ?? []).length,
    5,
  );
  assert.equal(
    (render("hr", false, false, false).match(/disabled=""/g) ?? []).length,
    5,
  );
});
test("W1.1 Vietnamese list retains explicit provenance and no action promises", () => {
  const html = render("hr", true);
  for (const text of [
    "Loại việc",
    "Mã phiên bản",
    "không hiện nguồn gốc",
    "không thao tác thay",
    "Mở phiên bản gốc",
  ])
    assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /打开原版本|待办类型/);
});
test("W1.1 integration uses transient role-bound requests, consumes once and never writes domain state", () => {
  const source =
    readFileSync("src/KnowledgeVersionQueue.tsx", "utf8") +
    readFileSync("src/knowledgeQueueNavigation.ts", "utf8");
  assert.doesNotMatch(
    source,
    /localStorage|indexedDB|runKnowledge|\.act\(|setEmployees|resetWorkspace/,
  );
  const library = readFileSync("src/KnowledgePanel.tsx", "utf8");
  assert.match(
    library,
    /resolveKnowledgeQueueTarget\(\s*role,\s*k,\s*knowledgeVersionTarget/,
  );
  assert.match(
    library,
    /knowledgeVersionTarget.request === consumedRequest.current/,
  );
  assert.match(library, /\[targetFocus\]/);
  const app = readFileSync("src/App.tsx", "utf8");
  assert.match(app, /requestKnowledgeVersionNavigation/);
  assert.ok(
    (app.match(/setKnowledgeVersionTarget\(undefined\)/g) ?? []).length >= 4,
  );
});
