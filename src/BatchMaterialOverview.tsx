import { useState, type ReactNode } from "react";
import { BatchArchiveOpen } from "./BatchArchiveOpen";
import { useWorkspace } from "./context";
import { useEmployeeMaterials } from "./EmployeeMaterialContext";
import { materialKinds } from "./employeeMaterials";
import {
  summarizeBatchMaterials,
  type MaterialOverviewReader,
} from "./batchMaterialSummary";

export function BatchMaterialOverviewContent({
  result,
  renderArchiveAction,
}: {
  result: NonNullable<ReturnType<typeof summarizeBatchMaterials>>;
  renderArchiveAction?: (employeeId: string, archiveId: string) => ReactNode;
}) {
  const { role, t } = useWorkspace();
  if (role !== "hr") return null;
  return (
    <div className="em-batch-overview-content">
      <p className="muted small">
        {t(
          "仅按本批次工号汇总当前已加载的归档，不按姓名、文件名或材料标题匹配。同类独立归档分别计数，历史/已撤回不计入，撤回新版不恢复旧版。份数不代表材料收到、真实有效、整批齐备或解除阻断；仍须在原表单逐项人工核对。",
          "Chỉ tổng hợp hồ sơ hiện tại đã tải theo mã trong đợt, không ghép theo tên, tên tệp hay tên mục. Đếm riêng các bản độc lập cùng loại; không tính bản cũ/đã rút và không khôi phục bản cũ khi rút bản mới. Số bản không xác nhận đã nhận, hợp lệ, đủ hồ sơ cả đợt hay gỡ chặn; vẫn đối chiếu thủ công từng mục trên biểu mẫu gốc.",
        )}
      </p>
      <p role="status">
        {t(
          `本批当前归档：${result.total} 份（非齐料结论）`,
          `Hồ sơ hiện tại trong đợt: ${result.total} bản (không kết luận đủ tài liệu)`,
        )}
      </p>
      {!result.employees.length && (
        <p>
          {t(
            "本批次没有人员，不推断归档或创建员工。",
            "Đợt không có nhân viên; không suy đoán hồ sơ hay tạo người.",
          )}
        </p>
      )}
      <div className="em-batch-overview-list">
        {result.employees.map((e) => (
          <section className="em-batch-person" key={e.employeeId}>
            <h4>{e.employeeId}</h4>
            {!e.available ? (
              <p>
                {t(
                  "原员工不存在或编号不唯一，未显示其归档或数量，不自动重建。",
                  "Nhân viên gốc không còn hoặc mã không duy nhất; không hiện hồ sơ hay số lượng, không tự tạo lại.",
                )}
              </p>
            ) : (
              <>
                <dl className="em-batch-counts">
                  {Object.entries(materialKinds).map(([kind, labels]) => (
                    <div key={kind}>
                      <dt>{t(labels[0], labels[1])}</dt>
                      <dd>{e.counts![kind as keyof typeof materialKinds]}</dd>
                    </div>
                  ))}
                </dl>
                {!e.archives.length ? (
                  <p>
                    {t(
                      "当前授权记录中暂无该工号的当前归档；不等于未提交材料。",
                      "Chưa có hồ sơ hiện tại cho mã này trong bản ghi được phép; không đồng nghĩa chưa nộp tài liệu.",
                    )}
                  </p>
                ) : (
                  <ul className="em-batch-archive-refs">
                    {e.archives.map((a) => (
                      <li key={a.id}>
                        <span>
                          {t(
                            materialKinds[a.kind][0],
                            materialKinds[a.kind][1],
                          )}
                        </span>
                        <small>
                          {t("归档编号", "Mã hồ sơ")}: {a.id}
                        </small>
                        <small>
                          {t("归档时间", "Lúc lưu")}: {a.at}
                        </small>
                        {renderArchiveAction?.(e.employeeId, a.id)}
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </section>
        ))}
      </div>
      <p className="muted small">
        {t(
          "可打开对应归档定位原记录，也可使用下方原“查看员工归档”入口核对；概览不选择材料项、不代填引用或操作。仅当前标签已加载记录，跨标签更新需按原机制重读。",
          "Có thể mở đúng bản hồ sơ để định vị bản gốc, hoặc dùng nút gốc “Xem hồ sơ nhân viên” phía dưới; tổng quan không chọn mục, điền tham chiếu hay thao tác thay. Chỉ dùng bản ghi đã tải ở tab này; thay đổi ở tab khác cần đọc lại theo cách gốc.",
        )}
      </p>
    </div>
  );
}

export function BatchMaterialOverviewView({
  batchId,
  reader,
}: {
  batchId: string;
  reader: MaterialOverviewReader | null;
}) {
  const { role, flow, flowReadFailed, t } = useWorkspace();
  const [expanded, setExpanded] = useState(false);
  if (role !== "hr") return null;
  const result = summarizeBatchMaterials(
    role,
    flow,
    flowReadFailed,
    reader,
    batchId,
  );
  if (!result)
    return (
      <p role="status" className="em-batch-unavailable">
        {t(
          reader?.status === "loading"
            ? "正在读取归档概览，未显示旧数量。"
            : "归档概览暂不可用，未显示旧数量或编号；不影响原 B2 材料表单，不将读取失败当作无归档。",
          reader?.status === "loading"
            ? "Đang đọc tổng quan hồ sơ; không hiện số lượng cũ."
            : "Tổng quan hồ sơ chưa khả dụng; không hiện số lượng hay mã cũ. Không ảnh hưởng biểu mẫu B2 gốc, không coi lỗi đọc là không có hồ sơ.",
        )}
      </p>
    );
  return (
    <details
      className="em-batch-overview"
      open={expanded}
      onToggle={(e) => setExpanded(e.currentTarget.open)}
    >
      <summary>
        {t("查看本批当前归档概览", "Xem tổng quan hồ sơ hiện tại của đợt")}
      </summary>
      {expanded && (
        <BatchMaterialOverviewContent
          result={result}
          renderArchiveAction={(employeeId, archiveId) => (
            <BatchArchiveOpen
              batchId={batchId}
              employeeId={employeeId}
              archiveId={archiveId}
            />
          )}
        />
      )}
    </details>
  );
}

export function BatchMaterialOverview({ batchId }: { batchId: string }) {
  const reader = useEmployeeMaterials();
  return <BatchMaterialOverviewView batchId={batchId} reader={reader} />;
}
