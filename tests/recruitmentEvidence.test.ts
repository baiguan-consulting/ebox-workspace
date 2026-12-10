import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  createRecruitment,
  runRecruitment,
  validRecruitment,
  latestEvaluation,
  type RecruitActor,
  type RecruitCommand,
  type RecruitmentState,
} from "../src/recruitment";
import {
  recruitmentTerms,
  paragraphMatches,
  recruitmentSource,
  recruitmentSourceResults,
  recruitmentMatchFrame,
  recruitmentMatchAdapter,
  reviewedMatchRatings,
  emptyRecruitGrant,
  matchDimensions,
  type RecruitGrant,
} from "../src/recruitmentEvidence";
import { createServiceTask } from "../src/serviceTask";
import {
  RecruitmentSourcing,
  RecruitmentMatching,
} from "../src/RecruitmentService";
import { WorkspaceContext, type Workspace } from "../src/context";
import type { Role } from "../src/workflow";
import { candidateSeeds } from "../src/recruitmentData";

const at = "2026-12-09T03:00:00.000Z";
const id = "BG-C002";
const grant: RecruitGrant = {
  source: recruitmentSource,
  allowed: [id],
  confirmed: true,
};
const queries = ["名单", "日期", "确认", "面试", "个人资料"];
function step(
  state: RecruitmentState,
  c: RecruitCommand,
  actor: RecruitActor = "coordinator",
  role: Role = actor === "owner" || actor === "decision"
    ? "manager"
    : actor === "interviewer"
      ? "successor"
      : "hr",
) {
  return runRecruitment(state, role, actor, c, state.revision, at);
}
function ready() {
  let s = createRecruitment();
  s = step(s, { type: "submit", job: "hr", version: 1 });
  s = step(s, { type: "confirm", job: "hr", version: 1 }, "owner");
  s = step(s, { type: "pack", job: "hr", version: 1 });
  for (const candidate of ["BG-C001", "BG-C002", "BG-C003"]) {
    s = step(s, { type: "load", candidate });
    s = step(s, { type: "check", candidate });
  }
  assert.ok(validRecruitment(s));
  return s;
}
const frame = (s = ready(), g = grant, q = queries) =>
  recruitmentMatchFrame(
    s,
    "hr",
    "coordinator",
    true,
    "r1:r3",
    id,
    g,
    q,
    "original draft",
  );
const search = (s = ready(), g = grant, q = "名单") =>
  recruitmentSourceResults(s, "hr", "coordinator", true, "hr", 1, false, g, q);

test("R3 source defaults to no authorization, no ids/counts/text", () => {
  assert.deepEqual(search(ready(), emptyRecruitGrant()), {
    reason: "not-authorized",
    items: [],
  });
  assert.equal(frame(ready(), emptyRecruitGrant()), null);
});
for (const g of [
  { ...grant, source: "external" },
  { ...grant, source: "" },
  { ...grant, allowed: [] },
  { ...grant, confirmed: false },
  { ...grant, allowed: [id, id] },
  { ...grant, allowed: ["VN-007"] },
  { ...grant, allowed: ["BG-OTHER"] },
  { ...grant, allowed: ["BG-C001"] },
])
  test(`R3 refuses invalid/unassigned grant ${JSON.stringify(g)}`, () => {
    assert.equal(frame(ready(), g), null);
    if (!g.allowed.includes("BG-C001"))
      assert.deepEqual(search(ready(), g).items, []);
  });
for (const [role, actor] of [
  ["employee", "coordinator"],
  ["successor", "interviewer"],
  ["manager", "owner"],
  ["manager", "decision"],
  ["hr", "interviewer"],
  ["unknown", "coordinator"],
])
  test(`R3 default deny role/actor ${role}/${actor}`, () => {
    const s = ready();
    assert.equal(
      recruitmentMatchFrame(
        s,
        role as Role,
        actor as RecruitActor,
        true,
        "r1:r3",
        id,
        grant,
        queries,
        "",
      ),
      null,
    );
    assert.deepEqual(
      recruitmentSourceResults(
        s,
        role as Role,
        actor as RecruitActor,
        true,
        "hr",
        1,
        false,
        grant,
        "名单",
      ).items,
      [],
    );
  });
for (const condition of [
  "read-failed",
  "draft",
  "submitted",
  "no-pack",
  "company-changed",
  "job-new",
  "missing-candidate",
  "unloaded",
  "unchecked",
  "corrupt",
])
  test(`R3 prerequisite ${condition} blocks services`, () => {
    const s = ready();
    const v = s.jobs[0].versions[0],
      c = s.candidates[1];
    if (condition === "draft") {
      v.status = "draft";
      v.pack = false;
    }
    if (condition === "submitted") {
      v.status = "submitted";
      v.pack = false;
    }
    if (condition === "no-pack") v.pack = false;
    if (condition === "company-changed") s.companyRevision++;
    if (condition === "job-new")
      s.jobs[0].versions.push({
        ...structuredClone(v),
        version: 2,
        status: "draft",
        pack: false,
      });
    if (condition === "missing-candidate") s.candidates.splice(1, 1);
    if (condition === "unloaded") {
      c.loaded = false;
      c.checkedRevision = 0;
    }
    if (condition === "unchecked") c.checkedRevision = 0;
    if (condition === "corrupt") s.schema = 99 as 1;
    const readyFlag = condition !== "read-failed";
    assert.equal(
      recruitmentMatchFrame(
        s,
        "hr",
        "coordinator",
        readyFlag,
        "r1:r3",
        id,
        grant,
        queries,
        "",
      ),
      null,
    );
    assert.deepEqual(
      recruitmentSourceResults(
        s,
        "hr",
        "coordinator",
        readyFlag,
        "hr",
        1,
        false,
        grant,
        "名单",
      ).items,
      [],
    );
  });
for (const [job, version, dirty] of [
  ["purchase", 1, false],
  ["hr", 2, false],
  ["hr", 1, true],
] as const)
  test(`R3 source refuses wrong job/view/unsaved standard ${job}/${version}/${dirty}`, () => {
    assert.deepEqual(
      recruitmentSourceResults(
        ready(),
        "hr",
        "coordinator",
        true,
        job,
        version,
        dirty,
        grant,
        "名单",
      ),
      { reason: "not-authorized", items: [] },
    );
  });
test("R3 source only returns authorized checked candidate ids/refs, stable order, no new people", () => {
  const s = ready(),
    before = structuredClone(s);
  const result = search(s);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].id, id);
  assert.ok(result.items[0].refs.length);
  assert.deepEqual(
    Object.keys(result.items[0]).sort(),
    ["id", "revision", "refs"].sort(),
  );
  assert.ok(!JSON.stringify(result).includes("BG-C001"));
  assert.deepEqual(s, before);
});
test("R3 source no match is not rejection or fallback to every candidate", () => {
  assert.deepEqual(search(ready(), grant, "NO-SUCH-TERM"), {
    reason: "",
    items: [],
  });
  assert.equal(search(ready(), grant, " ").reason, "missing-query");
});
for (const query of [
  "年龄",
  "出生日期",
  "婚育",
  "性别",
  "民族",
  "tUỔI",
  "ngày sinh",
  "giới tính",
  "hôn nhân",
  "mang thai",
  "tôn giáo",
  "sức khỏe",
])
  test(`R3 blocks unrelated sensitive filter ${query}`, () => {
    assert.throws(() => recruitmentTerms(query), /unrelated-filter/);
    assert.equal(search(ready(), grant, query).reason, "unrelated-filter");
    const f = frame(ready(), grant, [query, "", "", "", ""])!;
    assert.equal(recruitmentMatchAdapter.validate(f.input), "unrelated-filter");
  });
for (const query of ["x".repeat(121), "x".repeat(41), "a b c d e f"])
  test(`R3 refuses keyword limits without truncation ${query.length}`, () => {
    assert.equal(search(ready(), grant, query).reason, "query-limit");
  });
test("R3 literal NFC/case matching keeps Vietnamese tones, OR behavior explicit", () => {
  assert.ok(paragraphMatches(["", "Xác nhận lịch hẹn"], "XÁC"));
  assert.ok(paragraphMatches(["名单日期", ""], "absent 名单"));
  assert.equal(paragraphMatches(["", "Xác nhận"], "xac"), false);
  assert.equal(paragraphMatches(["", "Xác nhận"], ""), false);
});
test("R3 input allowlist excludes summaries/preset ratings/internal decisions/history/old transcripts", () => {
  const s = ready();
  s.candidates[1].decisionNote = "PRIVATE-DECISION";
  const f = frame(s)!;
  assert.deepEqual(
    Object.keys(f.input).sort(),
    [
      "candidate",
      "transcript",
      "standard",
      "source",
      "jd",
      "criteria",
      "paragraphs",
      "queries",
    ].sort(),
  );
  assert.ok(!JSON.stringify(f.input).includes("PRIVATE-DECISION"));
  assert.ok(!JSON.stringify(f.input).includes("本轮未问到"));
  assert.equal(
    f.input.paragraphs.length,
    candidateSeeds[1].paragraphs.filter((p) => p.answered).length,
  );
  f.input.paragraphs[0].text[0] = "MUTATED";
  assert.notEqual(s.candidates[1].paragraphs[0].text[0], "MUTATED");
});
test("R3 one criterion can hit references while gaps stay null; no numeric ranking", async () => {
  const f = frame(ready(), grant, ["名单", "NO-SUCH", "", "", ""])!;
  const result = await recruitmentMatchAdapter.process(f.input);
  const dims = matchDimensions(f.input);
  assert.ok(dims[0].paragraphs.length);
  assert.equal(dims[1].paragraphs.length, 0);
  assert.ok(result.text.includes("待核 / Cần xác minh"));
  assert.ok(!/\d+%|排名|匹配度/.test(result.text));
  assert.equal(result.evidence[0].value, f.input.jd.join("\n"));
  const ratings = reviewedMatchRatings(f.input, result, [
    2,
    null,
    null,
    null,
    null,
  ]);
  assert.equal(ratings[0].level, 2);
  assert.ok(ratings[0].refs.length);
  assert.ok(ratings[0].reason[0].includes(dims[0].paragraphs[0].text[0]));
  for (const r of ratings.slice(1)) {
    assert.equal(r.level, null);
    assert.deepEqual(r.refs, []);
  }
  assert.throws(
    () => reviewedMatchRatings(f.input, result, [2, 3, null, null, null]),
    /missing-evidence/,
  );
  assert.throws(
    () => reviewedMatchRatings(f.input, result, [0, null, null, null, null]),
    /missing-evidence/,
  );
  assert.throws(
    () =>
      reviewedMatchRatings(f.input, { ...result, text: "forged" }, [
        null,
        null,
        null,
        null,
        null,
      ]),
    /result-changed/,
  );
});
for (const field of ["JD", "title", "requirement", "paragraph", "queries"])
  test(`R3 capacity/missing criteria input ${field}`, () => {
    const f = frame()!;
    if (field === "JD") f.input.jd[0] = "x".repeat(4001);
    if (field === "title") f.input.criteria[0].title[0] = "x".repeat(161);
    if (field === "requirement")
      f.input.criteria[0].requirement[0] = "x".repeat(1001);
    if (field === "paragraph") f.input.paragraphs[0].text[0] = "x".repeat(3001);
    if (field === "queries") f.input.queries = ["", "", "", "", ""];
    assert.equal(
      recruitmentMatchAdapter.validate(f.input),
      field === "queries" ? "missing-query" : "source-too-long",
    );
  });
for (const change of [
  "grant",
  "query",
  "draft",
  "role",
  "workspace",
  "rule-input",
  "material",
  "job",
  "read",
])
  test(`R3 C1 stale ${change} clears old result/review before delivery`, async () => {
    let s = ready(),
      g = structuredClone(grant),
      q = [...queries],
      draft = "draft",
      role: Role = "hr",
      workspace = "r1:r3",
      canRead = true;
    const runner = createServiceTask(recruitmentMatchAdapter, () =>
      recruitmentMatchFrame(
        s,
        role,
        "coordinator",
        canRead,
        workspace,
        id,
        g,
        q,
        draft,
      ),
    );
    runner.prepare();
    assert.ok(await runner.run());
    assert.ok(runner.review("checked"));
    if (change === "grant") g.confirmed = false;
    if (change === "query") q[0] = "changed";
    if (change === "draft") draft = "changed";
    if (change === "role") role = "manager";
    if (change === "workspace") workspace = "r1:other";
    if (change === "rule-input")
      s.jobs[0].versions[0].criteria[0].requirement[0] += " amended";
    if (change === "material")
      s = step(s, {
        type: "transcript",
        candidate: id,
        paragraphs: s.candidates[1].paragraphs.map((p, i) => ({
          ...p,
          text: i ? p.text : [p.text[0] + " changed", p.text[1]],
        })),
      });
    if (change === "job")
      s = step(s, {
        type: "version",
        job: "hr",
        jd: s.jobs[0].versions[0].jd,
        criteria: s.jobs[0].versions[0].criteria,
      });
    if (change === "read") canRead = false;
    assert.equal(runner.deliver(), null);
    assert.equal(runner.read().state, "blocked");
    assert.equal(runner.read().result, undefined);
  });
test("R3 variable current material changes evidence, not preset analysis", async () => {
  let s = ready();
  const original = await recruitmentMatchAdapter.process(frame(s)!.input);
  s = step(s, {
    type: "transcript",
    candidate: id,
    paragraphs: s.candidates[1].paragraphs.map((p, i) => ({
      ...p,
      text: i
        ? p.text
        : ["R3 DEMO 没有相关信息", "R3 DEMO Không có dữ liệu liên quan"],
    })),
  });
  s = step(s, { type: "check", candidate: id });
  const result = await recruitmentMatchAdapter.process(frame(s)!.input);
  assert.notDeepEqual(result, original);
  assert.ok(
    !result.evidence.some(
      (e) =>
        e.value ===
        original.evidence.find((e) => e.field === "paragraph:0")?.value,
    ),
  );
});
test("R3 result is a draft, original save then independent interviewer/report/decision remain", async () => {
  let s = ready();
  const before = structuredClone(s),
    f = frame(s)!;
  const runner = createServiceTask(recruitmentMatchAdapter, () => frame(s));
  runner.prepare();
  await runner.run();
  const output = runner.read().result!;
  const dims = matchDimensions(f.input),
    chosen = dims.map((d) => (d.paragraphs.length ? 2 : null));
  const ratings = reviewedMatchRatings(f.input, output, chosen);
  runner.review("R3 checked");
  const delivery = runner.deliver()!;
  assert.equal(runner.deliver(), null);
  assert.deepEqual(s, before);
  s = step(s, { type: "rate", candidate: id, ratings, note: delivery.text });
  assert.ok(validRecruitment(s));
  assert.equal(latestEvaluation(s.candidates[1])?.reviewed, false);
  assert.equal(latestEvaluation(s.candidates[1])?.reportReviewed, false);
  assert.equal(s.candidates[1].decision, "");
  assert.throws(() => step(s, { type: "report", candidate: id, note: "skip" }));
  s = step(
    s,
    { type: "review", candidate: id, note: "independent evidence review" },
    "interviewer",
  );
  s = step(s, { type: "report", candidate: id, note: "HR report review" });
  s = step(
    s,
    {
      type: "decision",
      candidate: id,
      decision: "continue",
      note: "not intent or arrival",
    },
    "decision",
  );
  assert.equal(s.candidates[1].decision, "continue");
  assert.deepEqual(s.jobs, before.jobs);
  assert.deepEqual(s.company, before.company);
  assert.deepEqual(s.candidates[0], before.candidates[0]);
  assert.deepEqual(s.candidates[2], before.candidates[2]);
});
for (const lang of ["zh", "vi"] as const)
  for (const [role, actor] of [
    ["hr", "coordinator"],
    ["successor", "interviewer"],
    ["manager", "owner"],
    ["employee", "coordinator"],
  ] as [Role, RecruitActor][])
    test(`R3 ${role}/${lang}: services default deny output, HR gets explicit input only`, () => {
      const s = ready(),
        value = {
          role,
          lang,
          t: (zh: string, vi: string) => (lang === "zh" ? zh : vi),
          registerUnsaved: () => {},
        } as unknown as Workspace;
      const markup = (child: ReturnType<typeof createElement>) =>
        renderToStaticMarkup(
          createElement(WorkspaceContext.Provider, { value }, child),
        );
      const source = markup(
        createElement(RecruitmentSourcing, {
          state: s,
          actor,
          job: "hr",
          version: 1,
          dirty: false,
          open: () => assert.fail(),
        }),
      );
      const match = markup(
        createElement(RecruitmentMatching, {
          state: s,
          actor,
          candidate: id,
          draftVersion: "",
          onAdopt: () => assert.fail(),
        }),
      );
      assert.equal(source.includes(recruitmentSource), role === "hr");
      assert.equal(match.includes("R3-LITERAL-EVIDENCE-1"), role === "hr");
      assert.ok(!source.includes(s.candidates[1].paragraphs[0].text[0]));
      assert.ok(!match.includes(s.candidates[1].paragraphs[0].text[0]));
    });
