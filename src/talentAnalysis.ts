import type { ServiceAdapter, ServiceFrame } from "./serviceTask";

export const TALENT_VERSION = "T1-EVIDENCE-1";
export type TalentRole = "hr" | "manager" | "successor" | "employee";
export type TalentField = "metrics" | "job" | "people" | "executive";
export type TalentPerson = "LAB-E001" | "LAB-E002";
export type TalentMetrics = {
  people: number | null;
  hours: number | null;
  units: number | null;
  target: number | null;
  hoursPerFte: number | null;
  hoursPeriod: string;
  unitsPeriod: string;
  comparable: boolean;
  unchangedProductivity: boolean;
  checked: boolean;
  ref: string;
};
export type TalentInput = {
  department: "LAB-QUALITY";
  period: string;
  version: string;
  metrics?: TalentMetrics;
  job?: { ref: string };
  people?: { id: TalentPerson; observationRefs: string[] }[];
  executive?: { ref: string };
};
export type TalentDraft = {
  version: string;
  period: string;
  metricBasis?: TalentMetrics;
  metrics: ReturnType<typeof calculateTalent>;
  strategicTasks: string[];
  jobDimensions: string[];
  people: { id: TalentPerson; evidenceRefs: string[]; finding: string }[];
  executiveGaps: string[];
  evidence: string[];
  gaps: string[];
  improvement: null;
  ranking: null;
  employmentDecision: null;
};
export type TalentAction = "training" | "scheduling" | "recruiting";
type Packet = {
  stamp: string;
  draft: TalentDraft;
  state: "needs_review" | "returned" | "adopted";
  note: string;
  action?: {
    kind: TalentAction;
    owner: "successor";
    due: string;
    adoptedOn: string;
    followup?: { date: string; status: "started" | "observed" };
  };
};
export type TalentSession = {
  workspace: string;
  revision: number;
  period: string;
  metrics: TalentMetrics;
  grant?: {
    starts: number;
    expires: number;
    revision: number;
    fields: TalentField[];
    people: TalentPerson[];
  };
  packet?: Packet;
};
const fields: TalentField[] = ["metrics", "job", "people", "executive"];
const persons: TalentPerson[] = ["LAB-E001", "LAB-E002"];
const periodValid = (p: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(p);
const deny = () => {
  throw new Error("talent-action-denied");
};
export function newTalentSession(workspace: string): TalentSession {
  return {
    workspace,
    revision: 0,
    period: "2026-12",
    metrics: {
      people: 4,
      hours: 640,
      units: 3200,
      target: 4000,
      hoursPerFte: 160,
      hoursPeriod: "2026-12",
      unitsPeriod: "2026-12",
      comparable: false,
      unchangedProductivity: false,
      checked: false,
      ref: "S1/ORG-01; T1 synthetic period 2026-12",
    },
  };
}
function authorized(
  s: TalentSession,
  role: TalentRole,
  workspace: string,
  ready: boolean,
  now: number,
) {
  return (
    ready &&
    workspace === s.workspace &&
    Number.isFinite(now) &&
    !!s.grant &&
    now >= s.grant.starts &&
    now < s.grant.expires &&
    s.grant.revision === s.revision &&
    ["hr", "manager", "successor"].includes(role)
  );
}
export function assignTalent(
  s: TalentSession,
  role: TalentRole,
  workspace: string,
  ready: boolean,
  now: number,
  selected: TalentField[],
  people: TalentPerson[],
): TalentSession {
  if (
    role !== "hr" ||
    !ready ||
    workspace !== s.workspace ||
    !Number.isFinite(now) ||
    !selected.length ||
    selected.some((f) => !fields.includes(f)) ||
    people.some((p) => !persons.includes(p)) ||
    new Set(selected).size !== selected.length ||
    new Set(people).size !== people.length ||
    (people.length > 0 && !selected.includes("people"))
  )
    return deny();
  return {
    ...s,
    revision: s.revision + 1,
    packet: undefined,
    grant: {
      starts: now,
      expires: now + 30 * 60_000,
      revision: s.revision + 1,
      fields: [...selected],
      people: [...people],
    },
  };
}
export function revokeTalent(
  s: TalentSession,
  role: TalentRole,
): TalentSession {
  if (role !== "hr") return deny();
  return {
    ...s,
    revision: s.revision + 1,
    grant: undefined,
    packet: undefined,
  };
}
export function editTalent(
  s: TalentSession,
  role: TalentRole,
  workspace: string,
  ready: boolean,
  now: number,
  period: string,
  metrics: TalentMetrics,
): TalentSession {
  if (
    role !== "hr" ||
    !authorized(s, role, workspace, ready, now) ||
    !s.grant!.fields.includes("metrics") ||
    !periodValid(period)
  )
    return deny();
  const changedPeriod = s.period !== period;
  const changedFacts =
    JSON.stringify({ ...metrics, checked: false }) !==
    JSON.stringify({ ...s.metrics, checked: false });
  return {
    ...s,
    period,
    metrics: changedPeriod
      ? {
          ...newTalentSession(workspace).metrics,
          people: null,
          hours: null,
          units: null,
          target: null,
          hoursPerFte: null,
          hoursPeriod: period,
          unitsPeriod: period,
          ref: "",
          checked: false,
        }
      : { ...metrics, checked: changedFacts ? false : metrics.checked },
    revision: s.revision + 1,
    packet: undefined,
    grant: changedPeriod
      ? undefined
      : { ...s.grant!, revision: s.revision + 1 },
  };
}
export function talentFrame(
  s: TalentSession,
  role: TalentRole,
  workspace: string,
  ready: boolean,
  now: number,
): ServiceFrame<TalentInput> | null {
  if (role !== "hr" || !authorized(s, role, workspace, ready, now)) return null;
  const g = s.grant!;
  const input: TalentInput = {
    department: "LAB-QUALITY",
    period: s.period,
    version: TALENT_VERSION,
  };
  if (g.fields.includes("metrics")) input.metrics = structuredClone(s.metrics);
  if (g.fields.includes("job"))
    input.job = { ref: "S1/VN-11; T1 task decomposition exercise" };
  if (g.fields.includes("people"))
    input.people = g.people.map((id) => ({
      id,
      observationRefs:
        s.period === "2026-12" && id === "LAB-E001"
          ? ["T1-SYN-OBS-01", "T1-SYN-OBS-02"]
          : [],
    }));
  if (g.fields.includes("executive"))
    input.executive = { ref: "S1/VN-12 strategic goal only" };
  return {
    actor: "hr",
    workspace,
    object: { kind: "talent-lab", id: "ORG-01" },
    sourceVersion: `${TALENT_VERSION}/${s.period}/${s.revision}`,
    permissionVersion: JSON.stringify(g),
    input,
  };
}
export function calculateTalent(m: TalentMetrics | undefined, period: string) {
  const blocked = (reason: string) => ({
    reason,
    unitsPerHour: null,
    requiredHours: null,
    gapHours: null,
    additionalFteScenario: null,
  });
  if (!m) return blocked("metrics-not-authorized");
  if (
    !periodValid(period) ||
    m.hoursPeriod !== period ||
    m.unitsPeriod !== period ||
    !m.comparable
  )
    return blocked("non-comparable-period-or-definition");
  if (!m.checked || !m.ref.trim() || m.ref.length > 200)
    return blocked("unchecked-or-missing-source");
  if (
    [m.people, m.hours, m.units, m.target, m.hoursPerFte].some(
      (v) => typeof v !== "number" || !Number.isFinite(v) || v < 0,
    )
  )
    return blocked("missing-or-invalid-number");
  if (
    !Number.isInteger(m.people) ||
    !m.people ||
    !m.hours ||
    !m.units ||
    !m.hoursPerFte
  )
    return blocked("invalid-denominator");
  if (!m.unchangedProductivity)
    return blocked("unchanged-productivity-not-confirmed");
  const unitsPerHour = m.units / m.hours;
  const requiredHours = m.target! / unitsPerHour;
  const gapHours = Math.max(0, requiredHours - m.hours);
  const additionalFteScenario = gapHours / m.hoursPerFte;
  if (
    ![unitsPerHour, requiredHours, gapHours, additionalFteScenario].every(
      Number.isFinite,
    )
  )
    return blocked("invalid-number-range");
  return {
    reason: "",
    unitsPerHour,
    requiredHours,
    gapHours,
    additionalFteScenario,
  };
}
export function buildTalentDraft(i: TalentInput): TalentDraft {
  const metrics = calculateTalent(i.metrics, i.period);
  return {
    version: i.version,
    period: i.period,
    ...(i.metrics ? { metricBasis: structuredClone(i.metrics) } : {}),
    metrics,
    strategicTasks: i.job
      ? [
          "qualified-output-goal",
          "quality-record-practice",
          "observe-and-review",
        ]
      : [],
    jobDimensions: i.job
      ? [
          "responsibility-evidence-missing",
          "skills-record-observation",
          "working-conditions-evidence-missing",
        ]
      : [],
    people: (i.people || []).map((p) => ({
      id: p.id,
      evidenceRefs: [...p.observationRefs],
      finding:
        p.observationRefs.length >= 2
          ? "further-assessment-only"
          : "insufficient-observation-no-ranking",
    })),
    executiveGaps: i.executive
      ? [
          "performance-evidence",
          "structured-interview",
          "multi-source-observation",
        ]
      : [],
    evidence: [
      i.metrics?.ref,
      i.job?.ref,
      i.executive?.ref,
      ...(i.people || []).flatMap((p) => p.observationRefs),
    ].filter((r): r is string => !!r?.trim()),
    gaps: [
      metrics.reason,
      ...(!i.job ? ["job-not-authorized"] : []),
      ...(!i.executive ? ["executive-not-authorized"] : []),
    ].filter(Boolean),
    improvement: null,
    ranking: null,
    employmentDecision: null,
  };
}
export const talentAdapter: ServiceAdapter<TalentInput> = {
  goal: "talent-productivity",
  version: TALENT_VERSION,
  mode: "local-rules",
  objectKinds: ["talent-lab"],
  validate: (i) =>
    i.department !== "LAB-QUALITY" ||
    i.version !== TALENT_VERSION ||
    !periodValid(i.period)
      ? "invalid-talent-context"
      : !buildTalentDraft(i).evidence.length
        ? "missing-evidence"
        : null,
  process: (i) => ({
    text: JSON.stringify(buildTalentDraft(i)),
    evidence: buildTalentDraft(i).evidence.map((ref) => ({
      ref,
      field: "synthetic-source",
      value: "not-verified-history",
    })),
  }),
};
export function submitTalent(
  s: TalentSession,
  role: TalentRole,
  workspace: string,
  ready: boolean,
  now: number,
  text: string,
): TalentSession {
  const frame = talentFrame(s, role, workspace, ready, now);
  if (!frame || talentAdapter.validate(frame.input)) return deny();
  const draft = buildTalentDraft(frame.input);
  if (
    text !== JSON.stringify(draft) ||
    (s.packet && s.packet.state !== "returned")
  )
    return deny();
  return {
    ...s,
    packet: {
      stamp: JSON.stringify(frame),
      draft,
      state: "needs_review",
      note: "",
    },
  };
}
function currentPacket(
  s: TalentSession,
  role: TalentRole,
  workspace: string,
  ready: boolean,
  now: number,
) {
  if (!authorized(s, role, workspace, ready, now) || !s.packet) return null;
  const frame = talentFrame(s, "hr", workspace, ready, now);
  return frame && JSON.stringify(frame) === s.packet.stamp ? s.packet : null;
}
export function readTalent(
  s: TalentSession,
  role: TalentRole,
  workspace: string,
  ready: boolean,
  now: number,
) {
  const p = currentPacket(s, role, workspace, ready, now);
  if (!p) return null;
  // Action owners never receive individual reviews, source snapshots or private stamps.
  if (role === "successor")
    return p.state === "adopted" && p.action
      ? { state: p.state, action: structuredClone(p.action) }
      : null;
  return {
    state: p.state,
    note: p.note,
    draft: structuredClone(p.draft),
    action: p.action && structuredClone(p.action),
  };
}
export const vietnamToday = (now: number) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
function validDate(value: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}
export function reviewTalent(
  s: TalentSession,
  role: TalentRole,
  workspace: string,
  ready: boolean,
  now: number,
  choice: "return" | TalentAction,
  note: string,
  due: string,
): TalentSession {
  const p = currentPacket(s, role, workspace, ready, now);
  if (
    role !== "manager" ||
    !p ||
    p.state !== "needs_review" ||
    !note.trim() ||
    note.length > 400 ||
    !["return", "training", "scheduling", "recruiting"].includes(choice)
  )
    return deny();
  if (choice === "return")
    return { ...s, packet: { ...p, state: "returned", note: note.trim() } };
  if (
    p.draft.metrics.reason ||
    (choice === "training" && !p.draft.strategicTasks.length) ||
    !validDate(due) ||
    due < vietnamToday(now)
  )
    return deny();
  return {
    ...s,
    packet: {
      ...p,
      state: "adopted",
      note: note.trim(),
      action: {
        kind: choice,
        owner: "successor",
        due,
        adoptedOn: vietnamToday(now),
      },
    },
  };
}
export function followTalent(
  s: TalentSession,
  role: TalentRole,
  workspace: string,
  ready: boolean,
  now: number,
  date: string,
  status: "started" | "observed",
): TalentSession {
  const p = currentPacket(s, role, workspace, ready, now);
  if (
    role !== "successor" ||
    !p?.action ||
    p.state !== "adopted" ||
    p.action.followup ||
    !["started", "observed"].includes(status) ||
    !validDate(date) ||
    date < p.action.adoptedOn ||
    date > vietnamToday(now)
  )
    return deny();
  return {
    ...s,
    packet: { ...p, action: { ...p.action, followup: { date, status } } },
  };
}
