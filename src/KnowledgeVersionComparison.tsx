import { useState } from "react";
import { useWorkspace } from "./context";
import {
  audienceLabels,
  knowledgeCategories,
  type Revision,
} from "./knowledge";
import {
  compareSavedKnowledge,
  type KnowledgeComparisonField,
} from "./knowledgeComparison";

const labels: Record<KnowledgeComparisonField, [string, string]> = {
  title: ["标题", "Tiêu đề"],
  category: ["主分类", "Phân loại chính"],
  body: ["正文", "Nội dung"],
  tags: ["标签", "Nhãn"],
  audience: ["适用受众", "Đối tượng áp dụng"],
  start: ["生效日", "Ngày hiệu lực"],
  end: ["失效日", "Ngày hết hạn"],
  sourceLabel: ["员工可见来源标签", "Nhãn nguồn cho nhân viên"],
  sourceLocation: ["内部原文定位说明", "Vị trí nguồn nội bộ"],
  sourcesConfirmed: ["人工来源确认", "Xác nhận nguồn thủ công"],
};

export function KnowledgeVersionComparison({
  revisionId,
  revisions,
  status,
  dirty = false,
}: {
  revisionId: string;
  revisions: readonly Revision[];
  status: "ready" | "loading" | "blocked";
  dirty?: boolean;
}) {
  const { role, t } = useWorkspace();
  const [expanded, setExpanded] = useState(false);
  const comparison = compareSavedKnowledge(role, status, revisions, revisionId);
  if (!comparison) return null;
  const display = (
    field: KnowledgeComparisonField,
    value: string | boolean,
  ) => {
    if (typeof value === "boolean")
      return value ? t("已确认", "Đã xác nhận") : t("未确认", "Chưa xác nhận");
    if (!value) return t("（空）", "(Trống)");
    if (field === "category" && Object.hasOwn(knowledgeCategories, value))
      return t(
        ...knowledgeCategories[value as keyof typeof knowledgeCategories],
      );
    if (field === "audience" && Object.hasOwn(audienceLabels, value))
      return t(...audienceLabels[value as keyof typeof audienceLabels]);
    return value;
  };
  const count =
    comparison.changes.length + (comparison.sources?.changed ? 1 : 0);
  return (
    <details
      className="k-version-comparison"
      open={expanded}
      onToggle={(e) => setExpanded(e.currentTarget.open)}
    >
      <summary>
        {t("查看已保存版本差异", "Xem khác biệt phiên bản đã lưu")}
      </summary>
      {expanded && (
        <div className="k-comparison-content">
          <p className="muted small">
            {t(
              "仅比较已保存字段，不含正在编辑的输入；按原值逐字段比较，不是 AI 或语义判断，不代表已核验或批准。",
              "Chỉ so sánh trường đã lưu, không gồm nội dung đang sửa; so theo giá trị gốc, không phải AI hay đánh giá ngữ nghĩa, không xác minh hoặc phê duyệt.",
            )}
          </p>
          {dirty && (
            <p className="k-note" role="status">
              {t(
                "当前有未保存修改，尚未计入差异。原保存和提交规则不变。",
                "Có thay đổi chưa lưu, chưa tính vào so sánh. Quy tắc lưu và gửi không đổi.",
              )}
            </p>
          )}
          <p className="k-comparison-id">
            {t("所选已保存版本", "Phiên bản đã lưu được chọn")}: v
            {comparison.selected.number} · {comparison.selected.id}
          </p>
          {!comparison.baseline ? (
            <p role="status">
              {t(
                "没有可对比的较早可见已发布版本；不将草稿、待复核、其他条目或较新版本当作基准。请按原流程逐项核对来源。",
                "Không có bản đã đăng cũ hơn được phép xem để so sánh; không dùng bản nháp, chờ duyệt, mục khác hoặc bản mới hơn làm mốc. Tiếp tục đối chiếu nguồn theo quy trình gốc.",
              )}
            </p>
          ) : (
            <>
              <p className="k-comparison-id">
                {t(
                  "基准：最近可见的较早已发布历史版本",
                  "Mốc: bản đã đăng cũ hơn gần nhất được phép xem",
                )}
                : v{comparison.baseline.number} · {comparison.baseline.id}
              </p>
              <p role="status">
                {count
                  ? t(
                      `${count} 项已保存内容变化`,
                      `${count} mục đã lưu thay đổi`,
                    )
                  : t(
                      "所比较字段与原资料关联均无变化；不代表有效期、适用性或真实性已获确认。",
                      "Các trường và liên kết nguồn được so sánh không đổi; không xác nhận hiệu lực, tính áp dụng hay tính xác thực.",
                    )}
              </p>
              {comparison.sources?.changed && (
                <p className="k-note k-comparison-sources">
                  {t(
                    `原资料关联已变更：${comparison.sources.before} → ${comparison.sources.after} 份。数量相同也可能是不同原件，请在原来源区核对；此处不复制原件正文。`,
                    `Liên kết nguồn thay đổi: ${comparison.sources.before} → ${comparison.sources.after} tài liệu. Cùng số lượng vẫn có thể khác nguồn; đối chiếu ở vùng nguồn gốc, không chép nguyên văn tại đây.`,
                  )}
                </p>
              )}
              <div className="k-comparison-changes">
                {comparison.changes.map((change) => (
                  <section className="k-comparison-change" key={change.field}>
                    <h4>{t(...labels[change.field])}</h4>
                    <div className="k-comparison-pair">
                      <div>
                        <span>{t("基准值", "Giá trị mốc")}</span>
                        <pre>{display(change.field, change.before)}</pre>
                      </div>
                      <div>
                        <span>
                          {t("所选已保存值", "Giá trị đã lưu được chọn")}
                        </span>
                        <pre>{display(change.field, change.after)}</pre>
                      </div>
                    </div>
                  </section>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </details>
  );
}
