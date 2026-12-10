import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { WorkspaceContext, type Workspace } from "../src/context";
import type { Asset, Revision } from "../src/knowledge";
import type { Role } from "../src/workflow";
import type { KnowledgeQueueReader } from "../src/documentQueue";
import { resolveKnowledgeQueueTarget } from "../src/knowledgeQueueNavigation";
import {
  linkedSourceVersions,
  requestSourceVersionNavigation,
  resolveSourceVersionTarget,
} from "../src/knowledgeSourceVersions";
import {
  KnowledgeSourceVersionLinks,
  KnowledgeSourceVersionList,
} from "../src/KnowledgeSourceVersionLinks";

function source(id: string, creator: Asset["creator"] = "hr"): Asset {
  return {
    id,
    creator,
    name: "同名 · Xe đưa đón.txt",
    kind: "txt",
    text: "PRIVATE_RAW",
    hash: "a".repeat(64),
    at: "2026-12-07T01:00:00Z",
    rejected: undefined,
  };
}
function revision(id: string, patch: Partial<Revision> = {}): Revision {
  return {
    id,
    articleId: "article-a",
    number: 1,
    author: "hr",
    status: "draft",
    title: "TITLE_" + id,
    category: "welfare",
    body: "PRIVATE_BODY",
    tags: "PRIVATE_TAGS",
    audience: "all",
    start: "2026-12-01",
    end: "",
    sourceIds: ["source-a"],
    sourceLabel: "PRIVATE_SOURCE_LABEL",
    sourceLocation: "PRIVATE_LOCATION",
    sourcesConfirmed: true,
    reason: "PRIVATE_REASON",
    ...patch,
  };
}
function reader(): KnowledgeQueueReader {
  return {
    status: "ready",
    busy: false,
    day: "2026-12-07",
    assets: [
      source("source-a"),
      source("source-b"),
      source("source-empty"),
      source("source-m", "manager"),
    ],
    articles: [
      { id: "article-a", owner: "hr", current: "v2", withdrawn: false },
      { id: "article-b", owner: "hr", withdrawn: false },
      { id: "article-m", owner: "manager", withdrawn: false },
    ],
    revisions: [
      revision("v1", { status: "superseded", end: "2026-12-06" }),
      revision("v2", { status: "published", number: 2 }),
      revision("v3", { number: 3 }),
      revision("other", {
        articleId: "article-b",
        sourceIds: ["source-b"],
        title: "TITLE_v3",
      }),
      revision("manager", {
        author: "manager",
        articleId: "article-m",
        sourceIds: ["source-m"],
      }),
    ],
  };
}
const linked = (s = reader(), id = "source-a", role: Role = "hr") =>
  linkedSourceVersions(role, s, id)!;
const target = (
  patch: Partial<Parameters<typeof resolveSourceVersionTarget>[2]> = {},
) => ({
  role: "hr" as Role,
  sourceId: "source-a",
  revisionId: "v2",
  request: 1,
  ...patch,
});

test("K1.7 source list follows explicit saved source IDs in original order", () =>
  assert.deepEqual(
    linked().versions.map((r) => r.id),
    ["v1", "v2", "v3"],
  ));
test("K1.7 same-name sources and same-title versions never imply a link", () =>
  assert.deepEqual(
    linked(reader(), "source-b").versions.map((r) => r.id),
    ["other"],
  ));
test("K1.7 independent own source returns an honest empty list", () =>
  assert.deepEqual(linked(reader(), "source-empty"), {
    sourceId: "source-empty",
    versions: [],
  }));
test("K1.7 source IDs require exact matches rather than short-prefix guessing", () =>
  assert.equal(linkedSourceVersions("hr", reader(), "source-"), null));
test("K1.7 never reconstructs versions absent from authorized projection", () => {
  const s = reader();
  s.revisions = s.revisions.filter((r) => r.id !== "v2");
  assert.deepEqual(
    linked(s).versions.map((r) => r.id),
    ["v1", "v3"],
  );
  assert.equal(resolveSourceVersionTarget("hr", s, target()), null);
});
test("K1.7 multiple source IDs are explicit references, not duplicate rows", () => {
  const s = reader();
  s.revisions[2].sourceIds.push("source-b");
  assert.deepEqual(
    linked(s, "source-b").versions.map((r) => r.id),
    ["v3", "other"],
  );
});
test("K1.7 reused source may link distinct authorized articles", () => {
  const s = reader();
  s.revisions[3].sourceIds = ["source-a"];
  assert.deepEqual(
    linked(s).versions.map((r) => r.articleId),
    ["article-a", "article-a", "article-a", "article-b"],
  );
});
test("K1.7 list excludes raw source, evidence, body, tags and internal explanations", () => {
  assert.doesNotMatch(
    JSON.stringify(linked()),
    /PRIVATE_|sourceIds|sourceLabel|sourceLocation|author|hash|rejected/,
  );
  assert.deepEqual(Object.keys(linked().versions[0]).sort(), [
    "articleId",
    "current",
    "expired",
    "id",
    "number",
    "status",
    "title",
    "withdrawn",
  ]);
});
test("K1.7 current pointer differs from historical and draft status", () => {
  const values = linked().versions;
  assert.equal(values[0].current, false);
  assert.equal(values[1].current, true);
  assert.equal(values[2].current, false);
  assert.equal(values[0].status, "superseded");
});
test("K1.7 article withdrawal flags history without turning it into a readable current version", () => {
  const s = reader();
  s.articles[0].withdrawn = true;
  assert.ok(linked(s).versions.every((r) => r.withdrawn));
  assert.equal(linked(s).versions[1].status, "published");
});
test("K1.7 stored expiry date includes today and does not infer absent dates", () => {
  const s = reader();
  s.revisions[1].end = s.day;
  assert.equal(linked(s).versions[0].expired, true);
  assert.equal(linked(s).versions[1].expired, false);
  assert.equal(linked(s).versions[2].expired, false);
});
test("K1.7 missing article suppresses an unusable version", () => {
  const s = reader();
  s.articles = s.articles.filter((a) => a.id !== "article-a");
  assert.deepEqual(linked(s).versions, []);
});
test("K1.7 ambiguous article IDs suppress affected rows", () => {
  const s = reader();
  s.articles.push({ ...s.articles[0] });
  assert.deepEqual(linked(s).versions, []);
});
test("K1.7 ambiguous revision IDs are not treated as unique addresses", () => {
  const s = reader();
  s.revisions.push({ ...s.revisions[1] });
  assert.deepEqual(
    linked(s).versions.map((r) => r.id),
    ["v1", "v3"],
  );
  assert.equal(resolveSourceVersionTarget("hr", s, target()), null);
});
test("K1.7 ambiguous source IDs expose no related count", () => {
  const s = reader();
  s.assets.push({ ...s.assets[0] });
  assert.equal(linkedSourceVersions("hr", s, "source-a"), null);
});
test("K1.7 manager review access never turns an HR source into own intake access", () =>
  assert.equal(linkedSourceVersions("manager", reader(), "source-a"), null));
test("K1.7 manager can follow own source and not HR sources", () =>
  assert.deepEqual(
    linked(reader(), "source-m", "manager").versions.map((r) => r.id),
    ["manager"],
  ));
test("K1.7 HR cannot follow a manager's source", () =>
  assert.equal(linkedSourceVersions("hr", reader(), "source-m"), null));
test("K1.7 busy retains read-only metadata but forbids destination resolution", () => {
  const s = reader();
  s.busy = true;
  assert.equal(linked(s).versions.length, 3);
  assert.equal(resolveSourceVersionTarget("hr", s, target()), null);
});
test("K1.7 lookup does not mutate the original authorization projection", () => {
  const s = reader(),
    before = JSON.stringify(s);
  linked(s);
  resolveSourceVersionTarget("hr", s, target());
  assert.equal(JSON.stringify(s), before);
});
for (const role of ["employee", "successor"] as const)
  test(`K1.7 ${role} has no linked-source count or navigation`, () => {
    assert.equal(linkedSourceVersions(role, reader(), "source-a"), null);
    assert.equal(
      resolveSourceVersionTarget(role, reader(), target({ role })),
      null,
    );
  });
for (const status of ["loading", "blocked"] as const)
  test(`K1.7 ${status} suppresses cached metadata and navigation`, () => {
    const s = reader();
    s.status = status;
    assert.equal(linkedSourceVersions("hr", s, "source-a"), null);
    assert.equal(resolveSourceVersionTarget("hr", s, target()), null);
  });
test("K1.7 null reader never resolves", () => {
  assert.equal(linkedSourceVersions("hr", null, "source-a"), null);
  assert.equal(resolveSourceVersionTarget("hr", null, target()), null);
});
test("K1.7 role-bound requests cannot cross an identity switch", () =>
  assert.equal(
    resolveSourceVersionTarget("manager", reader(), target()),
    null,
  ));
for (const request of [0, -1, 1.5, NaN, Number.MAX_SAFE_INTEGER + 1])
  test(`K1.7 rejects invalid request ${request}`, () =>
    assert.equal(
      resolveSourceVersionTarget("hr", reader(), target({ request })),
      null,
    ));
test("K1.7 stale source link never falls back to a same-title or eligible queue version", () => {
  assert.equal(
    resolveKnowledgeQueueTarget(
      "hr",
      reader(),
      target({ sourceId: "source-b", revisionId: "v3" }),
    ),
    null,
  );
  assert.equal(
    resolveKnowledgeQueueTarget(
      "hr",
      reader(),
      target({ sourceId: "missing", revisionId: "v3" }),
    ),
    null,
  );
});
test("K1.7 source provenance opens published and historical versions without expanding ordinary W1 queue membership", () => {
  const s = reader();
  for (const id of ["v1", "v2"]) {
    assert.equal(
      resolveKnowledgeQueueTarget("hr", s, {
        role: "hr",
        revisionId: id,
        request: 1,
      }),
      null,
    );
    assert.equal(
      resolveKnowledgeQueueTarget("hr", s, target({ revisionId: id }))?.id,
      id,
    );
  }
});
test("K1.7 ordinary W1 draft navigation still resolves without source provenance", () =>
  assert.equal(
    resolveKnowledgeQueueTarget("hr", reader(), {
      role: "hr",
      revisionId: "v3",
      request: 1,
    })?.id,
    "v3",
  ));
test("K1.7 invalid addresses reject before prompting or applying navigation", () => {
  let calls = 0;
  for (const id of [
    "",
    " ",
    " source-a",
    "source-a ",
    "a".repeat(161),
    null as unknown as string,
  ]) {
    assert.equal(
      requestSourceVersionNavigation(
        "hr",
        id,
        "v2",
        false,
        () => {
          calls++;
          return true;
        },
        () => {
          calls++;
        },
      ),
      false,
    );
    assert.equal(
      requestSourceVersionNavigation(
        "hr",
        "source-a",
        id,
        false,
        () => {
          calls++;
          return true;
        },
        () => {
          calls++;
        },
      ),
      false,
    );
    assert.equal(
      resolveSourceVersionTarget("hr", reader(), target({ sourceId: id })),
      null,
    );
  }
  assert.equal(calls, 0);
});
test("K1.7 disallowed roles and failed business read do not prompt or apply", () => {
  let calls = 0;
  for (const [role, failed] of [
    ["employee", false],
    ["successor", false],
    ["hr", true],
    ["manager", true],
  ] as const)
    assert.equal(
      requestSourceVersionNavigation(
        role,
        "source-a",
        "v3",
        failed,
        () => {
          calls++;
          return true;
        },
        () => {
          calls++;
        },
      ),
      false,
    );
  assert.equal(calls, 0);
});
test("K1.7 cancellation preserves original UI and only asks once", () => {
  const calls: string[] = [];
  assert.equal(
    requestSourceVersionNavigation(
      "hr",
      "source-a",
      "v2",
      false,
      () => {
        calls.push("confirm");
        return false;
      },
      () => calls.push("apply"),
    ),
    false,
  );
  assert.deepEqual(calls, ["confirm"]);
});
test("K1.7 accepted navigation passes only the exact source and revision addresses", () => {
  const calls: string[] = [];
  assert.equal(
    requestSourceVersionNavigation(
      "hr",
      "source-a",
      "v2",
      false,
      () => {
        calls.push("confirm");
        return true;
      },
      (s, r) => calls.push(s, r),
    ),
    true,
  );
  assert.deepEqual(calls, ["confirm", "source-a", "v2"]);
});

function render(
  role: Role = "hr",
  {
    closed = false,
    vi = false,
    busy = false,
    connected = true,
    unavailable = false,
    empty = false,
  } = {},
) {
  const s = reader();
  s.busy = busy;
  if (unavailable) s.status = "blocked";
  if (empty) s.revisions = [];
  s.revisions[0] && (s.revisions[0].title = '<img src=x onerror="unsafe">');
  return renderToStaticMarkup(
    createElement(
      WorkspaceContext.Provider,
      {
        value: {
          role,
          t: (zh: string, vn: string) => (vi ? vn : zh),
          openKnowledgeSourceVersion: connected
            ? () => {
                throw Error("SSR must not navigate");
              }
            : undefined,
        } as Workspace,
      },
      createElement(
        closed ? KnowledgeSourceVersionLinks : KnowledgeSourceVersionList,
        { reader: s, sourceId: role === "manager" ? "source-m" : "source-a" },
      ),
    ),
  );
}
test("K1.7 collapsed disclosure mounts no linked titles, IDs or buttons", () => {
  const html = render("hr", { closed: true });
  assert.match(html, /查看原资料关联版本.*\(3\)/);
  assert.doesNotMatch(html, /TITLE_|article-a|<li|<button|<img/);
});
test("K1.7 expanded metadata list escapes titles and has exact address labels without raw text", () => {
  const html = render();
  assert.equal((html.match(/<li/g) || []).length, 3);
  assert.match(html, /版本编号/);
  assert.match(html, /条目编号/);
  assert.match(html, /所记失效日已过/);
  assert.match(html, /&lt;img/);
  assert.doesNotMatch(html, /PRIVATE_|<img|<script|<textarea|<form|<input/);
});
test("K1.7 Vietnamese manager view contains only own linked version", () => {
  const html = render("manager", { vi: true });
  assert.match(html, /Mở bản liên kết/);
  assert.match(html, /TITLE_manager/);
  assert.doesNotMatch(html, /TITLE_v[123]|PRIVATE_|打开关联版本/);
});
test("K1.7 empty authorized source does not claim absent global history", () =>
  assert.match(
    render("hr", { empty: true }),
    /当前授权范围内没有明确关联版本/,
  ));
for (const role of ["employee", "successor"] as const)
  test(`K1.7 ${role} cannot render disclosure or list`, () => {
    assert.equal(render(role), "");
    assert.equal(render(role, { closed: true }), "");
  });
test("K1.7 unavailable projection renders neither old detail nor count", () => {
  assert.equal(render("hr", { unavailable: true }), "");
  assert.equal(render("hr", { closed: true, unavailable: true }), "");
});
test("K1.7 busy or disconnected navigation disables each row action", () => {
  assert.equal(
    (render("hr", { busy: true }).match(/disabled=""/g) || []).length,
    3,
  );
  assert.equal(
    (render("hr", { connected: false }).match(/disabled=""/g) || []).length,
    3,
  );
});
test("K1.7 integration has no persistence or business commands and keeps destination revalidation", () => {
  const source =
    readFileSync("src/knowledgeSourceVersions.ts", "utf8") +
    readFileSync("src/KnowledgeSourceVersionLinks.tsx", "utf8");
  assert.doesNotMatch(
    source,
    /localStorage|indexedDB|runKnowledge|\.act\(|resetWorkspace|setEmployees/,
  );
  const panel = readFileSync("src/KnowledgePanel.tsx", "utf8");
  assert.match(panel, /KnowledgeSourceVersionLinks/);
  assert.match(
    panel,
    /resolveKnowledgeQueueTarget\(\s*role,\s*k,\s*knowledgeVersionTarget/,
  );
  assert.match(
    panel,
    /knowledgeVersionTarget.request === consumedRequest.current/,
  );
});
