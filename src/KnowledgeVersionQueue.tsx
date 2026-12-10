import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { useWorkspace } from "./context";
import {
  knowledgeVersionEntries,
  type KnowledgeQueueReader,
  type KnowledgeQueueStage,
} from "./documentQueue";

const labels: Record<KnowledgeQueueStage, [string, string]> = {
  draft: ["本人草稿", "Nháp của tôi"],
  review: ["待我独立复核", "Chờ tôi duyệt độc lập"],
  submitted: ["本人已提交", "Tôi đã gửi"],
  maintenance: ["本人当前版待维护", "Bản hiện tại của tôi cần duy trì"],
};

export function KnowledgeVersionQueueList({
  reader,
}: {
  reader: KnowledgeQueueReader | null;
}) {
  const { role, t, openKnowledgeVersion } = useWorkspace();
  const [stage, setStage] = useState("all");
  const entries = knowledgeVersionEntries(role, reader);
  if (!entries) return null;
  const visible = entries.filter((e) => stage === "all" || e.stage === stage);
  return (
    <div className="dq-version-detail">
      <label>
        {t("待办类型", "Loại việc cần xử lý")}
        <select value={stage} onChange={(e) => setStage(e.target.value)}>
          <option value="all">
            {t("全部版本待办", "Tất cả việc phiên bản")}
          </option>
          {Object.entries(labels)
            .filter(([id]) => id !== "review" || role === "manager")
            .map(([id, label]) => (
              <option key={id} value={id}>
                {t(...label)}
              </option>
            ))}
        </select>
      </label>
      <p>
        {t(
          "只显示当前身份可处理/跟进的版本标题与编号；不显示来源原件、正文或内部备注。打开后重新检查原记录，不代为操作。",
          "Chỉ hiện tiêu đề và mã phiên bản vai trò hiện tại được xử lý/theo dõi; không hiện nguồn gốc, nội dung hay ghi chú nội bộ. Kiểm tra lại bản ghi khi mở, không thao tác thay.",
        )}
      </p>
      {!visible.length ? (
        <p role="status">
          {t(
            "当前筛选没有版本待办。",
            "Không có việc phiên bản trong bộ lọc này.",
          )}
        </p>
      ) : (
        <ul className="dq-version-list">
          {visible.map((e) => (
            <li key={e.id}>
              <div>
                <strong>
                  {e.title || t("未命名草稿", "Bản nháp chưa đặt tên")}
                </strong>
                <span>
                  {t(...labels[e.stage])} · v{e.number}
                </span>
                <small>
                  {t("版本编号", "Mã phiên bản")}: {e.id}
                </small>
              </div>
              <button
                type="button"
                className="button"
                disabled={reader?.busy || !openKnowledgeVersion}
                onClick={() => {
                  if (
                    !reader?.busy &&
                    knowledgeVersionEntries(role, reader)?.some(
                      (current) => current.id === e.id,
                    )
                  )
                    openKnowledgeVersion?.(e.id);
                }}
                aria-label={
                  t("打开原版本：", "Mở phiên bản gốc: ") +
                  (e.title || t("未命名草稿", "Bản nháp chưa đặt tên")) +
                  ` · v${e.number}`
                }
              >
                {t("打开原版本", "Mở phiên bản gốc")}
                <ArrowRight size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function KnowledgeVersionQueue({
  reader,
}: {
  reader: KnowledgeQueueReader | null;
}) {
  const { role, t } = useWorkspace();
  const [expanded, setExpanded] = useState(false);
  const entries = knowledgeVersionEntries(role, reader);
  if (!entries) return null;
  return (
    <details
      className="dq-version-queue"
      open={expanded}
      onToggle={(e) => setExpanded(e.currentTarget.open)}
    >
      <summary>
        {t("查看知识版本待办明细", "Xem chi tiết việc phiên bản tri thức")} (
        {entries.length})
      </summary>
      {expanded && <KnowledgeVersionQueueList reader={reader} />}
    </details>
  );
}
