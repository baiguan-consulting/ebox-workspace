import type { Article, Revision } from "./knowledge";
import type { Role } from "./workflow";

export const knowledgeWithdrawalFields = [
  "title",
  "audience",
  "start",
  "end",
  "sourceLabel",
] as const;

// Withdrawal addresses the article, not the version currently open in the editor.
export function previewKnowledgeWithdrawal(
  role: Role,
  status: "ready" | "loading" | "blocked",
  busy: boolean,
  articles: readonly Article[],
  revisions: readonly Revision[],
  selectedId: string,
) {
  if (role !== "manager" || status !== "ready" || busy) return null;
  const selected = revisions.filter((r) => r.id === selectedId);
  if (selected.length !== 1) return null;
  const viewing = selected[0];
  if (
    !viewing.id ||
    !viewing.articleId ||
    !Number.isInteger(viewing.number) ||
    viewing.number < 1 ||
    !["draft", "review", "published", "superseded"].includes(viewing.status)
  )
    return null;
  const unavailable = { kind: "unavailable" } as const;
  const matches = articles.filter((a) => a.id === viewing.articleId);
  if (matches.length !== 1) return unavailable;
  const article = matches[0];
  if (
    !["hr", "manager"].includes(article.owner) ||
    article.owner !== viewing.author ||
    typeof article.withdrawn !== "boolean"
  )
    return unavailable;
  if (article.withdrawn || article.current === undefined) return null;
  const current = revisions.filter((r) => r.id === article.current);
  if (current.length !== 1) return unavailable;
  const target = current[0];
  if (
    !target.id ||
    target.articleId !== article.id ||
    target.author !== article.owner ||
    target.status !== "published" ||
    !Number.isInteger(target.number) ||
    target.number < 1 ||
    !knowledgeWithdrawalFields.every(
      (field) => typeof target[field] === "string",
    )
  )
    return unavailable;
  return {
    kind: "ready" as const,
    articleId: article.id,
    viewing: { id: viewing.id, number: viewing.number },
    target: { id: target.id, number: target.number },
    viewingIsCurrent: viewing.id === target.id,
    fields: knowledgeWithdrawalFields.map((field) => ({
      field,
      value: target[field],
    })),
  };
}
