import type { RecruitActor, RecruitmentState } from "./recruitment";
import type { Role } from "./workflow";
import type { Bi } from "./recruitmentData";
import {
  recruitmentMatchFrame,
  recruitmentSource,
} from "./recruitmentEvidence";
import type {
  ServiceAdapter,
  ServiceFrame,
  ServiceResult,
} from "./serviceTask";

export type CandidateIntent = "unknown" | "interested" | "declined" | "clarify";
export type ConsultTopic = "duties" | "salary" | "night-bus";
export type AppointmentAction =
  | { type: "propose"; slot: string }
  | { type: "availability" | "consent"; checked: boolean }
  | { type: "accept"; reply: string }
  | { type: "cancel" | "reset" };
export type Appointment = {
  slot: string;
  available: boolean;
  consent: boolean;
  status: "pending" | "accepted" | "cancelled";
  reply: string;
};
export type CandidateSession = {
  scoped: boolean;
  discloseJd: boolean;
  topic: ConsultTopic;
  criterion: number;
  refs: string[];
  intent: CandidateIntent;
  reply: string;
  appointment: AppointmentAction[];
};
export const emptyCandidateSession = (): CandidateSession => ({
  scoped: false,
  discloseJd: false,
  topic: "duties",
  criterion: 0,
  refs: [],
  intent: "unknown",
  reply: "",
  appointment: [],
});

export function appointmentTimes(slot: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(slot)) return null;
  const date = new Date(`${slot}:00+07:00`);
  if (!Number.isFinite(date.getTime())) return null;
  const local = new Date(date.getTime() + 7 * 3600000)
    .toISOString()
    .slice(0, 16);
  if (local !== slot) return null;
  return {
    vietnam: `${slot.replace("T", " ")} Asia/Ho_Chi_Minh`,
    china: `${new Date(date.getTime() + 8 * 3600000).toISOString().slice(0, 16).replace("T", " ")} Asia/Shanghai`,
  };
}

// An append-only session rehearsal, not a calendar reservation or channel receipt.
export function appointmentState(
  events: AppointmentAction[],
): Appointment | null {
  if (!Array.isArray(events) || events.length > 20)
    throw Error("appointment-limit");
  let current: Appointment | null = null;
  for (const e of events) {
    if (e.type === "propose") {
      if (!appointmentTimes(e.slot)) throw Error("invalid-slot");
      current = {
        slot: e.slot,
        available: false,
        consent: false,
        status: "pending",
        reply: "",
      };
      continue;
    }
    if (!current) throw Error("missing-slot");
    if (e.type === "reset") {
      current = {
        ...current,
        available: false,
        consent: false,
        status: current.status === "cancelled" ? "cancelled" : "pending",
        reply: "",
      };
    } else if (e.type === "cancel") {
      current = {
        ...current,
        available: false,
        consent: false,
        status: "cancelled",
        reply: "",
      };
    } else {
      if (current.status === "cancelled") throw Error("appointment-cancelled");
      if (e.type === "availability" || e.type === "consent") {
        if (typeof e.checked !== "boolean") throw Error("invalid-appointment");
        current = {
          ...current,
          [e.type === "availability" ? "available" : "consent"]: e.checked,
          status: "pending",
          reply: "",
        };
      } else if (e.type === "accept") {
        if (
          !current.available ||
          !current.consent ||
          !e.reply.trim() ||
          e.reply.length > 400 ||
          current.status === "accepted"
        )
          throw Error("unconfirmed-appointment");
        current = { ...current, status: "accepted", reply: e.reply.trim() };
      } else throw Error("invalid-appointment");
    }
  }
  return current;
}

export type CandidateInput = {
  candidate: string;
  transcript: number;
  standard: number;
  source: string;
  publicJd: Bi | null;
  topic: ConsultTopic;
  criterion: { index: number; title: Bi; requirement: Bi };
  paragraphs: { id: string; text: Bi }[];
  intent: CandidateIntent;
  reply: string;
  appointment: AppointmentAction[];
};

export function candidateServiceFrame(
  state: RecruitmentState,
  role: Role,
  actor: RecruitActor,
  ready: boolean,
  workspace: string,
  candidate: string,
  session: CandidateSession,
  draftVersion: string,
): ServiceFrame<CandidateInput> | null {
  const source = recruitmentMatchFrame(
    state,
    role,
    actor,
    ready,
    workspace,
    candidate,
    {
      source: recruitmentSource,
      allowed: [candidate],
      confirmed: session.scoped,
    },
    [],
    draftVersion,
  );
  if (!source || !Number.isInteger(session.criterion)) return null;
  const criterion = source.input.criteria[session.criterion];
  if (
    !criterion ||
    session.refs.length > 2 ||
    new Set(session.refs).size !== session.refs.length ||
    session.refs.some((id) => !source.input.paragraphs.some((p) => p.id === id))
  )
    return null;
  const standard = state.jobs.find((j) => j.id === "hr")!.versions.at(-1)!;
  return {
    actor: source.actor,
    workspace: source.workspace,
    object: source.object,
    sourceVersion: source.sourceVersion,
    permissionVersion: JSON.stringify([
      source.permissionVersion,
      session.discloseJd,
      standard.materialApproved,
    ]),
    input: {
      candidate,
      transcript: source.input.transcript,
      standard: source.input.standard,
      source: source.input.source,
      publicJd:
        session.topic === "duties" &&
        session.discloseJd &&
        standard.materialApproved
          ? source.input.jd
          : null,
      topic: session.topic,
      criterion: {
        index: session.criterion,
        title: criterion.title,
        requirement: criterion.requirement,
      },
      paragraphs: source.input.paragraphs.filter((p) =>
        session.refs.includes(p.id),
      ),
      intent: session.intent,
      reply: session.reply.trim(),
      appointment: structuredClone(session.appointment),
    },
  };
}

export function candidateAnswer(input: CandidateInput): Bi {
  if (input.topic === "duties" && input.publicJd) return [...input.publicJd];
  return [
    input.topic === "salary"
      ? "薪资口径与金额缺少本批可披露依据，转招聘 HR 核实，不承诺金额。"
      : input.topic === "night-bus"
        ? "夜班班车缺少本批可披露依据，转招聘 HR 核实，不从员工白班资料推断。"
        : "没有本次获准且已核对的当前岗位来源，转招聘 HR 确认；不引用内部知识。",
    input.topic === "salary"
      ? "Chưa có căn cứ lương được công bố trong đợt này; hỏi HR, không cam kết số tiền."
      : input.topic === "night-bus"
        ? "Chưa có căn cứ xe ca đêm được công bố; hỏi HR, không suy từ thông tin ca ngày của nhân viên."
        : "Chưa có nguồn vị trí hiện tại được phép và đã kiểm tra; hỏi HR, không dùng tri thức nội bộ.",
  ];
}
export function appointmentSummary(input: CandidateInput): Bi {
  const plan = appointmentState(input.appointment);
  if (!plan)
    return ["未提出时段，待 HR 补充。", "Chưa đề xuất giờ, chờ HR bổ sung."];
  if (plan.status === "cancelled")
    return [
      "本次合成安排已取消；不生成邀请草稿。",
      "Đã hủy sắp xếp mẫu; không tạo nháp mời.",
    ];
  if (input.intent !== "interested" || !input.reply.trim())
    return [
      "意向未明确或不继续，不生成邀请草稿；交 HR 跟进，不自动结束流程。",
      "Chưa rõ ý định hoặc không tiếp tục; không tạo nháp mời, HR theo dõi, không tự kết thúc quy trình.",
    ];
  if (!plan.available || !plan.consent)
    return [
      "时段可用性/候选人本次同意待确认，阻断邀请建议。",
      "Chưa xác nhận giờ rảnh/đồng ý lần này; chặn đề xuất mời.",
    ];
  if (plan.status === "accepted" && plan.reply !== input.reply.trim())
    return [
      "回复已变化，请重新确认本次时段与同意。",
      "Phản hồi đã đổi, xác nhận lại giờ và đồng ý lần này.",
    ];
  return plan.status === "accepted" && plan.reply === input.reply.trim()
    ? [
        "站内合成接受；未发送，不代表真实约成。",
        "Chấp nhận mô phỏng nội bộ; chưa gửi, không phải lịch hẹn thật.",
      ]
    : [
        "仅邀请建议待人工确认；无接受回执，未发送。",
        "Chỉ đề xuất mời chờ kiểm tra; chưa có phản hồi chấp nhận, chưa gửi.",
      ];
}

function resultFor(input: CandidateInput): ServiceResult {
  const answer = candidateAnswer(input),
    appointment = appointmentSummary(input);
  const evidence: ServiceResult["evidence"] = [
    {
      ref: `BGOne/hr@V${input.standard}`,
      field: "criterion",
      value: input.criterion.requirement.join("\n"),
    },
    ...(input.publicJd && input.topic === "duties"
      ? [
          {
            ref: `BGOne/hr@V${input.standard}`,
            field: "public-jd-session-approved",
            value: input.publicJd.join("\n"),
          },
        ]
      : []),
    ...input.paragraphs.map((p) => ({
      ref: `${input.candidate}@T${input.transcript}/${p.id}`,
      field: "internal-screening-self-report",
      value: p.text.join("\n"),
    })),
  ];
  const history = input.appointment.map(
    (e, n) =>
      `${n + 1}. ${e.type}${e.type === "propose" ? ` ${appointmentTimes(e.slot)!.vietnam} / ${appointmentTimes(e.slot)!.china}` : e.type === "availability" || e.type === "consent" ? ` ${e.checked}` : e.type === "accept" ? " [站内合成 / mô phỏng]" : ""}`,
  );
  return {
    text: [
      `R4-CANDIDATE-1 | ${input.candidate} T${input.transcript} V${input.standard} | ${input.source}`,
      "候选答复草稿 / Nháp trả lời (未发送 / chưa gửi):",
      ...answer,
      `HR 内部初筛 / Sơ tuyển nội bộ: ${input.criterion.title.join(" / ")}`,
      input.criterion.requirement.join(" / "),
      ...input.paragraphs.map(
        (p) => `${p.id}@T${input.transcript}: ${p.text.join(" / ")}`,
      ),
      input.paragraphs.length
        ? "仅引用已核对的自述，能力/经历待核；不评分或决定录用。 / Chỉ tự thuật đã kiểm tra, cần xác minh; không chấm hay quyết định tuyển."
        : "无选定证据，保留待核，不评分。 / Chưa có bằng chứng, chờ xác minh, không chấm.",
      `合成意向 / Ý định mẫu: ${input.intent} | ${input.reply || "待回复 / chờ phản hồi"}`,
      "约面/改期演练 / Diễn tập lịch hẹn:",
      ...history,
      ...appointment,
      "下一责任：招聘 HR 补核/人工采用；原面试官独立复核。未发送、未真实约成、未录用。 / Tiếp theo: HR xác minh/áp dụng, người phỏng vấn rà soát riêng; chưa gửi/hẹn thật/tuyển.",
    ].join("\n"),
    evidence,
  };
}
export const candidateServiceAdapter: ServiceAdapter<CandidateInput> =
  Object.freeze({
    goal: "candidate-service",
    version: "R4-CANDIDATE-1",
    mode: "local-rules",
    objectKinds: ["recruitment-candidate"],
    validate(input: CandidateInput) {
      if (
        !["duties", "salary", "night-bus"].includes(input.topic) ||
        !["unknown", "interested", "declined", "clarify"].includes(input.intent)
      )
        return "invalid-input";
      if (input.intent !== "unknown" && !input.reply.trim())
        return "missing-reply";
      if (input.reply.length > 400 || input.paragraphs.length > 2)
        return "source-too-long";
      try {
        appointmentState(input.appointment);
      } catch (e) {
        return (e as Error).message;
      }
      if (resultFor(input).text.length > 4000) return "source-too-long";
      return null;
    },
    process: resultFor,
  });

export function appendCandidateRecord(
  existing: string,
  result: ServiceResult,
  review: string,
) {
  if (!review.trim() || review.length > 1000) throw Error("missing-review");
  const note = [
    existing.trim(),
    result.text,
    `R4 人工复核 / Kiểm tra thủ công: ${review.trim()}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  if (note.length > 30000) throw Error("note-capacity");
  return note;
}
