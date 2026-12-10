import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  canChooseIntake,
  changeIntake,
  type IntakePurpose,
} from "../src/fileIntake";
import { FileIntakeChooser, FileIntakeRouter } from "../src/FileIntakeRouter";
import { WorkspaceContext, type Workspace } from "../src/context";
import type { Role } from "../src/workflow";

const purposes: IntakePurpose[] = ["knowledge", "employee", "roster"];
for (const role of ["manager", "hr", "successor", "employee"] as const) {
  test(`F1 ${role} has only original intake capabilities`, () => {
    assert.deepEqual(
      purposes.map((p) => canChooseIntake(role, p)),
      role === "hr"
        ? [true, true, true]
        : role === "manager"
          ? [true, false, false]
          : [false, false, false],
    );
  });
}
test("F1 unknown roles and purposes fail closed", () => {
  for (const p of purposes)
    assert.equal(canChooseIntake("admin" as Role, p), false);
  assert.equal(canChooseIntake("hr", "auto" as IntakePurpose), false);
});
function transition(
  overrides: Partial<Parameters<typeof changeIntake>[0]> = {},
) {
  const calls: string[] = [];
  const result = changeIntake({
    role: "hr",
    current: "knowledge",
    next: "employee",
    busy: false,
    confirmLeave: () => {
      calls.push("confirm");
      return true;
    },
    apply: (p) => calls.push(`apply:${p}`),
    openRoster: () => calls.push("open"),
    ...overrides,
  });
  return { calls, result };
}
test("F1 busy destination blocks before confirmation or callbacks", () => {
  assert.deepEqual(transition({ busy: true }), { calls: [], result: false });
  assert.deepEqual(
    transition({ current: "roster", next: "roster", busy: true }),
    { calls: [], result: false },
  );
});
test("F1 denied destination does not confirm, apply or open", () => {
  for (const role of ["manager", "successor", "employee"] as const)
    assert.deepEqual(transition({ role, next: "roster" }), {
      calls: [],
      result: false,
    });
});
test("F1 cancelled switching leaves mounted UI untouched", () => {
  assert.deepEqual(transition({ confirmLeave: () => false }), {
    calls: [],
    result: false,
  });
});
test("F1 accepted switch applies exactly once after confirmation", () => {
  assert.deepEqual(transition(), {
    calls: ["confirm", "apply:employee"],
    result: true,
  });
});
test("F1 switching to roster unmounts old intake before opening original wizard", () => {
  assert.deepEqual(transition({ next: "roster" }), {
    calls: ["confirm", "apply:roster", "open"],
    result: true,
  });
});
test("F1 choosing same knowledge or employee preserves UI without confirmation", () => {
  for (const current of ["knowledge", "employee"] as const)
    assert.deepEqual(transition({ current, next: current }), {
      calls: [],
      result: true,
    });
});
test("F1 same roster reopens original wizard without remount", () => {
  assert.deepEqual(transition({ current: "roster", next: "roster" }), {
    calls: ["open"],
    result: true,
  });
});
test("F1 back to chooser is guarded and does not open another destination", () => {
  assert.deepEqual(transition({ next: null }), {
    calls: ["confirm", "apply:null"],
    result: true,
  });
  assert.deepEqual(transition({ next: null, confirmLeave: () => false }), {
    calls: [],
    result: false,
  });
});
function render(role: Role, vi = false, busy = false, note = false) {
  return renderToStaticMarkup(
    createElement(
      WorkspaceContext.Provider,
      {
        value: {
          role,
          t: (zh: string, vn: string) => (vi ? vn : zh),
        } as Workspace,
      },
      createElement(FileIntakeChooser, {
        selected: null,
        busy,
        note,
        onSelect: () => {
          throw Error("SSR selected");
        },
        onBack: () => {
          throw Error("SSR back");
        },
      }),
    ),
  );
}
for (const role of ["manager", "hr", "successor", "employee"] as const)
  test(`F1 ${role} chooser SSR has explicit availability, no file reading or records`, () => {
    const html = render(role);
    assert.equal((html.match(/<button/g) ?? []).length, 3);
    assert.equal(
      (html.match(/disabled=""/g) ?? []).length,
      role === "hr" ? 0 : role === "manager" ? 2 : 3,
    );
    assert.doesNotMatch(html, /type="file"|<input|VN-007|PRIVATE_|<form/);
    assert.match(html, /公司知识资料/);
    assert.match(html, /单人标签字段/);
    assert.match(html, /多人员工名单/);
    assert.match(html, /不根据文件名或内容自动分发/);
    assert.match(html, /不是实时 AI\/OCR/);
  });
test("F1 Vietnamese boundaries distinguish all three destinations", () => {
  const html = render("hr", true, false, true);
  for (const phrase of [
    "Chọn mục đích",
    "một người",
    "nhiều nhân viên",
    "không phải AI/OCR",
    "chưa được đọc hay lưu",
    "quyền thật",
  ])
    assert.ok(html.includes(phrase), phrase);
  assert.doesNotMatch(html, /公司知识|员工名单/);
});
test("F1 busy chooser disables every destination", () => {
  assert.equal(
    (render("hr", false, true).match(/disabled=""/g) ?? []).length,
    3,
  );
});
test("F1 employee router discloses nothing even if directly mounted", () => {
  const html = renderToStaticMarkup(
    createElement(
      WorkspaceContext.Provider,
      { value: { role: "employee" } as Workspace },
      createElement(FileIntakeRouter),
    ),
  );
  assert.equal(html, "");
});
test("F1 mounts original destinations, keys only by role and introduces no stores", () => {
  const source = readFileSync("src/FileIntakeRouter.tsx", "utf8");
  assert.match(source, /<IntakeRouter key=\{role\}/);
  assert.match(source, /selected === "knowledge" && <KnowledgeFilePanel/);
  assert.match(source, /selected === "employee" && <EmployeeMaterialsPanel/);
  assert.match(source, /openRoster: \(\) => setImportOpen\(true\)/);
  assert.doesNotMatch(
    source,
    /localStorage|indexedDB|runKnowledge|archiveMaterial|readAs|\.files|FileReader|resetWorkspace|setEmployees/,
  );
  const files = readFileSync("src/views.tsx", "utf8")
    .split("export function Files()")[1]
    .split("const knowledgeEntries")[0];
  assert.match(files, /<FileIntakeRouter/);
  assert.doesNotMatch(
    files,
    /setImportOpen|KnowledgeFilePanel|EmployeeMaterialsPanel/,
  );
});
