import { useState } from "react";
import { useWorkspace } from "./context";
import { audienceLabels, type Article, type Revision } from "./knowledge";
import {
  knowledgeWithdrawalFields,
  previewKnowledgeWithdrawal,
} from "./knowledgeWithdrawalImpact";

type Field = (typeof knowledgeWithdrawalFields)[number];
const labels: Record<Field, [string, string]> = {
  title: ["条目当前已发布标题", "Tiêu đề hiện đã đăng của mục"],
  audience: ["已保存适用受众", "Đối tượng áp dụng đã lưu"],
  start: ["已保存生效日", "Ngày hiệu lực đã lưu"],
  end: ["已保存失效日", "Ngày hết hạn đã lưu"],
  sourceLabel: ["员工可见来源标签", "Nhãn nguồn cho nhân viên"],
};

export function KnowledgeWithdrawalCheck({
  selectedId,
  articles,
  revisions,
  status,
  busy,
  day,
}: {
  selectedId: string;
  articles: readonly Article[];
  revisions: readonly Revision[];
  status: "ready" | "loading" | "blocked";
  busy: boolean;
  day: string;
}) {
  const { role, t } = useWorkspace();
  const [expanded, setExpanded] = useState(false);
  const impact = previewKnowledgeWithdrawal(
    role,
    status,
    busy,
    articles,
    revisions,
    selectedId,
  );
  if (!impact) return null;
  const display = (field: Field, value: string) => {
    if (!value) return t("（空）", "(Trống)");
    if (field === "audience" && Object.hasOwn(audienceLabels, value))
      return t(...audienceLabels[value as keyof typeof audienceLabels]);
    return value;
  };
  return (
    <details
      className="k-version-comparison k-withdrawal-check"
      open={expanded}
      onToggle={(e) => setExpanded(e.currentTarget.open)}
    >
      <summary>
        {t(
          "核对撤回已发布条目的影响（尚未撤回）",
          "Đối chiếu tác động thu hồi mục đã đăng (chưa thu hồi)",
        )}
      </summary>
      {expanded && (
        <div className="k-comparison-content">
          {impact.kind === "unavailable" ? (
            <p role="status">
              {t(
                "无法核对该条目的精确已发布记录，不以正在查看的版本、同名条目或最近可见版本代替。请保留输入，按原流程重新读取并核对；此提示不是撤回许可。",
                "Không thể đối chiếu chính xác bản đã đăng của mục; không thay bằng bản đang xem, mục cùng tên hay bản nhìn thấy gần nhất. Giữ nội dung, đọc lại và đối chiếu theo quy trình gốc; thông báo này không phải quyền thu hồi.",
              )}
            </p>
          ) : (
            <>
              <p className="muted small">
                {t(
                  "原“撤回已发布条目”操作针对整个知识条目，不是撤回正在查看的某个版本，也不是“退回修改”或“撤回提交”。这里只展示本浏览器已读取的已保存记录，不是 AI、真实性、法律或撤回资格判断。",
                  "Thao tác gốc “Thu hồi mục đã đăng” áp dụng cho toàn bộ mục kiến thức, không phải thu hồi riêng bản đang xem, cũng không phải “Trả lại để sửa” hay “Rút đề nghị để sửa”. Chỉ hiển thị bản ghi đã lưu mà trình duyệt đã đọc, không phải AI hay đánh giá tính xác thực, pháp lý hoặc điều kiện thu hồi.",
                )}
              </p>
              <p className="k-comparison-id">
                {t("拟撤回的知识条目", "Mục kiến thức dự định thu hồi")}:{" "}
                {impact.articleId}
                <br />
                {t("正在查看的版本", "Phiên bản đang xem")}: v
                {impact.viewing.number} · {impact.viewing.id}
                <br />
                {t(
                  "条目实际指向的已发布版本",
                  "Phiên bản đã đăng mà mục thực sự trỏ tới",
                )}
                : v{impact.target.number} · {impact.target.id}
                <br />
                {t(
                  "工作区业务日期（越南时间）",
                  "Ngày nghiệp vụ (giờ Việt Nam)",
                )}
                : {day}
              </p>
              {!impact.viewingIsCurrent && (
                <p className="k-note" role="status">
                  {t(
                    "正在查看的版本不是该条目的当前已发布版本。原撤回操作仍针对上方完整条目编号及其实际已发布记录，不会改为撤回当前查看版本。",
                    "Bản đang xem không phải bản hiện đã đăng của mục. Thao tác thu hồi gốc vẫn áp dụng cho mã mục đầy đủ và bản đã đăng thực tế nêu trên, không chuyển sang thu hồi bản đang xem.",
                  )}
                </p>
              )}
              <div className="k-comparison-pair">
                {impact.fields.map(({ field, value }) => (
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
              <p className="k-note">
                {t(
                  "这些受众和日期是已保存设置，不保证员工现在可读。原撤回成功后，该条目将从原已发布阅读入口停止提供；旧版不会自动恢复。原件、版本历史及已有草稿/待复核内容不因此删除或自动退回。",
                  "Đối tượng và ngày này là thiết lập đã lưu, không bảo đảm nhân viên hiện đọc được. Sau khi thu hồi thành công, mục ngừng được cung cấp qua vùng đọc đã đăng gốc; bản cũ không tự khôi phục. Nguồn, lịch sử phiên bản và nội dung nháp/chờ duyệt hiện có không vì vậy bị xóa hay tự trả lại.",
                )}
              </p>
              <p className="muted small">
                {t(
                  "仍须填写原原因，人工点击原“撤回已发布条目”并完成原确认；展开不表示已确认或已撤回。不会自动通知、删除、对外发送，亦不撤销已复制或导出的内容。已打开视图或其他标签页须按原流程重新读取核对，不保证跨标签实时同步。",
                  "Vẫn phải nhập lý do gốc, tự bấm “Thu hồi mục đã đăng” và xác nhận theo quy trình gốc; mở xem không có nghĩa đã xác nhận hay thu hồi. Không tự thông báo, xóa hay gửi ra ngoài, cũng không thu hồi nội dung đã sao chép hoặc xuất. Vùng xem đã mở hay tab khác cần đọc lại theo quy trình gốc, không bảo đảm đồng bộ tức thời giữa các tab.",
                )}
              </p>
            </>
          )}
        </div>
      )}
    </details>
  );
}
