import test from "node:test";
import assert from "node:assert/strict";
import {
  createFlow,
  runFlow,
  validFlow,
  type FlowState,
  type FlowCommand,
  type Role,
} from "../src/workflow";
import { readRoster, reviewRoster, suggestedMapping } from "../src/importer";
import { sampleCsv, scenarioCsv } from "../src/data";
import {
  batchBlockers,
  batchCounts,
  employeeDates,
  type ImportDraft,
  type Material,
} from "../src/onboardingRules";

const at = "2026-12-02T08:00:00.000Z";
const run = (s: FlowState, role: Role, c: FlowCommand) =>
  runFlow(s, role, c, at);
const base = () => structuredClone(createFlow());
function draft(csv = scenarioCsv): ImportDraft {
  const { headers, rows } = readRoster(csv);
  return {
    source: "b2-synthetic.csv",
    headers,
    rows,
    originalRows: structuredClone(rows),
    mapping: suggestedMapping(headers),
    audit: [],
  };
}
function imported() {
  const s = base();
  const d = draft(sampleCsv);
  return run(s, "hr", {
    type: "import",
    employees: reviewRoster(
      d.rows,
      d.mapping,
      s.employees,
      d.source,
      "2026-12-02",
    ).map((r) => r.employee),
    source: d.source,
    audit: [],
  });
}
function approved(input = imported()) {
  let s = input;
  const b = s.batches.at(-1)!;
  for (const p of b.preparation)
    s = run(s, "hr", {
      type: "prepare",
      batchId: b.id,
      itemId: p.id,
      evidence: "Synthetic: owner, date, arrangement",
      version: s.tasks.find((t) => t.id === b.taskId)!.version,
    });
  s = run(s, "hr", {
    type: "submit",
    batchId: b.id,
    version: s.tasks.find((t) => t.id === b.taskId)!.version,
  });
  return run(s, "manager", {
    type: "decide",
    taskId: b.taskId,
    version: s.tasks.find((t) => t.id === b.taskId)!.version,
    returned: false,
    reason: "",
  });
}
const material: Material = {
  id: "MAT-test",
  title: "Synthetic document",
  kind: "blocking",
  status: "open",
  owner: "HR",
  due: "2026-12-03",
  note: "Synthetic requirement, not legal advice",
};

test("B2 legacy records remain readable and ambiguous joined dates are not fabricated", () => {
  const s = base();
  const before = structuredClone(s);
  assert.equal(validFlow(s), true);
  for (const e of s.employees) {
    const facts = employeeDates(e, s);
    assert.equal(facts.legacy, e.joined);
    assert.equal(facts.expected, "");
    assert.equal(facts.actual, "");
  }
  assert.deepEqual(s, before);
  const b = s.batches[0];
  const e = s.employees.find((e) => e.id === b.employeeIds[0])!;
  b.arrivals[e.id] = {
    status: "arrived",
    date: "2026-12-02",
    note: "legacy evidence",
  };
  assert.equal(employeeDates(e, s).actual, "2026-12-02");
  assert.equal(employeeDates(e, s).expected, "");
});
test("B2 expected, adjusted and actual dates remain independent after delay and arrival", () => {
  let s = approved();
  const b = s.batches.at(-1)!;
  const id = b.employeeIds[0];
  const original = s.employees.find((e) => e.id === id)!.joined;
  s = run(s, "hr", {
    type: "arrival",
    batchId: b.id,
    employeeId: id,
    status: "delayed",
    date: "2026-12-01",
    expectedDate: "2026-12-04",
    note: "Synthetic delay",
    revision: 0,
  });
  s = run(s, "hr", {
    type: "arrival",
    batchId: b.id,
    employeeId: id,
    status: "arrived",
    date: "2026-12-02",
    note: "Earlier than revised",
    revision: 1,
  });
  const e = s.employees.find((e) => e.id === id)!;
  assert.equal(e.joined, original);
  assert.equal(e.expectedDate, original);
  assert.equal(e.adjustedExpectedDate, "2026-12-04");
  assert.equal(e.actualStartDate, "2026-12-02");
  assert.equal(e.status, "active");
  assert.equal(
    s.events.some(
      (e) =>
        e.ref === b.id &&
        e.note?.includes("2026-12-04") &&
        e.note?.includes("Synthetic delay"),
    ),
    true,
  );
  assert.equal(validFlow(s), true);
});
test("B2 cancellation needs reason, preserves source and is terminal; manager cannot cancel", () => {
  let s = imported();
  const b = s.batches.at(-1)!;
  const id = b.employeeIds[0];
  const before = structuredClone(s.employees.find((e) => e.id === id)!);
  const cancel = {
    type: "arrival",
    batchId: b.id,
    employeeId: id,
    status: "cancelled",
    date: "2026-12-02",
    note: "Candidate withdrew (synthetic)",
    revision: 0,
  } as const;
  assert.throws(() => run(s, "manager", cancel));
  assert.throws(() => run(s, "hr", { ...cancel, note: "" }));
  s = run(s, "hr", cancel);
  assert.deepEqual(
    s.employees.find((e) => e.id === id),
    { ...before, status: "cancelled" },
  );
  assert.equal(s.batches.at(-1)!.employeeIds.includes(id), true);
  assert.equal(batchCounts(s.batches.at(-1)!).cancelled, 1);
  assert.throws(() => run(s, "hr", { ...cancel, revision: 1 }));
  assert.throws(() =>
    run(s, "hr", {
      type: "reschedule",
      batchId: b.id,
      employeeId: id,
      date: "2026-12-03",
      reason: "No reopening",
      revision: 1,
    }),
  );
});
test("B2 rescheduling has revision checks and never marks a person arrived", () => {
  let s = imported();
  const b = s.batches.at(-1)!;
  const id = b.employeeIds[0];
  const change = {
    type: "reschedule",
    batchId: b.id,
    employeeId: id,
    date: "2026-12-05",
    reason: "Synthetic scheduling",
    revision: 0,
  } as const;
  assert.throws(() => run(s, "hr", { ...change, date: "2026-02-30" }));
  assert.throws(() => run(s, "hr", { ...change, reason: "" }));
  s = run(s, "hr", change);
  assert.equal(s.employees.find((e) => e.id === id)!.status, "incoming");
  assert.throws(() => run(s, "hr", change));
  assert.equal(s.batches.at(-1)!.arrivals[id], undefined);
});
test("B2 partial import survives serialization and resumes one original batch without duplicates", () => {
  let s = run(base(), "hr", {
    type: "saveImport",
    id: "IMP-test",
    version: 0,
    draft: draft(),
  });
  const before = structuredClone(s);
  s = run(s, "hr", { type: "commitImport", id: "IMP-test", version: 1 });
  assert.equal(before.employees.length + 8, s.employees.length);
  const batchId = s.imports![0].batchId!;
  const batchCount = s.batches.length;
  assert.equal(s.imports![0].processedLines.length, 9);
  assert.throws(() =>
    run(s, "hr", { type: "commitImport", id: "IMP-test", version: 1 }),
  );
  s = JSON.parse(JSON.stringify(s));
  assert.equal(validFlow(s), true);
  const d = structuredClone(s.imports![0]);
  d.rows[9][4] = "2001-02-28";
  d.rows[10][2] = "Sản xuất";
  d.rows[11][5] = "2026-12-02";
  d.audit.push({
    line: 11,
    field: "Ngày sinh",
    before: "2001-02-30",
    after: "2001-02-28",
    reason: "Synthetic source verification",
  });
  s = run(s, "hr", {
    type: "saveImport",
    id: d.id,
    version: d.version,
    draft: d,
  });
  s = run(s, "hr", { type: "commitImport", id: d.id, version: d.version + 1 });
  assert.equal(s.batches.length, batchCount);
  assert.equal(s.imports![0].batchId, batchId);
  assert.equal(s.batches.find((b) => b.id === batchId)!.employeeIds.length, 11);
  assert.equal(s.imports![0].processedLines.length, 12);
  assert.equal(new Set(s.employees.map((e) => e.id)).size, s.employees.length);
  assert.equal(validFlow(s), true);
});
test("B2 saved imports protect originals, processed rows, correction history and stale saves", () => {
  let s = run(base(), "hr", {
    type: "saveImport",
    id: "IMP-test",
    version: 0,
    draft: draft(),
  });
  s = run(s, "hr", { type: "commitImport", id: "IMP-test", version: 1 });
  const d = structuredClone(s.imports![0]);
  assert.throws(() =>
    run(s, "hr", { type: "saveImport", id: d.id, version: 0, draft: d }),
  );
  d.rows[0][1] = "Changed";
  assert.throws(() =>
    run(s, "hr", {
      type: "saveImport",
      id: d.id,
      version: d.version,
      draft: d,
    }),
  );
  d.rows = structuredClone(s.imports![0].rows);
  d.originalRows[9][4] = "2001-02-28";
  assert.throws(() =>
    run(s, "hr", {
      type: "saveImport",
      id: d.id,
      version: d.version,
      draft: d,
    }),
  );
  for (const role of ["manager", "successor", "employee"] as const)
    assert.throws(() =>
      run(s, role, { type: "commitImport", id: d.id, version: d.version }),
    );
});
test("B2 scope expansion invalidates prior approval and material review, preserving actual arrivals", () => {
  let s = run(base(), "hr", {
    type: "saveImport",
    id: "IMP-test",
    version: 0,
    draft: draft(),
  });
  s = run(s, "hr", { type: "commitImport", id: "IMP-test", version: 1 });
  s = approved(s);
  const b = s.batches.at(-1)!;
  const id = b.employeeIds[0];
  s = run(s, "hr", {
    type: "arrival",
    batchId: b.id,
    employeeId: id,
    status: "arrived",
    date: "2026-12-02",
    note: "Synthetic",
  });
  s = run(s, "hr", {
    type: "reviewMaterials",
    batchId: b.id,
    revision: 1,
    note: "Requirements checked (synthetic)",
  });
  const d = structuredClone(s.imports![0]);
  d.rows[9][4] = "2001-02-28";
  s = run(s, "hr", {
    type: "saveImport",
    id: d.id,
    version: d.version,
    draft: d,
  });
  s = run(s, "hr", { type: "commitImport", id: d.id, version: d.version + 1 });
  assert.equal(
    s.tasks.find((t) => t.id === b.taskId)!.approvalDecision,
    undefined,
  );
  assert.equal(s.batches.at(-1)!.materialReview, undefined);
  assert.equal(s.batches.at(-1)!.arrivals[id].status, "arrived");
  assert.equal(
    batchBlockers(s.batches.at(-1)!, s).some((i) =>
      i[0].includes("未解决候选"),
    ),
    true,
  );
});
test("B2 commit rechecks current conflicts and cannot append to transferred or finished batches", () => {
  let s = run(base(), "hr", {
    type: "saveImport",
    id: "IMP-test",
    version: 0,
    draft: draft(),
  });
  const d = draft(sampleCsv);
  s = run(s, "hr", {
    type: "import",
    employees: [
      reviewRoster(d.rows, d.mapping, s.employees, d.source, "2026-12-02")[0]
        .employee,
    ].map((e) => ({ ...e, id: "VN-101", name: "Other synthetic identity" })),
    source: d.source,
    audit: [],
  });
  s = run(s, "hr", { type: "commitImport", id: "IMP-test", version: 1 });
  assert.equal(s.imports![0].processedLines.includes(2), false);
  assert.equal(s.employees.filter((e) => e.id === "VN-101").length, 1);
  const record = structuredClone(s.imports![0]);
  record.rows[9][4] = "2001-02-28";
  s = run(s, "hr", {
    type: "saveImport",
    id: record.id,
    version: record.version,
    draft: record,
  });
  const task = s.tasks.find((t) => t.id === s.batches.at(-1)!.taskId)!;
  task.owner = "Trần Thị Linh";
  assert.throws(() =>
    run(s, "hr", {
      type: "commitImport",
      id: record.id,
      version: record.version + 1,
    }),
  );
});
test("B2 blocking material prevents closure even when everyone arrived or cancelled", () => {
  let s = approved();
  const b = s.batches.at(-1)!;
  for (const [i, id] of b.employeeIds.entries())
    s = run(s, "hr", {
      type: "arrival",
      batchId: b.id,
      employeeId: id,
      status: i ? "cancelled" : "arrived",
      date: "2026-12-02",
      note: "Synthetic result",
    });
  s = run(s, "hr", {
    type: "material",
    batchId: b.id,
    material,
    revision: s.batches.at(-1)!.revision || 0,
  });
  s = run(s, "hr", {
    type: "reviewMaterials",
    batchId: b.id,
    note: "Synthetic material policy confirmed",
    revision: s.batches.at(-1)!.revision || 0,
  });
  assert.throws(() => run(s, "hr", { type: "finishBatch", batchId: b.id }));
  s = run(s, "hr", {
    type: "material",
    batchId: b.id,
    material: {
      ...material,
      status: "received",
      note: "Synthetic received reference",
    },
    revision: s.batches.at(-1)!.revision || 0,
  });
  assert.equal(s.batches.at(-1)!.materialReview, undefined);
  s = run(s, "hr", {
    type: "reviewMaterials",
    batchId: b.id,
    note: "Synthetic policy checked again",
    revision: s.batches.at(-1)!.revision || 0,
  });
  s = run(s, "hr", { type: "finishBatch", batchId: b.id });
  assert.equal(s.tasks.find((t) => t.id === b.taskId)!.status, "done");
  assert.equal(validFlow(s), true);
});
test("B2 follow-up material requires owner, deadline and evidence and remains actionable after closure", () => {
  let s = approved();
  const b = s.batches.at(-1)!;
  for (const id of b.employeeIds)
    s = run(s, "hr", {
      type: "arrival",
      batchId: b.id,
      employeeId: id,
      status: "arrived",
      date: "2026-12-02",
      note: "Synthetic",
    });
  const m: Material = { ...material, kind: "followup" };
  const rev = s.batches.at(-1)!.revision || 0;
  for (const invalid of [
    { ...m, owner: "" },
    { ...m, due: "2026-02-30" },
    { ...m, note: "" },
  ])
    assert.throws(() =>
      run(s, "hr", {
        type: "material",
        batchId: b.id,
        material: invalid,
        revision: rev,
      }),
    );
  s = run(s, "hr", {
    type: "material",
    batchId: b.id,
    material: m,
    revision: rev,
  });
  s = run(s, "hr", {
    type: "reviewMaterials",
    batchId: b.id,
    note: "Synthetic follow-up explicitly allowed",
    revision: rev + 1,
  });
  assert.deepEqual(batchBlockers(s.batches.at(-1)!, s), []);
  s = run(s, "hr", { type: "finishBatch", batchId: b.id });
  assert.equal(s.batches.at(-1)!.materials![0].status, "open");
  assert.throws(() =>
    run(s, "hr", {
      type: "material",
      batchId: b.id,
      material: { ...m, title: "Changed closed scope" },
      revision: rev + 2,
    }),
  );
  s = run(s, "hr", {
    type: "material",
    batchId: b.id,
    material: { ...m, status: "received", note: "Synthetic later receipt" },
    revision: rev + 2,
  });
  assert.equal(s.batches.at(-1)!.materials![0].status, "received");
});
test("B2 nested extensions reject malformed records without rejecting the legacy schema", () => {
  assert.equal(validFlow(base()), true);
  for (const value of [
    { ...base(), imports: [null] },
    { ...base(), imports: [{}] },
  ])
    assert.equal(validFlow(value), false);
  const s = imported();
  s.batches.at(-1)!.materials = [null as unknown as Material];
  assert.equal(validFlow(s), false);
  const corrupt = base();
  corrupt.employees[0].actualStartDate = "2026-02-30";
  assert.equal(validFlow(corrupt), false);
});

test("B2 unresolved import cannot be handed over before review permissions exist", () => {
  let s = run(base(), "hr", {
    type: "saveImport",
    id: "IMP-test",
    version: 0,
    draft: draft(),
  });
  s = run(s, "hr", { type: "commitImport", id: "IMP-test", version: 1 });
  assert.throws(() => run(s, "hr", { type: "sendHandover" }), /待审核/);
  assert.equal(s.handover.stage, "draft");
  const d = structuredClone(s.imports![0]);
  d.rows[9][4] = "2001-02-28";
  s = run(s, "hr", {
    type: "saveImport",
    id: d.id,
    version: d.version,
    draft: d,
  });
  const task = s.tasks.find((t) => t.id === s.batches.at(-1)!.taskId)!;
  task.status = "done";
  assert.throws(() =>
    run(s, "hr", { type: "commitImport", id: d.id, version: d.version + 1 }),
  );
});
test("B2 import edits cannot smuggle processed markers or overwrite correction history", () => {
  let s = run(base(), "hr", {
    type: "saveImport",
    id: "IMP-test",
    version: 0,
    draft: draft(),
  });
  const d = structuredClone(s.imports![0]);
  d.rows[9][4] = "2001-02-28";
  d.audit.push({
    line: 11,
    field: "birth",
    before: "2001-02-30",
    after: "2001-02-28",
    reason: "Synthetic verified correction",
  });
  d.processedLines = [11];
  d.batchId = "nonexistent";
  s = run(s, "hr", {
    type: "saveImport",
    id: d.id,
    version: d.version,
    draft: d,
  });
  assert.deepEqual(s.imports![0].processedLines, []);
  assert.equal(s.imports![0].batchId, undefined);
  assert.equal(validFlow(s), true);
  const replacement = structuredClone(s.imports![0]);
  replacement.audit = [];
  assert.throws(() =>
    run(s, "hr", {
      type: "saveImport",
      id: d.id,
      version: 2,
      draft: replacement,
    }),
  );
});
