import { canMaintain, type Revision } from "./knowledge";
import type { Role } from "./workflow";

export const knowledgeComparisonFields = [
  "title",
  "category",
  "body",
  "tags",
  "audience",
  "start",
  "end",
  "sourceLabel",
  "sourceLocation",
  "sourcesConfirmed",
] as const;
export type KnowledgeComparisonField =
  (typeof knowledgeComparisonFields)[number];

// Consume only the controller's authorized projection, never raw stores or events.
export function compareSavedKnowledge(
  role: Role,
  status: "ready" | "loading" | "blocked",
  visibleRevisions: readonly Revision[],
  selectedId: string,
) {
  if (!canMaintain(role) || status !== "ready") return null;
  const matches = visibleRevisions.filter((r) => r.id === selectedId);
  if (matches.length !== 1) return null;
  const selected = matches[0];
  if (!Number.isInteger(selected.number) || selected.number < 1) return null;
  const baseline = visibleRevisions.reduce<Revision | undefined>((best, r) => {
    if (
      r.articleId !== selected.articleId ||
      !["published", "superseded"].includes(r.status) ||
      !Number.isInteger(r.number) ||
      r.number < 1 ||
      r.number >= selected.number
    )
      return best;
    return !best || r.number > best.number ? r : best;
  }, undefined);
  const selectedVersion = { id: selected.id, number: selected.number };
  if (!baseline)
    return {
      selected: selectedVersion,
      baseline: null,
      changes: [],
      sources: null,
    };
  const changes = knowledgeComparisonFields.flatMap((field) => {
    const before = baseline[field] ?? "";
    const after = selected[field] ?? "";
    return before === after ? [] : [{ field, before, after }];
  });
  const beforeSources = new Set(baseline.sourceIds);
  const afterSources = new Set(selected.sourceIds);
  return {
    selected: selectedVersion,
    baseline: { id: baseline.id, number: baseline.number },
    changes,
    sources: {
      changed:
        beforeSources.size !== afterSources.size ||
        [...beforeSources].some((id) => !afterSources.has(id)),
      before: beforeSources.size,
      after: afterSources.size,
    },
  };
}
