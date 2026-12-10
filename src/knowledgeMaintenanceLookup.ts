import { canMaintain, type Category, type Revision } from "./knowledge";
import type { Role } from "./workflow";

export type MaintenanceFilters = {
  query: string;
  category: Category | "all" | "unclassified";
};
export const emptyMaintenanceFilters = (): MaintenanceFilters => ({
  query: "",
  category: "all",
});
const normalize = (text: string) => text.trim().normalize("NFC").toLowerCase();

// The caller supplies only authorized revisions within the original stage filter.
export function lookupMaintenanceVersions(
  role: Role,
  status: "ready" | "loading" | "blocked",
  versions: readonly Revision[],
  filters: MaintenanceFilters,
) {
  if (!canMaintain(role) || status !== "ready") return null;
  const query = normalize(filters.query);
  const invalidQuery = filters.query.length > 120;
  return {
    total: versions.length,
    invalidQuery,
    matches: versions.filter(
      (r) =>
        !invalidQuery &&
        (filters.category === "all" ||
          (filters.category === "unclassified"
            ? r.category === ""
            : r.category === filters.category)) &&
        (!query ||
          [r.title, r.id, r.articleId].some((value) =>
            normalize(value).includes(query),
          )),
    ),
  };
}
