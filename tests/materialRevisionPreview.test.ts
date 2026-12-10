import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceContext, type Workspace } from "../src/context";
import { MaterialRevisionImpact } from "../src/MaterialRevisionImpact";
import {
  archiveMaterial,
  emptyMaterials,
  withdrawMaterial,
  type MaterialArchive,
  type MaterialState,
} from "../src/employeeMaterials";
import { createFlow, type Role } from "../src/workflow";
import {
  previewMaterialRevision,
  type MaterialRevisionInput,
} from "../src/materialRevisionPreview";

const employee = createFlow().employees.find((e) => e.id === "VN-007")!;
const source = (text: string) => ({
  name: "K28_PRIVATE_FILENAME.txt",
  format: "txt" as const,
  text: `工号: ${employee.id}\n姓名: ${employee.name}\n${text}`,
});
const state = archiveMaterial(emptyMaterials(), "hr", employee, {
  source: source("教育经历: K28_PRIVATE_RAW\n合同结束日: 2027-12-31"),
  kind: "resume",
  proposed: {
    name: employee.name,
    education: "K28_SAVED_OLD",
    contractEnd: "2027-12-31",
  },
  reason: "K28_PRIVATE_REASON",
  shareOwn: false,
  supersedes: "",
  synthetic: true,
  confirmedPerson: true,
});
const target = state.archives[0];
const input: MaterialRevisionInput = {
  source: source("教育经历: K28_RAW_NEW\n合同起始日: 2026-12-01"),
  kind: "resume",
  proposed: {
    name: employee.name,
    education: "K28_EDIT_NEW",
    contractStart: "2026-12-01",
  },
  shareOwn: true,
  supersedes: target.id,
};
const preview = (
  patch: Partial<MaterialRevisionInput> = {},
  archives: readonly MaterialArchive[] = state.archives,
  withdrawals: MaterialState["withdrawals"] = [],
  role: Role = "hr",
) =>
  previewMaterialRevision(
    role,
    "ready",
    false,
    archives,
    withdrawals,
    employee,
    { ...input, ...patch },
  );
const valid = (value = preview()) => {
  assert.ok(value?.available);
  return value;
};

test("K2.8 resolves only explicitly selected complete target ID", () => {
  assert.equal(valid().target.id, target.id);
  assert.equal(valid().target.withdrawn, false);
});
test("K2.8 compares proposed input values rather than raw extracted fields", () => {
  assert.deepEqual(
    valid().changes.find((c) => c.field === "education"),
    { field: "education", before: "K28_SAVED_OLD", after: "K28_EDIT_NEW" },
  );
});
test("K2.8 added and omitted fields remain distinct from empty string", () => {
  const result = valid();
  assert.deepEqual(
    result.changes.find((c) => c.field === "contractStart"),
    { field: "contractStart", before: undefined, after: "2026-12-01" },
  );
  assert.deepEqual(
    result.changes.find((c) => c.field === "contractEnd"),
    { field: "contractEnd", before: "2027-12-31", after: undefined },
  );
  assert.equal(
    valid(
      preview({ proposed: { ...input.proposed, education: "" } }),
    ).changes.find((c) => c.field === "education")?.after,
    "",
  );
});
test("K2.8 keeps original material field order and excludes unchanged fields", () =>
  assert.deepEqual(
    valid().changes.map((c) => c.field),
    ["contractStart", "contractEnd", "education"],
  ));
test("K2.8 explicitly reports sharing before and proposed after", () =>
  assert.deepEqual(valid().sharing, { before: false, after: true }));
test("K2.8 true-to-false sharing is not inferred from absent changes", () =>
  assert.deepEqual(
    valid(preview({ shareOwn: false }, [{ ...target, shareOwn: true }]))
      .sharing,
    { before: true, after: false },
  ));
test("K2.8 updates with edited values without altering selected target", () => {
  const result = valid(
    preview({ proposed: { ...input.proposed, education: "K28_SECOND_EDIT" } }),
  );
  assert.equal(result.target.id, target.id);
  assert.equal(result.changes.at(-1)?.after, "K28_SECOND_EDIT");
});
test("K2.8 independent material never guesses a predecessor", () =>
  assert.equal(preview({ supersedes: "" }), null));
test("K2.8 missing selected target does not fall back to same-kind record", () =>
  assert.deepEqual(preview({ supersedes: "missing-full-id" }), {
    available: false,
  }));
test("K2.8 partial or padded complete ID does not resolve", () => {
  assert.deepEqual(preview({ supersedes: target.id.slice(0, -1) }), {
    available: false,
  });
  assert.deepEqual(preview({ supersedes: " " + target.id }), {
    available: false,
  });
});
test("K2.8 same-name same-kind independent targets stay separate", () => {
  const independent = {
    ...target,
    id: "independent-full-id",
    proposed: { ...target.proposed, education: "OTHER_RECORD" },
  };
  assert.equal(
    valid(
      preview({ supersedes: independent.id }, [target, independent]),
    ).changes.at(-1)?.before,
    "OTHER_RECORD",
  );
});
test("K2.8 input order never chooses another target", () => {
  const other = { ...target, id: "other-full-id" };
  assert.equal(valid(preview({}, [other, target])).target.id, target.id);
});
test("K2.8 duplicate archive IDs fail closed without target metadata", () =>
  assert.deepEqual(preview({}, [target, target]), { available: false }));
test("K2.8 wrong employee target is unavailable", () =>
  assert.deepEqual(
    preview({}, [
      { ...target, employee: { ...target.employee, id: "VN-008" } },
    ]),
    { available: false },
  ));
test("K2.8 wrong material kind target is unavailable", () =>
  assert.deepEqual(preview({ kind: "contract" }), { available: false }));
test("K2.8 lifecycle is evaluated before list filtering", () => {
  const successor = {
    ...target,
    id: "successor-full-id",
    supersedes: target.id,
  };
  assert.deepEqual(preview({}, [target, successor]), { available: false });
});
test("K2.8 withdrawn successor does not restore historical predecessor", () => {
  const successor = {
    ...target,
    id: "successor-full-id",
    supersedes: target.id,
  };
  assert.deepEqual(
    preview(
      {},
      [target, successor],
      [
        {
          archiveId: successor.id,
          actor: "hr",
          reason: "PRIVATE",
          at: target.at,
        },
      ],
    ),
    { available: false },
  );
});
test("K2.8 selected withdrawn terminal target is flagged not declared forbidden", () => {
  const withdrawn = withdrawMaterial(
    state,
    "hr",
    target.id,
    "PRIVATE_WITHDRAWAL",
  );
  assert.equal(
    valid(preview({}, withdrawn.archives, withdrawn.withdrawals)).target
      .withdrawn,
    true,
  );
});
test("K2.8 original rules still allow an explicit revision of withdrawn terminal target", () => {
  const withdrawn = withdrawMaterial(
    state,
    "hr",
    target.id,
    "PRIVATE_WITHDRAWAL",
  );
  const next = archiveMaterial(withdrawn, "hr", employee, {
    ...input,
    synthetic: true,
    confirmedPerson: true,
    reason: "SYNTHETIC_REVIEW",
  });
  assert.equal(next.archives.at(-1)?.supersedes, target.id);
  assert.deepEqual(next.withdrawals, withdrawn.withdrawals);
});
for (const role of ["manager", "successor", "employee"] as const)
  test(`K2.8 ${role} has no preview`, () =>
    assert.equal(preview({}, undefined, undefined, role), null));
for (const status of ["loading", "blocked"] as const)
  test(`K2.8 ${status} hides old target`, () =>
    assert.equal(
      previewMaterialRevision(
        "hr",
        status,
        false,
        state.archives,
        [],
        employee,
        input,
      ),
      null,
    ));
test("K2.8 busy does not expose saved or edited values", () =>
  assert.equal(
    previewMaterialRevision(
      "hr",
      "ready",
      true,
      state.archives,
      [],
      employee,
      input,
    ),
    null,
  ));
test("K2.8 absent employee or draft does not show preview", () => {
  assert.equal(
    previewMaterialRevision(
      "hr",
      "ready",
      false,
      state.archives,
      [],
      undefined,
      input,
    ),
    null,
  );
  assert.equal(
    previewMaterialRevision("hr", "ready", false, state.archives, [], employee),
    null,
  );
});
test("K2.8 wrong source person fails original matching before target lookup", () =>
  assert.equal(
    preview({
      source: {
        ...input.source,
        text: input.source.text.replace("VN-007", "VN-008"),
      },
    }),
    null,
  ));
test("K2.8 invalid source labels do not bypass original extraction", () =>
  assert.equal(
    preview({ source: { ...input.source, text: "K28_UNSTRUCTURED" } }),
    null,
  ));
test("K2.8 raw text comparison is exact, not duplicate normalization", () => {
  assert.equal(
    valid(preview({ source: target.source, proposed: target.proposed }))
      .sourceTextChanged,
    false,
  );
  assert.equal(
    valid(
      preview({
        source: {
          ...target.source,
          text: target.source.text.replace(/\n/g, "\r\n"),
        },
        proposed: target.proposed,
      }),
    ).sourceTextChanged,
    true,
  );
});
test("K2.8 proposal comparison does not normalize whitespace or Unicode", () => {
  assert.equal(
    valid(
      preview({
        proposed: {
          ...target.proposed,
          education: target.proposed.education + " ",
        },
      }),
    ).changes.length,
    1,
  );
});
test("K2.8 unchanged proposals and source do not imply save permission", () => {
  const result = valid(
    preview({
      source: target.source,
      proposed: target.proposed,
      shareOwn: target.shareOwn,
    }),
  );
  assert.deepEqual(result.changes, []);
  assert.equal(result.sourceTextChanged, false);
  assert.ok(!Object.hasOwn(result, "canSave"));
});
test("K2.8 empty invalid date remains an edit for original save validation", () => {
  const result = valid(
    preview({ proposed: { ...input.proposed, contractStart: "" } }),
  );
  assert.equal(
    result.changes.find((c) => c.field === "contractStart")?.after,
    "",
  );
  assert.throws(
    () =>
      archiveMaterial(state, "hr", employee, {
        ...input,
        proposed: { ...input.proposed, contractStart: "" },
        reason: "SYNTHETIC",
        synthetic: true,
        confirmedPerson: true,
      }),
    /不合法/,
  );
});
test("K2.8 output excludes raw text, evidence, reasons and unrelated field metadata", () => {
  const result = valid();
  assert.deepEqual(Object.keys(result).sort(), [
    "available",
    "changes",
    "sharing",
    "sourceTextChanged",
    "target",
  ]);
  assert.deepEqual(Object.keys(result.target).sort(), ["id", "withdrawn"]);
  const text = JSON.stringify(result);
  for (const secret of [
    target.source.text,
    target.source.name,
    target.reason,
    employee.id,
    employee.name,
    target.at,
  ])
    assert.ok(!text.includes(secret));
});
test("K2.8 preview mutates neither original state nor unsaved input", () => {
  const before = structuredClone({ state, input });
  preview();
  assert.deepEqual({ state, input }, before);
});
test("K2.8 saving remains explicit and omitted predecessor fields are not inherited", () => {
  preview();
  const next = archiveMaterial(state, "hr", employee, {
    ...input,
    reason: "SYNTHETIC",
    synthetic: true,
    confirmedPerson: true,
  });
  assert.equal(next.version, state.version + 1);
  assert.deepEqual(next.archives[0], target);
  assert.equal(next.archives.at(-1)?.proposed.contractEnd, undefined);
  assert.deepEqual(next.archives.at(-1)?.proposed, input.proposed);
  assert.equal(next.archives.at(-1)?.shareOwn, true);
});
function render(role: Role, lang: "zh" | "vi", id = target.id) {
  return renderToStaticMarkup(
    createElement(
      WorkspaceContext.Provider,
      {
        value: {
          role,
          t: (zh: string, vi: string) => (lang === "zh" ? zh : vi),
        } as Workspace,
      },
      createElement(MaterialRevisionImpact, {
        status: "ready",
        busy: false,
        archives: state.archives,
        withdrawals: [],
        employee,
        input: { ...input, supersedes: id },
      }),
    ),
  );
}
test("K2.8 UI defaults collapsed with no hidden old values or action controls", () => {
  const html = render("hr", "zh");
  assert.ok(html.includes("核对本次新版归档影响"));
  for (const token of [
    target.id,
    "K28_SAVED_OLD",
    "K28_EDIT_NEW",
    "<button",
    "<input",
    "<textarea",
    'open=""',
  ])
    assert.ok(!html.includes(token));
});
test("K2.8 unavailable UI is generic without selected or other record IDs", () => {
  const html = render("hr", "zh", "MISSING_INPUT_ID");
  assert.ok(html.includes("未改用其他材料"));
  assert.ok(!html.includes(target.id) && !html.includes("MISSING_INPUT_ID"));
});
test("K2.8 bilingual UI and original non-HR boundary", () => {
  assert.ok(render("hr", "vi").includes("Kiểm tra tác động"));
  assert.equal(render("hr", "zh", ""), "");
  assert.equal(render("manager", "zh"), "");
  assert.equal(render("employee", "vi"), "");
});
