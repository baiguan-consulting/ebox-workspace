import {
  initialEmployees,
  initialTasks,
  departments,
  jobs,
  type Employee,
  type Task,
} from "./data";
import { decideApproval } from "./business";
import { applyAdmin, validAdminTask, type AdminCommand } from "./adminFlow";
import { reviewRoster } from "./importer";
import type { RecruitmentState } from "./recruitment";
import {
  recruitmentToken,
  sameRecruitmentToken,
  recruitmentSource,
  type RecruitmentToken,
} from "./recruitmentHandoff";
import {
  batchBlockers,
  validImportDraft,
  validSavedImport,
  validMaterial,
  validDay,
  type Material,
  type ImportDraft,
  type SavedImport,
} from "./onboardingRules";

export type Role = "manager" | "hr" | "successor" | "employee";
export const roles: Record<Role, { name: string; zh: string; vi: string }> = {
  manager: { name: "刘远", zh: "中国管理层", vi: "Quản lý Trung Quốc" },
  hr: { name: "Nguyễn Thị Mai", zh: "越南 HR / 行政", vi: "HR / Hành chính" },
  successor: {
    name: "Trần Thị Linh",
    zh: "接任行政 / HR",
    vi: "Người tiếp nhận",
  },
  employee: { name: "Bùi Thị Ngọc", zh: "普通新员工", vi: "Nhân viên mới" },
};
export type Audit = {
  line: number;
  field: string;
  before: string;
  after: string;
  reason: string;
};
export type Batch = {
  id: string;
  taskId: string;
  source: string;
  employeeIds: string[];
  audit: Audit[];
  preparation: { id: string; zh: string; vi: string; evidence: string }[];
  arrivals: Record<
    string,
    { status: "arrived" | "delayed" | "cancelled"; date: string; note: string }
  >;
  revision?: number;
  materials?: Material[];
  materialReview?: { actor: string; at: string; note: string };
};
export type HandoverItem = {
  id: string;
  zh: string;
  vi: string;
  taskId?: string;
  status: "pending" | "accepted" | "gap" | "disputed";
  note: string;
  gapOwner: string;
  gapDue: string;
  resolved?: boolean;
};
export type FlowEvent = {
  at: string;
  actor: string;
  ref: string;
  zh: string;
  vi: string;
  note?: string;
};
export type FlowState = {
  schema: 1;
  employees: Employee[];
  tasks: Task[];
  batches: Batch[];
  handover: {
    stage: "draft" | "review" | "ready" | "confirmed";
    version: number;
    items: HandoverItem[];
  };
  vendor: {
    invoice: string;
    checked: boolean;
    financeRef: string;
    sent: boolean;
  };
  events: FlowEvent[];
  imports?: SavedImport[];
};
const preparation = () => [
  {
    id: "materials",
    zh: "资料收集与缺件跟进安排",
    vi: "Kế hoạch thu và bổ sung hồ sơ",
    evidence: "",
  },
  {
    id: "workplace",
    zh: "工位、工服与到岗接待安排",
    vi: "Vị trí, đồng phục và tiếp đón",
    evidence: "",
  },
  {
    id: "training",
    zh: "安全培训负责人及时间",
    vi: "Người và lịch đào tạo an toàn",
    evidence: "",
  },
];
export function createFlow(
  employees = initialEmployees,
  tasks = initialTasks,
): FlowState {
  // Preserve legacy records; reconstruct only links we can actually establish.
  const linked = employees
    .filter((e) => ["VN-007", "VN-008"].includes(e.id))
    .map((e) => e.id);
  const transferred = tasks.find((t) => t.id === "AD-021")?.status === "done";
  return {
    schema: 1,
    employees,
    tasks,
    batches:
      linked.length && tasks.some((t) => t.id === "HR-026")
        ? [
            {
              id: "ONB-1202",
              taskId: "HR-026",
              source: "Danh_sach_nhan_su.csv",
              employeeIds: linked,
              audit: [],
              preparation: preparation().map((p) => ({
                ...p,
                evidence: `${p.zh} / ${p.vi} · 既有演示安排 / Kế hoạch mẫu có sẵn`,
              })),
              arrivals: {},
            },
          ]
        : [],
    handover: {
      stage: transferred ? "confirmed" : "draft",
      version: 1,
      items: [
        {
          id: "vendor",
          taskId: "AD-018",
          zh: "11 月保洁服务待付款",
          vi: "Thanh toán dịch vụ vệ sinh tháng 11",
        },
        {
          id: "onboarding",
          taskId: "HR-026",
          zh: "12 月入职批次与准备安排",
          vi: "Đợt tiếp nhận và chuẩn bị tháng 12",
        },
        {
          id: "calendar",
          zh: "每月对账日历与操作步骤",
          vi: "Lịch và quy trình đối soát hàng tháng",
        },
        {
          id: "recruiting",
          zh: "招聘渠道与岗位运行手册",
          vi: "Kênh tuyển dụng và sổ tay vị trí",
        },
      ].map((i) => ({
        ...i,
        status: transferred ? "gap" : "pending",
        note: transferred
          ? "旧演示已转交；资料仍需复核 / Bàn giao từ demo cũ; cần kiểm tra hồ sơ"
          : "",
        gapOwner: transferred ? roles.successor.name : "",
        gapDue: transferred ? "2026-12-03" : "",
      })),
    },
    vendor: { invoice: "", checked: false, financeRef: "", sent: false },
    events: [],
  };
}

export type FlowCommand =
  | AdminCommand
  | {
      type: "handoffRecruitment";
      id: string;
      version: number;
      token: RecruitmentToken;
      draft?: ImportDraft;
      confirmed: boolean;
    }
  | { type: "import"; employees: Employee[]; source: string; audit: Audit[] }
  | { type: "saveImport"; id: string; version: number; draft: ImportDraft }
  | { type: "commitImport"; id: string; version: number }
  | {
      type: "reschedule";
      batchId: string;
      employeeId: string;
      date: string;
      reason: string;
      revision: number;
    }
  | { type: "material"; batchId: string; material: Material; revision: number }
  | { type: "reviewMaterials"; batchId: string; note: string; revision: number }
  | {
      type: "prepare";
      batchId: string;
      itemId: string;
      evidence: string;
      version: number;
    }
  | { type: "submit"; batchId: string; version: number }
  | {
      type: "decide";
      taskId: string;
      returned: boolean;
      reason: string;
      version: number;
    }
  | {
      type: "arrival";
      batchId: string;
      employeeId: string;
      status: "arrived" | "delayed" | "cancelled";
      date: string;
      note: string;
      expectedDate?: string;
      revision?: number;
    }
  | { type: "finishBatch"; batchId: string }
  | { type: "sendHandover" }
  | {
      type: "reviewHandover";
      itemId: string;
      status: HandoverItem["status"];
      note: string;
      gapOwner: string;
      gapDue: string;
    }
  | { type: "submitHandover" }
  | { type: "confirmHandover"; version: number; acknowledgeGaps: boolean }
  | { type: "message"; ref: string; note: string }
  | { type: "invoice"; value: string }
  | { type: "checkService" }
  | { type: "sendFinance" }
  | { type: "financeResult"; value: string }
  | { type: "finishVendor" };

export class FlowError extends Error {}
function need(
  condition: unknown,
  message = "当前身份、业务状态或版本不允许此操作 / Vai trò, trạng thái hoặc phiên bản không phù hợp",
): asserts condition {
  if (!condition) throw new FlowError(message);
}
export const isDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;
export const canHandle = (role: Role, task?: Task) =>
  !!task &&
  ["hr", "successor"].includes(role) &&
  task.owner === roles[role].name;

// One aggregate update keeps employee facts, original cases and workflow links in sync.
// This is a browser demo guard, NOT a server-side authorization boundary.
export function runFlow(
  state: FlowState,
  role: Role,
  command: FlowCommand,
  at: string,
  recruitment?: RecruitmentState | null,
): FlowState {
  let s = structuredClone(state);
  const c = command;
  const log = (ref: string, zh: string, vi: string, note?: string) =>
    s.events.push({ at, actor: roles[role].name, ref, zh, vi, note });
  const taskById = (id: string) => {
    const task = s.tasks.find((t) => t.id === id);
    need(task);
    return task;
  };
  const batchById = (id: string) => {
    const batch = s.batches.find((b) => b.id === id);
    need(batch);
    return batch;
  };
  if (
    c.type === "createAdmin" ||
    c.type === "saveAdminPlan" ||
    c.type === "submitAdmin" ||
    c.type === "saveAdminResult" ||
    c.type === "waitAdmin" ||
    c.type === "resumeAdmin" ||
    c.type === "finishAdmin"
  ) {
    applyAdmin(s, role, roles[role].name, c, at);
  } else if (c.type === "handoffRecruitment") {
    need(role === "hr" && c.confirmed && !!c.id);
    const token = recruitmentToken(recruitment, c.token.candidateId);
    need(
      token && sameRecruitmentToken(token, c.token),
      "招聘依据已变化或读取失败；请回招聘重新核对 / Căn cứ tuyển dụng đã đổi hoặc không đọc được; kiểm tra lại",
    );
    s.imports ||= [];
    const old = s.imports.find((d) => d.id === c.id);
    const linked = s.imports.filter(
      (d) => d.recruitment?.[0].candidateId === token.candidateId,
    );
    need(
      old ? linked.length === 1 && linked[0] === old : linked.length === 0,
      "候选人已有交接记录，请打开原记录 / Ứng viên đã có đợt chuyển; mở đợt gốc",
    );
    const receipt = { ...token, at, actor: roles[role].name };
    if (old) {
      need(
        old.version === c.version &&
          !!old.recruitment &&
          !old.processedLines.length &&
          !old.batchId &&
          !c.draft,
      );
      need(!sameRecruitmentToken(old.recruitment.at(-1)!, token));
      old.recruitment.push(receipt);
      old.version++;
    } else {
      const d = c.draft;
      need(
        c.version === 0 &&
          d &&
          validImportDraft(d) &&
          !d.recruitment &&
          d.source === recruitmentSource(token.candidateId) &&
          d.rows.length === 1 &&
          JSON.stringify(d.rows) === JSON.stringify(d.originalRows) &&
          !d.audit.length,
      );
      const reviewed = reviewRoster(
        d.rows,
        d.mapping,
        s.employees,
        d.source,
        "2026-12-02",
      );
      need(
        reviewed.length === 1 && !reviewed[0].error && !reviewed[0].duplicate,
        "请补齐六项人工字段并解决身份冲突，不自动关联原档案 / Điền đủ sáu trường và xử lý xung đột; không tự nối hồ sơ",
      );
      const { source, headers, originalRows, rows, mapping, audit } =
        structuredClone(d);
      s.imports.push({
        source,
        headers,
        originalRows,
        rows,
        mapping,
        audit,
        recruitment: [receipt],
        id: c.id,
        version: 1,
        processedLines: [],
      });
    }
    log(
      c.id,
      old ? "HR重新确认招聘交接依据" : "HR接收招聘交接，待原名单审核",
      old
        ? "HR xác nhận lại căn cứ chuyển"
        : "HR nhận chuyển tuyển dụng, chờ kiểm tra danh sách",
      recruitmentSource(token.candidateId),
    );
  } else if (c.type === "saveImport") {
    need(role === "hr" && !!c.id && validImportDraft(c.draft));
    const { source, headers, originalRows, rows, mapping, audit } =
      structuredClone(c.draft);
    const snapshot: ImportDraft = {
      source,
      headers,
      originalRows,
      rows,
      mapping,
      audit,
    };
    s.imports ||= [];
    const old = s.imports.find((d) => d.id === c.id);
    need(
      old
        ? JSON.stringify(old.recruitment) ===
            JSON.stringify(c.draft.recruitment)
        : !c.draft.recruitment,
      "招聘来源只能从原交接入口建立或重新确认 / Chỉ tạo hoặc xác nhận lại nguồn tại tuyển dụng",
    );
    if (old?.recruitment)
      snapshot.recruitment = structuredClone(old.recruitment);
    need(
      old ? old.version === c.version : c.version === 0,
      "导入记录已变化，请重新打开 / Đợt nhập đã thay đổi; mở lại",
    );
    if (old) {
      need(
        old.source === c.draft.source &&
          JSON.stringify(old.headers) === JSON.stringify(c.draft.headers) &&
          JSON.stringify(old.originalRows) ===
            JSON.stringify(c.draft.originalRows) &&
          JSON.stringify(old.mapping) === JSON.stringify(c.draft.mapping),
      );
      need(
        old.processedLines.every(
          (line) =>
            JSON.stringify(old.rows[line - 2]) ===
            JSON.stringify(c.draft.rows[line - 2]),
        ),
        "已处理行不能改写 / Không sửa dòng đã xử lý",
      );
      need(
        JSON.stringify(c.draft.audit.slice(0, old.audit.length)) ===
          JSON.stringify(old.audit),
        "修正历史不能覆盖 / Không ghi đè lịch sử sửa",
      );
      Object.assign(old, snapshot, { version: old.version + 1 });
    } else
      s.imports.push({ ...snapshot, id: c.id, version: 1, processedLines: [] });
    log(
      c.id,
      "保存本浏览器导入审核记录",
      "Lưu đợt kiểm tra nhập trong trình duyệt",
    );
  } else if (c.type === "commitImport") {
    need(role === "hr");
    let record = s.imports?.find((d) => d.id === c.id);
    need(
      record && record.version === c.version,
      "导入版本已变化，请重新打开 / Phiên bản nhập đã thay đổi",
    );
    if (record.recruitment) {
      const receipt = record.recruitment.at(-1)!;
      const token = recruitmentToken(recruitment, receipt.candidateId);
      need(
        token && sameRecruitmentToken(token, receipt),
        "招聘依据已失效或读取失败；保留审核进度，请回招聘由 HR 重新确认交接 / Căn cứ tuyển dụng hết hiệu lực; giữ tiến độ và quay lại HR xác nhận",
      );
      const row = reviewRoster(
        record.rows,
        record.mapping,
        s.employees,
        record.source,
        "2026-12-02",
      )[0];
      need(
        row && !row.error && !row.duplicate,
        "招聘交接不能跳过或自动关联已有员工，请人工解决身份冲突 / Không tự nối nhân viên có sẵn; xử lý xung đột danh tính",
      );
    }
    const candidates = reviewRoster(
      record.rows,
      record.mapping,
      s.employees,
      record.source,
      "2026-12-02",
    ).filter((r) => !record!.processedLines.includes(r.line));
    const valid = candidates.filter((r) => !r.error && !r.duplicate);
    const processed = candidates.filter((r) => !r.error);
    need(
      processed.length > 0,
      "没有可写入或可跳过的记录 / Không có dòng có thể ghi hoặc bỏ qua",
    );
    let batch = record.batchId ? batchById(record.batchId) : undefined;
    if (batch)
      need(
        canHandle(role, taskById(batch.taskId)) &&
          taskById(batch.taskId).status !== "done",
        "原批次已转交或办结，不能追加；请联系当前负责人 / Đợt gốc đã bàn giao hoặc đóng; liên hệ người phụ trách",
      );
    if (batch)
      need(
        s.handover.stage === "draft" ||
          !s.handover.items.some((i) => i.taskId === batch!.taskId),
        "该批次正在交接或已转交，暂不能追加名单 / Đợt đang bàn giao hoặc đã chuyển, không thể thêm danh sách",
      );
    if (valid.length && !batch) {
      s = runFlow(
        s,
        role,
        {
          type: "import",
          employees: valid.map((r) => r.employee),
          source: record.source,
          audit: record.audit.filter((a) =>
            valid.some((r) => r.line === a.line),
          ),
        },
        at,
      );
      record = s.imports!.find((d) => d.id === c.id)!;
      batch = s.batches.at(-1)!;
      record.batchId = batch.id;
      if (record.recruitment) {
        const task = s.tasks.find((t) => t.id === batch!.taskId)!;
        task.zh = `BGOne · ${task.zh}`;
        task.vi = `BGOne · ${task.vi}`;
        const item = s.handover.items.find((i) => i.taskId === task.id);
        if (item) {
          item.zh = `BGOne · ${item.zh}`;
          item.vi = `BGOne · ${item.vi}`;
        }
      }
    } else if (valid.length && batch) {
      s.employees.push(
        ...valid.map((r) => ({
          ...r.employee,
          status: "incoming" as const,
          expectedDate: r.employee.joined,
        })),
      );
      batch.employeeIds.push(...valid.map((r) => r.employee.id));
      batch.audit.push(
        ...record.audit.filter((a) => valid.some((r) => r.line === a.line)),
      );
      batch.revision = (batch.revision || 0) + 1;
      const task = taskById(batch.taskId);
      task.status = "progress";
      task.version++;
      delete task.approvalDecision;
      delete task.decisionVersion;
      task.zh = `${batch.employeeIds.length} 人入职准备 · ${batch.id}`;
      task.vi = `Chuẩn bị ${batch.employeeIds.length} nhân viên · ${batch.id}`;
      task.nextZh = "名单范围新增，重新核对准备并提交审批";
      task.nextVi = "Danh sách tăng; kiểm tra và gửi duyệt lại";
      delete batch.materialReview;
      log(
        batch.id,
        "同批次追加人员，原准备审批失效，需重新提交",
        "Thêm người vào đợt gốc; cần phê duyệt lại",
      );
    }
    record.processedLines.push(...processed.map((r) => r.line));
    record.version++;
    log(
      record.id,
      "导入处理结果",
      "Kết quả xử lý nhập",
      `+${valid.length} / skip ${processed.length - valid.length} / pending ${record.rows.length - record.processedLines.length}`,
    );
  } else if (["reschedule", "material", "reviewMaterials"].includes(c.type)) {
    const cmd = c as Extract<
      FlowCommand,
      { type: "reschedule" | "material" | "reviewMaterials" }
    >;
    const batch = batchById(cmd.batchId);
    const task = taskById(batch.taskId);
    need(canHandle(role, task) && (batch.revision || 0) === cmd.revision);
    if (cmd.type === "reschedule") {
      need(
        ["progress", "returned"].includes(task.status) &&
          batch.employeeIds.includes(cmd.employeeId),
      );
      need(
        !["arrived", "cancelled"].includes(
          batch.arrivals[cmd.employeeId]?.status,
        ),
      );
      need(isDate(cmd.date) && cmd.reason.trim());
      const employee = s.employees.find((e) => e.id === cmd.employeeId)!;
      need(cmd.date > employee.birth);
      employee.adjustedExpectedDate = cmd.date;
      log(
        batch.id,
        "调整预计日期，保留原预计日",
        "Đổi ngày dự kiến, giữ ngày gốc",
        `${employee.id} · ${cmd.date} · ${cmd.reason}`,
      );
    } else if (cmd.type === "material") {
      need(validMaterial(cmd.material) && cmd.material.note.trim());
      batch.materials ||= [];
      const index = batch.materials.findIndex((m) => m.id === cmd.material.id);
      if (task.status === "done") {
        const old = batch.materials[index];
        need(
          old &&
            old.kind === "followup" &&
            old.status === "open" &&
            cmd.material.status === "received" &&
            ["title", "kind", "owner", "due"].every(
              (k) =>
                old[k as keyof Material] === cmd.material[k as keyof Material],
            ),
        );
      }
      if (index < 0) batch.materials.push(structuredClone(cmd.material));
      else batch.materials[index] = structuredClone(cmd.material);
      if (task.status !== "done") delete batch.materialReview;
      log(
        batch.id,
        "更新材料去向与依据",
        "Cập nhật hồ sơ và căn cứ",
        `${cmd.material.title} · ${cmd.material.kind} · ${cmd.material.status} · ${cmd.material.owner} · ${cmd.material.due} · ${cmd.material.note}`,
      );
    } else if (cmd.type === "reviewMaterials") {
      need(task.status !== "done" && cmd.note.trim().length >= 6);
      batch.materialReview = {
        actor: roles[role].name,
        at,
        note: cmd.note.trim(),
      };
      log(
        batch.id,
        "人工确认本批材料要求",
        "Xác nhận thủ công yêu cầu hồ sơ",
        cmd.note.trim(),
      );
    }
    batch.revision = (batch.revision || 0) + 1;
  } else if (c.type === "import") {
    need(role === "hr" && c.employees.length > 0);
    need(new Set(c.employees.map((e) => e.id)).size === c.employees.length);
    need(
      c.employees.every(
        (e) =>
          !s.employees.some((old) => old.id === e.id) &&
          e.id &&
          e.name &&
          isDate(e.birth) &&
          isDate(e.joined) &&
          e.birth < e.joined &&
          e.department in departments &&
          e.job in jobs,
      ),
    );
    let number = s.batches.length + 1;
    while (s.tasks.some((t) => t.id === `HR-B${number}`)) number++;
    const id = `ONB-${String(number).padStart(3, "0")}`;
    const taskId = `HR-B${number}`;
    s.employees.push(
      ...c.employees.map((e) => ({
        ...e,
        status: "incoming" as const,
        expectedDate: e.joined,
        actualStartDate: undefined,
        adjustedExpectedDate: undefined,
      })),
    );
    s.batches.push({
      id,
      taskId,
      source: c.source,
      employeeIds: c.employees.map((e) => e.id),
      audit: c.audit,
      preparation: preparation(),
      arrivals: {},
    });
    s.tasks.push({
      id: taskId,
      zh: `${c.employees.length} 人入职准备 · ${id}`,
      vi: `Chuẩn bị ${c.employees.length} nhân viên · ${id}`,
      owner: roles.hr.name,
      due: c.employees.map((e) => e.joined).sort()[0],
      type: "hr",
      status: "progress",
      version: 1,
      detailZh: "HR 完成准备安排后提交管理层确认；实际到岗另行登记。",
      detailVi:
        "HR hoàn tất kế hoạch rồi gửi quản lý duyệt; ghi nhận nhận việc riêng.",
      nextZh: "补充三项准备依据",
      nextVi: "Bổ sung ba mục chuẩn bị",
      history: [],
    });
    if (s.handover.stage === "draft")
      s.handover.items.push({
        id,
        taskId,
        zh: `${id} 入职批次`,
        vi: `Đợt tiếp nhận ${id}`,
        status: "pending",
        note: "",
        gapOwner: "",
        gapDue: "",
      });
    log(
      id,
      "已建立预计入职档案，不自动转在职",
      "Đã tạo hồ sơ dự kiến, chưa chuyển sang đang làm việc",
      c.source,
    );
  } else if (["prepare", "submit", "arrival", "finishBatch"].includes(c.type)) {
    const cmd = c as Extract<FlowCommand, { batchId: string }>;
    const batch = batchById(cmd.batchId);
    const task = taskById(batch.taskId);
    need(canHandle(role, task));
    if (cmd.type === "prepare") {
      need(
        task.version === cmd.version &&
          ["progress", "returned"].includes(task.status) &&
          task.approvalDecision !== "approved",
      );
      const p = batch.preparation.find((p) => p.id === cmd.itemId);
      need(p && cmd.evidence.trim().length >= 6);
      p.evidence = cmd.evidence.trim();
      task.version++;
      log(batch.id, "更新准备依据", "Cập nhật căn cứ chuẩn bị", p.evidence);
    } else if (cmd.type === "submit") {
      need(
        task.version === cmd.version &&
          ["progress", "returned"].includes(task.status) &&
          task.approvalDecision !== "approved",
      );
      need(
        batch.preparation.every((p) => p.evidence.trim().length >= 6),
        "请先补齐三项具体安排 / Hoàn tất ba mục chuẩn bị",
      );
      task.status = "approval";
      task.version++;
      delete task.approvalDecision;
      delete task.decisionVersion;
      task.nextZh = "等待管理层确认当前准备版本";
      task.nextVi = "Chờ quản lý duyệt phiên bản chuẩn bị hiện tại";
      log(
        batch.id,
        "已提交准备审批",
        "Đã gửi phê duyệt chuẩn bị",
        `v${task.version}`,
      );
    } else if (cmd.type === "arrival") {
      need(
        cmd.status === "cancelled"
          ? ["progress", "returned"].includes(task.status)
          : task.status === "progress" &&
              task.approvalDecision === "approved" &&
              task.decisionVersion === task.version,
      );
      need(
        cmd.revision === undefined || cmd.revision === (batch.revision || 0),
      );
      need(["arrived", "delayed", "cancelled"].includes(cmd.status));
      need(batch.employeeIds.includes(cmd.employeeId) && isDate(cmd.date));
      need(
        cmd.date <= "2026-12-02",
        "不得晚于演练业务日 2026-12-02 / Không được sau ngày diễn tập 2026-12-02",
      );
      need(
        cmd.status === "arrived" || cmd.note.trim(),
        "延期或取消需要原因 / Cần lý do hoãn hoặc hủy",
      );
      need(
        !["arrived", "cancelled"].includes(
          batch.arrivals[cmd.employeeId]?.status,
        ),
      );
      const employee = s.employees.find((e) => e.id === cmd.employeeId);
      need(employee && cmd.date > employee.birth);
      if (cmd.expectedDate) {
        need(
          cmd.status === "delayed" &&
            isDate(cmd.expectedDate) &&
            cmd.expectedDate >= cmd.date,
        );
        employee.adjustedExpectedDate = cmd.expectedDate;
      }
      batch.arrivals[cmd.employeeId] = {
        status: cmd.status,
        date: cmd.date,
        note: cmd.note.trim(),
      };
      if (cmd.status === "arrived") {
        employee.status = "active";
        employee.actualStartDate = cmd.date;
      } else if (cmd.status === "cancelled") {
        employee.status = "cancelled";
      }
      batch.revision = (batch.revision || 0) + 1;
      log(
        batch.id,
        cmd.status === "arrived"
          ? "登记演练到岗"
          : cmd.status === "cancelled"
            ? "取消入职，保留原记录与原因"
            : "登记延期，仍为待入职",
        cmd.status === "arrived"
          ? "Ghi nhận nhận việc diễn tập"
          : cmd.status === "cancelled"
            ? "Hủy nhận việc, giữ hồ sơ và lý do"
            : "Ghi nhận hoãn; vẫn dự kiến",
        `${employee.name} · ${cmd.date} · ${cmd.expectedDate || ""} · ${cmd.note}`,
      );
    } else if (cmd.type === "finishBatch") {
      need(
        task.status === "progress" &&
          task.approvalDecision === "approved" &&
          task.decisionVersion === task.version,
      );
      need(
        batchBlockers(batch, s).length === 0,
        batchBlockers(batch, s)
          .map((i) => i.join(" / "))
          .join("；"),
      );
      task.status = "done";
      task.nextZh = "人员结果与阻断材料已核对；有责有期的后补项继续跟进";
      task.nextVi =
        "Đã kiểm tra kết quả và hồ sơ bắt buộc; tiếp tục bổ sung có người và hạn";
      log(batch.id, "入职批次办结", "Hoàn tất đợt tiếp nhận");
    }
  } else if (c.type === "decide") {
    need(role === "manager");
    const task = taskById(c.taskId);
    const result = decideApproval(task, c.version, c.returned, c.reason);
    need(result);
    if (task.admin) {
      need(validAdminTask(task) && !!task.admin.plan.trim());
      result.admin = { ...task.admin, revision: task.admin.revision + 1 };
      if (!c.returned) {
        result.nextZh = "当前经办按已批准方案登记执行结果，再明确办结";
        result.nextVi =
          "Người phụ trách ghi kết quả theo phương án đã duyệt rồi xác nhận đóng việc";
      }
    }
    s.tasks[s.tasks.indexOf(task)] = result;
    log(
      s.batches.find((b) => b.taskId === task.id)?.id || task.id,
      c.returned ? "管理层退回补充" : "管理层批准，业务继续办理",
      c.returned
        ? "Quản lý trả lại để bổ sung"
        : "Đã phê duyệt; tiếp tục xử lý",
      c.reason || `v${task.version}`,
    );
  } else if (c.type === "sendHandover") {
    need(role === "hr" && s.handover.stage === "draft");
    need(
      !s.imports?.some(
        (d) =>
          d.batchId &&
          d.processedLines.length < d.rows.length &&
          s.handover.items.some(
            (i) =>
              i.taskId === s.batches.find((b) => b.id === d.batchId)?.taskId,
          ),
      ),
      "本包仍有关联名单待审核；请先处理候选再交出，本轮未实现导入审核权限转交 / Còn đợt nhập liên quan chưa xử lý; hoàn tất trước khi bàn giao, chưa hỗ trợ chuyển quyền kiểm tra nhập",
    );
    s.handover.stage = "review";
    s.handover.version++;
    log("HANDOVER", "前任提交岗位交接包", "Người bàn giao gửi gói bàn giao");
  } else if (c.type === "reviewHandover") {
    need(role === "successor" && s.handover.stage === "review");
    const item = s.handover.items.find((i) => i.id === c.itemId);
    need(item && c.status !== "pending");
    if (["gap", "disputed"].includes(c.status))
      need(c.note.trim(), "请说明缺口或异议 / Nêu hồ sơ thiếu hoặc ý kiến");
    if (c.status === "gap")
      need(
        c.gapOwner.trim() && isDate(c.gapDue),
        "缺口需要负责人和期限 / Cần người phụ trách và hạn",
      );
    Object.assign(item, {
      status: c.status,
      note: c.note.trim(),
      gapOwner: c.status === "gap" ? c.gapOwner.trim() : "",
      gapDue: c.status === "gap" ? c.gapDue : "",
    });
    s.handover.version++;
    log(
      "HANDOVER",
      "接任者登记核对结论",
      "Người tiếp nhận ghi kết quả kiểm tra",
      `${item.zh} / ${item.vi} · ${c.status} · ${c.note}`,
    );
  } else if (c.type === "submitHandover") {
    need(
      role === "successor" &&
        s.handover.stage === "review" &&
        s.handover.items.every((i) => ["accepted", "gap"].includes(i.status)),
      "有未核对项或异议，不能提交 / Còn mục chưa kiểm tra hoặc tranh chấp",
    );
    need(
      !s.handover.items.some(
        (i) => i.id === "vendor" && i.status === "accepted",
      ) || !!s.vendor.invoice,
      "发票缺失，服务商事项须登记带缺口接收 / Thiếu hóa đơn: phải ghi nhận tiếp nhận có thiếu sót",
    );
    s.handover.stage = "ready";
    s.handover.version++;
    log("HANDOVER", "接任者提交主管确认", "Đã gửi quản lý xác nhận");
  } else if (c.type === "confirmHandover") {
    need(
      role === "manager" &&
        s.handover.stage === "ready" &&
        s.handover.version === c.version,
    );
    need(
      !s.handover.items.some((i) => i.status === "gap") || c.acknowledgeGaps,
      "请明确确认带缺口转交 / Cần xác nhận chuyển giao có thiếu sót",
    );
    const scope = new Set(
      s.handover.items.map((i) => i.taskId).filter(Boolean),
    );
    for (const task of s.tasks.filter(
      (t) =>
        scope.has(t.id) && t.owner === roles.hr.name && t.status !== "done",
    )) {
      log(
        s.batches.find((b) => b.taskId === task.id)?.id || task.id,
        "原事项责任转交，办理状态保留",
        "Chuyển trách nhiệm việc gốc, giữ trạng thái",
        `${task.owner} → ${roles.successor.name}`,
      );
    }
    s.tasks = s.tasks.map((t) =>
      t.id === "AD-021"
        ? {
            ...t,
            status: "done",
            nextZh: "交接完成；原事项与缺口继续办理",
            nextVi: "Đã bàn giao; tiếp tục việc gốc và hồ sơ thiếu",
            history: [...t.history, "主管确认转交 / Quản lý xác nhận bàn giao"],
          }
        : scope.has(t.id) && t.owner === roles.hr.name && t.status !== "done"
          ? {
              ...t,
              ...(t.admin
                ? { admin: { ...t.admin, revision: t.admin.revision + 1 } }
                : {}),
              owner: roles.successor.name,
              history: [
                ...t.history,
                `责任转交 / Chuyển trách nhiệm · ${roles.hr.name} → ${roles.successor.name}`,
              ],
            }
          : t,
    );
    s.handover.stage = "confirmed";
    s.handover.version++;
    log(
      "HANDOVER",
      "主管确认转交；原业务与缺口继续",
      "Quản lý xác nhận; việc gốc và hồ sơ thiếu tiếp tục",
    );
  } else if (c.type === "message") {
    need(["hr", "successor", "manager"].includes(role) && c.note.trim());
    log(
      c.ref,
      "业务留言 · 原文未自动翻译",
      "Trao đổi · Chưa tự động dịch",
      c.note.trim(),
    );
  } else {
    const task = taskById("AD-018");
    need(canHandle(role, task) && task.status !== "done");
    if (c.type === "invoice") {
      need(!s.vendor.sent && c.value.trim().length >= 6);
      s.vendor.invoice = c.value.trim();
      s.vendor.checked = false;
      task.status = "progress";
      log(
        "AD-018",
        "人工登记发票依据，未上传真实附件",
        "Ghi căn cứ hóa đơn thủ công; chưa tải tệp thật",
        c.value,
      );
    } else if (c.type === "checkService") {
      need(s.vendor.invoice && !s.vendor.checked);
      s.vendor.checked = true;
      log(
        "AD-018",
        "核对服务记录与发票",
        "Đối chiếu biên bản dịch vụ và hóa đơn",
      );
    } else if (c.type === "sendFinance") {
      need(s.vendor.invoice && s.vendor.checked && !s.vendor.sent);
      s.vendor.sent = true;
      task.status = "waiting";
      log(
        "AD-018",
        "登记已交财务；未发送外部系统",
        "Ghi nhận chuyển kế toán; chưa gửi hệ thống ngoài",
      );
    } else if (c.type === "financeResult") {
      need(s.vendor.sent && !s.vendor.financeRef && c.value.trim().length >= 6);
      s.vendor.financeRef = c.value.trim();
      task.status = "progress";
      log(
        "AD-018",
        "人工登记财务确认，非支付指令",
        "Ghi xác nhận kế toán thủ công, không phải lệnh thanh toán",
        c.value,
      );
    } else if (c.type === "finishVendor") {
      need(
        s.vendor.invoice &&
          s.vendor.checked &&
          s.vendor.sent &&
          s.vendor.financeRef,
      );
      task.status = "done";
      task.nextZh = "已按人工登记的材料和财务确认办结";
      task.nextVi = "Hoàn tất theo hồ sơ và xác nhận kế toán ghi thủ công";
      const gap = s.handover.items.find(
        (i) => i.id === "vendor" && i.status === "gap",
      );
      if (gap) {
        gap.resolved = true;
        log(
          "HANDOVER",
          "服务商缺口已补齐并办结；接收时的缺口记录保留",
          "Đã bổ sung và hoàn tất; giữ thiếu sót tại thời điểm tiếp nhận",
        );
      }
      log(
        "AD-018",
        "原事项办结；交接历史保留",
        "Hoàn tất việc gốc; giữ lịch sử bàn giao",
      );
    }
  }
  return s;
}

export function validFlow(value: unknown): value is FlowState {
  if (!value || typeof value !== "object") return false;
  const s = value as FlowState;
  return (
    s.schema === 1 &&
    Array.isArray(s.employees) &&
    Array.isArray(s.tasks) &&
    Array.isArray(s.batches) &&
    Array.isArray(s.events) &&
    s.tasks.every(
      (t) =>
        t &&
        validAdminTask(t) &&
        (!t.admin ||
          (s.tasks.filter((other) => other && other.id === t.id).length === 1 &&
            [roles.hr.name, roles.successor.name].includes(t.owner) &&
            !s.batches.some((b) => b && b.taskId === t.id))),
    ) &&
    s.employees.every(
      (e) =>
        e &&
        ["active", "incoming", "cancelled"].includes(e.status) &&
        [e.expectedDate, e.adjustedExpectedDate, e.actualStartDate].every(
          (d) => d === undefined || validDay(d),
        ),
    ) &&
    (s.imports === undefined ||
      (Array.isArray(s.imports) &&
        s.imports.every(
          (d) =>
            validSavedImport(d) &&
            (!d.recruitment ||
              (!d.processedLines.length
                ? !d.batchId
                : d.processedLines.length === 1 &&
                  !!d.batchId &&
                  s.batches.some(
                    (b) =>
                      b &&
                      b.id === d.batchId &&
                      b.source === d.source &&
                      Array.isArray(b.employeeIds) &&
                      b.employeeIds.length === 1 &&
                      b.employeeIds[0] ===
                        (d.rows[0][d.mapping.id] || "").trim() &&
                      s.employees.some(
                        (e) =>
                          e &&
                          e.id === b.employeeIds[0] &&
                          e.source === `${d.source} · 2`,
                      ),
                  ))) &&
            (!d.batchId || s.batches.some((b) => b && b.id === d.batchId)),
        ) &&
        new Set(s.imports.map((d) => d.id)).size === s.imports.length)) &&
    (!s.imports ||
      new Set(
        s.imports
          .filter((d) => d.recruitment)
          .map((d) => d.recruitment![0].candidateId),
      ).size === s.imports.filter((d) => d.recruitment).length) &&
    !!s.vendor &&
    typeof s.vendor.invoice === "string" &&
    typeof s.vendor.financeRef === "string" &&
    typeof s.vendor.checked === "boolean" &&
    typeof s.vendor.sent === "boolean" &&
    !!s.handover &&
    Array.isArray(s.handover.items) &&
    Number.isInteger(s.handover.version) &&
    s.handover.items.every(
      (i) =>
        i &&
        ["id", "zh", "vi", "note", "gapOwner", "gapDue"].every(
          (k) => typeof i[k as keyof HandoverItem] === "string",
        ) &&
        ["pending", "accepted", "gap", "disputed"].includes(i.status),
    ) &&
    s.events.every(
      (e) =>
        e &&
        ["at", "actor", "ref", "zh", "vi"].every(
          (k) => typeof e[k as keyof FlowEvent] === "string",
        ),
    ) &&
    ["draft", "review", "ready", "confirmed"].includes(s.handover.stage) &&
    s.batches.every(
      (b) =>
        !!b &&
        typeof b.id === "string" &&
        typeof b.source === "string" &&
        s.tasks.some((t) => t && t.id === b.taskId) &&
        Array.isArray(b.employeeIds) &&
        b.employeeIds.every((id) =>
          s.employees.some((e) => e && e.id === id),
        ) &&
        Array.isArray(b.preparation) &&
        b.preparation.every(
          (p) =>
            p &&
            [p.id, p.zh, p.vi, p.evidence].every((v) => typeof v === "string"),
        ) &&
        Array.isArray(b.audit) &&
        (b.revision === undefined ||
          (Number.isInteger(b.revision) && b.revision >= 0)) &&
        (b.materials === undefined ||
          (Array.isArray(b.materials) &&
            b.materials.every(validMaterial) &&
            new Set(b.materials.map((m) => m.id)).size ===
              b.materials.length)) &&
        (b.materialReview === undefined ||
          (!!b.materialReview &&
            [
              b.materialReview.actor,
              b.materialReview.at,
              b.materialReview.note,
            ].every((v) => typeof v === "string"))) &&
        b.audit.every(
          (a) =>
            a &&
            Number.isInteger(a.line) &&
            [a.field, a.before, a.after, a.reason].every(
              (v) => typeof v === "string",
            ),
        ) &&
        !!b.arrivals &&
        typeof b.arrivals === "object" &&
        Object.entries(b.arrivals).every(
          ([id, a]) =>
            b.employeeIds.includes(id) &&
            a &&
            ["arrived", "delayed", "cancelled"].includes(a.status) &&
            isDate(a.date) &&
            typeof a.note === "string" &&
            (a.status !== "cancelled" || !!a.note.trim()),
        ),
    )
  );
}
