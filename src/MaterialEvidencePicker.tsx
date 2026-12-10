import { useEffect, useState } from "react";
import { useWorkspace } from "./context";
import { useEmployeeMaterials } from "./EmployeeMaterialContext";
import { materialKinds } from "./employeeMaterials";
import {
  adoptMaterialEvidence,
  hasMaterialEvidence,
  materialEvidenceCandidate,
  materialEvidenceOptions,
  type EvidenceReader,
  type EvidenceTarget,
} from "./materialEvidenceAdoption";

type Props = {
  target: EvidenceTarget;
  note: string;
  onAdopt: (note: string) => void;
};

export function MaterialEvidencePicker(props: Props) {
  const reader = useEmployeeMaterials();
  return (
    <MaterialEvidenceAdoptionView
      {...props}
      reader={reader}
      onReload={reader?.reload}
    />
  );
}

export function MaterialEvidenceAdoptionView({
  target,
  note,
  onAdopt,
  reader,
  onReload,
}: Props & { reader: EvidenceReader | null; onReload?: () => Promise<void> }) {
  const { t, role, flow, flowReadFailed } = useWorkspace();
  const [employeeId, setEmployeeId] = useState("");
  const [archiveId, setArchiveId] = useState("");
  const [confirmed, setConfirmed] = useState("");
  const context = { role, flow, flowReadFailed, reader };
  const selection = { employeeId, archiveId };
  const options = materialEvidenceOptions(context, target);
  const candidate = materialEvidenceCandidate(context, target, selection);
  const archives = options?.find((e) => e.employeeId === employeeId)?.archives;
  const token = candidate?.token || "";
  useEffect(() => setConfirmed(""), [token]);
  if (role !== "hr") return null;
  return (
    <section
      className="callout material-evidence-adoption"
      aria-label={t("采用员工归档引用", "Dùng tham chiếu hồ sơ nhân viên")}
    >
      <div>
        <h4>{t("采用归档依据到说明", "Thêm tham chiếu vào ghi chú")}</h4>
        <p className="inline-disclaimer">
          {t(
            "仅追加引用快照，不绑定附件、不保存或改变收到状态。本表单说明及办理历史沿用 B2 原可见范围，管理层及后续接任经办可能读取；不复制 HR 归档原文、建议值或内部说明。",
            "Chỉ thêm tham chiếu tại thời điểm chọn; không gắn tệp, lưu hay đổi trạng thái nhận. Ghi chú và lịch sử theo phạm vi B2 hiện có, quản lý và người tiếp quản có thể đọc; không chép nguyên văn, giá trị đề xuất hay ghi chú nội bộ HR.",
          )}
        </p>
        <p className="inline-disclaimer">
          {t(
            "仅核对当前标签已读快照，不锁定归档或保证跨标签最新。重读不清原说明，也不移除已采用的引用；重读后须重新确认。",
            "Chỉ kiểm tra bản đã đọc ở tab này, không khóa hồ sơ hay bảo đảm mới nhất giữa các tab. Đọc lại giữ ghi chú và tham chiếu đã thêm; cần xác nhận lại sau khi đọc.",
          )}
        </p>
        {onReload && (
          <button
            type="button"
            className="button"
            disabled={!reader || reader.busy || reader.status === "loading"}
            onClick={() => {
              setConfirmed("");
              void onReload();
            }}
          >
            {t("重新读取归档（保留说明）", "Đọc lại hồ sơ (giữ ghi chú)")}
          </button>
        )}
        {!options ? (
          <p role="status">
            {t(
              "归档读取中、受阻、批次已变化或无当前经办资格，暂不可采用。原说明仍保留，可继续按原规则人工办理。",
              "Đang đọc, bị chặn, đợt đã đổi hoặc không còn phụ trách; chưa thể dùng tham chiếu. Giữ ghi chú, vẫn có thể xử lý thủ công theo quy tắc gốc.",
            )}
          </p>
        ) : (
          <>
            <label className="form-field">
              {t("明确选择本批次员工工号", "Chọn rõ mã nhân viên trong đợt")}
              <select
                value={employeeId}
                onChange={(e) => {
                  setEmployeeId(e.target.value);
                  setArchiveId("");
                  setConfirmed("");
                }}
              >
                <option value="">
                  {t(
                    "请选择，不按材料标题匹配",
                    "Hãy chọn, không khớp theo tiêu đề",
                  )}
                </option>
                {employeeId &&
                  !options.some((e) => e.employeeId === employeeId) && (
                    <option value={employeeId} disabled>
                      {t(
                        "原员工已不可用，请重新选择",
                        "Nhân viên cũ không còn, hãy chọn lại",
                      )}
                    </option>
                  )}
                {options.map((e) => (
                  <option key={e.employeeId} value={e.employeeId}>
                    {e.employeeId}
                  </option>
                ))}
              </select>
            </label>
            {employeeId && (
              <label className="form-field">
                {t("明确选择当前未撤回归档", "Chọn rõ hồ sơ hiện tại chưa rút")}
                <select
                  value={archiveId}
                  onChange={(e) => {
                    setArchiveId(e.target.value);
                    setConfirmed("");
                  }}
                  disabled={!archives?.length}
                >
                  <option value="">
                    {t(
                      "请选择，不自动选最新一份",
                      "Hãy chọn, không tự chọn bản mới nhất",
                    )}
                  </option>
                  {archiveId && !archives?.some((a) => a.id === archiveId) && (
                    <option value={archiveId} disabled>
                      {t(
                        "原归档已不可用，请重新选择",
                        "Hồ sơ cũ không còn, hãy chọn lại",
                      )}
                    </option>
                  )}
                  {archives?.map((a) => (
                    <option value={a.id} key={a.id}>
                      {a.id} ·{" "}
                      {t(materialKinds[a.kind][0], materialKinds[a.kind][1])} ·{" "}
                      {a.at}
                    </option>
                  ))}
                </select>
                {!archives?.length && (
                  <span>
                    {t(
                      "此员工没有可采用的当前归档。",
                      "Nhân viên này chưa có hồ sơ hiện tại có thể dùng.",
                    )}
                  </span>
                )}
              </label>
            )}
            {candidate && (
              <>
                <p className="raw-note">{candidate.reference}</p>
                <label className="em-check">
                  <input
                    type="checkbox"
                    checked={!!token && confirmed === token}
                    onChange={(e) =>
                      setConfirmed(e.target.checked ? token : "")
                    }
                  />{" "}
                  {t(
                    "已核对人员、材料项覆盖范围及版本，并确认此引用可进入原 B2 说明；一份归档不代表全项或全批齐备。",
                    "Đã kiểm tra người, phạm vi mục và phiên bản, cho phép thêm tham chiếu vào ghi chú B2; một hồ sơ không chứng minh cả mục hay đợt đã đủ.",
                  )}
                </label>
                <button
                  type="button"
                  className="button"
                  disabled={
                    confirmed !== token ||
                    hasMaterialEvidence(note, candidate.reference)
                  }
                  onClick={() => {
                    const next = adoptMaterialEvidence(
                      context,
                      target,
                      selection,
                      note,
                      confirmed,
                    );
                    if (next !== null) {
                      onAdopt(next);
                      setConfirmed("");
                    }
                  }}
                >
                  {t(
                    "采用引用到说明（尚未保存）",
                    "Thêm tham chiếu vào ghi chú (chưa lưu)",
                  )}
                </button>
                {hasMaterialEvidence(note, candidate.reference) && (
                  <p role="status">
                    {t(
                      "说明中已有此引用；尚需按原表单核对并保存。后续归档变化不自动改写这份说明。",
                      "Ghi chú đã có tham chiếu này; vẫn cần kiểm tra và lưu bằng biểu mẫu gốc. Thay đổi hồ sơ sau này không tự sửa ghi chú.",
                    )}
                  </p>
                )}
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
