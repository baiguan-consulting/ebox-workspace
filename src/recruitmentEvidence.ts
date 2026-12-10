import {
  actorsForRole,
  canSeeCandidate,
  validRecruitment,
  type RecruitActor,
  type RecruitmentState,
} from "./recruitment";
import {
  candidateSeeds,
  type Bi,
  type Criterion,
  type SampleRating,
} from "./recruitmentData";
import type { Role } from "./workflow";
import type {
  ServiceAdapter,
  ServiceFrame,
  ServiceResult,
} from "./serviceTask";

export const recruitmentSource = "BGONE-R1-CHECKED-SYNTHETIC";
export type RecruitGrant = {
  source: string;
  allowed: string[];
  confirmed: boolean;
};
export const emptyRecruitGrant = (): RecruitGrant => ({
  source: "",
  allowed: [],
  confirmed: false,
});
export type MatchInput = {
  candidate: string;
  transcript: number;
  standard: number;
  source: string;
  jd: Bi;
  criteria: Criterion[];
  paragraphs: { id: string; text: Bi }[];
  queries: string[];
};
const norm = (s: string) => s.normalize("NFC").toLocaleLowerCase("vi");
export function recruitmentTerms(query: string) {
  const terms = [
    ...new Set(query.trim().split(/\s+/).filter(Boolean).map(norm)),
  ];
  if (
    query.length > 120 ||
    terms.length > 5 ||
    terms.some((s) => s.length > 40)
  )
    throw Error("query-limit");
  if (
    /(年龄|出生|婚育|婚姻|怀孕|性别|民族|宗教|健康|tuổi|ngày sinh|giới tính|hôn nhân|mang thai|dân tộc|tôn giáo|sức khỏe)/u.test(
      norm(query),
    )
  )
    throw Error("unrelated-filter");
  return terms;
}
export const paragraphMatches = (text: Bi, query: string) => {
  const terms = recruitmentTerms(query);
  return (
    terms.length > 0 &&
    terms.some((term) => text.some((s) => norm(s).includes(term)))
  );
};

function authorizedStandard(
  state: RecruitmentState,
  role: Role,
  actor: RecruitActor,
  ready: boolean,
) {
  if (
    !ready ||
    role !== "hr" ||
    actor !== "coordinator" ||
    !actorsForRole(role).includes(actor) ||
    !validRecruitment(state)
  )
    return null;
  const v = state.jobs.find((j) => j.id === "hr")?.versions.at(-1);
  return v?.status === "confirmed" &&
    v.pack &&
    v.companyRevision === state.companyRevision
    ? v
    : null;
}
function validGrant(grant: RecruitGrant) {
  return (
    grant.confirmed &&
    grant.source === recruitmentSource &&
    grant.allowed.length > 0 &&
    new Set(grant.allowed).size === grant.allowed.length &&
    grant.allowed.every((id) => candidateSeeds.some((c) => c.id === id))
  );
}
export function recruitmentSourceResults(
  state: RecruitmentState,
  role: Role,
  actor: RecruitActor,
  ready: boolean,
  job: string,
  viewedVersion: number,
  dirty: boolean,
  grant: RecruitGrant,
  query: string,
) {
  const v = authorizedStandard(state, role, actor, ready);
  if (
    !v ||
    job !== "hr" ||
    viewedVersion !== v.version ||
    dirty ||
    !validGrant(grant)
  )
    return {
      reason: "not-authorized",
      items: [] as { id: string; revision: number; refs: string[] }[],
    };
  try {
    if (!recruitmentTerms(query).length)
      return { reason: "missing-query", items: [] };
    const items = state.candidates.flatMap((c) => {
      if (
        !grant.allowed.includes(c.id) ||
        !canSeeCandidate(actor, c.id) ||
        !c.loaded ||
        c.checkedRevision !== c.revision
      )
        return [];
      const seed = candidateSeeds.find((s) => s.id === c.id)!;
      const refs = c.paragraphs
        .filter(
          (p, i) =>
            seed.paragraphs[i].answered && paragraphMatches(p.text, query),
        )
        .map((p) => p.id);
      return refs.length ? [{ id: c.id, revision: c.revision, refs }] : [];
    });
    return { reason: "", items };
  } catch (e) {
    return { reason: (e as Error).message, items: [] };
  }
}

export function recruitmentMatchFrame(
  state: RecruitmentState,
  role: Role,
  actor: RecruitActor,
  ready: boolean,
  workspace: string,
  candidate: string,
  grant: RecruitGrant,
  queries: string[],
  draftVersion: string,
): ServiceFrame<MatchInput> | null {
  const v = authorizedStandard(state, role, actor, ready);
  if (
    !v ||
    !workspace ||
    !validGrant(grant) ||
    !grant.allowed.includes(candidate) ||
    !canSeeCandidate(actor, candidate)
  )
    return null;
  const c = state.candidates.find((c) => c.id === candidate);
  if (!c?.loaded || c.checkedRevision !== c.revision) return null;
  const seed = candidateSeeds.find((s) => s.id === candidate)!;
  const paragraphs = c.paragraphs
    .filter((p, i) => seed.paragraphs[i].answered)
    .map((p) => ({ id: p.id, text: [...p.text] as Bi }));
  return {
    actor: `${role}:${actor}`,
    workspace,
    object: { kind: "recruitment-candidate", id: candidate },
    sourceVersion: JSON.stringify([
      state.revision,
      state.companyRevision,
      v,
      c.revision,
      c.checkedRevision,
      paragraphs,
      draftVersion,
    ]),
    permissionVersion: JSON.stringify([role, actor, grant]),
    input: {
      candidate,
      transcript: c.revision,
      standard: v.version,
      source: grant.source,
      jd: [...v.jd] as Bi,
      criteria: v.criteria.map((k) => ({
        title: [...k.title] as Bi,
        requirement: [...k.requirement] as Bi,
        weight: k.weight,
      })),
      paragraphs,
      queries: [...queries],
    },
  };
}
export function matchDimensions(input: MatchInput) {
  return input.criteria.map((criterion, index) => ({
    criterion,
    query: input.queries[index],
    paragraphs: input.paragraphs.filter((p) =>
      paragraphMatches(p.text, input.queries[index] || ""),
    ),
  }));
}
const evidenceRef = (i: MatchInput, id: string) =>
  `${i.candidate}@T${i.transcript}/${id}`;
export const recruitmentMatchAdapter: ServiceAdapter<MatchInput> =
  Object.freeze({
    goal: "recruitment-match",
    version: "R3-LITERAL-EVIDENCE-1",
    mode: "local-rules",
    objectKinds: ["recruitment-candidate"],
    validate(input: MatchInput) {
      if (
        input.source !== recruitmentSource ||
        input.queries.length !== input.criteria.length ||
        !input.queries.some((q) => q.trim())
      )
        return "missing-query";
      if (
        input.criteria.some(
          (c) =>
            c.title.some((s) => s.length > 160) ||
            c.requirement.some((s) => s.length > 1000),
        ) ||
        input.jd.some((s) => s.length > 4000) ||
        input.paragraphs.some((p) => p.text.some((s) => s.length > 3000))
      )
        return "source-too-long";
      try {
        input.queries.forEach(recruitmentTerms);
      } catch (e) {
        return (e as Error).message;
      }
      return null;
    },
    process(input: MatchInput): ServiceResult {
      const dimensions = matchDimensions(input);
      return {
        text: [
          `R3-LITERAL-EVIDENCE-1 | ${input.candidate} T${input.transcript} V${input.standard} | ${input.source}`,
          ...dimensions.map(
            (d, n) =>
              `${n + 1}. ${d.criterion.title.join(" / ")} [${d.query || "—"}]: ${d.paragraphs.length ? d.paragraphs.map((p) => p.id).join(", ") : "待核 / Cần xác minh"}`,
          ),
          "仅原文关键词命中，不是能力判断/真实性核验；人工选级后另存原评价，并独立复核。 / Chỉ khớp từ khóa, không xác nhận năng lực/sự thật; chọn mức thủ công, lưu và rà soát riêng.",
        ].join("\n"),
        evidence: [
          {
            ref: `BGOne/hr@V${input.standard}`,
            field: "JD",
            value: input.jd.join("\n"),
          },
          ...dimensions.flatMap((d, n) => [
            {
              ref: `BGOne/hr@V${input.standard}`,
              field: `criterion:${n}`,
              value: d.criterion.requirement.join("\n"),
            },
            ...d.paragraphs.map((p) => ({
              ref: evidenceRef(input, p.id),
              field: `paragraph:${n}`,
              value: p.text.join("\n"),
            })),
          ]),
        ],
      };
    },
  });

export function reviewedMatchRatings(
  input: MatchInput,
  result: ServiceResult,
  levels: (number | null)[],
): SampleRating[] {
  if (
    levels.length !== input.criteria.length ||
    JSON.stringify(result) !==
      JSON.stringify(recruitmentMatchAdapter.process(input))
  )
    throw Error("result-changed");
  return matchDimensions(input).map((d, index) => {
    const level = levels[index];
    if (
      level !== null &&
      (![1, 2, 3, 4].includes(level) || !d.paragraphs.length)
    )
      throw Error("missing-evidence");
    return {
      level,
      refs: level === null ? [] : d.paragraphs.map((p) => p.id),
      reason:
        level === null
          ? [
              "未作等级判断；关键词不足或人工保留待评估。",
              "Chưa chọn mức; thiếu từ khóa hoặc giữ chờ đánh giá.",
            ]
          : [
              `人工选择等级；关键词命中不证明能力或经历真实。\n${d.paragraphs.map((p) => `${evidenceRef(input, p.id)}: ${p.text[0]}`).join("\n")}`,
              `Mức do người kiểm tra chọn; từ khóa không chứng minh năng lực hay kinh nghiệm.\n${d.paragraphs.map((p) => `${evidenceRef(input, p.id)}: ${p.text[1]}`).join("\n")}`,
            ],
      followup: [
        `待核实：${d.criterion.requirement[0]} 请补具体本人行动、结果与可核实依据。`,
        `Cần xác minh: ${d.criterion.requirement[1]} Hỏi hành động cá nhân, kết quả và căn cứ.`,
      ],
    };
  });
}
