import { departments, jobs, type Employee } from "./data";
import { parseCsv } from "./storage";
import type { Role } from "./workflow";

export const MATERIAL_LIMIT = 64 * 1024;
export const SELF_EMPLOYEE = "VN-007";
export const materialKinds = {
  resume: ["简历", "Hồ sơ năng lực"],
  contract: ["劳动合同", "Hợp đồng lao động"],
  registration: ["入职登记", "Phiếu tiếp nhận"],
  certificate: ["证书 / 培训", "Chứng chỉ / đào tạo"],
} as const;
export type MaterialKind = keyof typeof materialKinds;
export const materialFields = {
  name: ["姓名", "Họ và tên"],
  department: ["部门", "Phòng ban"],
  job: ["岗位", "Chức danh"],
  birth: ["出生日期", "Ngày sinh"],
  contractStart: ["合同起始日", "Ngày bắt đầu hợp đồng"],
  contractEnd: ["合同结束日", "Ngày kết thúc hợp đồng"],
  education: ["教育经历", "Học vấn"],
} as const;
export type MaterialField = keyof typeof materialFields;
export type MaterialSource = {
  name: string;
  format: "txt" | "md" | "csv";
  text: string;
};
export type Evidence = {
  field: MaterialField;
  value: string;
  location: number;
  excerpt: string;
};
export type EmployeeSnapshot = Pick<
  Employee,
  "id" | "name" | "department" | "job" | "birth"
>;
export type MaterialArchive = {
  id: string;
  employee: EmployeeSnapshot;
  source: MaterialSource;
  kind: MaterialKind;
  evidence: Evidence[];
  proposed: Partial<Record<MaterialField, string>>;
  reason: string;
  shareOwn: boolean;
  supersedes: string;
  actor: "hr";
  at: string;
};
export type MaterialState = {
  version: number;
  archives: MaterialArchive[];
  withdrawals: { archiveId: string; reason: string; at: string; actor: "hr" }[];
};
export const emptyMaterials = (): MaterialState => ({
  version: 0,
  archives: [],
  withdrawals: [],
});
const fail = (zh: string, vi: string): never => {
  throw new Error(`${zh} / ${vi}`);
};
const textOK = (s: unknown, max: number) =>
  typeof s === "string" &&
  s.trim().length > 0 &&
  s.length <= max &&
  !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffd]/.test(s);
const equals = (a: string, b: string) =>
  a.trim().normalize("NFC") === b.trim().normalize("NFC");
const aliases: Record<string, MaterialField | "id"> = {
  id: "id",
  工号: "id",
  "mã nhân viên": "id",
};
for (const [key, labels] of Object.entries(materialFields)) {
  for (const label of [key, ...labels])
    aliases[label.toLowerCase()] = key as MaterialField;
}

// Deliberately label-based: arbitrary prose is not interpreted as an AI result.
export function extractMaterial(source: MaterialSource) {
  if (
    !textOK(source.name, 180) ||
    !["txt", "md", "csv"].includes(source.format) ||
    !textOK(source.text, MATERIAL_LIMIT) ||
    new TextEncoder().encode(source.text).length > MATERIAL_LIMIT
  )
    fail(
      "资料为空、编码或大小不合法（上限 64 KiB）",
      "Tài liệu rỗng, lỗi mã hóa hoặc vượt 64 KiB",
    );
  let csvRows: string[][] = [];
  if (source.format === "csv") {
    try {
      csvRows = parseCsv(source.text);
    } catch {
      fail(
        "CSV 引号未闭合，请更正原文件后重试",
        "Dấu ngoặc kép CSV chưa đóng; sửa tệp gốc và thử lại",
      );
    }
  }
  const rows =
    source.format === "csv"
      ? csvRows.map((r, i) => ({
          label: r[0] ?? "",
          value: r.slice(1).join(","),
          location: i + 1,
          excerpt: r.join(" | "),
          columns: r.length,
        }))
      : source.text
          .replace(/^\ufeff/, "")
          .split(/\r?\n/)
          .map((line, i) => {
            const m = line.match(/^\s*([^:：]+)[:：]\s*(.*)$/);
            return {
              label: m?.[1] ?? "",
              value: m?.[2] ?? "",
              location: i + 1,
              excerpt: line,
              columns: 2,
            };
          });
  const evidence: Evidence[] = [];
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const label = row.label
      .trim()
      .replace(/^\ufeff/, "")
      .toLowerCase();
    const field = Object.hasOwn(aliases, label) ? aliases[label] : undefined;
    if (!field) continue;
    if (source.format === "csv" && row.columns !== 2)
      fail("CSV 需为字段、值两列", "CSV cần hai cột: trường, giá trị");
    const value = row.value.trim();
    if (!textOK(value, 1000) || seen.has(field))
      fail(
        "字段为空或重复，请先拆分/更正原文",
        "Trường rỗng hoặc lặp; tách hoặc sửa bản gốc",
      );
    seen.add(field);
    if (field === "id") ids.push(value);
    else
      evidence.push({
        field,
        value,
        location: row.location,
        excerpt: row.excerpt,
      });
  }
  if (ids.length !== 1 || !evidence.some((e) => e.field === "name"))
    fail(
      "须明确提供唯一工号和姓名，不按同名自动匹配",
      "Cần một mã nhân viên và họ tên; không ghép theo tên",
    );
  const mentioned = new Set(source.text.match(/\bVN-\d+\b/g) ?? []);
  if ([...mentioned].some((id) => id !== ids[0]))
    fail(
      "包含不同工号，请拆分多人材料",
      "Có nhiều mã nhân viên; cần tách tài liệu",
    );
  return { employeeId: ids[0], evidence };
}
export function matchMaterial(
  source: MaterialSource,
  employee: EmployeeSnapshot,
) {
  const result = extractMaterial(source);
  if (
    !equals(result.employeeId, employee.id) ||
    !equals(
      result.evidence.find((e) => e.field === "name")!.value,
      employee.name,
    )
  )
    fail(
      "材料工号或姓名与所选员工不一致；请核实原文",
      "Mã hoặc tên không khớp nhân viên; kiểm tra bản gốc",
    );
  return result.evidence;
}
export function previousMaterialValue(
  employee: EmployeeSnapshot,
  field: MaterialField,
) {
  if (field === "department")
    return departments[employee.department]?.join(" / ") ?? employee.department;
  if (field === "job") return jobs[employee.job]?.join(" / ") ?? employee.job;
  return field in employee ? employee[field as "name" | "birth"] : "";
}
export function materialConflict(
  employee: EmployeeSnapshot,
  field: MaterialField,
  value: string,
) {
  if (field === "department" || field === "job") {
    const key = employee[field];
    const labels = (field === "department" ? departments : jobs)[key] ?? [];
    return ![key, ...labels].some((label) => equals(label, value));
  }
  const previous = previousMaterialValue(employee, field);
  return !!previous && !equals(previous, value);
}
export const latestMaterials = (s: MaterialState, employeeId?: string) =>
  s.archives.filter(
    (a) =>
      (!employeeId || a.employee.id === employeeId) &&
      !s.archives.some((n) => n.supersedes === a.id),
  );
export const isWithdrawn = (s: MaterialState, id: string) =>
  s.withdrawals.some((w) => w.archiveId === id);
export function visibleMaterials(
  s: MaterialState,
  role: Role,
  employeeId?: string,
) {
  if (role === "hr")
    return s.archives.filter(
      (a) => !employeeId || a.employee.id === employeeId,
    );
  if (role !== "employee" || (employeeId && employeeId !== SELF_EMPLOYEE))
    return [];
  return latestMaterials(s, SELF_EMPLOYEE)
    .filter((a) => a.shareOwn && !isWithdrawn(s, a.id))
    .map((a) => ({ ...a, reason: "", supersedes: "" }));
}
export type ArchiveInput = {
  source: MaterialSource;
  kind: MaterialKind;
  proposed: Partial<Record<MaterialField, string>>;
  reason: string;
  shareOwn: boolean;
  supersedes: string;
  synthetic: boolean;
  confirmedPerson: boolean;
};
function checkArchive(a: MaterialArchive) {
  if (
    !textOK(a.id, 100) ||
    a.actor !== "hr" ||
    !validTime(a.at) ||
    !Object.hasOwn(materialKinds, a.kind) ||
    !textOK(a.reason, 2000) ||
    typeof a.shareOwn !== "boolean" ||
    typeof a.supersedes !== "string"
  )
    throw new Error("ARCHIVE");
  for (const field of ["id", "name", "department", "job"] as const)
    if (!textOK(a.employee[field], 180)) throw new Error("EMPLOYEE");
  if (
    typeof a.employee.birth !== "string" ||
    a.employee.birth.length > 180 ||
    (a.employee.birth && !textOK(a.employee.birth, 180))
  )
    throw new Error("EMPLOYEE_BIRTH");
  const evidence = matchMaterial(a.source, a.employee);
  if (
    JSON.stringify(evidence) !== JSON.stringify(a.evidence) ||
    !a.proposed ||
    typeof a.proposed !== "object"
  )
    throw new Error("EVIDENCE");
  const keys = Object.keys(a.proposed);
  if (
    keys.length !== evidence.length ||
    keys.some((key) => !evidence.some((e) => e.field === key))
  )
    throw new Error("FIELDS");
  for (const e of evidence) {
    const value = a.proposed[e.field];
    if (!textOK(value, 1000)) throw new Error("PROPOSAL");
    if (e.field === "name" && !equals(value!, a.employee.name))
      throw new Error("NAME");
    if (
      ["birth", "contractStart", "contractEnd"].includes(e.field) &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(value!) ||
        Number.isNaN(Date.parse(value!)) ||
        new Date(value!).toISOString().slice(0, 10) !== value)
    )
      throw new Error("DATE");
  }
  if (
    a.proposed.contractStart &&
    a.proposed.contractEnd &&
    a.proposed.contractStart > a.proposed.contractEnd
  )
    throw new Error("CONTRACT_DATES");
}
const validTime = (s: unknown) =>
  typeof s === "string" &&
  /^\d{4}-\d\d-\d\dT/.test(s) &&
  !Number.isNaN(Date.parse(s));
export function validMaterials(value: unknown): value is MaterialState {
  try {
    const s = value as MaterialState;
    if (
      !s ||
      !Number.isSafeInteger(s.version) ||
      s.version < 0 ||
      !Array.isArray(s.archives) ||
      !Array.isArray(s.withdrawals) ||
      s.archives.length > 200 ||
      s.withdrawals.length > 200 ||
      s.version !== s.archives.length + s.withdrawals.length ||
      JSON.stringify(s).length > 4 * 1024 * 1024
    )
      return false;
    const seen = new Set<string>();
    const replaced = new Set<string>();
    for (const a of s.archives) {
      checkArchive(a);
      if (seen.has(a.id)) return false;
      if (a.supersedes) {
        const old = s.archives.find((n) => n.id === a.supersedes);
        if (
          !old ||
          !seen.has(old.id) ||
          old.employee.id !== a.employee.id ||
          old.kind !== a.kind ||
          replaced.has(old.id)
        )
          return false;
        replaced.add(old.id);
      }
      seen.add(a.id);
    }
    const withdrawn = new Set<string>();
    for (const w of s.withdrawals) {
      if (
        !seen.has(w.archiveId) ||
        withdrawn.has(w.archiveId) ||
        w.actor !== "hr" ||
        !validTime(w.at) ||
        !textOK(w.reason, 2000)
      )
        return false;
      withdrawn.add(w.archiveId);
    }
    return true;
  } catch {
    return false;
  }
}
export function materialSuccessor(
  previous: MaterialState,
  next: MaterialState,
) {
  return (
    validMaterials(previous) &&
    validMaterials(next) &&
    next.version === previous.version + 1 &&
    JSON.stringify(next.archives.slice(0, previous.archives.length)) ===
      JSON.stringify(previous.archives) &&
    JSON.stringify(next.withdrawals.slice(0, previous.withdrawals.length)) ===
      JSON.stringify(previous.withdrawals)
  );
}
export function archiveMaterial(
  state: MaterialState,
  role: Role,
  employee: EmployeeSnapshot,
  input: ArchiveInput,
  at = new Date().toISOString(),
): MaterialState {
  if (role !== "hr")
    fail(
      "仅 HR 可归档；接任不自动获得权限",
      "Chỉ HR được lưu hồ sơ; bàn giao không tự cấp quyền",
    );
  if (!validMaterials(state))
    fail("原记录损坏，未覆盖", "Dữ liệu lỗi; không ghi đè");
  if (input.synthetic !== true || input.confirmedPerson !== true)
    fail("请确认合成资料及人员归属", "Xác nhận dữ liệu tổng hợp và đúng người");
  const evidence = matchMaterial(input.source, employee);
  const duplicates = state.archives.filter(
    (a) =>
      a.employee.id === employee.id &&
      a.source.text.replace(/\r\n/g, "\n").trim() ===
        input.source.text.replace(/\r\n/g, "\n").trim(),
  );
  // A reviewed revision may correct suggestions/access without altering its source.
  const ancestors = new Set<string>();
  let previous = state.archives.find((a) => a.id === input.supersedes);
  while (previous) {
    ancestors.add(previous.id);
    previous = state.archives.find((a) => a.id === previous!.supersedes);
  }
  if (duplicates.some((a) => !ancestors.has(a.id)))
    fail(
      "相同原文已归档；请关联其当前版本复核，不重复建档",
      "Nội dung đã lưu; liên kết bản hiện tại để duyệt lại, không tạo hồ sơ trùng",
    );
  const archive: MaterialArchive = {
    id: crypto.randomUUID(),
    employee: {
      id: employee.id,
      name: employee.name,
      department: employee.department,
      job: employee.job,
      birth: employee.birth,
    },
    source: { ...input.source },
    kind: input.kind,
    evidence,
    proposed: { ...input.proposed },
    reason: input.reason.trim(),
    shareOwn: input.shareOwn,
    supersedes: input.supersedes,
    actor: "hr",
    at,
  };
  const next = {
    ...state,
    version: state.version + 1,
    archives: [...state.archives, archive],
  };
  if (!validMaterials(next))
    fail(
      "归档字段、日期、版本或容量不合法，请核对",
      "Trường, ngày, phiên bản hoặc dung lượng không hợp lệ",
    );
  return next;
}
export function withdrawMaterial(
  state: MaterialState,
  role: Role,
  archiveId: string,
  reason: string,
  at = new Date().toISOString(),
): MaterialState {
  if (
    role !== "hr" ||
    !validMaterials(state) ||
    !state.archives.some((a) => a.id === archiveId) ||
    isWithdrawn(state, archiveId) ||
    !textOK(reason, 2000)
  )
    fail(
      "撤回需 HR、有效记录及原因；不可重复撤回",
      "Rút lại cần HR, bản hợp lệ và lý do; không lặp lại",
    );
  const next: MaterialState = {
    ...state,
    version: state.version + 1,
    withdrawals: [
      ...state.withdrawals,
      { archiveId, reason: reason.trim(), at, actor: "hr" },
    ],
  };
  if (!validMaterials(next)) fail("撤回记录不合法", "Bản rút lại không hợp lệ");
  return next;
}
