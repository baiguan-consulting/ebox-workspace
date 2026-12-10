import { useWorkspace } from "./context";
import { materialKinds } from "./employeeMaterials";
import {
  archiveStatuses,
  emptyArchiveFilters,
  type ArchiveFilters,
} from "./materialArchiveLookup";

export function MaterialArchiveSearch({
  status,
  filters,
  onChange,
  total,
  count,
}: {
  status: "ready" | "loading" | "blocked";
  filters: ArchiveFilters;
  onChange: (filters: ArchiveFilters) => void;
  total: number;
  count: number;
}) {
  const { role, t } = useWorkspace();
  if (role !== "hr" || status !== "ready") return null;
  return (
    <div
      className="em-lookup"
      role="search"
      aria-label={t("归档查找", "Tìm hồ sơ lưu")}
    >
      <p className="k-note">
        {t(
          "仅查文件名、归档编号、工号或归档时姓名；不查正文、建议值及内部说明。筛选不改归档、可见范围或入职状态。",
          "Chỉ tìm tên tệp, mã bản lưu, mã hoặc tên nhân viên lúc lưu; không tìm nội dung, đề xuất hay ghi chú nội bộ. Bộ lọc không đổi hồ sơ, quyền đọc hay tiếp nhận.",
        )}
      </p>
      <div className="em-lookup-fields">
        <label>
          {t("查找归档（最多 120 字）", "Tìm hồ sơ (tối đa 120 ký tự)")}
          <input
            type="search"
            maxLength={120}
            value={filters.query}
            onChange={(e) => onChange({ ...filters, query: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
          />
        </label>
        <label>
          {t("归档材料类型", "Loại hồ sơ lưu")}
          <select
            value={filters.kind}
            onChange={(e) =>
              onChange({
                ...filters,
                kind: e.target.value as ArchiveFilters["kind"],
              })
            }
          >
            <option value="all">{t("全部类型", "Mọi loại")}</option>
            {Object.entries(materialKinds).map(([key, labels]) => (
              <option key={key} value={key}>
                {t(labels[0], labels[1])}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("归档版本状态", "Trạng thái bản lưu")}
          <select
            value={filters.status}
            onChange={(e) =>
              onChange({
                ...filters,
                status: e.target.value as ArchiveFilters["status"],
              })
            }
          >
            <option value="all">{t("全部状态", "Mọi trạng thái")}</option>
            {Object.entries(archiveStatuses).map(([key, labels]) => (
              <option key={key} value={key}>
                {t(labels[0], labels[1])}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="button"
          onClick={() => onChange(emptyArchiveFilters())}
        >
          {t("清除归档筛选", "Xóa bộ lọc hồ sơ")}
        </button>
      </div>
      <p role="status">
        {t(
          `当前员工范围：${count} / ${total} 份归档`,
          `Phạm vi nhân viên đã chọn: ${count} / ${total} bản lưu`,
        )}
      </p>
    </div>
  );
}
