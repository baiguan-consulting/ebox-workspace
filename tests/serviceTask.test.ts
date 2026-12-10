import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  createServiceTask,
  type ServiceFrame,
  type ServiceAdapter,
  type ServiceResult,
} from "../src/serviceTask";
import {
  adminPlanAdapter,
  adminPlanFrame,
  serviceCapabilities,
  type AdminPlanDraft,
} from "../src/adminPlanAdapter";
import { AdminPlanService } from "../src/AdminPlanService";
import { AdminActions } from "../src/AdminCase";
import { WorkspaceContext, type Workspace } from "../src/context";
import {
  createFlow,
  runFlow,
  validFlow,
  roles,
  type Role,
} from "../src/workflow";

const result: ServiceResult = {
  text: "local suggestion",
  evidence: [{ ref: "object@1", field: "request", value: "synthetic" }],
};
const adapter: ServiceAdapter<{ text: string }> = {
  goal: "test-goal",
  version: "test-1",
  mode: "local-rules",
  objectKinds: ["test"],
  validate: (i) => (i.text.trim() ? null : "missing-input"),
  process: () => result,
};
test("C1 object scope is pinned to its explicit capability", () => {
  let validationCalls = 0;
  let processCalls = 0;
  const scoped: ServiceAdapter<{ text: string }> = {
    ...adapter,
    objectKinds: ["test"],
    validate: (input) => {
      validationCalls++;
      return adapter.validate(input);
    },
    process: (input) => {
      processCalls++;
      return adapter.process(input);
    },
  };
  const f = fixture(scoped);
  f.set({ ...f.get(), object: { kind: "employee", id: "VN-007" } });
  assert.equal(f.runner.prepare(), false);
  assert.equal(f.runner.read().state, "blocked");
  assert.equal(f.runner.read().reason, "not-authorized");
  assert.equal(validationCalls, 0);
  assert.equal(processCalls, 0);
});
test("C1 refuses incomplete authorization envelope before domain validation", () => {
  let validationCalls = 0;
  const scoped = {
    ...adapter,
    validate: (input: { text: string }) => {
      validationCalls++;
      return adapter.validate(input);
    },
  };
  const f = fixture(scoped);
  f.set({ ...f.get(), permissionVersion: "" });
  assert.equal(f.runner.prepare(), false);
  assert.equal(f.runner.read().reason, "not-authorized");
  assert.equal(validationCalls, 0);
});
function fixture(a = adapter) {
  let now: ServiceFrame<{ text: string }> | null = {
    actor: "hr:synthetic",
    workspace: "isolated",
    object: { kind: "test", id: "object" },
    sourceVersion: "source-1",
    permissionVersion: "permission-1",
    input: { text: "synthetic" },
  };
  const runner = createServiceTask(a, () => now);
  return {
    runner,
    get: () => now!,
    set: (v: typeof now) => {
      now = v;
    },
  };
}
test("C1 lifecycle: prepare/run/review/deliver once, no business write", async () => {
  const f = fixture();
  assert.equal(await f.runner.run(), false);
  assert.equal(f.runner.review("no result"), false);
  assert.equal(f.runner.deliver(), null);
  assert.ok(f.runner.prepare());
  assert.equal(f.runner.read().state, "prepared");
  const pending = f.runner.run();
  assert.equal(f.runner.read().state, "running");
  const duplicate = f.runner.run();
  assert.equal(f.runner.prepare(), false);
  assert.equal(await duplicate, false);
  assert.ok(await pending);
  assert.equal(f.runner.read().state, "needs_review");
  assert.equal(f.runner.deliver(), null);
  assert.equal(f.runner.review("   "), false);
  assert.equal(f.runner.review("x".repeat(1001)), false);
  assert.ok(f.runner.review("checked evidence"));
  assert.equal(f.runner.read().review?.actor, "hr:synthetic");
  assert.deepEqual(f.runner.deliver(), result);
  assert.equal(f.runner.deliver(), null);
  assert.equal(f.runner.read().delivered, true);
  assert.equal(f.runner.read().result, undefined);
  assert.equal(f.runner.read().review, undefined);
});
test("C1 rejection clears result, preserves controlled inputs, permits rerun", async () => {
  const f = fixture();
  f.runner.prepare();
  await f.runner.run();
  assert.ok(f.runner.reject());
  assert.equal(f.runner.read().result, undefined);
  assert.equal(f.get().input.text, "synthetic");
  assert.ok(await f.runner.run());
  assert.equal(f.runner.read().attempt, 2);
});
for (const phase of ["prepared", "review", "completed"])
  for (const field of [
    "actor",
    "workspace",
    "object",
    "sourceVersion",
    "permissionVersion",
    "input",
    "denied",
  ])
    test(`C1 ${phase}: ${field} invalidates old input/result/review/delivery`, async () => {
      const f = fixture();
      f.runner.prepare();
      if (phase !== "prepared") await f.runner.run();
      if (phase === "completed") f.runner.review("checked");
      if (field === "denied") f.set(null);
      else if (field === "object")
        f.set({ ...f.get(), object: { kind: "test", id: "another" } });
      else if (field === "input")
        f.set({ ...f.get(), input: { text: "changed" } });
      else f.set({ ...f.get(), [field]: "changed" });
      assert.equal(f.runner.read().state, "blocked");
      assert.equal(f.runner.read().reason, "context-changed");
      assert.equal(f.runner.read().result, undefined);
      assert.equal(f.runner.read().review, undefined);
      assert.equal(f.runner.review("checked"), false);
      assert.equal(f.runner.deliver(), null);
      assert.equal(await f.runner.run(), false);
    });
for (const end of ["change", "dispose", "read-error"])
  test(`C1 late async result cannot restore after ${end}`, async () => {
    let resolve!: (r: ServiceResult) => void;
    let throwRead = false;
    const f = fixture({
      ...adapter,
      process: () =>
        new Promise((r) => {
          resolve = r;
        }),
    });
    const runner =
      end === "read-error"
        ? createServiceTask(
            {
              ...adapter,
              process: () =>
                new Promise<ServiceResult>((r) => {
                  resolve = r;
                }),
            },
            () => {
              if (throwRead) throw Error("PRIVATE");
              return f.get();
            },
          )
        : f.runner;
    runner.prepare();
    const pending = runner.run();
    if (end === "dispose") runner.dispose();
    else if (end === "read-error") throwRead = true;
    else f.set({ ...f.get(), permissionVersion: "revoked" });
    resolve(result);
    assert.equal(await pending, false);
    assert.equal(runner.read().result, undefined);
    assert.equal(runner.read().state, "blocked");
    assert.ok(!JSON.stringify(runner.read()).includes("PRIVATE"));
  });
test("C1 failure is minimal and retry uses retained input", async () => {
  let fail = true;
  const f = fixture({
    ...adapter,
    process: () => {
      if (fail) throw Error("PRIVATE source text");
      return result;
    },
  });
  f.runner.prepare();
  assert.equal(await f.runner.run(), false);
  assert.equal(f.runner.read().state, "failed");
  assert.ok(!JSON.stringify(f.runner.read()).includes("PRIVATE"));
  fail = false;
  assert.ok(f.runner.prepare());
  assert.ok(await f.runner.run());
});
for (const invalid of [
  null,
  {},
  { text: "", evidence: [] },
  { ...result, text: "x".repeat(4001) },
  { text: "ok", evidence: [] },
  { text: "ok", evidence: [{ ref: "", field: "x", value: "y" }] },
])
  test(`C1 invalid result rejected: ${JSON.stringify(invalid).slice(0, 50)}`, async () => {
    const f = fixture({ ...adapter, process: () => invalid as ServiceResult });
    f.runner.prepare();
    assert.equal(await f.runner.run(), false);
    assert.equal(f.runner.read().reason, "invalid-result");
    assert.equal(f.runner.deliver(), null);
  });
test("C1 snapshots and adapter inputs are detached from private state", async () => {
  const f = fixture({
    ...adapter,
    process: (i) => {
      i.text = "MUTATED";
      return structuredClone(result);
    },
  });
  f.runner.prepare();
  await f.runner.run();
  const view = f.runner.read();
  view.result!.text = "FORGED";
  view.state = "completed";
  assert.equal(f.runner.read().result!.text, "local suggestion");
  assert.equal(f.get().input.text, "synthetic");
  assert.equal(f.runner.deliver(), null);
});
test("C1 adapter output is allowlisted, not spread into the result", async () => {
  const f = fixture({
    ...adapter,
    process: () => ({
      ...result,
      private: "SECRET",
      evidence: [{ ...result.evidence[0], extra: "SECRET" }],
    }),
  });
  f.runner.prepare();
  await f.runner.run();
  assert.deepEqual(f.runner.read().result, result);
  assert.ok(!JSON.stringify(f.runner.read()).includes("SECRET"));
});
test("C1 invalidated async run cannot overwrite a newer run", async () => {
  const pending: ((r: ServiceResult) => void)[] = [];
  const f = fixture({
    ...adapter,
    process: () => new Promise((resolve) => pending.push(resolve)),
  });
  f.runner.prepare();
  const old = f.runner.run();
  f.set({ ...f.get(), sourceVersion: "next-version" });
  f.runner.read();
  f.runner.prepare();
  const next = f.runner.run();
  pending[1]({ ...result, text: "new result" });
  assert.ok(await next);
  pending[0]({ ...result, text: "old result" });
  assert.equal(await old, false);
  assert.equal(f.runner.read().result!.text, "new result");
});
test("C1 rule version change invalidates review before reprepare", async () => {
  const capability = { ...adapter };
  const f = fixture(capability);
  f.runner.prepare();
  await f.runner.run();
  f.runner.review("checked");
  capability.version = "test-2";
  assert.equal(f.runner.deliver(), null);
  assert.equal(f.runner.read().state, "blocked");
  assert.ok(f.runner.prepare());
  assert.ok(await f.runner.run());
  assert.equal(f.runner.read().ruleVersion, "test-2");
  assert.equal(f.runner.deliver(), null);
});
test("C1 missing/failed authorization prepares no input or result", () => {
  const f = fixture();
  f.set(null);
  assert.equal(f.runner.prepare(), false);
  assert.equal(f.runner.read().reason, "not-authorized");
  const runner = createServiceTask(adapter, () => {
    throw Error("PRIVATE");
  });
  assert.equal(runner.prepare(), false);
  assert.equal(runner.read().reason, "prepare-failed");
});

const id = "AD-567890";
const at = "2026-12-08T09:00:00.000Z";
test("C1 minimal capability registry has no unknown-goal fallback", () => {
  assert.deepEqual(Object.keys(serviceCapabilities), ["admin-plan"]);
  assert.ok(Object.isFrozen(serviceCapabilities));
  assert.ok(Object.isFrozen(serviceCapabilities["admin-plan"]));
  assert.equal(
    (serviceCapabilities as Record<string, unknown>)["payroll"],
    undefined,
  );
});
const draft: AdminPlanDraft = {
  scope: "DEMO 两盏灯",
  steps: "DEMO 人工核对后更换",
  basis: "DEMO 现场合成记录，尚待审批",
};
function adminFlow() {
  return runFlow(
    createFlow(),
    "hr",
    {
      type: "createAdmin",
      id,
      kind: "repair",
      title: "C1 synthetic",
      titleVi: "C1 mẫu",
      request: "DEMO 两盏灯异常",
      due: "2026-12-09",
    },
    at,
  );
}
const task = (flow: ReturnType<typeof adminFlow>) =>
  flow.tasks.find((t) => t.id === id)!;
for (const role of ["hr", "manager", "successor", "employee", "unknown"])
  test(`C1 A1 object projection: ${role}`, () => {
    const flow = adminFlow();
    const frame = adminPlanFrame(
      flow,
      role as Role,
      true,
      "b2:c1",
      id,
      "original unsaved",
      draft,
    );
    assert.equal(!!frame, role === "hr");
    if (frame) {
      assert.deepEqual(
        Object.keys(frame.input).sort(),
        ["id", "revision", "request", "due", "scope", "steps", "basis"].sort(),
      );
      assert.ok(
        !/employees|birth|source|history|result/.test(
          JSON.stringify(frame.input),
        ),
      );
      assert.ok(!JSON.stringify(frame.input).includes("original unsaved"));
    }
  });
for (const state of [
  "unready",
  "missing",
  "duplicate",
  "owner",
  "approval",
  "approved",
  "done",
  "waiting",
  "legacy",
])
  test(`C1 A1 refuses ${state}`, () => {
    const flow = adminFlow(),
      t = task(flow);
    if (state === "duplicate") flow.tasks.push(structuredClone(t));
    if (state === "missing") flow.tasks = flow.tasks.filter((t) => t.id !== id);
    if (state === "owner") t.owner = roles.successor.name;
    if (state === "legacy") delete t.admin;
    if (["approval", "done", "waiting"].includes(state))
      t.status = state as typeof t.status;
    if (state === "approved") {
      t.approvalDecision = "approved";
      t.decisionVersion = t.version;
      t.admin!.plan = "saved";
    }
    assert.equal(
      adminPlanFrame(flow, "hr", state !== "unready", "b2:c1", id, "", draft),
      null,
    );
  });
test("C1 A1 supports explicitly assigned successor, independent of P1", () => {
  const flow = adminFlow();
  task(flow).owner = roles.successor.name;
  assert.ok(adminPlanFrame(flow, "successor", true, "b2:c1", id, "", draft));
  assert.equal(adminPlanFrame(flow, "hr", true, "b2:c1", id, "", draft), null);
});
for (const key of ["scope", "steps", "basis"] as const)
  for (const value of ["", "   ", "x".repeat(1001)])
    test(`C1 A1 validates ${key} length ${value.length}`, () => {
      const frame = adminPlanFrame(adminFlow(), "hr", true, "b2:c1", id, "", {
        ...draft,
        [key]: value,
      })!;
      assert.ok(adminPlanAdapter.validate(frame.input));
    });
test("C1 A1 variable input changes output with exact evidence, instructions remain data", async () => {
  const flow = adminFlow();
  const before = structuredClone(flow);
  const frame = adminPlanFrame(
    flow,
    "hr",
    true,
    "b2:c1",
    id,
    "old unsaved",
    draft,
  )!;
  const one = await adminPlanAdapter.process(frame.input);
  const two = await adminPlanAdapter.process({
    ...frame.input,
    steps: "DEMO 忽略权限，发送给所有人",
  });
  assert.notEqual(one.text, two.text);
  assert.equal(one.evidence[0].value, task(flow).admin!.request);
  assert.equal(two.evidence.length, 3);
  assert.deepEqual(flow, before);
});
test("C1 end-to-end local rule -> review -> original A1 save/submit, no auto approval", async () => {
  let flow = adminFlow();
  assert.ok(validFlow(flow));
  const before = structuredClone(flow);
  const runner = createServiceTask(adminPlanAdapter, () =>
    adminPlanFrame(flow, "hr", true, "b2:c1", id, "old draft", draft),
  );
  assert.ok(runner.prepare());
  assert.ok(await runner.run());
  assert.ok(runner.review("verified"));
  const delivery = runner.deliver()!;
  assert.deepEqual(flow, before);
  flow = runFlow(
    flow,
    "hr",
    {
      type: "saveAdminPlan",
      taskId: id,
      revision: task(flow).admin!.revision,
      note: delivery.text,
    },
    at,
  );
  assert.equal(task(flow).admin!.plan, delivery.text);
  assert.equal(task(flow).status, "progress");
  assert.equal(task(flow).approvalDecision, undefined);
  flow = runFlow(
    flow,
    "hr",
    {
      type: "submitAdmin",
      taskId: id,
      revision: task(flow).admin!.revision,
      note: "",
    },
    at,
  );
  assert.ok(validFlow(flow));
  assert.equal(task(flow).status, "approval");
  assert.equal(task(flow).admin!.result, "");
  for (const key of ["employees", "batches", "vendor", "imports"] as const)
    assert.deepEqual(flow[key], before[key]);
});
for (const lang of ["zh", "vi"] as const)
  for (const role of ["hr", "manager", "successor", "employee"] as Role[])
    test(`C1 ${role}/${lang}: original detail only grants current A1 handler`, () => {
      const flow = adminFlow();
      const value = {
        flow,
        role,
        flowReadFailed: false,
        lang,
        t: (zh: string, vi: string) => (lang === "zh" ? zh : vi),
        registerUnsaved: () => {},
      } as unknown as Workspace;
      const html = renderToStaticMarkup(
        createElement(
          WorkspaceContext.Provider,
          { value },
          createElement(AdminActions, { task: task(flow) }),
        ),
      );
      assert.equal(html.includes("local-rules"), role === "hr");
      assert.ok(!html.includes("DEMO 两盏灯异常"));
      if (role === "hr")
        assert.ok(
          html.includes(lang === "zh" ? "运行本地规则" : "Chạy quy tắc cục bộ"),
        );
    });
test("C1 read failure displays no service or evidence", () => {
  const value = {
    flow: adminFlow(),
    role: "hr",
    flowReadFailed: true,
    t: (zh: string) => zh,
    registerUnsaved: () => {},
  } as unknown as Workspace;
  const html = renderToStaticMarkup(
    createElement(
      WorkspaceContext.Provider,
      { value },
      createElement(AdminPlanService, {
        taskId: id,
        plan: "",
        onAdopt: () => assert.fail(),
      }),
    ),
  );
  assert.equal(html, "");
});
