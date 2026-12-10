import { useWorkspace } from "./context";
import { useEmployeeMaterials } from "./EmployeeMaterialContext";
import { resolveBatchArchive } from "./batchArchiveNavigation";

export function BatchArchiveOpen({
  batchId,
  employeeId,
  archiveId,
}: {
  batchId: string;
  employeeId: string;
  archiveId: string;
}) {
  const { role, flow, flowReadFailed, openMaterialReview, t } = useWorkspace();
  const reader = useEmployeeMaterials();
  const resolve = () =>
    resolveBatchArchive(
      role,
      flow,
      flowReadFailed,
      reader,
      batchId,
      employeeId,
      archiveId,
    );
  if (role !== "hr") return null;
  return (
    <button
      type="button"
      className="button em-batch-open"
      disabled={!openMaterialReview || !resolve()}
      onClick={() => {
        if (resolve())
          openMaterialReview?.({
            kind: "archive",
            batchId,
            employeeId,
            archiveId,
          });
      }}
    >
      {t("打开对应归档", "Mở đúng bản hồ sơ")}
    </button>
  );
}
