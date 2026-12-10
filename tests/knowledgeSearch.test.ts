import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceContext, type Workspace } from "../src/context";
import { KnowledgeReading } from "../src/KnowledgeReading";
import {
  emptyKnowledge,
  runKnowledge,
  type KnowledgeState,
  type Revision,
} from "../src/knowledge";
import {
  knowledgeLines,
  knowledgeReference,
  searchKnowledge,
} from "../src/knowledgeSearch";
import type { Role } from "../src/workflow";

const day = "2026-12-04";
function drafted(state = emptyKnowledge(), fields: Partial<Revision> = {}) {
  const asset = {
    id: crypto.randomUUID(),
    name: "HIDDEN-RAW-FILENAME.txt",
    creator: "hr" as const,
    text: "RAW-ONLY-PRIVATE-SOURCE",
    kind: "txt" as const,
    hash: createHash("sha256").update(crypto.randomUUID()).digest("hex"),
    at: `${day}T02:00:00.000Z`,
  };
  let s = runKnowledge(state, "hr", { type: "intake", asset }, day);
  s = runKnowledge(s, "hr", { type: "draft", assetId: asset.id }, day);
  return runKnowledge(
    s,
    "hr",
    {
      type: "edit",
      id: s.revisions.at(-1)!.id,
      fields: {
        title: "班车与福利指引",
        body: "合成服务指引\n白班 07:30 → 工厂A\n夜班请联系服务台\nXe đưa đón · Bùi Thị Ngọc",
        tags: "员工福利,shuttle",
        category: "welfare",
        audience: "all",
        start: day,
        end: "",
        sourceLabel: "已审校班车来源",
        sourceLocation: "HIDDEN-INTERNAL-LOCATION",
        sourcesConfirmed: true,
        reason: "HIDDEN-INTERNAL-REASON",
        ...fields,
      },
    },
    day,
  );
}
function published(fields: Partial<Revision> = {}, state = emptyKnowledge()) {
  let s = drafted(state, fields);
  const id = s.revisions.at(-1)!.id;
  s = runKnowledge(s, "hr", { type: "submit", id }, day);
  return runKnowledge(s, "manager", { type: "publish", id }, day);
}
const search = (
  s: KnowledgeState,
  query = "",
  role: Role = "employee",
  date = day,
  category = "",
) => searchKnowledge(s, role, date, query, category);

test("K1.1 empty store and empty query never synthesize a response", () =>
  assert.deepEqual(search(emptyKnowledge()), { terms: [], results: [] }));
test("K1.1 blank query preserves all applicable publications in existing order", () => {
  const s = published({ title: "合成第二项" }, published());
  assert.deepEqual(
    search(s, " \n\t ").results.map((r) => r.id),
    s.articles.map((a) => a.current),
  );
  assert.deepEqual(search(s).results[0].matches, []);
});
test("K1.1 all keywords must match and may span title body and tags", () => {
  const s = published();
  assert.equal(search(s, "班车 白班 shuttle").results.length, 1);
  assert.equal(search(s, "班车 不存在").results.length, 0);
});
test("K1.1 whitespace separators, duplicate terms and case normalize consistently", () => {
  const result = search(published(), " SHUTTLE\t班车\nshuttle ");
  assert.deepEqual(result.terms, ["shuttle", "班车"]);
  assert.equal(result.results.length, 1);
});
test("K1.1 Vietnamese NFC and NFD match without stripping accents", () => {
  const s = published();
  assert.equal(search(s, "BÙI THỊ NGỌC".normalize("NFD")).results.length, 1);
  assert.equal(search(s, "Bui Thi Ngoc").results.length, 0);
});
test("K1.1 Chinese keywords are literal, not automatic segmentation or translation", () => {
  const s = published();
  assert.equal(search(s, "白班班车").results.length, 0);
  assert.equal(search(s, "福利 白班").results.length, 1);
  assert.equal(search(s, "company transport").results.length, 0);
});
test("K1.1 special characters are text, not regex operators", () => {
  const s = published({ body: "literal [a.*] and (policy)" });
  assert.equal(search(s, "[a.*]").results.length, 1);
  assert.equal(search(s, ".+").results.length, 0);
});
test("K1.1 query length and distinct term limits reject rather than truncate", () => {
  const s = published();
  assert.equal(search(s, "a".repeat(161)).error, "too-long");
  assert.equal(search(s, "a b c d e f g h i").error, "too-many");
  assert.equal(search(s, "班车 ".repeat(9)).results.length, 1);
  assert.equal(search(s, "a b c d e f g h i").results.length, 0);
});
test("K1.1 category filtering composes with query and rejects unknown categories", () => {
  const s = published();
  assert.equal(search(s, "班车", "employee", day, "welfare").results.length, 1);
  assert.equal(search(s, "班车", "employee", day, "company").results.length, 0);
  assert.equal(search(s, "", "employee", day, "__proto__").error, "category");
});
test("K1.1 drafts and submitted reviews are never searchable even by maintainers", () => {
  let s = drafted();
  for (const role of ["manager", "hr", "successor", "employee"] as const)
    assert.equal(search(s, "班车", role).results.length, 0);
  s = runKnowledge(s, "hr", { type: "submit", id: s.revisions[0].id }, day);
  assert.equal(search(s, "班车", "manager").results.length, 0);
});
test("K1.1 explicit synthetic readership is independent of maintainer rights", () => {
  const night = published({ audience: "night" });
  for (const role of ["manager", "hr", "employee"] as const)
    assert.equal(search(night, "班车", role).results.length, 0);
  assert.equal(search(night, "班车", "successor").results.length, 1);
});
test("K1.1 future dates, inclusive expiry, next day and invalid dates fail closed", () => {
  const s = published({ end: day });
  assert.equal(search(s, "班车", "employee", "2026-12-03").results.length, 0);
  assert.equal(search(s, "班车").results.length, 1);
  assert.equal(search(s, "班车", "employee", "2026-12-05").results.length, 0);
  assert.equal(search(s, "", "employee", "2026-02-30").error, "date");
});
test("K1.1 withdrawn current publication disappears for every reader role", () => {
  let s = published();
  s = runKnowledge(
    s,
    "manager",
    { type: "withdraw", articleId: s.articles[0].id, reason: "合成测试撤回" },
    day,
  );
  for (const role of ["manager", "hr", "successor", "employee"] as const)
    assert.equal(search(s, "班车", role).results.length, 0);
});
test("K1.1 replacement publication excludes old body and old reference", () => {
  let s = published({ body: "OLD-CONTENT" });
  const old = s.revisions[0];
  s = runKnowledge(s, "hr", { type: "next", id: old.id }, day);
  const id = s.revisions.at(-1)!.id;
  s = runKnowledge(
    s,
    "hr",
    {
      type: "edit",
      id,
      fields: {
        ...s.revisions.at(-1)!,
        body: "CURRENT-CONTENT",
        start: day,
        sourcesConfirmed: true,
      },
    },
    day,
  );
  s = runKnowledge(s, "hr", { type: "submit", id }, day);
  s = runKnowledge(s, "manager", { type: "publish", id }, day);
  assert.equal(search(s, "OLD-CONTENT").results.length, 0);
  assert.equal(search(s, "CURRENT-CONTENT").results[0].number, 2);
  assert.doesNotMatch(
    knowledgeReference(search(s).results[0], day),
    new RegExp(old.id),
  );
});
test("K1.1 raw filenames sources and internal review fields are not searched or returned", () => {
  const s = published();
  for (const q of ["HIDDEN", "RAW-ONLY", "已审校班车来源"])
    assert.equal(search(s, q).results.length, 0);
  const hit = search(s, "班车").results[0];
  for (const key of [
    "sourceIds",
    "sourceLocation",
    "reason",
    "reviewer",
    "sourcesConfirmed",
  ])
    assert.equal(Object.hasOwn(hit, key), false);
  assert.doesNotMatch(JSON.stringify(hit), /HIDDEN|RAW-ONLY/);
});
test("K1.1 excerpts use original published lines and bound displayed matches", () => {
  const hit = search(published(), "班车 白班 shuttle").results[0];
  assert.equal(hit.matches.length, 3);
  assert.deepEqual(
    hit.matches.find((m) => m.field === "body"),
    { field: "body", line: 2, text: "白班 07:30 → 工厂A" },
  );
});
test("K1.1 CRLF CR blank and trailing lines retain deterministic published line numbers", () => {
  const body = "first\r\n\r\n白班\rlast\n";
  assert.deepEqual(knowledgeLines(body), ["first", "", "白班", "last", ""]);
  assert.equal(
    search(published({ body }), "白班").results[0].matches[0].line,
    3,
  );
});
test("K1.1 long Vietnamese combining-mark line excerpt contains the actual original match", () => {
  const name = "Bùi Thị Ngọc".normalize("NFD");
  const body = "á".normalize("NFD").repeat(400) + name + "x".repeat(400);
  const hit = search(published({ body }), "BÙI").results[0];
  assert.ok(hit.matches[0].text.includes(name));
  assert.ok(hit.matches[0].text.length < 500);
  assert.equal(hit.body, body);
});
test("K1.1 reference contains exact knowledge identifiers dates version and reviewed label", () => {
  const hit = search(published()).results[0],
    ref = knowledgeReference(hit, day);
  for (const value of [hit.id, hit.articleId, "v1", day, hit.sourceLabel])
    assert.ok(ref.includes(value));
  assert.doesNotMatch(ref, /HIDDEN|RAW-ONLY/);
});
test("K1.1 searching and generating references do not mutate any history", () => {
  const s = published(),
    before = JSON.stringify(s);
  for (const role of ["manager", "hr", "successor", "employee"] as const)
    for (const q of ["班车", "", "nothing", "x".repeat(200)]) {
      const result = search(s, q, role);
      for (const hit of result.results) knowledgeReference(hit, day);
    }
  assert.equal(JSON.stringify(s), before);
});
function render(vi = false) {
  const hit = search(
    published({ body: "<script>window.__bad=1</script>\n白班\n" }),
  ).results[0];
  const context = {
    t: (zh: string, vn: string) => (vi ? vn : zh),
  } as Workspace;
  return renderToStaticMarkup(
    createElement(
      WorkspaceContext.Provider,
      { value: context },
      createElement(KnowledgeReading, { hit, day, request: 1, line: 2 }),
    ),
  );
}
test("K1.1 reader renders escaped plain text, original lines and read-only reference", () => {
  const html = render();
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /data-line="3"/);
  assert.match(html, /readonly=""/i);
  assert.match(html, /不是原文件页码/);
});
test("K1.1 Vietnamese reader explains non-execution and does not expose internal metadata", () => {
  const html = render(true);
  assert.match(html, /chỉ đọc/);
  assert.match(html, /không tự ghi/i);
  assert.doesNotMatch(html, /HIDDEN|RAW-ONLY/);
});
