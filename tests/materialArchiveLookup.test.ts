import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceContext, type Workspace } from "../src/context";
import { MaterialArchiveSearch } from "../src/MaterialArchiveSearch";
import { type Role } from "../src/workflow";
import {
  visibleMaterials,
  type MaterialArchive,
  type MaterialState,
} from "../src/employeeMaterials";
import {
  emptyArchiveFilters,
  lookupMaterialArchives,
  type ArchiveFilters,
} from "../src/materialArchiveLookup";

const record = (
  id: string,
  patch: Partial<MaterialArchive> = {},
): MaterialArchive => ({
  id,
  employee: {
    id: "VN-007",
    name: "Bùi Thị Ngọc",
    department: "quality",
    job: "qc",
    birth: "",
  },
  source: { name: "同名-Hồ-sơ.txt", format: "txt", text: "PRIVATE_RAW" },
  kind: "resume",
  evidence: [
    {
      field: "education",
      value: "PRIVATE_EVIDENCE",
      location: 1,
      excerpt: "PRIVATE_EXCERPT",
    },
  ],
  proposed: { education: "PRIVATE_PROPOSED" },
  reason: "PRIVATE_REASON",
  shareOwn: true,
  supersedes: "",
  actor: "hr",
  at: "2026-12-07T00:00:00.000Z",
  ...patch,
});
const state: MaterialState = {
  version: 7,
  archives: [
    record("old"),
    record("new", {
      supersedes: "old",
      source: { name: "新版.txt", text: "PRIVATE_RAW", format: "txt" },
    }),
    record("contract", { kind: "contract" }),
    record("withdrawn-old", { kind: "certificate" }),
    record("withdrawn-new", {
      kind: "certificate",
      supersedes: "withdrawn-old",
    }),
    record("colleague", {
      employee: {
        id: "VN-001",
        name: "合成同事",
        department: "hr",
        job: "hr",
        birth: "",
      },
    }),
  ],
  withdrawals: [
    {
      archiveId: "withdrawn-new",
      actor: "hr",
      reason: "PRIVATE_WITHDRAWAL",
      at: "2026-12-07T01:00:00.000Z",
    },
  ],
};
const lookup = (patch: Partial<ArchiveFilters> = {}, employeeId = "") =>
  lookupMaterialArchives(
    "hr",
    "ready",
    state.archives,
    state.withdrawals,
    employeeId,
    { ...emptyArchiveFilters(), ...patch },
  )!;
const ids = (patch: Partial<ArchiveFilters> = {}, employeeId = "") =>
  lookup(patch, employeeId).matches.map((r) => r.archive.id);

test("K2.2 defaults preserve all records in original order", () => {
  assert.deepEqual(
    ids(),
    state.archives.map((a) => a.id),
  );
  assert.equal(lookup().total, 6);
});
test("K2.2 current excludes replaced and withdrawn records", () =>
  assert.deepEqual(ids({ status: "current" }), [
    "new",
    "contract",
    "colleague",
  ]));
test("K2.2 withdrawn successor does not restore old version", () =>
  assert.deepEqual(ids({ status: "historical" }), ["old", "withdrawn-old"]));
test("K2.2 withdrawn status is distinct", () =>
  assert.deepEqual(ids({ status: "withdrawn" }), ["withdrawn-new"]));
test("K2.2 withdrawal takes precedence even on replaced versions", () => {
  const result = lookupMaterialArchives(
    "hr",
    "ready",
    state.archives,
    [...state.withdrawals, { ...state.withdrawals[0], archiveId: "old" }],
    "",
    emptyArchiveFilters(),
  )!;
  assert.equal(
    result.matches.find((r) => r.archive.id === "old")?.status,
    "withdrawn",
  );
});
test("K2.2 status resolved before filename query hides successor", () => {
  assert.deepEqual(
    ids({ query: "同名", status: "current", kind: "resume" }, "VN-007"),
    [],
  );
  assert.deepEqual(
    ids({ query: "同名", status: "historical", kind: "resume" }, "VN-007"),
    ["old"],
  );
});
test("K2.2 type and lifecycle filters combine", () =>
  assert.deepEqual(ids({ kind: "certificate", status: "historical" }), [
    "withdrawn-old",
  ]));
test("K2.2 employee range applies to totals and matches", () => {
  assert.equal(lookup({ query: "不存在" }, "VN-007").total, 5);
  assert.deepEqual(ids({}, "VN-001"), ["colleague"]);
  assert.deepEqual(ids({ query: "colleague" }, "VN-007"), []);
});
for (const [query, expected] of [
  ["new", ["new", "withdrawn-new"]],
  ["vn-001", ["colleague"]],
  [
    "  BÙI THỊ NGỌC  ",
    ["old", "new", "contract", "withdrawn-old", "withdrawn-new"],
  ],
  [
    "Hồ-sơ".normalize("NFD"),
    ["old", "contract", "withdrawn-old", "withdrawn-new", "colleague"],
  ],
  ["同名", ["old", "contract", "withdrawn-old", "withdrawn-new", "colleague"]],
  ["   ", state.archives.map((a) => a.id)],
] as const)
  test(`K2.2 metadata lookup ${query}`, () =>
    assert.deepEqual(ids({ query }), expected));
for (const query of [
  "PRIVATE_RAW",
  "PRIVATE_EVIDENCE",
  "PRIVATE_EXCERPT",
  "PRIVATE_PROPOSED",
  "PRIVATE_REASON",
  "PRIVATE_WITHDRAWAL",
  "2026-12-07",
  "quality",
  "hr",
  "qc",
])
  test(`K2.2 excludes non-search metadata ${query}`, () =>
    assert.deepEqual(ids({ query }), []));
test("K2.2 accent marks are not removed", () =>
  assert.deepEqual(ids({ query: "Bui Thi Ngoc" }), []));
test("K2.2 overlong query does not broaden or silently truncate lookup", () =>
  assert.deepEqual(ids({ query: " ".repeat(121) }), []));
test("K2.2 no match is not an empty employee range", () => {
  assert.equal(lookup({ query: "none" }).total, 6);
  assert.deepEqual(lookup({ query: "none" }).matches, []);
  assert.deepEqual(lookup({}, "VN-NOT-FOUND"), { total: 0, matches: [] });
});
test("K2.2 pure projection does not mutate archives, withdrawals or filters", () => {
  const before = JSON.stringify(state),
    filters = emptyArchiveFilters();
  lookupMaterialArchives(
    "hr",
    "ready",
    state.archives,
    state.withdrawals,
    "",
    filters,
  );
  assert.equal(JSON.stringify(state), before);
  assert.deepEqual(filters, emptyArchiveFilters());
});
test("K2.2 never manufactures records absent from authorized input", () => {
  assert.deepEqual(
    lookupMaterialArchives(
      "hr",
      "ready",
      [],
      state.withdrawals,
      "",
      emptyArchiveFilters(),
    ),
    { total: 0, matches: [] },
  );
});
for (const role of ["manager", "successor", "employee"] as const)
  test(`K2.2 ${role} cannot obtain lookup counts or matches`, () =>
    assert.equal(
      lookupMaterialArchives(
        role,
        "ready",
        state.archives,
        state.withdrawals,
        "",
        emptyArchiveFilters(),
      ),
      null,
    ));
for (const status of ["loading", "blocked"] as const)
  test(`K2.2 ${status} suppresses cached counts and matches`, () =>
    assert.equal(
      lookupMaterialArchives(
        "hr",
        status,
        state.archives,
        state.withdrawals,
        "",
        emptyArchiveFilters(),
      ),
      null,
    ));
test("K2.2 original employee projection still omits colleague, history and withdrawn", () => {
  assert.deepEqual(
    visibleMaterials(state, "employee").map((a) => a.id),
    ["new", "contract"],
  );
});
function render(
  role: Role,
  status: "ready" | "loading" | "blocked" = "ready",
  vi = false,
) {
  return renderToStaticMarkup(
    createElement(
      WorkspaceContext.Provider,
      {
        value: {
          role,
          t: (zh: string, vn: string) => (vi ? vn : zh),
        } as Workspace,
      },
      createElement(MaterialArchiveSearch, {
        status,
        filters: {
          ...emptyArchiveFilters(),
          query: '<script>"PRIVATE"</script>',
        },
        onChange: () => {},
        count: 2,
        total: 6,
      }),
    ),
  );
}
test("K2.2 HR has metadata search, type/status controls and range count", () => {
  const html = render("hr");
  assert.match(html, /归档查找/);
  assert.match(html, /归档材料类型/);
  assert.match(html, /归档版本状态/);
  assert.match(html, /2 \/ 6 份归档/);
  assert.match(html, /maxLength="120"/);
  assert.doesNotMatch(html, /<script>|<form|确认归档|确认撤回/);
});
test("K2.2 Vietnamese controls use existing translation context", () =>
  assert.match(render("hr", "ready", true), /Tìm hồ sơ lưu/));
for (const role of ["manager", "successor", "employee"] as const)
  test(`K2.2 ${role} has no lookup markup`, () =>
    assert.equal(render(role), ""));
for (const status of ["loading", "blocked"] as const)
  test(`K2.2 ${status} has no cached toolbar markup`, () =>
    assert.equal(render("hr", status), ""));
test("K2.2 lookup has no persistence, HTML execution or business commands", () => {
  const helper = readFileSync(
    new URL("../src/materialArchiveLookup.ts", import.meta.url),
    "utf8",
  );
  const view = readFileSync(
    new URL("../src/MaterialArchiveSearch.tsx", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(
    helper + view,
    /dangerouslySetInnerHTML|localStorage|indexedDB|\.archive\(|\.withdraw\(|\.act\(/,
  );
});
