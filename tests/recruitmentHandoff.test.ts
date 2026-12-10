import test from "node:test";
import assert from "node:assert/strict";
import {
  createFlow,
  runFlow,
  validFlow,
  type FlowState,
  type Role,
} from "../src/workflow";
import {
  createRecruitment,
  runRecruitment,
  validRecruitment,
  type RecruitmentState,
  type RecruitCommand,
  type RecruitActor,
} from "../src/recruitment";
import {
  recruitmentDraft,
  recruitmentToken,
  readRecruitmentSource,
  sameRecruitmentToken,
  validRecruitmentReceipts,
} from "../src/recruitmentHandoff";
import { validImportDraft, validSavedImport } from "../src/onboardingRules";
import { readStoredValue, writeStoredValue } from "../src/storage";
const at = "2026-12-02T08:00:00.000Z";
const id = "BG-C001";
function step(
  s: RecruitmentState,
  c: RecruitCommand,
  actor: RecruitActor = "coordinator",
) {
  const role =
    actor === "decision" || actor === "owner"
      ? "manager"
      : actor === "interviewer"
        ? "successor"
        : "hr";
  return runRecruitment(s, role, actor, c, s.revision, at);
}
function intent() {
  let s = createRecruitment();
  s = step(s, { type: "submit", job: "hr", version: 1 });
  s = step(s, { type: "confirm", job: "hr", version: 1 }, "owner");
  s = step(s, { type: "pack", job: "hr", version: 1 });
  s = step(s, { type: "load", candidate: id });
  s = step(s, { type: "check", candidate: id });
  s = step(s, { type: "generate", candidate: id });
  s = step(
    s,
    { type: "review", candidate: id, note: "PRIVATE_INTERVIEW_NOTE" },
    "interviewer",
  );
  s = step(s, { type: "report", candidate: id, note: "PRIVATE_REPORT_NOTE" });
  return step(
    s,
    {
      type: "decision",
      candidate: id,
      decision: "intent",
      note: "PRIVATE_DECISION_NOTE",
    },
    "decision",
  );
}
const draft = () =>
  recruitmentDraft(id, [
    "R2-001",
    "R2 Synthetic One",
    "admin",
    "hr",
    "1998-01-01",
    "2026-12-02",
  ]);
function handoff(source = intent(), state = structuredClone(createFlow())) {
  return runFlow(
    state,
    "hr",
    {
      type: "handoffRecruitment",
      id: "IMP-R2",
      version: 0,
      token: recruitmentToken(source, id)!,
      draft: draft(),
      confirmed: true,
    },
    at,
    source,
  );
}
function commit(state = handoff(), source = intent()) {
  return runFlow(
    state,
    "hr",
    { type: "commitImport", id: "IMP-R2", version: state.imports![0].version },
    at,
    source,
  );
}
test("handoff creates one pending original review, no employee/task/batch or R1 write", () => {
  const r = intent(),
    old = structuredClone(createFlow()),
    before = structuredClone(r);
  const s = handoff(r, old);
  assert.ok(validRecruitment(r));
  assert.ok(validFlow(s));
  for (const key of [
    "employees",
    "tasks",
    "batches",
    "handover",
    "vendor",
  ] as const)
    assert.deepEqual(s[key], old[key]);
  assert.deepEqual(r, before);
  assert.equal(s.imports!.length, 1);
  assert.equal(s.imports![0].version, 1);
  assert.deepEqual(s.imports![0].processedLines, []);
  assert.equal(old.imports, undefined);
  assert.equal(s.events.length, old.events.length + 1);
});
test("only minimal source pointers and explicit synthetic fields cross into B2", () => {
  const s = commit();
  const text = JSON.stringify(s);
  assert.ok(!text.includes("PRIVATE_"));
  assert.ok(!text.includes("paragraphs"));
  assert.ok(!text.includes("ratings"));
  assert.ok(!text.includes("decisionNote"));
  assert.deepEqual(
    Object.keys(s.imports![0].recruitment![0]).sort(),
    [
      "company",
      "candidateId",
      "jobId",
      "companyRevision",
      "jobVersion",
      "transcriptRevision",
      "evaluationId",
      "decisionSequence",
      "at",
      "actor",
    ].sort(),
  );
});
for (const role of ["manager", "successor", "employee"] as Role[])
  test(`${role} cannot receive, refresh or consume recruiting handoff`, () => {
    const r = intent(),
      token = recruitmentToken(r, id)!;
    assert.throws(() =>
      runFlow(
        createFlow(),
        role,
        {
          type: "handoffRecruitment",
          id: "x",
          version: 0,
          token,
          draft: draft(),
          confirmed: true,
        },
        at,
        r,
      ),
    );
    assert.throws(() =>
      runFlow(
        handoff(r),
        role,
        { type: "commitImport", id: "IMP-R2", version: 1 },
        at,
        r,
      ),
    );
    assert.throws(() =>
      runFlow(
        handoff(r),
        role,
        {
          type: "handoffRecruitment",
          id: "IMP-R2",
          version: 1,
          token,
          confirmed: true,
        },
        at,
        r,
      ),
    );
  });
test("explicit HR scope acknowledgement required", () => {
  const r = intent();
  assert.throws(() =>
    runFlow(
      createFlow(),
      "hr",
      {
        type: "handoffRecruitment",
        id: "x",
        version: 0,
        token: recruitmentToken(r, id)!,
        draft: draft(),
        confirmed: false,
      },
      at,
      r,
    ),
  );
});
for (const field of [
  "companyRevision",
  "jobVersion",
  "transcriptRevision",
  "evaluationId",
  "decisionSequence",
  "company",
  "candidateId",
  "jobId",
] as const)
  test(`stale/foreign ${field} proof rejects reception`, () => {
    const r = intent(),
      token = { ...recruitmentToken(r, id)!, [field]: 999 };
    assert.throws(() =>
      runFlow(
        createFlow(),
        "hr",
        {
          type: "handoffRecruitment",
          id: "x",
          version: 0,
          token: token as any,
          draft: draft(),
          confirmed: true,
        },
        at,
        r,
      ),
    );
  });
for (const decision of ["continue", "hold", "end"] as const)
  test(`${decision} is not a current intent and blocks original commit`, () => {
    const r = step(
      intent(),
      { type: "decision", candidate: id, decision, note: "changed" },
      "decision",
    );
    assert.equal(recruitmentToken(r, id), null);
    assert.throws(() => commit(handoff(), r));
  });
for (const change of [
  "report",
  "review",
  "transcript",
  "checked",
  "standard",
  "company",
  "companyName",
  "decisionEvaluation",
  "missingDecisionHistory",
] as const)
  test(`current source ${change} invalidation blocks consumption after reload`, () => {
    const r = intent(),
      c = r.candidates[0],
      e = c.evaluations[0];
    if (change === "report") e.reportReviewed = false;
    if (change === "review") e.reviewed = false;
    if (change === "transcript") c.revision++;
    if (change === "checked") c.checkedRevision = 0;
    if (change === "standard") r.jobs[0].versions[0].status = "submitted";
    if (change === "company") r.companyRevision++;
    if (change === "companyName") r.company.name = "Other";
    if (change === "decisionEvaluation") c.decisionEvaluation = 100;
    if (change === "missingDecisionHistory") r.history = [];
    assert.equal(recruitmentToken(r, id), null);
    assert.throws(() => commit(JSON.parse(JSON.stringify(handoff())), r));
  });
test("missing, damaged or unavailable persisted R1 never falls back to synthetic intent", () => {
  for (const raw of [
    null,
    "{broken",
    "{}",
    JSON.stringify(createRecruitment()),
  ]) {
    const source = readRecruitmentSource({ getItem: () => raw }, "r2");
    assert.equal(recruitmentToken(source, id), null);
    assert.throws(() => commit(handoff(), source as any));
  }
  assert.equal(
    readRecruitmentSource(
      {
        getItem: () => {
          throw Error("unavailable");
        },
      },
      "r2",
    ),
    null,
  );
  let key = "";
  const r = intent();
  assert.deepEqual(
    readRecruitmentSource(
      {
        getItem: (k) => {
          key = k;
          return JSON.stringify(r);
        },
      },
      "r2",
    ),
    r,
  );
  assert.equal(key, "workspace.recruitment.r1.r2");
});
test("no R1 context supplied to original commit cannot bypass proof", () => {
  assert.throws(() =>
    runFlow(
      handoff(),
      "hr",
      { type: "commitImport", id: "IMP-R2", version: 1 },
      at,
    ),
  );
});
test("same candidate cannot be handed off twice under a different record/decision", () => {
  const r = intent(),
    s = handoff(r);
  assert.throws(() => handoff(r, s));
  assert.throws(() =>
    runFlow(
      s,
      "hr",
      {
        type: "handoffRecruitment",
        id: "other",
        version: 0,
        token: recruitmentToken(r, id)!,
        draft: draft(),
        confirmed: true,
      },
      at,
      r,
    ),
  );
  const done = commit(s, r);
  assert.throws(() => handoff(r, done));
  assert.throws(() => commit(done, r));
});
test("source redecision requires explicit refresh, keeps receipt history and original corrections", () => {
  let r = intent(),
    s = handoff(r);
  const d = structuredClone(s.imports![0]);
  d.rows[0][1] = "R2 Corrected Name";
  d.audit.push({
    line: 2,
    field: "name",
    before: "R2 Synthetic One",
    after: d.rows[0][1],
    reason: "synthetic correction",
  });
  s = runFlow(
    s,
    "hr",
    { type: "saveImport", id: d.id, version: 1, draft: d },
    at,
  );
  r = step(
    r,
    { type: "decision", candidate: id, decision: "hold", note: "hold" },
    "decision",
  );
  r = step(
    r,
    { type: "decision", candidate: id, decision: "intent", note: "new intent" },
    "decision",
  );
  assert.throws(() => commit(s, r));
  const old = structuredClone(s.imports![0]);
  s = runFlow(
    s,
    "hr",
    {
      type: "handoffRecruitment",
      id: "IMP-R2",
      version: 2,
      token: recruitmentToken(r, id)!,
      confirmed: true,
    },
    at,
    r,
  );
  assert.equal(s.imports![0].recruitment!.length, 2);
  assert.equal(s.imports![0].version, 3);
  assert.deepEqual(s.imports![0].recruitment![0], old.recruitment![0]);
  for (const key of [
    "rows",
    "originalRows",
    "audit",
    "mapping",
    "source",
  ] as const)
    assert.deepEqual(s.imports![0][key], old[key]);
  assert.equal(commit(s, r).employees.at(-1)!.name, "R2 Corrected Name");
});
test("refresh cannot modify completed handoff or reuse same proof or stale review version", () => {
  const r = intent(),
    s = handoff(r),
    token = recruitmentToken(r, id)!;
  for (const state of [s, commit(s, r)])
    for (const version of [0, 1, 2])
      assert.throws(() =>
        runFlow(
          state,
          "hr",
          {
            type: "handoffRecruitment",
            id: "IMP-R2",
            version,
            token,
            confirmed: true,
          },
          at,
          r,
        ),
      );
});
for (const field of [0, 1, 2, 3, 4, 5])
  test(`no fabricated required identity/plan field ${field}`, () => {
    const r = intent(),
      d = draft();
    d.rows[0][field] = "";
    d.originalRows = structuredClone(d.rows);
    assert.throws(() =>
      runFlow(
        createFlow(),
        "hr",
        {
          type: "handoffRecruitment",
          id: "x",
          version: 0,
          token: recruitmentToken(r, id)!,
          draft: d,
          confirmed: true,
        },
        at,
        r,
      ),
    );
  });
test("new handoff rejects wrong enterprise label, multiple rows and pre-existing provenance", () => {
  const r = intent();
  const cases = [draft(), draft(), draft()];
  cases[0].source = "Mingyuan";
  cases[1].rows.push([...cases[1].rows[0]]);
  cases[1].originalRows.push([...cases[1].rows[0]]);
  cases[2].recruitment = handoff(r).imports![0].recruitment;
  for (const d of cases)
    assert.throws(() =>
      runFlow(
        createFlow(),
        "hr",
        {
          type: "handoffRecruitment",
          id: "x",
          version: 0,
          token: recruitmentToken(r, id)!,
          draft: d,
          confirmed: true,
        },
        at,
        r,
      ),
    );
});
test("generic save cannot forge, remove or rewrite recruitment provenance", () => {
  const s = handoff(),
    d = structuredClone(s.imports![0]);
  assert.throws(() =>
    runFlow(
      createFlow(),
      "hr",
      { type: "saveImport", id: "forged", version: 0, draft: d },
      at,
    ),
  );
  delete d.recruitment;
  assert.throws(() =>
    runFlow(
      s,
      "hr",
      { type: "saveImport", id: "IMP-R2", version: 1, draft: d },
      at,
    ),
  );
  d.recruitment = structuredClone(s.imports![0].recruitment);
  d.recruitment![0].evaluationId++;
  assert.throws(() =>
    runFlow(
      s,
      "hr",
      { type: "saveImport", id: "IMP-R2", version: 1, draft: d },
      at,
    ),
  );
});
test("original review fixes keep source, original row, immutable processed row and audit prefix", () => {
  const s = handoff(),
    d = structuredClone(s.imports![0]);
  d.rows[0][0] = "R2-002";
  d.audit.push({
    line: 2,
    field: "id",
    before: "R2-001",
    after: "R2-002",
    reason: "synthetic identity recheck",
  });
  const saved = runFlow(
    s,
    "hr",
    { type: "saveImport", id: d.id, version: 1, draft: d },
    at,
  );
  const done = commit(saved),
    record = done.imports![0];
  assert.ok(validFlow(done));
  assert.equal(done.employees.at(-1)!.id, "R2-002");
  assert.equal(record.originalRows[0][0], "R2-001");
  assert.deepEqual(record.audit, d.audit);
  const edit = structuredClone(record);
  edit.rows[0][0] = "R2-003";
  assert.throws(() =>
    runFlow(
      done,
      "hr",
      { type: "saveImport", id: d.id, version: record.version, draft: edit },
      at,
    ),
  );
});
test("identity conflicts never attach to legacy Mingyuan, even exact duplicate", () => {
  const base = structuredClone(createFlow()),
    e = base.employees[0],
    r = intent();
  const variants = [
    [e.id, e.name, e.department, e.job, e.birth, e.joined],
    ["R2-002", e.name, "admin", "hr", "1998-01-01", "2026-12-02"],
    [e.id, "Other name", "admin", "hr", "1998-01-01", "2026-12-02"],
  ];
  for (const fields of variants)
    assert.throws(() =>
      runFlow(
        base,
        "hr",
        {
          type: "handoffRecruitment",
          id: "x",
          version: 0,
          token: recruitmentToken(r, id)!,
          draft: recruitmentDraft(id, fields),
          confirmed: true,
        },
        at,
        r,
      ),
    );
  const s = handoff(r),
    collision = structuredClone(s);
  collision.employees.push({
    ...e,
    id: "R2-001",
    name: "R2 Synthetic One",
    department: "admin",
    job: "hr",
    birth: "1998-01-01",
    joined: "2026-12-02",
  });
  assert.throws(() => commit(collision, r));
  assert.deepEqual(s.employees, base.employees);
});
test("single B2 persist failure keeps old aggregate; retry makes exactly one handoff and one employee", () => {
  let raw = JSON.stringify(createFlow());
  const r = intent(),
    next = handoff(r);
  assert.equal(
    writeStoredValue(
      {
        setItem: () => {
          throw Error("quota");
        },
      },
      "b2",
      next,
    ),
    false,
  );
  assert.deepEqual(JSON.parse(raw), createFlow());
  assert.ok(
    writeStoredValue(
      {
        setItem: (_, v) => {
          raw = v;
        },
      },
      "b2",
      next,
    ),
  );
  const loaded = readStoredValue(
    { getItem: () => raw },
    "b2",
    createFlow(),
    validFlow,
  );
  assert.equal(loaded.blocked, false);
  assert.equal(loaded.value.imports!.length, 1);
  const done = commit(loaded.value, r);
  assert.ok(validFlow(done));
  assert.equal(done.employees.length, createFlow().employees.length + 1);
  assert.throws(() => commit(done, r));
});
test("original B2 preparation, approval, material and arrival gates are not bypassed", () => {
  let s = commit();
  const b = s.batches.at(-1)!,
    taskId = b.taskId;
  assert.equal(s.employees.at(-1)!.status, "incoming");
  assert.equal(s.employees.at(-1)!.actualStartDate, undefined);
  assert.equal(s.employees.at(-1)!.expectedDate, "2026-12-02");
  assert.equal(b.source, "BGOne · BG-C001 · R2");
  assert.ok(s.tasks.at(-1)!.zh.startsWith("BGOne"));
  assert.throws(() =>
    runFlow(
      s,
      "hr",
      {
        type: "arrival",
        batchId: b.id,
        employeeId: "R2-001",
        status: "arrived",
        date: "2026-12-02",
        note: "synthetic",
      },
      at,
    ),
  );
  assert.throws(() =>
    runFlow(s, "hr", { type: "finishBatch", batchId: b.id }, at),
  );
  for (const p of b.preparation)
    s = runFlow(
      s,
      "hr",
      {
        type: "prepare",
        batchId: b.id,
        itemId: p.id,
        evidence: "Synthetic arrangement and owner",
        version: s.tasks.find((t) => t.id === taskId)!.version,
      },
      at,
    );
  s = runFlow(
    s,
    "hr",
    {
      type: "submit",
      batchId: b.id,
      version: s.tasks.find((t) => t.id === taskId)!.version,
    },
    at,
  );
  s = runFlow(
    s,
    "manager",
    {
      type: "decide",
      taskId,
      version: s.tasks.find((t) => t.id === taskId)!.version,
      returned: false,
      reason: "",
    },
    at,
  );
  s = runFlow(
    s,
    "hr",
    {
      type: "arrival",
      batchId: b.id,
      employeeId: "R2-001",
      status: "arrived",
      date: "2026-12-02",
      note: "Synthetic manual arrival",
    },
    at,
  );
  assert.throws(() =>
    runFlow(s, "hr", { type: "finishBatch", batchId: b.id }, at),
  );
  s = runFlow(
    s,
    "hr",
    {
      type: "reviewMaterials",
      batchId: b.id,
      revision: s.batches.at(-1)!.revision || 0,
      note: "Synthetic requirements checked manually",
    },
    at,
  );
  s = runFlow(s, "hr", { type: "finishBatch", batchId: b.id }, at);
  assert.equal(s.tasks.find((t) => t.id === taskId)!.status, "done");
  assert.equal(s.employees.at(-1)!.status, "active");
  assert.ok(validFlow(s));
  const changed = step(
    intent(),
    { type: "decision", candidate: id, decision: "end", note: "later change" },
    "decision",
  );
  const snapshot = structuredClone(s);
  assert.equal(recruitmentToken(changed, id), null);
  assert.deepEqual(s, snapshot);
});
test("old B2 imports remain compatible and do not require recruiting source", () => {
  const d = draft();
  let s = runFlow(
    createFlow(),
    "hr",
    { type: "saveImport", id: "legacy", version: 0, draft: d },
    at,
  );
  s = runFlow(s, "hr", { type: "commitImport", id: "legacy", version: 1 }, at);
  assert.ok(validFlow(s));
  assert.equal(s.imports![0].recruitment, undefined);
  assert.ok(validImportDraft(d));
});
test("persisted malformed or ambiguous provenance is blocked instead of repaired", () => {
  const s = handoff(),
    r = s.imports![0];
  assert.ok(validSavedImport(r));
  assert.ok(validRecruitmentReceipts(r.recruitment));
  for (const change of [
    "empty",
    "badVersion",
    "duplicateCandidate",
    "wrongSource",
    "processedWithoutBatch",
    "wrongBatchEmployee",
    "wrongEmployeeSource",
  ]) {
    const value = structuredClone(
        change.startsWith("wrongBatch") || change === "wrongEmployeeSource"
          ? commit()
          : s,
      ),
      record = value.imports![0];
    if (change === "empty") record.recruitment = [];
    if (change === "badVersion") record.recruitment![0].evaluationId = -1;
    if (change === "duplicateCandidate")
      value.imports!.push({ ...structuredClone(record), id: "other" });
    if (change === "wrongSource") record.source = "Mingyuan";
    if (change === "processedWithoutBatch") record.processedLines = [2];
    if (change === "wrongBatchEmployee")
      value.batches.at(-1)!.employeeIds[0] = "VN-001";
    if (change === "wrongEmployeeSource")
      value.employees.at(-1)!.source = "other";
    assert.equal(validFlow(value), false, change);
  }
  assert.ok(
    sameRecruitmentToken(r.recruitment![0], recruitmentToken(intent(), id)!),
  );
});

test("manual intake retains original whitespace while original importer normalizes identity", () => {
  const r = intent(),
    d = recruitmentDraft(id, [
      " R2-SPACE ",
      " R2 Synthetic Space ",
      "admin",
      "hr",
      "1998-01-01",
      "2026-12-02",
    ]);
  const s = runFlow(
    createFlow(),
    "hr",
    {
      type: "handoffRecruitment",
      id: "IMP-R2",
      version: 0,
      token: recruitmentToken(r, id)!,
      draft: d,
      confirmed: true,
    },
    at,
    r,
  );
  const done = commit(s, r);
  assert.ok(validFlow(done));
  assert.equal(done.employees.at(-1)!.id, "R2-SPACE");
  assert.equal(done.imports![0].originalRows[0][0], " R2-SPACE ");
});
test("handoff regenerates minimal proof instead of trusting extra payload fields", () => {
  const r = intent(),
    token = { ...recruitmentToken(r, id)!, privateNote: "PRIVATE_PAYLOAD" };
  const intake = { ...draft(), evaluation: "PRIVATE_DRAFT_PAYLOAD" };
  const s = runFlow(
    createFlow(),
    "hr",
    {
      type: "handoffRecruitment",
      id: "IMP-R2",
      version: 0,
      token,
      draft: intake,
      confirmed: true,
    },
    at,
    r,
  );
  assert.ok(!JSON.stringify(s).includes("PRIVATE_PAYLOAD"));
  assert.ok(!JSON.stringify(s).includes("PRIVATE_DRAFT_PAYLOAD"));
});
test("unrelated candidate activity does not stale the already confirmed decision pointers", () => {
  const r = intent(),
    changed = step(r, { type: "load", candidate: "BG-C002" });
  assert.ok(
    sameRecruitmentToken(
      recruitmentToken(r, id)!,
      recruitmentToken(changed, id)!,
    ),
  );
  assert.ok(validFlow(commit(handoff(r), changed)));
});
test("processed recruiting row with truncated cells is rejected without throwing", () => {
  const s = commit();
  s.imports![0].rows[0] = [];
  assert.equal(validFlow(s), false);
});

for (const candidate of ["BG-C002", "BG-C003"])
  test(`non-default ${candidate} keeps exact source through original creation`, () => {
    let r = intent();
    r = step(r, { type: "load", candidate });
    r = step(r, { type: "check", candidate });
    r = step(r, { type: "generate", candidate });
    r = step(
      r,
      { type: "review", candidate, note: "synthetic review" },
      "interviewer",
    );
    r = step(r, { type: "report", candidate, note: "synthetic report" });
    r = step(
      r,
      {
        type: "decision",
        candidate,
        decision: "intent",
        note: "synthetic intent",
      },
      "decision",
    );
    const d = recruitmentDraft(candidate, [
      candidate + "-SYN",
      "Synthetic " + candidate,
      "admin",
      "hr",
      "1998-01-01",
      "2026-12-02",
    ]);
    let s = runFlow(
      createFlow(),
      "hr",
      {
        type: "handoffRecruitment",
        id: "non-default",
        version: 0,
        token: recruitmentToken(r, candidate)!,
        draft: d,
        confirmed: true,
      },
      at,
      r,
    );
    s = runFlow(
      s,
      "hr",
      { type: "commitImport", id: "non-default", version: 1 },
      at,
      r,
    );
    assert.ok(validFlow(s));
    assert.equal(s.imports![0].recruitment![0].candidateId, candidate);
    assert.ok(s.employees.at(-1)!.source.includes(candidate));
    assert.ok(!s.employees.at(-1)!.source.includes("BG-C001"));
  });
