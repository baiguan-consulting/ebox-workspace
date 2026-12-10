import { validAdminTask } from "./adminFlow";
import { canHandle, roles, type FlowState, type Role } from "./workflow";
import type { ServiceAdapter, ServiceFrame } from "./serviceTask";

export type AdminPlanDraft = {
  scope: string;
  steps: string;
  basis: string;
};
export type AdminPlanInput = AdminPlanDraft & {
  id: string;
  revision: number;
  request: string;
  due: string;
};
export const emptyAdminPlanDraft = (): AdminPlanDraft => ({
  scope: "",
  steps: "",
  basis: "",
});

export function adminPlanFrame(
  flow: FlowState,
  role: Role,
  ready: boolean,
  workspace: string,
  id: string,
  plan: string,
  draft: AdminPlanDraft,
): ServiceFrame<AdminPlanInput> | null {
  if (!ready || !workspace || !["hr", "successor"].includes(role)) return null;
  const tasks = flow.tasks.filter((t) => t.id === id);
  if (tasks.length !== 1) return null;
  const task = tasks[0];
  if (
    !task.admin ||
    !validAdminTask(task) ||
    !canHandle(role, task) ||
    !["progress", "returned"].includes(task.status) ||
    (task.approvalDecision === "approved" &&
      task.decisionVersion === task.version)
  )
    return null;
  // A1 responsibility is independent of P1 directory access; never send employees/history.
  return {
    actor: `${role}:${roles[role].name}`,
    workspace,
    object: { kind: "admin", id },
    sourceVersion: JSON.stringify([
      task.version,
      task.admin.revision,
      task.admin.kind,
      task.admin.request,
      task.due,
      task.admin.plan,
      task.status,
      task.approvalDecision,
      plan,
    ]),
    permissionVersion: JSON.stringify([
      role,
      task.owner,
      flow.handover.version,
      flow.handover.stage,
    ]),
    input: {
      id,
      revision: task.admin.revision,
      request: task.admin.request,
      due: task.due,
      scope: draft.scope,
      steps: draft.steps,
      basis: draft.basis,
    },
  };
}

export const adminPlanAdapter: ServiceAdapter<AdminPlanInput> = {
  goal: "admin-plan",
  version: "C1-ADMIN-PLAN-1",
  mode: "local-rules",
  objectKinds: ["admin"],
  validate(input) {
    if ([input.scope, input.steps, input.basis].some((s) => !s.trim()))
      return "missing-input";
    if ([input.scope, input.steps, input.basis].some((s) => s.length > 1000))
      return "input-too-long";
    return null;
  },
  process(input) {
    const ref = `${input.id}@${input.revision}`;
    return {
      text: [
        `C1-ADMIN-PLAN-1 | ${ref} | local-rules`,
        `范围 / Phạm vi: ${input.scope.trim()}`,
        `步骤 / Các bước: ${input.steps.trim()}`,
        `人工依据 / Căn cứ thủ công: ${input.basis.trim()}`,
        `原申请 / Đề nghị gốc: ${ref}; ${input.due}`,
        "待原业务独立保存与审批；不代表已执行、已发送或已付款。 / Cần lưu và duyệt riêng; chưa thực hiện, gửi hay thanh toán.",
      ].join("\n"),
      evidence: [
        { ref, field: "request", value: input.request },
        { ref, field: "due", value: input.due },
        { ref: "manual-input", field: "basis", value: input.basis },
      ],
    };
  },
};

// Explicit capability selection only. Unknown goals never fall back to a service.
export const serviceCapabilities = Object.freeze({
  "admin-plan": Object.freeze(adminPlanAdapter),
});
