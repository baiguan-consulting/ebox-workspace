import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { createFlow, roles, type Role } from "../src/workflow";
import { emptyMaterials, type MaterialArchive } from "../src/employeeMaterials";
import {
  resolveBatchArchive,
  resolveBatchArchiveRequest,
} from "../src/batchArchiveNavigation";
import {
  canOpenMaterialReview,
  requestMaterialReview,
  type MaterialReviewTarget,
} from "../src/materialBridge";
import { BatchArchiveOpen } from "../src/BatchArchiveOpen";
import { WorkspaceContext, type Workspace } from "../src/context";

const flow = () => structuredClone(createFlow());
function archive(id: string, employeeId = "VN-007"): MaterialArchive {
  const e = flow().employees.find((e) => e.id === employeeId)!;
  return {
    id,
    employee: { ...e },
    source: { name: "SAME.txt", format: "txt", text: "PRIVATE_RAW" },
    kind: "resume",
    proposed: { name: "PRIVATE_PROPOSAL" },
    evidence: [],
    reason: "PRIVATE_REASON",
    shareOwn: false,
    supersedes: "",
    actor: "hr",
    at: "2026-12-07T01:00:00Z",
  };
}
function reader() {
  return {
    ...emptyMaterials(),
    status: "ready" as "ready" | "loading" | "blocked",
    busy: false,
    archives: [archive("one"), archive("two"), archive("outside", "VN-001")],
  };
}
const target: MaterialReviewTarget = {
  kind: "archive",
  batchId: "ONB-1202",
  employeeId: "VN-007",
  archiveId: "two",
  request: 1,
};
const resolve = (r = reader(), f = flow(), t = target) =>
  resolveBatchArchiveRequest("hr", f, false, r, "VN-007", t);

test("K2.5 resolves the exact independent same-kind archive, not the first same-name file", () => {
  assert.deepEqual(resolve(), {
    id: "two",
    kind: "resume",
    at: "2026-12-07T01:00:00Z",
  });
});
test("K2.5 result contains only original reference metadata", () => {
  assert.doesNotMatch(
    JSON.stringify(resolve()),
    /PRIVATE_|SAME|shareOwn|employee/,
  );
});
test("K2.5 full input decides current status before batch projection", () => {
  const r = reader();
  r.archives.push({ ...archive("newer"), supersedes: "two" });
  assert.equal(resolve(r), null);
});
test("K2.5 withdrawn target cannot be opened as current", () => {
  const r = reader();
  r.withdrawals.push({ archiveId: "two", actor: "hr", reason: "x", at: "x" });
  assert.equal(resolve(r), null);
});
test("K2.5 withdrawn replacement never restores a historical target", () => {
  const r = reader();
  r.archives.push({ ...archive("replacement"), supersedes: "two" });
  r.withdrawals.push({
    archiveId: "replacement",
    actor: "hr",
    reason: "x",
    at: "x",
  });
  assert.equal(resolve(r), null);
});
test("K2.5 archive must belong to the exact destination employee", () => {
  assert.equal(
    resolve(reader(), flow(), { ...target, archiveId: "outside" }),
    null,
  );
});
test("K2.5 destination employee must belong to the exact original batch", () => {
  assert.equal(
    resolveBatchArchive(
      "hr",
      flow(),
      false,
      reader(),
      "ONB-1202",
      "VN-001",
      "outside",
    ),
    null,
  );
});
test("K2.5 same-name archives never substitute a missing ID", () => {
  assert.equal(
    resolve(reader(), flow(), { ...target, archiveId: "missing" }),
    null,
  );
});
test("K2.5 duplicate archive IDs do not resolve", () => {
  const r = reader();
  r.archives.push(archive("two"));
  assert.equal(resolve(r), null);
});
test("K2.5 destination scope must match even when another batch employee exists", () => {
  assert.equal(
    resolveBatchArchiveRequest("hr", flow(), false, reader(), "VN-008", target),
    null,
  );
  assert.equal(
    resolveBatchArchiveRequest(
      "hr",
      flow(),
      false,
      reader(),
      undefined,
      target,
    ),
    null,
  );
});
test("K2.5 generic employee and batch navigation remain separate from archive requests", () => {
  assert.equal(
    resolveBatchArchiveRequest("hr", flow(), false, reader(), "VN-007", {
      kind: "employee",
      employeeId: "VN-007",
      request: 1,
    }),
    null,
  );
  assert.equal(
    resolveBatchArchiveRequest("hr", flow(), false, reader(), "VN-007", {
      kind: "batch",
      employeeId: "VN-007",
      batchId: "ONB-1202",
      request: 1,
    }),
    null,
  );
  assert.equal(
    resolveBatchArchiveRequest(
      "hr",
      flow(),
      false,
      reader(),
      "VN-007",
      undefined,
    ),
    null,
  );
});
for (const role of ["manager", "successor", "employee"] as const)
  test(`K2.5 ${role} cannot resolve or request batch archive navigation`, () => {
    assert.equal(
      resolveBatchArchiveRequest(
        role,
        flow(),
        false,
        reader(),
        "VN-007",
        target,
      ),
      null,
    );
    assert.equal(canOpenMaterialReview(role, flow(), target), false);
  });
for (const status of ["loading", "blocked"] as const)
  test(`K2.5 ${status} cannot resolve cached archive records`, () => {
    assert.equal(resolve({ ...reader(), status }), null);
  });
test("K2.5 busy and absent readers stop before navigation", () => {
  assert.equal(resolve({ ...reader(), busy: true }), null);
  assert.equal(
    resolveBatchArchiveRequest("hr", flow(), false, null, "VN-007", target),
    null,
  );
});
for (const failed of [true, undefined])
  test(`K2.5 business read health ${failed} fails closed`, () => {
    assert.equal(
      resolveBatchArchiveRequest(
        "hr",
        flow(),
        failed,
        reader(),
        "VN-007",
        target,
      ),
      null,
    );
  });
for (const request of [0, -1, 1.2, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])
  test(`K2.5 rejects malformed request ${request}`, () => {
    assert.equal(resolve(reader(), flow(), { ...target, request }), null);
  });
test("K2.5 IDs are exact, bounded and not silently trimmed", () => {
  for (const archiveId of ["", " two", "two ", "TWO", "x".repeat(161)])
    assert.equal(resolve(reader(), flow(), { ...target, archiveId }), null);
});
for (const invalid of [
  "missingEmployee",
  "duplicateEmployee",
  "missingBatch",
  "duplicateBatch",
  "duplicateMember",
  "missingTask",
  "duplicateTask",
])
  test(`K2.5 ${invalid} prevents a stale batch request from resolving`, () => {
    const f = flow();
    if (invalid === "missingEmployee")
      f.employees = f.employees.filter((e) => e.id !== "VN-007");
    if (invalid === "duplicateEmployee")
      f.employees.push(
        structuredClone(f.employees.find((e) => e.id === "VN-007")!),
      );
    if (invalid === "missingBatch") f.batches = [];
    if (invalid === "duplicateBatch")
      f.batches.push(structuredClone(f.batches[0]));
    if (invalid === "duplicateMember") f.batches[0].employeeIds.push("VN-007");
    if (invalid === "missingTask")
      f.tasks = f.tasks.filter((t) => t.id !== f.batches[0].taskId);
    if (invalid === "duplicateTask")
      f.tasks.push(
        structuredClone(f.tasks.find((t) => t.id === f.batches[0].taskId)!),
      );
    assert.equal(resolve(reader(), f), null);
    assert.equal(canOpenMaterialReview("hr", f, target), false);
  });
test("K2.5 completed or transferred batch permits only original HR reference navigation", () => {
  const f = flow(),
    task = f.tasks.find((t) => t.id === f.batches[0].taskId)!;
  task.status = "done";
  task.owner = roles.successor.name;
  assert.ok(resolve(reader(), f));
  assert.equal(canOpenMaterialReview("hr", f, target), true);
});
test("K2.5 request cancellation never changes focus or business state", () => {
  const f = flow(),
    before = JSON.stringify(f);
  let confirmed = 0,
    applied = 0;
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
  assert.equal(confirmed, 1);
  assert.equal(applied, 0);
  assert.equal(JSON.stringify(f), before);
});
test("K2.5 accepted request preserves provenance and does not write business state", () => {
  const f = flow(),
    r = reader(),
    before = JSON.stringify({ f, r });
  let applied = 0;
  assert.equal(
    requestMaterialReview(
      "hr",
      f,
      target,
      false,
      () => true,
      (value) => {
        applied++;
        assert.deepEqual(value, target);
      },
    ),
    true,
  );
  assert.equal(applied, 1);
  resolve(r, f);
  assert.equal(JSON.stringify({ f, r }), before);
});
test("K2.5 malformed archive navigation never prompts", () => {
  const forbidden = () => {
    throw Error("Must not execute");
  };
  for (const archiveId of ["", " two", "two ", "x".repeat(161)])
    assert.equal(
      requestMaterialReview(
        "hr",
        flow(),
        { ...target, archiveId },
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
function renderButton(role: Role, vi = false) {
  return renderToStaticMarkup(
    createElement(
      WorkspaceContext.Provider,
      {
        value: {
          role,
          flow: flow(),
          flowReadFailed: false,
          t: (zh: string, vn: string) => (vi ? vn : zh),
        } as Workspace,
      },
      createElement(BatchArchiveOpen, {
        batchId: "ONB-1202",
        employeeId: "VN-007",
        archiveId: "two",
      }),
    ),
  );
}
test("K2.5 missing controller or navigation cannot produce an active action", () => {
  assert.match(renderButton("hr"), /disabled/);
  assert.match(renderButton("hr"), /type="button"/);
  assert.match(renderButton("hr", true), /Mở đúng bản hồ sơ/);
});
test("K2.5 restricted roles render no new archive action", () => {
  for (const role of ["manager", "successor", "employee"] as const)
    assert.equal(renderButton(role), "");
});
test("K2.5 integration uses original request and one-time DOM focus, not persistence", () => {
  const button = readFileSync("src/BatchArchiveOpen.tsx", "utf8");
  const helper = readFileSync("src/batchArchiveNavigation.ts", "utf8");
  assert.match(button, /openMaterialReview\?\.\(/);
  assert.doesNotMatch(
    button + helper,
    /localStorage|indexedDB|runFlow|\.act\(|resetWorkspace|setEmployees/,
  );
  const panel = readFileSync("src/EmployeeMaterialsPanel.tsx", "utf8");
  assert.match(panel, /consumedArchiveRequest\.current === target\.request/);
  assert.match(panel, /setArchiveFilters\(emptyArchiveFilters\(\)\)/);
  assert.match(panel, /element\.open = true/);
  assert.match(panel, /element\.focus\(\)/);
});
