import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceContext, type Workspace } from "../src/context";
import type { Asset } from "../src/knowledge";
import type { Role } from "../src/workflow";
import { KnowledgeSourceSearch } from "../src/KnowledgeSourceSearch";
import {
  emptySourceFilters,
  lookupKnowledgeSources,
  type SourceFilters,
} from "../src/knowledgeSourceLookup";

function asset(id: string, patch: Partial<Asset> = {}): Asset {
  return {
    id,
    name: "班车 · Xe đưa đón.txt",
    kind: "txt",
    text: "PRIVATE_BODY",
    hash: "a".repeat(64),
    creator: "hr",
    at: "2026-12-07T01:00:00Z",
    ...patch,
  };
}
const sources = [
  asset("source-00000000-a"),
  asset("source-00000000-b", { kind: "csv" }),
  asset("source-00000000-c", {
    name: "合成制度.md",
    kind: "md",
    rejected: "PRIVATE_REASON",
  }),
  asset("source-00000000-d", { name: "合成粘贴", kind: "paste" }),
];
const lookup = (
  patch: Partial<SourceFilters> = {},
  values = sources,
  role: Role = "hr",
) =>
  lookupKnowledgeSources(role, "ready", values, {
    ...emptySourceFilters(),
    ...patch,
  })!;
const ids = (patch: Partial<SourceFilters> = {}) =>
  lookup(patch).matches.map((a) => a.id);

test("K1.6 default preserves all original source references and order", () => {
  assert.deepEqual(
    ids(),
    sources.map((a) => a.id),
  );
  assert.strictEqual(lookup().matches[0], sources[0]);
});
test("K1.6 same-name different source records are not merged", () =>
  assert.deepEqual(
    ids({ query: "班车" }),
    sources.slice(0, 2).map((a) => a.id),
  ));
test("K1.6 complete ID distinguishes same-name records", () =>
  assert.deepEqual(ids({ query: sources[1].id }), [sources[1].id]));
test("K1.6 partial ID is not interpreted as unique", () =>
  assert.equal(ids({ query: "source-00000000" }).length, 4));
test("K1.6 trims search and ignores case", () =>
  assert.deepEqual(
    ids({ query: "  XE ĐƯA ĐÓN  " }),
    sources.slice(0, 2).map((a) => a.id),
  ));
test("K1.6 Vietnamese canonical equivalence keeps accents", () => {
  assert.equal(ids({ query: "Xe đưa đón".normalize("NFD") }).length, 2);
  assert.deepEqual(ids({ query: "Xe dua don" }), []);
});
test("K1.6 names are matched literally, not translated or tokenized", () => {
  assert.deepEqual(ids({ query: "shuttle" }), []);
  assert.deepEqual(ids({ query: ".*" }), []);
  assert.deepEqual(ids({ query: "班车 Xe" }), []);
});
test("K1.6 saved decomposed names match normalized queries", () =>
  assert.equal(
    lookup({ query: "đón" }, [asset("only", { name: "đón".normalize("NFD") })])
      .matches.length,
    1,
  ));
test("K1.6 whitespace-only query retains current scope", () =>
  assert.equal(ids({ query: " \n " }).length, 4));
test("K1.6 matches name extensions but not format as a hidden search field", () => {
  assert.equal(ids({ query: ".txt" }).length, 2);
  assert.deepEqual(ids({ query: "paste" }), []);
});
for (const kind of ["txt", "csv", "md", "paste"] as const)
  test(`K1.6 supports exact ${kind} format selection`, () => {
    const result = lookup({ kind });
    assert.equal(result.matches.length, 1);
    assert.equal(result.matches[0].kind, kind);
    assert.equal(result.total, 4);
  });
test("K1.6 format and query intersect", () => {
  assert.deepEqual(ids({ kind: "csv", query: "班车" }), [sources[1].id]);
  assert.deepEqual(ids({ kind: "md", query: "班车" }), []);
});
for (const query of [
  "PRIVATE_BODY",
  "PRIVATE_REASON",
  "a".repeat(64),
  "2026-12-07",
  "hr",
])
  test(`K1.6 excludes non-name/ID metadata ${query}`, () =>
    assert.deepEqual(ids({ query }), []));
test("K1.6 input stage scope is never reconstructed from other records", () => {
  const result = lookup({ query: sources[0].id }, [sources[1]]);
  assert.equal(result.total, 1);
  assert.deepEqual(result.matches, []);
});
test("K1.6 full original scope count survives no match", () =>
  assert.deepEqual(lookup({ query: "not-found", kind: "paste" }), {
    total: 4,
    invalidQuery: false,
    matches: [],
  }));
test("K1.6 manager cannot enumerate a readable HR review source in own intake search", () => {
  const own = asset("manager-only", { creator: "manager" });
  const result = lookup({}, [...sources, own], "manager");
  assert.equal(result.total, 1);
  assert.deepEqual(result.matches, [own]);
  assert.deepEqual(
    lookup({ query: sources[0].id }, [...sources, own], "manager").matches,
    [],
  );
});
test("K1.6 HR never picks up manager sources", () => {
  const result = lookup({}, [
    ...sources,
    asset("manager-only", { creator: "manager" }),
  ]);
  assert.equal(result.total, 4);
  assert.deepEqual(result.matches, sources);
});
test("K1.6 rejects a 121-character query without truncating", () => {
  const values = [asset("only", { name: "a".repeat(120) })];
  assert.equal(lookup({ query: "a".repeat(120) }, values).matches.length, 1);
  assert.deepEqual(lookup({ query: "a".repeat(120) + " " }, values), {
    total: 1,
    invalidQuery: true,
    matches: [],
  });
});
test("K1.6 healthy empty stage differs from unavailable", () =>
  assert.deepEqual(lookup({}, []), {
    total: 0,
    invalidQuery: false,
    matches: [],
  }));
test("K1.6 pure lookup does not change source objects or filters", () => {
  const before = JSON.stringify(sources),
    filters = emptySourceFilters();
  lookupKnowledgeSources("hr", "ready", sources, filters);
  assert.equal(JSON.stringify(sources), before);
  assert.deepEqual(filters, emptySourceFilters());
});
test("K1.6 clearing filters returns a fresh object", () => {
  const a = emptySourceFilters(),
    b = emptySourceFilters();
  a.query = "draft";
  assert.deepEqual(b, { query: "", kind: "all" });
});
for (const role of ["employee", "successor"] as const)
  test(`K1.6 ${role} cannot get names or counts`, () =>
    assert.equal(
      lookupKnowledgeSources(role, "ready", sources, emptySourceFilters()),
      null,
    ));
for (const role of ["hr", "manager"] as const)
  for (const status of ["loading", "blocked"] as const)
    test(`K1.6 ${role} ${status} suppresses cached names and counts`, () =>
      assert.equal(
        lookupKnowledgeSources(role, status, sources, emptySourceFilters()),
        null,
      ));

function render(role: Role, unavailable = false, vi = false, invalid = false) {
  return renderToStaticMarkup(
    createElement(
      WorkspaceContext.Provider,
      {
        value: {
          role,
          t: (zh: string, vn: string) => (vi ? vn : zh),
        } as Workspace,
      },
      createElement(KnowledgeSourceSearch, {
        result: unavailable
          ? null
          : lookup({ query: invalid ? "x".repeat(121) : "" }),
        filters: { query: '<script>"unsafe"</script>', kind: "all" },
        onChange: () => {},
      }),
    ),
  );
}
test("K1.6 HR toolbar has bounded search and source formats without write actions", () => {
  const html = render("hr");
  assert.match(html, /知识原资料查找/);
  assert.match(html, /4 \/ 4 份本人原资料/);
  assert.match(html, /maxLength="120"/);
  assert.match(html, /value="paste"/);
  assert.doesNotMatch(html, /<script>|<form|PRIVATE_|保存原资料|拒绝并留痕/);
  assert.match(html, /&lt;script&gt;/);
});
test("K1.6 manager toolbar uses Vietnamese source labels", () =>
  assert.match(render("manager", false, true), /Tìm nguồn tri thức/));
test("K1.6 overlong-query rejection is not a partial match", () =>
  assert.match(render("hr", false, false, true), /未截取部分条件/));
for (const role of ["employee", "successor"] as const)
  test(`K1.6 ${role} toolbar is hidden even with supplied results`, () =>
    assert.equal(render(role), ""));
for (const role of ["hr", "manager"] as const)
  test(`K1.6 ${role} toolbar is hidden on unavailable projection`, () =>
    assert.equal(render(role, true), ""));
