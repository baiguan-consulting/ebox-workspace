import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceContext, type Workspace } from "../src/context";
import { MaterialEvidenceAdoptionView } from "../src/MaterialEvidencePicker";
import { createFlow, roles, runFlow, type Role } from "../src/workflow";
import type { MaterialArchive } from "../src/employeeMaterials";
import type { Material } from "../src/onboardingRules";
import {
  adoptMaterialEvidence,
  hasMaterialEvidence,
  materialEvidenceCandidate,
  materialEvidenceOptions,
  type EvidenceContext,
  type EvidenceTarget,
} from "../src/materialEvidenceAdoption";

const target: EvidenceTarget = {
  batchId: "ONB-1202",
  materialId: "material-one",
  revision: 0,
};
const selection = { employeeId: "VN-007", archiveId: "archive-new" };
function archive(
  id: string,
  patch: Partial<MaterialArchive> = {},
): MaterialArchive {
  return {
    id,
    employee: {
      id: "VN-007",
      name: "PRIVATE_NAME",
      birth: "2000-01-01",
      department: "quality",
      job: "qc",
    },
    source: { name: "PRIVATE_FILENAME", format: "txt", text: "PRIVATE_RAW" },
    kind: "resume",
    evidence: [],
    proposed: { education: "PRIVATE_PROPOSED" },
    reason: "PRIVATE_REASON",
    shareOwn: false,
    supersedes: "",
    actor: "hr",
    at: "2026-12-08T01:00:00.000Z",
    ...patch,
  };
}
const material = (): Material => ({
  id: target.materialId,
  title: "合成材料项",
  kind: "blocking",
  status: "open",
  owner: "合成经办",
  due: "",
  note: "人工原说明",
});
function context(): EvidenceContext {
  const flow = structuredClone(createFlow());
  flow.batches[0].materials = [material()];
  flow.tasks.find((t) => t.id === flow.batches[0].taskId)!.owner =
    roles.hr.name;
  return {
    role: "hr",
    flow,
    flowReadFailed: false,
    reader: {
      status: "ready",
      busy: false,
      withdrawals: [],
      archives: [
        archive("archive-old"),
        archive("archive-new", { supersedes: "archive-old" }),
        archive("independent"),
        archive("contract", { kind: "contract" }),
        archive("other-employee", {
          employee: { ...archive("x").employee, id: "VN-001" },
        }),
      ],
    },
  };
}
const candidate = (c = context(), s = selection, t = target) =>
  materialEvidenceCandidate(c, t, s);
const adopt = (
  c = context(),
  note = "原说明",
  token = candidate(c)?.token || "",
) => adoptMaterialEvidence(c, target, selection, note, token);

test("K2.10 lists exact batch members and preserves independent current archives", () => {
  const options = materialEvidenceOptions(context(), target)!;
  assert.deepEqual(
    options.map((e) => e.employeeId),
    ["VN-007", "VN-008"],
  );
  assert.deepEqual(
    options[0].archives.map((a) => a.id),
    ["archive-new", "independent", "contract"],
  );
  assert.deepEqual(options[1].archives, []);
});
test("K2.10 returns only minimal authorized reference metadata", () => {
  const c = context();
  assert.doesNotMatch(
    JSON.stringify([materialEvidenceOptions(c, target), candidate(c)]),
    /PRIVATE_|archive-old|other-employee/,
  );
  assert.equal(
    candidate(c)!.reference,
    "K2: archive-new | VN-007 | resume | 2026-12-08T01:00:00.000Z",
  );
});
for (const role of ["manager", "successor", "employee"] as Role[])
  test(`K2.10 ${role} cannot select or adopt HR archive evidence`, () => {
    const c = context();
    c.role = role;
    assert.equal(materialEvidenceOptions(c, target), null);
    assert.equal(adopt(c), null);
  });
for (const status of ["loading", "blocked"] as const)
  test(`K2.10 ${status} hides old metadata and blocks adoption`, () => {
    const c = context();
    const token = candidate(c)!.token;
    c.reader!.status = status;
    assert.equal(materialEvidenceOptions(c, target), null);
    assert.equal(adopt(c, "保留", token), null);
  });
test("K2.10 busy hides old metadata even when the reader is ready", () => {
  const c = context();
  c.reader!.busy = true;
  assert.equal(adopt(c), null);
});
test("K2.10 absent controller is unavailable, not an empty library", () => {
  const c = context();
  c.reader = null;
  assert.equal(materialEvidenceOptions(c, target), null);
});
for (const flowReadFailed of [true, undefined])
  test(`K2.10 requires explicitly healthy B2 read (${flowReadFailed})`, () => {
    const c = context();
    c.flowReadFailed = flowReadFailed;
    assert.equal(adopt(c), null);
  });
test("K2.10 HR who no longer handles the original task cannot adopt", () => {
  const c = context();
  c.flow.tasks.find((t) => t.id === "HR-026")!.owner = roles.successor.name;
  assert.equal(adopt(c), null);
});
test("K2.10 stale batch revision cannot be replaced with the current revision", () => {
  const c = context();
  const token = candidate(c)!.token;
  c.flow.batches[0].revision = 1;
  assert.equal(adopt(c, "keep", token), null);
});
for (const mutate of [
  (c: EvidenceContext) => {
    c.flow.batches = [];
  },
  (c: EvidenceContext) => {
    c.flow.batches.push(structuredClone(c.flow.batches[0]));
  },
  (c: EvidenceContext) => {
    c.flow.tasks = c.flow.tasks.filter((t) => t.id !== "HR-026");
  },
  (c: EvidenceContext) => {
    c.flow.tasks.push({ ...c.flow.tasks.find((t) => t.id === "HR-026")! });
  },
  (c: EvidenceContext) => {
    c.flow.batches[0].employeeIds.push("VN-007");
  },
  (c: EvidenceContext) => {
    c.flow.batches[0].materials!.push(material());
  },
])
  test(`K2.10 rejects ambiguous or absent original relations ${mutate.toString().slice(0, 75)}`, () => {
    const c = context();
    mutate(c);
    assert.equal(materialEvidenceOptions(c, target), null);
  });
test("K2.10 no employee name or material-title matching substitutes for the selected ID", () => {
  const c = context();
  c.flow.batches[0].employeeIds = ["VN-008"];
  assert.equal(candidate(c), null);
  assert.equal(
    candidate(context(), {
      employeeId: "PRIVATE_NAME",
      archiveId: selection.archiveId,
    }),
    null,
  );
});
test("K2.10 missing and ambiguous employees cannot expose orphan archives", () => {
  for (const duplicate of [false, true]) {
    const c = context();
    const e = c.flow.employees.find((e) => e.id === "VN-007")!;
    if (duplicate) c.flow.employees.push({ ...e });
    else c.flow.employees = c.flow.employees.filter((e) => e.id !== "VN-007");
    assert.equal(candidate(c), null);
  }
});
test("K2.10 duplicate archive IDs cannot select an arbitrary record", () => {
  const c = context();
  c.reader!.archives = [...c.reader!.archives, archive(selection.archiveId)];
  assert.equal(candidate(c), null);
});
test("K2.10 withdrawn replacement never restores its older version", () => {
  const c = context();
  c.reader!.withdrawals.push({
    archiveId: selection.archiveId,
    actor: "hr",
    at: "2026-12-08T02:00:00Z",
    reason: "PRIVATE_WITHDRAW",
  });
  assert.equal(candidate(c), null);
  assert.equal(candidate(c, { ...selection, archiveId: "archive-old" }), null);
});
test("K2.10 withdrawal of an older archive leaves its current successor eligible", () => {
  const c = context();
  c.reader!.withdrawals.push({
    archiveId: "archive-old",
    actor: "hr",
    at: "2026-12-08T02:00:00Z",
    reason: "PRIVATE_WITHDRAW",
  });
  assert.ok(candidate(c));
});
test("K2.10 a new successor invalidates the exact selection without choosing another", () => {
  const c = context();
  const token = candidate(c)!.token;
  c.reader!.archives = [
    ...c.reader!.archives,
    archive("newer", { supersedes: selection.archiveId }),
  ];
  assert.equal(adopt(c, "keep", token), null);
  assert.equal(
    candidate(c, { ...selection, archiveId: "newer" })!.reference.includes(
      "newer",
    ),
    true,
  );
});
for (const patch of [
  { at: "not-a-date" },
  { at: "2026-12-08T01:00:00Z\nINJECT" },
  { id: " archive-new" },
  { id: "archive|new" },
  { kind: "bad" },
] as Partial<MaterialArchive>[])
  test(`K2.10 malformed reference metadata cannot enter a note ${JSON.stringify(patch)}`, () => {
    const c = context();
    c.reader!.archives = [archive(selection.archiveId, patch)];
    assert.equal(candidate(c), null);
  });
test("K2.10 explicit empty selections never auto-select an employee or archive", () => {
  assert.equal(candidate(context(), { employeeId: "", archiveId: "" }), null);
  assert.equal(candidate(context(), { ...selection, archiveId: "" }), null);
});
test("K2.10 allows explicit adoption into a new original material item", () => {
  const c = context();
  c.flow.batches[0].materials = [];
  assert.ok(candidate(c));
});
for (const patch of [
  { kind: "blocking", status: "open" },
  { kind: "followup", status: "received" },
] as Partial<Material>[])
  test(`K2.10 closed batch forbids ${patch.kind}/${patch.status} adoption`, () => {
    const c = context();
    c.flow.tasks.find((t) => t.id === "HR-026")!.status = "done";
    Object.assign(c.flow.batches[0].materials![0], patch);
    assert.equal(adopt(c), null);
  });
test("K2.10 completed batch still permits original open follow-up receiving", () => {
  const c = context();
  c.flow.tasks.find((t) => t.id === "HR-026")!.status = "done";
  Object.assign(c.flow.batches[0].materials![0], {
    kind: "followup",
    owner: "合成责任人",
    due: "2026-12-10",
  });
  assert.ok(candidate(c));
});
test("K2.10 requires the explicit confirmation token for this exact target", () => {
  const c = context();
  assert.equal(adopt(c, "keep", ""), null);
  const token = candidate(c)!.token;
  assert.equal(
    adoptMaterialEvidence(
      c,
      { ...target, materialId: "different" },
      selection,
      "keep",
      token,
    ),
    null,
  );
  assert.equal(
    adoptMaterialEvidence(
      c,
      target,
      { ...selection, archiveId: "contract" },
      "keep",
      token,
    ),
    null,
  );
});
test("K2.10 material draft-scope changes invalidate the disclosure confirmation", () => {
  const c = context();
  const draft = { ...target, draftScope: "original title / blocking / open" };
  const token = candidate(c, selection, draft)!.token;
  assert.equal(
    adoptMaterialEvidence(
      c,
      { ...draft, draftScope: "different title / blocking / open" },
      selection,
      "keep",
      token,
    ),
    null,
  );
});
for (const note of [
  "",
  "人工原文  ",
  "原文\n",
  "原文\r\n",
  "<script>not executed</script>",
])
  test(`K2.10 appends without altering human text ${JSON.stringify(note)}`, () => {
    const reference = candidate()!.reference;
    assert.equal(
      adopt(context(), note),
      note + (note && !note.endsWith("\n") ? "\n" : "") + reference,
    );
  });
test("K2.10 exact full-line duplicate adoption is idempotent, not a substring guess", () => {
  const reference = candidate()!.reference;
  const note = `说明\r\n${reference}\r\n后文`;
  assert.equal(adopt(context(), note), note);
  assert.equal(hasMaterialEvidence(`not ${reference}`, reference), false);
  assert.ok(
    adopt(context(), "prefix " + reference)!.endsWith("\n" + reference),
  );
});
test("K2.10 selection and adoption do not mutate any domain state", () => {
  const c = context();
  const before = JSON.stringify(c);
  assert.ok(adopt(c));
  assert.equal(JSON.stringify(c), before);
});
test("K2.10 original B2 save is separate, keeps status manual and invalidates material review", () => {
  const c = context();
  c.flow.batches[0].materialReview = {
    actor: "原核对人",
    at: "2026-12-08T01:00:00Z",
    note: "原核对依据",
  };
  const note = adopt(c)!;
  const before = structuredClone(c.flow);
  const next = runFlow(c.flow, "hr", {
    type: "material",
    batchId: target.batchId,
    revision: 0,
    material: { ...material(), note },
  });
  assert.equal(c.flow.batches[0].materials![0].note, "人工原说明");
  assert.equal(next.batches[0].materials![0].status, "open");
  assert.equal(next.batches[0].materialReview, undefined);
  assert.deepEqual(next.employees, before.employees);
  assert.deepEqual(next.batches[0].arrivals, before.batches[0].arrivals);
  assert.equal(next.batches[0].revision, 1);
  assert.throws(() =>
    runFlow(next, "hr", {
      type: "material",
      batchId: target.batchId,
      revision: 0,
      material: { ...material(), note },
    }),
  );
});
test("K2.10 original completed-followup save still requires manual received status", () => {
  const c = context();
  c.flow.tasks.find((t) => t.id === "HR-026")!.status = "done";
  const old = { ...material(), kind: "followup" as const, due: "2026-12-10" };
  c.flow.batches[0].materials = [old];
  const note = adopt(c)!;
  assert.throws(() =>
    runFlow(c.flow, "hr", {
      type: "material",
      batchId: target.batchId,
      revision: 0,
      material: { ...old, note },
    }),
  );
  const next = runFlow(c.flow, "hr", {
    type: "material",
    batchId: target.batchId,
    revision: 0,
    material: { ...old, note, status: "received" },
  });
  assert.equal(next.tasks.find((t) => t.id === "HR-026")!.status, "done");
});
test("K2.10 later archive withdrawal cannot rewrite an already saved B2 snapshot", () => {
  const c = context();
  const note = adopt(c)!;
  const next = runFlow(c.flow, "hr", {
    type: "material",
    batchId: target.batchId,
    revision: 0,
    material: { ...material(), note },
  });
  c.reader!.withdrawals.push({
    archiveId: selection.archiveId,
    actor: "hr",
    at: "2026-12-08T02:00:00Z",
    reason: "PRIVATE_WITHDRAW",
  });
  assert.equal(candidate(c), null);
  assert.equal(next.batches[0].materials![0].note, note);
});

function render(role: Role = "hr", vi = false, blocked = false) {
  const c = context();
  c.role = role;
  if (blocked) c.reader!.status = "blocked";
  const w = {
    ...c,
    t: (zh: string, vn: string) => (vi ? vn : zh),
  } as unknown as Workspace;
  return renderToStaticMarkup(
    createElement(
      WorkspaceContext.Provider,
      { value: w },
      createElement(MaterialEvidenceAdoptionView, {
        target,
        note: "PRIVATE_EXISTING_NOTE",
        reader: c.reader,
        onAdopt: () => {
          throw Error("No render-time adoption");
        },
      }),
    ),
  );
}
test("K2.10 initial UI demands explicit selection and discloses B2 visibility", () => {
  const html = render();
  assert.match(html, /管理层及后续接任经办可能读取/);
  assert.match(html, /不绑定附件/);
  assert.match(html, /请选择/);
  assert.doesNotMatch(
    html,
    /PRIVATE_|archive-new|archive-old|other-employee|checked=""/,
  );
  assert.match(html, /value="" selected=""/);
});
test("K2.10 blocked UI hides selection controls without touching original note", () => {
  const html = render("hr", false, true);
  assert.match(html, /原说明仍保留/);
  assert.doesNotMatch(html, /<select|archive-new|PRIVATE_/);
});
test("K2.10 Vietnamese UI states manual snapshot, not attachment binding", () => {
  assert.match(render("hr", true), /không gắn tệp/);
});
for (const role of ["manager", "successor", "employee"] as Role[])
  test(`K2.10 ${role} receives no picker markup`, () =>
    assert.equal(render(role), ""));
