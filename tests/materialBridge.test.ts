import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceContext, type Workspace } from "../src/context";
import {
  BatchArchiveReview,
  ArchiveOnboardingLinks,
} from "../src/MaterialReviewBridge";
import { createFlow, roles, type Role } from "../src/workflow";
import {
  archiveMaterial,
  emptyMaterials,
  withdrawMaterial,
} from "../src/employeeMaterials";
import {
  canOpenMaterialReview,
  currentArchiveReference,
  relatedMaterialBatches,
  requestMaterialReview,
  type MaterialReviewDestination,
} from "../src/materialBridge";
const flow = () => createFlow();
const target: MaterialReviewDestination = {
  kind: "batch",
  employeeId: "VN-007",
  batchId: "ONB-1202",
};
function archive() {
  const employee = flow().employees.find((e) => e.id === "VN-007")!;
  return archiveMaterial(emptyMaterials(), "hr", employee, {
    source: {
      name: "合成引用.txt",
      format: "txt",
      text: `工号: ${employee.id}\n姓名: ${employee.name}\n教育经历: 合成训练`,
    },
    kind: "resume",
    proposed: { name: employee.name, education: "合成训练" },
    synthetic: true,
    confirmedPerson: true,
    reason: "合成引用测试",
    shareOwn: false,
    supersedes: "",
  });
}
test("K2.1 exact employee id locates existing batches", () => {
  assert.deepEqual(
    relatedMaterialBatches(flow(), "VN-007").map((b) => b.id),
    ["ONB-1202"],
  );
  for (const id of ["vn-007", " VN-007", "Bùi Thị Ngọc", "missing"])
    assert.deepEqual(relatedMaterialBatches(flow(), id), []);
});
test("K2.1 employee without a batch never creates one", () => {
  const f = flow();
  const id = f.employees.find(
    (e) => !f.batches.some((b) => b.employeeIds.includes(e.id)),
  )!.id;
  assert.deepEqual(relatedMaterialBatches(f, id), []);
});
test("K2.1 multiple batches remain explicit and ordered, no latest inference", () => {
  const f = flow();
  f.batches.push({ ...structuredClone(f.batches[0]), id: "SECOND" });
  assert.deepEqual(
    relatedMaterialBatches(f, "VN-007").map((b) => b.id),
    ["ONB-1202", "SECOND"],
  );
});
test("K2.1 deleted employee stops dangling archive/batch navigation", () => {
  const f = flow();
  f.employees = f.employees.filter((e) => e.id !== "VN-007");
  assert.deepEqual(relatedMaterialBatches(f, "VN-007"), []);
  assert.equal(canOpenMaterialReview("hr", f, target), false);
  assert.equal(
    canOpenMaterialReview("hr", f, { kind: "employee", employeeId: "VN-007" }),
    false,
  );
});
test("K2.1 missing batch or task and wrong membership block entry", () => {
  const f = flow();
  f.tasks = f.tasks.filter((t) => t.id !== f.batches[0].taskId);
  assert.equal(canOpenMaterialReview("hr", f, target), false);
  assert.equal(
    canOpenMaterialReview("hr", flow(), { ...target, batchId: "MISSING" }),
    false,
  );
  assert.equal(
    canOpenMaterialReview("hr", flow(), { ...target, employeeId: "VN-001" }),
    false,
  );
});
test("K2.1 four-role boundary keeps employee archives HR-only", () => {
  for (const role of Object.keys(roles) as Role[]) {
    assert.equal(canOpenMaterialReview(role, flow(), target), role === "hr");
    assert.equal(
      canOpenMaterialReview(role, flow(), {
        kind: "employee",
        employeeId: "VN-007",
      }),
      role === "hr",
    );
  }
});
test("K2.1 handover does not grant successor material rights", () => {
  const f = flow();
  f.handover.stage = "confirmed";
  f.tasks[0].owner = roles.successor.name;
  assert.equal(canOpenMaterialReview("successor", f, target), false);
  assert.equal(canOpenMaterialReview("hr", f, target), true);
});
test("K2.1 completed or differently owned batches allow HR read-only navigation", () => {
  const f = flow();
  const task = f.tasks.find((t) => t.id === f.batches[0].taskId)!;
  task.status = "done";
  task.owner = roles.successor.name;
  assert.equal(canOpenMaterialReview("hr", f, target), true);
});
test("K2.1 unreadable business store blocks all bridge navigation", () => {
  assert.equal(canOpenMaterialReview("hr", flow(), target, true), false);
  assert.equal(
    canOpenMaterialReview(
      "hr",
      flow(),
      { kind: "employee", employeeId: "VN-007" },
      true,
    ),
    false,
  );
});
test("K2.1 current reference omits raw source, proposals and internal reasons", () => {
  const s = archive(),
    a = s.archives[0];
  assert.equal(
    currentArchiveReference(a, s.archives, s.withdrawals),
    `${a.id} | VN-007 | resume | ${a.at}`,
  );
});
test("K2.1 withdrawn archives and unknown records have no current reference", () => {
  const s = archive(),
    a = s.archives[0];
  assert.equal(currentArchiveReference(a, [], []), null);
  const w = withdrawMaterial(s, "hr", a.id, "合成撤回");
  assert.equal(currentArchiveReference(a, w.archives, w.withdrawals), null);
});
test("K2.1 withdrawal of a replacement never restores the old version", () => {
  const s = archive(),
    old = s.archives[0];
  const newer = { ...structuredClone(old), id: "new", supersedes: old.id };
  const withdrawals = [
    { archiveId: newer.id, reason: "撤回", at: old.at, actor: "hr" as const },
  ];
  assert.equal(currentArchiveReference(old, [old, newer], withdrawals), null);
  assert.equal(currentArchiveReference(newer, [old, newer], withdrawals), null);
  assert.notEqual(currentArchiveReference(newer, [old, newer], []), null);
});
test("K2.1 cancel preserves destination, focus and domain data atomically", () => {
  const f = flow(),
    before = JSON.stringify(f);
  let applied = 0,
    confirmed = 0;
  assert.equal(
    requestMaterialReview(
      "hr",
      f,
      target,
      false,
      () => {
        confirmed++;
        return false;
      },
      () => {
        applied++;
      },
    ),
    false,
  );
  assert.equal(applied, 0);
  assert.equal(confirmed, 1);
  assert.equal(JSON.stringify(f), before);
});
test("K2.1 invalid target does not prompt or apply navigation", () => {
  const forbidden = () => {
    throw new Error("Must not execute");
  };
  assert.equal(
    requestMaterialReview(
      "manager",
      flow(),
      target,
      false,
      forbidden,
      forbidden,
    ),
    false,
  );
  assert.equal(
    requestMaterialReview("hr", flow(), target, true, forbidden, forbidden),
    false,
  );
});
test("K2.1 accepted navigation prompts exactly once and never writes business data", () => {
  const f = flow(),
    before = JSON.stringify(f);
  let applied = 0,
    confirmed = 0;
  assert.equal(
    requestMaterialReview(
      "hr",
      f,
      target,
      false,
      () => {
        confirmed++;
        return true;
      },
      (destination) => {
        applied++;
        assert.deepEqual(destination, target);
      },
    ),
    true,
  );
  assert.equal(applied, 1);
  assert.equal(confirmed, 1);
  assert.equal(JSON.stringify(f), before);
});
function render(role: Role, vi = false, done = false) {
  const f = flow();
  if (done) f.tasks.find((t) => t.id === f.batches[0].taskId)!.status = "done";
  const forbidden = () => {
    throw new Error("Rendering must not act");
  };
  const context = {
    role,
    flow: f,
    t: (zh: string, vn: string) => (vi ? vn : zh),
    openMaterialReview: forbidden,
  } as unknown as Workspace;
  const before = JSON.stringify(f);
  const html = renderToStaticMarkup(
    createElement(
      WorkspaceContext.Provider,
      { value: context },
      createElement(BatchArchiveReview, { batch: f.batches[0] }),
      createElement(ArchiveOnboardingLinks, { archiveId: "private" }),
    ),
  );
  assert.equal(JSON.stringify(f), before);
  return html;
}
test("K2.1 restricted roles receive no bridge markup counts or archive references", () => {
  for (const role of ["manager", "successor", "employee"] as const)
    assert.equal(render(role), "");
});
test("K2.1 HR bridge renders only exact batch members and original-rule disclaimer", () => {
  const html = render("hr");
  assert.match(html, /查看员工归档/);
  assert.match(html, /VN-007/);
  assert.match(html, /VN-008/);
  assert.doesNotMatch(html, /VN-001/);
  assert.match(html, /不自动关联下方材料项/);
});
test("K2.1 Vietnamese and completed-batch bridge remain read-only", () => {
  assert.match(render("hr", true, true), /Xem hồ sơ nhân viên/);
  assert.doesNotMatch(render("hr", true, true), /type="submit"/);
});
