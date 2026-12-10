import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { useWorkspace } from "./context";
import { rosterQueueEntries } from "./documentQueue";

export function RosterReviewQueueList() {
  const { role, t, flow, flowReadFailed, openRosterReview } = useWorkspace();
  const entries = rosterQueueEntries(
    role,
    role === "hr" && flowReadFailed === false ? flow.imports : undefined,
    flowReadFailed !== false,
  );
  if (!entries) return null;
  return (
    <div className="dq-roster-detail">
      <p>
        {t(
          "仅列本浏览器原审核库中尚有未处理行的保存记录；名称为原值，不展开工号、姓名、原始单元格或修正依据。未处理行含重复/问题行，不等于可新增人数。",
          "Chỉ liệt kê đợt đã lưu còn dòng chưa xử lý trong kho kiểm tra cục bộ. Tên giữ nguyên; không hiện mã, tên nhân viên, ô gốc hay căn cứ sửa. Dòng còn lại gồm trùng/lỗi, không phải số người có thể thêm.",
        )}
      </p>
      {!entries.length ? (
        <p role="status">
          {t("当前没有待续办的保存记录。", "Không có đợt đã lưu cần tiếp tục.")}
        </p>
      ) : (
        <ul className="dq-roster-list">
          {entries.map((r) => (
            <li key={r.id}>
              <div>
                <strong>{r.source}</strong>
                <span>
                  {t(
                    `已处理 ${r.processed} / ${r.total} · 未处理 ${r.remaining} 行`,
                    `Đã xử lý ${r.processed} / ${r.total} · Còn ${r.remaining} dòng`,
                  )}
                </span>
                <small>
                  {t("审核记录", "Đợt kiểm tra")}: {r.id} · v{r.version}
                </small>
                <small>
                  {r.batchId || t("尚未创建入职批次", "Chưa tạo đợt tiếp nhận")}
                </small>
              </div>
              <button
                type="button"
                className="button"
                disabled={!openRosterReview}
                aria-label={
                  t("打开原保存记录：", "Mở đợt đã lưu: ") +
                  r.source +
                  ` · ${r.id}`
                }
                onClick={() => openRosterReview?.(r.id, r.version)}
              >
                {t("打开原保存记录", "Mở đợt đã lưu")}
                <ArrowRight size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function RosterReviewQueue() {
  const { role, t, flow, flowReadFailed } = useWorkspace();
  const [expanded, setExpanded] = useState(false);
  const entries = rosterQueueEntries(
    role,
    role === "hr" && flowReadFailed === false ? flow.imports : undefined,
    flowReadFailed !== false,
  );
  if (!entries) return null;
  return (
    <details
      className="dq-roster-queue"
      open={expanded}
      onToggle={(e) => setExpanded(e.currentTarget.open)}
    >
      <summary>
        {t("查看名单审核续办明细", "Xem chi tiết đợt kiểm tra cần tiếp tục")} (
        {entries.length})
      </summary>
      {expanded && <RosterReviewQueueList />}
    </details>
  );
}
