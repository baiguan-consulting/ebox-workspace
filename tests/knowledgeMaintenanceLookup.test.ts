import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceContext, type Workspace } from "../src/context";
import { KnowledgeMaintenanceSearch } from "../src/KnowledgeMaintenanceSearch";
import { knowledgeCategories, type Revision } from "../src/knowledge";
import { type Role } from "../src/workflow";
import {
  emptyMaintenanceFilters,
  lookupMaintenanceVersions,
  type MaintenanceFilters,
} from "../src/knowledgeMaintenanceLookup";

function revision(id: string, patch: Partial<Revision> = {}): Revision {
  return {
    id,
    articleId: "article-00000000-a",
    number: 1,
    author: "hr",
    status: "draft",
    title: "班车 · Xe đưa đón",
    category: "welfare",
    body: "PRIVATE_BODY",
    tags: "PRIVATE_TAGS",
    audience: "all",
    start: "2026-12-07",
    end: "",
    sourceIds: ["PRIVATE_SOURCE_ID"],
    sourceLabel: "PRIVATE_SOURCE_LABEL",
    sourceLocation: "PRIVATE_LOCATION",
    sourcesConfirmed: true,
    reason: "PRIVATE_REASON",
    ...patch,
  };
}
const versions = [
  revision("version-00000000-a"),
  revision("version-00000000-b", {
    number: 2,
    title: "班车 · Xe đưa đón",
    status: "review",
  }),
  revision("version-00000000-c", {
    articleId: "article-00000000-b",
    category: "policy",
    status: "published",
    title: "合成制度",
  }),
  revision("version-00000000-d", {
    articleId: "article-00000000-c",
    category: "",
    title: "",
  }),
];
const lookup = (patch: Partial<MaintenanceFilters> = {}, values = versions) =>
  lookupMaintenanceVersions("hr", "ready", values, {
    ...emptyMaintenanceFilters(),
    ...patch,
  })!;
const ids = (patch: Partial<MaintenanceFilters> = {}) =>
  lookup(patch).matches.map((r) => r.id);

test("K1.5 default returns all authorized staged versions in original order", () => {
  assert.deepEqual(
    ids(),
    versions.map((r) => r.id),
  );
  assert.equal(lookup().total, 4);
});
test("K1.5 same title and shared ID prefixes never collapse different revisions", () =>
  assert.deepEqual(
    ids({ query: "班车" }),
    versions.slice(0, 2).map((r) => r.id),
  ));
test("K1.5 complete revision ID distinguishes same-title versions", () =>
  assert.deepEqual(ids({ query: versions[1].id }), [versions[1].id]));
test("K1.5 complete article ID returns its visible versions only", () =>
  assert.deepEqual(
    ids({ query: versions[0].articleId }),
    versions.slice(0, 2).map((r) => r.id),
  ));
test("K1.5 partial IDs match without interpreting a short prefix as unique", () =>
  assert.equal(ids({ query: "version-00000000" }).length, 4));
test("K1.5 trims query and ignores case", () =>
  assert.deepEqual(
    ids({ query: "  XE ĐƯA ĐÓN  " }),
    versions.slice(0, 2).map((r) => r.id),
  ));
test("K1.5 supports Vietnamese canonical equivalence", () =>
  assert.deepEqual(
    ids({ query: "Xe đưa đón".normalize("NFD") }),
    versions.slice(0, 2).map((r) => r.id),
  ));
test("K1.5 does not remove Vietnamese accents or guess translation", () => {
  assert.deepEqual(ids({ query: "Xe dua don" }), []);
  assert.deepEqual(ids({ query: "shuttle" }), []);
});
test("K1.5 query is a literal substring, not regex or semantic terms", () => {
  assert.deepEqual(ids({ query: ".*" }), []);
  assert.deepEqual(ids({ query: "班车 Xe" }), []);
});
test("K1.5 blank query keeps unnamed drafts", () =>
  assert.equal(ids({ query: "  " }).length, 4));
test("K1.5 unclassified filter selects only explicit blank category", () =>
  assert.deepEqual(ids({ category: "unclassified" }), [versions[3].id]));
test("K1.5 category and query are intersected", () => {
  assert.deepEqual(ids({ category: "policy", query: "班车" }), []);
  assert.deepEqual(ids({ category: "policy", query: "制度" }), [
    versions[2].id,
  ]);
});
for (const category of Object.keys(
  knowledgeCategories,
) as (keyof typeof knowledgeCategories)[])
  test(`K1.5 supports ${category} without searching translated category labels`, () => {
    const r = revision("only", { category });
    assert.equal(lookup({ category }, [r]).matches.length, 1);
  });
for (const query of [
  "PRIVATE_BODY",
  "PRIVATE_TAGS",
  "PRIVATE_SOURCE_ID",
  "PRIVATE_SOURCE_LABEL",
  "PRIVATE_LOCATION",
  "PRIVATE_REASON",
  "2026-12-07",
])
  test(`K1.5 excludes ${query} from metadata search`, () =>
    assert.deepEqual(ids({ query }), []));
test("K1.5 total is the input stage scope, not query or category matches", () => {
  const result = lookup({ query: "not-present", category: "unclassified" });
  assert.deepEqual(result, { total: 4, invalidQuery: false, matches: [] });
});
test("K1.5 never restores versions absent from authorized stage input", () => {
  const result = lookup({ query: versions[0].id }, [versions[1]]);
  assert.equal(result.total, 1);
  assert.deepEqual(result.matches, []);
});
test("K1.5 accepts 120-character query but rejects 121 without truncation", () => {
  const values = [revision("only", { title: "a".repeat(120) })];
  assert.equal(lookup({ query: "a".repeat(120) }, values).matches.length, 1);
  const result = lookup({ query: "a".repeat(120) + " " }, values);
  assert.equal(result.invalidQuery, true);
  assert.deepEqual(result.matches, []);
});
test("K1.5 healthy empty input is distinct from unavailable", () =>
  assert.deepEqual(lookup({}, []), {
    total: 0,
    invalidQuery: false,
    matches: [],
  }));
test("K1.5 projection preserves saved objects, input order and filters", () => {
  const before = JSON.stringify(versions),
    filters = emptyMaintenanceFilters();
  lookupMaintenanceVersions("manager", "ready", versions, filters);
  assert.equal(JSON.stringify(versions), before);
  assert.deepEqual(filters, emptyMaintenanceFilters());
  assert.strictEqual(lookup().matches[0], versions[0]);
});
for (const role of ["employee", "successor"] as const)
  test(`K1.5 ${role} cannot get cached counts or matches`, () =>
    assert.equal(
      lookupMaintenanceVersions(
        role,
        "ready",
        versions,
        emptyMaintenanceFilters(),
      ),
      null,
    ));
for (const role of ["hr", "manager"] as const)
  for (const status of ["loading", "blocked"] as const)
    test(`K1.5 ${role} ${status} suppresses cached projection`, () =>
      assert.equal(
        lookupMaintenanceVersions(
          role,
          status,
          versions,
          emptyMaintenanceFilters(),
        ),
        null,
      ));

function render(role: Role, unavailable = false, vi = false) {
  return renderToStaticMarkup(
    createElement(
      WorkspaceContext.Provider,
      {
        value: {
          role,
          t: (zh: string, vn: string) => (vi ? vn : zh),
        } as Workspace,
      },
      createElement(KnowledgeMaintenanceSearch, {
        result: unavailable ? null : lookup(),
        filters: { query: '<script>"unsafe"</script>', category: "all" },
        onChange: () => {},
      }),
    ),
  );
}
test("K1.5 HR view has bounded search, category, range count and clear only", () => {
  const html = render("hr");
  assert.match(html, /知识维护查找/);
  assert.match(html, /维护版本分类/);
  assert.match(html, /4 \/ 4 个授权版本/);
  assert.match(html, /maxLength="120"/);
  assert.doesNotMatch(html, /<script>|<form|PRIVATE_|提交复核|复核发布/);
});
test("K1.5 manager uses existing bilingual labels", () =>
  assert.match(render("manager", false, true), /Tìm phiên bản biên soạn/));
for (const role of ["employee", "successor"] as const)
  test(`K1.5 ${role} gets no toolbar even if passed results`, () =>
    assert.equal(render(role), ""));
for (const role of ["hr", "manager"] as const)
  test(`K1.5 ${role} unavailable has no toolbar or cached counts`, () =>
    assert.equal(render(role, true), ""));
