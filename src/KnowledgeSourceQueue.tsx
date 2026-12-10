import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { useWorkspace } from "./context";
import {
  knowledgeSourceEntries,
  type KnowledgeQueueReader,
} from "./documentQueue";

export function KnowledgeSourceQueueList({
  reader,
}: {
  reader: KnowledgeQueueReader | null;
}) {
  const { role, t, openKnowledgeSource } = useWorkspace();
  const entries = knowledgeSourceEntries(role, reader);
  if (!entries) return null;
  return (
    <div className="dq-source-detail">
      <p>
        {t(
          "仅列本人已保存、未拒绝且未用于版本的知识原资料。名称为原值，请勿放入真实个人资料；不展开正文。打开即明确选择公司知识用途，不自动整理。",
          "Chỉ liệt kê nguồn tri thức của tôi đã lưu, chưa từ chối hay dùng cho phiên bản. Tên giữ nguyên; không nhập dữ liệu cá nhân thật, không mở nội dung tại đây. Mở là chọn rõ mục đích tri thức công ty, không tự biên soạn.",
        )}
      </p>
      {!entries.length ? (
        <p role="status">
          {t("当前没有待整理原资料。", "Hiện không có nguồn chờ biên soạn.")}
        </p>
      ) : (
        <ul className="dq-source-list">
          {entries.map((a) => (
            <li key={a.id}>
              <div>
                <strong>{a.name}</strong>
                <span>
                  {a.kind.toUpperCase()} · {a.at.slice(0, 10)}
                </span>
                <small>
                  {t("资料编号", "Mã nguồn")}: {a.id}
                </small>
              </div>
              <button
                type="button"
                className="button"
                disabled={reader?.busy || !openKnowledgeSource}
                aria-label={t("打开原资料：", "Mở nguồn gốc: ") + a.name}
                onClick={() => {
                  if (
                    !reader?.busy &&
                    knowledgeSourceEntries(role, reader)?.some(
                      (current) => current.id === a.id,
                    )
                  )
                    openKnowledgeSource?.(a.id);
                }}
              >
                {t("打开原资料（公司知识）", "Mở nguồn (tri thức công ty)")}
                <ArrowRight size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function KnowledgeSourceQueue({
  reader,
}: {
  reader: KnowledgeQueueReader | null;
}) {
  const { role, t } = useWorkspace();
  const [expanded, setExpanded] = useState(false);
  const entries = knowledgeSourceEntries(role, reader);
  if (!entries) return null;
  return (
    <details
      className="dq-source-queue"
      open={expanded}
      onToggle={(e) => setExpanded(e.currentTarget.open)}
    >
      <summary>
        {t("查看原资料待整理明细", "Xem chi tiết nguồn chờ biên soạn")} (
        {entries.length})
      </summary>
      {expanded && <KnowledgeSourceQueueList reader={reader} />}
    </details>
  );
}
