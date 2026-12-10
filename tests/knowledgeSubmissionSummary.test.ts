import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceContext, type Workspace } from "../src/context";
import type { Revision } from "../src/knowledge";
import type { Role } from "../src/workflow";
import { knowledgeComparisonFields } from "../src/knowledgeComparison";
import { summarizeKnowledgeSubmission } from "../src/knowledgeSubmissionSummary";
import { KnowledgeSubmissionCheck } from "../src/KnowledgeSubmissionCheck";

function draft(patch: Partial<Revision> = {}): Revision {
  return {
    id: "saved-exact",
    articleId: "article-exact",
    number: 2,
    author: "hr",
    status: "draft",
    title: "班车",
    category: "welfare",
    body: "SAVED_BODY\r\nXe đưa đón <img src=x> ",
    tags: "班车,xe",
    audience: "night",
    start: "2026-12-07",
    end: "",
    sourceIds: ["PRIVATE_SOURCE_ID"],
    sourceLabel: "合成公开来源",
    sourceLocation: "SAVED_LOCATION",
    sourcesConfirmed: true,
    reason: "PRIVATE_REASON",
    reviewer: "manager",
    ...patch,
  };
}
const summary = (r = draft()) =>
  summarizeKnowledgeSubmission("hr", "ready", false, [r], r.id);

for (const role of ["hr", "manager"] as const)
  test(`K1.11 ${role} own saved draft exact IDs`, () => {
    const r = draft({ author: role });
    assert.deepEqual(
      summarizeKnowledgeSubmission(role, "ready", false, [r], r.id)?.revision,
      { id: r.id, articleId: r.articleId, number: 2 },
    );
  });
for (const role of ["employee", "successor"] as const)
  test(`K1.11 ${role} fails closed`, () =>
    assert.equal(
      summarizeKnowledgeSubmission(
        role,
        "ready",
        false,
        [draft()],
        "saved-exact",
      ),
      null,
    ));
for (const status of ["loading", "blocked"] as const)
  test(`K1.11 ${status} hides cached summary`, () =>
    assert.equal(
      summarizeKnowledgeSubmission(
        "hr",
        status,
        false,
        [draft()],
        "saved-exact",
      ),
      null,
    ));
test("K1.11 busy hides cached summary", () =>
  assert.equal(
    summarizeKnowledgeSubmission("hr", "ready", true, [draft()], "saved-exact"),
    null,
  ));
for (const status of ["review", "published", "superseded"] as const)
  test(`K1.11 ${status} is not a draft summary`, () =>
    assert.equal(summary(draft({ status })), null));
test("K1.11 another author's draft is not exposed", () =>
  assert.equal(summary(draft({ author: "manager" })), null));
test("K1.11 missing ID never falls back to latest", () =>
  assert.equal(
    summarizeKnowledgeSubmission("hr", "ready", false, [draft()], "missing"),
    null,
  ));
test("K1.11 ambiguous duplicate ID fails closed", () =>
  assert.equal(
    summarizeKnowledgeSubmission(
      "hr",
      "ready",
      false,
      [draft(), draft()],
      "saved-exact",
    ),
    null,
  ));
for (const number of [0, -1, 1.5, NaN])
  test(`K1.11 invalid version ${number}`, () =>
    assert.equal(summary(draft({ number })), null));
test("K1.11 missing article fails closed", () =>
  assert.equal(summary(draft({ articleId: "" })), null));
for (const field of knowledgeComparisonFields)
  test(`K1.11 exact original saved ${field}`, () => {
    const r = draft();
    assert.equal(
      summary(r)?.fields.find((f) => f.field === field)?.value,
      r[field],
    );
  });
test("K1.11 original field order without extra metadata", () => {
  const s = summary();
  assert.deepEqual(
    s?.fields.map((f) => f.field),
    knowledgeComparisonFields,
  );
  assert.doesNotMatch(
    JSON.stringify(s),
    /PRIVATE|sourceIds|reason|reviewer|author|status/,
  );
});
test("K1.11 absent source location is editor-compatible empty value", () =>
  assert.equal(
    summary(draft({ sourceLocation: undefined }))?.fields.find(
      (f) => f.field === "sourceLocation",
    )?.value,
    "",
  ));
test("K1.11 incomplete values do not masquerade as submit eligibility", () => {
  const r = draft({
    title: "",
    body: "",
    category: "",
    audience: "",
    start: "",
    end: "bad-day",
    sourceLabel: "",
    sourceLocation: undefined,
    sourcesConfirmed: false,
  });
  assert.equal(summary(r)?.fields.length, 10);
  assert.doesNotMatch(
    JSON.stringify(summary(r)),
    /eligible|valid|approved|canSubmit/,
  );
});
test("K1.11 wrong runtime field type fails closed", () =>
  assert.equal(
    summary(draft({ sourcesConfirmed: "true" as unknown as boolean })),
    null,
  ));
test("K1.11 summary cannot mutate revision or source associations", () => {
  const r = draft(),
    before = JSON.stringify(r),
    s = summary(r)!;
  s.fields[0].value = "CHANGED";
  assert.equal(JSON.stringify(r), before);
});
test("K1.11 exact selected snapshot is independent of history and list order", () => {
  const saved = draft(),
    other = draft({
      id: "other",
      articleId: "other-article",
      number: 8,
      title: "OTHER_PRIVATE",
    });
  assert.deepEqual(
    summarizeKnowledgeSubmission(
      "hr",
      "ready",
      false,
      [other, saved],
      saved.id,
    ),
    summary(saved),
  );
});
function render(role: Role, vi = false, busy = false, dirty = false) {
  return renderToStaticMarkup(
    createElement(
      WorkspaceContext.Provider,
      {
        value: {
          role,
          t: (zh: string, vn: string) => (vi ? vn : zh),
        } as Workspace,
      },
      createElement(KnowledgeSubmissionCheck, {
        revisionId: "saved-exact",
        revisions: [draft()],
        status: "ready",
        busy,
        dirty,
        day: "2026-12-07",
      }),
    ),
  );
}
test("K1.11 default collapsed omits all saved content and write controls", () => {
  const html = render("hr", false, false, true);
  assert.match(html, /核对即将提交的已保存版本/);
  assert.doesNotMatch(
    html,
    /SAVED|PRIVATE|k-comparison-content|<pre|<button|<input|<form|open=/,
  );
});
test("K1.11 Vietnamese entry follows original language context", () =>
  assert.match(render("hr", true), /Đối chiếu phiên bản đã lưu sắp gửi/));
for (const role of ["employee", "successor", "manager"] as const)
  test(`K1.11 ${role} cannot render HR private draft summary`, () =>
    assert.equal(render(role), ""));
test("K1.11 busy markup is empty", () =>
  assert.equal(render("hr", false, true), ""));
test("K1.11 integration passes saved projection, not current input", () => {
  const panel = readFileSync(
      new URL("../src/KnowledgePanel.tsx", import.meta.url),
      "utf8",
    ),
    view = readFileSync(
      new URL("../src/KnowledgeSubmissionCheck.tsx", import.meta.url),
      "utf8",
    );
  const call = panel.match(/<KnowledgeSubmissionCheck[\s\S]*?\/>/)?.[0] || "";
  assert.match(call, /revisions=\{k.revisions\}/);
  assert.match(call, /dirty=\{dirty\}/);
  assert.match(call, /day=\{k.day\}/);
  assert.doesNotMatch(call, /fields=/);
  assert.doesNotMatch(
    view,
    /dangerouslySetInnerHTML|localStorage|indexedDB|\.act\(|\.reload\(|runKnowledge|validDay|<button|<input|<textarea|<select/,
  );
});
