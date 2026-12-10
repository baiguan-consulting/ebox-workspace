import {
  matchMaterial,
  type EmployeeSnapshot,
  type MaterialArchive,
  type MaterialSource,
  type MaterialState,
} from "./employeeMaterials";
import type { ArchiveStatus } from "./materialArchiveLookup";
import type { Role } from "./workflow";

// Match the existing archiveMaterial duplicate rule, not filenames or semantic similarity.
const comparableText = (text: string) => text.replace(/\r\n/g, "\n").trim();

export function findSameMaterialText(
  role: Role,
  status: "ready" | "loading" | "blocked",
  busy: boolean,
  archives: readonly MaterialArchive[],
  withdrawals: MaterialState["withdrawals"],
  employee?: EmployeeSnapshot,
  source?: MaterialSource,
) {
  if (role !== "hr" || status !== "ready" || busy || !employee || !source)
    return null;
  try {
    matchMaterial(source, employee);
  } catch {
    return null;
  }
  if (new Set(archives.map((a) => a.id)).size !== archives.length) return null;
  const text = comparableText(source.text);
  const replaced = new Set(archives.map((a) => a.supersedes).filter(Boolean));
  const withdrawn = new Set(withdrawals.map((w) => w.archiveId));
  // Lifecycle is resolved from the full authorized set, never the visible list filters.
  return archives.flatMap((a) =>
    a.employee.id === employee.id && comparableText(a.source.text) === text
      ? [
          {
            id: a.id,
            kind: a.kind,
            status: (withdrawn.has(a.id)
              ? "withdrawn"
              : replaced.has(a.id)
                ? "historical"
                : "current") as ArchiveStatus,
          },
        ]
      : [],
  );
}
