import { useState } from "react";
import { useWorkspace } from "./context";
import { previewKnowledgeReviewReversal } from "./knowledgeReviewImpact";

export function KnowledgeReviewCheck({
  action,
  selectedId,
  articles,
  revisions,
  status,
  busy,
}: {
  action: Parameters<typeof previewKnowledgeReviewReversal>[3];
  selectedId: string;
  articles: Parameters<typeof previewKnowledgeReviewReversal>[4];
  revisions: Parameters<typeof previewKnowledgeReviewReversal>[5];
  status: "ready" | "loading" | "blocked";
  busy: boolean;
}) {
  const { role, t } = useWorkspace();
  const [expanded, setExpanded] = useState(false);
  const result = previewKnowledgeReviewReversal(
    role,
    status,
    busy,
    action,
    articles,
    revisions,
    selectedId,
  );
  if (!result) return null;
  return (
    <details
      className="k-version-comparison k-review-check"
      data-review-action={action}
      open={expanded}
      onToggle={(e) => setExpanded(e.currentTarget.open)}
    >
      <summary>
        {action === "return"
          ? t(
              "核对退回修改的影响（尚未退回）",
              "Đối chiếu tác động trả lại để sửa (chưa trả)",
            )
          : t(
              "核对撤回提交的影响（尚未撤回）",
              "Đối chiếu tác động rút đề nghị (chưa rút)",
            )}
      </summary>
      {expanded && (
        <div className="k-comparison-content">
          {!result.available ? (
            <p role="status">
              {t(
                "无法核对所选待复核版本及其精确发布记录，未以同名或最近版本代替。请保留输入，按原流程重新读取；此说明不是操作许可。",
                "Không thể đối chiếu bản chờ duyệt đã chọn và bản đã đăng chính xác; không thay bằng bản cùng tên hay gần nhất. Giữ nội dung và đọc lại theo quy trình gốc; đây không phải phép thao tác.",
              )}
            </p>
          ) : (
            <>
              <p className="muted small">
                {t(
                  "本次处理的知识条目完整编号",
                  "Mã đầy đủ mục tri thức đang xử lý",
                )}
                : {result.articleId}
              </p>
              <p className="muted small">
                {t("待复核版本完整编号", "Mã đầy đủ bản chờ duyệt")}:{" "}
                {result.target.id} · v{result.target.number}
              </p>
              <p>
                {t("已保存标题", "Tiêu đề đã lưu")}:{" "}
                {result.target.title || t("（空）", "(Trống)")}
              </p>
              <p className="k-note">
                {action === "return"
                  ? t(
                      "原“退回修改”由管理层填写原因后人工执行，只把这份待复核版本改回草稿并保存退回原因，由原作者修订。不新建版本、不发布、不撤回已有发布条目。",
                      "Quản lý nhập lý do và thực hiện thủ công “Trả lại để sửa” theo quy trình gốc; chỉ chuyển bản chờ duyệt này về nháp và lưu lý do để tác giả sửa. Không tạo phiên bản, đăng hay thu hồi mục đã đăng.",
                    )
                  : t(
                      "原“撤回提交，继续编辑”由本版本作者人工执行，只把这份本人待复核版本改回草稿，不新建版本、不删除内容，也不清除原有退回原因。不是管理层退回结论或撤回已发布条目。",
                      "Tác giả thực hiện thủ công “Rút đề nghị để sửa” theo quy trình gốc; chỉ chuyển bản chờ duyệt của mình về nháp, không tạo phiên bản, xóa nội dung hay xóa lý do trả lại đã có. Không phải kết luận trả lại của quản lý hay thu hồi mục đã đăng.",
                    )}
              </p>
              {result.published ? (
                <>
                  <p className="muted small">
                    {t(
                      "保持原指向的已发布版本",
                      "Bản đã đăng giữ nguyên liên kết",
                    )}
                    : {result.published.id} · v{result.published.number}
                  </p>
                  <p className="k-note">
                    {result.published.withdrawn
                      ? t(
                          "该条目已有撤回标记；本次退回或撤回提交不会解除标记或恢复旧版阅读。",
                          "Mục đã có dấu thu hồi; trả lại hay rút đề nghị không gỡ dấu hoặc khôi phục việc đọc bản cũ.",
                        )
                      : t(
                          "原发布指向与条目撤回标记不变，不因此下架已有发布。是否当前可读仍按原受众和日期规则，不保证所有员工可读。",
                          "Giữ nguyên liên kết bản đã đăng và dấu thu hồi; không gỡ bản đã đăng vì thao tác này. Việc đọc vẫn theo đối tượng và ngày gốc, không đảm bảo mọi nhân viên được đọc.",
                        )}
                  </p>
                </>
              ) : (
                <p className="k-note">
                  {t(
                    "本条目尚无已发布记录；本次操作后仍未发布，不会拿同名条目或其他版本补齐。",
                    "Mục này chưa có bản đã đăng; sau thao tác vẫn chưa đăng, không thay bằng mục cùng tên hay phiên bản khác.",
                  )}
                </p>
              )}
              <p className="muted small">
                {t(
                  "原件、版本编号、内容与历史保留。作者修订后仍须先保存、再按原规则提交与独立复核；管理层本人版本仍不能自审发布。不自动通知或发送，不改变员工、入职或招聘状态。此处仅为已读保存快照，不是 AI、法律或操作资格判断，也不锁定跨标签最新状态。",
                  "Giữ nguồn, mã phiên bản, nội dung và lịch sử. Tác giả sửa vẫn phải lưu, gửi lại và được duyệt độc lập theo quy tắc gốc; quản lý không tự duyệt đăng bản của mình. Không tự thông báo, gửi hay đổi nhân viên, tiếp nhận hoặc tuyển dụng. Đây chỉ là ảnh chụp dữ liệu đã lưu được đọc, không phải AI, pháp lý hay kết luận đủ điều kiện; không khóa trạng thái mới nhất giữa các thẻ.",
                )}
              </p>
            </>
          )}
        </div>
      )}
    </details>
  );
}
