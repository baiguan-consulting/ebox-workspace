import {
  summarizeBatchMaterials,
  type MaterialOverviewReader,
} from "./batchMaterialSummary";
import type { MaterialReviewTarget } from "./materialBridge";
import type { FlowState, Role } from "./workflow";

type ArchiveReader = MaterialOverviewReader & { busy?: boolean };
const validId = (id: unknown): id is string =>
  typeof id === "string" && !!id && id.length <= 160 && id.trim() === id;

// The batch overview is provenance, not permission to open an arbitrary archive.
export function resolveBatchArchive(
  role: Role,
  flow: FlowState,
  readFailed: boolean | undefined,
  reader: ArchiveReader | null,
  batchId: string,
  employeeId: string,
  archiveId: string,
) {
  if (
    !reader ||
    reader.busy ||
    ![batchId, employeeId, archiveId].every(validId)
  )
    return null;
  return (
    summarizeBatchMaterials(role, flow, readFailed, reader, batchId)
      ?.employees.find((e) => e.employeeId === employeeId)
      ?.archives.find((a) => a.id === archiveId) ?? null
  );
}

export function resolveBatchArchiveRequest(
  role: Role,
  flow: FlowState,
  readFailed: boolean | undefined,
  reader: ArchiveReader | null,
  employeeId: string | undefined,
  target: MaterialReviewTarget | undefined,
) {
  if (
    target?.kind !== "archive" ||
    target.employeeId !== employeeId ||
    !Number.isSafeInteger(target.request) ||
    target.request < 1
  )
    return null;
  return resolveBatchArchive(
    role,
    flow,
    readFailed,
    reader,
    target.batchId,
    target.employeeId,
    target.archiveId,
  );
}
