import type { Task } from "./data";

export function decideApproval(
  task: Task,
  expectedVersion: number,
  returned: boolean,
  reason = "",
): Task | null {
  if (
    task.status !== "approval" ||
    task.version !== expectedVersion ||
    (returned && !reason.trim())
  )
    return null;
  return {
    ...task,
    status: returned ? "returned" : "progress",
    approvalDecision: returned ? "returned" : "approved",
    decisionVersion: expectedVersion,
    nextZh: returned
      ? `负责人补充并重新提交：${reason.trim()}`
      : task.id === "HR-026"
        ? "HR 核验实际到岗与材料，登记后续办理结果。"
        : "内容负责人按已确认版本办理，完成后提交结果。",
    nextVi: returned
      ? `Bổ sung và gửi lại: ${reason.trim()}`
      : task.id === "HR-026"
        ? "HR xác minh nhận việc và hồ sơ, ghi nhận kết quả xử lý."
        : "Người phụ trách xử lý theo phiên bản đã xác nhận và nộp kết quả.",
    history: [
      ...task.history,
      returned
        ? `退回 / Trả lại · v${expectedVersion} · ${reason.trim()}`
        : `审批通过 / Đã phê duyệt · v${expectedVersion} · 业务继续办理 / Tiếp tục xử lý`,
    ],
  };
}

export function transferResponsibility(
  tasks: Task[],
  newOwner: string,
): Task[] {
  return tasks.map((task) => {
    if (task.id === "AD-021" && task.status !== "done")
      return {
        ...task,
        status: "done",
        nextZh: "交接已完成，资料缺口由接任者继续跟踪。",
        nextVi:
          "Đã hoàn thành bàn giao; người tiếp nhận tiếp tục theo dõi hồ sơ thiếu.",
        history: [...task.history, "交接确认 / Xác nhận bàn giao"],
      };
    if (!["AD-018", "HR-026"].includes(task.id) || task.owner === newOwner)
      return task;
    return {
      ...task,
      owner: newOwner,
      history: [
        ...task.history,
        `责任转交 / Chuyển trách nhiệm · ${task.owner} → ${newOwner} · 原办理状态保留 / Giữ trạng thái xử lý`,
      ],
    };
  });
}
