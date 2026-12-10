import { useState } from "react";
import { useWorkspace } from "./context";
import {
  audienceLabels,
  knowledgeCategories,
  type Revision,
} from "./knowledge";
import type { KnowledgeComparisonField } from "./knowledgeComparison";
import {
  previewKnowledgeDraft,
  type KnowledgeDraftFields,
} from "./knowledgeDraftPreview";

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

export function KnowledgeDraftChangeCheck({
  revisionId,
  revisions,
  fields,
  status,
  busy,
}: {
  revisionId: string;
  revisions: readonly Revision[];
  fields: KnowledgeDraftFields;
  status: "ready" | "loading" | "blocked";
  busy: boolean;
}) {
  const { role, t } = useWorkspace();
  const [expanded, setExpanded] = useState(false);
  const result = previewKnowledgeDraft(
    role,
    status,
    busy,
    revisions,
    revisionId,
    fields,
  );
  if (!result) return null;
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
  return (
    <details
      className="k-version-comparison k-draft-change-check"
      open={expanded}
      onToggle={(e) => setExpanded(e.currentTarget.open)}
    >
      <summary>
        {t(
          "核对本次草稿修改（保存前）",
          "Đối chiếu sửa đổi bản nháp (trước khi lưu)",
        )}
      </summary>
      {expanded && (
        <div className="k-comparison-content">
          <p className="muted small">
            {t(
              "仅比较这份草稿的已保存值与当前输入，不是已发布历史版本对比。按原值逐字段核对，不是 AI 或语义判断；不核验真实性、适用性或保存、提交、发布资格。",
              "Chỉ so giá trị đã lưu của chính bản nháp này với nội dung đang nhập, không so với lịch sử đã đăng. So từng trường theo giá trị gốc, không phải AI hay đánh giá ngữ nghĩa; không xác minh tính xác thực, tính áp dụng hoặc điều kiện lưu, gửi, đăng.",
            )}
          </p>
          <p className="k-comparison-id">
            {t("本次草稿基准", "Mốc bản nháp này")}: v{result.revision.number} ·{" "}
            {result.revision.id}
            <br />
            {t("知识条目", "Mục kiến thức")}: {result.revision.articleId}
          </p>
          <p role="status">
            {result.changes.length
              ? t(
                  `${result.changes.length} 项未保存修改；不会自动保存、提交或发布。`,
                  `${result.changes.length} mục sửa chưa lưu; không tự lưu, gửi hoặc đăng.`,
                )
              : t(
                  "所比较字段无未保存修改；不代表内容完整或已获核验、批准。",
                  "Các trường được so sánh không có sửa đổi chưa lưu; không có nghĩa nội dung đầy đủ, đã xác minh hay phê duyệt.",
                )}
          </p>
          <div className="k-comparison-changes">
            {result.changes.map((change) => (
              <section className="k-comparison-change" key={change.field}>
                <h4>{t(...labels[change.field])}</h4>
                <div className="k-comparison-pair">
                  <div>
                    <span>
                      {t("这份草稿已保存值", "Giá trị đã lưu của bản nháp này")}
                    </span>
                    <pre>{display(change.field, change.before)}</pre>
                  </div>
                  <div>
                    <span>
                      {t("当前输入（未保存）", "Đang nhập (chưa lưu)")}
                    </span>
                    <pre>{display(change.field, change.after)}</pre>
                  </div>
                </div>
              </section>
            ))}
          </div>
        </div>
      )}
    </details>
  );
}
