import test from "node:test";
import assert from "node:assert/strict";
import {
  createFlow,
  runFlow,
  roles,
  validFlow,
  type FlowState,
  type Role,
  type FlowCommand,
} from "../src/workflow";
import { scenarioCsv, sampleCsv } from "../src/data";
import { readRoster, reviewRoster, suggestedMapping } from "../src/importer";

const at = "2026-11-30T08:00:00.000Z";
const run = (s: FlowState, r: Role, c: FlowCommand) => runFlow(s, r, c, at);
function withImport() {
  const s = createFlow();
  const { headers, rows } = readRoster(sampleCsv);
  const employees = reviewRoster(
    rows,
    suggestedMapping(headers),
    s.employees,
    "sample.csv",
    "2026-11-30",
  ).map((r) => r.employee);
  return run(s, "hr", {
    type: "import",
    employees,
    source: "sample.csv",
    audit: [],
  });
}
function prepared() {
  let s = withImport();
  const b = s.batches.at(-1)!;
  for (const item of b.preparation)
    s = run(s, "hr", {
      type: "prepare",
      batchId: b.id,
      itemId: item.id,
      evidence: "Linh · 2026-12-02 · Lịch và người phụ trách",
      version: s.tasks.find((t) => t.id === b.taskId)!.version,
    });
  return s;
}
function readyForManager(s = createFlow()) {
  s = run(s, "hr", { type: "sendHandover" });
  for (const item of s.handover.items)
    s = run(s, "successor", {
      type: "reviewHandover",
      itemId: item.id,
      status: item.id === "vendor" ? "gap" : "accepted",
      note:
        item.id === "vendor"
          ? "Thiếu hóa đơn, liên hệ nhà cung cấp"
          : "Đã kiểm tra",
      gapOwner: roles.successor.name,
      gapDue: "2026-12-03",
    });
  return run(s, "successor", { type: "submitHandover" });
}

test("12-row scenario has exactly 8 valid new, 1 duplicate and 3 errors", () => {
  const s = createFlow();
  const { headers, rows } = readRoster(scenarioCsv);
  const map = suggestedMapping(headers);
  const reviewed = reviewRoster(
    rows,
    map,
    s.employees,
    "scenario.csv",
    "2026-11-30",
  );
  assert.equal(reviewed.filter((r) => !r.error && !r.duplicate).length, 8);
  assert.equal(reviewed.filter((r) => r.duplicate).length, 1);
  assert.deepEqual(
    reviewed.filter((r) => r.error).map((r) => r.error),
    ["date", "dictionary", "missing"],
  );
  rows[9][4] = "2001-02-28";
  rows[10][2] = "Sản xuất";
  rows[11][5] = "2026-12-02";
  const fixed = reviewRoster(
    rows,
    map,
    s.employees,
    "scenario.csv",
    "2026-11-30",
  );
  assert.equal(fixed.filter((r) => !r.error && !r.duplicate).length, 11);
});
test("import is atomic, immutable and forces incoming even for historical dates", () => {
  const before = createFlow();
  const { headers, rows } = readRoster(sampleCsv);
  rows[0][5] = "2026-10-01";
  const people = reviewRoster(
    rows,
    suggestedMapping(headers),
    before.employees,
    "sample.csv",
    "2026-11-30",
  ).map((r) => r.employee);
  const after = run(before, "hr", {
    type: "import",
    employees: people,
    source: "sample.csv",
    audit: [
      {
        line: 2,
        field: "Ngày sinh",
        before: "",
        after: "1999-05-20",
        reason: "Verified sample",
      },
    ],
  });
  assert.equal(before.employees.length, 8);
  assert.equal(after.employees.length, 10);
  assert.equal(
    after.employees.find((e) => e.id === "VN-009")!.status,
    "incoming",
  );
  assert.equal(after.batches.at(-1)!.audit.length, 1);
  assert.equal(after.tasks.at(-1)!.status, "progress");
  assert.throws(() =>
    run(after, "hr", {
      type: "import",
      employees: people,
      source: "sample.csv",
      audit: [],
    }),
  );
});
test("manager, successor and worker cannot import on behalf of HR", () => {
  const s = withImport();
  const people = s.employees.slice(-2).map((e) => ({ ...e, id: e.id + "X" }));
  for (const role of ["manager", "successor", "employee"] as Role[])
    assert.throws(() =>
      run(s, role, {
        type: "import",
        employees: people,
        source: "x.csv",
        audit: [],
      }),
    );
});
test("incomplete preparation and stale edits cannot be submitted", () => {
  const s = withImport();
  const b = s.batches.at(-1)!;
  assert.throws(() =>
    run(s, "hr", { type: "submit", batchId: b.id, version: 1 }),
  );
  assert.throws(() =>
    run(s, "hr", {
      type: "prepare",
      batchId: b.id,
      itemId: "materials",
      evidence: "Valid material plan",
      version: 9,
    }),
  );
});
test("return, revise, resubmit and approve preserve original employee states", () => {
  let s = prepared();
  const b = s.batches.at(-1)!;
  let task = s.tasks.find((t) => t.id === b.taskId)!;
  s = run(s, "hr", { type: "submit", batchId: b.id, version: task.version });
  task = s.tasks.find((t) => t.id === b.taskId)!;
  assert.throws(() =>
    run(s, "hr", {
      type: "decide",
      taskId: task.id,
      version: task.version,
      returned: false,
      reason: "",
    }),
  );
  assert.throws(() =>
    run(s, "manager", {
      type: "decide",
      taskId: task.id,
      version: task.version - 1,
      returned: false,
      reason: "",
    }),
  );
  s = run(s, "manager", {
    type: "decide",
    taskId: task.id,
    version: task.version,
    returned: true,
    reason: "请补充培训时间 / Bổ sung lịch đào tạo",
  });
  s = run(s, "hr", {
    type: "prepare",
    batchId: b.id,
    itemId: "training",
    version: task.version,
    evidence: "Linh · 02/12 08:30 · Đào tạo an toàn",
  });
  const version = s.tasks.find((t) => t.id === b.taskId)!.version;
  s = run(s, "hr", { type: "submit", batchId: b.id, version });
  task = s.tasks.find((t) => t.id === b.taskId)!;
  s = run(s, "manager", {
    type: "decide",
    taskId: task.id,
    version: task.version,
    returned: false,
    reason: "",
  });
  assert.equal(s.tasks.find((t) => t.id === task.id)!.status, "progress");
  assert.ok(
    s.employees
      .filter((e) => b.employeeIds.includes(e.id))
      .every((e) => e.status === "incoming"),
  );
});
test("approval does not permit managers to mark arrival or automatically close a batch", () => {
  let s = prepared();
  const b = s.batches.at(-1)!;
  const task = s.tasks.find((t) => t.id === b.taskId)!;
  s = run(s, "hr", { type: "submit", batchId: b.id, version: task.version });
  s = run(s, "manager", {
    type: "decide",
    taskId: task.id,
    version: task.version + 1,
    returned: false,
    reason: "",
  });
  const arrival = {
    type: "arrival",
    batchId: b.id,
    employeeId: b.employeeIds[0],
    status: "arrived",
    date: "2026-12-02",
    note: "sample",
  } as const;
  assert.throws(() => run(s, "manager", arrival));
  assert.throws(() => run(s, "hr", { ...arrival, date: "2026-12-03" }));
  assert.throws(() => run(s, "hr", { type: "finishBatch", batchId: b.id }));
  s = run(s, "hr", arrival);
  s = run(s, "hr", {
    ...arrival,
    employeeId: b.employeeIds[1],
    status: "delayed",
    note: "Chưa đến",
  });
  assert.equal(
    s.employees.find((e) => e.id === b.employeeIds[0])!.status,
    "active",
  );
  assert.equal(
    s.employees.find((e) => e.id === b.employeeIds[1])!.status,
    "incoming",
  );
  assert.throws(() => run(s, "hr", { type: "finishBatch", batchId: b.id }));
  s = run(s, "hr", { ...arrival, employeeId: b.employeeIds[1] });
  assert.throws(() => run(s, "hr", { type: "finishBatch", batchId: b.id }));
  s = run(s, "hr", {
    type: "reviewMaterials",
    batchId: b.id,
    revision: s.batches.at(-1)!.revision || 0,
    note: "Synthetic test: material requirements reviewed",
  });
  s = run(s, "hr", { type: "finishBatch", batchId: b.id });
  assert.equal(s.tasks.find((t) => t.id === task.id)!.status, "done");
});
test("cannot receive before predecessor submits, and disputes block confirmation", () => {
  let s = createFlow();
  const review = {
    type: "reviewHandover",
    itemId: "vendor",
    status: "disputed",
    note: "Không đủ hồ sơ",
    gapOwner: "",
    gapDue: "",
  } as const;
  assert.throws(() => run(s, "successor", review));
  s = run(s, "hr", { type: "sendHandover" });
  s = run(s, "successor", review);
  assert.throws(() => run(s, "successor", { type: "submitHandover" }));
  assert.throws(() =>
    run(s, "manager", {
      type: "confirmHandover",
      version: s.handover.version,
      acknowledgeGaps: true,
    }),
  );
});
test("missing invoice cannot be accepted as no-gap and gaps need owner and due date", () => {
  let s = run(createFlow(), "hr", { type: "sendHandover" });
  const gap = {
    type: "reviewHandover",
    itemId: "vendor",
    status: "gap",
    note: "Missing invoice",
    gapOwner: "",
    gapDue: "",
  } as const;
  assert.throws(() => run(s, "successor", gap));
  for (const item of s.handover.items)
    s = run(s, "successor", {
      type: "reviewHandover",
      itemId: item.id,
      status: "accepted",
      note: "Checked",
      gapOwner: "",
      gapDue: "",
    });
  assert.throws(() => run(s, "successor", { type: "submitHandover" }));
});
test("handover needs manager, exact version and explicit acknowledgment of gaps", () => {
  const s = readyForManager();
  const cmd = {
    type: "confirmHandover",
    version: s.handover.version,
    acknowledgeGaps: true,
  } as const;
  assert.throws(() => run(s, "successor", cmd));
  assert.throws(() => run(s, "manager", { ...cmd, version: 1 }));
  assert.throws(() => run(s, "manager", { ...cmd, acknowledgeGaps: false }));
  const result = run(s, "manager", cmd);
  for (const id of ["AD-018", "HR-026"]) {
    assert.equal(
      result.tasks.find((t) => t.id === id)!.owner,
      roles.successor.name,
    );
    assert.equal(
      result.tasks.find((t) => t.id === id)!.status,
      s.tasks.find((t) => t.id === id)!.status,
    );
  }
  assert.equal(result.tasks.find((t) => t.id === "AD-021")!.status, "done");
  assert.throws(() => run(result, "manager", cmd));
});
test("handover transfers only listed active cases, not newly created outside scope", () => {
  let s = readyForManager();
  const { headers, rows } = readRoster(sampleCsv);
  const people = reviewRoster(
    rows,
    suggestedMapping(headers),
    s.employees,
    "sample.csv",
    "2026-11-30",
  ).map((r) => r.employee);
  s = run(s, "hr", {
    type: "import",
    employees: people,
    source: "sample.csv",
    audit: [],
  });
  const importedTask = s.batches.at(-1)!.taskId;
  s = run(s, "manager", {
    type: "confirmHandover",
    version: s.handover.version,
    acknowledgeGaps: true,
  });
  assert.equal(
    s.tasks.find((t) => t.id === importedTask)!.owner,
    roles.hr.name,
  );
});
test("successor continues original vendor case; predecessor loses demo handling action", () => {
  let s = readyForManager();
  assert.throws(() =>
    run(s, "successor", { type: "invoice", value: "DEMO-INV-11" }),
  );
  s = run(s, "manager", {
    type: "confirmHandover",
    version: s.handover.version,
    acknowledgeGaps: true,
  });
  assert.throws(() => run(s, "hr", { type: "invoice", value: "DEMO-INV-11" }));
  assert.throws(() => run(s, "successor", { type: "finishVendor" }));
  s = run(s, "successor", { type: "invoice", value: "DEMO-INV-11" });
  s = run(s, "successor", { type: "checkService" });
  s = run(s, "successor", { type: "sendFinance" });
  assert.equal(s.tasks.find((t) => t.id === "AD-018")!.status, "waiting");
  assert.throws(() => run(s, "successor", { type: "finishVendor" }));
  s = run(s, "successor", {
    type: "financeResult",
    value: "DEMO-FIN-11 · 人工确认样例 / Xác nhận mẫu",
  });
  assert.equal(s.tasks.find((t) => t.id === "AD-018")!.status, "progress");
  s = run(s, "successor", { type: "finishVendor" });
  assert.equal(s.tasks.find((t) => t.id === "AD-018")!.status, "done");
  assert.equal(s.handover.items.find((i) => i.id === "vendor")!.resolved, true);
  assert.ok(
    s.events.some(
      (e) => e.ref === "AD-018" && e.actor === roles.successor.name,
    ),
  );
});
test("changing invoice invalidates prior material check", () => {
  let s = run(createFlow(), "hr", { type: "invoice", value: "DEMO-INV-11" });
  s = run(s, "hr", { type: "checkService" });
  s = run(s, "hr", { type: "invoice", value: "DEMO-INV-12" });
  assert.equal(s.vendor.checked, false);
  assert.throws(() => run(s, "hr", { type: "sendFinance" }));
});
test("ordinary worker cannot mutate or post to restricted cases", () => {
  for (const command of [
    { type: "sendHandover" },
    { type: "invoice", value: "DEMO-INV-11" },
    { type: "message", ref: "AD-018", note: "test" },
  ] as FlowCommand[])
    assert.throws(() => run(createFlow(), "employee", command));
});

test("persisted workflow validates links and nested values before rendering", () => {
  assert.equal(validFlow(createFlow()), true);
  assert.equal(validFlow(withImport()), true);
  const broken = withImport();
  broken.batches[0].employeeIds.push("MISSING-ID");
  assert.equal(validFlow(broken), false);
  const nested = withImport();
  (nested.batches[0].preparation as unknown[]).push(null);
  assert.equal(validFlow(nested), false);
  assert.equal(validFlow({ schema: 1 }), false);
});
