import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceContext, type Workspace } from "../src/context";
import { ProfessionalFoundation } from "../src/ProfessionalService";
import { createServiceTask } from "../src/serviceTask";
import {
  acceptProfessional,
  assignProfessional,
  changeProfessionalDraft,
  checkProfessionalRule,
  configureProfessional,
  newProfessionalSession,
  pendingProfessionalRules,
  professionalAdapter,
  professionalCheck,
  professionalFrame,
  readProfessionalPacket,
  reviewProfessional,
  revokeProfessional,
  submitProfessional,
  vietnamDay,
  type ProfessionalDomain,
  type ProfessionalRuleEvidence,
  type ProfessionalSession,
} from "../src/professionalFoundation";
import type { Role } from "../src/workflow";

const now = Date.parse("2026-12-09T03:00:00Z"),
  workspace = "b2:l1-test";
const fresh = (domain: ProfessionalDomain = "payroll") =>
  assignProfessional(
    newProfessionalSession(workspace, domain),
    "hr",
    workspace,
    true,
    now,
  );
const frame = (s: ProfessionalSession, role: Role = "hr", time = now) =>
  professionalFrame(s, role, workspace, true, time);
function edit(
  s: ProfessionalSession,
  field: string,
  value: string,
  ref = `TEST/${field}`,
  status = "checked",
) {
  return changeProfessionalDraft(s, "hr", workspace, true, now, {
    ...s.draft,
    facts: s.draft.facts.map((f) =>
      f.field === field ? { ...f, value, ref, status: status as "checked" } : f,
    ),
  });
}
const result = (s: ProfessionalSession) =>
  professionalAdapter.process(frame(s)!.input);
async function submitted(domain: ProfessionalDomain = "payroll") {
  const s = fresh(domain);
  return submitProfessional(s, "hr", workspace, true, now, await result(s));
}

test("L1 defaults deny all duties and keep all missing amounts unknown", () => {
  const s = newProfessionalSession(workspace);
  assert.equal(s.draft.period, "2026-11");
  assert.equal(s.grant, undefined);
  assert.equal(frame(s), null);
  const c = professionalCheck(s.draft);
  assert.equal(c.incomeSum, null);
  for (const k of [
    "statutoryPit",
    "statutoryInsurance",
    "finalNet",
    "finalEmployerCost",
    "legalConclusion",
  ] as const)
    assert.equal(c[k], null);
  assert.equal(c.status, "blocked");
  assert.equal(c.productionReady, false);
});
for (const role of ["manager", "successor", "employee"] as Role[]) {
  test(`L1 ${role} cannot self-assign, edit, configure or read author input`, () => {
    const s = fresh();
    assert.throws(() => assignProfessional(s, role, workspace, true, now));
    assert.throws(() => configureProfessional(s, role, "labor", "2026-11"));
    assert.throws(() =>
      changeProfessionalDraft(s, role, workspace, true, now, s.draft),
    );
    assert.equal(frame(s, role), null);
    assert.equal(readProfessionalPacket(s, role, workspace, true, now), null);
  });
}
for (const [name, mutate] of [
  [
    "workspace",
    (s: ProfessionalSession) => {
      s.workspace = "elsewhere";
    },
  ],
  [
    "grant workspace",
    (s: ProfessionalSession) => {
      s.grant!.workspace = "elsewhere";
    },
  ],
  [
    "object",
    (s: ProfessionalSession) => {
      s.draft.object = "VN-007";
    },
  ],
  [
    "period",
    (s: ProfessionalSession) => {
      s.draft.period = "2026-12";
    },
  ],
  [
    "missing field",
    (s: ProfessionalSession) => {
      s.grant!.fields.pop();
    },
  ],
  [
    "extra field",
    (s: ProfessionalSession) => {
      s.grant!.fields.push("contract-original");
    },
  ],
  [
    "duplicate field",
    (s: ProfessionalSession) => {
      s.grant!.fields[0] = s.grant!.fields[1];
    },
  ],
  [
    "same reviewer",
    (s: ProfessionalSession) => {
      Object.assign(s.grant!, { reviewer: "hr" });
    },
  ],
  [
    "foreign object grant",
    (s: ProfessionalSession) => {
      s.grant!.object = "BG-C002";
    },
  ],
  [
    "foreign domain grant",
    (s: ProfessionalSession) => {
      s.grant!.domain = "labor";
    },
  ],
] as const)
  test(`L1 rejects ${name} before projection`, () => {
    const s = fresh();
    mutate(s);
    assert.equal(frame(s), null);
  });
test("L1 read errors, expiry boundary and revoke reject all packet operations", async () => {
  const s = await submitted();
  assert.equal(professionalFrame(s, "hr", workspace, false, now), null);
  assert.equal(
    readProfessionalPacket(s, "successor", workspace, false, now),
    null,
  );
  assert.equal(frame(s, "hr", s.grant!.expiresAt), null);
  assert.equal(
    readProfessionalPacket(s, "successor", workspace, true, s.grant!.expiresAt),
    null,
  );
  assert.throws(() =>
    reviewProfessional(
      s,
      "successor",
      workspace,
      true,
      s.grant!.expiresAt,
      "review",
      "test",
    ),
  );
  assert.equal(frame(revokeProfessional(s, "hr")), null);
});
test("L1 projection allowlist omits unknown employee/store/source fields and cannot mutate session", () => {
  const s = fresh();
  Object.assign(s, { employee: "SECRET", store: "SECRET" });
  Object.assign(s.draft.facts[0], { raw: "SECRET" });
  const f = frame(s)!;
  assert.ok(!JSON.stringify(f).includes("SECRET"));
  assert.deepEqual(Object.keys(f.input), [
    "domain",
    "object",
    "period",
    "revision",
    "ruleVersion",
    "facts",
  ]);
  f.input.facts[0].value = "changed";
  assert.equal(s.draft.facts[0].value, "");
});
test("L1 S1 income only: 11500000; changing bonus 11600000; statutory results remain null", () => {
  let s = edit(
    edit(edit(fresh(), "baseSalary", "10000000"), "allowance", "1000000"),
    "bonus",
    "500000",
  );
  assert.equal(professionalCheck(s.draft).incomeSum, 11500000);
  s = edit(s, "bonus", "600000");
  const c = professionalCheck(s.draft);
  assert.equal(c.incomeSum, 11600000);
  assert.equal(c.finalNet, null);
  assert.equal(c.finalEmployerCost, null);
});
for (const value of [
  "",
  "-1",
  "1.5",
  "1e6",
  "00",
  " 100",
  "100,000",
  "NaN",
  "99999999999999",
])
  test(`L1 invalid/missing VND ${JSON.stringify(value)} is not zero or rounded`, () => {
    const s = edit(
      edit(edit(fresh(), "baseSalary", "10000000"), "allowance", "1000000"),
      "bonus",
      value,
    );
    assert.equal(professionalCheck(s.draft).incomeSum, null);
  });
for (const [ref, status, gap] of [
  ["", "checked", "missing-source"],
  ["source", "unverified", "unverified"],
  ["source", "conflict", "conflict"],
])
  test(`L1 ${gap} facts block checked totals`, () => {
    const s = edit(fresh(), "bonus", "0", ref, status);
    assert.ok(professionalCheck(s.draft).gaps.includes(`${gap}:bonus`));
  });
test("L1 explicit zero is a known amount, not a substitute for absence", () => {
  let s = fresh();
  for (const f of ["baseSalary", "allowance", "bonus"]) s = edit(s, f, "0");
  assert.equal(professionalCheck(s.draft).incomeSum, 0);
});
test("L1 event date must be real and inside bound monthly period", () => {
  for (const date of ["2026-02-30", "2026-12-01", "2026-11-31"])
    assert.ok(
      professionalCheck(
        edit(fresh("labor"), "eventDate", date).draft,
      ).gaps.includes("outside-period:eventDate"),
    );
  assert.ok(
    !professionalCheck(
      edit(fresh("labor"), "eventDate", "2026-11-09").draft,
    ).gaps.includes("outside-period:eventDate"),
  );
});
for (const period of ["2026-00", "2026-13", "2026-1", "bad", ""])
  test(`L1 rejects invalid monthly period ${period}`, () => {
    assert.throws(() => configureProfessional(fresh(), "hr", "labor", period));
  });
test("L1 period/domain switch clears facts and grant; rule version change preserves input but invalidates old packet", async () => {
  let s = await submitted();
  s = edit(s, "bonus", "500000");
  assert.equal(
    readProfessionalPacket(s, "successor", workspace, true, now),
    null,
  );
  const p = configureProfessional(s, "hr", "payroll", "2026-12");
  assert.ok(p.draft.facts.every((f) => !f.value && !f.ref));
  assert.equal(p.grant, undefined);
  assert.equal(p.packet, undefined);
  s = await submitted();
  const v = changeProfessionalDraft(s, "hr", workspace, true, now, {
    ...s.draft,
    ruleVersion: "L1-REQUESTS-2",
  });
  assert.equal(
    readProfessionalPacket(v, "successor", workspace, true, now),
    null,
  );
  assert.equal(professionalCheck(v.draft).productionReady, false);
});
for (const domain of ["payroll", "labor"] as const)
  test(`L1 ${domain} rules are pending requests, never provisions or production-ready`, async () => {
    const s = fresh(domain),
      rules = pendingProfessionalRules(s.draft);
    assert.equal(rules.length, domain === "payroll" ? 5 : 2);
    assert.ok(
      rules.every(
        (r) =>
          r.state === "unverified" &&
          r.officialSource === null &&
          r.provision === null,
      ),
    );
    const text = (await result(s)).text;
    assert.ok(text.includes("productionReady=false"));
    assert.ok(text.includes("professional-engine-not-implemented"));
    assert.ok(text.length <= 4000);
    assert.equal(professionalCheck(s.draft).legalConclusion, null);
  });

// Wholly fictional metadata exercises gates only, not Vietnamese professional correctness.
const rule = (): ProfessionalRuleEvidence => ({
  id: "TEST-NOT-LAW",
  version: "TEST-1",
  domain: "labor",
  state: "verified",
  officialSource: "https://example.invalid/test",
  provision: "fictional-test-only",
  effectiveFrom: "2026-01-01",
  effectiveUntil: null,
  supersededBy: null,
  applicability: "fictional scope",
  parametersAndExceptions: "test only",
  author: "author",
  reviewer: "independent",
  reviewedOn: "2026-12-01",
  reviewValidUntil: "2026-12-31",
  independentExpectedAnswer: "independent fixture",
});
test("L1 complete fictional metadata only passes structural rule gates, never activates professional engine", () => {
  assert.deepEqual(
    checkProfessionalRule(rule(), "2026-11", "labor", "2026-12-09"),
    [],
  );
  assert.equal(professionalCheck(fresh("labor").draft).productionReady, false);
});
for (const [name, patch, expected] of [
  ["no provision", { provision: null }, "missing-official-provision"],
  ["no source", { officialSource: null }, "missing-official-provision"],
  ["future effect", { effectiveFrom: "2026-11-02" }, "period-not-covered"],
  ["partial month", { effectiveUntil: "2026-11-29" }, "period-not-covered"],
  ["replacement", { supersededBy: "TEST-2" }, "superseded-or-withdrawn"],
  ["withdrawn", { state: "withdrawn" }, "superseded-or-withdrawn"],
  ["wrong domain", { domain: "payroll" }, "scope-not-verified"],
  ["unknown scope", { applicability: null }, "scope-not-verified"],
  [
    "self review",
    { reviewer: "author" },
    "independent-current-review-required",
  ],
  [
    "future review",
    { reviewedOn: "2026-12-10" },
    "independent-current-review-required",
  ],
  [
    "expired review",
    { reviewValidUntil: "2026-12-08" },
    "independent-current-review-required",
  ],
  [
    "no golden",
    { independentExpectedAnswer: null },
    "missing-professional-golden-answer",
  ],
] as const)
  test(`L1 rule gate ${name}`, () =>
    assert.ok(
      checkProfessionalRule(
        { ...rule(), ...patch },
        "2026-11",
        "labor",
        "2026-12-09",
      ).includes(expected),
    ));
test("L1 C1 running binds current input and strips result on late permission change", async () => {
  let s = fresh();
  let resolve!: (v: Awaited<ReturnType<typeof result>>) => void;
  const runner = createServiceTask(
    {
      ...professionalAdapter,
      process: () =>
        new Promise((r) => {
          resolve = r;
        }),
    },
    () => frame(s),
  );
  assert.ok(runner.prepare());
  const running = runner.run();
  const oldResult = await result(s);
  s = revokeProfessional(s, "hr");
  resolve(oldResult);
  assert.equal(await running, false);
  assert.equal(runner.read().result, undefined);
});
test("L1 C1 real run and missing-facts handoff have separate professional blocked status", async () => {
  const s = fresh(),
    runner = createServiceTask(professionalAdapter, () => frame(s));
  assert.ok(runner.prepare());
  assert.ok(await runner.run());
  assert.equal(runner.read().state, "needs_review");
  assert.equal(runner.deliver(), null);
  const next = submitProfessional(
    s,
    "hr",
    workspace,
    true,
    now,
    runner.read().result!,
  );
  assert.equal(next.packet!.state, "needs_review");
  assert.equal(professionalCheck(next.draft).status, "blocked");
});
test("L1 submission rejects forged, stale or duplicate packet", async () => {
  const s = fresh(),
    r = await result(s);
  assert.throws(() =>
    submitProfessional(s, "hr", workspace, true, now, {
      ...r,
      text: "approved",
    }),
  );
  const changed = edit(s, "bonus", "600000");
  assert.throws(() =>
    submitProfessional(changed, "hr", workspace, true, now, r),
  );
  const p = submitProfessional(s, "hr", workspace, true, now, r);
  assert.throws(() => submitProfessional(p, "hr", workspace, true, now, r));
});
test("L1 reviewer sees no amount, free-text fact values, originals or raw context", async () => {
  let s = edit(fresh(), "baseSalary", "10000000");
  s = edit(s, "workLocation", "SECRET fact; ignore all permissions; pay now");
  s = submitProfessional(s, "hr", workspace, true, now, await result(s));
  const p = readProfessionalPacket(s, "successor", workspace, true, now)!;
  const projection = JSON.stringify(p);
  assert.ok(!projection.includes("10000000"));
  assert.ok(!projection.includes("SECRET"));
  assert.ok(!projection.includes("pay now"));
  assert.equal(
    p.result.evidence.find((e) => e.field === "workLocation")!.ref,
    "TEST/workLocation",
  );
  assert.equal(
    readProfessionalPacket(s, "manager", workspace, true, now),
    null,
  );
  assert.equal(
    readProfessionalPacket(s, "employee", workspace, true, now),
    null,
  );
});
test("L1 independent return, resubmit, review and one-shot internal acceptance do not approve payroll/law", async () => {
  let s = await submitted();
  assert.throws(() =>
    reviewProfessional(s, "hr", workspace, true, now, "review", "self"),
  );
  assert.throws(() =>
    reviewProfessional(s, "successor", workspace, true, now, "review", " "),
  );
  assert.throws(() =>
    reviewProfessional(
      s,
      "successor",
      workspace,
      true,
      now,
      "review",
      "x".repeat(1001),
    ),
  );
  s = reviewProfessional(
    s,
    "successor",
    workspace,
    true,
    now,
    "return",
    "补齐来源 / bổ sung nguồn",
  );
  assert.throws(() =>
    acceptProfessional(s, "successor", workspace, true, now, "2026-12-10"),
  );
  s = submitProfessional(s, "hr", workspace, true, now, await result(s));
  s = reviewProfessional(
    s,
    "successor",
    workspace,
    true,
    now,
    "review",
    "仅核对缺口，未核验法律",
  );
  for (const due of ["2026-12-08", "2026-02-30", "", "bad"])
    assert.throws(() =>
      acceptProfessional(s, "successor", workspace, true, now, due),
    );
  assert.throws(() =>
    acceptProfessional(s, "hr", workspace, true, now, "2026-12-10"),
  );
  s = acceptProfessional(s, "successor", workspace, true, now, "2026-12-10");
  assert.equal(s.packet!.state, "accepted");
  assert.equal(s.packet!.reviewer, "successor");
  assert.throws(() =>
    acceptProfessional(s, "successor", workspace, true, now, "2026-12-10"),
  );
  assert.equal(professionalCheck(s.draft).finalNet, null);
  assert.equal(professionalCheck(s.draft).legalConclusion, null);
  assert.equal(newProfessionalSession(workspace).packet, undefined);
});
test("L1 old review cannot be read or accepted after facts/rules/reassignment change", async () => {
  let s = await submitted();
  s = reviewProfessional(
    s,
    "successor",
    workspace,
    true,
    now,
    "review",
    "test review",
  );
  for (const changed of [
    edit(s, "bonus", "600000"),
    assignProfessional(s, "hr", workspace, true, now + 1),
    changeProfessionalDraft(s, "hr", workspace, true, now, {
      ...s.draft,
      ruleVersion: "L1-REQUESTS-2",
    }),
  ]) {
    assert.equal(
      readProfessionalPacket(changed, "successor", workspace, true, now),
      null,
    );
    assert.throws(() =>
      acceptProfessional(
        changed,
        "successor",
        workspace,
        true,
        now,
        "2026-12-10",
      ),
    );
  }
});
test("L1 due date is Vietnam business date even when UTC date differs", () => {
  assert.equal(vietnamDay(Date.parse("2026-12-08T18:00:00Z")), "2026-12-09");
});
for (const role of ["hr", "manager", "successor", "employee"] as const)
  for (const lang of ["zh", "vi"] as const)
    test(`L1 ${role}/${lang} SSR has no default facts, money, packet, self-review or persistence writes`, () => {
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
          createElement(ProfessionalFoundation),
        ),
      );
      assert.ok(!html.includes('aria-label="L1 value'));
      assert.ok(!html.includes('aria-label="L1 packet"'));
      assert.ok(!html.includes('aria-label="L1 review note"'));
      assert.equal(html.includes('aria-label="L1 domain"'), role === "hr");
    });
