import {
  latestConfirmed,
  latestEvaluation,
  recruitmentKey,
  reportCurrent,
  validRecruitment,
  type RecruitmentState,
} from "./recruitment";
import type { ImportDraft } from "./onboardingRules";

export type RecruitmentToken = {
  company: "BGOne";
  candidateId: string;
  jobId: "hr";
  companyRevision: number;
  jobVersion: number;
  transcriptRevision: number;
  evaluationId: number;
  decisionSequence: number;
};
export type RecruitmentReceipt = RecruitmentToken & {
  at: string;
  actor: string;
};

export function validRecruitmentToken(v: unknown): v is RecruitmentToken {
  if (!v || typeof v !== "object") return false;
  const x = v as RecruitmentToken;
  return (
    x.company === "BGOne" &&
    x.jobId === "hr" &&
    ["BG-C001", "BG-C002", "BG-C003"].includes(x.candidateId) &&
    [
      x.companyRevision,
      x.jobVersion,
      x.transcriptRevision,
      x.evaluationId,
      x.decisionSequence,
    ].every((n) => Number.isSafeInteger(n) && n > 0)
  );
}
export function validRecruitmentReceipts(
  v: unknown,
): v is RecruitmentReceipt[] {
  if (!Array.isArray(v) || !v.length) return false;
  return v.every(
    (x: RecruitmentReceipt, i) =>
      validRecruitmentToken(x) &&
      typeof x.at === "string" &&
      !!x.at &&
      typeof x.actor === "string" &&
      !!x.actor &&
      x.candidateId === v[0].candidateId &&
      (i === 0 || !sameRecruitmentToken(x, v[i - 1])),
  );
}
export function sameRecruitmentToken(a: RecruitmentToken, b: RecruitmentToken) {
  return (Object.keys(tokenFields) as (keyof RecruitmentToken)[]).every(
    (k) => a[k] === b[k],
  );
}
const tokenFields: Record<keyof RecruitmentToken, true> = {
  company: true,
  candidateId: true,
  jobId: true,
  companyRevision: true,
  jobVersion: true,
  transcriptRevision: true,
  evaluationId: true,
  decisionSequence: true,
};

// Only version pointers cross the boundary, never interview or decision contents.
export function recruitmentToken(
  s: RecruitmentState | null | undefined,
  id: string,
): RecruitmentToken | null {
  if (!validRecruitment(s)) return null;
  const c = s.candidates.find((x) => x.id === id);
  const job = latestConfirmed(s);
  const e = c && latestEvaluation(c);
  const decisionSequence =
    s.history
      .map((h) => h.target === id && h.action.startsWith("decision:"))
      .lastIndexOf(true) + 1;
  if (
    !c ||
    !job ||
    !e ||
    s.jobs[0].id !== "hr" ||
    s.company.name !== "BGOne" ||
    job.company.name !== "BGOne" ||
    job.companyRevision !== s.companyRevision ||
    !reportCurrent(s, c) ||
    c.decision !== "intent" ||
    c.decisionEvaluation !== e.id ||
    !decisionSequence ||
    s.history[decisionSequence - 1].action !== `decision:intent:E${e.id}`
  )
    return null;
  return {
    company: "BGOne",
    candidateId: id,
    jobId: "hr",
    companyRevision: s.companyRevision,
    jobVersion: job.version,
    transcriptRevision: c.revision,
    evaluationId: e.id,
    decisionSequence,
  };
}
export function readRecruitmentSource(
  storage: Pick<Storage, "getItem">,
  demo: string | null,
) {
  try {
    const raw = storage.getItem(recruitmentKey(demo));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return validRecruitment(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
export const recruitmentSource = (id: string) => `BGOne · ${id} · R2`;
export function recruitmentDraft(id: string, fields: string[]): ImportDraft {
  return {
    source: recruitmentSource(id),
    headers: ["id", "name", "department", "job", "birth", "joined"],
    originalRows: [[...fields]],
    rows: [[...fields]],
    mapping: { id: 0, name: 1, department: 2, job: 3, birth: 4, joined: 5 },
    audit: [],
  };
}
