import { canMaintain, type Asset } from "./knowledge";
import type { Role } from "./workflow";

export type KnowledgeIntakeCandidate = {
  status: "reading" | "ready" | "saved" | "failed";
  asset?: Asset;
};

// The caller supplies the original authorized assets, before list/search filters.
export function findKnowledgeIntakeDuplicates(
  role: Role,
  status: "ready" | "loading" | "blocked",
  busy: boolean,
  assets: readonly Asset[],
  candidates: readonly KnowledgeIntakeCandidate[],
) {
  if (!canMaintain(role) || status !== "ready" || busy) return null;
  const pending = candidates.flatMap((candidate, index) =>
    candidate.status === "ready"
      ? [{ position: index + 1, asset: candidate.asset }]
      : [],
  );
  if (
    pending.some(
      ({ asset }) =>
        !asset ||
        asset.creator !== role ||
        !asset.id ||
        !/^[a-f0-9]{64}$/.test(asset.hash),
    ) ||
    new Set(pending.map(({ asset }) => asset!.id)).size !== pending.length ||
    new Set(assets.map((asset) => asset.id)).size !== assets.length
  )
    return null;
  return pending.flatMap(({ position, asset }) => {
    // Match the original intake hash rule, not K2's whitespace normalization.
    const stored = assets
      .filter((existing) => existing.hash === asset!.hash)
      .map((existing) => ({
        id: existing.id,
        own: existing.creator === role,
        rejected: !!existing.rejected,
      }));
    const batchPositions = pending
      .filter(
        (other) =>
          other.position !== position && other.asset!.hash === asset!.hash,
      )
      .map((other) => other.position);
    return stored.length || batchPositions.length
      ? [{ position, stored, batchPositions }]
      : [];
  });
}
