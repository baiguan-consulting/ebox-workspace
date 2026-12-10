import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { createFlow, roles, type Role } from "../src/workflow";
import { materialKinds, type MaterialArchive } from "../src/employeeMaterials";
import {
  summarizeBatchMaterials,
  type MaterialOverviewReader,
} from "../src/batchMaterialSummary";
import {
  BatchMaterialOverviewContent,
  BatchMaterialOverviewView,
} from "../src/BatchMaterialOverview";
import { WorkspaceContext, type Workspace } from "../src/context";

const freshFlow = () => structuredClone(createFlow());

function archive(
  id: string,
  patch: Partial<MaterialArchive> = {},
): MaterialArchive {
  return {
    id,
    employee: {
      id: "VN-007",
      name: "PRIVATE_SNAPSHOT_NAME",
      department: "quality",
      job: "qc",
      birth: "2000-01-01",
    },
    source: { name: "PRIVATE_SOURCE_NAME", format: "txt", text: "PRIVATE_RAW" },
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
    shareOwn: false,
    supersedes: "",
    actor: "hr",
    at: "2026-12-07T01:00:00Z",
    ...patch,
  };
}
function reader(): MaterialOverviewReader {
  const first = archive("old"),
    newer = archive("new", { supersedes: "old" }),
    independent = archive("independent"),
    contract = archive("contract", { kind: "contract" });
  return {
    status: "ready",
    archives: [
      first,
      newer,
      independent,
      contract,
      archive("outside", { employee: { ...first.employee, id: "VN-001" } }),
    ],
    withdrawals: [],
  };
}
const summarize = (r = reader(), f = freshFlow(), batchId = "ONB-1202") =>
  summarizeBatchMaterials("hr", f, false, r, batchId)!;
test("K2.4 overview preserves original batch member order and exact employee IDs", () =>
  assert.deepEqual(
    summarize().employees.map((e) => e.employeeId),
    ["VN-007", "VN-008"],
  ));
test("K2.4 only current batch members contribute counts or IDs", () => {
  const result = summarize();
  assert.equal(result.total, 3);
  assert.doesNotMatch(JSON.stringify(result), /outside|VN-001/);
});
test("K2.4 preserves independent same-kind archives rather than inferring a latest file", () => {
  const e = summarize().employees[0];
  assert.equal(e.counts!.resume, 2);
  assert.deepEqual(
    e.archives.map((a) => a.id),
    ["new", "independent", "contract"],
  );
});
test("K2.4 counts all four material kinds with explicit zeroes", () =>
  assert.deepEqual(summarize().employees[0].counts, {
    resume: 2,
    contract: 1,
    registration: 0,
    certificate: 0,
  }));
for (const kind of Object.keys(materialKinds) as (keyof typeof materialKinds)[])
  test(`K2.4 ${kind} count uses the stored kind, not source name`, () => {
    const r = reader();
    r.archives = [archive("only", { kind })];
    assert.equal(summarize(r).employees[0].counts![kind], 1);
  });
test("K2.4 known employee with no current archives differs from missing employee", () => {
  const e = summarize().employees[1];
  assert.equal(e.available, true);
  assert.deepEqual(e.archives, []);
  assert.deepEqual(e.counts, {
    resume: 0,
    contract: 0,
    registration: 0,
    certificate: 0,
  });
});
test("K2.4 withdrawn replacement never restores the old version", () => {
  const r = reader();
  r.withdrawals = [
    {
      archiveId: "new",
      reason: "PRIVATE_WITHDRAWAL",
      actor: "hr",
      at: "2026-12-07T02:00:00Z",
    },
  ];
  assert.deepEqual(
    summarize(r).employees[0].archives.map((a) => a.id),
    ["independent", "contract"],
  );
});
test("K2.4 historical withdrawal does not suppress its current successor", () => {
  const r = reader();
  r.withdrawals = [
    {
      archiveId: "old",
      reason: "PRIVATE_WITHDRAWAL",
      actor: "hr",
      at: "2026-12-07T02:00:00Z",
    },
  ];
  assert.equal(summarize(r).employees[0].counts!.resume, 2);
});
test("K2.4 full original input determines current status before batch projection", () => {
  const r = reader();
  r.archives = [
    archive("first"),
    archive("second", {
      supersedes: "first",
      employee: { ...archive("x").employee, id: "VN-001" },
    }),
  ];
  assert.equal(summarize(r).total, 0);
});
test("K2.4 same name or changed archive snapshot never reassigns an employee", () => {
  const r = reader();
  r.archives = [
    archive("outsider", {
      employee: {
        ...archive("x").employee,
        id: "VN-001",
        name: freshFlow().employees.find((e) => e.id === "VN-007")!.name,
      },
    }),
  ];
  assert.equal(summarize(r).total, 0);
});
test("K2.4 deleted employee exposes no orphan archives or zero-claims", () => {
  const f = freshFlow();
  f.employees = f.employees.filter((e) => e.id !== "VN-007");
  const e = summarize(reader(), f).employees[0];
  assert.equal(e.available, false);
  assert.equal(e.counts, null);
  assert.deepEqual(e.archives, []);
});
test("K2.4 ambiguous employee IDs expose no arbitrary first record", () => {
  const f = freshFlow();
  f.employees.push({ ...f.employees.find((e) => e.id === "VN-007")! });
  assert.equal(summarize(reader(), f).employees[0].available, false);
});
test("K2.4 unknown and ambiguous batches are unavailable, not empty", () => {
  const f = freshFlow();
  assert.equal(
    summarizeBatchMaterials("hr", f, false, reader(), "missing"),
    null,
  );
  f.batches.push({ ...f.batches[0] });
  assert.equal(
    summarizeBatchMaterials("hr", f, false, reader(), "ONB-1202"),
    null,
  );
});
test("K2.4 missing or ambiguous original task blocks the overview", () => {
  const f = freshFlow();
  f.tasks = f.tasks.filter((t) => t.id !== "HR-026");
  assert.equal(
    summarizeBatchMaterials("hr", f, false, reader(), "ONB-1202"),
    null,
  );
  const dup = freshFlow();
  dup.tasks.push({ ...dup.tasks.find((t) => t.id === "HR-026")! });
  assert.equal(
    summarizeBatchMaterials("hr", dup, false, reader(), "ONB-1202"),
    null,
  );
});
test("K2.4 duplicate batch members are not double-counted", () => {
  const f = freshFlow();
  f.batches[0].employeeIds.push("VN-007");
  assert.equal(
    summarizeBatchMaterials("hr", f, false, reader(), "ONB-1202"),
    null,
  );
});
test("K2.4 duplicate archive IDs are not treated as unique references", () => {
  const r = reader();
  r.archives = [archive("duplicate"), archive("duplicate"), archive("known")];
  assert.deepEqual(
    summarize(r).employees[0].archives.map((a) => a.id),
    ["known"],
  );
});
test("K2.4 healthy empty archives return zero counts without restoring samples", () => {
  const r = reader();
  r.archives = [];
  assert.equal(summarize(r).total, 0);
  assert.ok(
    summarize(r).employees.every((e) => e.available && e.archives.length === 0),
  );
});
test("K2.4 a healthy empty batch does not infer employee membership", () => {
  const f = freshFlow();
  f.batches[0].employeeIds = [];
  assert.deepEqual(summarize(reader(), f), {
    batchId: "ONB-1202",
    employees: [],
    total: 0,
  });
});
test("K2.4 completed or transferred tasks still give HR reference-only counts", () => {
  const f = freshFlow();
  const task = f.tasks.find((t) => t.id === "HR-026")!;
  task.status = "done";
  task.owner = roles.successor.name;
  assert.equal(summarize(reader(), f).total, 3);
});
test("K2.4 overview omits snapshots, source names, raw, proposals and internal reasons", () => {
  const result = summarize();
  assert.doesNotMatch(
    JSON.stringify(result),
    /PRIVATE_|source|proposed|reason|shareOwn|birth|department/,
  );
  assert.deepEqual(Object.keys(result.employees[0].archives[0]).sort(), [
    "at",
    "id",
    "kind",
  ]);
});
test("K2.4 read-only summary never mutates archive, flow or withdrawal history", () => {
  const f = freshFlow(),
    r = reader(),
    before = JSON.stringify({ f, r });
  summarize(r, f);
  assert.equal(JSON.stringify({ f, r }), before);
});
for (const role of ["manager", "successor", "employee"] as const)
  test(`K2.4 ${role} cannot obtain batch archive counts or references`, () =>
    assert.equal(
      summarizeBatchMaterials(role, freshFlow(), false, reader(), "ONB-1202"),
      null,
    ));
for (const status of ["loading", "blocked"] as const)
  test(`K2.4 ${status} suppresses cached archive results`, () => {
    const r = reader();
    r.status = status;
    assert.equal(
      summarizeBatchMaterials("hr", freshFlow(), false, r, "ONB-1202"),
      null,
    );
  });
for (const failure of [true, undefined])
  test(`K2.4 business read failure ${failure} fails closed`, () =>
    assert.equal(
      summarizeBatchMaterials("hr", freshFlow(), failure, reader(), "ONB-1202"),
      null,
    ));
test("K2.4 absent materials provider never masquerades as empty", () =>
  assert.equal(
    summarizeBatchMaterials("hr", freshFlow(), false, null, "ONB-1202"),
    null,
  ));

function render(
  role: Role = "hr",
  options: {
    vi?: boolean;
    expanded?: boolean;
    status?: MaterialOverviewReader["status"];
  } = {},
) {
  const f = freshFlow(),
    r = reader();
  r.status = options.status ?? "ready";
  const value = {
    role,
    flow: f,
    flowReadFailed: false,
    t: (zh: string, vi: string) => (options.vi ? vi : zh),
  } as Workspace;
  return renderToStaticMarkup(
    createElement(
      WorkspaceContext.Provider,
      { value },
      options.expanded
        ? createElement(BatchMaterialOverviewContent, { result: summarize() })
        : createElement(BatchMaterialOverviewView, {
            batchId: "ONB-1202",
            reader: r,
          }),
    ),
  );
}
test("K2.4 default collapsed view mounts no per-person counts or archive IDs", () => {
  const html = render();
  assert.match(html, /查看本批当前归档概览/);
  assert.doesNotMatch(html, /VN-007|归档编号|<dd|independent|<li/);
});
test("K2.4 expanded view uses only batch codes, all kinds and reference metadata", () => {
  const html = render("hr", { expanded: true });
  assert.match(html, /本批当前归档：3 份/);
  assert.match(html, /VN-007/);
  assert.match(html, /VN-008/);
  assert.match(html, /非齐料结论/);
  assert.equal((html.match(/<dd>/g) || []).length, 8);
  assert.doesNotMatch(html, /PRIVATE_|VN-001|<input|<form|<button|<textarea/);
});
test("K2.4 Vietnamese expanded view retains reference-only provenance", () => {
  const html = render("hr", { vi: true, expanded: true });
  assert.match(html, /không kết luận đủ tài liệu/);
  assert.match(html, /Mã hồ sơ/);
  assert.doesNotMatch(html, /归档编号/);
});
for (const role of ["manager", "successor", "employee"] as const)
  test(`K2.4 ${role} renders no overview even with supplied results`, () => {
    assert.equal(render(role), "");
    assert.equal(render(role, { expanded: true }), "");
  });
test("K2.4 blocked view shows unavailable rather than cached zero counts", () => {
  const html = render("hr", { status: "blocked" });
  assert.match(html, /不将读取失败当作无归档/);
  assert.doesNotMatch(html, /VN-007|归档编号|查看本批|<dd/);
});
test("K2.4 loading view does not expose old identifiers", () =>
  assert.match(render("hr", { status: "loading" }), /正在读取归档概览/));
test("K2.4 references are escaped as text, not markup", () => {
  const r = reader();
  r.archives = [archive('<img src=x onerror="unsafe">')];
  const html = renderToStaticMarkup(
    createElement(
      WorkspaceContext.Provider,
      { value: { role: "hr", t: (zh: string) => zh } as Workspace },
      createElement(BatchMaterialOverviewContent, { result: summarize(r) }),
    ),
  );
  assert.match(html, /&lt;img/);
  assert.doesNotMatch(html, /<img|<script/);
});
test("K2.4 integration has no persistence or B2 completion commands", () => {
  const source =
    readFileSync("src/batchMaterialSummary.ts", "utf8") +
    readFileSync("src/BatchMaterialOverview.tsx", "utf8");
  assert.doesNotMatch(
    source,
    /localStorage|indexedDB|runFlow|runKnowledge|\.act\(|setEmployees|resetWorkspace|setFocusedBatch/,
  );
  assert.match(
    readFileSync("src/MaterialReviewBridge.tsx", "utf8"),
    /BatchMaterialOverview key=\{batch.id\} batchId=\{batch.id\}/,
  );
});
