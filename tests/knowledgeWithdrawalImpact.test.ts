import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceContext, type Workspace } from "../src/context";
import type { Article, Revision } from "../src/knowledge";
import type { Role } from "../src/workflow";
import {
  knowledgeWithdrawalFields,
  previewKnowledgeWithdrawal,
} from "../src/knowledgeWithdrawalImpact";
import { KnowledgeWithdrawalCheck } from "../src/KnowledgeWithdrawalCheck";

const revision = (patch: Partial<Revision> = {}): Revision => ({
  id: "current",
  articleId: "article",
  number: 2,
  author: "hr",
  status: "published",
  reviewer: "manager",
  title: "当前标题 <img src=x>",
  category: "welfare",
  body: "PRIVATE_BODY",
  tags: "PRIVATE_TAGS",
  audience: "all",
  start: "2026-12-08",
  end: "",
  sourceIds: ["PRIVATE_SOURCE"],
  sourceLabel: "公开标签",
  sourceLocation: "PRIVATE_LOCATION",
  sourcesConfirmed: true,
  reason: "PRIVATE_REASON",
  ...patch,
});
const article = (patch: Partial<Article> = {}): Article => ({
  id: "article",
  owner: "hr",
  current: "current",
  withdrawn: false,
  ...patch,
});
const preview = (
  selected = revision(),
  a = article(),
  others: Revision[] = [],
) =>
  previewKnowledgeWithdrawal(
    "manager",
    "ready",
    false,
    [a],
    [selected, ...others],
    selected.id,
  );

test("K1.13 current selected version identifies actual withdrawal article", () => {
  const r = preview();
  if (r?.kind !== "ready") throw Error("missing impact");
  assert.equal(r.articleId, "article");
  assert.deepEqual(r.target, { id: "current", number: 2 });
  assert.equal(r.viewingIsCurrent, true);
});
for (const status of ["superseded", "review", "draft"] as const)
  test(`K1.13 viewing ${status} never replaces current withdrawal target`, () => {
    const selected = revision({
      id: "viewing",
      number: status === "superseded" ? 1 : 3,
      status,
      title: "OTHER_VIEWING_TITLE",
      audience: "night",
    });
    const r = preview(selected, article(), [revision()]);
    if (r?.kind !== "ready") throw Error("missing impact");
    assert.deepEqual(r.viewing, { id: "viewing", number: selected.number });
    assert.deepEqual(r.target, { id: "current", number: 2 });
    assert.equal(r.viewingIsCurrent, false);
    assert.equal(r.fields.find((f) => f.field === "audience")?.value, "all");
    assert.doesNotMatch(JSON.stringify(r), /OTHER_VIEWING_TITLE|night/);
  });
test("K1.13 exact pointer wins over same-name latest visible history", () => {
  const r = preview(
    revision({ id: "old", number: 1, status: "superseded" }),
    article(),
    [
      revision(),
      revision({
        id: "latest",
        number: 20,
        status: "superseded",
        title: "OTHER_LATEST",
      }),
      revision({ id: "other", articleId: "other-article", number: 8 }),
    ],
  );
  if (r?.kind !== "ready") throw Error("missing impact");
  assert.equal(r.target.id, "current");
  assert.doesNotMatch(JSON.stringify(r), /OTHER_LATEST|other-article/);
});
test("K1.13 expired dates are raw settings, not current readability or eligibility", () => {
  const r = preview(revision({ start: "2026-11-01", end: "2026-11-30" }));
  if (r?.kind !== "ready") throw Error("missing impact");
  assert.equal(r.fields.find((f) => f.field === "end")?.value, "2026-11-30");
  assert.doesNotMatch(
    JSON.stringify(r),
    /eligible|readable|canWithdraw|valid|active/,
  );
});
for (const role of ["hr", "employee", "successor"] as const)
  test(`K1.13 ${role} fails closed`, () =>
    assert.equal(
      previewKnowledgeWithdrawal(
        role,
        "ready",
        false,
        [article()],
        [revision()],
        "current",
      ),
      null,
    ));
for (const status of ["loading", "blocked"] as const)
  test(`K1.13 ${status} hides cached impact`, () =>
    assert.equal(
      previewKnowledgeWithdrawal(
        "manager",
        status,
        false,
        [article()],
        [revision()],
        "current",
      ),
      null,
    ));
test("K1.13 busy hides cached impact", () =>
  assert.equal(
    previewKnowledgeWithdrawal(
      "manager",
      "ready",
      true,
      [article()],
      [revision()],
      "current",
    ),
    null,
  ));
test("K1.13 missing selection no fallback", () =>
  assert.equal(
    previewKnowledgeWithdrawal(
      "manager",
      "ready",
      false,
      [article()],
      [revision()],
      "missing",
    ),
    null,
  ));
test("K1.13 duplicate selection no fallback", () =>
  assert.equal(
    previewKnowledgeWithdrawal(
      "manager",
      "ready",
      false,
      [article()],
      [revision(), revision()],
      "current",
    ),
    null,
  ));
for (const number of [0, -1, 1.5, NaN])
  test(`K1.13 invalid selected version ${number}`, () =>
    assert.equal(preview(revision({ number })), null));
test("K1.13 missing selected article fails closed", () =>
  assert.equal(preview(revision({ articleId: "" })), null));
test("K1.13 invalid selected status fails closed", () =>
  assert.equal(
    preview(revision({ status: "wrong" as Revision["status"] })),
    null,
  ));
test("K1.13 missing article yields generic unavailable without values", () =>
  assert.deepEqual(
    previewKnowledgeWithdrawal(
      "manager",
      "ready",
      false,
      [],
      [revision()],
      "current",
    ),
    { kind: "unavailable" },
  ));
test("K1.13 duplicate article yields generic unavailable", () =>
  assert.deepEqual(
    previewKnowledgeWithdrawal(
      "manager",
      "ready",
      false,
      [article(), article()],
      [revision()],
      "current",
    ),
    { kind: "unavailable" },
  ));
test("K1.13 mismatched article owner fails closed", () =>
  assert.deepEqual(preview(revision(), article({ owner: "manager" })), {
    kind: "unavailable",
  }));
test("K1.13 already withdrawn has no repeat-withdraw tool", () =>
  assert.equal(preview(revision(), article({ withdrawn: true })), null));
test("K1.13 no published pointer has no withdrawal tool, not history fallback", () =>
  assert.equal(
    preview(revision({ status: "review" }), article({ current: undefined }), [
      revision({ id: "history", status: "superseded" }),
    ]),
    null,
  ));
test("K1.13 invisible current yields unavailable without leaking hidden ID", () =>
  assert.deepEqual(
    preview(
      revision({ id: "viewing", status: "review" }),
      article({ current: "PRIVATE_HIDDEN" }),
    ),
    { kind: "unavailable" },
  ));
test("K1.13 duplicate current IDs unavailable", () =>
  assert.deepEqual(
    preview(revision({ id: "viewing", status: "review" }), article(), [
      revision(),
      revision(),
    ]),
    { kind: "unavailable" },
  ));
for (const patch of [
  { articleId: "other" },
  { author: "manager" as const },
  { status: "superseded" as const },
  { number: 0 },
  { title: undefined as unknown as string },
])
  test(`K1.13 malformed current ${JSON.stringify(patch)} unavailable`, () =>
    assert.deepEqual(
      preview(revision({ id: "viewing", status: "review" }), article(), [
        revision(patch),
      ]),
      { kind: "unavailable" },
    ));
for (const field of knowledgeWithdrawalFields)
  test(`K1.13 exact stored current ${field}`, () => {
    const current = revision(),
      r = preview(current);
    if (r?.kind !== "ready") throw Error("missing impact");
    assert.equal(
      r.fields.find((f) => f.field === field)?.value,
      current[field],
    );
  });
test("K1.13 no raw text, internal location, confirmation, sources or reason returned", () =>
  assert.doesNotMatch(
    JSON.stringify(preview()),
    /PRIVATE|body|tags|sourceIds|sourceLocation|sourcesConfirmed|reason|reviewer/,
  ));
test("K1.13 no normalization of stored text or dates", () => {
  const r = preview(revision({ title: "Xe đưa đón\r\n ", end: "" }));
  if (r?.kind !== "ready") throw Error("missing impact");
  assert.equal(r.fields[0].value, "Xe đưa đón\r\n ");
  assert.equal(r.fields.find((f) => f.field === "end")?.value, "");
});
test("K1.13 readonly result not aliasing input revisions/article", () => {
  const current = revision(),
    a = article(),
    before = JSON.stringify({ current, a }),
    result = preview(current, a);
  if (result?.kind !== "ready") throw Error("missing impact");
  result.fields[0].value = "changed";
  assert.equal(JSON.stringify({ current, a }), before);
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
      createElement(KnowledgeWithdrawalCheck, {
        selectedId: "current",
        articles: [article()],
        revisions: [revision()],
        status: "ready",
        busy,
        day: "2026-12-08",
      }),
    ),
  );
}
test("K1.13 default collapsed has no values or write controls", () => {
  const html = render("manager");
  assert.match(html, /核对撤回已发布条目的影响/);
  assert.doesNotMatch(
    html,
    /PRIVATE|current|k-comparison-content|<pre|<button|<input|open=/,
  );
});
test("K1.13 Vietnamese label uses existing language context", () =>
  assert.match(render("manager", true), /Đối chiếu tác động thu hồi/));
for (const role of ["hr", "employee", "successor"] as const)
  test(`K1.13 ${role} markup empty`, () => assert.equal(render(role), ""));
test("K1.13 busy markup empty", () =>
  assert.equal(render("manager", false, true), ""));
test("K1.13 integration readonly and near original reason/withdraw controls", () => {
  const panel = readFileSync(
      new URL("../src/KnowledgePanel.tsx", import.meta.url),
      "utf8",
    ),
    view = readFileSync(
      new URL("../src/KnowledgeWithdrawalCheck.tsx", import.meta.url),
      "utf8",
    );
  assert.match(
    panel,
    /<div className="k-reason">\s*<KnowledgeWithdrawalCheck[\s\S]*?selectedId=\{revision.id\}[\s\S]*?articles=\{k.articles\}[\s\S]*?revisions=\{k.revisions\}/,
  );
  assert.doesNotMatch(
    view,
    /dangerouslySetInnerHTML|localStorage|indexedDB|\.act\(|\.reload\(|runKnowledge|<button|<input|<textarea|<select/,
  );
});
