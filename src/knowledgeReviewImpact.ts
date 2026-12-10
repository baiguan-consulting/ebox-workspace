import type { Article, Revision } from "./knowledge";
import type { Role } from "./workflow";

export type ReviewReversal = "return" | "cancel";

// Review reversal addresses the selected review, never the published version.
export function previewKnowledgeReviewReversal(
  role: Role,
  status: "ready" | "loading" | "blocked",
  busy: boolean,
  action: ReviewReversal,
  articles: readonly Article[],
  revisions: readonly Revision[],
  selectedId: string,
) {
  if (status !== "ready" || busy || !["hr", "manager"].includes(role))
    return null;
  const matches = revisions.filter((r) => r.id === selectedId);
  if (matches.length !== 1) return null;
  const target = matches[0];
  if (
    !target.id ||
    !target.articleId ||
    target.status !== "review" ||
    !Number.isSafeInteger(target.number) ||
    target.number < 1 ||
    typeof target.title !== "string" ||
    (action === "return"
      ? role !== "manager" || target.author !== "hr"
      : action !== "cancel" || target.author !== role)
  )
    return null;
  const unavailable = { available: false as const };
  const parents = articles.filter((a) => a.id === target.articleId);
  if (parents.length !== 1) return unavailable;
  const article = parents[0];
  if (article.owner !== target.author || typeof article.withdrawn !== "boolean")
    return unavailable;
  let published: { id: string; number: number; withdrawn: boolean } | null =
    null;
  if (article.current !== undefined) {
    const current = revisions.filter((r) => r.id === article.current);
    if (
      current.length !== 1 ||
      !current[0].id ||
      current[0].articleId !== article.id ||
      current[0].author !== article.owner ||
      current[0].status !== "published" ||
      !Number.isSafeInteger(current[0].number) ||
      current[0].number < 1
    )
      return unavailable;
    published = {
      id: current[0].id,
      number: current[0].number,
      withdrawn: article.withdrawn,
    };
  } else if (article.withdrawn) return unavailable;
  return {
    available: true as const,
    action,
    articleId: article.id,
    target: { id: target.id, number: target.number, title: target.title },
    published,
  };
}
