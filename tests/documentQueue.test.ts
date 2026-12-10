import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceContext, type Workspace } from "../src/context";
import { DocumentWorkQueueView } from "../src/DocumentWorkQueue";
import {
  knowledgeQueue,
  rosterQueue,
  openRosterQueue,
  type KnowledgeQueueReader,
} from "../src/documentQueue";
import type { Asset, Revision } from "../src/knowledge";
import type { SavedImport } from "../src/onboardingRules";
import { createFlow, type Role } from "../src/workflow";

function asset(id: string, creator: Asset["creator"] = "hr"): Asset {
  return {
    id,
    name: "PRIVATE_FILENAME",
    text: "PRIVATE_BODY",
    kind: "txt",
    creator,
    hash: "a".repeat(64),
    at: "2026-12-04T01:00:00Z",
  };
}
function revision(
  id: string,
  author: Revision["author"],
  status: Revision["status"],
): Revision {
  return {
    id,
    articleId: id,
    author,
    status,
    number: 1,
    title: "PRIVATE_TITLE",
    body: "PRIVATE_BODY",
    tags: "",
    category: "welfare",
    audience: "all",
    start: "2026-12-01",
    end: "",
    sourceIds: [],
    sourceLabel: "PRIVATE_SOURCE",
    sourcesConfirmed: true,
    reason: "",
  };
}
function reader(): KnowledgeQueueReader {
  return {
    status: "ready",
    busy: false,
    day: "2026-12-04",
    assets: [
      asset("unprocessed"),
      { ...asset("rejected"), rejected: "PRIVATE_REASON" },
      asset("used"),
      asset("manager-source", "manager"),
    ],
    articles: [],
    revisions: [
      { ...revision("hr-draft", "hr", "draft"), sourceIds: ["used"] },
      revision("hr-review", "hr", "review"),
      revision("manager-draft", "manager", "draft"),
      revision("manager-review", "manager", "review"),
    ],
  };
}
function saved(
  id: string,
  rows = 3,
  processedLines: number[] = [],
): SavedImport {
  const data = Array.from({ length: rows }, () => [
    "VN-TEST",
    "SYNTHETIC_NAME",
    "it",
    "it",
    "2000-01-01",
    "2026-12-04",
  ]);
  return {
    id,
    version: 1,
    source: "PRIVATE_ROSTER_FILENAME",
    headers: ["id", "name", "department", "job", "birth", "joined"],
    rows: data,
    originalRows: data,
    mapping: { id: 0, name: 1, department: 2, job: 3, birth: 4, joined: 5 },
    audit: [],
    processedLines,
  };
}
test("W1 own unprocessed sources exclude rejected, used and other creators", () => {
  assert.equal(knowledgeQueue("hr", reader())!.intake, 1);
  assert.equal(knowledgeQueue("manager", reader())!.intake, 1);
});
test("W1 own drafts, independent HR review and own submitted states stay separate", () => {
  assert.deepEqual(knowledgeQueue("hr", reader()), {
    intake: 1,
    drafts: 1,
    review: 0,
    submitted: 1,
    maintenance: 0,
  });
  assert.deepEqual(knowledgeQueue("manager", reader()), {
    intake: 1,
    drafts: 1,
    review: 1,
    submitted: 1,
    maintenance: 0,
  });
});
for (const role of ["successor", "employee", "admin" as Role])
  test(`W1 ${role} cannot enumerate knowledge even if caller injects records`, () => {
    const denied = {
      get status() {
        throw Error("unauthorized read");
      },
    } as KnowledgeQueueReader;
    assert.equal(knowledgeQueue(role, denied), null);
  });
test("W1 missing, loading and blocked readers hide counts before accessing stale records", () => {
  assert.equal(knowledgeQueue("hr", null), null);
  for (const status of ["loading", "blocked"] as const) {
    const unavailable = {
      status,
      get assets() {
        throw Error("stale read");
      },
    } as KnowledgeQueueReader;
    assert.equal(knowledgeQueue("hr", unavailable), null);
  }
});
test("W1 empty ready store is distinct from unreadable store", () => {
  assert.deepEqual(
    knowledgeQueue("hr", {
      ...reader(),
      assets: [],
      articles: [],
      revisions: [],
    }),
    { intake: 0, drafts: 0, review: 0, submitted: 0, maintenance: 0 },
  );
});
function maintenance() {
  const s = reader();
  s.assets = [];
  s.revisions = [];
  s.articles = [];
  for (const [id, owner, end, withdrawn] of [
    ["expired", "hr", "2026-12-03", false],
    ["today", "hr", "2026-12-04", false],
    ["withdrawn", "hr", "", true],
    ["other", "manager", "2026-12-03", false],
    ["future-end", "hr", "2027-01-01", false],
  ] as const) {
    s.revisions.push({ ...revision(id, owner, "published"), end });
    s.articles.push({ id, current: id, owner, withdrawn });
  }
  return s;
}
test("W1 maintenance counts owned current expired or withdrawn versions, inclusive end day", () => {
  assert.equal(knowledgeQueue("hr", maintenance())!.maintenance, 2);
  assert.equal(knowledgeQueue("manager", maintenance())!.maintenance, 1);
});
test("W1 maintenance does not count superseded, orphaned or mismatched current references", () => {
  const s = maintenance();
  s.revisions.push({
    ...revision("old", "hr", "superseded"),
    articleId: "expired",
    end: "2025-01-01",
  });
  s.articles.push(
    { id: "missing", owner: "hr", current: "absent", withdrawn: true },
    { id: "mismatch", owner: "hr", current: "expired", withdrawn: true },
  );
  assert.equal(knowledgeQueue("hr", s)!.maintenance, 2);
});
test("W1 an already started follow-up draft or review is not a second maintenance todo", () => {
  for (const status of ["draft", "review"] as const) {
    const s = maintenance();
    s.revisions.push({
      ...revision("follow-up", "hr", status),
      articleId: "expired",
    });
    assert.equal(knowledgeQueue("hr", s)!.maintenance, 1);
  }
});
test("W1 roster counts unprocessed saved rows, not possible new employees", () => {
  const imports = [
    saved("untouched"),
    saved("partial", 3, [2]),
    saved("complete", 2, [2, 3]),
  ];
  assert.deepEqual(rosterQueue("hr", imports, false), { reviews: 2, rows: 5 });
  assert.deepEqual(rosterQueue("hr", undefined, false), {
    reviews: 0,
    rows: 0,
  });
});
test("W1 roster corrupt read hides fallback counts and fails closed", () => {
  assert.equal(rosterQueue("hr", [saved("fallback")], true), null);
  for (const role of ["manager", "successor", "employee", "admin"] as Role[])
    assert.equal(rosterQueue(role, [saved("PRIVATE")], false), null);
});
test("W1 roster open rejects role, read failure and cancel without opening", () => {
  const calls: string[] = [];
  const confirm = () => {
    calls.push("confirm");
    return false;
  };
  const open = () => calls.push("open");
  assert.equal(openRosterQueue("manager", false, confirm, open), false);
  assert.equal(openRosterQueue("hr", true, confirm, open), false);
  assert.deepEqual(calls, []);
  assert.equal(openRosterQueue("hr", false, confirm, open), false);
  assert.deepEqual(calls, ["confirm"]);
});
test("W1 accepted roster open confirms once then opens only original UI", () => {
  const calls: string[] = [];
  assert.equal(
    openRosterQueue(
      "hr",
      false,
      () => {
        calls.push("confirm");
        return true;
      },
      () => calls.push("open"),
    ),
    true,
  );
  assert.deepEqual(calls, ["confirm", "open"]);
});
test("W1 projections do not mutate knowledge, imports or return raw records", () => {
  const s = reader(),
    imports = [saved("first")],
    before = JSON.stringify({ s, imports });
  const output = JSON.stringify({
    k: knowledgeQueue("hr", s),
    r: rosterQueue("hr", imports, false),
  });
  assert.equal(JSON.stringify({ s, imports }), before);
  assert.doesNotMatch(output, /PRIVATE|VN-TEST|SYNTHETIC|first/);
});
function render(
  role: Role = "hr",
  r: KnowledgeQueueReader | null = reader(),
  readFailed: boolean | null = false,
  vi = false,
) {
  const flow = createFlow();
  flow.imports = [saved("first")];
  return renderToStaticMarkup(
    createElement(
      WorkspaceContext.Provider,
      {
        value: {
          role,
          flow,
          flowReadFailed: readFailed ?? undefined,
          t: (zh: string, vn: string) => (vi ? vn : zh),
        } as Workspace,
      },
      createElement(DocumentWorkQueueView, { reader: r }),
    ),
  );
}
for (const role of ["manager", "hr", "successor", "employee"] as const)
  test(`W1 ${role} SSR exposes only allowed aggregate cards, not personal materials`, () => {
    const html = render(role);
    if (["successor", "employee"].includes(role)) {
      assert.equal(html, "");
      return;
    }
    assert.match(html, /资料待办/);
    assert.equal((html.match(/<article/g) ?? []).length, role === "hr" ? 3 : 2);
    assert.equal(html.includes("名单审核续办"), role === "hr");
    assert.doesNotMatch(
      html,
      /PRIVATE_|SYNTHETIC_NAME|VN-TEST|type="file"|<input|<form/,
    );
  });
test("W1 failed knowledge hides old metrics and disables only knowledge entries", () => {
  const html = render("hr", { ...reader(), status: "blocked" });
  assert.match(html, /知识记录不可用/);
  assert.doesNotMatch(html, /<dd>|份本人原资料待整理/);
  assert.equal((html.match(/disabled=""/g) ?? []).length, 2);
  assert.match(html, /名单审核续办/);
});
test("W1 missing flow health fails closed for roster without blocking knowledge", () => {
  const html = render("hr", reader(), true);
  assert.match(html, /业务记录读取失败/);
  assert.doesNotMatch(html, /未处理 3 行/);
  assert.equal((html.match(/disabled=""/g) ?? []).length, 1);
  assert.match(render("hr", reader(), null), /业务记录读取失败/);
});
test("W1 busy knowledge keeps saved counts but blocks its navigation buttons", () => {
  assert.equal(
    (render("hr", { ...reader(), busy: true }).match(/disabled=""/g) ?? [])
      .length,
    2,
  );
});
test("W1 Vietnamese explains data provenance and no adoption or completion promises", () => {
  const html = render("hr", reader(), false, true);
  for (const phrase of [
    "Việc tài liệu",
    "không phải số người có thể thêm",
    "không phải AI trực tiếp",
    "không tự thành nhiệm vụ áp dụng",
    "không có nghĩa đủ hồ sơ",
  ])
    assert.ok(html.includes(phrase), phrase);
  assert.doesNotMatch(html, /知识|名单审核/);
});
test("W1 replaces old home summaries without adding stores, workflow commands or material readers", () => {
  const source =
    readFileSync("src/DocumentWorkQueue.tsx", "utf8") +
    readFileSync("src/documentQueue.ts", "utf8");
  assert.doesNotMatch(
    source,
    /localStorage|indexedDB|\.act\(|runKnowledge|runFlow|EmployeeMaterial|setEmployees|resetWorkspace/,
  );
  assert.match(source, /navigate\("files"\)/);
  assert.match(source, /navigate\("knowledge"\)/);
  assert.match(source, /setImportOpen\(true\)/);
  const home = readFileSync("src/RoleWorkbench.tsx", "utf8");
  assert.match(home, /<DocumentWorkQueue/);
  assert.doesNotMatch(home, /<KnowledgeTasks|份名单待审核续办/);
  assert.match(
    readFileSync("src/App.tsx", "utf8"),
    /flow,\s+flowReadFailed,\s+act/,
  );
});
