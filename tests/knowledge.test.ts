import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  audienceLabels,
  canReadAsset,
  canReadRevision,
  categorySuggestion,
  emptyKnowledge,
  inspectText,
  knowledgeDay,
  publishedKnowledge,
  runKnowledge,
  validKnowledge,
  type Asset,
  type KnowledgeCommand,
  type KnowledgeState,
  type Revision,
} from "../src/knowledge";
import { knowledgeDatabaseName } from "../src/knowledgeStore";
import type { Role } from "../src/workflow";

const day = "2026-12-04";
function asset(
  text = "班车安排\n路线 A，18:00",
  actor: "hr" | "manager" = "hr",
  name = "班车.txt",
): Asset {
  return {
    id: crypto.randomUUID(),
    name,
    kind: "txt",
    text,
    creator: actor,
    hash: createHash("sha256").update(text).digest("hex"),
    at: `${day}T02:00:00.000Z`,
  };
}
const act = (s: KnowledgeState, role: Role, c: KnowledgeCommand, date = day) =>
  runKnowledge(s, role, c, date);
function drafted(actor: "hr" | "manager" = "hr") {
  const a = asset(undefined, actor);
  let s = act(emptyKnowledge(), actor, { type: "intake", asset: a });
  s = act(s, actor, { type: "draft", assetId: a.id });
  return s;
}
function edited(s: KnowledgeState, changes: Partial<Revision> = {}) {
  const r = s.revisions.at(-1)!;
  return act(s, r.author, {
    type: "edit",
    id: r.id,
    fields: {
      title: "班车安排",
      category: "welfare",
      body: r.body,
      tags: "班车",
      audience: "all",
      start: day,
      end: "",
      sourceLabel: "合成企业服务表（已审校）",
      sourceLocation: "文本行 1–2",
      sourcesConfirmed: true,
      ...changes,
    },
  });
}
function published() {
  let s = edited(drafted());
  s = act(s, "hr", { type: "submit", id: s.revisions[0].id });
  return act(s, "manager", { type: "publish", id: s.revisions[0].id });
}
test("K1 empty namespace does not seed or mutate original data", () => {
  const s = emptyKnowledge();
  assert.ok(validKnowledge(s));
  assert.equal(s.version, 0);
  assert.deepEqual(s.assets, []);
  assert.deepEqual(s.articles, []);
  assert.equal(knowledgeDatabaseName("?demo=b2"), "ebox.knowledge.k1.b2");
  assert.equal(knowledgeDatabaseName("?demo=../../bad"), "ebox.knowledge.k1");
  assert.equal(knowledgeDatabaseName(""), "ebox.knowledge.k1");
});
test("K1 mutations are immutable and append traceable events", () => {
  const original = emptyKnowledge();
  const s = act(original, "hr", { type: "intake", asset: asset() });
  assert.equal(original.assets.length, 0);
  assert.equal(s.version, 1);
  assert.equal(s.events.length, 1);
});
test("K1 worker and successor cannot intake, edit, publish or withdraw", () => {
  for (const role of ["employee", "successor"] as const) {
    const s = published();
    for (const c of [
      { type: "intake", asset: asset() },
      { type: "edit", id: s.revisions[0].id, fields: {} },
      { type: "publish", id: s.revisions[0].id },
      { type: "withdraw", articleId: s.articles[0].id, reason: "x" },
    ] as KnowledgeCommand[])
      assert.throws(() => act(s, role, c));
  }
});
test("K1 same contents duplicate even with another name; same name different contents allowed", () => {
  const a = asset();
  const s = act(emptyKnowledge(), "hr", { type: "intake", asset: a });
  assert.throws(() =>
    act(s, "hr", { type: "intake", asset: asset(a.text, "hr", "另名.txt") }),
  );
  assert.equal(
    act(s, "hr", { type: "intake", asset: asset("另一条路线", "hr", a.name) })
      .assets.length,
    2,
  );
});
test("K1 duplicate detection cannot disclose another actor's private source", () => {
  const s = act(emptyKnowledge(), "hr", { type: "intake", asset: asset() });
  assert.equal(canReadAsset(s, s.assets[0], "manager"), false);
  assert.equal(
    act(s, "manager", { type: "intake", asset: asset(undefined, "manager") })
      .assets.length,
    2,
  );
});
test("K1 parsing handles BOM, quotes and multiline CSV without executing content", () => {
  const text = '\uFEFF站点,说明\r\nA,"18:00,晚班"\r\nB,"两行\n内容"';
  assert.equal(inspectText("班车.csv", text, "csv"), text.slice(1));
  assert.throws(() => inspectText("bad.csv", 'a,"unclosed', "csv"));
  assert.equal(
    inspectText("unsafe.md", "<script>window.evil=1</script>\n=1+1", "md"),
    "<script>window.evil=1</script>\n=1+1",
  );
});
test("K1 empty, binary, oversize and recognized sensitive content are rejected", () => {
  for (const text of [
    "   ",
    "\u0000binary",
    "x".repeat(2 * 1024 * 1024 + 1),
    "劳动合同",
    "số tài khoản: 123",
  ])
    assert.throws(() => inspectText("sample.txt", text, "txt"));
});
test("K1 rule suggestion is explicit and unmatched text remains unclassified", () => {
  assert.equal(categorySuggestion("xe đưa đón 18:00")?.category, "welfare");
  assert.equal(categorySuggestion("班车安排")?.category, "welfare");
  assert.equal(categorySuggestion("unrelated fragment"), null);
});
test("K1 source rejection requires owner, reason and unlinked material", () => {
  let s = act(emptyKnowledge(), "hr", { type: "intake", asset: asset() });
  const id = s.assets[0].id;
  assert.throws(() =>
    act(s, "manager", { type: "reject", assetId: id, reason: "x" }),
  );
  assert.throws(() =>
    act(s, "hr", { type: "reject", assetId: id, reason: " " }),
  );
  s = act(s, "hr", { type: "reject", assetId: id, reason: "不适用" });
  assert.throws(() => act(s, "hr", { type: "draft", assetId: id }));
  const d = drafted();
  assert.throws(() =>
    act(d, "hr", { type: "reject", assetId: d.assets[0].id, reason: "x" }),
  );
});
test("K1 draft generation is idempotent and source cannot be taken by another actor", () => {
  const s = drafted();
  assert.throws(() => act(s, "hr", { type: "draft", assetId: s.assets[0].id }));
  assert.throws(() =>
    act(s, "manager", { type: "draft", assetId: s.assets[0].id }),
  );
  assert.equal(s.revisions[0].body, s.assets[0].text);
});
test("K1 submission requires explicit class, audience, sources and actual effective dates", () => {
  const s = drafted();
  const id = s.revisions[0].id;
  assert.throws(() => act(s, "hr", { type: "submit", id }));
  for (const change of [
    { category: "" },
    { audience: "" },
    { sourceLabel: "" },
    { sourcesConfirmed: false },
    { start: "2026-12-05" },
    { start: "2026-02-30" },
    { end: "2026-12-03" },
  ]) {
    const invalid = edited(s, change as Partial<Revision>);
    assert.throws(() => act(invalid, "hr", { type: "submit", id }));
  }
});
test("K1 submitted version cannot be edited and no peer can modify author", () => {
  let s = edited(drafted());
  const id = s.revisions[0].id;
  const fields = {
    ...s.revisions[0],
    title: "changed",
    author: "manager",
  } as never;
  assert.throws(() => act(s, "manager", { type: "edit", id, fields }));
  const safe = act(s, "hr", { type: "edit", id, fields });
  assert.equal(safe.revisions[0].author, "hr");
  s = act(s, "hr", { type: "submit", id });
  assert.throws(() => act(s, "hr", { type: "edit", id, fields }));
});
test("K1 manager author cannot self-review; HR cannot publish", () => {
  let s = edited(drafted("manager"));
  const id = s.revisions[0].id;
  s = act(s, "manager", { type: "submit", id });
  assert.throws(() => act(s, "manager", { type: "publish", id }));
  assert.throws(() => act(s, "hr", { type: "publish", id }));
});
test("K1 return reason and resubmission preserve history and original content", () => {
  let s = edited(drafted());
  const id = s.revisions[0].id;
  s = act(s, "hr", { type: "submit", id });
  assert.throws(() => act(s, "manager", { type: "return", id, reason: "" }));
  s = act(s, "manager", { type: "return", id, reason: "核对日期" });
  assert.equal(s.revisions[0].reason, "核对日期");
  s = act(s, "hr", { type: "submit", id });
  assert.equal(s.assets[0].text, "班车安排\n路线 A，18:00");
  assert.ok(
    s.events.some((e) => e.action === "return" && e.note === "核对日期"),
  );
});
test("K1 cancel submission is owner-only and returns the same draft", () => {
  let s = edited(drafted());
  const id = s.revisions[0].id;
  s = act(s, "hr", { type: "submit", id });
  assert.throws(() => act(s, "manager", { type: "cancel", id }));
  s = act(s, "hr", { type: "cancel", id });
  assert.equal(s.revisions[0].status, "draft");
});
test("K1 staff see no drafts or private source even after publication", () => {
  const s = published();
  assert.equal(canReadAsset(s, s.assets[0], "employee"), false);
  assert.equal(canReadRevision(s, s.revisions[0], "employee"), false);
  assert.equal(publishedKnowledge(s, "employee", day).length, 1);
});
test("K1 explicit audience and inclusive end date govern published reading", () => {
  let s = edited(drafted(), { audience: "night", end: day });
  const id = s.revisions[0].id;
  s = act(s, "hr", { type: "submit", id });
  s = act(s, "manager", { type: "publish", id });
  assert.equal(publishedKnowledge(s, "employee", day).length, 0);
  assert.equal(publishedKnowledge(s, "successor", day).length, 1);
  assert.equal(publishedKnowledge(s, "successor", "2026-12-05").length, 0);
  assert.equal(Object.keys(audienceLabels).length, 3);
});
test("K1 publication rechecks current date and repeated publication fails", () => {
  let s = edited(drafted(), { end: day });
  const id = s.revisions[0].id;
  s = act(s, "hr", { type: "submit", id });
  assert.throws(() => act(s, "manager", { type: "publish", id }, "2026-12-05"));
  s = act(s, "manager", { type: "publish", id });
  assert.throws(() => act(s, "manager", { type: "publish", id }));
});
test("K1 next draft keeps valid old version until new version is published", () => {
  let s = published();
  const old = s.revisions[0];
  s = act(s, "hr", { type: "next", id: old.id });
  const next = s.revisions[1];
  assert.equal(publishedKnowledge(s, "employee", day)[0].id, old.id);
  assert.throws(() => act(s, "hr", { type: "next", id: old.id }));
  s = edited(s, { body: "班车安排\n路线 A，19:00" });
  s = act(s, "hr", { type: "submit", id: next.id });
  s = act(s, "manager", { type: "publish", id: next.id });
  assert.equal(s.revisions[0].body, old.body);
  assert.equal(s.revisions[0].status, "superseded");
  assert.equal(
    publishedKnowledge(s, "employee", day)[0].body,
    "班车安排\n路线 A，19:00",
  );
  assert.ok(validKnowledge(s));
});
test("K1 new file updates original article without silently overwriting old source", () => {
  let s = published();
  const old = s.assets[0];
  const a = asset("班车 v2，19:00");
  s = act(s, "hr", { type: "intake", asset: a });
  s = act(s, "hr", {
    type: "draft",
    assetId: a.id,
    articleId: s.articles[0].id,
  });
  assert.equal(s.articles.length, 1);
  assert.equal(s.revisions[1].number, 2);
  assert.equal(s.assets[0].text, old.text);
  assert.deepEqual(s.revisions[1].sourceIds, [a.id]);
});
test("K1 withdrawal removes employee access while preserving all history", () => {
  const original = published();
  const id = original.articles[0].id;
  assert.throws(() =>
    act(original, "hr", { type: "withdraw", articleId: id, reason: "x" }),
  );
  assert.throws(() =>
    act(original, "manager", { type: "withdraw", articleId: id, reason: " " }),
  );
  const s = act(original, "manager", {
    type: "withdraw",
    articleId: id,
    reason: "安排待复核",
  });
  assert.equal(publishedKnowledge(s, "employee", day).length, 0);
  assert.equal(s.revisions.length, 1);
  assert.equal(s.assets.length, 1);
  assert.ok(s.events.some((e) => e.note === "安排待复核"));
});
test("K1 same title in same scope requires explicit original-article update", () => {
  let s = published();
  const a = asset("新的班车安排");
  s = act(s, "hr", { type: "intake", asset: a });
  s = act(s, "hr", { type: "draft", assetId: a.id });
  s = edited(s);
  assert.throws(() => act(s, "hr", { type: "submit", id: s.revisions[1].id }));
});
test("K1 malformed records and broken links fail without replacement", () => {
  const s = published();
  assert.ok(validKnowledge(JSON.parse(JSON.stringify(s))));
  for (const mutate of [
    (v: KnowledgeState) => {
      v.articles[0].current = "missing";
    },
    (v: KnowledgeState) => {
      v.revisions[0].sourceIds = ["missing"];
    },
    (v: KnowledgeState) => {
      v.revisions[0].reviewer = "hr";
    },
    (v: KnowledgeState) => {
      v.revisions[0].author = "manager";
    },
    (v: KnowledgeState) => {
      v.revisions[0].sourcesConfirmed = false;
    },
    (v: KnowledgeState) => {
      v.revisions[0].start = "2026-02-30";
    },
    (v: KnowledgeState) => {
      v.assets.push({ ...v.assets[0] });
    },
  ]) {
    const bad = structuredClone(s);
    mutate(bad);
    assert.equal(validKnowledge(bad), false);
  }
  for (const bad of [null, {}, [], { ...s, assets: null }])
    assert.equal(validKnowledge(bad), false);
});
test("K1 business day uses workspace Vietnam time, not host locale", () => {
  assert.equal(knowledgeDay(new Date("2026-12-03T18:00:00Z")), day);
});

test("K1 return and later edits retain the earlier submitted content snapshot", () => {
  let s = edited(drafted());
  const id = s.revisions[0].id;
  s = act(s, "hr", { type: "submit", id });
  const submitted = s.events.find((e) => e.action === "submit")!.snapshot!;
  s = act(s, "manager", { type: "return", id, reason: "重新整理正文" });
  s = edited(s, { body: "班车改为人工整理后的阅读正文" });
  assert.equal(
    s.events.find((e) => e.action === "submit")!.snapshot!.body,
    submitted.body,
  );
  assert.notEqual(s.revisions[0].body, submitted.body);
  assert.equal(s.assets[0].text, submitted.body);
});

test("K1 explicit original-source location is required, not an invented citation", () => {
  const s = edited(drafted(), { sourceLocation: "" });
  assert.throws(() => act(s, "hr", { type: "submit", id: s.revisions[0].id }));
});
