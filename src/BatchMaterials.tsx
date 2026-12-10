import { useState } from "react";
import { useUnsavedChanges, useWorkspace } from "./context";
import { Badge, Modal } from "./ui";
import { canHandle, type Batch } from "./workflow";
import { validMaterial, type Material } from "./onboardingRules";
import { MaterialEvidencePicker } from "./MaterialEvidencePicker";

export function BatchMaterials({ batch }: { batch: Batch }) {
  const { t, act, role, flow } = useWorkspace();
  const task = flow.tasks.find((t) => t.id === batch.taskId)!;
  const handler = canHandle(role, task);
  const [editing, setEditing] = useState<{
    material: Material;
    revision: number;
  } | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [reviewRevision, setReviewRevision] = useState(batch.revision || 0);
  useUnsavedChanges(
    !!editing || (task.status !== "done" && !!reviewNote.trim()),
  );
  const close = () => {
    if (
      window.confirm(
        t(
          "材料编辑尚未提交，确定放弃？",
          "Chỉnh sửa hồ sơ chưa gửi. Bỏ thay đổi?",
        ),
      )
    )
      setEditing(null);
  };
  const field = (key: keyof Material, value: string) =>
    setEditing(
      (old) => old && { ...old, material: { ...old.material, [key]: value } },
    );
  return (
    <section className="work-card case-section">
      <div className="work-section-heading">
        <h2>{t("材料门槛与后补去向", "Hồ sơ bắt buộc và bổ sung")}</h2>
        {handler && task.status !== "done" && (
          <button
            className="button"
            onClick={() =>
              setEditing({
                revision: batch.revision || 0,
                material: {
                  id: crypto.randomUUID(),
                  title: "",
                  kind: "blocking",
                  status: "open",
                  owner: "",
                  due: "",
                  note: "",
                },
              })
            }
          >
            {t("登记材料要求", "Thêm yêu cầu hồ sơ")}
          </button>
        )}
      </div>
      <p className="inline-disclaimer">
        {t(
          "材料名称和分级由经办人依据已确认要求人工登记，系统不推断法律要求。此处不绑定附件；员工归档仅供参考，已收到仍表示人工记录。",
          "Người xử lý ghi tên và phân loại theo yêu cầu đã xác nhận; hệ thống không suy đoán pháp luật. Không gắn tệp tại đây; hồ sơ nhân viên chỉ để tham chiếu, đã nhận vẫn là ghi thủ công.",
        )}
      </p>
      {!(batch.materials || []).length && (
        <p className="flow-alert">
          {t(
            "尚无材料项，不代表材料已齐；办结前必须说明并人工确认要求。",
            "Chưa có mục hồ sơ không có nghĩa đã đủ; cần nêu căn cứ và xác nhận trước khi đóng.",
          )}
        </p>
      )}
      {(batch.materials || []).map((m) => (
        <article className="material-item" key={m.id}>
          <div>
            <strong>{m.title}</strong>
            <div className="material-badges">
              <Badge tone={m.kind === "blocking" ? "amber" : "neutral"}>
                {m.kind === "blocking"
                  ? t("阻断材料", "Bắt buộc trước khi đóng")
                  : t("允许后补", "Cho phép bổ sung sau")}
              </Badge>
              <Badge tone={m.status === "received" ? "green" : "amber"}>
                {m.status === "received"
                  ? t("人工登记已收到", "Ghi thủ công đã nhận")
                  : t("未齐 / 待跟进", "Chưa đủ / cần theo dõi")}
              </Badge>
            </div>
            <p>
              {t("跟进责任 / 期限", "Phụ trách / hạn")}:{" "}
              {m.owner || t("待明确", "Chưa xác định")} · {m.due || "—"}
            </p>
            <p className="raw-note">{m.note}</p>
          </div>
          {handler &&
            (task.status !== "done" ||
              (m.kind === "followup" && m.status === "open")) && (
              <button
                className="button"
                onClick={() =>
                  setEditing({
                    material: { ...m },
                    revision: batch.revision || 0,
                  })
                }
              >
                {task.status === "done"
                  ? t("登记后补收到", "Ghi nhận bổ sung")
                  : t("更新材料", "Cập nhật hồ sơ")}
              </button>
            )}
        </article>
      ))}
      {batch.materialReview && (
        <div className="callout">
          <div>
            <strong>
              {t("材料要求已人工核对", "Đã kiểm tra yêu cầu thủ công")}
            </strong>
            <p>
              {batch.materialReview.actor} ·{" "}
              {new Date(batch.materialReview.at).toLocaleString(
                t("zh-CN", "vi-VN"),
                { timeZone: "Asia/Ho_Chi_Minh" },
              )}{" "}
              · {t("越南时间", "Giờ Việt Nam")}
            </p>
            <p className="raw-note">{batch.materialReview.note}</p>
          </div>
        </div>
      )}
      {handler && task.status !== "done" && (
        <>
          <label className="form-field">
            {t(
              "材料要求核对依据（至少 6 字）",
              "Căn cứ kiểm tra yêu cầu (ít nhất 6 ký tự)",
            )}
            <textarea
              value={reviewNote}
              onChange={(e) => {
                if (!reviewNote) setReviewRevision(batch.revision || 0);
                setReviewNote(e.target.value);
              }}
            />
          </label>
          {reviewNote && reviewRevision !== (batch.revision || 0) && (
            <div className="flow-alert">
              <p>
                {t(
                  "批次记录已变化，说明仍保留；请重新阅读当前材料后再确认。",
                  "Đợt đã thay đổi, giữ ghi chú; đọc lại hồ sơ hiện tại trước khi xác nhận.",
                )}
              </p>
              <button
                className="button"
                onClick={() => setReviewRevision(batch.revision || 0)}
              >
                {t(
                  "已重新核对当前材料，保留说明",
                  "Đã kiểm tra lại hồ sơ, giữ ghi chú",
                )}
              </button>
            </div>
          )}
          <button
            className="button"
            disabled={
              reviewNote.trim().length < 6 ||
              reviewRevision !== (batch.revision || 0)
            }
            onClick={() => {
              if (
                act({
                  type: "reviewMaterials",
                  batchId: batch.id,
                  note: reviewNote,
                  revision: reviewRevision,
                })
              )
                setReviewNote("");
            }}
          >
            {t("确认本批材料要求", "Xác nhận yêu cầu hồ sơ đợt này")}
          </button>
        </>
      )}
      {editing && (
        <Modal
          title={t("人工登记材料去向", "Ghi nhận hồ sơ thủ công")}
          close={close}
        >
          <div className="detail-body">
            <label className="form-field">
              {t("材料名称 / 涉及人员", "Tên hồ sơ / người liên quan")}
              <input
                value={editing.material.title}
                disabled={task.status === "done"}
                onChange={(e) => field("title", e.target.value)}
              />
            </label>
            <label className="form-field">
              {t("经人工确认的材料分级", "Phân loại đã xác nhận thủ công")}
              <select
                disabled={task.status === "done"}
                value={editing.material.kind}
                onChange={(e) => field("kind", e.target.value)}
              >
                <option value="blocking">
                  {t("阻断：未齐不能办结", "Bắt buộc: thiếu thì không đóng")}
                </option>
                <option value="followup">
                  {t(
                    "允许后补：需负责人及期限",
                    "Bổ sung sau: cần người và hạn",
                  )}
                </option>
              </select>
            </label>
            <label className="form-field">
              {t("跟进责任人", "Người theo dõi")}
              <input
                disabled={task.status === "done"}
                value={editing.material.owner}
                onChange={(e) => field("owner", e.target.value)}
              />
            </label>
            <label className="form-field">
              {t("跟进期限", "Hạn theo dõi")}
              <input
                disabled={task.status === "done"}
                type="date"
                value={editing.material.due}
                onChange={(e) => field("due", e.target.value)}
              />
            </label>
            <label className="form-field">
              {t("收到状态", "Trạng thái nhận")}
              <select
                value={editing.material.status}
                onChange={(e) => field("status", e.target.value)}
              >
                <option value="open">
                  {t("未齐 / 待跟进", "Chưa đủ / cần theo dõi")}
                </option>
                <option value="received">
                  {t("人工登记已收到", "Ghi thủ công đã nhận")}
                </option>
              </select>
            </label>
            <label className="form-field">
              {t(
                "依据 / 分级或收到说明（必填）",
                "Căn cứ phân loại / nhận (bắt buộc)",
              )}
              <textarea
                value={editing.material.note}
                onChange={(e) => field("note", e.target.value)}
              />
            </label>
            <MaterialEvidencePicker
              key={editing.material.id}
              target={{
                batchId: batch.id,
                materialId: editing.material.id,
                revision: editing.revision,
                draftScope: JSON.stringify([
                  editing.material.title,
                  editing.material.kind,
                  editing.material.owner,
                  editing.material.due,
                  editing.material.status,
                ]),
              }}
              note={editing.material.note}
              onAdopt={(note) =>
                setEditing((old) =>
                  old &&
                  old.material.id === editing.material.id &&
                  old.revision === editing.revision
                    ? { ...old, material: { ...old.material, note } }
                    : old,
                )
              }
            />
            <p className="inline-disclaimer">
              {t(
                "任何更新使本批材料核对失效，需重新确认；办结后的后补项仍须跟进。",
                "Cập nhật yêu cầu kiểm tra lại; mục bổ sung vẫn theo dõi sau khi đóng đợt.",
              )}
            </p>
            <button
              className="button primary"
              disabled={
                !validMaterial(editing.material) ||
                !editing.material.note.trim()
              }
              onClick={() => {
                if (
                  act({
                    type: "material",
                    batchId: batch.id,
                    material: editing.material,
                    revision: editing.revision,
                  })
                )
                  setEditing(null);
              }}
            >
              {t("保存材料记录", "Lưu hồ sơ")}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
