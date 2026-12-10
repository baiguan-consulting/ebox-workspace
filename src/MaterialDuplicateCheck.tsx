import { useMemo, useState } from "react";
import { useWorkspace } from "./context";
import { materialKinds } from "./employeeMaterials";
import { archiveStatuses } from "./materialArchiveLookup";
import { findSameMaterialText } from "./materialDuplicateLookup";

export function MaterialDuplicateCheck({
  status,
  busy,
  archives,
  withdrawals,
  employee,
  source,
}: {
  status: Parameters<typeof findSameMaterialText>[1];
  busy: boolean;
  archives: Parameters<typeof findSameMaterialText>[3];
  withdrawals: Parameters<typeof findSameMaterialText>[4];
  employee: Parameters<typeof findSameMaterialText>[5];
  source: Parameters<typeof findSameMaterialText>[6];
}) {
  const { role, t } = useWorkspace();
  const [expanded, setExpanded] = useState(false);
  const rows = useMemo(
    () =>
      findSameMaterialText(
        role,
        status,
        busy,
        archives,
        withdrawals,
        employee,
        source,
      ),
    [role, status, busy, archives, withdrawals, employee, source],
  );
  if (!rows?.length) return null;
  return (
    <details
      className="em-version-comparison em-duplicate-check"
      open={expanded}
      onToggle={(e) => setExpanded(e.currentTarget.open)}
    >
      <summary>
        {t(
          `已有 ${rows.length} 份相同文本归档（规则），展开核对`,
          `Có ${rows.length} bản lưu cùng văn bản (quy tắc), mở để kiểm tra`,
        )}
      </summary>
      {expanded && (
        <div className="em-comparison-content">
          <p className="k-note">
            {t(
              "只比较所选员工的已归档文本：统一 CRLF 换行并忽略首尾空白；不按文件名、格式、材料类型或语义猜测。相同文本不等于字段建议、本人开放设置或版本相同。请核对完整编号；版本关联仍须人工选择并通过原保存校验，不自动合并、替换或恢复旧版。这里不判断能否保存，也不代表原件真实。",
              "Chỉ so văn bản đã lưu của nhân viên đã chọn: đổi CRLF thành LF, bỏ khoảng trắng đầu/cuối; không đoán theo tên tệp, định dạng, loại hay ngữ nghĩa. Cùng văn bản không có nghĩa cùng đề xuất trường, quyền mở cho nhân viên hay phiên bản. Kiểm tra mã đầy đủ; liên kết phiên bản vẫn cần chọn thủ công và qua kiểm tra lưu gốc. Không tự gộp, thay thế hay khôi phục bản cũ. Đây không phải kết luận được lưu hay tài liệu xác thực.",
            )}
          </p>
          <ul className="em-comparison-flags">
            {rows.map((row) => (
              <li key={row.id}>
                <span className="em-comparison-id">{row.id}</span> ·{" "}
                {t(materialKinds[row.kind][0], materialKinds[row.kind][1])} ·{" "}
                {t(
                  archiveStatuses[row.status][0],
                  archiveStatuses[row.status][1],
                )}
              </li>
            ))}
          </ul>
          <p className="muted small">
            {t(
              "归档列表筛选不缩小本次核对；未显示提示也不证明没有重复、资料完整或可以保存。新选择尚未归档，原文和已填输入不受影响。",
              "Bộ lọc danh sách không thu hẹp kiểm tra này; không có cảnh báo không chứng minh không trùng, đủ hồ sơ hay được lưu. Lựa chọn mới chưa được lưu; không đổi bản gốc hay nội dung đã nhập.",
            )}
          </p>
        </div>
      )}
    </details>
  );
}
