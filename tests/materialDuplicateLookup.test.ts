import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceContext, type Workspace } from "../src/context";
import { MaterialDuplicateCheck } from "../src/MaterialDuplicateCheck";
import {
  archiveMaterial,
  emptyMaterials,
  withdrawMaterial,
  type ArchiveInput,
  type MaterialArchive,
  type MaterialSource,
} from "../src/employeeMaterials";
import { createFlow, type Role } from "../src/workflow";
import { findSameMaterialText } from "../src/materialDuplicateLookup";

const employee = structuredClone(createFlow()).employees.find(
  (e) => e.id === "VN-007",
)!;
const source = (): MaterialSource => ({
  name: "synthetic.txt",
  format: "txt",
  text: `id: ${employee.id}\nname: ${employee.name}\neducation: PRIVATE_SOURCE_VALUE`,
});
const input = (patch: Partial<ArchiveInput> = {}): ArchiveInput => ({
  source: source(),
  kind: "resume",
  proposed: { name: employee.name, education: "PRIVATE_PROPOSED" },
  reason: "PRIVATE_REASON",
  shareOwn: true,
  supersedes: "",
  synthetic: true,
  confirmedPerson: true,
  ...patch,
});
function fixture() {
  let s = archiveMaterial(emptyMaterials(), "hr", employee, input());
  const old = s.archives[0].id;
  s = archiveMaterial(
    s,
    "hr",
    employee,
    input({
      supersedes: old,
      shareOwn: false,
      proposed: { name: employee.name, education: "PRIVATE_CORRECTION" },
    }),
  );
  return { s, old, next: s.archives[1].id };
}
const lookup = (records = fixture().s.archives, src = source()) =>
  findSameMaterialText("hr", "ready", false, records, [], employee, src)!;
for (const role of ["manager", "successor", "employee"] as const)
  test(`${role} cannot enumerate duplicate metadata`, () =>
    assert.equal(
      findSameMaterialText(
        role,
        "ready",
        false,
        fixture().s.archives,
        [],
        employee,
        source(),
      ),
      null,
    ));
for (const status of ["loading", "blocked"] as const)
  test(`${status} hides stale duplicate metadata`, () =>
    assert.equal(
      findSameMaterialText(
        "hr",
        status,
        false,
        fixture().s.archives,
        [],
        employee,
        source(),
      ),
      null,
    ));
test("busy hides metadata", () =>
  assert.equal(
    findSameMaterialText(
      "hr",
      "ready",
      true,
      fixture().s.archives,
      [],
      employee,
      source(),
    ),
    null,
  ));
test("no employee or no source produces no report", () => {
  assert.equal(
    findSameMaterialText("hr", "ready", false, [], [], undefined, source()),
    null,
  );
  assert.equal(
    findSameMaterialText("hr", "ready", false, [], [], employee),
    null,
  );
});
test("healthy empty archive projection is empty, not unavailable", () =>
  assert.deepEqual(lookup([]), []));
test("matches all original same-text versions in original order", () => {
  const { s, old, next } = fixture();
  assert.deepEqual(lookup(s.archives), [
    { id: old, kind: "resume", status: "historical" },
    { id: next, kind: "resume", status: "current" },
  ]);
});
test("withdrawal does not restore predecessor", () => {
  let { s, old, next } = fixture();
  s = withdrawMaterial(s, "hr", next, "PRIVATE_WITHDRAWAL");
  assert.deepEqual(
    findSameMaterialText(
      "hr",
      "ready",
      false,
      s.archives,
      s.withdrawals,
      employee,
      source(),
    ),
    [
      { id: old, kind: "resume", status: "historical" },
      { id: next, kind: "resume", status: "withdrawn" },
    ],
  );
});
test("different-text successor still makes matching predecessor historical", () => {
  const { s, old } = fixture();
  const records = s.archives.map((a, i) =>
    i
      ? {
          ...a,
          source: { ...a.source, text: a.source.text + "\nDIFFERENT_TEXT" },
        }
      : a,
  );
  assert.deepEqual(lookup(records), [
    { id: old, kind: "resume", status: "historical" },
  ]);
});
test("no list filters or suggested-value differences shrink duplicate check", () => {
  const { s } = fixture();
  assert.equal(lookup(s.archives).length, 2);
  assert.notEqual(
    s.archives[0].proposed.education,
    s.archives[1].proposed.education,
  );
});
test("new filename does not hide same text", () =>
  assert.equal(
    lookup(undefined, { ...source(), name: "renamed.md" }).length,
    2,
  ));
test("TXT and MD compare text, not extension", () =>
  assert.equal(lookup(undefined, { ...source(), format: "md" }).length, 2));
test("same filename but changed text is not a duplicate", () =>
  assert.deepEqual(
    lookup(undefined, { ...source(), text: source().text + "\nNEW_TEXT" }),
    [],
  ));
test("CRLF and outer whitespace follow original duplicate normalization", () =>
  assert.equal(
    lookup(undefined, {
      ...source(),
      text: " \n" + source().text.replace(/\n/g, "\r\n") + "\r\n\t",
    }).length,
    2,
  ));
test("internal spaces are not normalized", () =>
  assert.deepEqual(
    lookup(undefined, {
      ...source(),
      text: source().text.replace(
        "PRIVATE_SOURCE_VALUE",
        "PRIVATE  SOURCE_VALUE",
      ),
    }),
    [],
  ));
test("text case is not normalized", () =>
  assert.deepEqual(
    lookup(undefined, {
      ...source(),
      text: source().text.replace(
        "PRIVATE_SOURCE_VALUE",
        "private_source_value",
      ),
    }),
    [],
  ));
test("NFC-equal employee name still requires exact text for duplicate match", () =>
  assert.deepEqual(
    lookup(undefined, {
      ...source(),
      text: source().text.replace(
        employee.name,
        employee.name.normalize("NFD"),
      ),
    }),
    [],
  ));
test("material kind does not suppress same-text match", () => {
  const rows = fixture().s.archives.map((a) => ({
    ...a,
    kind: "contract" as const,
  }));
  assert.ok(lookup(rows).every((r) => r.kind === "contract"));
});
test("other employee records are excluded even when raw text happens to match", () => {
  const records = fixture().s.archives.map((a) => ({
    ...a,
    employee: { ...a.employee, id: "VN-008" },
  }));
  assert.deepEqual(lookup(records), []);
});
test("unknown selected employee or mismatched source never gets metadata", () =>
  assert.equal(
    findSameMaterialText(
      "hr",
      "ready",
      false,
      fixture().s.archives,
      [],
      { ...employee, id: "VN-008" },
      source(),
    ),
    null,
  ));
for (const text of [
  "No labels",
  source().text + "\nid: VN-008",
  source().text.replace(employee.name, "Wrong Person"),
])
  test(`original matching failure suppresses report: ${text.slice(-18)}`, () =>
    assert.equal(
      findSameMaterialText(
        "hr",
        "ready",
        false,
        fixture().s.archives,
        [],
        employee,
        { ...source(), text },
      ),
      null,
    ));
test("duplicate archive IDs fail closed", () => {
  const a = fixture().s.archives[0];
  assert.equal(
    findSameMaterialText("hr", "ready", false, [a, a], [], employee, source()),
    null,
  );
});
test("only identifiers, kind and lifecycle are returned, never raw fields or notes", () => {
  const result = JSON.stringify(lookup());
  assert.ok(
    !result.includes("PRIVATE") &&
      !result.includes(employee.name) &&
      !result.includes("synthetic.txt"),
  );
});
test("source, employees, proposals and archive history are unchanged", () => {
  const { s } = fixture(),
    src = source(),
    before = JSON.stringify({ s, src, employee });
  lookup(s.archives, src);
  assert.equal(JSON.stringify({ s, src, employee }), before);
});
test("preflight is advisory: original save still rejects independent duplicate", () => {
  const { s } = fixture();
  assert.equal(lookup(s.archives).length, 2);
  assert.throws(() => archiveMaterial(s, "hr", employee, input()), /相同原文/);
});
test("original explicit revision review can retain same text with corrected proposals", () => {
  const { s, next } = fixture();
  const n = archiveMaterial(
    s,
    "hr",
    employee,
    input({
      supersedes: next,
      proposed: { name: employee.name, education: "MANUAL_CORRECTION" },
    }),
  );
  assert.equal(n.version, s.version + 1);
  assert.equal(lookup(n.archives).length, 3);
});
function render(
  role: Role,
  values: MaterialArchive[],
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
      createElement(MaterialDuplicateCheck, {
        status,
        busy: false,
        archives: values,
        withdrawals: [],
        employee,
        source: source(),
      }),
    ),
  );
}
for (const role of ["manager", "successor", "employee"] as const)
  test(`UI does not expose counts or identifiers for ${role}`, () =>
    assert.equal(render(role, fixture().s.archives), ""));
test("HR positive notice is collapsed, has no write action or hidden metadata", () => {
  const { s } = fixture(),
    html = render("hr", s.archives);
  assert.ok(html.includes("已有 2 份相同文本归档"));
  assert.ok(
    !html.includes(" open=") &&
      !html.includes("<button") &&
      !html.includes("<input") &&
      !html.includes("PRIVATE"),
  );
  assert.ok(!html.includes(s.archives[0].id));
});
test("Vietnamese positive notice uses original count", () =>
  assert.ok(
    render("hr", fixture().s.archives, "ready", true).includes(
      "Có 2 bản lưu cùng văn bản",
    ),
  ));
test("blocked and no matches do not display a clean-bill claim", () => {
  assert.equal(render("hr", fixture().s.archives, "blocked"), "");
  assert.equal(render("hr", []), "");
});
