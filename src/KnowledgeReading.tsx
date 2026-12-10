import { useEffect, useRef } from "react";
import { useWorkspace } from "./context";
import { ReferenceCopyButton } from "./ReferenceCopyButton";
import { audienceLabels, type Audience } from "./knowledge";
import {
  knowledgeLines,
  knowledgeReference,
  type KnowledgeHit,
} from "./knowledgeSearch";

export function KnowledgeReading({
  hit,
  day,
  request,
  line,
  copyAvailable = true,
}: {
  hit: KnowledgeHit;
  day: string;
  request: number;
  line?: number;
  copyAvailable?: boolean;
}) {
  const { t } = useWorkspace();
  const reference = knowledgeReference(hit, day);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const target = line
        ? ref.current?.querySelector<HTMLElement>(`[data-line="${line}"]`)
        : ref.current;
      target?.focus();
      target?.scrollIntoView({ block: "center" });
    });
    return () => cancelAnimationFrame(frame);
  }, [request]);
  return (
    <article
      className="k-reading"
      ref={ref}
      tabIndex={-1}
      aria-label={t("已发布知识正文", "Nội dung tri thức đã đăng")}
    >
      <h3>{hit.title}</h3>
      <p>
        {t(...audienceLabels[hit.audience as Audience])} · v{hit.number} ·{" "}
        {hit.start} — {hit.end || t("未设失效日", "Chưa có ngày hết hạn")}
      </p>
      <p className="muted small">
        {t(
          "以下行号为已发布正文行，不是原文件页码。",
          "Số dòng thuộc nội dung đã đăng, không phải số trang tệp gốc.",
        )}
      </p>
      <div className="k-raw-body">
        {knowledgeLines(hit.body).map((text, i) => (
          <span
            key={i}
            data-line={i + 1}
            tabIndex={-1}
            className={`k-body-line ${line === i + 1 ? "k-body-match" : ""}`}
            aria-label={t(`正文第 ${i + 1} 行`, `Dòng nội dung ${i + 1}`)}
          >
            {text}
          </span>
        ))}
      </div>
      <p className="k-citation">
        {t("经复核来源标签", "Nhãn nguồn đã duyệt")}: {hit.sourceLabel} ·{" "}
        {t("维护人", "Người duy trì")}:{" "}
        {hit.author === "hr" ? "HR / Mai" : "刘远"}
      </p>
      <label className="k-reference">
        {t(
          "当前知识版本引用（只读，可手动选取）",
          "Tham chiếu phiên bản hiện tại (chỉ đọc, chọn thủ công)",
        )}
        <textarea
          readOnly
          rows={5}
          value={reference}
          onFocus={(e) => e.currentTarget.select()}
        />
      </label>
      <ReferenceCopyButton
        text={reference}
        available={copyAvailable}
        label={["复制知识版本引用", "Sao chép tham chiếu tri thức"]}
      />
      <p className="k-note">
        {t(
          `查询业务日：${day}（越南时间）。引用仅标识本次可读版本；后续使用前需重新打开确认是否仍有效。这里不展示原件或内部复核说明，不自动带入其他业务，不代表已通知、签收或法律核验。`,
          `Ngày tra cứu: ${day} (giờ Việt Nam). Tham chiếu chỉ xác định bản được đọc lúc này; mở lại để kiểm tra hiệu lực trước khi dùng. Không mở tệp gốc hay ghi chú nội bộ, không tự ghi vào công việc, không chứng minh thông báo, ký nhận hoặc thẩm định pháp lý.`,
        )}
      </p>
    </article>
  );
}
