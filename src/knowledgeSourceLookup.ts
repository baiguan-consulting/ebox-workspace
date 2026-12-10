import { canMaintain, type Asset } from "./knowledge";
import type { Role } from "./workflow";

export type SourceFilters = {
  query: string;
  kind: Asset["kind"] | "all";
};
export const emptySourceFilters = (): SourceFilters => ({
  query: "",
  kind: "all",
});
const normalize = (text: string) => text.trim().normalize("NFC").toLowerCase();

// Input is the authorized original state scope, not raw database records.
export function lookupKnowledgeSources(
  role: Role,
  status: "ready" | "loading" | "blocked",
  sources: readonly Asset[],
  filters: SourceFilters,
) {
  if (!canMaintain(role) || status !== "ready") return null;
  const own = sources.filter((a) => a.creator === role);
  const query = normalize(filters.query);
  const invalidQuery = filters.query.length > 120;
  return {
    total: own.length,
    invalidQuery,
    matches: own.filter(
      (a) =>
        !invalidQuery &&
        (filters.kind === "all" || a.kind === filters.kind) &&
        (!query ||
          [a.name, a.id].some((value) => normalize(value).includes(query))),
    ),
  };
}
