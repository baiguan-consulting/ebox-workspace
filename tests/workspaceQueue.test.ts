import test from "node:test";
import assert from "node:assert/strict";
import {
  createFlow,
  runFlow,
  roles,
  type FlowState,
  type Role,
} from "../src/workflow";
import {
  createRecruitment,
  runRecruitment,
  type RecruitActor,
  type RecruitCommand,
  type RecruitmentState,
} from "../src/recruitment";
import { recruitmentDraft, recruitmentToken } from "../src/recruitmentHandoff";
import {
  workspaceQueue,
  readQueueRecruitment,
  resolveHomeEntry,
  type RecruitmentRead,
} from "../src/workspaceQueue";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceContext, type Workspace } from "../src/context";
import { RoleHome } from "../src/RoleWorkbench";

const at = "2026-12-02T08:00:00.000Z",
  id = "BG-C002";
const missing: RecruitmentRead = { status: "missing" };
const ready = (s: RecruitmentState): RecruitmentRead => ({
  status: "ready",
  state: s,
});
const rstep = (
  s: RecruitmentState,
  c: RecruitCommand,
  actor: RecruitActor = "coordinator",
) =>
  runRecruitment(
    s,
    actor === "owner" || actor === "decision"
      ? "manager"
      : actor === "interviewer"
        ? "successor"
        : "hr",
    actor,
    c,
    s.revision,
    at,
  );
function report(intent = true) {
  let s = createRecruitment();
  s = rstep(s, { type: "submit", job: "hr", version: 1 });
  s = rstep(s, { type: "confirm", job: "hr", version: 1 }, "owner");
  s = rstep(s, { type: "pack", job: "hr", version: 1 });
  for (const type of ["load", "check", "generate"] as const)
    s = rstep(s, { type, candidate: id });
  s = rstep(
    s,
    { type: "review", candidate: id, note: "PRIVATE_INTERVIEW" },
    "interviewer",
  );
  s = rstep(s, { type: "report", candidate: id, note: "PRIVATE_REPORT" });
  return intent
    ? rstep(
        s,
        {
          type: "decision",
          candidate: id,
          decision: "intent",
          note: "PRIVATE_DECISION",
        },
        "decision",
      )
    : s;
}
function handoff(source = report()) {
  return runFlow(
    structuredClone(createFlow()),
    "hr",
    {
      type: "handoffRecruitment",
      id: "W1-IMPORT",
      version: 0,
      token: recruitmentToken(source, id)!,
      draft: recruitmentDraft(id, [
        "W1-001",
        "W1 Synthetic",
        "admin",
        "hr",
        "1998-01-01",
        "2026-12-02",
      ]),
      confirmed: true,
    },
    at,
    source,
  );
}
const queue = (
  s = structuredClone(createFlow()),
  role: Role = "hr",
  r: RecruitmentRead = missing,
) => workspaceQueue(s, role, r);
test("no saved recruitment means no manufactured R1 work", () => {
  assert.deepEqual(readQueueRecruitment({ getItem: () => null }, "x"), missing);
  assert.ok(queue().every((e) => e.type !== "recruitment"));
});
for (const raw of ["", "{", "null", "{}", "[]"])
  test(`invalid R1 read fails closed: ${JSON.stringify(raw)}`, () =>
    assert.equal(
      readQueueRecruitment({ getItem: () => raw }, "x").status,
      "blocked",
    ));
test("read failure does not seed or write R1", () =>
  assert.equal(
    readQueueRecruitment(
      {
        getItem: () => {
          throw Error("denied");
        },
      },
      "x",
    ).status,
    "blocked",
  ));
test("read uses original safe namespace and validates saved source", () => {
  let key = "";
  const s = report();
  const result = readQueueRecruitment(
    {
      getItem: (k) => {
        key = k;
        return JSON.stringify(s);
      },
    },
    "w1-test",
  );
  assert.equal(key, "workspace.recruitment.r1.w1-test");
  assert.deepEqual(result, ready(s));
  readQueueRecruitment(
    {
      getItem: (k) => {
        key = k;
        return null;
      },
    },
    "../bad",
  );
  assert.equal(key, "workspace.recruitment.r1");
});
for (const role of ["hr", "successor", "manager", "employee"] as const)
  test(`${role}: projection is immutable and identities never duplicate`, () => {
    const s = handoff(),
      r = report(),
      before = structuredClone({ s, r });
    const q = queue(s, role, ready(r));
    assert.equal(new Set(q.map((e) => e.key)).size, q.length);
    assert.deepEqual({ s, r }, before);
    if (role === "employee") assert.deepEqual(q, []);
  });
test("blocked B2 suppresses every work entry, including recruiting", () =>
  assert.deepEqual(
    workspaceQueue(createFlow(), "hr", ready(report()), true),
    [],
  ));
test("HR sees exact current intent, no private R1 body or invented employee", () => {
  const q = queue(undefined, "hr", ready(report()));
  const e = q.find((e) => e.id === id)!;
  assert.match(e.zh, /拟录用待接收/);
  assert.equal(e.target.kind, "recruitment");
  assert.deepEqual(e.target, {
    kind: "recruitment",
    tab: "compare",
    job: "hr",
    candidate: id,
    actor: "coordinator",
    revision: report().revision,
  });
  assert.doesNotMatch(
    JSON.stringify(q),
    /PRIVATE_|paragraphs|ratings|decisionNote/,
  );
});
test("current handed-off candidate has one roster entry, not another receive entry", () => {
  const r = report(),
    q = queue(handoff(r), "hr", ready(r));
  assert.equal(q.filter((e) => e.type === "roster").length, 1);
  assert.ok(!q.some((e) => e.type === "recruitment" && e.id === id));
  assert.deepEqual(q.find((e) => e.type === "roster")!.target, {
    kind: "roster",
    id: "W1-IMPORT",
    version: 1,
  });
});
test("stale handoff routes to exact C002 report, preserving original saved import", () => {
  const r = report(),
    s = handoff(r),
    old = structuredClone(s);
  const changed = rstep(
    r,
    { type: "decision", candidate: id, decision: "hold", note: "PRIVATE_HOLD" },
    "decision",
  );
  const e = queue(s, "hr", ready(changed)).find((e) => e.type === "roster")!;
  assert.equal(e.id, "W1-IMPORT");
  assert.match(e.nextZh, /依据已变化/);
  assert.deepEqual(e.target, {
    kind: "recruitment",
    tab: "compare",
    job: "hr",
    candidate: id,
    actor: "coordinator",
    revision: changed.revision,
  });
  assert.deepEqual(s, old);
});
test("unrelated R1 activity does not falsely require re-endorsing current candidate", () => {
  const r = report(),
    s = handoff(r),
    changed = rstep(r, { type: "load", candidate: "BG-C001" });
  assert.equal(
    queue(s, "hr", ready(changed)).find((e) => e.type === "roster")!.target
      .kind,
    "roster",
  );
});
test("source unavailable retains original review entry with explicit uncertainty", () => {
  const e = queue(handoff(), "hr", { status: "blocked" }).find(
    (e) => e.type === "roster",
  )!;
  assert.equal(e.target.kind, "roster");
  assert.match(e.nextZh, /尚不可读/);
});
test("completed handoff no longer appears as receive or pending review", () => {
  const r = report(),
    s = runFlow(
      handoff(r),
      "hr",
      { type: "commitImport", id: "W1-IMPORT", version: 1 },
      at,
      r,
    );
  const q = queue(s, "hr", ready(r));
  assert.ok(!q.some((e) => e.type === "roster" || e.id === id));
  assert.ok(
    q.some(
      (e) => e.target.kind === "batch" && e.target.id === s.imports![0].batchId,
    ),
  );
});
test("manager standard confirmation and candidate decision carry distinct exact duties", () => {
  let s = report(false);
  s = rstep(s, { type: "submit", job: "sales", version: 1 });
  const q = queue(undefined, "manager", ready(s));
  assert.ok(
    q.some(
      (e) =>
        e.target.kind === "recruitment" &&
        e.target.job === "sales" &&
        e.target.actor === "owner",
    ),
  );
  assert.ok(
    q.some(
      (e) =>
        e.target.kind === "recruitment" &&
        e.target.candidate === id &&
        e.target.actor === "decision",
    ),
  );
  assert.ok(
    !queue(undefined, "manager", ready(report())).some((e) => e.id === id),
  );
});
test("HR preparation covers each original job, not only the main HR sample", () => {
  const s = createRecruitment();
  for (const job of s.jobs) {
    assert.ok(
      queue(undefined, "hr", ready(s)).some(
        (e) =>
          e.target.kind === "recruitment" &&
          e.target.job === job.id &&
          e.target.tab === "job",
      ),
    );
  }
});
test("confirmed standard still offers original interview-pack preparation", () => {
  let s = createRecruitment();
  s = rstep(s, { type: "submit", job: "sales", version: 1 });
  s = rstep(s, { type: "confirm", job: "sales", version: 1 }, "owner");
  const e = queue(undefined, "hr", ready(s)).find(
    (e) => e.id === "standard:sales",
  )!;
  assert.match(e.zh, /面试包/);
  assert.equal(e.target.kind === "recruitment" && e.target.job, "sales");
});
test("ready recruitment material removes preparation task without writing source", () => {
  let s = report();
  s = rstep(s, { type: "material", job: "hr", version: 1 });
  const before = structuredClone(s);
  assert.ok(
    !queue(undefined, "hr", ready(s)).some((e) => e.id === "standard:hr"),
  );
  assert.deepEqual(s, before);
});
test("interviewer tasks require HR-loaded checked materials, not predecessor ownership", () => {
  assert.ok(
    !queue(undefined, "successor", ready(createRecruitment())).some(
      (e) => e.type === "recruitment",
    ),
  );
  let s = report();
  s = rstep(s, { type: "load", candidate: "BG-C001" });
  s = rstep(s, { type: "check", candidate: "BG-C001" });
  const e = queue(undefined, "successor", ready(s)).find(
    (e) => e.id === "BG-C001",
  )!;
  assert.equal(
    e.target.kind === "recruitment" && e.target.actor,
    "interviewer",
  );
});
test("HR waiting approval shows manager as current responsibility, with original handler separate", () => {
  const e = queue().find((e) => e.id === "HR-026")!;
  assert.equal(e.handling, "other");
  assert.equal(e.owner, roles.manager.name);
  assert.equal(e.handler, roles.hr.name);
  assert.match(e.nextZh, /等待/);
  assert.equal(
    queue(undefined, "manager").find((e) => e.id === "HR-026")!.handling,
    "mine",
  );
});
for (const stage of ["draft", "review", "ready", "confirmed"] as const)
  test(`handover ${stage} keeps current actor and does not pretend waiting means action`, () => {
    const s = structuredClone(createFlow());
    s.handover.stage = stage;
    for (const role of ["hr", "successor", "manager"] as const) {
      const e = queue(s, role).find((e) => e.id === "AD-021");
      if (stage === "confirmed") assert.equal(e, undefined);
      else if (e)
        assert.equal(e.handling === "mine", e.owner === roles[role].name);
    }
  });
for (const stage of ["prepare", "arrival", "materials", "finish"] as const)
  test(`batch ${stage} next step targets exact batch instead of generic page`, () => {
    const s = structuredClone(createFlow()),
      t = s.tasks[0],
      b = s.batches[0];
    t.status = "progress";
    if (stage !== "prepare") {
      t.approvalDecision = "approved";
      t.decisionVersion = t.version;
    }
    if (["materials", "finish"].includes(stage))
      for (const id of b.employeeIds)
        b.arrivals[id] = {
          status: "arrived",
          date: "2026-12-02",
          note: "DEMO",
        };
    if (stage === "finish")
      b.materialReview = { actor: roles.hr.name, at, note: "DEMO" };
    const e = queue(s).find((e) => e.id === t.id)!;
    assert.deepEqual(e.target, { kind: "batch", id: b.id });
    assert.match(
      e.nextZh,
      stage === "prepare"
        ? /准备/
        : stage === "arrival"
          ? /待到岗/
          : stage === "materials"
            ? /材料/
            : /办结/,
    );
  });
test("post-closure follow-up stays done, is current-owner scoped, and ends when received", () => {
  const s = structuredClone(createFlow()),
    t = s.tasks[0],
    b = s.batches[0];
  t.status = "done";
  b.materials = [
    {
      id: "M1",
      title: "DEMO",
      kind: "followup",
      status: "open",
      owner: roles.hr.name,
      due: "2026-12-04",
      note: "PRIVATE_MATERIAL",
    },
  ];
  let e = queue(s).find((e) => e.key === `followup:${b.id}`)!;
  assert.equal(e.status, "done");
  assert.match(e.zh, /已办结/);
  assert.ok(!JSON.stringify(e).includes("PRIVATE_MATERIAL"));
  assert.ok(!queue(s, "manager").some((e) => e.key.startsWith("followup:")));
  t.owner = roles.successor.name;
  assert.ok(!queue(s).some((e) => e.key.startsWith("followup:")));
  e = queue(s, "successor").find((e) => e.key.startsWith("followup:"))!;
  assert.equal(e.owner, roles.successor.name);
  b.materials[0].status = "received";
  assert.ok(!queue(s, "successor").some((e) => e.key.startsWith("followup:")));
});
test("A1 current owner and next step flow through without copying request/result/history", () => {
  const s = runFlow(
    structuredClone(createFlow()),
    "hr",
    {
      type: "createAdmin",
      id: "AD-606060",
      kind: "repair",
      title: "DEMO",
      titleVi: "",
      request: "PRIVATE_ADMIN",
      due: "2026-12-03",
    },
    at,
  );
  const e = queue(s).find((e) => e.id === "AD-606060")!;
  assert.equal(e.target.kind, "task");
  assert.doesNotMatch(JSON.stringify(e), /PRIVATE_ADMIN|history|admin":/);
});
test("stale, forged, duplicate, role-mismatched and missing targets never default elsewhere", () => {
  const q = queue(),
    selected = q[0];
  assert.deepEqual(resolveHomeEntry(q, selected), selected);
  for (const bad of [
    { ...selected, version: selected.version + 1 },
    { ...selected, key: "missing" },
    { ...selected, target: { kind: "task", id: "other" } },
  ])
    assert.equal(resolveHomeEntry(q, bad as typeof selected), null);
  assert.equal(resolveHomeEntry([selected, selected], selected), null);
  assert.equal(resolveHomeEntry(queue(undefined, "employee"), selected), null);
  const r = report(),
    e = queue(undefined, "hr", ready(r)).find((e) => e.id === id)!;
  assert.equal(
    resolveHomeEntry(
      queue(
        undefined,
        "hr",
        ready(rstep(r, { type: "load", candidate: "BG-C001" })),
      ),
      e,
    ),
    null,
  );
});
for (const role of ["hr", "manager", "successor", "employee"] as const)
  for (const lang of ["zh", "vi"] as const)
    test(`${role}/${lang}: one core list, deferred knowledge, no employee core data`, () => {
      const flow = structuredClone(createFlow());
      const value = {
        role,
        flow,
        flowReadFailed: false,
        tasks: flow.tasks,
        t: (zh: string, vi: string) => (lang === "zh" ? zh : vi),
        pageMemory: new Map(),
        registerUnsaved: () => {},
      } as unknown as Workspace;
      const html = renderToStaticMarkup(
        createElement(
          WorkspaceContext.Provider,
          { value },
          createElement(RoleHome),
        ),
      );
      if (role === "employee") assert.equal(html, "");
      else {
        assert.ok(
          html.includes(lang === "zh" ? "现在由我办理" : "Tôi xử lý lúc này"),
        );
        assert.ok(html.includes('aria-expanded="false"'));
        if (role === "hr" || role === "manager") {
          assert.match(html, /<details class="k-legacy"><summary>/);
          assert.ok(!html.includes('<details class="k-legacy" open'));
          assert.ok(!html.includes('class="roster-review-queue"'));
        } else assert.ok(!html.includes('class="dq-section"'));
      }
    });
