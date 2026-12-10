import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceContext, type Workspace } from "../src/context";
import { type Revision } from "../src/knowledge";
import { type Role } from "../src/workflow";
import {
  compareSavedKnowledge,
  knowledgeComparisonFields,
} from "../src/knowledgeComparison";
import { KnowledgeVersionComparison } from "../src/KnowledgeVersionComparison";

function revision(number: number, patch: Partial<Revision> = {}): Revision {
  return {
    id: `v${number}`,
    articleId: "article-a",
    number,
    author: "hr",
    status: "superseded",
    title: "班车 · Xe đưa đón",
    category: "welfare",
    body: "PRIVATE_BODY <script>unsafe</script>\n原文第二行",
    tags: "班车,xe",
    audience: "all",
    start: "2026-12-07",
    end: "",
    sourceIds: ["PRIVATE_SOURCE_ID"],
    sourceLabel: "公开标签",
    sourceLocation: "PRIVATE_LOCATION",
    sourcesConfirmed: true,
    reason: "PRIVATE_REASON",
    reviewer: "manager",
    ...patch,
  };
}
const compare = (revisions: Revision[], id = "v2") =>
  compareSavedKnowledge("hr", "ready", revisions, id);

test("K1.4 selects nearest lower published history in the same visible article", () => {
  const selected = revision(5, { status: "draft" });
  const values = [
    revision(9),
    revision(4, { articleId: "unrelated" }),
    selected,
    revision(3, { status: "published" }),
    revision(4, { status: "review" }),
    revision(1),
  ];
  assert.deepEqual(compare(values, "v5")?.baseline, { id: "v3", number: 3 });
});
test("K1.4 historical selection never compares against a newer current version", () => {
  assert.equal(
    compare([revision(3), revision(2), revision(1)])?.baseline?.number,
    1,
  );
});
test("K1.4 first version explicitly has no baseline", () => {
  const result = compare([revision(1, { status: "draft" })], "v1");
  assert.equal(result?.baseline, null);
  assert.deepEqual(result?.changes, []);
  assert.equal(result?.sources, null);
});
test("K1.4 draft and submitted versions cannot become the comparison baseline", () => {
  assert.equal(
    compare([revision(1, { status: "review" }), revision(2)])?.baseline,
    null,
  );
});
test("K1.4 missing selection fails closed without fallback", () => {
  assert.equal(compare([revision(1)], "missing"), null);
});
test("K1.4 ambiguous duplicate selection fails closed", () => {
  assert.equal(
    compare([revision(2), revision(2, { body: "different" })]),
    null,
  );
});
for (const number of [0, -1, 1.5, NaN])
  test(`K1.4 rejects malformed selected version ${number}`, () => {
    assert.equal(compare([revision(number, { id: "v2" })]), null);
  });
for (const role of ["employee", "successor"] as const)
  test(`K1.4 ${role} cannot read comparisons even with supplied fixtures`, () => {
    assert.equal(
      compareSavedKnowledge(role, "ready", [revision(1), revision(2)], "v2"),
      null,
    );
  });
for (const status of ["loading", "blocked"] as const)
  test(`K1.4 ${status} hides cached comparison values`, () => {
    assert.equal(
      compareSavedKnowledge("hr", status, [revision(1), revision(2)], "v2"),
      null,
    );
  });
for (const role of ["hr", "manager"] as const)
  test(`K1.4 ${role} can compare its authorized revision projection`, () => {
    assert.equal(
      compareSavedKnowledge(
        role,
        "ready",
        [revision(1), revision(2, { status: "review" })],
        "v2",
      )?.baseline?.number,
      1,
    );
  });
for (const field of knowledgeComparisonFields)
  test(`K1.4 detects only changed saved field ${field}`, () => {
    const before = revision(1),
      selected = revision(2);
    if (field === "sourcesConfirmed") selected.sourcesConfirmed = false;
    else if (field === "category") selected.category = "service";
    else if (field === "audience") selected.audience = "night";
    else selected[field] = "changed Nguyễn Thị Mai";
    const result = compare([before, selected]);
    assert.equal(result?.changes.length, 1);
    assert.equal(result?.changes[0].field, field);
    assert.equal(result?.changes[0].before, before[field]);
    assert.equal(result?.changes[0].after, selected[field]);
  });
test("K1.4 preserves exact whitespace, HTML-like text and Vietnamese accents", () => {
  const before = revision(1, { body: "<img src=x>\nđón" });
  const after = revision(2, { body: "<img src=x>\nđón " });
  const result = compare([before, after]);
  assert.equal(result?.changes[0].before, before.body);
  assert.equal(result?.changes[0].after, after.body);
});
test("K1.4 absent and empty optional source location compare equally", () => {
  assert.deepEqual(
    compare([
      revision(1, { sourceLocation: undefined }),
      revision(2, { sourceLocation: "" }),
    ])?.changes,
    [],
  );
});
test("K1.4 identical fields and reordered source set are not changes", () => {
  const result = compare([
    revision(1, { sourceIds: ["a", "b"] }),
    revision(2, { sourceIds: ["b", "a"] }),
  ]);
  assert.deepEqual(result?.changes, []);
  assert.equal(result?.sources?.changed, false);
});
test("K1.4 equal source counts still flag source replacement without copying raw IDs", () => {
  const result = compare([
    revision(1),
    revision(2, { sourceIds: ["NEW_PRIVATE_SOURCE"] }),
  ]);
  assert.deepEqual(result?.sources, { changed: true, before: 1, after: 1 });
  assert.doesNotMatch(
    JSON.stringify(result),
    /PRIVATE_SOURCE|PRIVATE_LOCATION|PRIVATE_REASON|PRIVATE_BODY/,
  );
});
test("K1.4 source addition and removal counts use distinct source sets", () => {
  assert.deepEqual(
    compare([revision(1), revision(2, { sourceIds: ["a", "b"] })])?.sources,
    { changed: true, before: 1, after: 2 },
  );
  assert.deepEqual(
    compare([revision(1, { sourceIds: ["a", "b"] }), revision(2)])?.sources,
    { changed: true, before: 2, after: 1 },
  );
});
test("K1.4 comparison never mutates version snapshots or input ordering", () => {
  const values = [
    revision(2, { status: "draft", body: "updated" }),
    revision(1),
  ];
  const before = JSON.stringify(values);
  compare(values);
  assert.equal(JSON.stringify(values), before);
});
test("K1.4 does not manufacture a baseline absent from authorized projection", () => {
  assert.equal(compare([revision(2)])?.baseline, null);
});
test("K1.4 malformed baseline version is not used", () => {
  assert.equal(compare([revision(0), revision(2)])?.baseline, null);
});
function render(
  role: Role,
  status: "ready" | "loading" | "blocked" = "ready",
  vi = false,
) {
  return renderToStaticMarkup(
    createElement(
      WorkspaceContext.Provider,
      {
        value: {
          role,
          t: (zh: string, vn: string) => (vi ? vn : zh),
        } as Workspace,
      },
      createElement(KnowledgeVersionComparison, {
        revisionId: "v2",
        revisions: [revision(1), revision(2, { body: "NEW_PRIVATE_BODY" })],
        status,
      }),
    ),
  );
}
test("K1.4 collapsed view lazily omits all detailed values and source metadata", () => {
  const html = render("hr");
  assert.match(html, /查看已保存版本差异/);
  assert.doesNotMatch(
    html,
    /PRIVATE|k-comparison-content|<pre|<button|<input|<form/,
  );
});
test("K1.4 Vietnamese collapsed label uses existing translation context", () => {
  assert.match(
    render("manager", "ready", true),
    /Xem khác biệt phiên bản đã lưu/,
  );
});
for (const role of ["employee", "successor"] as const)
  test(`K1.4 ${role} markup contains no comparison entry`, () =>
    assert.equal(render(role), ""));
for (const status of ["loading", "blocked"] as const)
  test(`K1.4 ${status} markup omits cached comparison entirely`, () =>
    assert.equal(render("hr", status), ""));
test("K1.4 integration passes saved projection rather than live editor fields", () => {
  const source = readFileSync(
    new URL("../src/KnowledgePanel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(
    source,
    /<KnowledgeVersionComparison[\s\S]*?revisionId=\{revision.id\}[\s\S]*?revisions=\{k.revisions\}[\s\S]*?status=\{k.status\}[\s\S]*?dirty=\{dirty\}/,
  );
  const view = readFileSync(
    new URL("../src/KnowledgeVersionComparison.tsx", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(
    view,
    /dangerouslySetInnerHTML|localStorage|indexedDB|\.act\(|\.reload\(/,
  );
});
