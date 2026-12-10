import {
  canMaintain,
  type Article,
  type Asset,
  type Revision,
} from "./knowledge";
import type { SavedImport } from "./onboardingRules";
import type { Role } from "./workflow";

export type KnowledgeQueueReader = {
  status: "loading" | "ready" | "blocked";
  busy: boolean;
  day: string;
  assets: Asset[];
  articles: Article[];
  revisions: Revision[];
};

export function knowledgeQueue(
  role: Role,
  reader: KnowledgeQueueReader | null,
) {
  const entries = knowledgeVersionEntries(role, reader);
  if (!entries || !reader) return null;
  return {
    intake: knowledgeSourceEntries(role, reader)!.length,
    drafts: entries.filter((e) => e.stage === "draft").length,
    review: entries.filter((e) => e.stage === "review").length,
    submitted: entries.filter((e) => e.stage === "submitted").length,
    maintenance: entries.filter((e) => e.stage === "maintenance").length,
  };
}

export type KnowledgeSourceEntry = Pick<Asset, "id" | "name" | "kind" | "at">;

export function knowledgeSourceEntries(
  role: Role,
  reader: KnowledgeQueueReader | null,
): KnowledgeSourceEntry[] | null {
  if (!canMaintain(role) || !reader || reader.status !== "ready") return null;
  return reader.assets
    .filter(
      (a) =>
        a.creator === role &&
        !a.rejected &&
        !reader.revisions.some((r) => r.sourceIds.includes(a.id)),
    )
    .map(({ id, name, kind, at }) => ({ id, name, kind, at }));
}

export type KnowledgeQueueStage =
  "draft" | "review" | "submitted" | "maintenance";
export type KnowledgeQueueEntry = Pick<
  Revision,
  "id" | "articleId" | "number" | "title"
> & { stage: KnowledgeQueueStage };

// Share the exact version membership between counts, details and destination checks.
export function knowledgeVersionEntries(
  role: Role,
  reader: KnowledgeQueueReader | null,
): KnowledgeQueueEntry[] | null {
  if (!canMaintain(role) || !reader || reader.status !== "ready") return null;
  const { revisions, articles, day } = reader;
  const maintenance = new Set(
    articles
      .filter((a) => {
        if (
          a.owner !== role ||
          !a.current ||
          revisions.some(
            (r) =>
              r.articleId === a.id && ["draft", "review"].includes(r.status),
          )
        )
          return false;
        const current = revisions.find(
          (r) =>
            r.id === a.current &&
            r.articleId === a.id &&
            r.author === role &&
            r.status === "published",
        );
        return (
          !!current && (a.withdrawn || (!!current.end && current.end < day))
        );
      })
      .map((a) => a.current),
  );
  return revisions.flatMap((r) => {
    const stage: KnowledgeQueueStage | undefined =
      r.author === role && r.status === "draft"
        ? "draft"
        : role === "manager" && r.author === "hr" && r.status === "review"
          ? "review"
          : r.author === role && r.status === "review"
            ? "submitted"
            : maintenance.has(r.id)
              ? "maintenance"
              : undefined;
    return stage
      ? [
          {
            id: r.id,
            articleId: r.articleId,
            number: r.number,
            title: r.title,
            stage,
          },
        ]
      : [];
  });
}

export function rosterQueue(
  role: Role,
  imports: SavedImport[] | undefined,
  readFailed: boolean,
) {
  const pending = rosterQueueEntries(role, imports, readFailed);
  if (!pending) return null;
  return {
    reviews: pending.length,
    rows: pending.reduce((sum, r) => sum + r.remaining, 0),
  };
}

export function rosterQueueEntries(
  role: Role,
  imports: SavedImport[] | undefined,
  readFailed: boolean,
) {
  if (role !== "hr" || readFailed !== false) return null;
  return (imports ?? [])
    .filter((r) => r.processedLines.length < r.rows.length)
    .map((r) => ({
      id: r.id,
      version: r.version,
      source: r.source,
      total: r.rows.length,
      processed: r.processedLines.length,
      remaining: r.rows.length - r.processedLines.length,
      batchId: r.batchId,
    }));
}

export function openRosterQueue(
  role: Role,
  readFailed: boolean,
  confirmLeave: () => boolean,
  open: () => void,
) {
  if (role !== "hr" || readFailed || !confirmLeave()) return false;
  open();
  return true;
}
