import { useState } from "react";
import { useWorkspace } from "./context";
import { materialFields } from "./employeeMaterials";
import { previewMaterialRevision } from "./materialRevisionPreview";

export function MaterialRevisionImpact({
  status,
  busy,
  archives,
  withdrawals,
  employee,
  input,
}: {
  status: Parameters<typeof previewMaterialRevision>[1];
  busy: boolean;
  archives: Parameters<typeof previewMaterialRevision>[3];
  withdrawals: Parameters<typeof previewMaterialRevision>[4];
  employee: Parameters<typeof previewMaterialRevision>[5];
  input: Parameters<typeof previewMaterialRevision>[6];
}) {
  const { role, t } = useWorkspace();
  const [expanded, setExpanded] = useState(false);
  const result = previewMaterialRevision(
    role,
    status,
    busy,
    archives,
    withdrawals,
    employee,
    input,
  );
  if (!result) return null;
  if (!result.available)
    return (
      <p className="k-note em-revision-unavailable" role="status">
        {t(
          "所选上一份归档不在当前可核对范围，未改用其他材料。请核对原版本选择；这里不判断能否保存。",
          "Bản lưu trước đã chọn không trong phạm vi kiểm tra hiện tại; không thay bằng tài liệu khác. Kiểm tra lựa chọn phiên bản gốc; đây không phải kết luận được lưu.",
        )}
      </p>
    );
  const value = (text: string | undefined) =>
    text === undefined
      ? t(
          "（未提供该字段，不自动继承）",
          "(Không cung cấp trường, không tự kế thừa)",
        )
      : text ||
        t("（空，仍须原保存校验）", "(Trống, vẫn cần kiểm tra lưu gốc)");
  const sharing = (open: boolean) =>
    open
      ? t(
          "向员工本人开放原文与建议值",
          "Mở bản gốc và đề xuất cho chính nhân viên",
        )
      : t("仅 HR", "Chỉ HR");
  return (
    <details
      className="em-version-comparison em-revision-impact"
      open={expanded}
      onToggle={(e) => setExpanded(e.currentTarget.open)}
    >
      <summary>
        {t(
          "核对本次新版归档影响（未保存）",
          "Kiểm tra tác động bản lưu mới (chưa lưu)",
        )}
      </summary>
      {expanded && (
        <div className="em-comparison-content">
          <p className="k-note">
            {t(
              "只比较人工选定的上一份已存建议与本次编辑值，不按文件名、相同文本或日期选版本；这是未保存输入，不是已归档结果或保存许可。原确认与保存校验不变，员工主记录和入职状态不变。",
              "Chỉ so đề xuất đã lưu của bản trước được chọn thủ công với giá trị đang sửa, không chọn phiên bản theo tên, cùng văn bản hay ngày. Đây là dữ liệu chưa lưu, không phải kết quả đã lưu hay phép lưu. Giữ nguyên xác nhận, kiểm tra lưu, dữ liệu chính và trạng thái tiếp nhận.",
            )}
          </p>
          <p className="em-comparison-id">
            {t(
              "人工选择的上一份完整编号",
              "Mã đầy đủ bản trước được chọn thủ công",
            )}
            : {result.target.id}
          </p>
          {result.target.withdrawn && (
            <p className="em-warning">
              {t(
                "所选上一份已撤回；下列旧开放设置仅是归档时记录，不代表当前可读。这里不判保存资格；旧版不会因新归档恢复开放。",
                "Bản trước đã rút; cài đặt mở cũ bên dưới chỉ là ghi nhận lúc lưu, không có nghĩa hiện được đọc. Không kết luận được lưu; lưu bản mới không mở lại bản cũ.",
              )}
            </p>
          )}
          <p role="status">
            {t(
              `${result.changes.length} 项建议字段变化（随输入更新）`,
              `${result.changes.length} trường đề xuất thay đổi (cập nhật theo nhập liệu)`,
            )}
          </p>
          <p>
            {t("原文文本逐字符比较", "So văn bản gốc từng ký tự")}:{" "}
            {result.sourceTextChanged
              ? t("已变化", "Đã đổi")
              : t("未变化", "Không đổi")}
          </p>
          <section className="em-comparison-change em-revision-sharing">
            <h4>{t("本人开放设置", "Cài đặt mở cho nhân viên")}</h4>
            <div className="em-comparison-pair">
              <div>
                <span>
                  {t("上一份归档时设置", "Cài đặt lúc lưu bản trước")}
                </span>
                <p>{sharing(result.sharing.before)}</p>
              </div>
              <div>
                <span>
                  {t("本次拟保存设置", "Cài đặt dự định lưu lần này")}
                </span>
                <p>{sharing(result.sharing.after)}</p>
              </div>
            </div>
            <p className="muted small">
              {t(
                "成功保存后，上一份保留为历史记录，不再是本人当前可读材料；新版仅在当前未撤回且向本人开放时按原规则可读。不会向管理层、接任者或其他员工扩权，不等于通知或签收。",
                "Sau khi lưu thành công, bản trước giữ trong lịch sử, không còn là tài liệu hiện tại nhân viên được đọc; bản mới chỉ được đọc theo quy tắc gốc khi là bản hiện tại chưa rút và mở cho nhân viên. Không mở quyền cho quản lý, người tiếp nhận hay nhân viên khác; không phải thông báo hoặc xác nhận nhận.",
              )}
            </p>
          </section>
          {result.changes.map((change) => (
            <section
              className="em-comparison-change em-revision-field"
              key={change.field}
            >
              <h4>
                {t(
                  materialFields[change.field][0],
                  materialFields[change.field][1],
                )}
              </h4>
              <div className="em-comparison-pair">
                <div>
                  <span>{t("上一份已存建议", "Đề xuất đã lưu trước")}</span>
                  <pre>{value(change.before)}</pre>
                </div>
                <div>
                  <span>
                    {t("本次编辑建议（未保存）", "Đề xuất đang sửa (chưa lưu)")}
                  </span>
                  <pre>{value(change.after)}</pre>
                </div>
              </div>
            </section>
          ))}
          <p className="muted small">
            {t(
              "逐字段按原值比较，不是 AI/语义判断或法律结论。未提供字段不自动继承、不删除员工事实；原件、证据与内部说明不在此复制。无变化不代表资料真实、无需复核或可以保存。",
              "So từng trường theo giá trị gốc, không phải AI, ngữ nghĩa hay kết luận pháp lý. Trường không có không tự kế thừa hoặc xóa dữ liệu nhân viên; không chép bản gốc, bằng chứng hay ghi chú nội bộ. Không đổi không có nghĩa xác thực, không cần duyệt hay được lưu.",
            )}
          </p>
        </div>
      )}
    </details>
  );
}
