import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceContext, type Workspace } from "../src/context";
import { ReferenceCopyButton } from "../src/ReferenceCopyButton";
import { copyReferenceText } from "../src/referenceClipboard";
import { KnowledgeReading } from "../src/KnowledgeReading";
import { knowledgeReference, type KnowledgeHit } from "../src/knowledgeSearch";

for (const text of [
  "article-id / revision-id · v1",
  "班车\nBùi Thị Ngọc\n2026-12-07",
  "  giữ khoảng trắng\r\n\n",
  "A\u0301 / Á",
  "VN-007 | archive-id | contract | 2026-12-07T00:00:00.000Z",
])
  test(`copies reference exactly: ${JSON.stringify(text)}`, async () => {
    const writes: string[] = [];
    assert.equal(
      await copyReferenceText(text, async (v) => {
        writes.push(v);
      }),
      "copied",
    );
    assert.deepEqual(writes, [text]);
  });

for (const copyAvailable of [true, false])
  test(`original knowledge reader keeps exact readonly citation and respects readiness: ${copyAvailable}`, () => {
    const hit: KnowledgeHit = {
      id: "revision-current",
      articleId: "article-current",
      number: 2,
      title: "合成班车",
      body: "Published body",
      tags: "",
      category: "welfare",
      audience: "all",
      start: "2026-12-01",
      end: "",
      sourceLabel: "Reviewed label",
      author: "hr",
      matches: [],
    };
    const before = JSON.stringify(hit);
    const html = renderToStaticMarkup(
      createElement(
        WorkspaceContext.Provider,
        { value: { role: "hr", t: (zh: string) => zh } as Workspace },
        createElement(KnowledgeReading, {
          hit,
          day: "2026-12-07",
          request: 1,
          copyAvailable,
        }),
      ),
    );
    assert.ok(html.includes(knowledgeReference(hit, "2026-12-07")));
    assert.ok(html.includes('readOnly=""') || html.includes('readonly=""'));
    assert.ok(html.includes("复制知识版本引用"));
    assert.equal(html.includes('disabled=""'), !copyAvailable);
    assert.equal(JSON.stringify(hit), before);
  });
for (const text of ["", " ", "\n\t"])
  test(`empty reference does not write: ${JSON.stringify(text)}`, async () => {
    assert.equal(
      await copyReferenceText(text, async () => {
        throw Error("Must not write");
      }),
      "manual",
    );
  });
test("missing Clipboard API provides manual fallback", async () =>
  assert.equal(await copyReferenceText("visible-reference"), "manual"));
test("denied clipboard does not claim success or expose error", async () =>
  assert.equal(
    await copyReferenceText("visible-reference", async () => {
      throw new Error("PRIVATE_BROWSER_ERROR");
    }),
    "manual",
  ));
test("synchronous writer failure also falls back", async () =>
  assert.equal(
    await copyReferenceText("visible-reference", () => {
      throw Error("PRIVATE");
    }),
    "manual",
  ));
test("no fallback write or retry after rejection", async () => {
  let calls = 0;
  assert.equal(
    await copyReferenceText("visible-reference", async () => {
      calls++;
      throw Error("denied");
    }),
    "manual",
  );
  assert.equal(calls, 1);
});
test("copy resolves only after the writer confirms completion", async () => {
  let resolve!: () => void;
  const waiting = new Promise<void>((done) => {
    resolve = done;
  });
  let finished = false;
  const result = copyReferenceText("visible-reference", () => waiting).then(
    (r) => {
      finished = true;
      return r;
    },
  );
  await Promise.resolve();
  assert.equal(finished, false);
  resolve();
  assert.equal(await result, "copied");
});
test("late rejection is a manual fallback", async () => {
  let reject!: (error: Error) => void;
  const waiting = new Promise<void>((_done, fail) => {
    reject = fail;
  });
  const result = copyReferenceText("visible-reference", () => waiting);
  reject(Error("denied"));
  assert.equal(await result, "manual");
});
for (const [available, text] of [
  [true, "PRIVATE_VISIBLE_REFERENCE"],
  [false, "PRIVATE_VISIBLE_REFERENCE"],
  [true, ""],
] as const)
  test(`button is non-submit and never embeds reference text: ${available}/${!!text}`, () => {
    const html = renderToStaticMarkup(
      createElement(
        WorkspaceContext.Provider,
        { value: { role: "hr", t: (zh: string) => zh } as Workspace },
        createElement(ReferenceCopyButton, {
          text,
          available,
          label: ["复制引用", "Sao chép"],
        }),
      ),
    );
    assert.ok(html.includes('type="button"'));
    assert.ok(!html.includes("PRIVATE_VISIBLE_REFERENCE"));
    assert.equal(html.includes('disabled=""'), !available || !text);
    assert.ok(!html.includes("引用已复制"));
  });
