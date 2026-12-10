import { useState } from "react";
import { useUnsavedChanges, useWorkspace } from "./context";
import { departments, jobs } from "./data";
import { reviewRoster } from "./importer";
import {
  recruitmentDraft,
  recruitmentToken,
  sameRecruitmentToken,
} from "./recruitmentHandoff";
import type { RecruitmentState } from "./recruitment";

export function RecruitmentTransfer({
  state,
  candidateId,
}: {
  state: RecruitmentState;
  candidateId: string;
}) {
  const {
    role,
    t,
    flow,
    flowReadFailed,
    act,
    openRosterReview,
    navigate,
    setFocusedBatch,
    confirmLeave,
  } = useWorkspace();
  const [fields, setFields] = useState(["", "", "", "", "", ""]);
  const [ack, setAck] = useState("");
  const token = recruitmentToken(state, candidateId);
  const record = flow.imports?.find(
    (d) => d.recruitment?.[0].candidateId === candidateId,
  );
  const draft = recruitmentDraft(candidateId, fields);
  const review = reviewRoster(
    draft.rows,
    draft.mapping,
    flow.employees,
    draft.source,
    "2026-12-02",
  )[0];
  const current =
    !!token &&
    !!record?.recruitment &&
    sameRecruitmentToken(token, record.recruitment.at(-1)!);
  const confirmation = JSON.stringify({
    token,
    fields,
    version: record?.version,
  });
  const confirmed = ack === confirmation;
  useUnsavedChanges(!record && fields.some(Boolean));
  const completed = !!record?.processedLines.length;
  if (!token && !record) return null;
  return (
    <section className="rec-warning rec-no-print r2-transfer">
      <h3>{t("招聘 → 入职交接", "Tuyển dụng → Tiếp nhận")}</h3>
      <p>
        {t(
          "BGOne 合成候选人，不是明远员工。交接只生成待审核名单；原审核创建、准备审批、实际到岗和材料办结分别办理。",
          "Ứng viên giả lập BGOne, không phải nhân viên Minh Viễn. Chuyển chỉ tạo danh sách chờ kiểm tra; tạo hồ sơ, duyệt chuẩn bị, nhận việc và đóng hồ sơ là các bước riêng.",
        )}
      </p>
      <p>
        {t(
          "同一演练空间共用存储和工号检查，不代表多公司隔离。逐字稿、评价、内部决定说明不进入交接或员工档案。",
          "Chung bộ nhớ và kiểm tra mã trong diễn tập, không phải cách ly đa công ty. Không chuyển bản ghi, đánh giá hay ghi chú quyết định vào hồ sơ.",
        )}
      </p>
      {record ? (
        <>
          <p>
            <strong>{record.id}</strong> · v{record.version} ·{" "}
            {record.batchId ||
              t("待审核，未创建员工", "Chờ kiểm tra, chưa tạo nhân viên")}
          </p>
          <p>
            {t("保留来源版本：", "Giữ phiên bản nguồn: ")}
            {record.recruitment!.map((r, i) => (
              <span key={i}>
                {i > 0 ? " → " : ""}V{r.jobVersion}/T{r.transcriptRevision}/E
                {r.evaluationId}/D{r.decisionSequence}
              </span>
            ))}
          </p>
          {completed ? (
            <>
              <p>
                {t(
                  "已通过原审核处理，不再次交接。后来招聘决定变化不会自动撤销员工或到岗事实；取消须由当前经办按原 B2 规则另行登记。",
                  "Đã xử lý qua kiểm tra gốc, không chuyển lại. Thay đổi quyết định sau đó không tự hủy hồ sơ hay nhận việc; người phụ trách ghi hủy theo B2.",
                )}
              </p>
              {role !== "employee" && record.batchId && (
                <button
                  className="button"
                  onClick={() => {
                    if (confirmLeave()) {
                      setFocusedBatch(record.batchId!);
                      navigate("onboarding");
                    }
                  }}
                >
                  {t("继续原入职批次", "Tiếp tục đợt nhận việc gốc")}
                </button>
              )}
            </>
          ) : (
            role === "hr" && (
              <>
                {!current && (
                  <p role="status">
                    {t(
                      "原交接依据已失效；先按招聘原流程恢复当前拟录用，再由 HR 明确重新确认。审核进度与原值保留。",
                      "Căn cứ chuyển đã hết hiệu lực; khôi phục quyết định dự định tuyển theo quy trình rồi HR xác nhận lại. Giữ tiến độ và giá trị gốc.",
                    )}
                  </p>
                )}
                {token && !current && (
                  <>
                    <label className="check-label">
                      <input
                        type="checkbox"
                        checked={confirmed}
                        onChange={(e) =>
                          setAck(e.target.checked ? confirmation : "")
                        }
                      />
                      {t(
                        "我已重新核对本候选人的当前拟录用、目标岗位及交接范围；保留旧依据和已保存修正。",
                        "Tôi đã kiểm tra lại quyết định, vị trí và phạm vi; giữ căn cứ cũ và sửa đổi đã lưu.",
                      )}
                    </label>
                    <button
                      className="button"
                      disabled={!confirmed || flowReadFailed !== false}
                      onClick={() => {
                        if (
                          act({
                            type: "handoffRecruitment",
                            id: record.id,
                            version: record.version,
                            token,
                            confirmed,
                          })
                        )
                          setAck("");
                      }}
                    >
                      {t("重新确认本交接依据", "Xác nhận lại căn cứ chuyển")}
                    </button>
                  </>
                )}
                <button
                  className="button primary"
                  disabled={flowReadFailed !== false}
                  onClick={() => openRosterReview?.(record.id, record.version)}
                >
                  {t("继续原名单审核", "Tiếp tục kiểm tra danh sách gốc")}
                </button>
              </>
            )
          )}
        </>
      ) : role === "hr" && token ? (
        <>
          <p>
            {t(
              "原招聘岗位：人事行政专员（hr）。请人工选择 B2 字典映射，不自动等同。仅填写本次候选人对应的合成身份，出生日期、工号和预计日不从面试推测。演练业务日仍为 2026-12-02。",
              "Vị trí nguồn: Nhân viên Nhân sự - Hành chính (hr). Chọn ánh xạ B2 thủ công, không tự đồng nhất. Chỉ điền danh tính giả lập của ứng viên; không suy đoán mã, ngày sinh hay ngày dự kiến từ phỏng vấn. Ngày diễn tập vẫn là 2026-12-02.",
            )}
          </p>
          <div className="editor-fields">
            {(
              [
                t("合成工号", "Mã giả lập"),
                t("合成姓名", "Tên giả lập"),
                t("B2 目标部门", "Phòng ban B2"),
                t("B2 目标岗位", "Chức danh B2"),
                t("合成出生日期", "Ngày sinh giả lập"),
                t("预计入职日期", "Ngày dự kiến nhận việc"),
              ] as string[]
            ).map((label, i) => (
              <label className="form-field" key={i}>
                {label}
                {i === 2 || i === 3 ? (
                  <select
                    aria-label={label}
                    value={fields[i]}
                    onChange={(e) =>
                      setFields(
                        fields.map((v, n) => (n === i ? e.target.value : v)),
                      )
                    }
                  >
                    <option value="">{t("请明确选择", "Hãy chọn rõ")}</option>
                    {Object.entries(i === 2 ? departments : jobs).map(
                      ([id, names]) => (
                        <option key={id} value={id}>
                          {t(...names)}
                        </option>
                      ),
                    )}
                  </select>
                ) : (
                  <input
                    aria-label={label}
                    type={i >= 4 ? "date" : "text"}
                    value={fields[i]}
                    onChange={(e) =>
                      setFields(
                        fields.map((v, n) => (n === i ? e.target.value : v)),
                      )
                    }
                  />
                )}
              </label>
            ))}
          </div>
          {fields.some(Boolean) && (review?.error || review?.duplicate) && (
            <p role="status">
              {t(
                "请补齐六项有效字段；工号冲突、同名异号或完全重复均不自动关联旧员工。",
                "Điền đủ sáu trường hợp lệ; không tự nối mã xung đột, trùng tên khác mã hoặc hồ sơ trùng.",
              )}
            </p>
          )}
          <label className="check-label">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setAck(e.target.checked ? confirmation : "")}
            />
            {t(
              "我确认本合成身份对应此候选人、BGOne 企业及岗位映射，已人工核对拟录用条件与预计日期；仅最小来源编号进入原 B2 可见范围，不创建员工或发送通知。",
              "Tôi xác nhận danh tính giả lập, BGOne, ánh xạ vị trí, điều kiện và ngày dự kiến; chỉ mã nguồn tối thiểu vào phạm vi B2, chưa tạo nhân viên hay gửi thông báo.",
            )}
          </label>
          <button
            className="button primary"
            disabled={
              !confirmed ||
              !review ||
              !!review.error ||
              !!review.duplicate ||
              flowReadFailed !== false
            }
            onClick={() => {
              if (
                act({
                  type: "handoffRecruitment",
                  id: `IMP-${crypto.randomUUID()}`,
                  version: 0,
                  token,
                  draft,
                  confirmed,
                })
              ) {
                setFields(["", "", "", "", "", ""]);
                setAck("");
              }
            }}
          >
            {t("接收为待审核名单", "Nhận thành danh sách chờ kiểm tra")}
          </button>
        </>
      ) : (
        <p>
          {t(
            "由越南 HR 明确补齐合成身份并接收交接；本身份不创建名单或员工。",
            "HR Việt Nam điền danh tính giả lập và nhận chuyển; vai trò này không tạo danh sách hay nhân viên.",
          )}
        </p>
      )}
    </section>
  );
}
