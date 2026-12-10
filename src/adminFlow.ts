import type { Task } from "./data";
import type { FlowState, Role } from "./workflow";

type AdminAction =
  | "saveAdminPlan"
  | "submitAdmin"
  | "saveAdminResult"
  | "waitAdmin"
  | "resumeAdmin"
  | "finishAdmin";
export type AdminCommand =
  | {
      type: "createAdmin";
      id: string;
      kind: "supplies" | "repair";
      title: string;
      titleVi: string;
      request: string;
      due: string;
    }
  | {
      [K in AdminAction]: {
        type: K;
        taskId: string;
        revision: number;
        note: string;
      };
    }[AdminAction];

export const adminKinds = {
  supplies: ["办公用品领用", "Cấp văn phòng phẩm"],
  repair: ["设施报修", "Sửa chữa cơ sở vật chất"],
} as const;

const approved = (t: Task) =>
  t.approvalDecision === "approved" && t.decisionVersion === t.version;
const day = (v: unknown) =>
  typeof v === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  Number.isFinite(Date.parse(v)) &&
  new Date(v).toISOString().slice(0, 10) === v;
const check = (
  value: unknown,
  message = "当前责任、状态或版本已变化，请重新打开事项 / Trách nhiệm, trạng thái hoặc phiên bản đã đổi; mở lại công việc",
) => {
  if (!value) throw new Error(message);
};

export function validAdminTask(t: Task): boolean {
  if (t.admin === undefined) return true;
  const a = t.admin;
  return (
    !!a &&
    t.type === "admin" &&
    /^AD-\d{6}$/.test(t.id) &&
    (a.kind === "supplies" || a.kind === "repair") &&
    [t.zh, t.vi].every(
      (v) => typeof v === "string" && !!v.trim() && v.length <= 4000,
    ) &&
    [a.request, a.plan, a.result].every(
      (v) => typeof v === "string" && v.length <= 4000,
    ) &&
    !!a.request.trim() &&
    t.detailZh === a.request &&
    t.detailVi === a.request &&
    day(t.due) &&
    Number.isSafeInteger(a.revision) &&
    a.revision > 0 &&
    Number.isSafeInteger(t.version) &&
    t.version > 0 &&
    ["progress", "approval", "returned", "waiting", "done"].includes(
      t.status,
    ) &&
    (t.status !== "approval" || (!!a.plan.trim() && !approved(t))) &&
    (!["waiting", "done"].includes(t.status) ||
      (approved(t) && !!a.plan.trim())) &&
    (t.status !== "done" || !!a.result.trim()) &&
    (t.approvalDecision === undefined
      ? t.decisionVersion === undefined
      : t.decisionVersion === t.version &&
        (t.approvalDecision === "approved"
          ? ["progress", "waiting", "done"].includes(t.status)
          : t.approvalDecision === "returned" && t.status === "returned")) &&
    (!approved(t) || !!a.plan.trim()) &&
    (!a.result || approved(t))
  );
}

// Mutates only the clone owned by runFlow; the caller persists one aggregate.
export function applyAdmin(
  s: FlowState,
  role: Role,
  actor: string,
  c: AdminCommand,
  at: string,
) {
  check(["hr", "successor"].includes(role));
  const text = (value: string, required = true) => {
    check(
      typeof value === "string" &&
        value.length <= 4000 &&
        (!required || value.trim()),
      "请填写合成业务说明（最多 4000 字） / Nhập mô tả mẫu (tối đa 4000 ký tự)",
    );
    return value.trim();
  };
  let t: Task;
  let zh: string;
  let vi: string;
  let note = "";
  if (c.type === "createAdmin") {
    check(/^AD-\d{6}$/.test(c.id) && !s.tasks.some((t) => t.id === c.id));
    check(
      !s.handover.items.some(
        (i) => i.id === `admin-${c.id}` || i.taskId === c.id,
      ),
    );
    check(c.kind === "supplies" || c.kind === "repair");
    check(day(c.due), "请填写有效截止日期 / Nhập hạn hợp lệ");
    t = {
      id: c.id,
      zh: text(c.title),
      vi: text(c.titleVi, false) || c.title.trim(),
      type: "admin",
      owner: actor,
      due: c.due,
      status: "progress",
      version: 1,
      detailZh: text(c.request),
      detailVi: c.request.trim(),
      nextZh: "当前经办补充办理方案，再明确提交管理层审批",
      nextVi: "Người phụ trách bổ sung phương án rồi gửi quản lý duyệt",
      history: [],
      admin: {
        kind: c.kind,
        request: c.request.trim(),
        plan: "",
        result: "",
        revision: 1,
      },
    };
    s.tasks.push(t);
    if (s.handover.stage === "draft" && role === "hr") {
      s.handover.items.push({
        id: `admin-${t.id}`,
        taskId: t.id,
        zh: t.zh,
        vi: t.vi,
        status: "pending",
        note: "",
        gapOwner: "",
        gapDue: "",
      });
      s.handover.version++;
    }
    zh = "创建行政申请（合成）";
    vi = "Tạo đề nghị hành chính (mẫu)";
    note = t.admin!.request;
  } else {
    const matches = s.tasks.filter((t) => t.id === c.taskId);
    check(matches.length === 1);
    t = matches[0];
    check(
      t.admin &&
        validAdminTask(t) &&
        t.owner === actor &&
        t.admin.revision === c.revision &&
        t.status !== "done",
    );
    const a = t.admin!;
    if (c.type === "saveAdminPlan") {
      check(["progress", "returned"].includes(t.status) && !approved(t));
      a.plan = text(c.note);
      t.version++;
      delete t.approvalDecision;
      delete t.decisionVersion;
      t.nextZh = "方案已保存，当前经办明确提交本版本审批";
      t.nextVi = "Đã lưu phương án; người phụ trách gửi duyệt phiên bản này";
      zh = "保存办理方案，尚未提交审批";
      vi = "Lưu phương án, chưa gửi duyệt";
      note = a.plan;
    } else if (c.type === "submitAdmin") {
      check(
        ["progress", "returned"].includes(t.status) &&
          !approved(t) &&
          a.plan.trim(),
      );
      t.version++;
      t.status = "approval";
      delete t.approvalDecision;
      delete t.decisionVersion;
      t.nextZh = "管理层核对本版本申请与方案，批准或退回";
      t.nextVi =
        "Quản lý kiểm tra đề nghị và phương án phiên bản này, duyệt hoặc trả lại";
      zh = "提交当前方案审批";
      vi = "Gửi duyệt phương án hiện tại";
    } else {
      check(approved(t));
      if (c.type === "saveAdminResult") {
        check(t.status === "progress");
        a.result = text(c.note);
        note = a.result;
        zh = "保存人工执行结果，尚未办结";
        vi = "Lưu kết quả thực hiện thủ công, chưa đóng việc";
      } else if (c.type === "waitAdmin") {
        check(t.status === "progress");
        note = text(c.note);
        t.status = "waiting";
        t.nextZh = `当前经办跟进等待原因：${note}`;
        t.nextVi = `Người phụ trách theo dõi lý do chờ: ${note}`;
        zh = "登记等待与跟进原因";
        vi = "Ghi lý do chờ và theo dõi";
      } else if (c.type === "resumeAdmin") {
        check(t.status === "waiting");
        note = text(c.note);
        t.status = "progress";
        zh = "恢复原事项执行";
        vi = "Tiếp tục thực hiện việc gốc";
      } else {
        check(
          c.type === "finishAdmin" &&
            t.status === "progress" &&
            a.result.trim(),
        );
        t.status = "done";
        const gap = s.handover.items.find(
          (i) => i.taskId === t.id && i.status === "gap",
        );
        if (gap) gap.resolved = true;
        zh = "人工确认行政事项办结";
        vi = "Xác nhận đóng việc hành chính thủ công";
      }
      if (t.status !== "waiting") {
        t.nextZh =
          t.status === "done"
            ? "已按人工登记结果办结；不代表付款或外部执行"
            : a.result
              ? "执行结果已保存，当前经办核对后明确确认办结"
              : "当前经办登记执行结果，再明确确认办结";
        t.nextVi =
          t.status === "done"
            ? "Đóng theo kết quả ghi thủ công; không phải thanh toán hay thực hiện bên ngoài"
            : a.result
              ? "Đã lưu kết quả; người phụ trách kiểm tra rồi xác nhận đóng việc"
              : "Người phụ trách ghi kết quả rồi xác nhận đóng việc";
      }
    }
    a.revision++;
  }
  t.history.push(
    `${zh} / ${vi} · v${t.version} · ${at} · ${actor}${note ? ` · ${note}` : ""}`,
  );
  s.events.push({
    at,
    actor,
    ref: t.id,
    zh,
    vi,
    note: note || `v${t.version}`,
  });
}
