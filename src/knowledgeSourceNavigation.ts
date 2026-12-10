import { canMaintain } from "./knowledge";
import {
  knowledgeSourceEntries,
  type KnowledgeQueueReader,
} from "./documentQueue";
import type { Role } from "./workflow";

export type KnowledgeSourceTarget = {
  role: Role;
  assetId: string;
  request: number;
};

export function requestKnowledgeSourceNavigation(
  role: Role,
  assetId: string,
  readFailed: boolean,
  confirmLeave: () => boolean,
  apply: (id: string) => void,
) {
  if (
    !canMaintain(role) ||
    readFailed ||
    typeof assetId !== "string" ||
    !assetId ||
    assetId.length > 160 ||
    assetId.trim() !== assetId ||
    !confirmLeave()
  )
    return false;
  apply(assetId);
  return true;
}

// Resolving a local address does not grant access or perform an intake command.
export function resolveKnowledgeSourceTarget(
  role: Role,
  reader: KnowledgeQueueReader | null,
  target: KnowledgeSourceTarget,
) {
  if (
    !canMaintain(role) ||
    role !== target.role ||
    !reader ||
    reader.busy ||
    !Number.isSafeInteger(target.request) ||
    target.request < 1
  )
    return null;
  return (
    knowledgeSourceEntries(role, reader)?.find(
      (a) => a.id === target.assetId,
    ) ?? null
  );
}
