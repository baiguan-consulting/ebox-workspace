import { useState } from "react";
import { useWorkspace } from "./context";
import {
  audienceLabels,
  knowledgeCategories,
  type Revision,
} from "./knowledge";
import type { KnowledgeComparisonField } from "./knowledgeComparison";
import { summarizeKnowledgeSubmission } from "./knowledgeSubmissionSummary";

const labels: Record<KnowledgeComparisonField, [string, string]> = {
  title: ["已保存标题", "Tiêu đề đã lưu"],
  category: ["已保存主分类", "Phân loại chính đã lưu"],
  body: ["已保存正文", "Nội dung đã lưu"],
  tags: ["已保存标签", "Nhãn đã lưu"],
  audience: ["已保存适用受众", "Đối tượng áp dụng đã lưu"],
  start: ["已保存生效日", "Ngày hiệu lực đã lưu"],
  end: ["已保存失效日", "Ngày hết hạn đã lưu"],
  sourceLabel: ["已保存员工可见来源标签", "Nhãn nguồn cho nhân viên đã lưu"],
  sourceLocation: ["已保存内部原文定位说明", "Vị trí nguồn nội bộ đã lưu"],
  sourcesConfirmed: ["已保存人工来源确认", "Xác nhận nguồn thủ công đã lưu"],
};

export function KnowledgeSubmissionCheck({
  revisionId,
  revisions,
  status,
  busy,
  dirty,
  day,
}: {
  revisionId: string;
  revisions: readonly Revision[];
  status: "ready" | "loading" | "blocked";
  busy: boolean;
  dirty: boolean;
  day: string;
}) {
  const { role, t } = useWorkspace();
  const [expanded, setExpanded] = useState(false);
  const summary = summarizeKnowledgeSubmission(
    role,
    status,
    busy,
    revisions,
    revisionId,
  );
  if (!summary) return null;
  const display = (
    field: KnowledgeComparisonField,
    value: string | boolean,
  ) => {
    if (typeof value === "boolean")
      return value ? t("已确认", "Đã xác nhận") : t("未确认", "Chưa xác nhận");
    if (!value)
      return t(
        "（空；提交仍须原规则校验）",
        "(Trống; vẫn phải kiểm tra theo quy tắc gửi gốc)",
      );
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
      className="k-version-comparison k-submission-check"
      open={expanded}
      onToggle={(e) => setExpanded(e.currentTarget.open)}
    >
      <summary>
        {t("核对即将提交的已保存版本", "Đối chiếu phiên bản đã lưu sắp gửi")}
      </summary>
      {expanded && (
        <div className="k-comparison-content">
          <p className="muted small">
            {t(
              "仅展示这份草稿的已保存内容，不含当前未保存输入。这里不是 AI 审核、来源核验或提交资格检查；空值、日期、同名冲突等仍由原提交规则校验。展开不表示已确认或已提交。",
              "Chỉ hiển thị nội dung đã lưu của chính bản nháp này, không gồm nội dung sửa chưa lưu. Đây không phải duyệt AI, xác minh nguồn hay kiểm tra điều kiện gửi; giá trị trống, ngày, trùng tên vẫn do quy tắc gửi gốc kiểm tra. Mở xem không có nghĩa đã xác nhận hay đã gửi.",
            )}
          </p>
          <p className="k-comparison-id">
            {t("本次已保存草稿", "Bản nháp đã lưu này")}: v
            {summary.revision.number} · {summary.revision.id}
            <br />
            {t("知识条目", "Mục kiến thức")}: {summary.revision.articleId}
            <br />
            {t(
              "工作区业务日期（越南时间）",
              "Ngày nghiệp vụ (giờ Việt Nam)",
            )}: {day}
          </p>
          {dirty && (
            <p className="k-note" role="status">
              {t(
                "当前有未保存修改，未计入下方内容；原提交按钮不可用。请先核对并保存，再重新检查本次已保存版本。",
                "Có thay đổi chưa lưu, chưa tính vào nội dung dưới; nút gửi gốc không khả dụng. Đối chiếu và lưu trước, rồi kiểm tra lại phiên bản đã lưu này.",
              )}
            </p>
          )}
          {role === "manager" && (
            <p className="k-note">
              {t(
                "管理层可按原规则提交本人草稿，但不能自审发布；当前没有另一名独立管理层复核人。",
                "Quản lý có thể gửi bản nháp của mình theo quy tắc gốc nhưng không tự duyệt đăng; hiện chưa có quản lý độc lập khác để duyệt.",
              )}
            </p>
          )}
          <div className="k-comparison-pair">
            {summary.fields.map(({ field, value }) => (
              <div
                className="k-comparison-change"
                data-field={field}
                key={field}
              >
                <span>{t(...labels[field])}</span>
                <pre>{display(field, value)}</pre>
              </div>
            ))}
          </div>
          <p className="muted small">
            {t(
              "仍须人工点击原“提交当前已保存版本”；提交成功只进入待复核，不自动发布、通知或发送，其他人可读范围不会因展开此核对而改变。",
              "Vẫn phải bấm nút gốc “Gửi phiên bản đã lưu”; gửi thành công chỉ chuyển sang chờ duyệt, không tự đăng, thông báo hay gửi ra ngoài. Mở đối chiếu không thay đổi phạm vi đọc của người khác.",
            )}
          </p>
        </div>
      )}
    </details>
  );
}
