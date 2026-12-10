import { useState } from "react";
import { useWorkspace } from "./context";
import { findKnowledgeIntakeDuplicates } from "./knowledgeIntakeDuplicates";

export function KnowledgeIntakeDuplicateCheck({
  status,
  busy,
  assets,
  candidates,
}: {
  status: Parameters<typeof findKnowledgeIntakeDuplicates>[1];
  busy: boolean;
  assets: Parameters<typeof findKnowledgeIntakeDuplicates>[3];
  candidates: Parameters<typeof findKnowledgeIntakeDuplicates>[4];
}) {
  const { role, t } = useWorkspace();
  const [expanded, setExpanded] = useState(false);
  const rows = findKnowledgeIntakeDuplicates(
    role,
    status,
    busy,
    assets,
    candidates,
  );
  if (!rows?.length) return null;
  return (
    <details
      className="k-version-comparison k-intake-duplicate-check"
      open={expanded}
      onToggle={(e) => setExpanded(e.currentTarget.open)}
    >
      <summary>
        {t(
          `${rows.length} 份待保存资料有相同内容提示（哈希规则）`,
          `${rows.length} tài liệu chờ lưu có cảnh báo cùng nội dung (quy tắc băm)`,
        )}
      </summary>
      {expanded && (
        <div className="k-comparison-content">
          <p className="k-note">
            {t(
              "按原读取文本的 SHA-256 核对，不按文件名、分类或语义猜测；不额外统一换行、空白或大小写。只核对当前可见原资料和本次待保存文件，列表筛选不缩小范围；未显示提示不证明没有重复或可以保存。",
              "So SHA-256 của văn bản đã đọc theo quy tắc gốc, không đoán theo tên, loại hay ngữ nghĩa; không đổi thêm xuống dòng, khoảng trắng hay hoa/thường. Chỉ kiểm tra nguồn hiện được xem và tệp chờ lưu lần này; bộ lọc không thu hẹp phạm vi. Không có cảnh báo không chứng minh không trùng hay được lưu.",
            )}
          </p>
          {rows.map((row) => (
            <section className="k-comparison-change" key={row.position}>
              <h4>
                {t(
                  `本次选择第 ${row.position} 份`,
                  `Tài liệu số ${row.position} trong lựa chọn`,
                )}
              </h4>
              {row.stored.length > 0 && (
                <ul>
                  {row.stored.map((stored) => (
                    <li key={stored.id}>
                      <span className="k-comparison-id">{stored.id}</span> ·{" "}
                      {t(
                        stored.own ? "本人原资料" : "当前获准查看的他人原资料",
                        stored.own
                          ? "Nguồn của tôi"
                          : "Nguồn của người khác được phép xem",
                      )}{" "}
                      ·{" "}
                      {t(
                        stored.rejected
                          ? "已拒绝（仍保留）"
                          : "已存原资料（不代表已发布）",
                        stored.rejected
                          ? "Đã từ chối (vẫn giữ)"
                          : "Nguồn đã lưu (không có nghĩa đã đăng)",
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {row.batchPositions.length > 0 && (
                <p>
                  {t(
                    `与本次待保存第 ${row.batchPositions.join("、")} 份内容相同（尚未保存）`,
                    `Cùng nội dung với tài liệu chờ lưu số ${row.batchPositions.join(", ")} lần này (chưa lưu)`,
                  )}
                </p>
              )}
            </section>
          ))}
          <p className="muted small">
            {t(
              "仅提示，不跳过文件、不自动复用或合并；他人资料可读不等于可用于本人草稿。已拒绝资料仍可能触发原重复拒绝。保存仍逐份按原顺序执行，遇错暂停，已成功项保留，未成功项待处理；可清除本次选择后重新选择，不删除已存资料。保存原资料不创建草稿、不发布知识。",
              "Chỉ cảnh báo, không bỏ qua tệp, tự dùng lại hay gộp. Được đọc nguồn người khác không có nghĩa được dùng cho nháp của mình. Nguồn đã từ chối vẫn có thể bị quy tắc gốc từ chối trùng. Lưu từng tệp theo thứ tự gốc, dừng khi lỗi; giữ mục đã lưu, mục chưa lưu vẫn chờ. Có thể bỏ lựa chọn rồi chọn lại, không xóa nguồn đã lưu. Lưu nguồn không tạo nháp hay đăng tri thức.",
            )}
          </p>
        </div>
      )}
    </details>
  );
}
