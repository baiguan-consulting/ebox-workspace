import { useState } from "react";
import { useWorkspace } from "./context";
import { audienceLabels, type Article, type Revision } from "./knowledge";
import {
  knowledgePublicationFields,
  previewKnowledgePublication,
} from "./knowledgePublicationImpact";

type Field = (typeof knowledgePublicationFields)[number];
const labels: Record<Field, [string, string]> = {
  title: ["标题", "Tiêu đề"],
  audience: ["适用受众", "Đối tượng áp dụng"],
  start: ["生效日", "Ngày hiệu lực"],
  end: ["失效日", "Ngày hết hạn"],
  sourceLabel: ["员工可见来源标签", "Nhãn nguồn cho nhân viên"],
  sourcesConfirmed: ["已保存人工来源确认", "Xác nhận nguồn thủ công đã lưu"],
};

export function KnowledgePublicationCheck({
  revisionId,
  revisions,
  articles,
  status,
  busy,
  day,
}: {
  revisionId: string;
  revisions: readonly Revision[];
  articles: readonly Article[];
  status: "ready" | "loading" | "blocked";
  busy: boolean;
  day: string;
}) {
  const { role, t } = useWorkspace();
  const [expanded, setExpanded] = useState(false);
  const impact = previewKnowledgePublication(
    role,
    status,
    busy,
    articles,
    revisions,
    revisionId,
  );
  if (!impact) return null;
  const display = (field: Field, value: string | boolean | null) => {
    if (value === null) return t("（无已发布基准）", "(Không có mốc đã đăng)");
    if (typeof value === "boolean")
      return value ? t("已确认", "Đã xác nhận") : t("未确认", "Chưa xác nhận");
    if (!value)
      return t(
        "（空；仍须原发布规则校验）",
        "(Trống; vẫn cần kiểm tra theo quy tắc đăng gốc)",
      );
    if (field === "audience" && Object.hasOwn(audienceLabels, value))
      return t(...audienceLabels[value as keyof typeof audienceLabels]);
    return value;
  };
  return (
    <details
      className="k-version-comparison k-publication-check"
      open={expanded}
      onToggle={(e) => setExpanded(e.currentTarget.open)}
    >
      <summary>
        {t(
          "核对本次发布影响（尚未发布）",
          "Đối chiếu tác động đăng (chưa đăng)",
        )}
      </summary>
      {expanded && (
        <div className="k-comparison-content">
          {impact.kind === "unavailable" ? (
            <p role="status">
              {t(
                "无法核对本条目的精确已发布记录；不会以其他条目、同名或最近可见版本代替，也不按首次发布展示。请按原流程保留输入、重新读取并核对来源。",
                "Không thể đối chiếu chính xác bản đã đăng của mục này; không thay bằng mục khác, cùng tên hoặc bản nhìn thấy gần nhất, cũng không coi là đăng lần đầu. Giữ nội dung, đọc lại và đối chiếu nguồn theo quy trình gốc.",
              )}
            </p>
          ) : (
            <>
              <p className="muted small">
                {t(
                  "仅核对已保存、已提交的版本与本条目精确已发布记录，不是 AI、真实性、法律或发布资格判断。日期与受众按原值列出；是否可发布、谁可读仍由原规则校验。展开不等于批准或发布。",
                  "Chỉ đối chiếu phiên bản đã lưu, đã gửi với đúng bản đã đăng của mục này, không phải AI hay đánh giá tính xác thực, pháp lý hoặc điều kiện đăng. Ngày và đối tượng theo giá trị gốc; điều kiện đăng và quyền đọc vẫn theo quy tắc gốc. Mở xem không có nghĩa đã duyệt hay đã đăng.",
                )}
              </p>
              <p className="k-comparison-id">
                {t("本次待复核版本", "Phiên bản chờ duyệt này")}: v
                {impact.target.number} · {impact.target.id}
                <br />
                {t("知识条目", "Mục kiến thức")}: {impact.target.articleId}
                <br />
                {t(
                  "工作区业务日期（越南时间）",
                  "Ngày nghiệp vụ (giờ Việt Nam)",
                )}
                : {day}
              </p>
              {impact.baseline ? (
                <>
                  <p className="k-comparison-id">
                    {t("本条目已发布记录", "Bản đã đăng của mục này")}: v
                    {impact.baseline.number} · {impact.baseline.id}
                  </p>
                  <p className="k-note">
                    {impact.withdrawn
                      ? t(
                          "原条目已撤回，旧受众与日期只是历史设置，不代表员工当前可读。本次若经原规则成功发布，将发布所选版本并解除条目撤回标记，不恢复旧版。此处不会自动执行。",
                          "Mục gốc đã thu hồi; đối tượng và ngày cũ chỉ là thiết lập lịch sử, không có nghĩa nhân viên hiện đọc được. Nếu đăng thành công theo quy tắc gốc, bản được chọn sẽ được đăng và bỏ dấu thu hồi của mục, không khôi phục bản cũ. Không tự thực hiện tại đây.",
                        )
                      : t(
                          "旧受众与日期是已保存设置，不保证员工当前可读。原发布成功后，该已发布记录转为历史，所选版本成为本条目当前已发布版本；员工仍按新版本受众和有效日期阅读。",
                          "Đối tượng và ngày cũ là thiết lập đã lưu, không bảo đảm nhân viên hiện đọc được. Sau khi đăng thành công, bản đã đăng này thành lịch sử và bản được chọn thành bản hiện tại; nhân viên vẫn đọc theo đối tượng và thời hạn của bản mới.",
                        )}
                  </p>
                </>
              ) : (
                <p className="k-note">
                  {t(
                    "本条目没有已发布记录；不会用其他条目的同名内容或历史版本补作基准。成功发布也不代表所有员工都可读。",
                    "Mục này chưa có bản đã đăng; không dùng nội dung cùng tên của mục khác hoặc bản lịch sử làm mốc. Đăng thành công cũng không có nghĩa mọi nhân viên đều đọc được.",
                  )}
                </p>
              )}
              {impact.rows.map((row) => (
                <section
                  className="k-comparison-change"
                  data-field={row.field}
                  key={row.field}
                >
                  <h4>{t(...labels[row.field])}</h4>
                  <div className="k-comparison-pair">
                    <div>
                      <span>
                        {t("本条目已发布值", "Giá trị đã đăng của mục")}
                      </span>
                      <pre>{display(row.field, row.before)}</pre>
                    </div>
                    <div>
                      <span>
                        {t(
                          "所选待复核已保存值",
                          "Giá trị đã lưu chờ duyệt được chọn",
                        )}
                      </span>
                      <pre>{display(row.field, row.after)}</pre>
                    </div>
                  </div>
                </section>
              ))}
              <p className="k-publication-body">
                {impact.bodyChanged === null
                  ? t(
                      "正文：无已发布基准，不作差异判断。请在原正文与来源区人工核对。",
                      "Nội dung: không có mốc đã đăng, không đánh giá khác biệt. Đối chiếu thủ công ở vùng nội dung và nguồn gốc.",
                    )
                  : impact.bodyChanged
                    ? t(
                        "正文：与本条目已发布记录逐字符不同。不是语义或风险判断，请在原正文与来源区核对；此处不复制两版正文。",
                        "Nội dung: khác từng ký tự so với bản đã đăng của mục. Không đánh giá ngữ nghĩa hay rủi ro; đối chiếu nội dung và nguồn gốc, không chép hai bản tại đây.",
                      )
                    : t(
                        "正文：与本条目已发布记录逐字符相同；不代表来源真实、内容适用或已获批准。",
                        "Nội dung: giống từng ký tự với bản đã đăng của mục; không xác nhận nguồn thật, tính áp dụng hay phê duyệt.",
                      )}
              </p>
              <p className="muted small">
                {t(
                  "仍须人工点击原“复核并发布当前版本”并完成原确认。不会自动发布、恢复旧版、通知或对外发送，也不会改变其他知识条目。",
                  "Vẫn phải bấm nút gốc “Duyệt và đăng phiên bản hiện tại” và xác nhận theo quy trình gốc. Không tự đăng, khôi phục bản cũ, thông báo hay gửi ra ngoài; không thay đổi mục kiến thức khác.",
                )}
              </p>
            </>
          )}
        </div>
      )}
    </details>
  );
}
