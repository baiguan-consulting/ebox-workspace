import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceContext, type Workspace } from "../src/context";
import type { Revision } from "../src/knowledge";
import type { Role } from "../src/workflow";
import {
  knowledgeComparisonFields,
  compareSavedKnowledge,
} from "../src/knowledgeComparison";
import {
  previewKnowledgeDraft,
  type KnowledgeDraftFields,
} from "../src/knowledgeDraftPreview";
import { KnowledgeDraftChangeCheck } from "../src/KnowledgeDraftChangeCheck";

const draft = (patch: Partial<Revision> = {}): Revision => ({
  id: "draft-exact",
  articleId: "article-exact",
  number: 3,
  author: "hr",
  status: "draft",
  title: "班车",
  category: "welfare",
  body: "SAVED_BODY\nXe đưa đón",
  tags: "班车,xe",
  audience: "all",
  start: "2026-12-07",
  end: "",
  sourceIds: ["PRIVATE_SOURCE"],
  sourceLabel: "公开标签",
  sourceLocation: "PRIVATE_LOCATION",
  sourcesConfirmed: true,
  reason: "PRIVATE_REASON",
  ...patch,
});
const fields = (r = draft()): KnowledgeDraftFields =>
  Object.fromEntries(
    knowledgeComparisonFields.map((key) => [key, r[key]]),
  ) as KnowledgeDraftFields;
const preview = (r = draft(), input = fields(r)) =>
  previewKnowledgeDraft("hr", "ready", false, [r], r.id, input);

for (const role of ["hr", "manager"] as const)
  test(`K1.10 ${role} own draft uses exact saved baseline`, () => {
    const r = draft({ author: role });
    assert.deepEqual(
      previewKnowledgeDraft(role, "ready", false, [r], r.id, fields(r)),
      {
        revision: { id: r.id, articleId: r.articleId, number: 3 },
        changes: [],
      },
    );
  });
for (const role of ["employee", "successor"] as const)
  test(`K1.10 ${role} fails closed`, () => {
    assert.equal(
      previewKnowledgeDraft(
        role,
        "ready",
        false,
        [draft({ author: role as Revision["author"] })],
        "draft-exact",
        fields(),
      ),
      null,
    );
  });
for (const status of ["loading", "blocked"] as const)
  test(`K1.10 ${status} hides cached results`, () => {
    assert.equal(
      previewKnowledgeDraft(
        "hr",
        status,
        false,
        [draft()],
        "draft-exact",
        fields(),
      ),
      null,
    );
  });
test("K1.10 busy hides cached results", () =>
  assert.equal(
    previewKnowledgeDraft(
      "hr",
      "ready",
      true,
      [draft()],
      "draft-exact",
      fields(),
    ),
    null,
  ));
for (const status of ["review", "published", "superseded"] as const)
  test(`K1.10 ${status} is not an editable draft`, () =>
    assert.equal(preview(draft({ status })), null));
test("K1.10 reviewer cannot preview another author's draft", () =>
  assert.equal(preview(draft({ author: "manager" })), null));
test("K1.10 missing ID never selects latest or same article", () =>
  assert.equal(
    previewKnowledgeDraft("hr", "ready", false, [draft()], "missing", fields()),
    null,
  ));
test("K1.10 duplicate IDs fail closed", () =>
  assert.equal(
    previewKnowledgeDraft(
      "hr",
      "ready",
      false,
      [draft(), draft()],
      "draft-exact",
      fields(),
    ),
    null,
  ));
for (const number of [0, -1, 1.5, NaN])
  test(`K1.10 invalid version ${number}`, () =>
    assert.equal(preview(draft({ number })), null));
test("K1.10 missing article fails closed", () =>
  assert.equal(preview(draft({ articleId: "" })), null));
for (const key of knowledgeComparisonFields)
  test(`K1.10 compares current editable ${key} only`, () => {
    const r = draft(),
      input = fields(r);
    if (key === "sourcesConfirmed") input[key] = false;
    else input[key] = "CHANGED <script>Xe đưa đón</script>";
    assert.deepEqual(preview(r, input)?.changes, [
      { field: key, before: r[key], after: input[key] },
    ]);
  });
test("K1.10 optional absent location equals editor empty string", () =>
  assert.deepEqual(
    preview(draft({ sourceLocation: undefined }), {
      ...fields(),
      sourceLocation: "",
    })?.changes,
    [],
  ));
test("K1.10 preserves exact whitespace and CRLF without normalization", () => {
  assert.equal(
    preview(draft({ body: "a\r\nđón " }), {
      ...fields(),
      body: "a\nđón",
    })?.changes.find((c) => c.field === "body")?.before,
    "a\r\nđón ",
  );
});
test("K1.10 no mutation or metadata in output, ignores extra input properties", () => {
  const r = draft(),
    input = {
      ...fields(r),
      sourceIds: ["INJECTED"],
      status: "published",
      reason: "INJECTED",
    };
  const before = JSON.stringify({ r, input });
  const result = preview(r, input);
  assert.equal(JSON.stringify({ r, input }), before);
  assert.doesNotMatch(
    JSON.stringify(result),
    /PRIVATE|INJECTED|sourceIds|reason|status/,
  );
});
test("K1.10 incomplete values remain comparisons, not save/submit eligibility", () => {
  const input = {
    ...fields(),
    category: "",
    start: "",
    audience: "",
    body: "",
    sourcesConfirmed: false,
  };
  assert.equal(preview(draft(), input)?.changes.length, 5);
});
test("K1.10 wrong runtime field type fails closed", () =>
  assert.equal(
    preview(draft(), {
      ...fields(),
      sourcesConfirmed: "true",
    } as unknown as KnowledgeDraftFields),
    null,
  ));
test("K1.10 saved historical comparison never receives current inputs", () => {
  const history = draft({
      id: "old",
      number: 1,
      status: "superseded",
      body: "HISTORY",
    }),
    saved = draft();
  const input = { ...fields(), body: "UNSAVED" };
  assert.equal(preview(saved, input)?.changes[0].after, "UNSAVED");
  assert.equal(
    compareSavedKnowledge("hr", "ready", [history, saved], saved.id)?.changes[0]
      .after,
    "SAVED_BODY\nXe đưa đón",
  );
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
      createElement(KnowledgeDraftChangeCheck, {
        revisionId: "draft-exact",
        revisions: [draft({ author: role as Revision["author"] })],
        fields: fields(),
        status: "ready",
        busy,
      }),
    ),
  );
}
test("K1.10 default collapsed has no detailed values or write controls", () => {
  const html = render("hr");
  assert.match(html, /核对本次草稿修改/);
  assert.doesNotMatch(
    html,
    /PRIVATE|SAVED_BODY|k-comparison-content|<pre|<button|<input|<form|open=/,
  );
});
test("K1.10 Vietnamese entry uses original language context", () =>
  assert.match(render("manager", true), /Đối chiếu sửa đổi bản nháp/));
for (const role of ["employee", "successor"] as const)
  test(`K1.10 no ${role} markup`, () => assert.equal(render(role), ""));
test("K1.10 busy has no markup", () =>
  assert.equal(render("hr", false, true), ""));
test("K1.10 integration uses authorized projection and live fields, readonly view", () => {
  const source = readFileSync(
    new URL("../src/KnowledgePanel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(
    source,
    /<KnowledgeDraftChangeCheck\s+revisionId=\{revision.id\}\s+revisions=\{k.revisions\}\s+fields=\{fields\}\s+status=\{k.status\}\s+busy=\{k.busy\}/,
  );
  const view = readFileSync(
    new URL("../src/KnowledgeDraftChangeCheck.tsx", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(
    view,
    /dangerouslySetInnerHTML|localStorage|indexedDB|\.act\(|\.reload\(/,
  );
});
