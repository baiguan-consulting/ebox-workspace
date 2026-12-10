import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceContext, type Workspace } from "../src/context";
import { TaskKnowledgeReference } from "../src/TaskKnowledge";
import { canHandle, createFlow, type Role } from "../src/workflow";
import { emptyKnowledge, runKnowledge } from "../src/knowledge";
import { searchKnowledge, type KnowledgeSearch } from "../src/knowledgeSearch";
import type { RecruitmentKnowledgeReader } from "../src/RecruitmentKnowledge";

const day = "2026-12-04";
function knowledge() {
  let s = emptyKnowledge();
  const asset = {
    id: "asset-k13",
    name: "PRIVATE_FILENAME.txt",
    kind: "txt" as const,
    text: "PRIVATE_RAW",
    hash: "a".repeat(64),
    creator: "hr" as const,
    at: day + "T02:00:00Z",
  };
  s = runKnowledge(s, "hr", { type: "intake", asset }, day);
  s = runKnowledge(s, "hr", { type: "draft", assetId: asset.id }, day);
  const id = s.revisions[0].id;
  s = runKnowledge(
    s,
    "hr",
    {
      type: "edit",
      id,
      fields: {
        title: "K13 服务核对指引",
        body: "原文 <script>unsafe</script>\n服务流程",
        tags: "对账",
        category: "service",
        audience: "all",
        start: day,
        end: "",
        sourceLabel: "经复核公开标签",
        sourceLocation: "PRIVATE_LOCATION",
        sourcesConfirmed: true,
      },
    },
    day,
  );
  s = runKnowledge(s, "hr", { type: "submit", id }, day);
  return runKnowledge(s, "manager", { type: "publish", id }, day);
}
const published = knowledge();
function render({
  role = "hr",
  vi = false,
  taskId = "AD-018",
  missing = false,
  done = false,
  status = "ready",
  error,
}: {
  role?: Role;
  vi?: boolean;
  taskId?: string;
  missing?: boolean;
  done?: boolean;
  status?: RecruitmentKnowledgeReader["status"];
  error?: KnowledgeSearch["error"];
} = {}) {
  const flow = createFlow();
  if (missing) flow.tasks = flow.tasks.filter((t) => t.id !== taskId);
  if (done) flow.tasks.find((t) => t.id === taskId)!.status = "done";
  const before = JSON.stringify({ flow, published });
  let calls = 0;
  const reader: RecruitmentKnowledgeReader = {
    status,
    busy: false,
    day,
    search: (q, c) => {
      calls++;
      return { ...searchKnowledge(published, role, day, q, c), error };
    },
    reload: async () => {
      throw new Error("render must not reload");
    },
  };
  const html = renderToStaticMarkup(
    createElement(
      WorkspaceContext.Provider,
      {
        value: {
          role,
          flow,
          tasks: flow.tasks,
          t: (zh: string, vn: string) => (vi ? vn : zh),
        } as Workspace,
      },
      createElement(TaskKnowledgeReference, { taskId, reader }),
    ),
  );
  assert.equal(JSON.stringify({ flow, published }), before);
  return { html, calls, flow };
}
for (const role of ["manager", "hr", "successor"] as const)
  test(`K1.3 ${role} reads only the current task's filtered knowledge reference`, () => {
    const { html, calls } = render({ role });
    assert.equal(calls, 1);
    assert.match(html, /AD-018 · v1/);
    assert.match(html, /事项知识参考/);
    assert.match(html, /K13 服务核对指引/);
    assert.doesNotMatch(html, /PRIVATE_|HR-026|BGOne/);
  });
test("K1.3 employee cannot use task references even with an injected task projection", () => {
  const { html, calls } = render({ role: "employee" });
  assert.equal(html, "");
  assert.equal(calls, 0);
});
test("K1.3 missing task stops before querying and does not reconstruct it", () => {
  const { html, calls } = render({ missing: true });
  assert.equal(html, "");
  assert.equal(calls, 0);
});
test("K1.3 unknown task identifiers do not search by title or fallback to a different task", () => {
  const { html, calls } = render({ taskId: "unknown" });
  assert.equal(html, "");
  assert.equal(calls, 0);
});
test("K1.3 completed task reference is read-only and cannot reopen the task", () => {
  const { html, flow } = render({ done: true });
  assert.match(html, /事项知识参考/);
  assert.equal(flow.tasks.find((t) => t.id === "AD-018")!.status, "done");
  assert.doesNotMatch(html, /办结原事项|确认当前版本/);
});
test("K1.3 non-handler reference access does not change original handling rights", () => {
  for (const role of ["manager", "successor"] as const) {
    const { flow } = render({ role });
    assert.equal(
      canHandle(
        role,
        flow.tasks.find((t) => t.id === "AD-018")!,
      ),
      false,
    );
  }
});
test("K1.3 handover does not confer knowledge maintenance or change knowledge readership", () => {
  const { html } = render({ role: "successor", taskId: "AD-021" });
  assert.match(html, /AD-021 · v1/);
  assert.match(html, /责任交接不转移知识维护权/);
  assert.doesNotMatch(html, /提交复核|复核发布|保存草稿|添加资料/);
});
for (const status of ["loading", "blocked"] as const)
  test(`K1.3 ${status} hides all knowledge results without querying`, () => {
    const { html, calls } = render({ status });
    assert.equal(calls, 0);
    assert.doesNotMatch(
      html,
      /K13 服务核对指引|经复核公开标签|k-row|k-reading/,
    );
    assert.match(html, status === "loading" ? /正在读取知识/ : /请勿重置/);
  });
test("K1.3 query errors fail closed even if filtered results were supplied", () => {
  const { html } = render({ error: "too-long" });
  assert.match(html, /role="alert"/);
  assert.doesNotMatch(html, /K13 服务核对指引|k-row|k-reading/);
});
test("K1.3 references are neither attachments, material receipt nor payment evidence", () => {
  const { html } = render();
  for (const text of [
    "没有自动关联",
    "不证明适用",
    "不是本事项附件、发票或已收到材料",
    "材料齐备、审批通过、服务完成或已付款",
    "不自动填写处理说明",
    "不审批或推进事项",
    "不是实时 AI",
  ])
    assert.ok(html.includes(text), text);
});
test("K1.3 Vietnamese boundaries preserve the same scope", () => {
  const { html } = render({ vi: true });
  for (const text of [
    "Chỉ đọc",
    "chưa được tự liên kết",
    "không chứng minh phù hợp",
    "không phải tệp đính kèm",
    "không chuyển quyền quản lý tri thức",
    "không phải AI trực tiếp",
  ])
    assert.ok(html.includes(text), text);
});
test("K1.3 all reference buttons are non-submit and do not create nested dialogs/forms", () => {
  const { html } = render();
  const buttons = html.match(/<button\b[^>]*>/g)!;
  assert.equal(buttons.length, 2);
  for (const button of buttons) assert.match(button, /type="button"/);
  assert.doesNotMatch(html, /<form|<dialog|type="submit"/);
});
test("K1.3 current detail and original vendor page share the same read-only component", () => {
  const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
  const work = readFileSync(
    new URL("../src/Workbenches.tsx", import.meta.url),
    "utf8",
  );
  assert.equal(
    (app.match(/<TaskKnowledge taskId=\{task.id\}/g) || []).length,
    1,
  );
  assert.equal(
    (work.match(/<TaskKnowledge taskId=\{task.id\}/g) || []).length,
    1,
  );
  assert.ok(
    work.indexOf("<TaskKnowledge") > work.indexOf("export function VendorCase"),
  );
  const component = readFileSync(
    new URL("../src/TaskKnowledge.tsx", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(
    component,
    /\.act\(|localStorage|indexedDB|fetch\(|navigate\(/,
  );
});
test("K1.3 task return draft participates in existing unsaved-change and close guards", () => {
  const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
  assert.match(app, /useUnsavedChanges\(returning && !!reason.trim\(\)\)/);
  assert.match(
    app,
    /detail.kind === "task" \|\|[\s\S]{0,120}!confirmLeave\(\)/,
  );
});
