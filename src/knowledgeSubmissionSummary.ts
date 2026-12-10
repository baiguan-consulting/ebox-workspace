import { canMaintain, type Revision } from "./knowledge";
import { knowledgeComparisonFields } from "./knowledgeComparison";
import type { Role } from "./workflow";

// A saved-value summary, not a parallel submit validator or a pending command.
export function summarizeKnowledgeSubmission(
  role: Role,
  status: "ready" | "loading" | "blocked",
  busy: boolean,
  revisions: readonly Revision[],
  revisionId: string,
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
    saved.number < 1 ||
    !knowledgeComparisonFields.every((field) =>
      field === "sourcesConfirmed"
        ? typeof saved[field] === "boolean"
        : typeof saved[field] === "string" ||
          (field === "sourceLocation" && saved[field] === undefined),
    )
  )
    return null;
  return {
    revision: {
      id: saved.id,
      articleId: saved.articleId,
      number: saved.number,
    },
    fields: knowledgeComparisonFields.map((field) => ({
      field,
      value: saved[field] ?? "",
    })),
  };
}
