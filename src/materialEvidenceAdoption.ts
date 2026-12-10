import {
  materialKinds,
  type MaterialArchive,
  type MaterialState,
} from "./employeeMaterials";
import { currentArchiveReference } from "./materialBridge";
import { canHandle, type FlowState, type Role } from "./workflow";

export type EvidenceReader = {
  status: "loading" | "ready" | "blocked";
  busy: boolean;
  archives: readonly MaterialArchive[];
  withdrawals: MaterialState["withdrawals"];
};
export type EvidenceTarget = {
  batchId: string;
  materialId: string;
  revision: number;
  draftScope?: string;
};
export type EvidenceSelection = { employeeId: string; archiveId: string };
export type EvidenceContext = {
  role: Role;
  flow: FlowState;
  flowReadFailed: boolean | undefined;
  reader: EvidenceReader | null;
};
const exactId = (v: string) =>
  typeof v === "string" &&
  !!v &&
  v.length <= 160 &&
  v.trim() === v &&
  !/[\u0000-\u001f\u007f|]/.test(v);

// Only the original authorized projection is eligible; no lookup by name or title.
export function materialEvidenceOptions(
  { role, flow, flowReadFailed, reader }: EvidenceContext,
  target: EvidenceTarget,
) {
  if (
    role !== "hr" ||
    flowReadFailed !== false ||
    !reader ||
    reader.status !== "ready" ||
    reader.busy ||
    !exactId(target.batchId) ||
    !exactId(target.materialId) ||
    !Number.isInteger(target.revision)
  )
    return null;
  const batches = flow.batches.filter((b) => b.id === target.batchId);
  if (batches.length !== 1) return null;
  const batch = batches[0];
  const tasks = flow.tasks.filter((t) => t.id === batch.taskId);
  const materials = (batch.materials || []).filter(
    (m) => m.id === target.materialId,
  );
  if (
    tasks.length !== 1 ||
    !canHandle(role, tasks[0]) ||
    (batch.revision || 0) !== target.revision ||
    new Set(batch.employeeIds).size !== batch.employeeIds.length ||
    materials.length > 1 ||
    (tasks[0].status === "done" &&
      (materials.length !== 1 ||
        materials[0].kind !== "followup" ||
        materials[0].status !== "open"))
  )
    return null;
  const records = [...reader.archives];
  return batch.employeeIds
    .filter(
      (id) =>
        exactId(id) && flow.employees.filter((e) => e.id === id).length === 1,
    )
    .map((employeeId) => ({
      employeeId,
      archives: records
        .filter(
          (a) =>
            a.employee.id === employeeId &&
            exactId(a.id) &&
            records.filter((r) => r.id === a.id).length === 1 &&
            Object.hasOwn(materialKinds, a.kind) &&
            typeof a.at === "string" &&
            !/[\u0000-\u001f\u007f|]/.test(a.at) &&
            Number.isFinite(Date.parse(a.at)) &&
            currentArchiveReference(a, records, reader.withdrawals) !== null,
        )
        .map((a) => ({ id: a.id, kind: a.kind, at: a.at })),
    }));
}

export function materialEvidenceCandidate(
  context: EvidenceContext,
  target: EvidenceTarget,
  selection: EvidenceSelection,
) {
  const employee = materialEvidenceOptions(context, target)?.find(
    (e) => e.employeeId === selection.employeeId,
  );
  const archive = employee?.archives.find((a) => a.id === selection.archiveId);
  if (!archive) return null;
  const reference = `K2: ${archive.id} | ${selection.employeeId} | ${archive.kind} | ${archive.at}`;
  return {
    reference,
    token: JSON.stringify([
      target.batchId,
      target.materialId,
      target.revision,
      target.draftScope || "",
      selection.employeeId,
      reference,
    ]),
  };
}

export function hasMaterialEvidence(note: string, reference: string) {
  return note.split(/\r?\n/).includes(reference);
}

export function adoptMaterialEvidence(
  context: EvidenceContext,
  target: EvidenceTarget,
  selection: EvidenceSelection,
  note: string,
  confirmedToken: string,
) {
  const candidate = materialEvidenceCandidate(context, target, selection);
  if (!candidate || candidate.token !== confirmedToken) return null;
  if (hasMaterialEvidence(note, candidate.reference)) return note;
  // Append without trimming or replacing the existing human explanation.
  return `${note}${note && !note.endsWith("\n") ? "\n" : ""}${candidate.reference}`;
}
