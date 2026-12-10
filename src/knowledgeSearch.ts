import {
  publishedKnowledge,
  knowledgeCategories,
  type KnowledgeState,
  type Revision,
} from "./knowledge";
import { validDay } from "./onboardingRules";
import type { Role } from "./workflow";

export const KNOWLEDGE_QUERY_LIMIT = 160;
export const KNOWLEDGE_TERM_LIMIT = 8;
export type KnowledgeMatch = {
  field: "title" | "tags" | "body";
  line?: number;
  text: string;
};
type ReaderRevision = Pick<
  Revision,
  | "id"
  | "articleId"
  | "number"
  | "title"
  | "body"
  | "tags"
  | "category"
  | "audience"
  | "start"
  | "end"
  | "sourceLabel"
  | "author"
>;
export type KnowledgeHit = ReaderRevision & { matches: KnowledgeMatch[] };
export type KnowledgeSearch = {
  terms: string[];
  error?: "too-long" | "too-many" | "category" | "date" | "unavailable";
  results: KnowledgeHit[];
};
const normalize = (text: string) => text.normalize("NFC").toLowerCase();
export const knowledgeLines = (body: string) => body.split(/\r\n|\n|\r/);

function excerpt(line: string, terms: string[]) {
  if (line.length <= 300) return line;
  const normalized = normalize(line);
  const at = Math.min(
    ...terms.map((term) => normalized.indexOf(term)).filter((i) => i >= 0),
  );
  let originalAt = 0,
    offset = 0;
  // Map normalized matches back to original graphemes; never rewrite source text.
  for (const segment of new Intl.Segmenter().segment(line)) {
    const length = normalize(segment.segment).length;
    if (offset + length > at) {
      originalAt = segment.index;
      break;
    }
    offset += length;
  }
  const prefix = Array.from(line.slice(0, originalAt)).slice(-60).join("");
  const start = originalAt - prefix.length;
  const text =
    prefix + Array.from(line.slice(originalAt)).slice(0, 180).join("");
  return `${start ? "…" : ""}${text}${start + text.length < line.length ? "…" : ""}`;
}

export function searchKnowledge(
  state: KnowledgeState,
  role: Role,
  day: string,
  query: string,
  category = "",
): KnowledgeSearch {
  if (query.length > KNOWLEDGE_QUERY_LIMIT)
    return { terms: [], error: "too-long", results: [] };
  const terms = [
    ...new Set(normalize(query).trim().split(/\s+/).filter(Boolean)),
  ];
  if (terms.length > KNOWLEDGE_TERM_LIMIT)
    return { terms: [], error: "too-many", results: [] };
  if (category && !Object.hasOwn(knowledgeCategories, category))
    return { terms, error: "category", results: [] };
  if (!validDay(day)) return { terms, error: "date", results: [] };
  const results = publishedKnowledge(state, role, day).flatMap((r) => {
    if (category && r.category !== category) return [];
    const fields = [r.title, r.body, r.tags].map(normalize);
    if (!terms.every((term) => fields.some((field) => field.includes(term))))
      return [];
    const matches: KnowledgeMatch[] = [];
    if (terms.length) {
      for (const field of ["title", "tags"] as const) {
        if (terms.some((term) => normalize(r[field]).includes(term)))
          matches.push({ field, text: excerpt(r[field], terms) });
      }
      for (const [index, line] of knowledgeLines(r.body).entries()) {
        if (matches.length >= 3) break;
        if (terms.some((term) => normalize(line).includes(term)))
          matches.push({
            field: "body",
            line: index + 1,
            text: excerpt(line, terms),
          });
      }
    }
    // Only the published reading projection is returned, not source IDs or review notes.
    const {
      id,
      articleId,
      number,
      title,
      body,
      tags,
      audience,
      start,
      end,
      sourceLabel,
      author,
    } = r;
    return [
      {
        id,
        articleId,
        number,
        title,
        body,
        tags,
        category: r.category,
        audience,
        start,
        end,
        sourceLabel,
        author,
        matches,
      },
    ];
  });
  return { terms, results };
}

export function knowledgeReference(hit: KnowledgeHit, day: string) {
  return `${hit.title}\n${hit.articleId} / ${hit.id} · v${hit.number}\n${hit.start} — ${hit.end || "—"}\n${hit.sourceLabel}\n${day}`;
}
