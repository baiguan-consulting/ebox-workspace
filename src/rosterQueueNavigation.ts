import type { SavedImport } from "./onboardingRules";
import type { Role } from "./workflow";
import { rosterQueueEntries } from "./documentQueue";

export type RosterReviewTarget = {
  role: Role;
  id: string;
  version: number;
  request: number;
};

export function resolveRosterReviewTarget(
  role: Role,
  imports: SavedImport[] | undefined,
  readFailed: boolean,
  target: RosterReviewTarget,
) {
  if (
    role !== "hr" ||
    target.role !== role ||
    !Number.isSafeInteger(target.request) ||
    target.request < 1
  )
    return null;
  const entry = rosterQueueEntries(role, imports, readFailed)?.find(
    (r) => r.id === target.id && r.version === target.version,
  );
  return entry ? (imports?.find((r) => r.id === entry.id) ?? null) : null;
}

export function requestRosterReview(
  role: Role,
  imports: SavedImport[] | undefined,
  readFailed: boolean,
  id: string,
  version: number,
  confirmLeave: () => boolean,
  apply: (record: { id: string; version: number }) => void,
) {
  if (
    typeof id !== "string" ||
    !id ||
    id.length > 160 ||
    id.trim() !== id ||
    !Number.isSafeInteger(version) ||
    version < 1 ||
    !resolveRosterReviewTarget(role, imports, readFailed, {
      role,
      id,
      version,
      request: 1,
    }) ||
    !confirmLeave()
  )
    return false;
  apply({ id, version });
  return true;
}
