import type { Employee } from "./data";
import { useWorkspace } from "./context";
import { employeeDates } from "./onboardingRules";

export function EmployeeDates({ employee }: { employee: Employee }) {
  const { flow } = useWorkspace();
  const dates = employeeDates(employee, flow);
  return <EmployeeDateView dates={dates} />;
}
export function EmployeeDateView({
  dates,
}: {
  dates: ReturnType<typeof employeeDates>;
}) {
  const { t } = useWorkspace();
  return (
    <div className="employee-dates">
      <small>
        {t("原预计", "Dự kiến gốc")}:{" "}
        {dates.expected || t("待复核", "Cần kiểm tra")}
      </small>
      {dates.adjusted && (
        <small>
          {t("调整预计", "Dự kiến mới")}: {dates.adjusted}
        </small>
      )}
      <small>
        {t("实际到岗", "Thực tế")}: {dates.actual || "—"}
      </small>
      {dates.legacy && (
        <small className="legacy-date">
          {t("旧日期（含义待复核）", "Ngày cũ (cần xác minh ý nghĩa)")}:{" "}
          {dates.legacy}
        </small>
      )}
    </div>
  );
}
