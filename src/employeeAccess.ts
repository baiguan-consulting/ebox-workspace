import type { Employee } from "./data";
import { departments, jobs } from "./data";
import { employeeDates } from "./onboardingRules";
import { csvCell } from "./storage";
import type { FlowState, Role } from "./workflow";

export type EmployeeChannel =
  "list" | "detail" | "search" | "summary" | "export" | "service";
export type EmployeeAccessSession = {
  workspace: string;
  revision: number;
  reports: { employeeId: string; fingerprint: string }[];
};
export type EmployeeDirectoryRecord = Pick<
  Employee,
  "id" | "name" | "department" | "job" | "status"
> & {
  dates: ReturnType<typeof employeeDates>;
  recruitment: boolean;
  birth?: string;
  source?: string;
};
export const employeeAccessScope = (search: string) => {
  const id = new URLSearchParams(search).get("demo");
  return id && /^[a-zA-Z0-9-]{1,40}$/.test(id) ? `b2:${id}` : "b2";
};
export const emptyEmployeeAccess = (
  workspace: string,
): EmployeeAccessSession => ({ workspace, revision: 0, reports: [] });
const fingerprint = (e: Employee) =>
  JSON.stringify([e.id, e.name, e.department, e.job]);
const uniqueEmployee = (flow: FlowState, id: string) => {
  const matches = flow.employees.filter((e) => e.id === id);
  return matches.length === 1 ? matches[0] : undefined;
};
export function pruneEmployeeAccess(
  session: EmployeeAccessSession,
  flow: FlowState,
) {
  const reports = session.reports.filter((r) => {
    const e = uniqueEmployee(flow, r.employeeId);
    return e && fingerprint(e) === r.fingerprint;
  });
  return reports.length === session.reports.length
    ? session
    : { ...session, revision: session.revision + 1, reports };
}
export function assignEmployeeReports(
  role: Role,
  ready: boolean,
  workspace: string,
  session: EmployeeAccessSession,
  flow: FlowState,
  employeeIds: string[],
  expectedRevision: number,
) {
  if (
    role !== "hr" ||
    !ready ||
    workspace !== session.workspace ||
    expectedRevision !== session.revision ||
    new Set(employeeIds).size !== employeeIds.length ||
    employeeIds.some((id) => !uniqueEmployee(flow, id))
  )
    throw Error(
      "权限范围已变化或无权维护，请重新核对 / Phạm vi đã đổi hoặc không được sửa; kiểm tra lại",
    );
  return {
    ...session,
    revision: session.revision + 1,
    reports: employeeIds.map((employeeId) => ({
      employeeId,
      fingerprint: fingerprint(uniqueEmployee(flow, employeeId)!),
    })),
  };
}

export function readEmployeeDirectory(
  role: Role,
  ready: boolean,
  workspace: string,
  session: EmployeeAccessSession,
  flow: FlowState,
  channel: EmployeeChannel,
  employeeId?: string,
): EmployeeDirectoryRecord[] {
  if (
    !ready ||
    session.workspace !== workspace ||
    !["list", "detail", "search", "summary", "export", "service"].includes(
      channel,
    )
  )
    return [];
  return flow.employees.flatMap((e) => {
    if (employeeId !== undefined && e.id !== employeeId) return [];
    if (!uniqueEmployee(flow, e.id)) return [];
    const own = role === "employee" && e.id === "VN-007";
    const report =
      role === "manager" &&
      session.reports.some(
        (r) => r.employeeId === e.id && r.fingerprint === fingerprint(e),
      );
    if (role !== "hr" && !own && !report) return [];
    // Construct an allowlist projection, never spread a raw employee into downstream output.
    const record: EmployeeDirectoryRecord = {
      id: e.id,
      name: e.name,
      department: e.department,
      job: e.job,
      status: e.status,
      dates: { ...employeeDates(e, flow) },
      recruitment: !!flow.imports?.some(
        (d) =>
          d.recruitment &&
          d.batchId &&
          flow.batches.some(
            (b) => b.id === d.batchId && b.employeeIds.includes(e.id),
          ),
      ),
    };
    if ((role === "hr" || own) && channel === "detail") record.birth = e.birth;
    if (role === "hr" && ["detail", "export"].includes(channel))
      record.source = e.source;
    return [record];
  });
}

export function employeeDirectoryCsv(
  records: EmployeeDirectoryRecord[],
  lang: "zh" | "vi",
  view: "list" | "detail" = "list",
) {
  const t = (zh: string, vi: string) => (lang === "zh" ? zh : vi);
  if (view === "detail")
    return [
      [
        t("姓名", "Họ và tên"),
        t("工号", "Mã nhân viên"),
        t("部门", "Phòng ban"),
        t("原预计日期", "Ngày dự kiến gốc"),
        t("调整预计日期", "Ngày dự kiến mới"),
        t("实际到岗日期", "Ngày nhận việc thực tế"),
        t("旧日期（含义待复核）", "Ngày cũ (cần xác minh)"),
      ],
      ...records.map((e) => [
        e.name,
        e.id,
        departments[e.department]?.[lang === "zh" ? 0 : 1] || e.department,
        e.dates.expected,
        e.dates.adjusted,
        e.dates.actual,
        e.dates.legacy,
      ]),
    ]
      .map((row) => row.map(csvCell).join(","))
      .join("\r\n");
  const includeSource = records.some(
    (r) => r.recruitment && Object.hasOwn(r, "source"),
  );
  return [
    [
      t("工号", "Mã nhân viên"),
      t("姓名", "Họ và tên"),
      t("部门", "Phòng ban"),
      t("岗位", "Chức danh"),
      t("原预计日期", "Ngày dự kiến gốc"),
      t("调整预计日期", "Ngày dự kiến mới"),
      t("实际到岗日期", "Ngày nhận việc thực tế"),
      t("旧日期（含义待复核）", "Ngày cũ (cần xác minh)"),
      t("状态", "Trạng thái"),
      ...(includeSource ? [t("原始资料来源", "Nguồn tài liệu gốc")] : []),
    ],
    ...records.map((e) => [
      e.id,
      e.name,
      departments[e.department]?.[lang === "zh" ? 0 : 1] || e.department,
      jobs[e.job]?.[lang === "zh" ? 0 : 1] || e.job,
      e.dates.expected,
      e.dates.adjusted,
      e.dates.actual,
      e.dates.legacy,
      e.status === "active"
        ? t("在职", "Đang làm việc")
        : e.status === "cancelled"
          ? t("已取消入职", "Đã hủy nhận việc")
          : t("待入职", "Dự kiến nhận việc"),
      ...(includeSource ? [e.source ?? ""] : []),
    ]),
  ]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n");
}

export function employeeServiceContext(
  role: Role,
  ready: boolean,
  workspace: string,
  session: EmployeeAccessSession,
  flow: FlowState,
) {
  return {
    permissionRevision: session.revision,
    employees: readEmployeeDirectory(
      role,
      ready,
      workspace,
      session,
      flow,
      "service",
    ),
  };
}
