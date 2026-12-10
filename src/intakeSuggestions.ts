import { canChooseIntake, type IntakePurpose } from "./fileIntake";
import {
  categorySuggestion,
  inspectText,
  MAX_FILE,
  MAX_TOTAL,
  type Category,
} from "./knowledge";
import { extractMaterial, MATERIAL_LIMIT } from "./employeeMaterials";
import { parseCsv } from "./storage";
import type { Role } from "./workflow";

export type IntakeSuggestion = {
  purposes: IntakePurpose[];
  recommended: IntakePurpose | "";
  reason:
    | "knowledge"
    | "employee"
    | "personal-review"
    | "roster"
    | "unknown"
    | "restricted"
    | "material-limit";
  category?: Category;
};
export type IntakeFile = Pick<File, "name" | "size" | "arrayBuffer">;
export type IntakeReadResult =
  | { ok: true; suggestion: IntakeSuggestion }
  | {
      ok: false;
      error:
        | "denied"
        | "confirmation"
        | "format"
        | "size"
        | "encoding"
        | "text"
        | "read";
    };

export function canReadIntake(role: Role) {
  return role === "hr" || role === "manager";
}

export function intakeBatchAllowed(
  existing: IntakeFile[],
  incoming: IntakeFile[],
) {
  const all = [...existing, ...incoming];
  return (
    incoming.length > 0 &&
    all.length <= 10 &&
    all.reduce((n, f) => n + f.size, 0) <= MAX_TOTAL
  );
}

export function suggestIntake(
  role: Role,
  name: string,
  text: string,
  format: "txt" | "md" | "csv",
): IntakeSuggestion {
  const denied: IntakeSuggestion = {
    purposes: [],
    recommended: "",
    reason: "restricted",
  };
  if (!canReadIntake(role)) return denied;
  const bytes = new TextEncoder().encode(text).length;
  if (format === "csv") {
    const rows = parseCsv(text);
    const header =
      rows[0]?.map((v) =>
        v
          .trim()
          .toLowerCase()
          .replace(/^\ufeff/, ""),
      ) ?? [];
    if (
      header.length > 2 &&
      header.some((v) => ["id", "工号", "mã nhân viên"].includes(v)) &&
      header.some((v) => ["name", "姓名", "họ và tên"].includes(v))
    ) {
      return role === "hr"
        ? { purposes: ["roster"], recommended: "roster", reason: "roster" }
        : denied;
    }
  }
  // These signals only restrict routing; absence of a match is not a privacy clearance.
  let personal =
    /工号|\bVN-\d+\b|劳动合同|薪资|工资|简历|身份证|护照|银行|出生日期|mã nhân viên|hợp đồng lao động|hộ chiếu|tài khoản|ngày sinh|căn cước|\bCCCD\b|\b(?:employee.?id|passport|payroll|resume|CV)\b|^\s*(?:id|name|birth)\s*[:：,]/im.test(
      name + "\n" + text,
    );
  try {
    inspectText(name, text, format);
  } catch {
    personal = true;
  }
  if (personal) {
    if (!canChooseIntake(role, "employee")) return denied;
    if (bytes > MATERIAL_LIMIT) return { ...denied, reason: "material-limit" };
    try {
      extractMaterial({ name, format, text });
      return {
        purposes: ["employee"],
        recommended: "employee",
        reason: "employee",
      };
    } catch {
      return {
        purposes: ["employee"],
        recommended: "",
        reason: "personal-review",
      };
    }
  }
  const category = categorySuggestion(text)?.category;
  return {
    purposes: category
      ? ["knowledge"]
      : bytes <= MATERIAL_LIMIT && role === "hr"
        ? ["knowledge", "employee"]
        : ["knowledge"],
    recommended: category ? "knowledge" : "",
    reason: category ? "knowledge" : "unknown",
    ...(category ? { category } : {}),
  };
}

export async function readIntakeSuggestion(
  role: Role,
  synthetic: boolean,
  file: IntakeFile,
): Promise<IntakeReadResult> {
  if (!canReadIntake(role)) return { ok: false, error: "denied" };
  if (!synthetic) return { ok: false, error: "confirmation" };
  const format = file.name.split(".").at(-1)?.toLowerCase();
  if (!["txt", "md", "csv"].includes(format ?? ""))
    return { ok: false, error: "format" };
  if (!file.size || file.size > MAX_FILE || file.name.length > 180)
    return { ok: false, error: "size" };
  let buffer: ArrayBuffer;
  try {
    buffer = await file.arrayBuffer();
  } catch {
    return { ok: false, error: "read" };
  }
  if (!buffer.byteLength || buffer.byteLength > MAX_FILE)
    return { ok: false, error: "size" };
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return { ok: false, error: "encoding" };
  }
  if (!text.trim() || /[\x00-\x08\x0B\x0C\x0E-\x1F\ufffd]/.test(text))
    return { ok: false, error: "text" };
  try {
    return {
      ok: true,
      suggestion: suggestIntake(
        role,
        file.name,
        text,
        format as "txt" | "md" | "csv",
      ),
    };
  } catch {
    return { ok: false, error: "text" };
  }
}
