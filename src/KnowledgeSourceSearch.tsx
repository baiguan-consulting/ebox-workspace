import { useWorkspace } from "./context";
import {
  emptySourceFilters,
  lookupKnowledgeSources,
  type SourceFilters,
} from "./knowledgeSourceLookup";

export function KnowledgeSourceSearch({
  result,
  filters,
  onChange,
}: {
  result: ReturnType<typeof lookupKnowledgeSources>;
  filters: SourceFilters;
  onChange: (filters: SourceFilters) => void;
}) {
  const { role, t } = useWorkspace();
  if ((role !== "hr" && role !== "manager") || !result) return null;
  return (
    <div
      className="k-source-search"
      role="search"
      aria-label={t("知识原资料查找", "Tìm nguồn tri thức")}
    >
      <p className="muted small">
        {t(
          "只查本人已保存的资料名称、资料编号；格式和上方状态取交集。不查正文或拒绝原因，不自动选资料、创建草稿或发布。",
          "Chỉ tìm tên và mã nguồn đã lưu của tôi; kết hợp định dạng với trạng thái phía trên. Không tìm nội dung hay lý do từ chối, không tự chọn nguồn, tạo nháp hay đăng.",
        )}
      </p>
      <div className="k-source-fields">
        <label>
          {t("查找原资料（最多 120 字）", "Tìm nguồn (tối đa 120 ký tự)")}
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
          {t("原资料格式", "Định dạng nguồn")}
          <select
            value={filters.kind}
            onChange={(e) =>
              onChange({
                ...filters,
                kind: e.target.value as SourceFilters["kind"],
              })
            }
          >
            <option value="all">{t("全部格式", "Mọi định dạng")}</option>
            {["txt", "md", "csv"].map((kind) => (
              <option key={kind} value={kind}>
                {kind.toUpperCase()}
              </option>
            ))}
            <option value="paste">{t("粘贴文本", "Văn bản dán")}</option>
          </select>
        </label>
        <button
          type="button"
          className="button"
          onClick={() => onChange(emptySourceFilters())}
        >
          {t("清除原资料查找", "Xóa tìm nguồn")}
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
          `当前状态范围：${result.matches.length} / ${result.total} 份本人原资料`,
          `Trong trạng thái đã chọn: ${result.matches.length} / ${result.total} nguồn của tôi`,
        )}
      </p>
    </div>
  );
}
