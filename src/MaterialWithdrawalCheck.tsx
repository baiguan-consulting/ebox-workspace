import { useState } from "react";
import { useWorkspace } from "./context";
import { materialKinds } from "./employeeMaterials";
import { previewMaterialWithdrawal } from "./materialWithdrawalImpact";

export function MaterialWithdrawalCheck({
  status,
  busy,
  archives,
  withdrawals,
  selectedId,
}: {
  status: Parameters<typeof previewMaterialWithdrawal>[1];
  busy: boolean;
  archives: Parameters<typeof previewMaterialWithdrawal>[3];
  withdrawals: Parameters<typeof previewMaterialWithdrawal>[4];
  selectedId: string;
}) {
  const { role, t } = useWorkspace();
  const [expanded, setExpanded] = useState(false);
  const result = previewMaterialWithdrawal(
    role,
    status,
    busy,
    archives,
    withdrawals,
    selectedId,
  );
  if (!result) return null;
  return (
    <details
      className="em-version-comparison em-withdrawal-check"
      open={expanded}
      onToggle={(e) => setExpanded(e.currentTarget.open)}
    >
      <summary>
        {t(
          "核对撤回这份归档的影响（尚未撤回）",
          "Đối chiếu tác động rút bản lưu này (chưa rút)",
        )}
      </summary>
      {expanded && (
        <div className="em-comparison-content">
          {!result.available ? (
            <p role="status">
              {t(
                "无法核对所选完整编号或版本关系，未改用同名、最近或列表中的其他材料。请保留原因，按原流程重新读取并核对；这里不判断撤回许可。",
                "Không thể đối chiếu mã đầy đủ hoặc quan hệ phiên bản; không thay bằng bản cùng tên, gần nhất hay bản khác trong danh sách. Giữ lý do, đọc lại và kiểm tra theo quy trình gốc; đây không phải phép rút.",
              )}
            </p>
          ) : (
            <>
              <p className="k-note">
                {t(
                  "原操作只撤回下面这份归档，不是整位员工的档案或整条版本链。这是本浏览器已读取的保存快照，不是 AI、原件核验、法律或撤回资格判断。",
                  "Thao tác gốc chỉ rút bản lưu bên dưới, không rút toàn bộ hồ sơ nhân viên hay chuỗi phiên bản. Đây là ảnh chụp dữ liệu đã lưu được trình duyệt đọc, không phải AI, xác minh bản gốc, pháp lý hay kết luận được rút.",
                )}
              </p>
              <p className="em-comparison-id">
                {t("本次拟撤回的完整归档编号", "Mã đầy đủ bản lưu định rút")}:{" "}
                {result.target.id}
              </p>
              <p className="em-comparison-id">
                {t("归档所属工号", "Mã nhân viên của bản lưu")}:{" "}
                {result.target.employeeId}
              </p>
              <p>
                {t("材料类型", "Loại tài liệu")}:{" "}
                {t(
                  materialKinds[result.target.kind][0],
                  materialKinds[result.target.kind][1],
                )}
              </p>
              <p>
                {t("归档时间", "Thời điểm lưu")}: {result.target.at}
              </p>
              <p>
                {t("当前记录状态", "Trạng thái bản ghi")}:{" "}
                {result.target.status === "historical"
                  ? t("历史版本", "Bản cũ")
                  : t("当前归档", "Bản hiện tại")}
              </p>
              <p>
                {t("归档时本人开放设置", "Cài đặt mở cho nhân viên lúc lưu")}:{" "}
                {result.target.shareOwn
                  ? t(
                      "向员工本人开放原文与建议值",
                      "Mở bản gốc và đề xuất cho chính nhân viên",
                    )
                  : t("仅 HR", "Chỉ HR")}
              </p>
              {result.successor ? (
                <>
                  <p className="em-comparison-id">
                    {t(
                      "明确替代本份的归档编号",
                      "Mã bản lưu thay thế trực tiếp",
                    )}
                    : {result.successor.id}
                    {result.successor.withdrawn &&
                      ` · ${t("已撤回", "Đã rút")}`}
                  </p>
                  <p className="em-warning">
                    {t(
                      "这份已是历史版本，原本人阅读入口已不提供本份；旧开放设置不代表当前可读。撤回本份不撤回替代版本，也不会因替代版本已撤回而恢复本份。",
                      "Đây đã là bản cũ, lối đọc gốc của nhân viên không cung cấp bản này; cài đặt mở cũ không có nghĩa hiện được đọc. Rút bản này không rút bản thay thế; bản thay thế đã rút cũng không khôi phục bản này.",
                    )}
                  </p>
                </>
              ) : (
                <p className="em-warning">
                  {result.target.shareOwn
                    ? t(
                        "按当前已读记录，本份为向本人开放的当前归档；原撤回成功后，本份不再从本人阅读入口提供。不会自动恢复旧版。",
                        "Theo bản ghi đã đọc, đây là bản hiện tại mở cho nhân viên; sau khi rút thành công theo quy trình gốc, lối đọc của nhân viên không cung cấp bản này nữa. Không tự khôi phục bản cũ.",
                      )
                    : t(
                        "本份保存为仅 HR，并未因当前归档状态向本人开放；撤回不扩大阅读范围，也不会自动恢复旧版。",
                        "Bản này được lưu chỉ cho HR, trạng thái hiện tại không mở cho nhân viên; rút không mở rộng phạm vi đọc hay tự khôi phục bản cũ.",
                      )}
                </p>
              )}
              <ul>
                <li>
                  {t(
                    "保留原文、建议值、版本历史与撤回记录；不删除或改写其他归档。",
                    "Giữ bản gốc, đề xuất, lịch sử phiên bản và ghi nhận rút; không xóa hay sửa bản lưu khác.",
                  )}
                </li>
                <li>
                  {t(
                    "员工主记录、入职材料人工核对、准备审批与批次状态不变；不是取消入职或撤销已经人工采用的事实。",
                    "Không đổi dữ liệu chính, kiểm tra tài liệu thủ công, phê duyệt chuẩn bị hay trạng thái đợt; không hủy tiếp nhận hay thu hồi dữ kiện đã được áp dụng thủ công.",
                  )}
                </li>
                <li>
                  {t(
                    "不自动通知、对外发送或回收已复制内容。已打开视图需按原流程重新读取，不保证跨标签实时撤销或生产访问控制。",
                    "Không tự thông báo, gửi ra ngoài hay thu hồi nội dung đã sao chép. Đọc lại các màn hình đã mở theo quy trình gốc; không đảm bảo thu hồi thời gian thực giữa các thẻ hay kiểm soát truy cập sản xuất.",
                  )}
                </li>
              </ul>
            </>
          )}
        </div>
      )}
    </details>
  );
}
