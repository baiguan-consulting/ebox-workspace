import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceContext, type Workspace } from "../src/context";
import type { Article, Revision } from "../src/knowledge";
import type { Role } from "../src/workflow";
import {
  knowledgePublicationFields,
  previewKnowledgePublication,
} from "../src/knowledgePublicationImpact";
import { KnowledgePublicationCheck } from "../src/KnowledgePublicationCheck";

function revision(patch: Partial<Revision> = {}): Revision {
  return {
    id: "target",
    articleId: "article",
    number: 2,
    author: "hr",
    status: "review",
    title: "班车",
    category: "welfare",
    body: "PRIVATE_BODY\r\nXe đưa đón ",
    tags: "PRIVATE_TAGS",
    audience: "night",
    start: "2026-12-07",
    end: "",
    sourceIds: ["PRIVATE_SOURCE_ID"],
    sourceLabel: "公开来源",
    sourceLocation: "PRIVATE_LOCATION",
    sourcesConfirmed: true,
    reason: "PRIVATE_REASON",
    ...patch,
  };
}
const article = (patch: Partial<Article> = {}): Article => ({
  id: "article",
  owner: "hr",
  current: "current",
  withdrawn: false,
  ...patch,
});
const current = (patch: Partial<Revision> = {}) =>
  revision({
    id: "current",
    number: 1,
    status: "published",
    reviewer: "manager",
    audience: "all",
    ...patch,
  });
const preview = (
  r = revision(),
  a = article(),
  others: Revision[] = [current()],
) =>
  previewKnowledgePublication(
    "manager",
    "ready",
    false,
    [a],
    [r, ...others],
    r.id,
  );

test("K1.12 exact article current, not highest number or same-name version", () => {
  const r = revision(),
    result = preview(r, article(), [
      current(),
      current({
        id: "newer-visible-history",
        number: 8,
        status: "superseded",
        body: "OTHER_BODY",
      }),
      current({ id: "other", articleId: "other-article", number: 9 }),
    ]);
  assert.equal(result?.kind, "ready");
  if (result?.kind !== "ready") throw Error("missing preview");
  assert.deepEqual(result.target, {
    id: "target",
    articleId: "article",
    number: 2,
  });
  assert.deepEqual(result.baseline, { id: "current", number: 1 });
  assert.equal(result.bodyChanged, false);
});
test("K1.12 first publish has explicit no baseline, never borrows history", () => {
  const result = preview(revision(), article({ current: undefined }), [
    current({ id: "history", status: "superseded" }),
  ]);
  assert.equal(result?.kind, "ready");
  if (result?.kind !== "ready") throw Error("missing preview");
  assert.equal(result.baseline, null);
  assert.equal(result.bodyChanged, null);
  assert(result.rows.every((row) => row.before === null));
});
test("K1.12 withdrawn published record remains exact historical setting", () => {
  const result = preview(revision(), article({ withdrawn: true }));
  if (result?.kind !== "ready") throw Error("missing preview");
  assert.equal(result.withdrawn, true);
  assert.equal(result.baseline?.id, "current");
});
test("K1.12 expired saved dates are shown, not treated as publish eligibility", () => {
  const result = preview(revision({ end: "2026-12-01" }), article(), [
    current({ start: "2026-11-01", end: "2026-11-30" }),
  ]);
  if (result?.kind !== "ready") throw Error("missing preview");
  assert.equal(result.rows.find((r) => r.field === "end")?.after, "2026-12-01");
  assert.doesNotMatch(
    JSON.stringify(result),
    /eligible|canPublish|valid|active/,
  );
});
for (const role of ["hr", "employee", "successor"] as const)
  test(`K1.12 ${role} cannot preview publication`, () =>
    assert.equal(
      previewKnowledgePublication(
        role,
        "ready",
        false,
        [article()],
        [revision(), current()],
        "target",
      ),
      null,
    ));
for (const status of ["loading", "blocked"] as const)
  test(`K1.12 ${status} hides stale impact`, () =>
    assert.equal(
      previewKnowledgePublication(
        "manager",
        status,
        false,
        [article()],
        [revision(), current()],
        "target",
      ),
      null,
    ));
test("K1.12 busy hides stale impact", () =>
  assert.equal(
    previewKnowledgePublication(
      "manager",
      "ready",
      true,
      [article()],
      [revision(), current()],
      "target",
    ),
    null,
  ));
for (const status of ["draft", "published", "superseded"] as const)
  test(`K1.12 target ${status} not independently reviewable`, () =>
    assert.equal(preview(revision({ status })), null));
test("K1.12 manager cannot preview self publication", () =>
  assert.equal(
    preview(revision({ author: "manager" }), article({ owner: "manager" })),
    null,
  ));
test("K1.12 missing target never chooses another review", () =>
  assert.equal(
    previewKnowledgePublication(
      "manager",
      "ready",
      false,
      [article()],
      [revision()],
      "missing",
    ),
    null,
  ));
test("K1.12 duplicate target IDs fail closed", () =>
  assert.equal(
    previewKnowledgePublication(
      "manager",
      "ready",
      false,
      [article()],
      [revision(), revision(), current()],
      "target",
    ),
    null,
  ));
for (const number of [0, -1, 1.5, NaN])
  test(`K1.12 invalid target version ${number}`, () =>
    assert.equal(preview(revision({ number })), null));
test("K1.12 invalid target display types fail closed", () =>
  assert.equal(
    preview(revision({ body: undefined as unknown as string })),
    null,
  ));
test("K1.12 missing article ID fails closed", () =>
  assert.equal(preview(revision({ articleId: "" })), null));
for (const articles of [
  [],
  [article(), article()],
  [article({ owner: "manager" })],
])
  test(`K1.12 unavailable article relationship ${articles.length}/${articles[0]?.owner}`, () =>
    assert.deepEqual(
      previewKnowledgePublication(
        "manager",
        "ready",
        false,
        articles,
        [revision(), current()],
        "target",
      ),
      { kind: "unavailable" },
    ));
test("K1.12 hidden current not treated as first publish and leaks no IDs", () =>
  assert.deepEqual(
    preview(revision(), article({ current: "PRIVATE_HIDDEN_CURRENT" }), []),
    { kind: "unavailable" },
  ));
test("K1.12 duplicate current records unavailable", () =>
  assert.deepEqual(preview(revision(), article(), [current(), current()]), {
    kind: "unavailable",
  }));
for (const patch of [
  { articleId: "other" },
  { author: "manager" as const },
  { status: "superseded" as const },
  { number: 0 },
  { sourcesConfirmed: "true" as unknown as boolean },
])
  test(`K1.12 malformed current ${JSON.stringify(patch)} unavailable`, () =>
    assert.deepEqual(preview(revision(), article(), [current(patch)]), {
      kind: "unavailable",
    }));
test("K1.12 withdrawn without published pointer not presented as first publish", () =>
  assert.deepEqual(
    preview(revision(), article({ current: undefined, withdrawn: true }), []),
    { kind: "unavailable" },
  ));
for (const field of knowledgePublicationFields)
  test(`K1.12 saved impact field ${field} exact before/after`, () => {
    const before = current(),
      after = revision();
    if (field === "sourcesConfirmed") before.sourcesConfirmed = false;
    else if (field === "audience") before.audience = "day";
    else before[field] = "OLD <script>Xe đưa đón</script>";
    const result = preview(after, article(), [before]);
    if (result?.kind !== "ready") throw Error("missing preview");
    assert.deepEqual(
      result.rows.find((r) => r.field === field),
      { field, before: before[field], after: after[field] },
    );
  });
test("K1.12 raw body equality is exact, not duplicate-text normalization", () => {
  const result = preview(revision({ body: "a\nđón" }), article(), [
    current({ body: "a\r\nđón " }),
  ]);
  if (result?.kind !== "ready") throw Error("missing preview");
  assert.equal(result.bodyChanged, true);
});
test("K1.12 no raw body, tags, location, sources or reason in result", () =>
  assert.doesNotMatch(
    JSON.stringify(preview()),
    /PRIVATE|body":|sourceIds|sourceLocation|reason|tags/,
  ));
test("K1.12 readonly output does not alias saved revisions or article", () => {
  const r = revision(),
    a = article(),
    baseline = current(),
    before = JSON.stringify({ r, a, baseline }),
    result = preview(r, a, [baseline]);
  if (result?.kind !== "ready") throw Error("missing preview");
  result.rows[0].after = "MODIFIED";
  assert.equal(JSON.stringify({ r, a, baseline }), before);
});
function render(role: Role, vi = false, busy = false) {
  return renderToStaticMarkup(
    createElement(
      WorkspaceContext.Provider,
      {
        value: {
          role,
          t: (zh: string, vn: string) => (vi ? vn : zh),
        } as Workspace,
      },
      createElement(KnowledgePublicationCheck, {
        revisionId: "target",
        revisions: [revision(), current()],
        articles: [article()],
        status: "ready",
        busy,
        day: "2026-12-07",
      }),
    ),
  );
}
test("K1.12 default collapsed omits details and all write controls", () => {
  const html = render("manager");
  assert.match(html, /核对本次发布影响/);
  assert.doesNotMatch(
    html,
    /PRIVATE|target|current|k-comparison-content|<pre|<button|<input|open=/,
  );
});
test("K1.12 Vietnamese label follows original context", () =>
  assert.match(render("manager", true), /Đối chiếu tác động đăng/));
for (const role of ["hr", "employee", "successor"] as const)
  test(`K1.12 ${role} has no publication markup`, () =>
    assert.equal(render(role), ""));
test("K1.12 busy omits publication markup", () =>
  assert.equal(render("manager", false, true), ""));
test("K1.12 integration consumes authorized saved projections, no commands or stores", () => {
  const panel = readFileSync(
      new URL("../src/KnowledgePanel.tsx", import.meta.url),
      "utf8",
    ),
    view = readFileSync(
      new URL("../src/KnowledgePublicationCheck.tsx", import.meta.url),
      "utf8",
    ),
    call = panel.match(/<KnowledgePublicationCheck[\s\S]*?\/>/)?.[0] || "";
  assert.match(call, /revisions=\{k.revisions\}/);
  assert.match(call, /articles=\{k.articles\}/);
  assert.match(call, /day=\{k.day\}/);
  assert.doesNotMatch(call, /fields=/);
  assert.doesNotMatch(
    view,
    /dangerouslySetInnerHTML|localStorage|indexedDB|\.act\(|\.reload\(|runKnowledge|<button|<input|<textarea|<select/,
  );
});
