import type { Article, Revision } from "./knowledge";
import type { KnowledgeComparisonField } from "./knowledgeComparison";
import type { Role } from "./workflow";

export const knowledgePublicationFields = [
  "title",
  "audience",
  "start",
  "end",
  "sourceLabel",
  "sourcesConfirmed",
] as const satisfies readonly KnowledgeComparisonField[];

function hasDisplayValues(r: Revision) {
  return (
    Number.isInteger(r.number) &&
    r.number > 0 &&
    typeof r.body === "string" &&
    knowledgePublicationFields.every((field) =>
      field === "sourcesConfirmed"
        ? typeof r[field] === "boolean"
        : typeof r[field] === "string",
    )
  );
}

// Resolve article.current exactly; neither historical order nor list filters choose it.
export function previewKnowledgePublication(
  role: Role,
  status: "ready" | "loading" | "blocked",
  busy: boolean,
  articles: readonly Article[],
  revisions: readonly Revision[],
  revisionId: string,
) {
  if (role !== "manager" || status !== "ready" || busy) return null;
  const targets = revisions.filter((r) => r.id === revisionId);
  if (targets.length !== 1) return null;
  const target = targets[0];
  if (
    !target.id ||
    !target.articleId ||
    target.author !== "hr" ||
    target.status !== "review" ||
    !hasDisplayValues(target)
  )
    return null;
  const unavailable = { kind: "unavailable" } as const;
  const matches = articles.filter((a) => a.id === target.articleId);
  if (
    matches.length !== 1 ||
    matches[0].owner !== "hr" ||
    typeof matches[0].withdrawn !== "boolean"
  )
    return unavailable;
  const article = matches[0];
  let baseline: Revision | undefined;
  if (article.current !== undefined) {
    const current = revisions.filter((r) => r.id === article.current);
    if (current.length !== 1) return unavailable;
    baseline = current[0];
    if (
      baseline.articleId !== article.id ||
      baseline.author !== "hr" ||
      baseline.status !== "published" ||
      !hasDisplayValues(baseline)
    )
      return unavailable;
  } else if (article.withdrawn) return unavailable;
  return {
    kind: "ready" as const,
    target: {
      id: target.id,
      articleId: target.articleId,
      number: target.number,
    },
    baseline: baseline ? { id: baseline.id, number: baseline.number } : null,
    withdrawn: article.withdrawn,
    rows: knowledgePublicationFields.map((field) => ({
      field,
      before: baseline ? baseline[field] : null,
      after: target[field],
    })),
    bodyChanged: baseline ? baseline.body !== target.body : null,
  };
}
