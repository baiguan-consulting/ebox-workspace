import type { Role } from "./workflow";
import type {
  ServiceAdapter,
  ServiceFrame,
  ServiceResult,
} from "./serviceTask";

export type ProfessionalDomain = "payroll" | "labor";
export type Fact = {
  field: string;
  value: string;
  ref: string;
  status: "unverified" | "checked" | "conflict";
};
export type ProfessionalDraft = {
  domain: ProfessionalDomain;
  object: string;
  period: string;
  revision: number;
  ruleVersion: string;
  facts: Fact[];
};
export type ProfessionalGrant = {
  workspace: string;
  object: string;
  period: string;
  domain: ProfessionalDomain;
  fields: string[];
  author: "hr";
  reviewer: "successor";
  version: number;
  expiresAt: number;
};
export type ProfessionalPacket = {
  stamp: string;
  author: Role;
  result: ServiceResult;
  state: "needs_review" | "returned" | "reviewed" | "accepted";
  note: string;
  reviewer?: Role;
  due?: string;
};
export type ProfessionalSession = {
  workspace: string;
  revision: number;
  draft: ProfessionalDraft;
  grant?: ProfessionalGrant;
  packet?: ProfessionalPacket;
};
export const professionalFields = {
  payroll: [
    "baseSalary",
    "allowance",
    "bonus",
    "workLocation",
    "residency",
    "insuranceScope",
  ],
  labor: [
    "workLocation",
    "jobCategory",
    "contract",
    "actualHours",
    "eventDate",
  ],
} as const;
export const professionalRules = {
  payroll: [
    "VN-RULE-SI",
    "VN-RULE-PIT",
    "VN-RULE-HI-UI",
    "VN-RULE-MW",
    "VN-RULE-UNION",
  ],
  labor: ["VN-RULE-LABOR", "VN-RULE-DATA"],
} as const;
export const professionalRuleVersions = [
  "S1-REQUESTS-1",
  "L1-REQUESTS-2",
] as const;
export const professionalObject = (domain: ProfessionalDomain) =>
  domain === "payroll" ? "PAY-01" : "LAB-CASE-001";
const month = (value: string) => /^20\d{2}-(0[1-9]|1[0-2])$/.test(value);
const day = (value: string) =>
  /^20\d{2}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;
export const vietnamDay = (now: number) =>
  new Date(now + 7 * 3600000).toISOString().slice(0, 10);

export function newProfessionalSession(
  workspace: string,
  domain: ProfessionalDomain = "payroll",
): ProfessionalSession {
  return {
    workspace,
    revision: 0,
    draft: {
      domain,
      object: professionalObject(domain),
      period: "2026-11",
      revision: 1,
      ruleVersion: "S1-REQUESTS-1",
      facts: professionalFields[domain].map((field) => ({
        field,
        value: "",
        ref: "",
        status: "unverified",
      })),
    },
  };
}
function validDraft(d: ProfessionalDraft) {
  if (
    !d ||
    !["payroll", "labor"].includes(d.domain) ||
    d.object !== professionalObject(d.domain) ||
    !month(d.period) ||
    !Number.isSafeInteger(d.revision) ||
    d.revision < 1 ||
    !(professionalRuleVersions as readonly string[]).includes(d.ruleVersion) ||
    !Array.isArray(d.facts)
  )
    return false;
  const fields = professionalFields[d.domain];
  return (
    d.facts.length === fields.length &&
    fields.every(
      (field) => d.facts.filter((f) => f.field === field).length === 1,
    ) &&
    d.facts.every(
      (f) =>
        typeof f.value === "string" &&
        f.value.length <= 200 &&
        typeof f.ref === "string" &&
        f.ref.length <= 200 &&
        ["unverified", "checked", "conflict"].includes(f.status),
    )
  );
}
// These are synthetic exercise assignments, not authority to self-grant real payroll access.
export function assignProfessional(
  s: ProfessionalSession,
  actor: Role,
  workspace: string,
  ready: boolean,
  now: number,
) {
  if (
    actor !== "hr" ||
    !ready ||
    !workspace ||
    s.workspace !== workspace ||
    !validDraft(s.draft) ||
    !Number.isFinite(now)
  )
    throw Error("not-authorized");
  const next = structuredClone(s);
  next.revision++;
  next.grant = {
    workspace,
    object: s.draft.object,
    period: s.draft.period,
    domain: s.draft.domain,
    fields: [...professionalFields[s.draft.domain]],
    author: "hr",
    reviewer: "successor",
    version: next.revision,
    expiresAt: now + 30 * 60000,
  };
  return next;
}
export function revokeProfessional(s: ProfessionalSession, actor: Role) {
  if (actor !== "hr") throw Error("not-authorized");
  const next = structuredClone(s);
  delete next.grant;
  next.revision++;
  return next;
}
function authorized(
  s: ProfessionalSession,
  actor: Role,
  workspace: string,
  ready: boolean,
  now: number,
  action: "prepare" | "review",
) {
  const g = s.grant,
    d = s.draft;
  return (
    !!g &&
    ready &&
    !!workspace &&
    workspace === s.workspace &&
    workspace === g.workspace &&
    validDraft(d) &&
    g.domain === d.domain &&
    g.object === d.object &&
    g.period === d.period &&
    Number.isSafeInteger(g.version) &&
    g.version > 0 &&
    Number.isFinite(now) &&
    Number.isFinite(g.expiresAt) &&
    now < g.expiresAt &&
    Array.isArray(g.fields) &&
    g.fields.length === professionalFields[d.domain].length &&
    professionalFields[d.domain].every(
      (f) => g.fields.filter((v) => v === f).length === 1,
    ) &&
    g.author === "hr" &&
    g.reviewer === "successor" &&
    actor === (action === "prepare" ? g.author : g.reviewer)
  );
}
export function configureProfessional(
  s: ProfessionalSession,
  actor: Role,
  domain: ProfessionalDomain,
  period: string,
) {
  if (
    actor !== "hr" ||
    !["payroll", "labor"].includes(domain) ||
    !month(period)
  )
    throw Error("invalid-input");
  const next = newProfessionalSession(s.workspace, domain);
  next.revision = s.revision + 1;
  next.draft.period = period;
  next.draft.revision = s.draft.revision + 1;
  return next;
}
export function changeProfessionalDraft(
  s: ProfessionalSession,
  actor: Role,
  workspace: string,
  ready: boolean,
  now: number,
  draft: ProfessionalDraft,
) {
  if (
    !authorized(s, actor, workspace, ready, now, "prepare") ||
    !validDraft(draft) ||
    draft.domain !== s.draft.domain ||
    draft.object !== s.draft.object ||
    draft.period !== s.draft.period
  )
    throw Error("invalid-input");
  const next = structuredClone(s);
  next.draft = { ...structuredClone(draft), revision: s.draft.revision + 1 };
  next.revision++;
  return next;
}
export type ProfessionalRuleEvidence = {
  id: string;
  version: string;
  domain: ProfessionalDomain;
  state: "unverified" | "verified" | "withdrawn";
  officialSource: string | null;
  provision: string | null;
  effectiveFrom: string | null;
  effectiveUntil: string | null;
  supersededBy: string | null;
  applicability: string | null;
  parametersAndExceptions: string | null;
  author: string | null;
  reviewer: string | null;
  reviewedOn: string | null;
  reviewValidUntil: string | null;
  independentExpectedAnswer: string | null;
};
export function checkProfessionalRule(
  r: ProfessionalRuleEvidence,
  period: string,
  domain: ProfessionalDomain,
  asOf: string,
) {
  const gaps: string[] = [];
  if (!month(period) || !day(asOf)) return ["invalid-period"];
  if (r.state !== "verified") gaps.push("unverified-rule");
  if (r.domain !== domain || !r.applicability?.trim())
    gaps.push("scope-not-verified");
  if (!r.officialSource?.startsWith("https://") || !r.provision?.trim())
    gaps.push("missing-official-provision");
  const start = `${period}-01`,
    end = new Date(
      Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5, 7)), 0),
    )
      .toISOString()
      .slice(0, 10);
  if (
    !r.effectiveFrom ||
    !day(r.effectiveFrom) ||
    r.effectiveFrom > start ||
    (r.effectiveUntil !== null &&
      (!day(r.effectiveUntil) || r.effectiveUntil < end))
  )
    gaps.push("period-not-covered");
  if (r.supersededBy !== null || r.state === "withdrawn")
    gaps.push("superseded-or-withdrawn");
  if (
    !r.author?.trim() ||
    !r.reviewer?.trim() ||
    r.author === r.reviewer ||
    !r.reviewedOn ||
    !day(r.reviewedOn) ||
    r.reviewedOn > asOf ||
    !r.reviewValidUntil ||
    !day(r.reviewValidUntil) ||
    r.reviewValidUntil < asOf ||
    r.reviewedOn > r.reviewValidUntil
  )
    gaps.push("independent-current-review-required");
  if (
    !r.parametersAndExceptions?.trim() ||
    !r.independentExpectedAnswer?.trim()
  )
    gaps.push("missing-professional-golden-answer");
  return gaps;
}
export function pendingProfessionalRules(
  input: ProfessionalInput,
): ProfessionalRuleEvidence[] {
  return professionalRules[input.domain].map((id) => ({
    id,
    version: input.ruleVersion,
    domain: input.domain,
    state: "unverified",
    officialSource: null,
    provision: null,
    effectiveFrom: null,
    effectiveUntil: null,
    supersededBy: null,
    applicability: null,
    parametersAndExceptions: null,
    author: null,
    reviewer: null,
    reviewedOn: null,
    reviewValidUntil: null,
    independentExpectedAnswer: null,
  }));
}
export type ProfessionalInput = Pick<
  ProfessionalDraft,
  "domain" | "object" | "period" | "revision" | "ruleVersion" | "facts"
>;
export function professionalFrame(
  s: ProfessionalSession,
  actor: Role,
  workspace: string,
  ready: boolean,
  now: number,
): ServiceFrame<ProfessionalInput> | null {
  if (!authorized(s, actor, workspace, ready, now, "prepare")) return null;
  const d = s.draft;
  return {
    actor,
    workspace,
    object: { kind: `professional-${d.domain}`, id: d.object },
    sourceVersion: JSON.stringify([d.revision, d.ruleVersion]),
    permissionVersion: JSON.stringify(s.grant),
    input: {
      domain: d.domain,
      object: d.object,
      period: d.period,
      revision: d.revision,
      ruleVersion: d.ruleVersion,
      facts: d.facts.map((f) => ({
        field: f.field,
        value: f.value,
        ref: f.ref,
        status: f.status,
      })),
    },
  };
}
export function professionalCheck(input: ProfessionalInput) {
  if (!validDraft(input)) throw Error("invalid-input");
  const gaps = input.facts.flatMap((f) => {
    if (f.status === "conflict") return [`conflict:${f.field}`];
    if (!f.value.trim()) return [`missing:${f.field}`];
    if (!f.ref.trim()) return [`missing-source:${f.field}`];
    if (f.status !== "checked") return [`unverified:${f.field}`];
    if (
      ["baseSalary", "allowance", "bonus"].includes(f.field) &&
      (!/^(0|[1-9]\d{0,12})$/.test(f.value) ||
        !Number.isSafeInteger(Number(f.value)))
    )
      return [`invalid-vnd:${f.field}`];
    if (
      f.field === "eventDate" &&
      (!day(f.value) || f.value.slice(0, 7) !== input.period)
    )
      return [`outside-period:${f.field}`];
    return [];
  });
  // S1 contains requests, not approved provisions, formulas, rates or applicability.
  for (const rule of pendingProfessionalRules(input))
    for (const gap of checkProfessionalRule(
      rule,
      input.period,
      input.domain,
      `${input.period}-01`,
    ))
      gaps.push(`${gap}:${rule.id}`);
  gaps.push(
    "no-verified-effective-period-or-replacement-chain",
    "professional-engine-not-implemented",
  );
  const incomes = input.facts.filter((f) =>
    ["baseSalary", "allowance", "bonus"].includes(f.field),
  );
  const incomeSum =
    input.domain === "payroll" &&
    incomes.length === 3 &&
    incomes.every((f) => !gaps.some((g) => g.endsWith(`:${f.field}`)))
      ? incomes.reduce((n, f) => n + Number(f.value), 0)
      : null;
  return {
    status: "blocked" as const,
    gaps,
    incomeSum,
    statutoryPit: null,
    statutoryInsurance: null,
    finalNet: null,
    finalEmployerCost: null,
    legalConclusion: null,
    productionReady: false as const,
  };
}
export const professionalAdapter: ServiceAdapter<ProfessionalInput> = {
  goal: "professional-evidence",
  version: "L1-FACTS-PERIOD-1",
  mode: "local-rules",
  objectKinds: ["professional-payroll", "professional-labor"],
  validate: (input) => (validDraft(input) ? null : "invalid-input"),
  process(input) {
    const check = professionalCheck(input);
    return {
      text: [
        "待补事实与专业依据接手包 / Hồ sơ bàn giao cần bổ sung căn cứ",
        `${input.object} | ${input.period} | input v${input.revision} | ${input.ruleVersion} | L1-FACTS-PERIOD-1`,
        "正式结果已阻断 / Chặn kết quả chính thức. productionReady=false.",
        "仅复核缺口与接手安排，不是规则审核、工资批准或法律意见。 / Chỉ kiểm tra thiếu sót, không duyệt quy tắc, lương hay tư vấn pháp lý.",
        ...check.gaps,
        "下一责任：HR 补事实；越南薪税/用工专业人员独立核对原文条款、适用范围、期间、替代关系及黄金答案。 / HR bổ sung; chuyên gia Việt Nam xác minh độc lập.",
        "未付款、未申报、未外发。 / Chưa trả lương, kê khai hoặc gửi ra ngoài.",
      ].join("\n"),
      // Expert packet deliberately omits values and income totals; only minimum gap/source references cross roles.
      evidence: input.facts.map((f) => ({
        ref: f.ref.trim() || "missing-source",
        field: f.field,
        value: check.gaps.some((g) => g.endsWith(`:${f.field}`))
          ? "needs-verification"
          : "human-checked-not-professional-verified",
      })),
    };
  },
};
const packetStamp = (s: ProfessionalSession) =>
  JSON.stringify([s.workspace, s.draft, s.grant, professionalAdapter.version]);
export function submitProfessional(
  s: ProfessionalSession,
  actor: Role,
  workspace: string,
  ready: boolean,
  now: number,
  result: ServiceResult,
) {
  const frame = professionalFrame(s, actor, workspace, ready, now);
  if (
    !frame ||
    JSON.stringify(professionalAdapter.process(frame.input)) !==
      JSON.stringify(result)
  )
    throw Error("not-authorized-or-stale");
  if (s.packet?.stamp === packetStamp(s) && s.packet.state !== "returned")
    throw Error("already-submitted");
  const next = structuredClone(s);
  next.packet = {
    stamp: packetStamp(s),
    author: actor,
    result: structuredClone(result),
    state: "needs_review",
    note: "",
  };
  return next;
}
export function readProfessionalPacket(
  s: ProfessionalSession,
  actor: Role,
  workspace: string,
  ready: boolean,
  now: number,
) {
  if (
    !(
      authorized(s, actor, workspace, ready, now, "prepare") ||
      authorized(s, actor, workspace, ready, now, "review")
    ) ||
    !s.packet ||
    s.packet.stamp !== packetStamp(s)
  )
    return null;
  const p = s.packet;
  // The private freshness stamp contains input values and must never cross the reviewer projection.
  return structuredClone({
    author: p.author,
    result: p.result,
    state: p.state,
    note: p.note,
    reviewer: p.reviewer,
    due: p.due,
  });
}
export function reviewProfessional(
  s: ProfessionalSession,
  actor: Role,
  workspace: string,
  ready: boolean,
  now: number,
  decision: "return" | "review",
  note: string,
) {
  const p = readProfessionalPacket(s, actor, workspace, ready, now);
  if (
    !authorized(s, actor, workspace, ready, now, "review") ||
    !p ||
    p.author === actor ||
    p.state !== "needs_review" ||
    !["return", "review"].includes(decision) ||
    !note.trim() ||
    note.length > 1000
  )
    throw Error("review-denied");
  const next = structuredClone(s);
  next.packet = {
    ...s.packet!,
    state: decision === "return" ? "returned" : "reviewed",
    reviewer: actor,
    note: note.trim(),
  };
  return next;
}
export function acceptProfessional(
  s: ProfessionalSession,
  actor: Role,
  workspace: string,
  ready: boolean,
  now: number,
  due: string,
) {
  const p = readProfessionalPacket(s, actor, workspace, ready, now);
  if (
    !authorized(s, actor, workspace, ready, now, "review") ||
    !p ||
    p.state !== "reviewed" ||
    p.reviewer !== actor ||
    !day(due) ||
    due < vietnamDay(now)
  )
    throw Error("accept-denied");
  const next = structuredClone(s);
  next.packet = { ...s.packet!, state: "accepted", due };
  return next;
}
