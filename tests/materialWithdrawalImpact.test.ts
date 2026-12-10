import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceContext, type Workspace } from "../src/context";
import { MaterialWithdrawalCheck } from "../src/MaterialWithdrawalCheck";
import {
  archiveMaterial,
  emptyMaterials,
  visibleMaterials,
  withdrawMaterial,
  type MaterialArchive,
  type MaterialState,
} from "../src/employeeMaterials";
import { createFlow, type Role } from "../src/workflow";
import { previewMaterialWithdrawal } from "../src/materialWithdrawalImpact";

const flow = createFlow();
const employee = flow.employees.find((e) => e.id === "VN-007")!;
let state = emptyMaterials();
function add(token: string, supersedes = "", shareOwn = true) {
  state = archiveMaterial(
    state,
    "hr",
    employee,
    {
      source: {
        name: "K29_PRIVATE_SAME_FILE.txt",
        format: "txt",
        text: `工号: ${employee.id}\n姓名: ${employee.name}\n教育经历: K29_RAW_${token}`,
      },
      kind: "resume",
      proposed: { name: employee.name, education: `K29_PROPOSED_${token}` },
      reason: "K29_PRIVATE_REASON",
      shareOwn,
      supersedes,
      synthetic: true,
      confirmedPerson: true,
    },
    "2026-12-08T01:00:00.000Z",
  );
  return state.archives.at(-1)!;
}
const old = add("OLD"),
  current = add("CURRENT", old.id),
  independent = add("OTHER"),
  privateArchive = add("PRIVATE", "", false);
const preview = (
  id = current.id,
  archives: readonly MaterialArchive[] = state.archives,
  withdrawals: MaterialState["withdrawals"] = [],
) => previewMaterialWithdrawal("hr", "ready", false, archives, withdrawals, id);
const valid = (value = preview()) => {
  assert.ok(value?.available);
  return value;
};

test("K2.9 exact selected ID remains target despite same filename and time", () => {
  assert.equal(valid().target.id, current.id);
  assert.equal(valid(preview(independent.id)).target.id, independent.id);
});
test("K2.9 current archive has no inferred successor", () => {
  assert.equal(valid().target.status, "current");
  assert.equal(valid().successor, null);
});
test("K2.9 historical target keeps its own ID and direct explicit successor", () => {
  const result = valid(preview(old.id));
  assert.equal(result.target.id, old.id);
  assert.equal(result.target.status, "historical");
  assert.deepEqual(result.successor, { id: current.id, withdrawn: false });
});
test("K2.9 withdrawn successor does not restore predecessor", () => {
  const next = withdrawMaterial(state, "hr", current.id, "SYNTHETIC");
  const result = valid(preview(old.id, next.archives, next.withdrawals));
  assert.equal(result.target.status, "historical");
  assert.deepEqual(result.successor, { id: current.id, withdrawn: true });
  assert.ok(!visibleMaterials(next, "employee").some((a) => a.id === old.id));
});
test("K2.9 saved sharing false is distinct from current status", () => {
  assert.equal(valid(preview(privateArchive.id)).target.shareOwn, false);
  assert.equal(valid(preview(privateArchive.id)).target.status, "current");
});
test("K2.9 historical saved sharing is not current readability", () => {
  assert.equal(valid(preview(old.id)).target.shareOwn, true);
  assert.ok(!visibleMaterials(state, "employee").some((a) => a.id === old.id));
});
test("K2.9 returns only necessary saved target metadata", () => {
  assert.deepEqual(valid().target, {
    id: current.id,
    employeeId: employee.id,
    kind: "resume",
    at: current.at,
    shareOwn: true,
    status: "current",
  });
});
test("K2.9 missing exact target fails closed without another archive", () =>
  assert.deepEqual(preview("MISSING"), { available: false }));
for (const id of [current.id.slice(0, -1), ` ${current.id}`, current.id + " "])
  test(`K2.9 no partial or padded ID fallback ${JSON.stringify(id)}`, () =>
    assert.deepEqual(preview(id), { available: false }));
test("K2.9 empty selection has no tool", () => assert.equal(preview(""), null));
test("K2.9 duplicate IDs fail closed", () =>
  assert.deepEqual(preview(current.id, [...state.archives, current]), {
    available: false,
  }));
test("K2.9 multiple successors fail closed", () =>
  assert.deepEqual(
    preview(old.id, [...state.archives, { ...current, id: "AMBIGUOUS" }]),
    { available: false },
  ));
test("K2.9 wrong-person successor cannot describe a valid history", () =>
  assert.deepEqual(
    preview(
      old.id,
      state.archives.map((a) =>
        a.id === current.id
          ? { ...a, employee: { ...a.employee, id: "VN-008" } }
          : a,
      ),
    ),
    { available: false },
  ));
test("K2.9 wrong-kind successor fails closed", () =>
  assert.deepEqual(
    preview(
      old.id,
      state.archives.map((a) =>
        a.id === current.id ? { ...a, kind: "contract" } : a,
      ),
    ),
    { available: false },
  ));
test("K2.9 self-reference is not historical metadata", () =>
  assert.deepEqual(
    preview(current.id, [{ ...current, supersedes: current.id }]),
    { available: false },
  ));
for (const patch of [
  { at: "invalid" },
  { kind: "unknown" },
  { shareOwn: undefined },
  { employee: { ...employee, id: "" } },
])
  test(`K2.9 invalid target metadata ${Object.keys(patch)[0]} fails closed`, () =>
    assert.deepEqual(
      preview(current.id, [{ ...current, ...patch } as MaterialArchive]),
      { available: false },
    ));
test("K2.9 already withdrawn target has no repeat tool", () => {
  const next = withdrawMaterial(state, "hr", current.id, "SYNTHETIC");
  assert.equal(preview(current.id, next.archives, next.withdrawals), null);
});
for (const role of ["manager", "employee", "successor"] as Role[])
  test(`K2.9 ${role} cannot see impact metadata`, () =>
    assert.equal(
      previewMaterialWithdrawal(
        role,
        "ready",
        false,
        state.archives,
        [],
        current.id,
      ),
      null,
    ));
for (const status of ["loading", "blocked"] as const)
  test(`K2.9 ${status} hides stale metadata`, () =>
    assert.equal(
      previewMaterialWithdrawal(
        "hr",
        status,
        false,
        state.archives,
        [],
        current.id,
      ),
      null,
    ));
test("K2.9 busy hides impact", () =>
  assert.equal(
    previewMaterialWithdrawal(
      "hr",
      "ready",
      true,
      state.archives,
      [],
      current.id,
    ),
    null,
  ));
test("K2.9 preview is readonly and does not change flow or material state", () => {
  const before = structuredClone({ state, flow });
  preview();
  preview(old.id);
  assert.deepEqual({ state, flow }, before);
});
test("K2.9 minimizes output without body, proposals, filename, name or reasons", () => {
  const text = JSON.stringify(valid(preview(old.id)));
  for (const token of [
    old.source.text,
    old.source.name,
    old.reason,
    old.proposed.education!,
    old.employee.name,
    "evidence",
    "canWithdraw",
    "risk",
  ])
    assert.ok(!text.includes(token));
  assert.deepEqual(Object.keys(valid()).sort(), [
    "available",
    "successor",
    "target",
  ]);
});
test("K2.9 original withdrawal of current preserves every archive and other reading", () => {
  const next = withdrawMaterial(state, "hr", current.id, " SYNTHETIC_REASON ");
  assert.deepEqual(next.archives, state.archives);
  assert.equal(next.version, state.version + 1);
  assert.equal(next.withdrawals.at(-1)?.reason, "SYNTHETIC_REASON");
  const readable = visibleMaterials(next, "employee").map((a) => a.id);
  assert.ok(!readable.includes(current.id) && !readable.includes(old.id));
  assert.ok(readable.includes(independent.id));
});
test("K2.9 original historical withdrawal leaves successor and independent readable", () => {
  const next = withdrawMaterial(state, "hr", old.id, "SYNTHETIC");
  assert.deepEqual(next.archives, state.archives);
  const readable = visibleMaterials(next, "employee").map((a) => a.id);
  assert.ok(readable.includes(current.id) && readable.includes(independent.id));
});
test("K2.9 preview does not bypass original reason or role restrictions", () => {
  preview();
  assert.throws(() => withdrawMaterial(state, "hr", current.id, " "));
  assert.throws(() =>
    withdrawMaterial(state, "manager", current.id, "SYNTHETIC"),
  );
});
function render(
  role: Role,
  lang: "zh" | "vi",
  status: "ready" | "loading" | "blocked" = "ready",
) {
  return renderToStaticMarkup(
    createElement(
      WorkspaceContext.Provider,
      {
        value: {
          role,
          t: (zh: string, vi: string) => (lang === "zh" ? zh : vi),
        } as Workspace,
      },
      createElement(MaterialWithdrawalCheck, {
        selectedId: current.id,
        status,
        busy: false,
        archives: state.archives,
        withdrawals: [],
      }),
    ),
  );
}
test("K2.9 UI is collapsed with no metadata or action controls in initial DOM", () => {
  const html = render("hr", "zh");
  assert.ok(html.includes("核对撤回这份归档的影响"));
  for (const token of [
    current.id,
    employee.id,
    current.source.text,
    "<button",
    "<textarea",
    "<input",
    'open=""',
  ])
    assert.ok(!html.includes(token));
});
test("K2.9 Vietnamese label is available without translating saved values", () =>
  assert.ok(render("hr", "vi").includes("Đối chiếu tác động rút")));
test("K2.9 non-HR and failed-read UI are absent", () => {
  for (const role of ["manager", "employee", "successor"] as Role[])
    assert.equal(render(role, "zh"), "");
  assert.equal(render("hr", "zh", "blocked"), "");
});
