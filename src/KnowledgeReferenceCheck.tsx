import { useState } from "react";
import { useWorkspace } from "./context";
import {
  KNOWLEDGE_REFERENCE_ID_LIMIT,
  lookupKnowledgeReference,
  type KnowledgeReferenceIds,
  type KnowledgeReferenceReader,
} from "./knowledgeReferenceLookup";

export function KnowledgeReferenceCheck({
  reader,
  openReading,
}: {
  reader: (KnowledgeReferenceReader & { reload: () => Promise<void> }) | null;
  openReading: (ids: KnowledgeReferenceIds) => boolean;
}) {
  const { t } = useWorkspace();
  const [expanded, setExpanded] = useState(false);
  const [ids, setIds] = useState({ articleId: "", revisionId: "" });
  const [attempt, setAttempt] = useState<KnowledgeReferenceIds>();
  const [opened, setOpened] = useState(false);
  const available = reader?.status === "ready" && !reader.busy;
  const result = attempt ? lookupKnowledgeReference(reader, attempt) : null;
  const update = (next: KnowledgeReferenceIds) => {
    setIds(next);
    setAttempt(undefined);
    setOpened(false);
  };
  return (
    <details
      className="k-reference-lookup"
      open={expanded}
      onToggle={(e) => setExpanded(e.currentTarget.open)}
    >
      <summary>
        {t("核对已有知识引用", "Kiểm tra tham chiếu tri thức đã có")}
      </summary>
      {expanded && (
        <div>
          <p className="muted small">
            {t(
              `从原引用分别选取完整条目编号和版本编号，每项最多 ${KNOWLEDGE_REFERENCE_ID_LIMIT} 字符。只做编号精确核对，不解析整段引用，不按标题猜测或自动换新版。`,
              `Lấy riêng mã mục và mã phiên bản đầy đủ từ tham chiếu, tối đa ${KNOWLEDGE_REFERENCE_ID_LIMIT} ký tự mỗi mã. Chỉ khớp mã chính xác, không phân tích cả đoạn, đoán theo tiêu đề hay tự đổi bản mới.`,
            )}
          </p>
          <div className="k-toolbar">
            <label>
              {t("引用中的条目编号", "Mã mục trong tham chiếu")}
              <input
                type="text"
                autoComplete="off"
                spellCheck={false}
                value={ids.articleId}
                onChange={(e) => update({ ...ids, articleId: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.preventDefault();
                }}
              />
            </label>
            <label>
              {t("引用中的版本编号", "Mã phiên bản trong tham chiếu")}
              <input
                type="text"
                autoComplete="off"
                spellCheck={false}
                value={ids.revisionId}
                onChange={(e) => update({ ...ids, revisionId: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.preventDefault();
                }}
              />
            </label>
          </div>
          <div className="k-reference-actions">
            <button
              type="button"
              className="button"
              disabled={!reader || reader.busy || reader.status === "loading"}
              onClick={() => void reader?.reload()}
            >
              {t("重新读取知识（保留编号）", "Đọc lại tri thức (giữ mã)")}
            </button>
            <button
              type="button"
              className="button"
              disabled={!available}
              onClick={() => {
                const checked = lookupKnowledgeReference(reader, ids);
                setAttempt({ ...ids });
                setOpened(
                  checked.status === "readable" && openReading({ ...ids }),
                );
              }}
            >
              {t("核对并打开原阅读", "Kiểm tra và mở vùng đọc gốc")}
            </button>
            <button
              type="button"
              className="button"
              onClick={() => update({ articleId: "", revisionId: "" })}
            >
              {t("清除引用编号", "Xóa mã tham chiếu")}
            </button>
          </div>
          {!available ? (
            <p role="status">
              {t(
                "资料读取或操作未就绪，暂不能核对；保留输入，不沿用旧结果。",
                "Kho chưa sẵn sàng đọc hoặc thao tác; giữ nội dung, không dùng kết quả cũ.",
              )}
            </p>
          ) : result ? (
            <p role="status" className="k-reference-outcome">
              {result.status === "invalid"
                ? t(
                    "请分别填写两个完整编号，不要粘贴整段引用、控制字符或超长内容；未截断查询。",
                    "Điền riêng hai mã đầy đủ, không dán cả đoạn, ký tự điều khiển hay nội dung quá dài; không cắt ngắn truy vấn.",
                  )
                : result.status === "readable" && opened
                  ? t(
                      "该编号组合在当前已加载记录中可读，已定位原阅读区；只读核对，不代表已通知、签收或法律核验。",
                      "Cặp mã đọc được trong dữ liệu hiện đã tải, đã định vị vùng đọc gốc; chỉ đọc, không chứng minh thông báo, ký nhận hay thẩm định pháp lý.",
                    )
                  : t(
                      "当前无法打开该编号组合，未改开其他版本。请向维护人核对或重新读取后再查；不据此判断记录是否存在或失效原因。",
                      "Hiện không mở được cặp mã, không đổi sang bản khác. Hỏi người duy trì hoặc đọc lại rồi kiểm tra; không suy ra bản ghi có tồn tại hay lý do không khả dụng.",
                    )}
            </p>
          ) : null}
          <p className="muted small">
            {t(
              "核对范围与已发布阅读相同。成功时只清除阅读区搜索/分类以打开指定版本，不写入其他业务；不访问原件、历史正文或内部复核说明。跨标签更新需重新读取，不保证实时有效性。",
              "Phạm vi như đọc bản đã đăng. Thành công chỉ xóa bộ lọc tìm kiếm/phân loại của vùng đọc để mở bản chỉ định, không ghi sang nghiệp vụ; không mở tệp gốc, nội dung lịch sử hay ghi chú nội bộ. Thay đổi từ tab khác cần đọc lại, không bảo đảm hiệu lực thời gian thực.",
            )}
          </p>
        </div>
      )}
    </details>
  );
}
