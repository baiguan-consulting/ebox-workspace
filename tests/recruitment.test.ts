import test from "node:test";
import assert from "node:assert/strict";
import {
  actorsForRole,
  canSeeCandidate,
  createRecruitment,
  evaluationCurrent,
  latestEvaluation,
  latestVersion,
  presetAvailable,
  recruitmentKey,
  reportCurrent,
  runRecruitment,
  validRecruitment,
  type RecruitActor,
  type RecruitCommand,
  type RecruitmentState,
} from "../src/recruitment";
import { candidateSeeds, jobSeeds } from "../src/recruitmentData";
import { posterSvg } from "../src/recruitmentPoster";
import { readStoredValue, writeStoredValue } from "../src/storage";
import type { Role } from "../src/workflow";
const at = "2026-12-02T08:00:00.000Z";
function step(
  s: RecruitmentState,
  command: RecruitCommand,
  actor: RecruitActor = "coordinator",
  role: Role = actor === "owner" || actor === "decision"
    ? "manager"
    : actor === "interviewer"
      ? "successor"
      : "hr",
) {
  return runRecruitment(s, role, actor, command, s.revision, at);
}
function ready() {
  let s = createRecruitment();
  s = step(s, { type: "submit", job: "hr", version: 1 });
  s = step(s, { type: "confirm", job: "hr", version: 1 }, "owner");
  return step(s, { type: "pack", job: "hr", version: 1 });
}
function assessed(id = "BG-C002") {
  let s = ready();
  s = step(s, { type: "load", candidate: id });
  s = step(s, { type: "check", candidate: id });
  return step(s, { type: "generate", candidate: id });
}
function reviewed() {
  let s = assessed();
  s = step(
    s,
    { type: "review", candidate: "BG-C002", note: "引用与待核实事项已检查" },
    "interviewer",
  );
  return step(s, {
    type: "report",
    candidate: "BG-C002",
    note: "报告准确反映材料边界",
  });
}

test("recruitment seeds are bilingual synthetic data: 5 distinct jobs, 10 core questions, 3 candidates", () => {
  const s = createRecruitment();
  assert.ok(validRecruitment(s));
  assert.equal(s.jobs.length, 5);
  assert.equal(jobSeeds[0].questions.length, 10);
  assert.equal(s.candidates.length, 3);
  assert.equal(
    new Set(jobSeeds.map((j) => JSON.stringify(j.criteria))).size,
    5,
  );
  assert.ok(
    jobSeeds.every(
      (j) => j.criteria.reduce((sum, c) => sum + c.weight, 0) === 100,
    ),
  );
  assert.ok(
    candidateSeeds.every((c) =>
      c.ratings.every((r) => r.level === null || r.refs.length > 0),
    ),
  );
});
test("recruitment keys are separate from B2 and reject unsafe namespaces", () => {
  assert.equal(recruitmentKey("b2"), "workspace.recruitment.r1.b2");
  assert.equal(recruitmentKey("../b2"), "workspace.recruitment.r1");
  assert.equal(recruitmentKey(null), "workspace.recruitment.r1");
});
test("commands are immutable and reject stale revisions", () => {
  const s = createRecruitment();
  const before = JSON.stringify(s);
  const next = step(s, { type: "submit", job: "hr", version: 1 });
  assert.equal(JSON.stringify(s), before);
  assert.equal(next.revision, 2);
  assert.throws(() =>
    runRecruitment(
      next,
      "hr",
      "coordinator",
      { type: "submit", job: "hr", version: 1 },
      1,
      at,
    ),
  );
});
test("employee and mismatched top-level roles cannot act as recruitment managers", () => {
  const s = createRecruitment();
  assert.deepEqual(actorsForRole("employee"), []);
  assert.throws(() =>
    step(
      s,
      { type: "submit", job: "hr", version: 1 },
      "coordinator",
      "employee",
    ),
  );
  assert.throws(() =>
    step(
      s,
      { type: "submit", job: "hr", version: 1 },
      "coordinator",
      "manager",
    ),
  );
  assert.equal(canSeeCandidate("interviewer", "unknown"), false);
});
test("standard submit, reasoned return, confirmation and pack generation are version bound", () => {
  let s = createRecruitment();
  assert.throws(() => step(s, { type: "pack", job: "hr", version: 1 }));
  s = step(s, { type: "submit", job: "hr", version: 1 });
  assert.throws(() => step(s, { type: "confirm", job: "hr", version: 1 }));
  assert.throws(() =>
    step(s, { type: "return", job: "hr", version: 1, note: " " }, "owner"),
  );
  s = step(
    s,
    { type: "return", job: "hr", version: 1, note: "补充职责" },
    "owner",
  );
  s = step(s, { type: "submit", job: "hr", version: 1 });
  s = step(s, { type: "confirm", job: "hr", version: 1 }, "owner");
  s = step(s, { type: "pack", job: "hr", version: 1 });
  assert.throws(() => step(s, { type: "pack", job: "hr", version: 1 }));
  assert.ok(latestVersion(s, "hr").pack);
});
test("saving new job versions preserves confirmed snapshots and requires 100 percent weights", () => {
  const s = ready();
  const v = latestVersion(s, "hr");
  const next = step(s, {
    type: "version",
    job: "hr",
    jd: ["新职责", "Nhiệm vụ mới"],
    criteria: v.criteria,
  });
  assert.deepEqual(next.jobs[0].versions[0], v);
  assert.equal(latestVersion(next, "hr").status, "draft");
  assert.equal(latestVersion(next, "hr").pack, false);
  const bad = structuredClone(v.criteria);
  bad[0].weight = 99;
  assert.throws(() =>
    step(s, { type: "version", job: "hr", jd: v.jd, criteria: bad }),
  );
});
test("audio-free generation requires a confirmed pack and checked, loaded transcript", () => {
  let s = createRecruitment();
  assert.throws(() => step(s, { type: "generate", candidate: "BG-C002" }));
  s = ready();
  assert.throws(() => step(s, { type: "check", candidate: "BG-C002" }));
  s = step(s, { type: "load", candidate: "BG-C002" });
  assert.throws(() => step(s, { type: "generate", candidate: "BG-C002" }));
  s = step(s, { type: "check", candidate: "BG-C002" });
  s = step(s, { type: "generate", candidate: "BG-C002" });
  assert.ok(evaluationCurrent(s, s.candidates[1]));
  assert.throws(() => step(s, { type: "generate", candidate: "BG-C002" }));
});
test("unasked items remain unassessed, not zero, and no candidate has a fabricated total", () => {
  const s = assessed("BG-C001");
  const e = latestEvaluation(s.candidates[0])!;
  assert.equal(e.ratings[4].level, null);
  assert.deepEqual(e.ratings[4].refs, []);
  assert.equal("total" in e, false);
  assert.equal(e.ratings.filter((r) => r.level !== null).length, 4);
});
test("revised transcripts retain old source snapshots, invalidate evaluations and block preset reuse", () => {
  let s = reviewed();
  const before = structuredClone(s.candidates[1]);
  const paragraphs = structuredClone(before.paragraphs);
  paragraphs[0].text[0] += "修订";
  s = step(s, { type: "transcript", candidate: "BG-C002", paragraphs });
  const c = s.candidates[1];
  assert.equal(c.revision, 2);
  assert.deepEqual(c.transcripts[0].paragraphs, before.paragraphs);
  assert.deepEqual(c.evaluations, before.evaluations);
  assert.equal(evaluationCurrent(s, c), false);
  assert.equal(reportCurrent(s, c), false);
  s = step(s, { type: "check", candidate: c.id });
  assert.equal(presetAvailable(s, s.candidates[1]), false);
  assert.throws(() => step(s, { type: "generate", candidate: c.id }));
  assert.throws(() =>
    step(
      s,
      {
        type: "decision",
        candidate: c.id,
        decision: "intent",
        note: "错误依据",
      },
      "decision",
    ),
  );
});
test("edited company context and standards cannot silently reuse preset AI assessments", () => {
  let s = ready();
  s = step(s, {
    type: "company",
    company: { ...s.company, profile: "新模拟行业背景 / Bối cảnh mới" },
  });
  const v = latestVersion(s, "hr");
  s = step(s, { type: "version", job: "hr", jd: v.jd, criteria: v.criteria });
  s = step(s, { type: "submit", job: "hr", version: 2 });
  s = step(s, { type: "confirm", job: "hr", version: 2 }, "owner");
  s = step(s, { type: "pack", job: "hr", version: 2 });
  assert.equal(presetAvailable(s, s.candidates[1]), false);
});
test("new confirmed standards invalidate current comparisons but preserve historical evaluations", () => {
  let s = reviewed();
  const original = structuredClone(s.candidates[1].evaluations);
  const v = latestVersion(s, "hr");
  s = step(s, {
    type: "version",
    job: "hr",
    jd: [v.jd[0] + "新版", v.jd[1]],
    criteria: v.criteria,
  });
  assert.ok(evaluationCurrent(s, s.candidates[1]));
  s = step(s, { type: "submit", job: "hr", version: 2 });
  s = step(s, { type: "confirm", job: "hr", version: 2 }, "owner");
  assert.equal(evaluationCurrent(s, s.candidates[1]), false);
  assert.deepEqual(s.candidates[1].evaluations, original);
});
test("manual scoring requires evidence, cannot cite missing answers or nonexistent paragraphs", () => {
  const s = assessed("BG-C001");
  const ratings = structuredClone(latestEvaluation(s.candidates[0])!.ratings);
  ratings[4] = { ...ratings[4], level: 3, refs: ["A06"] };
  assert.throws(() =>
    step(s, { type: "rate", candidate: "BG-C001", ratings, note: "新增" }),
  );
  ratings[4].refs = ["Z99"];
  assert.throws(() =>
    step(s, { type: "rate", candidate: "BG-C001", ratings, note: "新增" }),
  );
  ratings[4].refs = [];
  assert.throws(() =>
    step(s, { type: "rate", candidate: "BG-C001", ratings, note: "新增" }),
  );
});
test("manual changes need reasons and create new evaluation drafts without overwriting reviews", () => {
  let s = reviewed();
  const previous = structuredClone(latestEvaluation(s.candidates[1])!);
  const ratings = structuredClone(previous.ratings);
  ratings[0].reason[0] = "人工补充说明";
  assert.throws(() =>
    step(s, { type: "rate", candidate: "BG-C002", ratings, note: " " }),
  );
  s = step(s, {
    type: "rate",
    candidate: "BG-C002",
    ratings,
    note: "补充依据",
  });
  assert.deepEqual(s.candidates[1].evaluations[0], previous);
  assert.equal(latestEvaluation(s.candidates[1])!.reviewed, false);
  assert.equal(latestEvaluation(s.candidates[1])!.reportReviewed, false);
});
test("interviewer, HR report reviewer and decision maker have distinct permissions", () => {
  let s = assessed();
  assert.throws(() =>
    step(s, { type: "review", candidate: "BG-C002", note: "越权" }),
  );
  assert.throws(() =>
    step(s, { type: "report", candidate: "BG-C002", note: "跳步骤" }),
  );
  assert.throws(() =>
    step(
      s,
      {
        type: "decision",
        candidate: "BG-C002",
        decision: "intent",
        note: "跳步骤",
      },
      "decision",
    ),
  );
  s = step(
    s,
    { type: "review", candidate: "BG-C002", note: "面试官复核" },
    "interviewer",
  );
  s = step(s, { type: "report", candidate: "BG-C002", note: "HR复核" });
  assert.throws(() =>
    step(s, {
      type: "decision",
      candidate: "BG-C002",
      decision: "intent",
      note: "HR不能决定",
    }),
  );
  s = step(
    s,
    {
      type: "decision",
      candidate: "BG-C002",
      decision: "intent",
      note: "安排核对录用条件",
    },
    "decision",
  );
  assert.ok(reportCurrent(s, s.candidates[1]));
  assert.equal(s.candidates[1].decision, "intent");
  assert.equal("employees" in s, false);
  assert.equal("batches" in s, false);
});
test("company revisions preserve snapshots and disable old material confirmations", () => {
  let s = ready();
  s = step(s, {
    type: "company",
    company: { ...s.company, location: "模拟新地点 / Địa điểm giả lập mới" },
  });
  assert.equal(s.jobs[0].versions[0].companyRevision, 1);
  assert.equal(s.companyRevision, 2);
  assert.throws(() => step(s, { type: "material", job: "hr", version: 1 }));
});
test("all three synthetic candidates are assigned for interviewer review; unknown candidates rejected", () => {
  assert.ok(candidateSeeds.every((c) => canSeeCandidate("interviewer", c.id)));
  assert.throws(() =>
    step(ready(), { type: "load", candidate: "BG-C999" }, "interviewer"),
  );
});
test("malformed nested recruitment data blocks reads without overwriting original keys", () => {
  const mutations = [
    (s: any) => (s.candidates[0].transcripts[0].paragraphs[0].id = "fake"),
    (s: any) => (s.jobs[0].versions[0].criteria[0].weight = 99),
    (s: any) =>
      s.history.push({
        at: "bad",
        actor: "owner",
        action: "confirm",
        target: "hr",
        note: "",
      }),
    (s: any) => s.candidates[0].evaluations.push({ id: 1 }),
    (s: any) => (s.company.name = "Other"),
  ];
  for (const mutate of mutations) {
    const s = createRecruitment();
    mutate(s);
    assert.equal(validRecruitment(s), false);
    const raw = JSON.stringify(s);
    const map = new Map([
      ["recruit", raw],
      ["b2", "untouched"],
    ]);
    const result = readStoredValue(
      { getItem: (key) => map.get(key) ?? null },
      "recruit",
      createRecruitment(),
      validRecruitment,
    );
    assert.ok(result.blocked);
    assert.equal(map.get("recruit"), raw);
    assert.equal(map.get("b2"), "untouched");
  }
});
test("failed recruitment persistence leaves existing B2 and recruitment snapshots intact", () => {
  const s = ready();
  const next = step(s, { type: "load", candidate: "BG-C001" });
  const map = new Map([
    ["recruit", JSON.stringify(s)],
    ["b2", "legacy"],
  ]);
  const saved = writeStoredValue(
    {
      setItem: () => {
        throw new Error("quota");
      },
    },
    "recruit",
    next,
  );
  assert.equal(saved, false);
  assert.equal(JSON.parse(map.get("recruit")!).revision, s.revision);
  assert.equal(map.get("b2"), "legacy");
});
test("poster templates escape injected text, retain simulation label and fit body above footer", () => {
  const v = createRecruitment().jobs[0].versions[0];
  v.company.location = '<script>alert("x")</script> & Bắc Ninh';
  for (let style = 0; style < 3; style++) {
    for (const language of ["zh", "vi", "both"] as const) {
      const svg = posterSvg(jobSeeds[0].title, v, style, language);
      assert.ok(!svg.includes("<script>"));
      assert.ok(svg.includes("&lt;script&gt;"));
      assert.ok(svg.includes("Không phải tin tuyển dụng thật"));
      const ys = [...svg.matchAll(/<text x="70" y="(\d+)"/g)].map((m) =>
        Number(m[1]),
      );
      assert.ok(ys.slice(2, -2).every((y) => y < 1040));
    }
  }
});

test("decision changes retain the chosen value and evaluation in the operation log", () => {
  let s = reviewed();
  s = step(
    s,
    {
      type: "decision",
      candidate: "BG-C002",
      decision: "continue",
      note: "先补问",
    },
    "decision",
  );
  s = step(
    s,
    {
      type: "decision",
      candidate: "BG-C002",
      decision: "intent",
      note: "核对录用条件",
    },
    "decision",
  );
  assert.ok(
    s.history.some(
      (h) => h.action === "decision:continue:E1" && h.note === "先补问",
    ),
  );
  assert.equal(s.history.at(-1)?.action, "decision:intent:E1");
});
test("empty bilingual scoring reasons are rejected even if a valid citation exists", () => {
  const s = assessed();
  const ratings = structuredClone(latestEvaluation(s.candidates[1])!.ratings);
  ratings[0].reason = ["", ""];
  assert.throws(() =>
    step(s, { type: "rate", candidate: "BG-C002", ratings, note: "调整" }),
  );
});
test("inconsistent current transcript and history, or review without reviewer evidence, fail validation", () => {
  const s = assessed();
  const inconsistent = structuredClone(s);
  inconsistent.candidates[1].paragraphs[0].text = ["不一致", "Không khớp"];
  assert.equal(validRecruitment(inconsistent), false);
  const bad = structuredClone(s);
  latestEvaluation(bad.candidates[1])!.reviewed = true;
  assert.equal(validRecruitment(bad), false);
});
