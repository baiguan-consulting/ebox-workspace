import { useState } from "react";
import { useWorkspace } from "./context";
import { materialFields } from "./employeeMaterials";
import { type BatchChoices, type BatchReview } from "./materialBatchReview";

export function MaterialBatchIntake({
  review,
  disabled,
  onApply,
}: {
  review: BatchReview;
  disabled: boolean;
  onApply: (id: string, choices: BatchChoices, note: string) => void;
}) {
  const { role, t } = useWorkspace();
  const [choices, setChoices] = useState<BatchChoices>({});
  const [note, setNote] = useState("");
  if (role !== "hr") return null;
  const conflicts = review.fields.filter((f) => f.conflict);
  const valid = review.documents.filter((d) => !d.error).length;
  return (
    <section
      className="em-batch"
      aria-label={t("多材料联合核对", "Kiểm tra nhiều tài liệu")}
    >
      <h3>{t("多材料联合核对", "Kiểm tra nhiều tài liệu")}</h3>
      <p className="k-note">
        {t(
          `同一员工 ${valid} 份可比较材料，${conflicts.length} 项差异。先选择处理方式并填写依据，再带入原表单逐份确认。`,
          `${valid} tài liệu cùng nhân viên, ${conflicts.length} khác biệt. Chọn cách xử lý và căn cứ, rồi kiểm tra từng bản trong biểu mẫu gốc.`,
        )}
      </p>
      <p className="k-note">
        {t(
          "只比较本次会话的明确标签，不判断哪份文件更真实。已归档来源留作本轮对照；新增/移出材料或更换员工会重置方案。未归档方案离开后不恢复，不自动改主档、开放权限或推进入职。",
          "Chỉ so nhãn rõ trong phiên này, không xác thực tài liệu. Giữ nguồn đã lưu để đối chiếu; thêm/bỏ tệp hay đổi nhân viên sẽ đặt lại phương án. Không khôi phục phương án chưa lưu khi rời trang; không tự đổi bản chính, quyền hay tiếp nhận.",
        )}
      </p>
      {conflicts.map((row) => (
        <div className="em-batch-field" key={row.field}>
          <h4>
            {t(materialFields[row.field][0], materialFields[row.field][1])}
          </h4>
          <p>
            {t("员工主记录（不写入）", "Bản chính (không ghi)")}:{" "}
            {row.previous || t("无此字段", "Không có trường này")}
          </p>
          {row.options.map((option, i) => (
            <div key={i}>
              <strong>{option.value}</strong>
              {option.references.length ? (
                option.references.map((r) => (
                  <p className="k-note" key={r.id}>
                    {r.name} · {t("行 / 记录", "Dòng / bản ghi")}{" "}
                    {r.evidence.location}
                    <br />
                    {r.evidence.excerpt}
                  </p>
                ))
              ) : (
                <p className="k-note">
                  {t(
                    "仅主记录对照值，不是材料原文",
                    "Chỉ là bản chính, không phải nguồn tài liệu",
                  )}
                </p>
              )}
            </div>
          ))}
          <label>
            {t("处理方式：", "Cách xử lý: ")}
            {t(materialFields[row.field][0], materialFields[row.field][1])}
            <select
              value={choices[row.field] ?? ""}
              disabled={disabled}
              onChange={(e) =>
                setChoices((old) => ({ ...old, [row.field]: e.target.value }))
              }
            >
              <option value="">
                {t(
                  "请选择，不按文件新旧自动判断",
                  "Chọn, không tự ưu tiên tệp mới",
                )}
              </option>
              <option value="source">
                {t(
                  "各份保留来源值，差异待核实",
                  "Giữ giá trị từng nguồn, chờ xác minh",
                )}
              </option>
              {row.options.map((option, i) => (
                <option key={i} value={i}>
                  {t("建议统一为：", "Đề xuất chung: ")}
                  {option.value}
                </option>
              ))}
            </select>
          </label>
        </div>
      ))}
      <label className="em-batch-note">
        {t(
          "本轮核对依据（必填，不等于原件核验）",
          "Căn cứ lần kiểm tra (bắt buộc, không xác minh bản gốc)",
        )}
        <textarea
          maxLength={400}
          value={note}
          disabled={disabled}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      {review.documents.map((document) => (
        <div className="em-queue-row" key={document.id}>
          <span>{document.name}</span>
          {document.error ? (
            <p role="status" className="em-warning">
              {t("未纳入比较：", "Không so sánh: ")}
              {document.error}
            </p>
          ) : document.archived ? (
            <span>
              {t("已归档 · 本轮来源对照", "Đã lưu · nguồn đối chiếu")}
            </span>
          ) : (
            <button
              type="button"
              className="button"
              disabled={
                disabled ||
                !note.trim() ||
                conflicts.some((f) => !choices[f.field])
              }
              onClick={() => onApply(document.id, choices, note)}
            >
              {t("带入方案并核对这份", "Chuyển phương án, kiểm tra bản này")}
            </button>
          )}
        </div>
      ))}
    </section>
  );
}
