import { canMaintain } from "./knowledge";
import type { KnowledgeQueueReader } from "./documentQueue";
import type { Role } from "./workflow";

const validId = (id: unknown): id is string =>
  typeof id === "string" && !!id && id.length <= 160 && id.trim() === id;

// Use only the original controller's authorized projection; never infer links by name.
export function linkedSourceVersions(
  role: Role,
  reader: KnowledgeQueueReader | null,
  sourceId: string,
) {
  if (
    !canMaintain(role) ||
    !reader ||
    reader.status !== "ready" ||
    !validId(sourceId)
  )
    return null;
  const sources = reader.assets.filter((a) => a.id === sourceId);
  if (sources.length !== 1 || sources[0].creator !== role) return null;
  return {
    sourceId,
    versions: reader.revisions.flatMap((r) => {
      const articles = reader.articles.filter((a) => a.id === r.articleId);
      if (
        !r.sourceIds.includes(sourceId) ||
        reader.revisions.filter((v) => v.id === r.id).length !== 1 ||
        articles.length !== 1
      )
        return [];
      const article = articles[0];
      return [
        {
          id: r.id,
          articleId: r.articleId,
          number: r.number,
          title: r.title,
          status: r.status,
          current: article.current === r.id,
          withdrawn: article.withdrawn,
          expired: !!r.end && r.end < reader.day,
        },
      ];
    }),
  };
}

export function requestSourceVersionNavigation(
  role: Role,
  sourceId: string,
  revisionId: string,
  readFailed: boolean,
  confirmLeave: () => boolean,
  apply: (sourceId: string, revisionId: string) => void,
) {
  if (
    !canMaintain(role) ||
    readFailed ||
    !validId(sourceId) ||
    !validId(revisionId) ||
    !confirmLeave()
  )
    return false;
  apply(sourceId, revisionId);
  return true;
}

export function resolveSourceVersionTarget(
  role: Role,
  reader: KnowledgeQueueReader | null,
  target: {
    role: Role;
    sourceId?: string;
    revisionId: string;
    request: number;
  },
) {
  if (
    role !== target.role ||
    !reader ||
    reader.busy ||
    !Number.isSafeInteger(target.request) ||
    target.request < 1 ||
    !validId(target.sourceId) ||
    !validId(target.revisionId)
  )
    return null;
  return (
    linkedSourceVersions(role, reader, target.sourceId)?.versions.find(
      (r) => r.id === target.revisionId,
    ) ?? null
  );
}
