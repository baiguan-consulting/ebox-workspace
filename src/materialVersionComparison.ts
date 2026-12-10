import {
  materialFields,
  type MaterialArchive,
  type MaterialField,
  type MaterialState,
} from "./employeeMaterials";
import type { ArchiveStatus } from "./materialArchiveLookup";
import type { Role } from "./workflow";

// Consume only the original controller's authorized archives, before UI filtering.
export function compareMaterialVersions(
  role: Role,
  status: "ready" | "loading" | "blocked",
  archives: readonly MaterialArchive[],
  withdrawals: MaterialState["withdrawals"],
  archiveId: string,
) {
  if (role !== "hr" || status !== "ready") return null;
  const matches = archives.filter((a) => a.id === archiveId);
  if (matches.length !== 1) return null;
  const selected = matches[0];
  const metadata = (a: MaterialArchive) => ({
    id: a.id,
    at: a.at,
    status: (withdrawals.some((w) => w.archiveId === a.id)
      ? "withdrawn"
      : archives.some((n) => n.supersedes === a.id)
        ? "historical"
        : "current") as ArchiveStatus,
  });
  const candidates = archives.filter((a) => a.id === selected.supersedes);
  const previous = candidates.length === 1 ? candidates[0] : undefined;
  const baseline =
    previous &&
    previous.id !== selected.id &&
    previous.employee.id === selected.employee.id &&
    previous.kind === selected.kind
      ? previous
      : undefined;
  return {
    selected: metadata(selected),
    baseline: baseline ? metadata(baseline) : null,
    noBaseline: baseline
      ? null
      : selected.supersedes
        ? ("unavailable" as const)
        : ("independent" as const),
    changes: baseline
      ? (Object.keys(materialFields) as MaterialField[]).flatMap((field) => {
          const before = baseline.proposed[field],
            after = selected.proposed[field];
          return before === after ? [] : [{ field, before, after }];
        })
      : [],
    source: baseline
      ? {
          textChanged: baseline.source.text !== selected.source.text,
          nameChanged: baseline.source.name !== selected.source.name,
          formatChanged: baseline.source.format !== selected.source.format,
        }
      : null,
    sharing: baseline
      ? { before: baseline.shareOwn, after: selected.shareOwn }
      : null,
  };
}
