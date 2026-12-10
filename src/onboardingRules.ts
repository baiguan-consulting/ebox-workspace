import type { Employee } from "./data";
import { importFields, type ColumnMap } from "./importer";
import type { Audit, Batch, FlowState } from "./workflow";
import {
  validRecruitmentReceipts,
  recruitmentSource,
  type RecruitmentReceipt,
} from "./recruitmentHandoff";

export type Material = {
  id: string;
  title: string;
  kind: "blocking" | "followup";
  status: "open" | "received";
  owner: string;
  due: string;
  note: string;
};
export type ImportDraft = {
  source: string;
  headers: string[];
  originalRows: string[][];
  rows: string[][];
  mapping: ColumnMap;
  audit: Audit[];
  recruitment?: RecruitmentReceipt[];
};
export type SavedImport = ImportDraft & {
  id: string;
  version: number;
  processedLines: number[];
  batchId?: string;
};
export const validDay = (v: unknown): v is string =>
  typeof v === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  !Number.isNaN(Date.parse(v)) &&
  new Date(v).toISOString().slice(0, 10) === v;

export function validImportDraft(v: unknown): v is ImportDraft {
  if (!v || typeof v !== "object") return false;
  const d = v as ImportDraft;
  const matrix = (rows: unknown): rows is string[][] =>
    Array.isArray(rows) &&
    rows.length > 0 &&
    rows.length <= 200 &&
    rows.every(
      (r) =>
        Array.isArray(r) &&
        r.length <= 30 &&
        r.every((x) => typeof x === "string" && x.length <= 1024 * 1024),
    );
  return (
    typeof d.source === "string" &&
    (d.recruitment === undefined ||
      (validRecruitmentReceipts(d.recruitment) &&
        d.source === recruitmentSource(d.recruitment[0].candidateId) &&
        Array.isArray(d.rows) &&
        d.rows.length === 1)) &&
    Array.isArray(d.headers) &&
    d.headers.length > 0 &&
    d.headers.length <= 30 &&
    d.headers.every((h) => typeof h === "string") &&
    matrix(d.rows) &&
    matrix(d.originalRows) &&
    d.rows.length === d.originalRows.length &&
    !!d.mapping &&
    importFields.every(
      (f) =>
        Number.isInteger(d.mapping[f]) &&
        d.mapping[f] >= 0 &&
        d.mapping[f] < d.headers.length,
    ) &&
    new Set(Object.values(d.mapping)).size === importFields.length &&
    Array.isArray(d.audit) &&
    d.audit.every(
      (a) =>
        a &&
        Number.isInteger(a.line) &&
        a.line >= 2 &&
        a.line <= d.rows.length + 1 &&
        [a.field, a.before, a.after, a.reason].every(
          (x) => typeof x === "string",
        ),
    )
  );
}
export function validSavedImport(v: unknown): v is SavedImport {
  if (!validImportDraft(v)) return false;
  const d = v as SavedImport;
  return (
    typeof d.id === "string" &&
    !!d.id &&
    Number.isInteger(d.version) &&
    d.version > 0 &&
    Array.isArray(d.processedLines) &&
    new Set(d.processedLines).size === d.processedLines.length &&
    d.processedLines.every(
      (n) => Number.isInteger(n) && n >= 2 && n <= d.rows.length + 1,
    ) &&
    (d.batchId === undefined || typeof d.batchId === "string")
  );
}
export function validMaterial(m: Material) {
  return (
    !!m &&
    [m.id, m.title, m.owner, m.due, m.note].every(
      (v) => typeof v === "string",
    ) &&
    !!m.id &&
    !!m.title.trim() &&
    ["blocking", "followup"].includes(m.kind) &&
    ["open", "received"].includes(m.status) &&
    (m.kind !== "followup" || (!!m.owner.trim() && validDay(m.due))) &&
    (m.status !== "received" || !!m.note.trim())
  );
}

// Legacy joined is ambiguous; never manufacture an original expected date from it.
export function employeeDates(e: Employee, flow: FlowState) {
  const arrival = flow.batches
    .flatMap((b) => (b.arrivals[e.id] ? [b.arrivals[e.id]] : []))
    .find((a) => a.status === "arrived");
  return {
    expected: e.expectedDate || "",
    adjusted: e.adjustedExpectedDate || "",
    actual: e.actualStartDate || arrival?.date || "",
    legacy: !e.expectedDate && !e.actualStartDate ? e.joined : "",
  };
}
export function batchCounts(batch: Batch) {
  const records = batch.employeeIds.map((id) => batch.arrivals[id]);
  const arrived = records.filter((r) => r?.status === "arrived").length;
  const cancelled = records.filter((r) => r?.status === "cancelled").length;
  return {
    arrived,
    cancelled,
    delayed: records.filter((r) => r?.status === "delayed").length,
    unresolved: records.length - arrived - cancelled,
  };
}
export function batchBlockers(
  batch: Batch,
  flow: FlowState,
): [string, string][] {
  const issues: [string, string][] = [];
  if (batchCounts(batch).unresolved)
    issues.push(["仍有人待到岗或延期", "Còn người chờ nhận việc hoặc hoãn"]);
  if (!batch.materialReview)
    issues.push(["材料要求尚未人工核对", "Chưa kiểm tra yêu cầu hồ sơ"]);
  if (
    batch.materials?.some((m) => m.kind === "blocking" && m.status === "open")
  )
    issues.push(["存在未齐的阻断材料", "Còn hồ sơ bắt buộc chưa đủ"]);
  if (
    flow.imports?.some(
      (d) => d.batchId === batch.id && d.processedLines.length < d.rows.length,
    )
  )
    issues.push([
      "原导入记录仍有未解决候选",
      "Đợt nhập gốc còn dòng chưa xử lý",
    ]);
  return issues;
}
