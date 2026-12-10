import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceContext, type Workspace } from "../src/context";
import {
  RecruitmentKnowledgeReference,
  type RecruitmentKnowledgeReader,
} from "../src/RecruitmentKnowledge";
import type { KnowledgeHit, KnowledgeSearch } from "../src/knowledgeSearch";
import type { Role } from "../src/workflow";

const hit: KnowledgeHit = {
  id: "revision-k12",
  articleId: "article-k12",
  number: 2,
  title: "K12 班车 <script>unsafe</script>",
  body: "合成白班说明",
  tags: "shuttle",
  category: "welfare",
  audience: "all",
  start: "2026-12-04",
  end: "",
  sourceLabel: "已复核来源",
  author: "hr",
  matches: [{ field: "body", line: 2, text: "原文 <b>白班</b>" }],
};
function render({
  role = "hr",
  vi = false,
  status = "ready",
  error,
  results = [hit],
}: {
  role?: Role;
  vi?: boolean;
  status?: RecruitmentKnowledgeReader["status"];
  error?: KnowledgeSearch["error"];
  results?: KnowledgeHit[];
} = {}) {
  let calls = 0;
  const reader: RecruitmentKnowledgeReader = {
    status,
    busy: false,
    day: "2026-12-04",
    search: (query, category) => {
      calls++;
      assert.equal(query, "");
      assert.equal(category, "");
      return { terms: [], error, results };
    },
    reload: async () => {
      throw new Error("render must not reload or write");
    },
  };
  const before = JSON.stringify(results);
  const html = renderToStaticMarkup(
    createElement(
      WorkspaceContext.Provider,
      {
        value: {
          role,
          t: (zh: string, vn: string) => (vi ? vn : zh),
        } as Workspace,
      },
      createElement(RecruitmentKnowledgeReference, { reader }),
    ),
  );
  assert.equal(JSON.stringify(results), before);
  return { html, calls };
}
test("K1.2 HR can consult filtered current results without private source fields", () => {
  const { html, calls } = render();
  assert.equal(calls, 1);
  assert.match(html, /v2/);
  assert.match(html, /已复核来源/);
  assert.match(html, /正文第 2 行/);
  assert.doesNotMatch(html, /sourceLocation|sourceIds|reviewer/);
});
for (const role of ["manager", "successor", "employee"] as const)
  test(`K1.2 ${role} gets neither reference entry nor search invocation`, () => {
    assert.deepEqual(render({ role }), { html: "", calls: 0 });
  });
for (const status of ["loading", "blocked"] as const)
  test(`K1.2 ${status} hides all cached results and never invokes search`, () => {
    const { html, calls } = render({ status });
    assert.equal(calls, 0);
    assert.doesNotMatch(html, /unsafe|已复核来源|k-row|k-reading/);
    assert.match(html, status === "loading" ? /正在读取知识/ : /请勿重置/);
  });
for (const error of ["too-long", "unavailable"] as const)
  test(`K1.2 ${error} fails closed even if a reader returns cached results`, () => {
    const { html } = render({ error });
    assert.match(html, /role="alert"/);
    assert.doesNotMatch(html, /unsafe|已复核来源|class="k-row/);
  });
test("K1.2 no result explicitly declines to invent a response", () => {
  const { html } = render({ results: [] });
  assert.match(html, /匹配 0 条/);
  assert.match(html, /不补造回答/);
});
test("K1.2 reference controls cannot submit the containing company form", () => {
  const { html } = render();
  const buttons = html.match(/<button\b[^>]*>/g)!;
  assert.equal(buttons.length, 2);
  for (const button of buttons) assert.match(button, /type="button"/);
  assert.doesNotMatch(html, /<form|<dialog|type="submit"|name="/);
  const source = readFileSync(
    new URL("../src/RecruitmentKnowledge.tsx", import.meta.url),
    "utf8",
  );
  assert.match(source, /e\.key === "Enter"\) e\.preventDefault\(\)/);
});
test("K1.2 plain text excerpts are escaped rather than interpreted", () => {
  const { html } = render();
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /&lt;b&gt;/);
  assert.doesNotMatch(html, /<script>|<b>白班/);
});
test("K1.2 Chinese boundary separates company membership and candidate disclosure", () => {
  const { html } = render();
  for (const text of [
    "尚未与 BGOne",
    "公司、地点、生效期",
    "对外披露授权",
    "员工可读不等于候选人可见",
    "不自动成为招聘承诺",
    "不进入招聘物料",
    "保存新版本",
    "不是实时 AI",
  ])
    assert.ok(html.includes(text), text);
});
test("K1.2 Vietnamese boundary retains the same non-execution scope", () => {
  const { html } = render({ vi: true });
  for (const text of [
    "Chỉ đọc",
    "chưa có liên kết",
    "quyền công bố",
    "không có nghĩa ứng viên",
    "không tự thành cam kết",
    "Không tự điền",
    "lưu bản mới",
  ])
    assert.ok(html.includes(text), text);
});
test("K1.2 only editable R1 company and job contexts embed the reference", () => {
  const source = readFileSync(
    new URL("../src/RecruitmentDesk.tsx", import.meta.url),
    "utf8",
  );
  assert.equal((source.match(/<RecruitmentKnowledge \/>/g) || []).length, 2);
  assert.match(source, /actor === "coordinator" && <RecruitmentKnowledge/);
  assert.match(source, /editable && <RecruitmentKnowledge/);
  const component = readFileSync(
    new URL("../src/RecruitmentKnowledge.tsx", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(
    component,
    /\.act\(|localStorage|indexedDB|runRecruitment|runKnowledge|fetch\(|navigate\(/,
  );
});
