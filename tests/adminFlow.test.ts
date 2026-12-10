import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceContext, type Workspace } from "../src/context";
import { AdminActions, AdminCreate } from "../src/AdminCase";
import { HandoverDesk } from "../src/Workbenches";
import {
  createFlow,
  runFlow,
  validFlow,
  roles,
  type FlowState,
  type FlowCommand,
  type Role,
} from "../src/workflow";
import { validAdminTask, type AdminCommand } from "../src/adminFlow";
import { writeStoredValue, readStoredValue } from "../src/storage";

const at = "2026-12-02T04:00:00.000Z";
const id = "AD-456789";
const create: AdminCommand = {
  type: "createAdmin",
  id,
  kind: "repair",
  title: "合成报修",
  titleVi: "Sửa chữa mẫu",
  request: "DEMO 区域灯具异常，不含真实人员",
  due: "2026-12-03",
};
const run = (s: FlowState, c: FlowCommand, role: Role = "hr") =>
  runFlow(s, role, c, at);
const current = (s: FlowState) => s.tasks.find((t) => t.id === id)!;
function markup(
  component: ReturnType<typeof createElement>,
  flow: FlowState,
  role: Role,
  lang: "zh" | "vi" = "zh",
) {
  const value = {
    role,
    flow,
    tasks: flow.tasks,
    pageMemory: new Map([[`${role}:handover.active`, `admin-${id}`]]),
    t: (zh: string, vi: string) => (lang === "zh" ? zh : vi),
    registerUnsaved: () => {},
    act: () => false,
    lang,
  } as unknown as Workspace;
  return renderToStaticMarkup(
    createElement(WorkspaceContext.Provider, { value }, component),
  );
}
function step(
  s: FlowState,
  type: Exclude<AdminCommand["type"], "createAdmin">,
  note = "",
  role: Role = "hr",
) {
  return run(
    s,
    { type, taskId: id, revision: current(s).admin!.revision, note },
    role,
  );
}
function pending() {
  return step(
    step(
      run(createFlow(), create),
      "saveAdminPlan",
      "DEMO 检查并更换灯具，无真实采购",
    ),
    "submitAdmin",
  );
}
function accepted() {
  const s = pending();
  return run(
    s,
    {
      type: "decide",
      taskId: id,
      version: current(s).version,
      returned: false,
      reason: "",
    },
    "manager",
  );
}
function handover(s: FlowState) {
  s = run(s, { type: "sendHandover" });
  for (const item of s.handover.items)
    s = run(
      s,
      {
        type: "reviewHandover",
        itemId: item.id,
        status: item.id === "vendor" || item.taskId === id ? "gap" : "accepted",
        note: "合成待跟进",
        gapOwner: roles.successor.name,
        gapDue: "2026-12-03",
      },
      "successor",
    );
  s = run(s, { type: "submitHandover" }, "successor");
  return run(
    s,
    {
      type: "confirmHandover",
      version: s.handover.version,
      acknowledgeGaps: true,
    },
    "manager",
  );
}

for (const kind of ["supplies", "repair"] as const)
  test(`${kind}: create only one original task, no other business effects`, () => {
    const before = createFlow();
    const s = run(before, { ...create, kind });
    assert.equal(s.tasks.length, before.tasks.length + 1);
    assert.deepEqual(s.tasks.slice(0, -1), before.tasks);
    for (const key of ["employees", "batches", "vendor", "imports"] as const)
      assert.deepEqual(s[key], before[key]);
    assert.deepEqual(before, createFlow());
    assert.equal(current(s).owner, roles.hr.name);
    assert.equal(current(s).admin!.result, "");
    assert.equal(s.handover.items.at(-1)!.taskId, id);
    assert.equal(s.events.at(-1)!.ref, id);
    assert.ok(validFlow(s));
  });
for (const role of ["manager", "employee"] as const)
  test(`${role} cannot create administrative requests`, () =>
    assert.throws(() => run(createFlow(), create, role)));
for (const patch of [
  { title: " " },
  { request: "" },
  { due: "2026-02-30" },
  { due: "bad" },
  { kind: "__proto__" },
  { id: "AD-018" },
  { id: "AD-abc123" },
  { request: "x".repeat(4001) },
] as const)
  test(`invalid create rejected: ${JSON.stringify(patch).slice(0, 80)}`, () => {
    const s = createFlow();
    const before = structuredClone(s);
    assert.throws(() => run(s, { ...create, ...patch } as AdminCommand));
    assert.deepEqual(s, before);
  });
test("create retry does not duplicate task/event/handover item", () => {
  const s = run(createFlow(), create);
  assert.throws(() => run(s, create));
});
test("successor-created requests stay successor-owned and outside predecessor package", () => {
  const s = run(createFlow(), create, "successor");
  assert.equal(current(s).owner, roles.successor.name);
  assert.equal(s.handover.items.length, 4);
  assert.throws(() => step(s, "saveAdminPlan", "DEMO plan"));
  assert.ok(validFlow(step(s, "saveAdminPlan", "DEMO plan", "successor")));
});
for (const stage of ["review", "ready", "confirmed"] as const)
  test(`creation does not silently expand ${stage} handover scope`, () => {
    const before = handover(createFlow());
    before.handover.stage = stage;
    const s = run(before, create);
    assert.deepEqual(s.handover, before.handover);
  });
test("plan save and submit are separate, stale saves and duplicate submit fail", () => {
  let s = run(createFlow(), create);
  assert.throws(() => step(s, "submitAdmin"));
  s = step(s, "saveAdminPlan", "合成方案");
  assert.equal(current(s).status, "progress");
  assert.equal(current(s).version, 2);
  assert.throws(() =>
    run(s, { type: "saveAdminPlan", taskId: id, revision: 1, note: "stale" }),
  );
  s = step(s, "submitAdmin");
  assert.equal(current(s).status, "approval");
  assert.equal(current(s).version, 3);
  assert.throws(() => step(s, "saveAdminPlan", "cannot modify under review"));
  assert.throws(() => step(s, "submitAdmin"));
});
test("return reason, correction history and fresh approval version retained", () => {
  let s = pending();
  const version = current(s).version;
  assert.throws(() =>
    run(
      s,
      { type: "decide", taskId: id, version, returned: true, reason: " " },
      "manager",
    ),
  );
  s = run(
    s,
    {
      type: "decide",
      taskId: id,
      version,
      returned: true,
      reason: "DEMO 补充数量",
    },
    "manager",
  );
  const history = [...current(s).history];
  s = step(s, "saveAdminPlan", "DEMO 补充两件");
  s = step(s, "submitAdmin");
  assert.deepEqual(current(s).history.slice(0, history.length), history);
  assert.throws(() =>
    run(
      s,
      { type: "decide", taskId: id, version, returned: false, reason: "" },
      "manager",
    ),
  );
  s = run(
    s,
    {
      type: "decide",
      taskId: id,
      version: current(s).version,
      returned: false,
      reason: "",
    },
    "manager",
  );
  assert.equal(current(s).status, "progress");
  assert.ok(validFlow(s));
});
for (const role of ["hr", "successor", "employee"] as const)
  test(`${role} cannot approve`, () => {
    const s = pending();
    assert.throws(() =>
      run(
        s,
        {
          type: "decide",
          taskId: id,
          version: current(s).version,
          returned: false,
          reason: "",
        },
        role,
      ),
    );
  });
for (const type of [
  "saveAdminResult",
  "waitAdmin",
  "resumeAdmin",
  "finishAdmin",
] as const)
  test(`${type} cannot bypass approval`, () =>
    assert.throws(() =>
      step(run(createFlow(), create), type, "DEMO evidence"),
    ));
for (const role of ["manager", "successor", "employee"] as const)
  test(`${role} cannot execute another owner's approved request`, () =>
    assert.throws(() =>
      step(accepted(), "saveAdminResult", "DEMO result", role),
    ));
test("waiting and resume require evidence, do not close or lose approved version", () => {
  let s = accepted();
  const version = current(s).version;
  assert.throws(() => step(s, "waitAdmin", " "));
  s = step(s, "waitAdmin", "DEMO 等待配件，明日跟进");
  assert.equal(current(s).status, "waiting");
  assert.throws(() => step(s, "finishAdmin"));
  assert.throws(() => step(s, "saveAdminResult", "result"));
  assert.throws(() => step(s, "resumeAdmin", ""));
  s = step(s, "resumeAdmin", "DEMO 配件已具备");
  assert.equal(current(s).version, version);
  assert.equal(current(s).decisionVersion, version);
  assert.equal(current(s).status, "progress");
  assert.ok(validFlow(s));
});
test("execution result save is not completion; confirmed completion is terminal", () => {
  let s = accepted();
  const before = structuredClone(s);
  assert.throws(() => step(s, "finishAdmin"));
  assert.throws(() => step(s, "saveAdminResult", " "));
  s = step(s, "saveAdminResult", "DEMO 已更换并人工检查；非实际执行");
  assert.equal(current(s).status, "progress");
  assert.throws(() => step(s, "saveAdminPlan", "cannot replace approved plan"));
  s = step(s, "finishAdmin");
  assert.equal(current(s).status, "done");
  for (const k of ["employees", "batches", "vendor"] as const)
    assert.deepEqual(s[k], before[k]);
  assert.throws(() => step(s, "finishAdmin"));
  assert.throws(() => step(s, "saveAdminResult", "rewrite"));
  assert.ok(validFlow(s));
});
test("original handover transfers only listed unfinished task; approval and original history retained", () => {
  const before = accepted();
  const revision = current(before).admin!.revision;
  let s = handover(before);
  assert.equal(current(s).owner, roles.successor.name);
  assert.equal(current(s).status, "progress");
  assert.equal(current(s).decisionVersion, current(before).decisionVersion);
  assert.deepEqual(
    current(s).history.slice(0, current(before).history.length),
    current(before).history,
  );
  assert.throws(() => step(s, "saveAdminResult", "old owner"));
  assert.throws(() =>
    run(
      s,
      { type: "saveAdminResult", taskId: id, revision, note: "stale" },
      "successor",
    ),
  );
  s = step(s, "saveAdminResult", "DEMO 接任者核验结果", "successor");
  s = step(s, "finishAdmin", "", "successor");
  const item = s.handover.items.find((i) => i.taskId === id)!;
  assert.equal(item.status, "gap");
  assert.equal(item.resolved, true);
  assert.equal(item.note, "合成待跟进");
  assert.ok(validFlow(s));
});
test("closed administrative item is not transferred again", () => {
  const done = step(
    step(accepted(), "saveAdminResult", "DEMO result"),
    "finishAdmin",
  );
  const s = handover(done);
  assert.deepEqual(current(s), current(done));
});
test("old persisted aggregate remains valid with no migration", () => {
  const s = createFlow();
  assert.ok(validFlow(s));
  assert.ok(s.tasks.every((t) => !t.admin));
});
test("resubmitting a returned unchanged plan still requires a fresh approval version", () => {
  let s = pending();
  const version = current(s).version;
  s = run(
    s,
    {
      type: "decide",
      taskId: id,
      version,
      returned: true,
      reason: "DEMO 再核对",
    },
    "manager",
  );
  s = step(s, "submitAdmin");
  assert.equal(current(s).version, version + 1);
  assert.throws(() =>
    run(
      s,
      { type: "decide", taskId: id, version, returned: false, reason: "" },
      "manager",
    ),
  );
  assert.ok(validFlow(s));
});
test("pending approval survives handover but execution stays blocked until original manager approval", () => {
  let s = handover(pending());
  assert.equal(current(s).status, "approval");
  assert.throws(() => step(s, "saveAdminResult", "DEMO", "successor"));
  s = run(
    s,
    {
      type: "decide",
      taskId: id,
      version: current(s).version,
      returned: false,
      reason: "",
    },
    "manager",
  );
  assert.ok(validFlow(step(s, "saveAdminResult", "DEMO 结果", "successor")));
});
test("create whitelists fields and stores no unexpected private payload", () => {
  const s = run(createFlow(), {
    ...create,
    privatePayload: "PRIVATE_NOT_COPIED",
    result: "fake",
  } as AdminCommand);
  assert.equal(JSON.stringify(s).includes("PRIVATE_NOT_COPIED"), false);
  assert.equal(current(s).admin!.result, "");
});
test("ambiguous existing handover link is rejected before creating another object", () => {
  const s = createFlow();
  s.handover.items.push({
    ...s.handover.items[0],
    id: "unrelated",
    taskId: id,
  });
  assert.throws(() => run(s, create));
});
for (const change of [
  (t: any) => (t.detailZh = "different source"),
  (t: any) => (t.decisionVersion = 100),
  (t: any) => {
    t.approvalDecision = "approved";
    t.decisionVersion = t.version;
    t.status = "approval";
  },
  (t: any) => (t.admin.plan = ""),
  (t: any) => (t.owner = roles.manager.name),
])
  test(`invalid approval/source/owner is rejected: ${change.toString()}`, () => {
    const s = accepted();
    change(current(s));
    assert.equal(validFlow(s), false);
  });
for (const change of [
  (t: any) => (t.admin.kind = "__proto__"),
  (t: any) => (t.admin.revision = -1),
  (t: any) => (t.admin.plan = 3),
  (t: any) => (t.admin.request = ""),
  (t: any) => (t.status = "done"),
  (t: any) => (t.admin.result = "unapproved"),
  (t: any) => (t.due = "2026-02-30"),
])
  test(`damaged administrative record is rejected ${change.toString()}`, () => {
    const s = run(createFlow(), create);
    change(current(s));
    assert.equal(validAdminTask(current(s)), false);
    assert.equal(validFlow(s), false);
  });
test("ambiguous IDs and invalid links are rejected rather than repaired", () => {
  const s = run(createFlow(), create);
  s.tasks.push(structuredClone(current(s)));
  assert.equal(validFlow(s), false);
  const b = run(createFlow(), create);
  b.batches[0].taskId = id;
  assert.equal(validFlow(b), false);
});
test("single aggregate write failure leaves persisted input unchanged, retry creates one task", () => {
  let saved = JSON.stringify(createFlow());
  let fail = true;
  const storage = {
    getItem: () => saved,
    setItem: (_k: string, v: string) => {
      if (fail) throw Error("synthetic quota");
      saved = v;
    },
  };
  const initial = readStoredValue(
    storage,
    "isolated",
    createFlow(),
    validFlow,
  ).value;
  const next = run(initial, create);
  assert.equal(writeStoredValue(storage, "isolated", next), false);
  assert.deepEqual(JSON.parse(saved), initial);
  fail = false;
  assert.equal(
    writeStoredValue(storage, "isolated", run(initial, create)),
    true,
  );
  assert.equal(
    JSON.parse(saved).tasks.filter((t: any) => t.id === id).length,
    1,
  );
});
for (const role of ["hr", "successor", "manager", "employee"] as const)
  for (const lang of ["zh", "vi"] as const)
    test(`${role}/${lang} administrative execution controls follow current owner`, () => {
      const s = accepted();
      const html = markup(
        createElement(AdminActions, { task: current(s) }),
        s,
        role,
        lang,
      );
      const action = lang === "zh" ? "保存执行结果" : "Lưu kết quả thực hiện";
      assert.equal(html.includes(action), role === "hr");
      assert.ok(html.includes("DEMO"));
    });
for (const lang of ["zh", "vi"] as const)
  test(`${lang} new form keeps fields empty and handler read-only`, () => {
    const s = createFlow();
    const html = markup(
      createElement(AdminCreate, { close: () => {} }),
      s,
      "hr",
      lang,
    );
    assert.match(html, /readonly=""/i);
    assert.ok(html.includes('disabled=""'));
    assert.ok(html.includes("Nguyễn Thị Mai"));
    assert.ok(!html.includes('value="2026-12-03"'));
  });
for (const lang of ["zh", "vi"] as const)
  test(`${lang} administrative handover context is not mislabeled as onboarding`, () => {
    const s = run(createFlow(), create);
    const html = markup(createElement(HandoverDesk), s, "hr", lang);
    assert.ok(
      html.includes(lang === "zh" ? "同一行政事项" : "cùng việc hành chính"),
    );
    assert.ok(
      !html.includes(
        lang === "zh" ? "接管后继续在原批次登记" : "tiếp tục trên đợt gốc",
      ),
    );
  });
