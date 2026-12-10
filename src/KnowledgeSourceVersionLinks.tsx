import { useState } from "react";
import { useWorkspace } from "./context";
import { linkedSourceVersions } from "./knowledgeSourceVersions";
import type { KnowledgeQueueReader } from "./documentQueue";

const statuses = {
  draft: ["草稿", "Bản nháp"],
  review: ["待复核", "Chờ duyệt"],
  published: ["已发布版本", "Bản đã đăng"],
  superseded: ["已被新版替代", "Đã thay bằng bản mới"],
} as const;

export function KnowledgeSourceVersionList({
  reader,
  sourceId,
}: {
  reader: KnowledgeQueueReader | null;
  sourceId: string;
}) {
  const { role, t, openKnowledgeSourceVersion } = useWorkspace();
  const result = linkedSourceVersions(role, reader, sourceId);
  if (!result) return null;
  return (
    <div className="k-source-version-content">
      <p className="muted small">
        {t(
          "仅列已保存且明确引用此原资料的授权版本，不按同名或正文猜测。版本状态不等于当前员工可读；条目撤回和所记失效日另行提示。打开仅定位原维护区，不保存、提交或发布，也不开放原件给其他身份。",
          "Chỉ liệt kê bản đã lưu được phép và có tham chiếu rõ tới nguồn này, không đoán theo tên hay nội dung. Trạng thái bản không đồng nghĩa nhân viên hiện đọc được; ghi riêng việc thu hồi mục và ngày hết hạn đã ghi. Mở chỉ định vị vùng biên soạn gốc, không lưu, gửi duyệt, đăng hay mở nguồn cho vai trò khác.",
        )}
      </p>
      {!result.versions.length ? (
        <p role="status">
          {t(
            "当前授权范围内没有明确关联版本；不推断隐藏版本或自动创建草稿。",
            "Không có bản liên kết rõ trong phạm vi được phép; không suy đoán bản ẩn hay tự tạo nháp.",
          )}
        </p>
      ) : (
        <ul className="k-source-version-list">
          {result.versions.map((r) => (
            <li key={r.id}>
              <div>
                <strong>
                  {r.title || t("未命名草稿", "Bản nháp chưa đặt tên")}
                </strong>
                <span>
                  v{r.number} ·{" "}
                  {t(statuses[r.status][0], statuses[r.status][1])}
                  {r.current && t(" · 条目当前指向", " · Mục hiện trỏ tới")}
                  {r.withdrawn && t(" · 条目已撤回", " · Mục đã thu hồi")}
                  {r.expired &&
                    t(" · 所记失效日已过", " · Đã qua ngày hết hạn ghi nhận")}
                </span>
                <small>
                  {t("版本编号", "Mã phiên bản")}: {r.id}
                </small>
                <small>
                  {t("条目编号", "Mã mục")}: {r.articleId}
                </small>
              </div>
              <button
                type="button"
                className="button"
                disabled={reader?.busy || !openKnowledgeSourceVersion}
                aria-label={
                  t("打开关联版本：", "Mở bản liên kết: ") + (r.title || r.id)
                }
                onClick={() => {
                  if (
                    !reader?.busy &&
                    linkedSourceVersions(role, reader, sourceId)?.versions.some(
                      (v) => v.id === r.id,
                    )
                  )
                    openKnowledgeSourceVersion?.(sourceId, r.id);
                }}
              >
                {t("打开关联版本", "Mở bản liên kết")}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function KnowledgeSourceVersionLinks({
  reader,
  sourceId,
}: {
  reader: KnowledgeQueueReader | null;
  sourceId: string;
}) {
  const { role, t } = useWorkspace();
  const [expanded, setExpanded] = useState(false);
  const result = linkedSourceVersions(role, reader, sourceId);
  if (!result) return null;
  return (
    <details
      className="k-source-versions"
      open={expanded}
      onToggle={(e) => setExpanded(e.currentTarget.open)}
    >
      <summary>
        {t("查看原资料关联版本", "Xem các bản liên kết nguồn")} (
        {result.versions.length})
      </summary>
      {expanded && (
        <KnowledgeSourceVersionList reader={reader} sourceId={sourceId} />
      )}
    </details>
  );
}
