import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useUnsavedChanges, useWorkspace } from "./context";
import { EmployeeMaterialProvider } from "./EmployeeMaterialContext";
import {
  assignEmployeeReports,
  emptyEmployeeAccess,
  employeeAccessScope,
  employeeDirectoryCsv,
  pruneEmployeeAccess,
  readEmployeeDirectory,
  type EmployeeAccessSession,
  type EmployeeChannel,
} from "./employeeAccess";

function useController() {
  const { role, flow, flowReadFailed, notify, t } = useWorkspace();
  const workspace = employeeAccessScope(
    typeof location === "undefined" ? "" : location.search,
  );
  const [session, setSession] = useState(() => emptyEmployeeAccess(workspace));
  const ready = flowReadFailed === false;
  const live = useRef({ role, flow, ready, workspace, session });
  live.current = { role, flow, ready, workspace, session };
  useEffect(() => {
    if (ready) setSession((old) => pruneEmployeeAccess(old, flow));
  }, [flow, ready]);
  const read = (channel: EmployeeChannel, id?: string) => {
    const now = live.current;
    if (now.role !== role) return [];
    return readEmployeeDirectory(
      now.role,
      now.ready,
      now.workspace,
      now.session,
      now.flow,
      channel,
      id,
    );
  };
  return {
    session: role === "hr" ? session : undefined,
    ready,
    read,
    summaryVersion: JSON.stringify([
      role,
      ready,
      workspace,
      session.revision,
      read("summary"),
    ]),
    exportCsv: (
      lang: "zh" | "vi",
      ids: string[],
      view: "list" | "detail" = "list",
    ) => {
      const records = read("export").filter((e) => ids.includes(e.id));
      return records.length ? employeeDirectoryCsv(records, lang, view) : null;
    },
    assign: (ids: string[], revision: number) => {
      const now = live.current;
      if (role !== now.role) return false;
      try {
        const next = assignEmployeeReports(
          now.role,
          now.ready,
          now.workspace,
          now.session,
          now.flow,
          ids,
          revision,
        );
        live.current = { ...now, session: next };
        setSession(next);
        notify(
          t(
            "本次直属范围已更新；未写入原业务库，刷新后失效",
            "Đã cập nhật phạm vi phiên; không ghi kho gốc, tải lại sẽ hết hiệu lực",
          ),
        );
        return true;
      } catch (error) {
        notify((error as Error).message);
        return false;
      }
    },
  };
}
type Controller = ReturnType<typeof useController>;
export const EmployeeAccessContext = createContext<Controller | null>(null);
export function EmployeeAccessProvider({ children }: { children: ReactNode }) {
  const value = useController();
  return (
    <EmployeeAccessContext.Provider value={value}>
      {children}
    </EmployeeAccessContext.Provider>
  );
}
export function EmployeeServicesProvider({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <EmployeeAccessProvider>
      <EmployeeMaterialProvider>{children}</EmployeeMaterialProvider>
    </EmployeeAccessProvider>
  );
}
export const useEmployeeAccess = () => useContext(EmployeeAccessContext);

export function EmployeeAccessSettings() {
  const { role, t } = useWorkspace();
  const access = useEmployeeAccess();
  if (!access) return null;
  return (
    <section className="panel settings-card">
      <h3>{t("员工对象与字段范围", "Phạm vi nhân viên và trường dữ liệu")}</h3>
      <p className="muted small">
        {t(
          "本地合成权限基础，不是真实账号鉴权。直属范围只开放基础任职字段，不开放出生日期、原始来源、简历/合同原文或薪酬。原业务审批、材料与交接规则另行保留，不由此授予。",
          "Quyền tổng hợp cục bộ, không phải xác thực thật. Phạm vi cấp trên chỉ mở thông tin công việc cơ bản; không ngày sinh, nguồn gốc, CV/hợp đồng hay lương. Không tự cấp quyền phê duyệt, tài liệu hoặc bàn giao gốc.",
        )}
      </p>
      {role === "hr" && access.session ? (
        <ReportAssignment
          key={access.session.revision}
          session={access.session}
        />
      ) : (
        <p className="muted small">
          {t(
            "由 HR 明确维护直属范围；不按同部门、职级或管理层身份自动推断。",
            "HR xác định phạm vi cấp trên; không suy ra theo phòng ban, cấp bậc hay vai trò quản lý.",
          )}
        </p>
      )}
    </section>
  );
}
function ReportAssignment({ session }: { session: EmployeeAccessSession }) {
  const { t } = useWorkspace();
  const access = useEmployeeAccess()!;
  const [ids, setIds] = useState(session.reports.map((r) => r.employeeId));
  useUnsavedChanges(
    JSON.stringify([...ids].sort()) !==
      JSON.stringify(session.reports.map((r) => r.employeeId).sort()),
  );
  return (
    <>
      <p className="muted small">
        {t(
          "为当前合成管理层刘远指定直属员工。本次页面会话内生效，切换身份可验收；刷新后须重新指定。",
          "Chọn cấp dưới cho quản lý tổng hợp Lưu Viễn. Có hiệu lực trong phiên trang, có thể đổi vai trò để kiểm tra; tải lại phải chọn lại.",
        )}
      </p>
      <fieldset disabled={!access.ready} className="em-edit">
        {access.read("list").map((e) => (
          <label className="em-check" key={e.id}>
            <input
              type="checkbox"
              checked={ids.includes(e.id)}
              onChange={(event) =>
                setIds((old) =>
                  event.target.checked
                    ? [...old, e.id]
                    : old.filter((id) => id !== e.id),
                )
              }
            />
            {e.id} · {e.name}
          </label>
        ))}
        <div className="em-queue-row">
          <button
            className="button primary"
            onClick={() => access.assign(ids, session.revision)}
          >
            {t("更新本次直属范围", "Cập nhật cấp dưới trong phiên")}
          </button>
          <button
            className="button"
            onClick={() => access.assign([], session.revision)}
          >
            {t("撤销本次直属范围", "Thu hồi cấp dưới trong phiên")}
          </button>
        </div>
      </fieldset>
    </>
  );
}
