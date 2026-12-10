import { useState } from "react";
import { useWorkspace } from "./context";
import { reviewContractDates } from "./contractDateReview";

export function ContractDateCheck({
  archiveId,
  archives,
  withdrawals,
  status,
  busy,
  reference,
  onReference,
}: {
  archiveId: string;
  archives: Parameters<typeof reviewContractDates>[3];
  withdrawals: Parameters<typeof reviewContractDates>[4];
  status: Parameters<typeof reviewContractDates>[1];
  busy: boolean;
  reference: string;
  onReference: (value: string) => void;
}) {
  const { role, t } = useWorkspace();
  const [expanded, setExpanded] = useState(false);
  const result = reviewContractDates(
    role,
    status,
    busy,
    archives,
    withdrawals,
    archiveId,
    reference,
  );
  if (!result) return null;
  const dateLabel = (date: typeof result.start) =>
    date.state === "valid"
      ? date.value
      : date.state === "missing"
        ? t("未提供；不能推断期限", "Chưa cung cấp; không suy ra thời hạn")
        : t("日期无效；请人工复核", "Ngày không hợp lệ; cần kiểm tra");
  const issues = {
    missing: [
      "起止日期未完整提供，不计算日期差；缺失不等于无固定期限。",
      "Thiếu ngày bắt đầu hoặc kết thúc; không tính chênh lệch. Thiếu ngày không có nghĩa là hợp đồng không xác định thời hạn.",
    ],
    invalid: [
      "已存日期无效，不计算日期差。",
      "Ngày đã lưu không hợp lệ; không tính chênh lệch.",
    ],
    order: [
      "结束日早于起始日，不计算日期差。",
      "Ngày kết thúc trước ngày bắt đầu; không tính chênh lệch.",
    ],
    "reference-missing": [
      "请选择参考日；不默认使用系统日或 B2 业务日。",
      "Chọn ngày tham chiếu; không mặc định dùng ngày hệ thống hay ngày nghiệp vụ B2.",
    ],
    "reference-invalid": [
      "参考日无效，请使用完整有效日期。",
      "Ngày tham chiếu không hợp lệ; dùng ngày đầy đủ hợp lệ.",
    ],
  } as const;
  return (
    <details
      className="em-version-comparison em-contract-check"
      open={expanded}
      onToggle={(e) => setExpanded(e.currentTarget.open)}
    >
      <summary>
        {t("合同日期核对（建议值）", "Kiểm tra ngày hợp đồng (đề xuất)")}
      </summary>
      {expanded && (
        <div className="em-comparison-content">
          <p className="k-note">
            {t(
              "仅按此份当前归档的已存建议日期计算，不读取原文推断、不合并同类合同，不代表合同真实、生效、到期、续签或法律判断。不修改员工事实、创建提醒或推进入职。参考日仅在当前面板保留，离开页面后不保存。",
              "Chỉ tính từ ngày đề xuất đã lưu của bản hiện tại này; không suy diễn văn bản hay gộp hợp đồng. Không xác nhận tính thật, hiệu lực, hết hạn, gia hạn hay pháp lý. Không đổi dữ liệu nhân viên, tạo nhắc nhở hay chuyển tiếp nhận. Ngày tham chiếu chỉ giữ trong bảng hiện tại, không lưu khi rời trang.",
            )}
          </p>
          <p className="em-comparison-id">{result.archiveId}</p>
          <div className="em-comparison-pair">
            <div>
              <span>{t("已存建议起始日", "Ngày bắt đầu đề xuất đã lưu")}</span>
              <p>{dateLabel(result.start)}</p>
            </div>
            <div>
              <span>{t("已存建议结束日", "Ngày kết thúc đề xuất đã lưu")}</span>
              <p>{dateLabel(result.end)}</p>
            </div>
          </div>
          <label>
            {t("日期核对参考日", "Ngày tham chiếu kiểm tra")}
            <input
              type="date"
              value={reference}
              onChange={(e) => onReference(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
            />
          </label>
          <div role="status">
            {result.issue ? (
              <p>{t(issues[result.issue][0], issues[result.issue][1])}</p>
            ) : (
              result.difference && (
                <>
                  <p>
                    {t(
                      `参考日：${reference}（按日历日计算）`,
                      `Ngày tham chiếu: ${reference} (tính theo ngày lịch)`,
                    )}
                  </p>
                  <p>
                    {t(
                      result.difference.start > 0
                        ? `距建议起始日还有 ${result.difference.start} 天`
                        : result.difference.start === 0
                          ? "参考日与建议起始日相同"
                          : `建议起始日早于参考日 ${-result.difference.start} 天`,
                      result.difference.start > 0
                        ? `Còn ${result.difference.start} ngày đến ngày bắt đầu đề xuất`
                        : result.difference.start === 0
                          ? "Ngày tham chiếu trùng ngày bắt đầu đề xuất"
                          : `Ngày bắt đầu đề xuất trước ngày tham chiếu ${-result.difference.start} ngày`,
                    )}
                  </p>
                  <p>
                    {t(
                      result.difference.end > 0
                        ? `距建议结束日还有 ${result.difference.end} 天`
                        : result.difference.end === 0
                          ? "参考日与建议结束日相同"
                          : `建议结束日早于参考日 ${-result.difference.end} 天`,
                      result.difference.end > 0
                        ? `Còn ${result.difference.end} ngày đến ngày kết thúc đề xuất`
                        : result.difference.end === 0
                          ? "Ngày tham chiếu trùng ngày kết thúc đề xuất"
                          : `Ngày kết thúc đề xuất trước ngày tham chiếu ${-result.difference.end} ngày`,
                    )}
                  </p>
                </>
              )
            )}
          </div>
        </div>
      )}
    </details>
  );
}
