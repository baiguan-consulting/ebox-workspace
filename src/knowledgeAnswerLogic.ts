import { knowledgeReference, type KnowledgeSearch } from "./knowledgeSearch";

export type KnowledgeAnswer = {
  status:
    | "answered"
    | "no-evidence"
    | "review-original"
    | "unavailable"
    | "invalid-query";
  excerpts: { quote: string; line: number; reference: string }[];
};
const normalize = (s: string) => s.normalize("NFC").toLowerCase();

// This is extractive only: every displayed sentence is one exact published body line.
export function answerFromKnowledge(
  search: KnowledgeSearch,
  query: string,
  day: string,
): KnowledgeAnswer {
  if (search.error === "unavailable" || search.error === "date")
    return { status: "unavailable", excerpts: [] };
  if (search.error) return { status: "invalid-query", excerpts: [] };
  if (!search.terms.length || !query.trim())
    return { status: "no-evidence", excerpts: [] };
  const excerpts: KnowledgeAnswer["excerpts"] = [];
  let longLine = false;
  for (const hit of search.results) {
    const lines = hit.body.split(/\r\n|\n|\r/);
    for (const [index, line] of lines.entries()) {
      const normalized = normalize(line);
      if (!search.terms.every((term) => normalized.includes(term))) continue;
      if (line.length > 500) {
        longLine = true;
        continue;
      }
      excerpts.push({
        quote: line,
        line: index + 1,
        reference: knowledgeReference(hit, day),
      });
      if (excerpts.length === 3) return { status: "answered", excerpts };
    }
  }
  if (excerpts.length) return { status: "answered", excerpts };
  return {
    status: longLine ? "review-original" : "no-evidence",
    excerpts: [],
  };
}
