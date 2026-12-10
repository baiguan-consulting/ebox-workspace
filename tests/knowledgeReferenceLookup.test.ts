import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceContext, type Workspace } from "../src/context";
import { KnowledgeReferenceCheck } from "../src/KnowledgeReferenceCheck";
import {
  KNOWLEDGE_REFERENCE_ID_LIMIT,
  lookupKnowledgeReference,
  type KnowledgeReferenceIds,
  type KnowledgeReferenceReader,
} from "../src/knowledgeReferenceLookup";
import {
  emptyKnowledge,
  runKnowledge,
  type KnowledgeState,
  type Revision,
} from "../src/knowledge";
import { searchKnowledge } from "../src/knowledgeSearch";
import type { Role } from "../src/workflow";

const day = "2026-12-07";
function draft(state = emptyKnowledge(), patch: Partial<Revision> = {}) {
  const asset = {
    id: crypto.randomUUID(),
    name: "PRIVATE_RAW_FILENAME.txt",
    text: "PRIVATE_RAW_BODY",
    kind: "txt" as const,
    creator: "hr" as const,
    hash: createHash("sha256").update(crypto.randomUUID()).digest("hex"),
    at: `${day}T01:00:00Z`,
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
        title: "同名班车指引 · Xe đưa đón",
        body: "PUBLISHED_SYNTHETIC_BODY",
        category: "welfare",
        tags: "班车",
        audience: "all",
        start: day,
        end: "",
        sourceLabel: "合成审校来源",
        sourcesConfirmed: true,
        sourceLocation: "PRIVATE_LOCATION",
        reason: "PRIVATE_REASON",
        ...patch,
      },
    },
    day,
  );
}
function publish(s: KnowledgeState) {
  const id = s.revisions.at(-1)!.id;
  s = runKnowledge(s, "hr", { type: "submit", id }, day);
  return runKnowledge(s, "manager", { type: "publish", id }, day);
}
function reader(
  state: KnowledgeState,
  role: Role = "employee",
  date = day,
): KnowledgeReferenceReader {
  return {
    status: "ready",
    busy: false,
    search: (q, c) => searchKnowledge(state, role, date, q, c),
  };
}
const idsFor = (r: Revision): KnowledgeReferenceIds => ({
  articleId: r.articleId,
  revisionId: r.id,
});
const published = publish(draft());
const ids = idsFor(published.revisions[0]);

test("K1.8 exact pair uses the current published reading projection only", () => {
  const before = JSON.stringify(published);
  const result = lookupKnowledgeReference(reader(published), ids);
  assert.equal(result.status, "readable");
  if (result.status !== "readable") return;
  assert.equal(result.hit.id, ids.revisionId);
  assert.equal(result.hit.articleId, ids.articleId);
  assert.equal(result.hit.body, "PUBLISHED_SYNTHETIC_BODY");
  assert.deepEqual(result.hit.matches, []);
  assert.doesNotMatch(
    JSON.stringify(result),
    /PRIVATE_|sourceIds|reviewer|reason/,
  );
  assert.equal(JSON.stringify(published), before);
});

for (const role of ["manager", "hr", "successor", "employee"] as const) {
  test(`K1.8 all-audience citation is readable without maintainer privileges: ${role}`, () => {
    assert.equal(
      lookupKnowledgeReference(reader(published, role), ids).status,
      "readable",
    );
  });
  test(`K1.8 audience filtering is not broadened for ${role}`, () => {
    const state = publish(draft(undefined, { audience: "night" }));
    const result = lookupKnowledgeReference(
      reader(state, role),
      idsFor(state.revisions[0]),
    );
    assert.equal(
      result.status,
      role === "successor" ? "readable" : "unavailable",
    );
  });
}

for (const [label, input] of [
  ["empty", { articleId: "", revisionId: "" }],
  ["missing article", { ...ids, articleId: " " }],
  ["missing revision", { ...ids, revisionId: "\t" }],
  [
    "overlong article",
    { ...ids, articleId: "a".repeat(KNOWLEDGE_REFERENCE_ID_LIMIT + 1) },
  ],
  [
    "overlong revision",
    { ...ids, revisionId: "r".repeat(KNOWLEDGE_REFERENCE_ID_LIMIT + 1) },
  ],
  [
    "whole citation",
    { ...ids, revisionId: `${ids.articleId}\n${ids.revisionId}` },
  ],
  ["control character", { ...ids, articleId: ids.articleId + "\x00" }],
] as const) {
  test(`K1.8 invalid input fails without executing search: ${label}`, () => {
    const r: KnowledgeReferenceReader = {
      status: "ready",
      busy: false,
      search: () => {
        throw Error("Invalid input must not search");
      },
    };
    assert.deepEqual(lookupKnowledgeReference(r, input), { status: "invalid" });
  });
}

test("K1.8 trims only surrounding whitespace, never case-folds or completes IDs", () => {
  assert.equal(
    lookupKnowledgeReference(reader(published), {
      articleId: " \n" + ids.articleId + " ",
      revisionId: "\t" + ids.revisionId + " ",
    }).status,
    "readable",
  );
  for (const input of [
    { ...ids, articleId: ids.articleId.slice(0, 8) },
    { ...ids, revisionId: ids.revisionId.slice(0, 8) },
    { ...ids, revisionId: ids.revisionId.toUpperCase() },
    { ...ids, revisionId: published.revisions[0].title },
    { ...ids, revisionId: ".*" },
    { ...ids, articleId: "__proto__" },
  ])
    assert.deepEqual(lookupKnowledgeReference(reader(published), input), {
      status: "unavailable",
    });
});

test("K1.8 same titles cannot replace or mix article/revision identity", () => {
  const s = publish(draft(published, { audience: "day" }));
  const second = s.revisions.at(-1)!;
  assert.equal(second.title, s.revisions[0].title);
  const r = reader(s);
  assert.equal(lookupKnowledgeReference(r, idsFor(second)).status, "readable");
  assert.deepEqual(
    lookupKnowledgeReference(r, {
      articleId: ids.articleId,
      revisionId: second.id,
    }),
    { status: "unavailable" },
  );
  assert.deepEqual(
    lookupKnowledgeReference(r, {
      articleId: second.articleId,
      revisionId: ids.revisionId,
    }),
    { status: "unavailable" },
  );
});

for (const status of ["loading", "blocked"] as const) {
  test(`K1.8 ${status} hides results before checking IDs or touching search`, () => {
    const r: KnowledgeReferenceReader = {
      status,
      busy: false,
      search: () => {
        throw Error("Unavailable reader must not search");
      },
    };
    assert.deepEqual(lookupKnowledgeReference(r, ids), {
      status: "unavailable",
    });
    assert.deepEqual(
      lookupKnowledgeReference(r, { articleId: "", revisionId: "" }),
      { status: "unavailable" },
    );
  });
}
test("K1.8 missing/busy/error readers and healthy empty storage fail closed", () => {
  assert.deepEqual(lookupKnowledgeReference(null, ids), {
    status: "unavailable",
  });
  assert.deepEqual(
    lookupKnowledgeReference(
      {
        ...reader(published),
        busy: true,
        search: () => {
          throw Error("busy");
        },
      },
      ids,
    ),
    { status: "unavailable" },
  );
  for (const error of ["date", "unavailable"] as const) {
    assert.deepEqual(
      lookupKnowledgeReference(
        {
          ...reader(published),
          search: () => ({
            terms: [],
            error,
            results: searchKnowledge(published, "employee", day, "").results,
          }),
        },
        ids,
      ),
      { status: "unavailable" },
    );
  }
  assert.deepEqual(lookupKnowledgeReference(reader(emptyKnowledge()), ids), {
    status: "unavailable",
  });
});

test("K1.8 draft and submitted versions stay unavailable even to author/reviewer", () => {
  let state = draft();
  for (let step = 0; step < 2; step++) {
    for (const role of ["hr", "manager"] as const)
      assert.deepEqual(
        lookupKnowledgeReference(
          reader(state, role),
          idsFor(state.revisions[0]),
        ),
        { status: "unavailable" },
      );
    if (!step)
      state = runKnowledge(
        state,
        "hr",
        { type: "submit", id: state.revisions[0].id },
        day,
      );
  }
});

test("K1.8 exact effective dates use original inclusive end and invalid dates fail closed", () => {
  const state = publish(draft(undefined, { end: day }));
  const pair = idsFor(state.revisions[0]);
  assert.equal(
    lookupKnowledgeReference(reader(state), pair).status,
    "readable",
  );
  for (const date of ["2026-12-06", "2026-12-08", "2026-02-30"])
    assert.deepEqual(
      lookupKnowledgeReference(reader(state, "employee", date), pair),
      { status: "unavailable" },
    );
});

test("K1.8 published replacement excludes old pair without silently resolving newest", () => {
  const old = published.revisions[0];
  let state = runKnowledge(published, "hr", { type: "next", id: old.id }, day);
  const nextId = state.revisions.at(-1)!.id;
  state = runKnowledge(
    state,
    "hr",
    {
      type: "edit",
      id: nextId,
      fields: {
        ...state.revisions.at(-1)!,
        body: "NEW_SAVED_BODY",
        start: day,
        sourcesConfirmed: true,
      },
    },
    day,
  );
  state = publish(state);
  for (const role of ["hr", "manager", "successor", "employee"] as const) {
    const r = reader(state, role);
    assert.deepEqual(lookupKnowledgeReference(r, idsFor(old)), {
      status: "unavailable",
    });
    assert.equal(
      lookupKnowledgeReference(r, idsFor(state.revisions.at(-1)!)).status,
      "readable",
    );
  }
  assert.equal(published.revisions[0].status, "published");
});

test("K1.8 withdrawn and unknown references have indistinguishable results", () => {
  const state = runKnowledge(
    published,
    "manager",
    { type: "withdraw", articleId: ids.articleId, reason: "合成撤回" },
    day,
  );
  assert.deepEqual(
    lookupKnowledgeReference(reader(state), ids),
    lookupKnowledgeReference(reader(state), {
      articleId: "unknown",
      revisionId: "unknown",
    }),
  );
  assert.deepEqual(lookupKnowledgeReference(reader(state), ids), {
    status: "unavailable",
  });
});

test("K1.8 ambiguous article or revision projections never choose the first match", () => {
  const hit = searchKnowledge(published, "employee", day, "").results[0];
  for (const hits of [
    [hit, { ...hit }],
    [hit, { ...hit, id: "other-id" }],
    [hit, { ...hit, articleId: "other-article" }],
  ]) {
    assert.deepEqual(
      lookupKnowledgeReference(
        {
          status: "ready",
          busy: false,
          search: () => ({ terms: [], results: hits }),
        },
        ids,
      ),
      { status: "unavailable" },
    );
  }
});

test("K1.8 lookup always uses empty original search/category, not caller text as keywords", () => {
  const r = reader(published);
  const calls: unknown[] = [];
  const search = r.search;
  r.search = (q, c) => {
    calls.push([q, c]);
    return search(q, c);
  };
  lookupKnowledgeReference(r, ids);
  assert.deepEqual(calls, [["", ""]]);
});

for (const role of ["hr", "manager", "successor", "employee"] as const) {
  for (const lang of ["zh", "vi"] as const) {
    test(`K1.8 reference panel starts collapsed without results or side effects: ${role}/${lang}`, () => {
      const forbidden = () => {
        throw Error("Rendering must not act");
      };
      const context = {
        role,
        lang,
        t: (zh: string, vi: string) => (lang === "zh" ? zh : vi),
      } as Workspace;
      const html = renderToStaticMarkup(
        createElement(
          WorkspaceContext.Provider,
          { value: context },
          createElement(KnowledgeReferenceCheck, {
            reader: {
              status: "ready",
              busy: false,
              search: forbidden,
              reload: forbidden,
            },
            openReading: forbidden,
          }),
        ),
      );
      assert.match(html, /<details class="k-reference-lookup"/);
      assert.match(
        html,
        lang === "zh" ? /核对已有知识引用/ : /Kiểm tra tham chiếu/,
      );
      assert.doesNotMatch(html, /<input|<button|PRIVATE_|PUBLISHED_| open=""/);
    });
  }
}
