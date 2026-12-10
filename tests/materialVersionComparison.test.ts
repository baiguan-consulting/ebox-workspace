import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { WorkspaceContext, type Workspace } from "../src/context";
import { MaterialArchiveComparison } from "../src/MaterialArchiveComparison";
import {
  materialFields,
  type MaterialArchive,
  type MaterialState,
} from "../src/employeeMaterials";
import { compareMaterialVersions } from "../src/materialVersionComparison";
import type { Role } from "../src/workflow";

function archive(
  id: string,
  patch: Partial<MaterialArchive> = {},
): MaterialArchive {
  return {
    id,
    employee: {
      id: "VN-007",
      name: "合成员工",
      department: "quality",
      job: "qc",
      birth: "",
    },
    kind: "resume",
    source: { name: "同名.txt", format: "txt", text: "PRIVATE_RAW" },
    evidence: [
      {
        field: "education",
        value: "PRIVATE_EVIDENCE",
        excerpt: "PRIVATE_EXCERPT",
        location: 1,
      },
    ],
    proposed: { education: "旧建议" },
    reason: "PRIVATE_REASON",
    shareOwn: false,
    supersedes: "",
    actor: "hr",
    at: "2026-12-07T00:00:00.000Z",
    ...patch,
  };
}
const first = archive("first"),
  second = archive("second", {
    supersedes: "first",
    proposed: { education: "新建议" },
    shareOwn: true,
  }),
  third = archive("third", {
    supersedes: "second",
    proposed: { education: "再次修正" },
  });
const compare = (
  values = [first, second],
  id = "second",
  withdrawals: MaterialState["withdrawals"] = [],
) => compareMaterialVersions("hr", "ready", values, withdrawals, id)!;
test("K2.3 compares the explicitly linked immediate predecessor only", () => {
  const result = compare([first, second, third], "third");
  assert.equal(result.baseline?.id, "second");
  assert.deepEqual(result.changes, [
    { field: "education", before: "新建议", after: "再次修正" },
  ]);
});
test("K2.3 independent material does not infer a baseline from same filename or kind", () => {
  const result = compare([first, archive("independent")], "independent");
  assert.equal(result.baseline, null);
  assert.equal(result.noBaseline, "independent");
  assert.deepEqual(result.changes, []);
  assert.equal(result.source, null);
});
test("K2.3 missing linked predecessor never falls back to another accessible record", () => {
  const result = compare(
    [first, archive("selected", { supersedes: "not-visible" })],
    "selected",
  );
  assert.equal(result.baseline, null);
  assert.equal(result.noBaseline, "unavailable");
});
test("K2.3 comparison does not require predecessor in current display filter", () =>
  assert.equal(compare([first, second]).baseline?.id, "first"));
test("K2.3 association is by full ID, not input ordering or filename", () =>
  assert.equal(
    compare([third, second, first], "second").baseline?.id,
    "first",
  ));
test("K2.3 duplicate predecessor IDs fail closed", () =>
  assert.equal(compare([first, { ...first }, second]).baseline, null));
test("K2.3 duplicate selected IDs fail closed", () =>
  assert.equal(compare([first, second, { ...second }]), null));
test("K2.3 unknown selected ID returns no data", () =>
  assert.equal(compare([first, second], "missing"), null));
test("K2.3 self-link cannot become its own baseline", () =>
  assert.equal(
    compare([archive("self", { supersedes: "self" })], "self").baseline,
    null,
  ));
test("K2.3 mismatched employee cannot become baseline", () =>
  assert.equal(
    compare([
      archive("first", { employee: { ...first.employee, id: "VN-001" } }),
      second,
    ]).baseline,
    null,
  ));
test("K2.3 mismatched material kind cannot become baseline", () =>
  assert.equal(
    compare([archive("first", { kind: "contract" }), second]).baseline,
    null,
  ));
for (const field of Object.keys(
  materialFields,
) as (keyof typeof materialFields)[])
  test(`K2.3 compares saved suggestion ${field}`, () =>
    assert.deepEqual(
      compare([
        archive("first", { proposed: { [field]: "before" } }),
        archive("second", {
          supersedes: "first",
          proposed: { [field]: "after" },
        }),
      ]).changes,
      [{ field, before: "before", after: "after" }],
    ));
test("K2.3 removed and newly supplied fields retain missing-value distinction", () => {
  const result = compare([
    archive("first", { proposed: { education: "before" } }),
    archive("second", {
      supersedes: "first",
      proposed: { contractStart: "2026-12-07" },
    }),
  ]);
  assert.deepEqual(result.changes, [
    { field: "contractStart", before: undefined, after: "2026-12-07" },
    { field: "education", before: "before", after: undefined },
  ]);
});
test("K2.3 saved suggestion comparison preserves whitespace and Unicode differences", () => {
  const result = compare([
    archive("first", { proposed: { education: "đón" } }),
    archive("second", {
      supersedes: "first",
      proposed: { education: "đón".normalize("NFD") },
    }),
  ]);
  assert.equal(result.changes.length, 1);
});
test("K2.3 equal suggestions yield zero field changes, not a verification result", () =>
  assert.deepEqual(
    compare([first, { ...second, proposed: { ...first.proposed } }]).changes,
    [],
  ));
test("K2.3 exact saved text change is flagged without copying original content", () => {
  const result = compare([
    first,
    { ...second, source: { ...second.source, text: "OTHER_PRIVATE_RAW" } },
  ]);
  assert.deepEqual(result.source, {
    textChanged: true,
    nameChanged: false,
    formatChanged: false,
  });
  assert.doesNotMatch(
    JSON.stringify(result),
    /PRIVATE_RAW|PRIVATE_EVIDENCE|PRIVATE_EXCERPT|PRIVATE_REASON/,
  );
});
test("K2.3 source name and format changes are distinct from text changes", () =>
  assert.deepEqual(
    compare([
      first,
      {
        ...second,
        source: { ...second.source, name: "renamed.md", format: "md" },
      },
    ]).source,
    { textChanged: false, nameChanged: true, formatChanged: true },
  ));
test("K2.3 line ending changes are exact-text changes, not normalized away", () =>
  assert.equal(
    compare([
      archive("first", { source: { ...first.source, text: "a\r\nb" } }),
      archive("second", {
        supersedes: "first",
        source: { ...first.source, text: "a\nb" },
      }),
    ]).source?.textChanged,
    true,
  ));
test("K2.3 sharing compares saved settings rather than effective employee access", () =>
  assert.deepEqual(compare().sharing, { before: false, after: true }));
test("K2.3 full chain determines historical status before UI filtering", () => {
  const result = compare([first, second, third]);
  assert.equal(result.selected.status, "historical");
  assert.equal(result.baseline?.status, "historical");
});
test("K2.3 withdrawn predecessor remains comparable but is labelled withdrawn", () => {
  const result = compare([first, second], "second", [
    {
      archiveId: "first",
      reason: "PRIVATE_WITHDRAW_REASON",
      actor: "hr",
      at: first.at,
    },
  ]);
  assert.equal(result.baseline?.id, "first");
  assert.equal(result.baseline?.status, "withdrawn");
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE_WITHDRAW_REASON/);
});
test("K2.3 withdrawn selected record never presented as current", () =>
  assert.equal(
    compare([first, second], "second", [
      { archiveId: "second", reason: "withdraw", actor: "hr", at: first.at },
    ]).selected.status,
    "withdrawn",
  ));
test("K2.3 no comparison of employee snapshot or internal explanation", () => {
  const changed = archive("second", {
    supersedes: "first",
    employee: { ...first.employee, birth: "2000-01-01" },
    reason: "changed",
    evidence: [],
  });
  assert.deepEqual(compare([first, changed]).changes, []);
});
test("K2.3 pure comparison does not mutate any saved records", () => {
  const values = [first, second, third],
    before = JSON.stringify(values);
  compare(values);
  assert.equal(JSON.stringify(values), before);
});
for (const role of ["manager", "successor", "employee"] as const)
  test(`K2.3 ${role} cannot obtain comparison metadata or values`, () =>
    assert.equal(
      compareMaterialVersions(role, "ready", [first, second], [], "second"),
      null,
    ));
for (const status of ["loading", "blocked"] as const)
  test(`K2.3 ${status} suppresses cached comparison`, () =>
    assert.equal(
      compareMaterialVersions("hr", status, [first, second], [], "second"),
      null,
    ));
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
      createElement(MaterialArchiveComparison, {
        archiveId: "second",
        archives: [first, second],
        withdrawals: [],
        status,
      }),
    ),
  );
}
test("K2.3 collapsed HR disclosure omits detailed metadata and values", () => {
  const html = render("hr");
  assert.match(html, /查看归档版本差异/);
  assert.doesNotMatch(
    html,
    /em-comparison-content|PRIVATE_|新建议|first|second|<button|<input/,
  );
});
test("K2.3 uses original Vietnamese translation context", () =>
  assert.match(render("hr", "ready", true), /Xem khác biệt bản lưu/));
for (const role of ["manager", "successor", "employee"] as const)
  test(`K2.3 ${role} has no comparison entry`, () =>
    assert.equal(render(role), ""));
for (const status of ["loading", "blocked"] as const)
  test(`K2.3 ${status} markup hides cached detail`, () =>
    assert.equal(render("hr", status), ""));
test("K2.3 comparison view has no persistence, business action or HTML injection", () => {
  const view = readFileSync(
    new URL("../src/MaterialArchiveComparison.tsx", import.meta.url),
    "utf8",
  );
  const helper = readFileSync(
    new URL("../src/materialVersionComparison.ts", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(
    view + helper,
    /dangerouslySetInnerHTML|localStorage|indexedDB|\.archive\(|\.withdraw\(|\.act\(/,
  );
});
