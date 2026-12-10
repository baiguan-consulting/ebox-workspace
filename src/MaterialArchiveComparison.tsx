import { useState } from "react";
import { useWorkspace } from "./context";
import { materialFields } from "./employeeMaterials";
import { archiveStatuses } from "./materialArchiveLookup";
import { compareMaterialVersions } from "./materialVersionComparison";

export function MaterialArchiveComparison({
  archiveId,
  archives,
  withdrawals,
  status,
}: {
  archiveId: string;
  archives: Parameters<typeof compareMaterialVersions>[2];
  withdrawals: Parameters<typeof compareMaterialVersions>[3];
  status: Parameters<typeof compareMaterialVersions>[1];
}) {
  const { role, t } = useWorkspace();
  const [expanded, setExpanded] = useState(false);
  const result = compareMaterialVersions(
    role,
    status,
    archives,
    withdrawals,
    archiveId,
  );
  if (!result) return null;
  const value = (text: string | undefined) =>
    text === undefined
      ? t("（未提供该字段）", "(Không cung cấp trường này)")
      : text || t("（空）", "(Trống)");
  const sharing = (open: boolean) =>
    open
      ? t(
          "记录为向本人开放；仅当前未撤回时可读",
          "Ghi nhận mở cho nhân viên; chỉ đọc khi là bản hiện tại chưa rút",
        )
      : t("记录为仅 HR", "Ghi nhận chỉ HR");
  return (
    <details
      className="em-version-comparison"
      open={expanded}
      onToggle={(e) => setExpanded(e.currentTarget.open)}
    >
      <summary>{t("查看归档版本差异", "Xem khác biệt bản lưu")}</summary>
      {expanded && (
        <div className="em-comparison-content">
          <p className="k-note">
            {t(
              "仅比较已归档建议值、原文变化标记和本人开放设置，不含待处理或正在修改的输入。不采用员工事实、不核验原件、不推进入职；历史和撤回材料不会因此重新开放。",
              "Chỉ so sánh đề xuất đã lưu, dấu hiệu đổi văn bản và cài đặt mở cho nhân viên, không gồm dữ liệu chờ hoặc đang sửa. Không áp dụng vào dữ liệu nhân viên, xác minh bản gốc hay chuyển tiếp nhận; không mở lại bản cũ hoặc đã rút.",
            )}
          </p>
          <p className="em-comparison-id">
            {t("所选归档", "Bản lưu đã chọn")}: {result.selected.id} ·{" "}
            {result.selected.at} ·{" "}
            {t(
              archiveStatuses[result.selected.status][0],
              archiveStatuses[result.selected.status][1],
            )}
          </p>
          {!result.baseline ? (
            <p role="status">
              {t(
                result.noBaseline === "independent"
                  ? "此归档没有明确关联上一版；不按同名文件、日期或同类材料猜测基准。"
                  : "明确关联的上一版不在当前可用范围或关联不合法；不使用其他材料补齐。",
                result.noBaseline === "independent"
                  ? "Bản này không liên kết rõ bản trước; không đoán mốc theo tên tệp, ngày hay loại tài liệu."
                  : "Bản trước đã liên kết không khả dụng hoặc liên kết không hợp lệ; không thay bằng tài liệu khác.",
              )}
            </p>
          ) : (
            <>
              <p className="em-comparison-id">
                {t(
                  "基准：明确关联的上一份归档",
                  "Mốc: bản lưu trước được liên kết rõ",
                )}
                : {result.baseline.id} · {result.baseline.at} ·{" "}
                {t(
                  archiveStatuses[result.baseline.status][0],
                  archiveStatuses[result.baseline.status][1],
                )}
              </p>
              <p role="status">
                {t(
                  `${result.changes.length} 项已归档建议字段变化`,
                  `${result.changes.length} trường đề xuất đã lưu thay đổi`,
                )}
              </p>
              <ul className="em-comparison-flags">
                {(
                  [
                    ["textChanged", "原文文本", "Văn bản gốc"],
                    ["nameChanged", "来源名称", "Tên nguồn"],
                    ["formatChanged", "文本格式", "Định dạng văn bản"],
                  ] as const
                ).map(([key, zh, vi]) => (
                  <li key={key}>
                    {t(zh, vi)}:{" "}
                    {result.source?.[key]
                      ? t("已变化", "Đã đổi")
                      : t("未变化", "Không đổi")}
                  </li>
                ))}
              </ul>
              <p className="muted small">
                {t(
                  "原文按保存文本逐字符比较；此处不复制两版原文、提取证据、员工主记录快照或内部归档/撤回说明。无变化不代表资料真实或已核验。",
                  "So sánh văn bản đã lưu theo từng ký tự; không chép hai bản gốc, bằng chứng, ảnh chụp dữ liệu nhân viên hay ghi chú lưu/rút nội bộ. Không đổi không có nghĩa là xác thực hoặc đã kiểm tra.",
                )}
              </p>
              <div className="em-comparison-change">
                <h4>
                  {t(
                    "本人开放设置（归档时）",
                    "Cài đặt mở cho nhân viên (lúc lưu)",
                  )}
                </h4>
                <div className="em-comparison-pair">
                  <div>
                    <span>{t("上一份归档", "Bản lưu trước")}</span>
                    <p>{sharing(result.sharing!.before)}</p>
                  </div>
                  <div>
                    <span>{t("所选归档", "Bản lưu đã chọn")}</span>
                    <p>{sharing(result.sharing!.after)}</p>
                  </div>
                </div>
              </div>
              {result.changes.map((change) => (
                <section className="em-comparison-change" key={change.field}>
                  <h4>
                    {t(
                      materialFields[change.field][0],
                      materialFields[change.field][1],
                    )}
                  </h4>
                  <div className="em-comparison-pair">
                    <div>
                      <span>{t("上一份建议值", "Đề xuất trước")}</span>
                      <pre>{value(change.before)}</pre>
                    </div>
                    <div>
                      <span>
                        {t("所选已归档建议值", "Đề xuất đã lưu được chọn")}
                      </span>
                      <pre>{value(change.after)}</pre>
                    </div>
                  </div>
                </section>
              ))}
            </>
          )}
        </div>
      )}
    </details>
  );
}
