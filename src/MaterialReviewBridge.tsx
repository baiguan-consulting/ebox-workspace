import { useEffect, useRef } from "react";
import { useWorkspace } from "./context";
import { useEmployeeMaterials } from "./EmployeeMaterialContext";
import { BatchMaterialOverview } from "./BatchMaterialOverview";
import { ReferenceCopyButton } from "./ReferenceCopyButton";
import { canHandle, type Batch } from "./workflow";
import {
  canOpenMaterialReview,
  currentArchiveReference,
  relatedMaterialBatches,
} from "./materialBridge";

export function ArchiveOnboardingLinks({ archiveId }: { archiveId: string }) {
  const { role, flow, t, openMaterialReview } = useWorkspace();
  const c = useEmployeeMaterials();
  if (role !== "hr" || !c || c.status !== "ready") return null;
  const archive = c.archives.find((a) => a.id === archiveId);
  if (!archive) return null;
  const reference = currentArchiveReference(archive, c.archives, c.withdrawals);
  const employeeExists = flow.employees.some(
    (e) => e.id === archive.employee.id,
  );
  const batches = relatedMaterialBatches(flow, archive.employee.id);
  return (
    <div className="em-review em-bridge">
      <h4>{t("入职材料核对衔接", "Đối chiếu tài liệu tiếp nhận")}</h4>
      <p className="k-note">
        {t(
          "仅按已确认工号定位现有批次，不按姓名或材料标题匹配。选择批次后仍须人工核对具体材料项、人员与版本；不会标记收到或解除阻断。",
          "Chỉ tìm đợt hiện có theo mã đã xác nhận, không theo tên hay tiêu đề. Vẫn cần đối chiếu mục, người và phiên bản; không đánh dấu đã nhận hay gỡ chặn.",
        )}
      </p>
      {!reference ? (
        <p className="em-warning">
          {t(
            "历史版本或已撤回：不可作为当前核对引用。",
            "Bản cũ hoặc đã rút: không dùng làm tham chiếu hiện tại.",
          )}
        </p>
      ) : !employeeExists ? (
        <p className="em-warning">
          {t(
            "原员工已不存在，停止定位，不自动重建。",
            "Nhân viên gốc không còn; dừng tìm, không tự tạo lại.",
          )}
        </p>
      ) : (
        <>
          <label>
            {t(
              "当前归档引用（可手动选取，非材料齐备证明）",
              "Tham chiếu bản hiện tại (chọn thủ công, không chứng minh đã đủ hồ sơ)",
            )}
            <textarea
              readOnly
              rows={2}
              value={reference}
              onFocus={(e) => e.currentTarget.select()}
            />
          </label>
          <ReferenceCopyButton
            text={reference}
            available={!c.busy}
            label={["复制当前归档引用", "Sao chép tham chiếu hồ sơ hiện tại"]}
          />
          {!batches.length && (
            <p>
              {t(
                "没有包含此工号的现有入职批次，不创建新批次。",
                "Không có đợt chứa mã này; không tạo đợt mới.",
              )}
            </p>
          )}
          {batches.length > 1 && (
            <p>
              {t(
                "存在多个批次，请明确选择，不自动采用最新批次。",
                "Có nhiều đợt; chọn rõ đợt, không tự chọn đợt mới nhất.",
              )}
            </p>
          )}
          {batches.map((batch) => {
            const task = flow.tasks.find((task) => task.id === batch.taskId);
            const target = {
              kind: "batch" as const,
              employeeId: archive.employee.id,
              batchId: batch.id,
            };
            return (
              <div className="em-queue-row" key={batch.id}>
                <button
                  className="button"
                  disabled={
                    c.busy ||
                    !openMaterialReview ||
                    !canOpenMaterialReview(role, flow, target)
                  }
                  onClick={() => openMaterialReview?.(target)}
                >
                  {t("前往入职核对", "Mở đối chiếu tiếp nhận")} · {batch.id}
                </button>
                <small>
                  {task
                    ? `${task.id} · ${task.owner} · ${task.status === "done" ? t("已办结，仅原规则允许的后补项可跟进", "Đã đóng; chỉ bổ sung theo quy tắc gốc") : canHandle(role, task) ? t("HR 为当前经办人", "HR đang phụ trách") : t("HR 非当前经办人，仅查看", "HR không phụ trách; chỉ xem")}`
                    : t(
                        "原事项不存在，停止定位",
                        "Công việc gốc không còn; dừng tìm",
                      )}
                </small>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}

export function BatchArchiveReview({ batch }: { batch: Batch }) {
  const {
    role,
    flow,
    t,
    openMaterialReview,
    materialReviewTarget: target,
  } = useWorkspace();
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (
      role !== "hr" ||
      target?.kind !== "batch" ||
      target.batchId !== batch.id
    )
      return;
    const frame = requestAnimationFrame(() => {
      ref.current?.focus();
      ref.current?.scrollIntoView({ block: "start" });
    });
    return () => cancelAnimationFrame(frame);
  }, [role, target, batch.id]);
  if (role !== "hr") return null;
  return (
    <section
      className="work-card case-section em-bridge"
      ref={ref}
      tabIndex={-1}
      aria-label={t("员工归档参考", "Tham chiếu hồ sơ nhân viên")}
    >
      <h3>{t("员工归档参考", "Tham chiếu hồ sơ nhân viên")}</h3>
      <p className="inline-disclaimer">
        {t(
          "按本批次工号查看归档，不自动关联下方材料项。请核对人员、材料类型与当前版本，再由原经办人在原表单人工记录。已收到、材料确认、办结及后补规则均不改变。归档仅 HR 可读，不随岗位交接继承。",
          "Xem hồ sơ theo mã trong đợt, không tự gắn vào mục bên dưới. Kiểm tra người, loại và bản hiện tại; người phụ trách ghi thủ công trên biểu mẫu gốc. Không đổi quy tắc nhận, xác nhận, đóng hay bổ sung. Chỉ HR đọc hồ sơ; bàn giao không cấp quyền.",
        )}
      </p>
      {target?.kind === "batch" && target.batchId === batch.id && (
        <p className="mono">
          {t("本次定位工号", "Mã được định vị")}: {target.employeeId}
        </p>
      )}
      <BatchMaterialOverview key={batch.id} batchId={batch.id} />
      {batch.employeeIds.map((id) => {
        const employee = flow.employees.find((e) => e.id === id);
        return (
          <div className="em-queue-row" key={id}>
            <span>
              {id} · {employee?.name ?? t("员工不存在", "Không có nhân viên")}
            </span>
            <button
              className="button"
              disabled={!employee || !openMaterialReview}
              onClick={() =>
                openMaterialReview?.({ kind: "employee", employeeId: id })
              }
            >
              {t("查看员工归档", "Xem hồ sơ nhân viên")} · {id}
            </button>
          </div>
        );
      })}
    </section>
  );
}
