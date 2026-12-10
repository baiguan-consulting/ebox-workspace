import {
  matchMaterial,
  materialFields,
  type ArchiveInput,
  type EmployeeSnapshot,
  type MaterialArchive,
  type MaterialField,
  type MaterialState,
} from "./employeeMaterials";
import type { Role } from "./workflow";

export type MaterialRevisionInput = Pick<
  ArchiveInput,
  "source" | "kind" | "proposed" | "shareOwn" | "supersedes"
>;

// Preview the explicitly selected predecessor; never infer a target or saving eligibility.
export function previewMaterialRevision(
  role: Role,
  status: "ready" | "loading" | "blocked",
  busy: boolean,
  archives: readonly MaterialArchive[],
  withdrawals: MaterialState["withdrawals"],
  employee?: EmployeeSnapshot,
  input?: MaterialRevisionInput,
) {
  if (
    role !== "hr" ||
    status !== "ready" ||
    busy ||
    !employee ||
    !input?.supersedes
  )
    return null;
  try {
    matchMaterial(input.source, employee);
  } catch {
    return null;
  }
  const unavailable = { available: false as const };
  if (new Set(archives.map((a) => a.id)).size !== archives.length)
    return unavailable;
  const target = archives.find((a) => a.id === input.supersedes);
  if (
    !target ||
    target.employee.id !== employee.id ||
    target.kind !== input.kind ||
    archives.some((a) => a.supersedes === target.id)
  )
    return unavailable;
  return {
    available: true as const,
    target: {
      id: target.id,
      withdrawn: withdrawals.some((w) => w.archiveId === target.id),
    },
    changes: (Object.keys(materialFields) as MaterialField[]).flatMap(
      (field) => {
        const before = target.proposed[field],
          after = input.proposed[field];
        return before === after ? [] : [{ field, before, after }];
      },
    ),
    sharing: { before: target.shareOwn, after: input.shareOwn },
    sourceTextChanged: target.source.text !== input.source.text,
  };
}
