import { canMaintain, type Revision } from "./knowledge";
import { knowledgeComparisonFields } from "./knowledgeComparison";
import type { Role } from "./workflow";

export type KnowledgeDraftFields = Pick<
  Revision,
  (typeof knowledgeComparisonFields)[number]
>;

// Only the exact saved draft in the authorized projection is the baseline.
export function previewKnowledgeDraft(
  role: Role,
  status: "ready" | "loading" | "blocked",
  busy: boolean,
  revisions: readonly Revision[],
  revisionId: string,
  fields: KnowledgeDraftFields,
) {
  if (!canMaintain(role) || status !== "ready" || busy) return null;
  const matches = revisions.filter((r) => r.id === revisionId);
  if (matches.length !== 1) return null;
  const saved = matches[0];
  if (
    saved.author !== role ||
    saved.status !== "draft" ||
    !saved.articleId ||
    !Number.isInteger(saved.number) ||
    saved.number < 1
  )
    return null;
  const validFields = knowledgeComparisonFields.every((field) => {
    const before = saved[field],
      after = fields[field];
    if (field === "sourcesConfirmed")
      return typeof before === "boolean" && typeof after === "boolean";
    return (
      (typeof before === "string" ||
        (field === "sourceLocation" && before === undefined)) &&
      (typeof after === "string" ||
        (field === "sourceLocation" && after === undefined))
    );
  });
  if (!validFields) return null;
  return {
    revision: {
      id: saved.id,
      articleId: saved.articleId,
      number: saved.number,
    },
    changes: knowledgeComparisonFields.flatMap((field) => {
      const before = saved[field] ?? "",
        after = fields[field] ?? "";
      return before === after ? [] : [{ field, before, after }];
    }),
  };
}
