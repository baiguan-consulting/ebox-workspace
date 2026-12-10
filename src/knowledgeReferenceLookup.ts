import type { KnowledgeHit, KnowledgeSearch } from "./knowledgeSearch";

export const KNOWLEDGE_REFERENCE_ID_LIMIT = 256;
export type KnowledgeReferenceIds = { articleId: string; revisionId: string };
// Only the current reader's published projection, never assets or maintenance data.
export type KnowledgeReferenceReader = {
  status: "loading" | "ready" | "blocked";
  busy: boolean;
  search: (query: string, category?: string) => KnowledgeSearch;
};
export type KnowledgeReferenceResult =
  | { status: "unavailable" | "invalid" }
  | { status: "readable"; hit: KnowledgeHit };

export function lookupKnowledgeReference(
  reader: KnowledgeReferenceReader | null,
  ids: KnowledgeReferenceIds,
): KnowledgeReferenceResult {
  if (!reader || reader.status !== "ready" || reader.busy)
    return { status: "unavailable" };
  const articleId = ids.articleId.trim();
  const revisionId = ids.revisionId.trim();
  if (
    [articleId, revisionId].some(
      (id) =>
        !id ||
        id.length > KNOWLEDGE_REFERENCE_ID_LIMIT ||
        /[\x00-\x1f\x7f]/.test(id),
    )
  )
    return { status: "invalid" };
  const result = reader.search("", "");
  if (result.error) return { status: "unavailable" };
  // Fail closed on ambiguous identifiers, even if a malformed projection is supplied.
  const revisions = result.results.filter((hit) => hit.id === revisionId);
  const articles = result.results.filter((hit) => hit.articleId === articleId);
  return revisions.length === 1 &&
    articles.length === 1 &&
    revisions[0] === articles[0]
    ? { status: "readable", hit: revisions[0] }
    : { status: "unavailable" };
}
