import {
  candidateSeeds,
  companySeed,
  jobSeeds,
  type Bi,
  type Criterion,
  type SampleRating,
} from "./recruitmentData";
import type { Role } from "./workflow";

export type RecruitActor = "coordinator" | "owner" | "interviewer" | "decision";
export const recruitActors: Record<RecruitActor, Bi> = {
  coordinator: ["招聘 HR", "HR tuyển dụng"],
  owner: ["业务负责人", "Phụ trách chuyên môn"],
  interviewer: ["面试官（分配 C001—C003）", "Người phỏng vấn (C001—C003)"],
  decision: ["招聘决策负责人", "Người quyết định tuyển dụng"],
};
export const actorsForRole = (role: Role): RecruitActor[] =>
  role === "manager"
    ? ["owner", "decision"]
    : role === "hr"
      ? ["coordinator"]
      : role === "successor"
        ? ["interviewer"]
        : [];
export const canSeeCandidate = (actor: RecruitActor, id: string) =>
  candidateSeeds.some((c) => c.id === id);
export type JobVersion = {
  version: number;
  jd: Bi;
  criteria: Criterion[];
  status: "draft" | "submitted" | "confirmed";
  companyRevision: number;
  company: typeof companySeed;
  pack: boolean;
  materialApproved: boolean;
};
export type Evaluation = {
  id: number;
  version: number;
  transcriptRevision: number;
  ratings: SampleRating[];
  reviewed: boolean;
  reportReviewed: boolean;
  reviewNote: string;
  reviewer: string;
  reportNote: string;
};
export type CandidateRecord = {
  id: string;
  loaded: boolean;
  revision: number;
  paragraphs: { id: string; text: Bi }[];
  transcripts: { revision: number; paragraphs: { id: string; text: Bi }[] }[];
  checkedRevision: number;
  evaluations: Evaluation[];
  decision: "" | "continue" | "hold" | "end" | "intent";
  decisionEvaluation: number;
  decisionNote: string;
};
export type RecruitmentState = {
  schema: 1;
  revision: number;
  company: typeof companySeed;
  companyRevision: number;
  jobs: { id: string; versions: JobVersion[] }[];
  candidates: CandidateRecord[];
  history: {
    at: string;
    actor: RecruitActor;
    action: string;
    target: string;
    note: string;
  }[];
};
export const recruitmentKey = (demo: string | null) =>
  `workspace.recruitment.r1${demo && /^[a-zA-Z0-9-]{1,40}$/.test(demo) ? `.${demo}` : ""}`;
export function createRecruitment(): RecruitmentState {
  return structuredClone({
    schema: 1,
    revision: 1,
    company: companySeed,
    companyRevision: 1,
    jobs: jobSeeds.map((j) => ({
      id: j.id,
      versions: [
        {
          version: 1,
          jd: j.jd,
          criteria: j.criteria,
          status: "draft",
          companyRevision: 1,
          company: companySeed,
          pack: false,
          materialApproved: false,
        },
      ],
    })),
    candidates: candidateSeeds.map((c) => ({
      id: c.id,
      loaded: false,
      revision: 1,
      paragraphs: c.paragraphs.map((p) => ({ id: p.id, text: p.text })),
      transcripts: [
        {
          revision: 1,
          paragraphs: c.paragraphs.map((p) => ({ id: p.id, text: p.text })),
        },
      ],
      checkedRevision: 0,
      evaluations: [],
      decision: "",
      decisionEvaluation: 0,
      decisionNote: "",
    })),
    history: [],
  }) as RecruitmentState;
}
export const latestVersion = (state: RecruitmentState, jobId: string) =>
  state.jobs.find((j) => j.id === jobId)!.versions.at(-1)!;
export const latestConfirmed = (state: RecruitmentState) =>
  state.jobs[0].versions.filter((v) => v.status === "confirmed").at(-1);
export const latestEvaluation = (c: CandidateRecord) => c.evaluations.at(-1);
export function evaluationCurrent(
  state: RecruitmentState,
  c: CandidateRecord,
  e = latestEvaluation(c),
) {
  return (
    !!e &&
    e.transcriptRevision === c.revision &&
    c.checkedRevision === c.revision &&
    e.version === latestConfirmed(state)?.version
  );
}
export const reportCurrent = (s: RecruitmentState, c: CandidateRecord) =>
  evaluationCurrent(s, c) &&
  !!latestEvaluation(c)?.reviewed &&
  !!latestEvaluation(c)?.reportReviewed;
export function presetAvailable(state: RecruitmentState, c: CandidateRecord) {
  const seed = candidateSeeds.find((s) => s.id === c.id)!;
  const v = latestConfirmed(state);
  return (
    !!v &&
    JSON.stringify(v.criteria) === JSON.stringify(jobSeeds[0].criteria) &&
    JSON.stringify(v.jd) === JSON.stringify(jobSeeds[0].jd) &&
    JSON.stringify(v.company) === JSON.stringify(companySeed) &&
    c.paragraphs.every(
      (p, i) =>
        JSON.stringify(p.text) === JSON.stringify(seed.paragraphs[i].text),
    )
  );
}
export type RecruitCommand =
  | { type: "company"; company: typeof companySeed }
  | { type: "version"; job: string; jd: Bi; criteria: Criterion[] }
  | {
      type: "submit" | "confirm" | "pack" | "material";
      job: string;
      version: number;
    }
  | { type: "return"; job: string; version: number; note: string }
  | { type: "load" | "check" | "generate"; candidate: string }
  | {
      type: "transcript";
      candidate: string;
      paragraphs: CandidateRecord["paragraphs"];
    }
  | { type: "rate"; candidate: string; ratings: SampleRating[]; note: string }
  | { type: "review" | "report"; candidate: string; note: string }
  | {
      type: "decision";
      candidate: string;
      decision: CandidateRecord["decision"];
      note: string;
    };

function ensure(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
// Commands are pure. The caller persists the complete next state before advancing UI.
export function runRecruitment(
  state: RecruitmentState,
  role: Role,
  actor: RecruitActor,
  command: RecruitCommand,
  expectedRevision: number,
  at: string,
): RecruitmentState {
  ensure(
    validRecruitment(state),
    "招聘记录无效，已阻止操作 / Dữ liệu không hợp lệ",
  );
  ensure(
    state.revision === expectedRevision,
    "版本已变化，请重新查看 / Phiên bản đã đổi",
  );
  ensure(
    actorsForRole(role).includes(actor),
    "当前身份无权操作 / Vai trò không được phép",
  );
  const next = structuredClone(state);
  const requireActor = (...allowed: RecruitActor[]) =>
    ensure(
      allowed.includes(actor),
      "该操作需要对应负责人 / Cần đúng người phụ trách",
    );
  let target = "BGOne";
  let action: string = command.type;
  let note = "note" in command ? command.note.trim() : "";
  if (command.type === "company") {
    requireActor("coordinator");
    ensure(
      validCompany(command.company),
      "企业资料不能为空，地点最多100字符 / Hồ sơ không để trống; địa điểm tối đa 100 ký tự",
    );
    ensure(
      command.company.name === "BGOne",
      "演示企业名称固定为 BGOne / Tên cố định BGOne",
    );
    next.company = structuredClone(command.company);
    next.companyRevision++;
  } else if ("job" in command) {
    target = command.job;
    const job = next.jobs.find((j) => j.id === command.job);
    ensure(job, "岗位不存在 / Không có vị trí");
    const v = job.versions.at(-1)!;
    if (command.type === "version") {
      requireActor("coordinator");
      ensure(
        validBi(command.jd) &&
          command.jd.every((x) => x.trim()) &&
          validCriteria(command.criteria),
        "填写双语职责，权重合计须为100 / Nhập nhiệm vụ song ngữ, tổng trọng số 100",
      );
      job.versions.push({
        version: v.version + 1,
        jd: structuredClone(command.jd),
        criteria: structuredClone(command.criteria),
        status: "draft",
        companyRevision: next.companyRevision,
        company: structuredClone(next.company),
        pack: false,
        materialApproved: false,
      });
    } else {
      ensure(
        v.version === command.version,
        "岗位版本已变化 / Phiên bản vị trí đã đổi",
      );
      if (command.type === "submit") {
        requireActor("coordinator");
        ensure(v.status === "draft", "只能提交草稿 / Chỉ gửi bản nháp");
        v.status = "submitted";
      }
      if (command.type === "confirm") {
        requireActor("owner");
        ensure(
          v.status === "submitted",
          "只可确认待审版本 / Chỉ xác nhận bản đã gửi",
        );
        v.status = "confirmed";
      }
      if (command.type === "return") {
        requireActor("owner");
        ensure(
          v.status === "submitted" && note,
          "退回需待审状态及理由 / Trả lại cần lý do",
        );
        v.status = "draft";
      }
      if (command.type === "pack") {
        requireActor("coordinator");
        ensure(
          v.status === "confirmed" && !v.pack,
          "先确认标准；面试包不可重复生成 / Xác nhận tiêu chuẩn; không tạo lặp",
        );
        v.pack = true;
      }
      if (command.type === "material") {
        requireActor("coordinator");
        ensure(
          v.status === "confirmed" &&
            v.pack &&
            !v.materialApproved &&
            v.companyRevision === next.companyRevision,
          "物料需当前企业资料、已确认标准和面试包 / Cần hồ sơ công ty hiện tại, tiêu chuẩn và bộ câu hỏi",
        );
        v.materialApproved = true;
      }
    }
  } else {
    target = command.candidate;
    ensure(
      canSeeCandidate(actor, target),
      "候选人未分配给该面试官 / Ứng viên chưa được phân công",
    );
    const c = next.candidates.find((c) => c.id === target);
    ensure(c, "候选人不存在 / Không có ứng viên");
    if (command.type === "load") {
      requireActor("coordinator", "interviewer");
      ensure(!c.loaded, "材料已载入，不覆盖编辑 / Đã nạp; không ghi đè");
      c.loaded = true;
    }
    if (command.type === "transcript") {
      requireActor("coordinator", "interviewer");
      ensure(c.loaded, "请先载入材料 / Nạp tài liệu trước");
      ensure(
        validParagraphs(command.paragraphs, c.id),
        "原文段落无效 / Đoạn văn không hợp lệ",
      );
      ensure(
        JSON.stringify(c.paragraphs) !== JSON.stringify(command.paragraphs),
        "原文没有变化 / Nội dung chưa đổi",
      );
      c.paragraphs = structuredClone(command.paragraphs);
      c.revision++;
      c.checkedRevision = 0;
      c.transcripts.push({
        revision: c.revision,
        paragraphs: structuredClone(command.paragraphs),
      });
    }
    if (command.type === "check") {
      requireActor("coordinator", "interviewer");
      ensure(
        c.loaded && c.checkedRevision !== c.revision,
        "无需重复核对 / Không cần kiểm tra lặp",
      );
      c.checkedRevision = c.revision;
    }
    if (command.type === "generate" || command.type === "rate") {
      requireActor("coordinator", "interviewer");
      const v = latestConfirmed(next);
      ensure(
        v?.pack && c.loaded && c.checkedRevision === c.revision,
        "先确认标准、生成面试包并核对材料 / Xác nhận tiêu chuẩn, bộ câu hỏi và tài liệu trước",
      );
      if (command.type === "generate") {
        ensure(
          presetAvailable(next, c),
          "内容已变更，不能使用预置分析；请人工评价 / Nội dung đã đổi, đánh giá thủ công",
        );
        ensure(
          !evaluationCurrent(next, c),
          "已有当前评价，不重复生成或覆盖 / Đã có đánh giá hiện tại",
        );
      } else {
        ensure(note, "人工评价修改须说明理由 / Sửa đánh giá cần lý do");
      }
      const ratings =
        command.type === "rate"
          ? command.ratings
          : candidateSeeds.find((s) => s.id === target)!.ratings;
      ensure(
        validRatings(ratings, c.id),
        "评价须有原文引用、理由和下一步；无证据用待评估 / Cần dẫn chứng, lý do, bước tiếp theo",
      );
      c.evaluations.push({
        id: c.evaluations.length + 1,
        version: v.version,
        transcriptRevision: c.revision,
        ratings: structuredClone(ratings),
        reviewed: false,
        reportReviewed: false,
        reviewNote: "",
        reviewer: "",
        reportNote: "",
      });
    }
    if (
      command.type === "review" ||
      command.type === "report" ||
      command.type === "decision"
    ) {
      const e = latestEvaluation(c);
      ensure(
        e && evaluationCurrent(next, c),
        "依据已变化或尚无评价，先重新核对 / Căn cứ đổi hoặc chưa có đánh giá",
      );
      ensure(note, "请填写复核或决定依据 / Nhập căn cứ");
      if (command.type === "review") {
        requireActor("interviewer");
        ensure(!e.reviewed, "评价已复核 / Đã rà soát");
        e.reviewed = true;
        e.reviewNote = note;
        e.reviewer = actor;
      }
      if (command.type === "report") {
        requireActor("coordinator");
        ensure(
          e.reviewed && !e.reportReviewed,
          "先由面试官复核；勿重复操作 / Người phỏng vấn rà soát trước",
        );
        e.reportReviewed = true;
        e.reportNote = note;
      }
      if (command.type === "decision") {
        requireActor("decision");
        ensure(e.reportReviewed, "报告尚未复核 / Báo cáo chưa rà soát");
        ensure(
          ["continue", "hold", "end", "intent"].includes(command.decision),
          "决定无效 / Quyết định không hợp lệ",
        );
        ensure(
          c.decision !== command.decision || c.decisionEvaluation !== e.id,
          "决定已记录 / Đã ghi quyết định",
        );
        c.decision = command.decision;
        c.decisionEvaluation = e.id;
        c.decisionNote = note;
        action = `decision:${command.decision}:E${e.id}`;
      }
    }
  }
  next.revision++;
  next.history.push({ at, actor, action, target, note });
  ensure(
    validRecruitment(next),
    "更新校验失败，未保存 / Kiểm tra cập nhật thất bại",
  );
  return next;
}

const object = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const integer = (v: unknown): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const text = (v: unknown): v is string =>
  typeof v === "string" && v.length <= 30000;
const validBi = (v: unknown): v is Bi =>
  Array.isArray(v) && v.length === 2 && v.every(text);
function validCompany(v: unknown): v is typeof companySeed {
  return (
    object(v) &&
    v.name === "BGOne" &&
    text(v.profile) &&
    !!v.profile.trim() &&
    text(v.location) &&
    !!v.location.trim() &&
    v.location.length <= 100
  );
}
function validCriteria(v: unknown): v is Criterion[] {
  return (
    Array.isArray(v) &&
    v.length >= 1 &&
    v.length <= 10 &&
    v.every(
      (x) =>
        object(x) &&
        validBi(x.title) &&
        x.title.every((s) => s.trim()) &&
        validBi(x.requirement) &&
        x.requirement.every((s) => s.trim()) &&
        integer(x.weight) &&
        x.weight > 0,
    ) &&
    v.reduce((sum, x) => sum + x.weight, 0) === 100
  );
}
function validParagraphs(
  v: unknown,
  id: string,
): v is CandidateRecord["paragraphs"] {
  const seed = candidateSeeds.find((s) => s.id === id);
  return (
    !!seed &&
    Array.isArray(v) &&
    v.length === seed.paragraphs.length &&
    v.every(
      (p, i) =>
        object(p) &&
        p.id === seed.paragraphs[i].id &&
        validBi(p.text) &&
        p.text.every((t) => t.trim()),
    )
  );
}
function validRatings(v: unknown, id: string): v is SampleRating[] {
  const seed = candidateSeeds.find((s) => s.id === id);
  return (
    !!seed &&
    Array.isArray(v) &&
    v.length === 5 &&
    v.every(
      (r) =>
        object(r) &&
        (r.level === null ||
          (integer(r.level) && r.level >= 1 && r.level <= 4)) &&
        Array.isArray(r.refs) &&
        new Set(r.refs).size === r.refs.length &&
        r.refs.every((ref) =>
          seed.paragraphs.some((p) => p.id === ref && p.answered),
        ) &&
        (r.level === null ? r.refs.length === 0 : r.refs.length > 0) &&
        validBi(r.reason) &&
        r.reason.every((x) => x.trim()) &&
        validBi(r.followup) &&
        r.followup.every((x) => x.trim()),
    )
  );
}
export function validRecruitment(value: unknown): value is RecruitmentState {
  if (
    !object(value) ||
    value.schema !== 1 ||
    !integer(value.revision) ||
    value.revision < 1 ||
    !validCompany(value.company) ||
    !integer(value.companyRevision) ||
    value.companyRevision < 1 ||
    !Array.isArray(value.jobs) ||
    value.jobs.length !== jobSeeds.length ||
    !Array.isArray(value.candidates) ||
    value.candidates.length !== 3 ||
    !Array.isArray(value.history)
  )
    return false;
  const jobsValid = value.jobs.every(
    (j, i) =>
      object(j) &&
      j.id === jobSeeds[i].id &&
      Array.isArray(j.versions) &&
      j.versions.length > 0 &&
      j.versions.every(
        (v, n) =>
          object(v) &&
          v.version === n + 1 &&
          validBi(v.jd) &&
          v.jd.every((x) => x.trim()) &&
          validCriteria(v.criteria) &&
          v.criteria.length === jobSeeds[i].criteria.length &&
          ["draft", "submitted", "confirmed"].includes(v.status as string) &&
          integer(v.companyRevision) &&
          v.companyRevision >= 1 &&
          v.companyRevision <= Number(value.companyRevision) &&
          validCompany(v.company) &&
          typeof v.pack === "boolean" &&
          typeof v.materialApproved === "boolean" &&
          (!v.pack || v.status === "confirmed") &&
          (!v.materialApproved || v.pack),
      ),
  );
  if (!jobsValid) return false;
  const jobs = value.jobs as RecruitmentState["jobs"];
  return (
    value.candidates.every(
      (c, i) =>
        object(c) &&
        c.id === candidateSeeds[i].id &&
        typeof c.loaded === "boolean" &&
        integer(c.revision) &&
        c.revision >= 1 &&
        integer(c.checkedRevision) &&
        c.checkedRevision <= c.revision &&
        (c.checkedRevision === 0 || c.loaded) &&
        validParagraphs(c.paragraphs, c.id as string) &&
        Array.isArray(c.transcripts) &&
        c.transcripts.length === c.revision &&
        c.transcripts.every(
          (tr, n) =>
            object(tr) &&
            tr.revision === n + 1 &&
            validParagraphs(tr.paragraphs, c.id as string),
        ) &&
        JSON.stringify(c.transcripts.at(-1)?.paragraphs) ===
          JSON.stringify(c.paragraphs) &&
        Array.isArray(c.evaluations) &&
        c.evaluations.every(
          (e, n) =>
            object(e) &&
            e.id === n + 1 &&
            integer(e.version) &&
            jobs[0].versions.some(
              (v) =>
                v.version === e.version && v.status === "confirmed" && v.pack,
            ) &&
            integer(e.transcriptRevision) &&
            e.transcriptRevision >= 1 &&
            e.transcriptRevision <= Number(c.revision) &&
            validRatings(e.ratings, c.id as string) &&
            typeof e.reviewed === "boolean" &&
            typeof e.reportReviewed === "boolean" &&
            text(e.reviewNote) &&
            text(e.reviewer) &&
            text(e.reportNote) &&
            (!e.reviewed || !!e.reviewNote.trim()) &&
            (!e.reportReviewed || (e.reviewed && !!e.reportNote.trim())),
        ) &&
        ["", "continue", "hold", "end", "intent"].includes(
          c.decision as string,
        ) &&
        integer(c.decisionEvaluation) &&
        text(c.decisionNote) &&
        (c.decision === ""
          ? c.decisionEvaluation === 0
          : c.evaluations.some(
              (e) => e.id === c.decisionEvaluation && e.reportReviewed,
            ) && !!c.decisionNote.trim()),
    ) &&
    value.history.every(
      (h) =>
        object(h) &&
        text(h.at) &&
        Number.isFinite(Date.parse(h.at)) &&
        typeof h.actor === "string" &&
        Object.hasOwn(recruitActors, h.actor) &&
        text(h.action) &&
        text(h.target) &&
        text(h.note),
    )
  );
}
