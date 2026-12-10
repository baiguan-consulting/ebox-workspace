import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  emptyKnowledge,
  runKnowledge,
  type KnowledgeState,
  type Revision,
} from "../src/knowledge";
import { answerFromKnowledge } from "../src/knowledgeAnswerLogic";
import { searchKnowledge } from "../src/knowledgeSearch";

const day = "2026-12-09";
function draft(state = emptyKnowledge(), fields: Partial<Revision> = {}) {
  const asset = {
    id: crypto.randomUUID(),
    name: "PRIVATE-FILENAME.txt",
    creator: "hr" as const,
    text: "PRIVATE-RAW-SOURCE",
    kind: "txt" as const,
    hash: createHash("sha256").update("PRIVATE-RAW-SOURCE").digest("hex"),
    at: `${day}T02:00:00.000Z`,
  };
  let s = runKnowledge(state, "hr", { type: "intake", asset }, day);
  s = runKnowledge(s, "hr", { type: "draft", assetId: asset.id }, day);
  return runKnowledge(
    s,
    "hr",
    {
      type: "edit",
      id: s.revisions.at(-1)!.id,
      fields: {
        title: "合成班车指南",
        body: "白班班车 07:30 发车\n夜班请联系服务台",
        tags: "班车 福利",
        category: "welfare",
        audience: "all",
        start: day,
        end: "",
        sourceLabel: "已审校班车表",
        sourceLocation: "PRIVATE-SOURCE-LOCATION",
        sourcesConfirmed: true,
        reason: "PRIVATE-REVIEW-NOTE",
        ...fields,
      },
    },
    day,
  );
}
function published(fields: Partial<Revision> = {}, state = emptyKnowledge()) {
  let s = draft(state, fields);
  const id = s.revisions.at(-1)!.id;
  s = runKnowledge(s, "hr", { type: "submit", id }, day);
  return runKnowledge(s, "manager", { type: "publish", id }, day);
}
function ask(
  state: KnowledgeState,
  question: string,
  role: "manager" | "hr" | "successor" | "employee" = "employee",
  today = day,
) {
  return answerFromKnowledge(
    searchKnowledge(state, role, today, question),
    question,
    today,
  );
}

test("KB-01 answers only with an exact published body line and current citation", () => {
  const state = published();
  const result = ask(state, "白班 07:30");
  assert.equal(result.status, "answered");
  assert.deepEqual(
    result.excerpts.map(({ quote, line }) => ({ quote, line })),
    [{ quote: "白班班车 07:30 发车", line: 1 }],
  );
  assert.match(
    result.excerpts[0].reference,
    /合成班车指南[\s\S]*v1[\s\S]*2026-12-09/,
  );
  assert.doesNotMatch(result.excerpts[0].reference, /PRIVATE/);
});

test("KB-01 requires every term in the same exact body line", () => {
  const state = published();
  assert.equal(ask(state, "白班 夜班").status, "no-evidence");
  assert.equal(ask(state, "班车 服务台").status, "no-evidence");
});

test("KB-01 cannot answer from title/tags when body evidence is missing", () => {
  const state = published({ body: "班车班次请向 HR 咨询" });
  assert.equal(ask(state, "班车 福利").status, "no-evidence");
});

test("KB-01 drafts, submitted revisions, withdrawn and expired versions stay unavailable", () => {
  let state = draft();
  assert.equal(ask(state, "白班").status, "no-evidence");
  const id = state.revisions[0].id;
  state = runKnowledge(state, "hr", { type: "submit", id }, day);
  assert.equal(ask(state, "白班", "manager").status, "no-evidence");
  state = published({ end: day });
  assert.equal(
    ask(state, "白班", "employee", "2026-12-10").status,
    "no-evidence",
  );
  state = published();
  state = runKnowledge(
    state,
    "manager",
    {
      type: "withdraw",
      articleId: state.articles[0].id,
      reason: "synthetic withdrawal",
    },
    day,
  );
  assert.equal(ask(state, "白班").status, "no-evidence");
});

test("KB-01 follows the current role audience and reveals no inaccessible title", () => {
  const state = published({ title: "CONFIDENTIAL-NIGHT", audience: "night" });
  const result = ask(state, "白班", "employee");
  assert.deepEqual(result, { status: "no-evidence", excerpts: [] });
  assert.ok(!JSON.stringify(result).includes("CONFIDENTIAL"));
});

test("KB-01 keeps Vietnamese accents literal and returns source text unchanged", () => {
  const state = published({ body: "Xe đưa đón dành cho ca ngày" });
  assert.equal(
    ask(state, "đưa đón").excerpts[0].quote,
    "Xe đưa đón dành cho ca ngày",
  );
  assert.equal(ask(state, "dua don").status, "no-evidence");
});

test("KB-01 rejects invalid query and never trims excess terms to manufacture an answer", () => {
  const state = published();
  const query = "a b c d e f g h i";
  const result = ask(state, query);
  assert.equal(result.status, "invalid-query");
  assert.deepEqual(result.excerpts, []);
});

test("KB-01 does not truncate an oversized source line into an answer", () => {
  const state = published({ body: `班车 ${"原文".repeat(300)}` });
  const result = ask(state, "班车");
  assert.equal(result.status, "review-original");
  assert.deepEqual(result.excerpts, []);
});

test("KB-01 unknown or empty library returns no invented response", () => {
  assert.deepEqual(ask(emptyKnowledge(), "工资金额"), {
    status: "no-evidence",
    excerpts: [],
  });
  const result = ask(published(), "   ");
  assert.equal(result.status, "no-evidence");
});
