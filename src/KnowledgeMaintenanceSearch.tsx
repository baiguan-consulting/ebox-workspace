import { useWorkspace } from "./context";
import { knowledgeCategories } from "./knowledge";
import {
  emptyMaintenanceFilters,
  lookupMaintenanceVersions,
  type MaintenanceFilters,
} from "./knowledgeMaintenanceLookup";

export function KnowledgeMaintenanceSearch({
  result,
  filters,
  onChange,
}: {
  result: ReturnType<typeof lookupMaintenanceVersions>;
  filters: MaintenanceFilters;
  onChange: (filters: MaintenanceFilters) => void;
}) {
  const { role, t } = useWorkspace();
  if ((role !== "hr" && role !== "manager") || !result) return null;
  return (
    <div
      className="k-maintenance-search"
      role="search"
      aria-label={t("知识维护查找", "Tìm phiên bản biên soạn")}
    >
      <p className="muted small">
        {t(
          "只查已保存的标题、版本编号或条目编号，不查正文、来源与内部说明。与上方版本状态取交集；不改变阅读受众或发布状态。",
          "Chỉ tìm tiêu đề, mã phiên bản hoặc mã mục đã lưu, không tìm nội dung, nguồn hay ghi chú nội bộ. Kết hợp với trạng thái phía trên; không đổi đối tượng đọc hay trạng thái đăng.",
        )}
      </p>
      <div className="k-maintenance-fields">
        <label>
          {t(
            "查找维护版本（最多 120 字）",
            "Tìm bản biên soạn (tối đa 120 ký tự)",
          )}
          <input
            type="search"
            value={filters.query}
            maxLength={120}
            onChange={(e) => onChange({ ...filters, query: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
          />
        </label>
        <label>
          {t("维护版本分类", "Phân loại bản biên soạn")}
          <select
            value={filters.category}
            onChange={(e) =>
              onChange({
                ...filters,
                category: e.target.value as MaintenanceFilters["category"],
              })
            }
          >
            <option value="all">{t("全部分类", "Mọi loại")}</option>
            <option value="unclassified">
              {t("尚未分类", "Chưa phân loại")}
            </option>
            {Object.entries(knowledgeCategories).map(([id, labels]) => (
              <option key={id} value={id}>
                {t(...labels)}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="button"
          onClick={() => onChange(emptyMaintenanceFilters())}
        >
          {t("清除查找与分类", "Xóa tìm kiếm & phân loại")}
        </button>
      </div>
      {result.invalidQuery && (
        <p role="alert" className="k-error">
          {t(
            "查询超过 120 字符，请缩短后重试；未截取部分条件。",
            "Truy vấn vượt 120 ký tự; rút ngắn rồi thử lại, không cắt bớt điều kiện.",
          )}
        </p>
      )}
      <p role="status" className="muted small">
        {t(
          `当前状态范围：${result.matches.length} / ${result.total} 个授权版本`,
          `Trong trạng thái đã chọn: ${result.matches.length} / ${result.total} bản được phép`,
        )}
      </p>
    </div>
  );
}
