import { canMaintain } from "./knowledge";
import {
  knowledgeVersionEntries,
  type KnowledgeQueueReader,
} from "./documentQueue";
import type { Role } from "./workflow";
import { resolveSourceVersionTarget } from "./knowledgeSourceVersions";

export type KnowledgeVersionTarget = {
  role: Role;
  revisionId: string;
  request: number;
  sourceId?: string;
};

export function requestKnowledgeVersionNavigation(
  role: Role,
  revisionId: string,
  readFailed: boolean,
  confirmLeave: () => boolean,
  apply: (id: string) => void,
) {
  if (
    !canMaintain(role) ||
    readFailed ||
    typeof revisionId !== "string" ||
    !revisionId ||
    revisionId.length > 160 ||
    revisionId.trim() !== revisionId ||
    !confirmLeave()
  )
    return false;
  apply(revisionId);
  return true;
}

// An ID is a UI address, not authorization. Resolve it again against the loaded projection.
export function resolveKnowledgeQueueTarget(
  role: Role,
  reader: KnowledgeQueueReader | null,
  target: KnowledgeVersionTarget,
) {
  if (
    !canMaintain(role) ||
    target.role !== role ||
    !reader ||
    reader.busy ||
    !Number.isSafeInteger(target.request) ||
    target.request < 1
  )
    return null;
  if (target.sourceId !== undefined)
    return resolveSourceVersionTarget(role, reader, target);
  const entry = knowledgeVersionEntries(role, reader)?.find(
    (e) => e.id === target.revisionId,
  );
  return entry && reader.articles.some((a) => a.id === entry.articleId)
    ? entry
    : null;
}
