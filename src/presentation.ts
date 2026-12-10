import type { Page, Task } from "./data";
import type { FlowState, HandoverItem, Role } from "./workflow";
import { roles } from "./workflow";

export type QueueEntry = {
  id: string;
  zh: string;
  vi: string;
  nextZh: string;
  nextVi: string;
  owner: string;
  due: string;
  version: number;
  status: Task["status"];
  type: string;
};

// The summary and the destination list deliberately use the same collection.
export function workQueue(flow: FlowState, role: Role): QueueEntry[] {
  if (role === "employee") return [];
  const entries: QueueEntry[] = flow.tasks
    .filter(
      (task) =>
        task.id !== "AD-021" &&
        (role === "manager"
          ? task.status === "approval"
          : task.owner === roles[role].name && task.status !== "done"),
    )
    .map((task) =>
      task.id === "AD-018"
        ? {
            ...task,
            nextZh: vendorProgress(flow)[0],
            nextVi: vendorProgress(flow)[1],
          }
        : task,
    );
  const stage = flow.handover.stage;
  if (stage !== "confirmed" && (role !== "manager" || stage === "ready")) {
    entries.push({
      id: "AD-021",
      type: "handover",
      version: flow.handover.version,
      zh: "行政人事岗位接管",
      vi: "Tiếp nhận vị trí hành chính nhân sự",
      nextZh:
        stage === "draft"
          ? role === "hr"
            ? "核对范围并提交给接任者"
            : "等待前任交出明确范围"
          : stage === "review"
            ? "逐项核对背景、缺口和下一步"
            : "主管核对范围与缺口后确认责任生效",
      nextVi:
        stage === "draft"
          ? role === "hr"
            ? "Kiểm tra phạm vi và gửi cho người tiếp nhận"
            : "Chờ người bàn giao gửi phạm vi"
          : stage === "review"
            ? "Kiểm tra bối cảnh, thiếu sót và bước tiếp theo"
            : "Quản lý kiểm tra phạm vi, thiếu sót và xác nhận trách nhiệm",
      owner:
        roles[
          stage === "draft"
            ? "hr"
            : stage === "review"
              ? "successor"
              : "manager"
        ].name,
      due: flow.tasks.find((t) => t.id === "AD-021")?.due || "",
      status:
        stage === "ready"
          ? "approval"
          : stage === "draft"
            ? "waiting"
            : "progress",
    });
  }
  return entries.sort(
    (a, b) =>
      (a.due || "9999").localeCompare(b.due || "9999") ||
      a.id.localeCompare(b.id),
  );
}

export function taskTarget(
  flow: FlowState,
  id: string,
): { page: Page; batchId?: string } | null {
  const batch = flow.batches.find((b) => b.taskId === id);
  if (batch) return { page: "onboarding", batchId: batch.id };
  if (id === "AD-018" && flow.tasks.some((t) => t.id === id))
    return { page: "vendor" };
  if (id === "AD-021") return { page: "handover" };
  return null;
}

export function handoverTarget(
  flow: FlowState,
  item: HandoverItem,
): { page: Page; batchId?: string } | null {
  if (item.taskId) return taskTarget(flow, item.taskId);
  return ["calendar", "recruiting"].includes(item.id)
    ? { page: "knowledge" }
    : null;
}

export type ReviewGroup = "valid" | "duplicate" | "conflict" | "issue";
export function reviewGroup(row: {
  error: string;
  duplicate: boolean;
}): ReviewGroup {
  if (row.error)
    return ["conflict", "sameName", "repeated"].includes(row.error)
      ? "conflict"
      : "issue";
  return row.duplicate ? "duplicate" : "valid";
}

export function vendorProgress(flow: FlowState): [string, string] {
  if (flow.tasks.find((t) => t.id === "AD-018")?.status === "done")
    return [
      "已按人工记录的依据办结；不代表本系统执行付款",
      "Hoàn tất theo căn cứ ghi thủ công; hệ thống không thực hiện thanh toán",
    ];
  if (flow.vendor.financeRef)
    return [
      "已登记人工财务确认，等待经办人核对办结",
      "Đã ghi xác nhận kế toán thủ công, chờ đối chiếu để hoàn tất",
    ];
  if (flow.vendor.sent)
    return [
      "已登记交财务，等待人工财务确认",
      "Đã ghi chuyển kế toán, chờ xác nhận thủ công",
    ];
  if (flow.vendor.checked)
    return [
      "服务记录与发票已核对，下一步登记交财务",
      "Đã đối chiếu biên bản và hóa đơn, tiếp theo ghi chuyển kế toán",
    ];
  if (flow.vendor.invoice)
    return [
      "发票依据已登记，下一步核对服务记录",
      "Đã ghi căn cứ hóa đơn, tiếp theo đối chiếu biên bản",
    ];
  return [
    "已收服务记录，尚缺发票，下一步联系服务商补件",
    "Đã có biên bản, còn thiếu hóa đơn; liên hệ nhà cung cấp bổ sung",
  ];
}
