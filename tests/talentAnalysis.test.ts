import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceContext, type Workspace } from "../src/context";
import { TalentService } from "../src/TalentService";
import { createServiceTask } from "../src/serviceTask";
import {
  assignTalent,
  buildTalentDraft,
  calculateTalent,
  editTalent,
  followTalent,
  newTalentSession,
  readTalent,
  reviewTalent,
  revokeTalent,
  submitTalent,
  talentAdapter,
  talentFrame,
  vietnamToday,
  type TalentMetrics,
  type TalentRole,
  type TalentSession,
} from "../src/talentAnalysis";

const now = Date.parse("2026-12-09T03:00:00Z"),
  ws = "b2:t1-test";
const frame = (s: TalentSession, role: TalentRole = "hr", time = now) =>
  talentFrame(s, role, ws, true, time);
function fresh() {
  let s = assignTalent(
    newTalentSession(ws),
    "hr",
    ws,
    true,
    now,
    ["metrics", "job", "people", "executive"],
    ["LAB-E001", "LAB-E002"],
  );
  s = editTalent(s, "hr", ws, true, now, s.period, {
    ...s.metrics,
    comparable: true,
    unchangedProductivity: true,
  });
  return editTalent(s, "hr", ws, true, now, s.period, {
    ...s.metrics,
    checked: true,
  });
}
function submitted() {
  const s = fresh();
  return submitTalent(
    s,
    "hr",
    ws,
    true,
    now,
    JSON.stringify(buildTalentDraft(frame(s)!.input)),
  );
}
const adopted = () =>
  reviewTalent(
    submitted(),
    "manager",
    ws,
    true,
    now,
    "training",
    "Synthetic 30-day observation, not appraisal",
    "2027-01-08",
  );

test("T1 default denies every role with no grant", () => {
  for (const role of ["hr", "manager", "successor", "employee"] as const) {
    assert.equal(frame(newTalentSession(ws), role), null);
    assert.equal(readTalent(newTalentSession(ws), role, ws, true, now), null);
  }
});
for (const role of ["manager", "successor", "employee"] as const) {
  test(`T1 ${role} cannot assign, edit, revoke or run author service`, () => {
    const s = fresh();
    assert.throws(() => assignTalent(s, role, ws, true, now, ["metrics"], []));
    assert.throws(() =>
      editTalent(s, role, ws, true, now, s.period, s.metrics),
    );
    assert.throws(() => revokeTalent(s, role));
    assert.equal(frame(s, role), null);
    assert.throws(() => submitTalent(s, role, ws, true, now, "{}"));
  });
}
for (const [name, workspace, ready, time] of [
  ["wrong-workspace", "other", true, now],
  ["read-failure", ws, false, now],
  ["expiry", ws, true, now + 1800_000],
  ["before-grant", ws, true, now - 1],
  ["invalid-time", ws, true, NaN],
] as const)
  test(`T1 ${name} denies projections and every business action`, () => {
    const s = submitted();
    assert.equal(talentFrame(s, "hr", workspace, ready, time), null);
    assert.equal(readTalent(s, "manager", workspace, ready, time), null);
    assert.throws(() =>
      reviewTalent(
        s,
        "manager",
        workspace,
        ready,
        time,
        "training",
        "checked",
        "2027-01-08",
      ),
    );
    assert.throws(() =>
      followTalent(
        adopted(),
        "successor",
        workspace,
        ready,
        time,
        "2026-12-09",
        "started",
      ),
    );
  });
test("T1 assignment validates unknown and duplicate objects/fields", () => {
  for (const [fields, people] of [
    [["unknown"], []],
    [["metrics", "metrics"], []],
    [["people"], ["VN-007"]],
    [["people"], ["LAB-E001", "LAB-E001"]],
    [["metrics"], ["LAB-E001"]],
    [[], []],
  ]) {
    assert.throws(() =>
      assignTalent(
        newTalentSession(ws),
        "hr",
        ws,
        true,
        now,
        fields as never,
        people as never,
      ),
    );
  }
});
test("T1 minimal projection omits all unselected fields and people", () => {
  const s = assignTalent(
    newTalentSession(ws),
    "hr",
    ws,
    true,
    now,
    ["people"],
    ["LAB-E002"],
  );
  const i = frame(s)!.input;
  assert.equal(i.metrics, undefined);
  assert.equal(i.job, undefined);
  assert.equal(i.executive, undefined);
  assert.deepEqual(i.people, [{ id: "LAB-E002", observationRefs: [] }]);
  assert.ok(!JSON.stringify(i).includes("LAB-E001"));
  assert.equal(talentAdapter.validate(i), "missing-evidence");
});
test("T1 aggregate workforce is not inferred from two sample persons", () => {
  const i = frame(fresh())!.input;
  assert.equal(i.metrics!.people, 4);
  assert.equal(i.people!.length, 2);
});
test("T1 independent S1 ORG-01 arithmetic has known expected values", () => {
  assert.deepEqual(calculateTalent(fresh().metrics, "2026-12"), {
    reason: "",
    unitsPerHour: 5,
    requiredHours: 800,
    gapHours: 160,
    additionalFteScenario: 1,
  });
  assert.deepEqual(
    buildTalentDraft(frame(fresh())!.input).metricBasis,
    fresh().metrics,
  );
});
for (const [name, patch] of [
  ["hours-zero", { hours: 0 }],
  ["units-zero", { units: 0 }],
  ["fte-zero", { hoursPerFte: 0 }],
  ["people-zero", { people: 0 }],
  ["people-fraction", { people: 1.5 }],
  ["missing-hours", { hours: null }],
  ["missing-units", { units: null }],
  ["missing-target", { target: null }],
  ["negative", { target: -1 }],
  ["nan", { hours: NaN }],
  ["infinite", { units: Infinity }],
  ["unchecked", { checked: false }],
  ["no-source", { ref: " " }],
  ["oversize-source", { ref: "x".repeat(201) }],
  ["unconfirmed-definitions", { comparable: false }],
  ["different-hours-period", { hoursPeriod: "2026-11" }],
  ["different-units-period", { unitsPeriod: "2026-11" }],
  ["no-assumption", { unchangedProductivity: false }],
] as [string, Partial<TalentMetrics>][])
  test(`T1 ${name} cannot produce ratio/scenario`, () => {
    const r = calculateTalent({ ...fresh().metrics, ...patch }, "2026-12");
    assert.ok(r.reason);
    assert.equal(r.unitsPerHour, null);
    assert.equal(r.additionalFteScenario, null);
  });
test("T1 no negative FTE layoff inference when target decreases", () => {
  const m = calculateTalent({ ...fresh().metrics, target: 1600 }, "2026-12");
  assert.equal(m.gapHours, 0);
  assert.equal(m.additionalFteScenario, 0);
});
test("T1 no metrics grant yields unknown not zero", () => {
  assert.equal(calculateTalent(undefined, "2026-12").unitsPerHour, null);
});
test("T1 observations only suggest further assessment; missing evidence never ranks last", () => {
  const d = buildTalentDraft(frame(fresh())!.input);
  assert.deepEqual(
    d.people.map((p) => p.finding),
    ["further-assessment-only", "insufficient-observation-no-ranking"],
  );
  assert.deepEqual(d.people[0].evidenceRefs, [
    "T1-SYN-OBS-01",
    "T1-SYN-OBS-02",
  ]);
  assert.equal(d.ranking, null);
  assert.equal(d.employmentDecision, null);
  assert.equal(d.improvement, null);
  assert.equal(d.executiveGaps.length, 3);
  assert.ok(d.jobDimensions.includes("working-conditions-evidence-missing"));
});
test("T1 facts or reference changes clear check, result and old review", () => {
  const s = adopted();
  const changed = editTalent(s, "hr", ws, true, now, s.period, {
    ...s.metrics,
    units: 3300,
    checked: true,
  });
  assert.equal(changed.metrics.checked, false);
  assert.equal(changed.packet, undefined);
  assert.equal(readTalent(changed, "manager", ws, true, now), null);
});
test("T1 period switch clears facts and grant, no observation/history carryover", () => {
  const s = editTalent(
    adopted(),
    "hr",
    ws,
    true,
    now,
    "2027-01",
    fresh().metrics,
  );
  assert.equal(s.metrics.hours, null);
  assert.equal(s.metrics.ref, "");
  assert.equal(s.grant, undefined);
  assert.equal(s.packet, undefined);
  const next = assignTalent(s, "hr", ws, true, now, ["people"], ["LAB-E001"]);
  assert.deepEqual(frame(next)!.input.people![0].observationRefs, []);
});
test("T1 direct source/permission/version mutation invalidates stored packet", () => {
  for (const mutate of [
    (s: TalentSession) => {
      s.metrics.target = 5000;
    },
    (s: TalentSession) => {
      s.grant!.people = [];
    },
    (s: TalentSession) => {
      s.revision++;
    },
    (s: TalentSession) => {
      s.period = "2027-01";
    },
  ]) {
    const s = submitted();
    mutate(s);
    assert.equal(readTalent(s, "manager", ws, true, now), null);
  }
});
test("T1 packet rejects forged output or duplicate submission", () => {
  assert.throws(() => submitTalent(fresh(), "hr", ws, true, now, "{}"));
  const s = submitted();
  assert.throws(() =>
    submitTalent(s, "hr", ws, true, now, JSON.stringify(s.packet!.draft)),
  );
});
test("T1 HR cannot independently adopt; successor cannot review; employee sees nothing", () => {
  for (const role of ["hr", "successor", "employee"] as const)
    assert.throws(() =>
      reviewTalent(
        submitted(),
        role,
        ws,
        true,
        now,
        "training",
        "checked",
        "2027-01-08",
      ),
    );
  assert.equal(readTalent(submitted(), "successor", ws, true, now), null);
  assert.equal(readTalent(adopted(), "employee", ws, true, now), null);
});
test("T1 independent return supports new run without silently adopting", () => {
  const s = reviewTalent(
    submitted(),
    "manager",
    ws,
    true,
    now,
    "return",
    "need more evidence",
    "",
  );
  assert.equal(s.packet!.state, "returned");
  const next = submitTalent(
    s,
    "hr",
    ws,
    true,
    now,
    JSON.stringify(buildTalentDraft(frame(s)!.input)),
  );
  assert.equal(next.packet!.state, "needs_review");
  assert.equal(next.packet!.action, undefined);
});
for (const due of ["", "2026-12-08", "2027-02-30", "2026-1-1"])
  test(`T1 rejects due ${due || "missing"}`, () => {
    assert.throws(() =>
      reviewTalent(
        submitted(),
        "manager",
        ws,
        true,
        now,
        "training",
        "checked",
        due,
      ),
    );
  });
test("T1 missing evidence may be returned but cannot adopt numerical scenario", () => {
  let s = fresh();
  s = editTalent(s, "hr", ws, true, now, s.period, { ...s.metrics, hours: 0 });
  s = submitTalent(
    s,
    "hr",
    ws,
    true,
    now,
    JSON.stringify(buildTalentDraft(frame(s)!.input)),
  );
  assert.throws(() =>
    reviewTalent(
      s,
      "manager",
      ws,
      true,
      now,
      "scheduling",
      "checked",
      "2027-01-08",
    ),
  );
  assert.equal(
    reviewTalent(
      s,
      "manager",
      ws,
      true,
      now,
      "return",
      "missing denominator",
      "",
    ).packet!.state,
    "returned",
  );
});
test("T1 adopted owner projection contains no individual evaluations or review notes/stamps", () => {
  const p = readTalent(adopted(), "successor", ws, true, now)!;
  const text = JSON.stringify(p);
  for (const value of [
    "LAB-E001",
    "LAB-E002",
    "observation",
    "Synthetic 30-day",
    "stamp",
    "640",
    "3200",
  ])
    assert.ok(!text.includes(value));
  assert.equal(p.action!.owner, "successor");
  assert.equal("draft" in p, false);
  const manager = readTalent(submitted(), "manager", ws, true, now)!;
  assert.ok(!JSON.stringify(manager).includes('"stamp"'));
});
test("T1 followup is one-shot process record, not actual improvement evidence", () => {
  const s = followTalent(
    adopted(),
    "successor",
    ws,
    true,
    now,
    "2026-12-09",
    "observed",
  );
  assert.equal(s.packet!.action!.followup!.status, "observed");
  assert.equal(s.packet!.draft.improvement, null);
  assert.throws(() =>
    followTalent(s, "successor", ws, true, now, "2026-12-09", "started"),
  );
});
for (const date of ["2026-12-10", "2026-12-08", "2026-02-30", ""])
  test(`T1 rejects followup date ${date || "missing"}`, () => {
    assert.throws(() =>
      followTalent(adopted(), "successor", ws, true, now, date, "started"),
    );
  });
test("T1 HR/manager cannot execute successor action and adoption cannot repeat", () => {
  for (const role of ["hr", "manager", "employee"] as const)
    assert.throws(() =>
      followTalent(adopted(), role, ws, true, now, "2026-12-09", "started"),
    );
  assert.throws(() =>
    reviewTalent(
      adopted(),
      "manager",
      ws,
      true,
      now,
      "training",
      "checked",
      "2027-01-08",
    ),
  );
});
test("T1 revoked duty removes owner action too", () => {
  assert.equal(
    readTalent(revokeTalent(adopted(), "hr"), "successor", ws, true, now),
    null,
  );
});
test("T1 C1 lifecycle requires review and only delivers once", async () => {
  const s = fresh();
  const runner = createServiceTask(talentAdapter, () => frame(s));
  assert.equal(runner.prepare(), true);
  assert.equal(await runner.run(), true);
  assert.equal(runner.deliver(), null);
  assert.equal(runner.review("author checked; independent review next"), true);
  assert.ok(runner.deliver());
  assert.equal(runner.deliver(), null);
});
test("T1 C1 old source/permission rejects output and late async completion", async () => {
  let s = fresh();
  let release!: (v: {
    text: string;
    evidence: { ref: string; field: string; value: string }[];
  }) => void;
  const adapter = {
    ...talentAdapter,
    process: () =>
      new Promise<Awaited<ReturnType<typeof talentAdapter.process>>>(
        (resolve) => {
          release = resolve;
        },
      ),
  };
  const runner = createServiceTask(adapter, () => frame(s));
  runner.prepare();
  const running = runner.run();
  const old = await talentAdapter.process(frame(s)!.input);
  s = revokeTalent(s, "hr");
  release(old);
  assert.equal(await running, false);
  assert.equal(runner.read().result, undefined);
});
test("T1 Vietnam day is not host/UTC day", () =>
  assert.equal(vietnamToday(Date.parse("2026-12-08T18:00:00Z")), "2026-12-09"));
for (const role of ["hr", "manager", "successor", "employee"] as const)
  for (const lang of ["zh", "vi"] as const)
    test(`T1 ${role}/${lang} SSR default reveals no metrics/evaluations or review controls`, () => {
      const w = {
        role,
        lang,
        pageMemory: new Map(),
        flowReadFailed: false,
        t: (zh: string, vi: string) => (lang === "zh" ? zh : vi),
        registerUnsaved: () => {},
      } as unknown as Workspace;
      const html = renderToStaticMarkup(
        createElement(
          WorkspaceContext.Provider,
          { value: w },
          createElement(TalentService),
        ),
      );
      for (const value of [
        'aria-label="T1 hours"',
        'aria-label="T1 packet"',
        'aria-label="T1 review note"',
        "T1-SYN-OBS-01",
      ])
        assert.ok(!html.includes(value));
      assert.equal(
        html.includes('aria-label="T1 scope metrics"'),
        role === "hr",
      );
    });
