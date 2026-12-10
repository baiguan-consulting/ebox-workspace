import type { FlowState, Role } from "./workflow";
import type { MaterialArchive, MaterialState } from "./employeeMaterials";

export type MaterialReviewDestination =
  | { kind: "batch"; employeeId: string; batchId: string }
  | { kind: "employee"; employeeId: string }
  | {
      kind: "archive";
      employeeId: string;
      batchId: string;
      archiveId: string;
    };
export type MaterialReviewTarget = MaterialReviewDestination & {
  request: number;
};

// Navigation uses confirmed IDs only; free-text B2 requirements are not evidence links.
export function relatedMaterialBatches(flow: FlowState, employeeId: string) {
  if (!flow.employees.some((e) => e.id === employeeId)) return [];
  return flow.batches.filter((b) => b.employeeIds.includes(employeeId));
}

export function currentArchiveReference(
  archive: MaterialArchive,
  records: MaterialArchive[],
  withdrawals: MaterialState["withdrawals"],
) {
  if (
    !records.some((a) => a.id === archive.id) ||
    withdrawals.some((w) => w.archiveId === archive.id) ||
    records.some((a) => a.supersedes === archive.id)
  )
    return null;
  return `${archive.id} | ${archive.employee.id} | ${archive.kind} | ${archive.at}`;
}

export function canOpenMaterialReview(
  role: Role,
  flow: FlowState,
  target: MaterialReviewDestination,
  readFailed = false,
) {
  if (
    readFailed ||
    role !== "hr" ||
    !flow.employees.some((e) => e.id === target.employeeId)
  )
    return false;
  if (target.kind === "employee") return true;
  if (target.kind === "archive") {
    const batches = flow.batches.filter((b) => b.id === target.batchId);
    return (
      typeof target.archiveId === "string" &&
      !!target.archiveId &&
      target.archiveId.length <= 160 &&
      target.archiveId.trim() === target.archiveId &&
      flow.employees.filter((e) => e.id === target.employeeId).length === 1 &&
      batches.length === 1 &&
      new Set(batches[0].employeeIds).size === batches[0].employeeIds.length &&
      batches[0].employeeIds.includes(target.employeeId) &&
      flow.tasks.filter((t) => t.id === batches[0].taskId).length === 1
    );
  }
  const batch = relatedMaterialBatches(flow, target.employeeId).find(
    (b) => b.id === target.batchId,
  );
  return !!batch && flow.tasks.some((t) => t.id === batch.taskId);
}

export function requestMaterialReview(
  role: Role,
  flow: FlowState,
  target: MaterialReviewDestination,
  readFailed: boolean,
  confirmLeave: () => boolean,
  apply: (target: MaterialReviewDestination) => void,
) {
  if (!canOpenMaterialReview(role, flow, target, readFailed) || !confirmLeave())
    return false;
  apply(target);
  return true;
}
