import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceContext, type Workspace } from "../src/context";
import {
  canReadAsset,
  emptyKnowledge,
  inspectText,
  runKnowledge,
  type Asset,
} from "../src/knowledge";
import type { Role } from "../src/workflow";
import {
  findKnowledgeIntakeDuplicates,
  type KnowledgeIntakeCandidate,
} from "../src/knowledgeIntakeDuplicates";
import { KnowledgeIntakeDuplicateCheck } from "../src/KnowledgeIntakeDuplicateCheck";

function asset(id: string, patch: Partial<Asset> = {}): Asset {
  const value: Asset = {
    id,
    name: "PRIVATE_NAME.txt",
    kind: "txt",
    text: "班车 K19_SYNTHETIC_TEXT",
    hash: "",
    creator: "hr",
    at: "2026-12-07T08:00:00Z",
    ...patch,
  };
  value.hash =
    patch.hash ?? createHash("sha256").update(value.text).digest("hex");
  return value;
}
const saved = asset("saved-full-id");
const fresh = asset("fresh-full-id");
const ready = (value = fresh): KnowledgeIntakeCandidate => ({
  status: "ready",
  asset: value,
});
const lookup = (
  assets: readonly Asset[] = [saved],
  candidates: readonly KnowledgeIntakeCandidate[] = [ready()],
  role: Role = "hr",
) => findKnowledgeIntakeDuplicates(role, "ready", false, assets, candidates);

test("K1.9 matches exact hash and preserves complete saved ID", () => {
  assert.deepEqual(lookup(), [
    {
      position: 1,
      stored: [{ id: saved.id, own: true, rejected: false }],
      batchPositions: [],
    },
  ]);
});
test("K1.9 renamed MD still matches original content hash", () => {
  assert.equal(
    lookup([saved], [ready(asset("md", { name: "other.md", kind: "md" }))])
      ?.length,
    1,
  );
});
test("K1.9 same filename different text is not duplicate", () => {
  assert.deepEqual(
    lookup([saved], [ready(asset("other", { text: "other" }))]),
    [],
  );
});
for (const text of [
  "班车 K19_SYNTHETIC_TEXT ",
  "班车 K19_SYNTHETIC_TEXT\n",
  "班车 k19_synthetic_text",
  "班车  K19_SYNTHETIC_TEXT",
]) {
  test(`K1.9 no extra normalization for ${JSON.stringify(text)}`, () => {
    assert.deepEqual(
      lookup([saved], [ready(asset("different", { text }))]),
      [],
    );
  });
}
test("K1.9 CRLF and LF are different hashes unlike K2", () => {
  assert.deepEqual(
    lookup(
      [asset("lf", { text: "班车\nK19" })],
      [ready(asset("crlf", { text: "班车\r\nK19" }))],
    ),
    [],
  );
});
test("K1.9 Unicode normalization is not applied", () => {
  assert.deepEqual(
    lookup(
      [asset("nfc", { text: "Xe đưa đón" })],
      [ready(asset("nfd", { text: "Xe đưa đón".normalize("NFD") }))],
    ),
    [],
  );
});
test("K1.9 input hash follows original inspected text including BOM removal", () => {
  const inspected = inspectText(
    "synthetic.txt",
    "\uFEFF班车 K19_SYNTHETIC_TEXT",
    "txt",
  );
  assert.equal(
    lookup([saved], [ready(asset("bom", { text: inspected }))])?.length,
    1,
  );
});
test("K1.9 all matching original records keep their order", () => {
  const records = [
    asset("second"),
    asset("first"),
    asset("not-same", { text: "other" }),
  ];
  assert.deepEqual(
    lookup(records)?.[0].stored.map((v) => v.id),
    ["second", "first"],
  );
});
test("K1.9 rejected same-content source remains in original duplicate scope", () => {
  assert.deepEqual(
    lookup([asset("rejected", { rejected: "PRIVATE_REASON" })])?.[0].stored,
    [{ id: "rejected", own: true, rejected: true }],
  );
});
test("K1.9 authorized other creator is marked readonly, not reusable own source", () => {
  assert.equal(
    lookup([asset("other", { creator: "manager" })])?.[0].stored[0].own,
    false,
  );
});
test("K1.9 never expands the controller's authorized projection", () => {
  const state = emptyKnowledge();
  state.assets = [
    asset("hr-private"),
    asset("manager-own", { creator: "manager", text: "other" }),
  ];
  const projection = state.assets.filter((a) =>
    canReadAsset(state, a, "manager"),
  );
  assert.deepEqual(
    lookup(
      projection,
      [ready(asset("manager-new", { creator: "manager" }))],
      "manager",
    ),
    [],
  );
});
test("K1.9 manager can check own authorized sources", () => {
  assert.equal(
    lookup(
      [asset("m-saved", { creator: "manager" })],
      [ready(asset("m-new", { creator: "manager" }))],
      "manager",
    )?.[0].stored[0].own,
    true,
  );
});
for (const role of ["successor", "employee"] as const) {
  test(`K1.9 ${role} cannot inspect metadata`, () =>
    assert.equal(lookup(undefined, undefined, role), null));
}
for (const status of ["loading", "blocked"] as const) {
  test(`K1.9 ${status} does not expose stale records`, () =>
    assert.equal(
      findKnowledgeIntakeDuplicates("hr", status, false, [saved], [ready()]),
      null,
    ));
}
test("K1.9 busy hides both existing and batch-only matches", () =>
  assert.equal(
    findKnowledgeIntakeDuplicates(
      "hr",
      "ready",
      true,
      [],
      [ready(), ready(asset("second"))],
    ),
    null,
  ));
test("K1.9 batch peers are symmetric and retain original slot positions", () => {
  const candidates: KnowledgeIntakeCandidate[] = [
    { status: "failed" },
    ready(),
    { status: "saved", asset: asset("already") },
    ready(asset("fourth")),
  ];
  assert.deepEqual(lookup([], candidates), [
    { position: 2, stored: [], batchPositions: [4] },
    { position: 4, stored: [], batchPositions: [2] },
  ]);
});
test("K1.9 one file does not duplicate itself", () =>
  assert.deepEqual(lookup([], [ready()]), []));
test("K1.9 detects saved and pending-batch matches independently", () => {
  assert.deepEqual(lookup([saved], [ready(), ready(asset("peer"))])?.[0], {
    position: 1,
    stored: [{ id: saved.id, own: true, rejected: false }],
    batchPositions: [2],
  });
});
test("K1.9 failed, reading and saved rows are not pending peers", () => {
  assert.deepEqual(
    lookup(
      [],
      [
        ready(),
        ...["failed", "reading", "saved"].map(
          (status) =>
            ({ status, asset: asset(status) }) as KnowledgeIntakeCandidate,
        ),
      ],
    ),
    [],
  );
});
test("K1.9 successfully saved row becomes original stored metadata on next pass", () => {
  assert.deepEqual(
    lookup([saved], [{ status: "saved", asset: saved }, ready()])?.[0],
    {
      position: 2,
      stored: [{ id: saved.id, own: true, rejected: false }],
      batchPositions: [],
    },
  );
});
test("K1.9 no saved or pending data gives no positive result", () =>
  assert.deepEqual(lookup([], []), []));
test("K1.9 duplicate saved IDs fail closed", () =>
  assert.equal(lookup([saved, saved]), null));
test("K1.9 duplicate pending IDs fail closed", () =>
  assert.equal(lookup([], [ready(), ready()]), null));
test("K1.9 absent ready asset fails closed", () =>
  assert.equal(lookup([], [{ status: "ready" }]), null));
test("K1.9 wrong pending creator fails closed", () =>
  assert.equal(
    lookup([], [ready(asset("wrong", { creator: "manager" }))]),
    null,
  ));
test("K1.9 invalid pending hash fails closed", () =>
  assert.equal(
    lookup([], [ready(asset("invalid", { hash: "A".repeat(64) }))]),
    null,
  ));
test("K1.9 output excludes source names, body, digest, author, reasons and timestamp", () => {
  const result = lookup([asset("rejected-id", { rejected: "PRIVATE_REASON" })]);
  assert.deepEqual(Object.keys(result![0]).sort(), [
    "batchPositions",
    "position",
    "stored",
  ]);
  assert.deepEqual(Object.keys(result![0].stored[0]).sort(), [
    "id",
    "own",
    "rejected",
  ]);
  const text = JSON.stringify(result);
  for (const secret of [
    saved.name,
    saved.text,
    saved.hash,
    saved.at,
    "PRIVATE_REASON",
  ])
    assert.ok(!text.includes(secret));
});
test("K1.9 does not mutate sources or pending candidates", () => {
  const sources = [saved],
    candidates = [ready(), ready(asset("peer"))];
  const before = structuredClone({ sources, candidates });
  lookup(sources, candidates);
  assert.deepEqual({ sources, candidates }, before);
});
test("K1.9 advisory does not change original duplicate-save refusal including rejected assets", () => {
  let state = runKnowledge(emptyKnowledge(), "hr", {
    type: "intake",
    asset: saved,
  });
  state = runKnowledge(state, "hr", {
    type: "reject",
    assetId: saved.id,
    reason: "SYNTHETIC_REASON",
  });
  const before = structuredClone(state);
  assert.equal(lookup(state.assets)?.length, 1);
  assert.throws(
    () => runKnowledge(state, "hr", { type: "intake", asset: fresh }),
    /相同内容/,
  );
  assert.deepEqual(state, before);
});
function render(role: Role, language: "zh" | "vi", sources = [saved]) {
  return renderToStaticMarkup(
    createElement(
      WorkspaceContext.Provider,
      {
        value: {
          role,
          t: (zh: string, vi: string) => (language === "zh" ? zh : vi),
        } as Workspace,
      },
      createElement(KnowledgeIntakeDuplicateCheck, {
        status: "ready",
        busy: false,
        assets: sources,
        candidates: [ready()],
      }),
    ),
  );
}
test("K1.9 positive UI starts collapsed, with no hidden metadata or action controls", () => {
  const html = render("hr", "zh");
  assert.ok(html.includes("1 份待保存资料"));
  assert.ok(!html.includes('open=""'));
  for (const token of [
    saved.id,
    saved.text,
    saved.name,
    "<button",
    "<input",
    "<textarea",
  ])
    assert.ok(!html.includes(token));
});
test("K1.9 Vietnamese UI uses the same positive-only rule", () => {
  assert.ok(render("hr", "vi").includes("tài liệu chờ lưu"));
  assert.equal(render("hr", "vi", []), "");
});
test("K1.9 nonmaintainer UI is absent even with injected sources", () => {
  assert.equal(render("employee", "zh"), "");
  assert.equal(render("successor", "vi"), "");
});
