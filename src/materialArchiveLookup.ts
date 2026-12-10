import type {
  MaterialArchive,
  MaterialKind,
  MaterialState,
} from "./employeeMaterials";
import type { Role } from "./workflow";

export const archiveStatuses = {
  current: ["当前归档", "Bản hiện tại"],
  historical: ["历史版本", "Bản cũ"],
  withdrawn: ["已撤回", "Đã rút"],
} as const;
export type ArchiveStatus = keyof typeof archiveStatuses;
export type ArchiveFilters = {
  query: string;
  kind: MaterialKind | "all";
  status: ArchiveStatus | "all";
};
export const emptyArchiveFilters = (): ArchiveFilters => ({
  query: "",
  kind: "all",
  status: "all",
});
const normalize = (text: string) => text.trim().normalize("NFC").toLowerCase();

// Input must already be the original controller's authorized projection.
export function lookupMaterialArchives(
  role: Role,
  readStatus: "ready" | "loading" | "blocked",
  archives: readonly MaterialArchive[],
  withdrawals: MaterialState["withdrawals"],
  employeeId: string,
  filters: ArchiveFilters,
) {
  if (role !== "hr" || readStatus !== "ready") return null;
  const replaced = new Set(archives.map((a) => a.supersedes).filter(Boolean));
  const withdrawn = new Set(withdrawals.map((w) => w.archiveId));
  // Resolve lifecycle before filtering; a withdrawn successor never restores its predecessor.
  const rows = archives
    .filter((a) => !employeeId || a.employee.id === employeeId)
    .map((archive) => ({
      archive,
      status: (withdrawn.has(archive.id)
        ? "withdrawn"
        : replaced.has(archive.id)
          ? "historical"
          : "current") as ArchiveStatus,
    }));
  const query = normalize(filters.query);
  const matches = rows.filter(
    ({ archive: a, status }) =>
      filters.query.length <= 120 &&
      (filters.kind === "all" || filters.kind === a.kind) &&
      (filters.status === "all" || filters.status === status) &&
      (!query ||
        [a.source.name, a.id, a.employee.id, a.employee.name].some((value) =>
          normalize(value).includes(query),
        )),
  );
  return { total: rows.length, matches };
}
