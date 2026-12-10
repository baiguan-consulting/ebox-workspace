import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceContext, type Workspace } from "../src/context";
import { KnowledgeReviewCheck } from "../src/KnowledgeReviewCheck";
import {
  emptyKnowledge,
  runKnowledge,
  publishedKnowledge,
  type Article,
  type Revision,
  type KnowledgeCommand,
} from "../src/knowledge";
import {
  previewKnowledgeReviewReversal,
  type ReviewReversal,
} from "../src/knowledgeReviewImpact";
import type { Role } from "../src/workflow";

const review: Revision = {
  id: "review-exact",
  articleId: "article",
  number: 2,
  author: "hr",
  status: "review",
  title: "待复核 <script> TITLE",
  category: "welfare",
  body: "PRIVATE_BODY",
  tags: "PRIVATE_TAGS",
  audience: "night",
  start: "2026-12-08",
  end: "",
  sourceIds: ["PRIVATE_SOURCE"],
  sourceLabel: "PRIVATE_LABEL",
  sourceLocation: "PRIVATE_LOCATION",
  sourcesConfirmed: true,
  reason: "PRIVATE_REASON",
};
const published: Revision = {
  ...review,
  id: "published-exact",
  number: 1,
  status: "published",
  audience: "all",
  title: "PRIVATE_PUBLISHED_TITLE",
};
const article: Article = {
  id: "article",
  owner: "hr",
  current: published.id,
  withdrawn: false,
};
const preview = (
  a: Article = article,
  r: Revision = review,
  others: Revision[] = [published],
  action: ReviewReversal = "return",
  role: Role = "manager",
) =>
  previewKnowledgeReviewReversal(
    role,
    "ready",
    false,
    action,
    [a],
    [r, ...others],
    r.id,
  );
const valid = (value = preview()) => {
  assert.ok(value?.available);
  return value;
};

test("K1.14 return targets exact review rather than published pointer", () => {
  assert.deepEqual(valid().target, {
    id: review.id,
    number: 2,
    title: review.title,
  });
  assert.deepEqual(valid().published, {
    id: published.id,
    number: 1,
    withdrawn: false,
  });
  assert.equal(valid().action, "return");
});
test("K1.14 own HR review can preview cancel but not return", () => {
  assert.equal(
    valid(preview(article, review, [published], "cancel", "hr")).action,
    "cancel",
  );
  assert.equal(preview(article, review, [published], "return", "hr"), null);
});
test("K1.14 manager can cancel own review but cannot self-review", () => {
  const r = { ...review, author: "manager" as const },
    a = { ...article, owner: "manager" as const, current: undefined };
  assert.ok(valid(preview(a, r, [], "cancel", "manager")));
  assert.equal(preview(a, r, [], "return", "manager"), null);
  assert.equal(preview(a, r, [], "cancel", "hr"), null);
});
test("K1.14 manager cannot cancel someone else's review", () =>
  assert.equal(preview(article, review, [published], "cancel"), null));
for (const role of ["employee", "successor"] as const)
  for (const action of ["return", "cancel"] as const)
    test(`K1.14 ${role}/${action} has no projection`, () =>
      assert.equal(preview(article, review, [published], action, role), null));
for (const status of ["draft", "published", "superseded"] as const)
  test(`K1.14 ${status} is not a review reversal target`, () =>
    assert.equal(preview(article, { ...review, status }), null));
for (const status of ["loading", "blocked"] as const)
  test(`K1.14 ${status} hides cached result`, () =>
    assert.equal(
      previewKnowledgeReviewReversal(
        "manager",
        status,
        false,
        "return",
        [article],
        [review, published],
        review.id,
      ),
      null,
    ));
test("K1.14 busy hides cached result", () =>
  assert.equal(
    previewKnowledgeReviewReversal(
      "manager",
      "ready",
      true,
      "return",
      [article],
      [review, published],
      review.id,
    ),
    null,
  ));
for (const id of ["", "review", ` ${review.id}`, "missing"])
  test(`K1.14 exact selection only ${JSON.stringify(id)}`, () =>
    assert.equal(
      previewKnowledgeReviewReversal(
        "manager",
        "ready",
        false,
        "return",
        [article],
        [review, published],
        id,
      ),
      null,
    ));
test("K1.14 duplicate selected ID has no preview", () =>
  assert.equal(preview(article, review, [review, published]), null));
test("K1.14 missing/duplicate article fail closed", () => {
  for (const articles of [[], [article, article]])
    assert.deepEqual(
      previewKnowledgeReviewReversal(
        "manager",
        "ready",
        false,
        "return",
        articles,
        [review, published],
        review.id,
      ),
      { available: false },
    );
});
test("K1.14 owner mismatch fails closed", () =>
  assert.deepEqual(preview({ ...article, owner: "manager" }), {
    available: false,
  }));
test("K1.14 invalid withdrawn marker fails closed", () =>
  assert.deepEqual(
    preview({ ...article, withdrawn: undefined } as unknown as Article),
    { available: false },
  ));
for (const number of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1])
  test(`K1.14 invalid target number ${number} hidden`, () =>
    assert.equal(preview(article, { ...review, number }), null));
test("K1.14 absent publication pointer means genuinely no publication", () =>
  assert.equal(
    valid(preview({ ...article, current: undefined }, review, [])).published,
    null,
  ));
test("K1.14 no pointer plus withdrawn cannot masquerade as first publication", () =>
  assert.deepEqual(
    preview({ ...article, current: undefined, withdrawn: true }, review, []),
    { available: false },
  ));
test("K1.14 withdrawn publication is a saved pointer, never restored", () =>
  assert.deepEqual(valid(preview({ ...article, withdrawn: true })).published, {
    id: published.id,
    number: 1,
    withdrawn: true,
  }));
test("K1.14 missing exact current never falls back to latest or same title", () =>
  assert.deepEqual(
    preview({ ...article, current: "MISSING" }, review, [
      published,
      { ...published, id: "LATEST", number: 90 },
    ]),
    { available: false },
  ));
test("K1.14 duplicate current cannot be resolved", () =>
  assert.deepEqual(preview(article, review, [published, published]), {
    available: false,
  }));
for (const patch of [
  { articleId: "other" },
  { author: "manager" },
  { status: "superseded" },
  { number: 0 },
])
  test(`K1.14 invalid current ${Object.keys(patch)[0]} fails closed`, () =>
    assert.deepEqual(
      preview(article, review, [{ ...published, ...patch } as Revision]),
      { available: false },
    ));
test("K1.14 exact current wins over unrelated latest", () =>
  assert.equal(
    valid(
      preview(article, review, [
        published,
        { ...published, id: "LATEST", articleId: "other", number: 90 },
      ]),
    ).published?.id,
    published.id,
  ));
test("K1.14 output excludes body, sources, reasons and publication settings", () => {
  const text = JSON.stringify(valid());
  for (const token of [
    "PRIVATE_",
    "night",
    "2026-12-08",
    "canReturn",
    "canCancel",
    "readable",
  ])
    assert.ok(!text.includes(token));
  assert.deepEqual(Object.keys(valid()).sort(), [
    "action",
    "articleId",
    "available",
    "published",
    "target",
  ]);
});
test("K1.14 raw title whitespace retained and input not mutated", () => {
  const r = { ...review, title: "  Xe ca\r\n " },
    before = structuredClone({ r, article });
  const result = valid(preview(article, r));
  assert.equal(result.target.title, r.title);
  result.target.title = "changed";
  assert.deepEqual({ r, article }, before);
});

function legalReview() {
  const day = "2026-12-08",
    text = "K114_SYNTHETIC_BODY";
  let state = emptyKnowledge();
  const apply = (role: Role, c: KnowledgeCommand) => {
    state = runKnowledge(state, role, c, day);
  };
  const asset = {
    id: crypto.randomUUID(),
    name: "K114_SYNTHETIC.txt",
    kind: "txt" as const,
    text,
    creator: "hr" as const,
    hash: createHash("sha256").update(text).digest("hex"),
    at: day + "T01:00:00.000Z",
  };
  apply("hr", { type: "intake", asset });
  apply("hr", { type: "draft", assetId: asset.id });
  let r = state.revisions.at(-1)!;
  apply("hr", {
    type: "edit",
    id: r.id,
    fields: {
      ...r,
      title: "K114_SYNTHETIC",
      category: "welfare",
      audience: "all",
      start: day,
      sourceLabel: "K114_PUBLIC_LABEL",
      sourceLocation: "line 1",
      sourcesConfirmed: true,
    },
  });
  apply("hr", { type: "submit", id: r.id });
  apply("manager", { type: "publish", id: r.id });
  const oldId = r.id;
  apply("hr", { type: "next", id: oldId });
  r = state.revisions.at(-1)!;
  apply("hr", {
    type: "edit",
    id: r.id,
    fields: { ...r, start: day, sourcesConfirmed: true },
  });
  apply("hr", { type: "submit", id: r.id });
  return { state, id: r.id, oldId, day };
}
test("K1.14 original return changes only selected status/reason, publication stays readable", () => {
  const { state, id, oldId, day } = legalReview(),
    next = runKnowledge(
      state,
      "manager",
      { type: "return", id, reason: " SYNTHETIC_REASON " },
      day,
    );
  assert.deepEqual(next.articles, state.articles);
  assert.deepEqual(next.assets, state.assets);
  assert.deepEqual(
    next.revisions.find((r) => r.id === oldId),
    state.revisions.find((r) => r.id === oldId),
  );
  const expected = structuredClone(state.revisions);
  Object.assign(
    expected.find((r) => r.id === id)!,
    { status: "draft", reason: "SYNTHETIC_REASON" },
  );
  assert.deepEqual(next.revisions, expected);
  assert.equal(next.events.at(-1)?.action, "return");
  assert.equal(next.events.at(-1)?.ref, id);
  assert.equal(publishedKnowledge(next, "employee", day)[0].id, oldId);
});
test("K1.14 original cancel preserves saved return reason and publication pointer", () => {
  const { state, id, day } = legalReview();
  let next = runKnowledge(
    state,
    "manager",
    { type: "return", id, reason: "SYNTHETIC_REASON" },
    day,
  );
  next = runKnowledge(next, "hr", { type: "submit", id }, day);
  const before = structuredClone(next);
  next = runKnowledge(next, "hr", { type: "cancel", id }, day);
  assert.deepEqual(next.articles, before.articles);
  const expected = structuredClone(before.revisions);
  expected.find((r) => r.id === id)!.status = "draft";
  assert.deepEqual(next.revisions, expected);
  assert.equal(next.events.at(-1)?.action, "cancel");
});
test("K1.14 original return still requires reason and never creates automatic resubmission", () => {
  const { state, id, day } = legalReview();
  assert.throws(() =>
    runKnowledge(state, "manager", { type: "return", id, reason: " " }, day),
  );
  const next = runKnowledge(
    state,
    "manager",
    { type: "return", id, reason: "SYNTHETIC" },
    day,
  );
  assert.equal(next.version, state.version + 1);
  assert.equal(next.revisions.length, state.revisions.length);
  assert.equal(next.revisions.find((r) => r.id === id)?.status, "draft");
});
function render(role: Role, action: ReviewReversal, vi = false) {
  return renderToStaticMarkup(
    createElement(
      WorkspaceContext.Provider,
      {
        value: {
          role,
          t: (zh: string, vn: string) => (vi ? vn : zh),
        } as Workspace,
      },
      createElement(KnowledgeReviewCheck, {
        action,
        selectedId: review.id,
        articles: [article],
        revisions: [review, published],
        status: "ready",
        busy: false,
      }),
    ),
  );
}
test("K1.14 UI defaults collapsed without target values or action controls", () => {
  const html = render("manager", "return");
  assert.ok(html.includes("核对退回修改的影响"));
  for (const token of [
    review.id,
    review.title,
    "PRIVATE_",
    "k-comparison-content",
    "<button",
    "<input",
    "<textarea",
    'open=""',
  ])
    assert.ok(!html.includes(token));
});
test("K1.14 bilingual cancel summary and role boundaries", () => {
  assert.ok(
    render("hr", "cancel", true).includes("Đối chiếu tác động rút đề nghị"),
  );
  assert.equal(render("manager", "cancel"), "");
  assert.equal(render("hr", "return"), "");
});
test("K1.14 integration uses controller projections and view has no command or storage", () => {
  const panel = readFileSync(
      new URL("../src/KnowledgePanel.tsx", import.meta.url),
      "utf8",
    ),
    view = readFileSync(
      new URL("../src/KnowledgeReviewCheck.tsx", import.meta.url),
      "utf8",
    );
  for (const action of ["return", "cancel"])
    assert.ok(panel.includes(`action="${action}"`));
  assert.doesNotMatch(
    view,
    /dangerouslySetInnerHTML|localStorage|indexedDB|\.act\(|\.reload\(|runKnowledge|<button|<input|<textarea|<select/,
  );
});
