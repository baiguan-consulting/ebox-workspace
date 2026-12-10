import { departments, jobs, type Employee } from "./data";
import { parseCsv } from "./storage";
export const importFields = [
  "id",
  "name",
  "department",
  "job",
  "birth",
  "joined",
] as const;
export type ImportField = (typeof importFields)[number];
export type ColumnMap = Record<ImportField, number>;
export type ImportRow = {
  line: number;
  raw: string[];
  employee: Employee;
  error: string;
  duplicate: boolean;
};
const aliases: Record<ImportField, string[]> = {
  id: ["Mã nhân viên", "工号", "id"],
  name: ["Họ và tên", "姓名", "name"],
  department: ["Phòng ban", "部门", "department"],
  job: ["Chức danh", "岗位", "job"],
  birth: ["Ngày sinh", "出生日期", "birth"],
  joined: ["Ngày vào làm", "入职日期", "joined"],
};
export function suggestedMapping(headers: string[]): ColumnMap {
  return Object.fromEntries(
    importFields.map((field) => [
      field,
      headers.findIndex((h) =>
        aliases[field].some(
          (alias) => alias.toLocaleLowerCase() === h.trim().toLocaleLowerCase(),
        ),
      ),
    ]),
  ) as ColumnMap;
}
export function readRoster(text: string) {
  if (text.includes("\ufffd")) throw new Error("ENCODING");
  const rows = parseCsv(text);
  if (rows.length < 2) throw new Error("EMPTY");
  if (rows.length > 201) throw new Error("LIMIT");
  if (rows[0].length > 30) throw new Error("COLUMNS");
  return { headers: rows[0], rows: rows.slice(1) };
}
function validDate(date: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    !Number.isNaN(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date
  );
}
export function reviewRoster(
  rows: string[][],
  map: ColumnMap,
  existing: Employee[],
  filename: string,
  today: string,
): ImportRow[] {
  const seen = new Set<string>();
  const names: Record<string, [string, string]> = { ...departments };
  const normalize = (raw: string, list: Record<string, [string, string]>) =>
    Object.keys(list).find(
      (k) =>
        k === raw ||
        list[k].some(
          (label) => label.toLocaleLowerCase() === raw.toLocaleLowerCase(),
        ),
    ) || "";
  return rows.map((raw, index) => {
    const value = (f: ImportField) => (raw[map[f]] || "").trim();
    const employee: Employee = {
      id: value("id"),
      name: value("name"),
      department: normalize(value("department"), names),
      job: normalize(value("job"), jobs),
      birth: value("birth"),
      joined: value("joined"),
      source: `${filename} · ${index + 2}`,
      status: value("joined") > today ? "incoming" : "active",
    };
    let error = "";
    if (raw.length <= Math.max(...Object.values(map))) error = "columns";
    if (importFields.some((f) => !value(f))) error = "missing";
    else if (
      !validDate(employee.birth) ||
      !validDate(employee.joined) ||
      employee.birth >= employee.joined ||
      employee.birth > today
    )
      error = "date";
    else if (!employee.department || !employee.job) error = "dictionary";
    else if (seen.has(employee.id)) error = "repeated";
    const match = existing.find((e) => e.id === employee.id);
    const duplicate =
      !!match &&
      ["name", "department", "job", "birth", "joined"].every(
        (k) => match[k as keyof Employee] === employee[k as keyof Employee],
      );
    if (match && !duplicate && !error) error = "conflict";
    if (
      existing.some((e) => e.name === employee.name && e.id !== employee.id) &&
      !error
    )
      error = "sameName";
    seen.add(employee.id);
    return { line: index + 2, raw, employee, error, duplicate };
  });
}
