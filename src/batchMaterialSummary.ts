import {
  materialKinds,
  type MaterialArchive,
  type MaterialKind,
  type MaterialState,
} from "./employeeMaterials";
import { currentArchiveReference } from "./materialBridge";
import type { FlowState, Role } from "./workflow";

export type MaterialOverviewReader = {
  status: "ready" | "loading" | "blocked";
  archives: readonly MaterialArchive[];
  withdrawals: MaterialState["withdrawals"];
};

// Count only original authorized records; a current archive is not B2 material evidence.
export function summarizeBatchMaterials(
  role: Role,
  flow: FlowState,
  flowReadFailed: boolean | undefined,
  reader: MaterialOverviewReader | null,
  batchId: string,
) {
  if (
    role !== "hr" ||
    flowReadFailed !== false ||
    !reader ||
    reader.status !== "ready"
  )
    return null;
  const batches = flow.batches.filter((b) => b.id === batchId);
  if (batches.length !== 1) return null;
  const batch = batches[0];
  if (
    flow.tasks.filter((t) => t.id === batch.taskId).length !== 1 ||
    new Set(batch.employeeIds).size !== batch.employeeIds.length
  )
    return null;
  const records = [...reader.archives];
  const current = records.filter(
    (a) =>
      records.filter((r) => r.id === a.id).length === 1 &&
      currentArchiveReference(a, records, reader.withdrawals) !== null,
  );
  const employees = batch.employeeIds.map((employeeId) => {
    const available =
      flow.employees.filter((e) => e.id === employeeId).length === 1;
    const archives = available
      ? current
          .filter((a) => a.employee.id === employeeId)
          .map((a) => ({ id: a.id, kind: a.kind, at: a.at }))
      : [];
    return {
      employeeId,
      available,
      archives,
      counts: available
        ? (Object.fromEntries(
            (Object.keys(materialKinds) as MaterialKind[]).map((kind) => [
              kind,
              archives.filter((a) => a.kind === kind).length,
            ]),
          ) as Record<MaterialKind, number>)
        : null,
    };
  });
  return {
    batchId: batch.id,
    employees,
    total: employees.reduce((sum, e) => sum + e.archives.length, 0),
  };
}
