import {
  materialKinds,
  type MaterialArchive,
  type MaterialState,
} from "./employeeMaterials";
import type { Role } from "./workflow";

// Consume only the controller's authorized projection, never a filtered list.
export function previewMaterialWithdrawal(
  role: Role,
  status: "ready" | "loading" | "blocked",
  busy: boolean,
  archives: readonly MaterialArchive[],
  withdrawals: MaterialState["withdrawals"],
  selectedId: string,
) {
  if (role !== "hr" || status !== "ready" || busy || !selectedId) return null;
  const unavailable = { available: false as const };
  if (new Set(archives.map((a) => a.id)).size !== archives.length)
    return unavailable;
  const target = archives.find((a) => a.id === selectedId);
  if (
    !target ||
    !target.employee.id ||
    !Object.hasOwn(materialKinds, target.kind) ||
    typeof target.shareOwn !== "boolean" ||
    !target.at ||
    Number.isNaN(Date.parse(target.at))
  )
    return unavailable;
  if (withdrawals.some((w) => w.archiveId === target.id)) return null;
  const successors = archives.filter((a) => a.supersedes === target.id);
  const successor = successors[0];
  if (
    successors.length > 1 ||
    (successor &&
      (successor.id === target.id ||
        successor.employee.id !== target.employee.id ||
        successor.kind !== target.kind))
  )
    return unavailable;
  return {
    available: true as const,
    target: {
      id: target.id,
      employeeId: target.employee.id,
      kind: target.kind,
      at: target.at,
      shareOwn: target.shareOwn,
      status: successor ? ("historical" as const) : ("current" as const),
    },
    successor: successor
      ? {
          id: successor.id,
          withdrawn: withdrawals.some((w) => w.archiveId === successor.id),
        }
      : null,
  };
}
