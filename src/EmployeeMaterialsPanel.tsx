import { useEffect, useRef, useState } from "react";
import { ArchiveOnboardingLinks } from "./MaterialReviewBridge";
import { useUnsavedChanges, useWorkspace } from "./context";
import { useEmployeeMaterials } from "./EmployeeMaterialContext";
import { MaterialArchiveSearch } from "./MaterialArchiveSearch";
import { MaterialArchiveComparison } from "./MaterialArchiveComparison";
import { ContractDateCheck } from "./ContractDateCheck";
import { MaterialDuplicateCheck } from "./MaterialDuplicateCheck";
import { MaterialRevisionImpact } from "./MaterialRevisionImpact";
import { MaterialWithdrawalCheck } from "./MaterialWithdrawalCheck";
import { MaterialBatchIntake } from "./MaterialBatchIntake";
import {
  compareMaterialBatch,
  prepareBatchFile,
  type BatchDocument,
} from "./materialBatchReview";
import { resolveBatchArchiveRequest } from "./batchArchiveNavigation";
import {
  emptyArchiveFilters,
  lookupMaterialArchives,
} from "./materialArchiveLookup";
import {
  MATERIAL_LIMIT,
  SELF_EMPLOYEE,
  matchMaterial,
  materialConflict,
  materialFields,
  materialKinds,
  previousMaterialValue,
  type Evidence,
  type MaterialField,
  type MaterialKind,
  type MaterialSource,
} from "./employeeMaterials";
import {
  claimIntakeDelivery,
  type IntakeDeliveryProps,
} from "./intakeDelivery";

type Intake = {
  id: string;
  source?: MaterialSource;
  name: string;
  error: string;
};
export function EmployeeMaterialsPanel({
  employeeId,
  self = false,
  ...deliveryProps
}: IntakeDeliveryProps & {
  employeeId?: string;
  self?: boolean;
}) {
  const { role, t, materialReviewTarget: target } = useWorkspace();
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (
      role !== "hr" ||
      target?.kind !== "employee" ||
      target.employeeId !== employeeId
    )
      return;
    const frame = requestAnimationFrame(() => {
      panelRef.current?.focus();
      panelRef.current?.scrollIntoView({ block: "start" });
    });
    return () => cancelAnimationFrame(frame);
  }, [role, target, employeeId]);
  const controller = useEmployeeMaterials();
  if (!controller) return null;
  if (role !== "hr" && !(role === "employee" && self))
    return (
      <section className="k-section">
        <h3>{t("员工材料 · 受限归档", "Tài liệu nhân viên · hạn chế")}</h3>
        <p className="k-note">
          {t(
            "本批仅 HR 维护；管理层直属关系未建立，接任者不自动继承权限。此处不开放原文、摘要或数量。",
            "Chỉ HR quản lý; chưa có quan hệ cấp trên, bàn giao không tự cấp quyền. Không mở nội dung, tóm tắt hay số lượng.",
          )}
        </p>
      </section>
    );
  return (
    <div ref={panelRef} tabIndex={-1} className="em-material-target">
      <MaterialPanel
        key={`${role}:${employeeId ?? "files"}`}
        employeeId={self ? SELF_EMPLOYEE : employeeId}
        {...deliveryProps}
      />
    </div>
  );
}

function MaterialPanel({
  employeeId,
  intakeDelivery,
  onIntakeReceipt,
  onIntakeReading,
}: IntakeDeliveryProps & { employeeId?: string }) {
  const {
    role,
    lang,
    t,
    employees,
    flow,
    flowReadFailed,
    materialReviewTarget: target,
  } = useWorkspace();
  const c = useEmployeeMaterials()!;
  const hr = role === "hr";
  const [selectedEmployee, setSelectedEmployee] = useState(employeeId ?? "");
  const employee = employees.find((e) => e.id === selectedEmployee);
  const [intake, setIntake] = useState<Intake[]>([]);
  const [batchHistory, setBatchHistory] = useState<BatchDocument[]>([]);
  const reviewRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState("");
  const entry = intake.find((f) => f.id === selected);
  const [sourceName, setSourceName] = useState("");
  const [paste, setPaste] = useState("");
  const [synthetic, setSynthetic] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [kind, setKind] = useState<MaterialKind | "">("");
  const [proposed, setProposed] = useState<
    Partial<Record<MaterialField, string>>
  >({});
  const [reviewed, setReviewed] = useState(false);
  const [reason, setReason] = useState("");
  const [shareOwn, setShareOwn] = useState(false);
  const [supersedes, setSupersedes] = useState("");
  const [message, setMessage] = useState("");
  const [reading, setReading] = useState(false);
  const readingLock = useRef(false);
  const live = useRef(true);
  const consumedDeliveries = useRef(new Set<string>());
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => {
    onIntakeReading?.(reading);
    return () => onIntakeReading?.(false);
  }, [reading, onIntakeReading]);
  const [withdrawId, setWithdrawId] = useState("");
  const [withdrawReason, setWithdrawReason] = useState("");
  const [archiveFilters, setArchiveFilters] = useState(emptyArchiveFilters);
  const [contractReferences, setContractReferences] = useState<
    Record<string, string>
  >({});
  const consumedArchiveRequest = useRef(0);
  const archiveElements = useRef(new Map<string, HTMLDetailsElement>());
  const [locatedArchive, setLocatedArchive] = useState<{
    id: string;
    request: number;
  } | null>(null);
  const fromBatch =
    target?.kind === "archive" && target.employeeId === employeeId;
  const resolvedArchive = resolveBatchArchiveRequest(
    role,
    flow,
    flowReadFailed,
    c,
    employeeId,
    target,
  );
  useEffect(() => {
    if (
      !fromBatch ||
      c.status === "loading" ||
      c.busy ||
      consumedArchiveRequest.current === target.request
    )
      return;
    consumedArchiveRequest.current = target.request;
    if (!resolvedArchive) return;
    setArchiveFilters(emptyArchiveFilters());
    setLocatedArchive({ id: resolvedArchive.id, request: target.request });
  }, [fromBatch, target, c.status, c.busy, resolvedArchive]);
  useEffect(() => {
    if (!locatedArchive) return;
    const frame = requestAnimationFrame(() => {
      const element = archiveElements.current.get(locatedArchive.id);
      if (!element) return;
      element.open = true;
      element.focus();
      element.scrollIntoView({ block: "start" });
    });
    return () => cancelAnimationFrame(frame);
  }, [locatedArchive]);
  useUnsavedChanges(
    hr &&
      (!!intake.length ||
        !!paste ||
        !!sourceName ||
        !!reason ||
        !!withdrawReason ||
        reading),
  );
  let evidence: Evidence[] = [];
  let matchError = "";
  if (entry?.source && employee) {
    try {
      evidence = matchMaterial(entry.source, employee);
    } catch (e) {
      matchError = (e as Error).message;
    }
  }
  const resetReview = () => {
    setReviewed(false);
    setProposed({});
    setConfirmed(false);
    setKind("");
    setReason("");
    setShareOwn(false);
    setSupersedes("");
    setMessage("");
  };
  const canChangeReview = () =>
    !reviewed ||
    window.confirm(
      t(
        "切换将放弃这份尚未归档的核对输入，待处理原文仍保留。继续？",
        "Chuyển sẽ bỏ nội dung kiểm tra chưa lưu, vẫn giữ bản gốc chờ xử lý. Tiếp tục?",
      ),
    );
  const readFiles = async (files: FileList | File[]) => {
    if (readingLock.current || c.busy || c.status !== "ready") return false;
    if (!synthetic || !employee) {
      setMessage(
        t(
          "先选择员工并确认仅使用合成资料",
          "Chọn nhân viên và xác nhận dữ liệu tổng hợp trước",
        ),
      );
      return false;
    }
    if (files.length + intake.length > 10) {
      setMessage(
        t(
          "待处理区最多 10 份，请先逐份处理",
          "Tối đa 10 tài liệu chờ; xử lý từng bản trước",
        ),
      );
      return false;
    }
    readingLock.current = true;
    setReading(true);
    const result: Intake[] = [];
    try {
      for (const file of Array.from(files)) {
        const item: Intake = {
          id: crypto.randomUUID(),
          name: file.name,
          error: "",
        };
        try {
          const format = file.name.split(".").at(-1)?.toLowerCase();
          if (!["txt", "md", "csv"].includes(format ?? ""))
            throw new Error(
              t(
                "未读取：仅支持 TXT / MD / CSV；无 PDF、图片或 OCR",
                "Chưa đọc: chỉ TXT / MD / CSV; không PDF, ảnh hay OCR",
              ),
            );
          if (!file.size || file.size > MATERIAL_LIMIT)
            throw new Error(
              t("空文件或超过 64 KiB", "Tệp rỗng hoặc vượt 64 KiB"),
            );
          let text: string;
          const bytes = await file.arrayBuffer();
          try {
            text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
          } catch {
            throw new Error(
              t(
                "编码无效：请另存为 UTF-8 文本后重试",
                "Mã hóa không hợp lệ: lưu văn bản UTF-8 rồi thử lại",
              ),
            );
          }
          item.source = {
            name: file.name,
            format: format as MaterialSource["format"],
            text,
          };
        } catch (e) {
          item.error = (e as Error).message;
        }
        result.push(item);
        if (!live.current) return false;
      }
      setIntake((old) => [...old, ...result]);
      if (!selected && result.length) {
        setSelected(result[0].id);
        resetReview();
      }
      return true;
    } finally {
      readingLock.current = false;
      if (live.current) setReading(false);
    }
  };
  const records = c.archives.filter(
    (a) => !selectedEmployee || a.employee.id === selectedEmployee,
  );
  const current = records.filter(
    (a) => !records.some((n) => n.supersedes === a.id),
  );
  const lookup = lookupMaterialArchives(
    role,
    c.status,
    c.archives,
    c.withdrawals,
    selectedEmployee,
    archiveFilters,
  );
  const displayedRecords = hr
    ? (lookup?.matches.map((row) => row.archive) ?? [])
    : records;
  const batchDocuments: BatchDocument[] = [...batchHistory, ...intake].sort(
    (a, b) => a.id.localeCompare(b.id),
  );
  const batchReview = compareMaterialBatch(
    role,
    c.status === "ready",
    employee,
    batchDocuments,
  );
  const batchKey = JSON.stringify([
    employee,
    batchDocuments.map(({ archived: _archived, ...document }) => document),
  ]);
  const archive = async () => {
    if (!entry?.source || !employee || !kind || !reviewed || matchError) return;
    if (
      await c.archive(employee.id, {
        source: entry.source,
        kind,
        proposed,
        reason,
        shareOwn,
        supersedes,
        synthetic,
        confirmedPerson: confirmed,
      })
    ) {
      setBatchHistory((old) => [...old, { ...entry, archived: true }]);
      setIntake((old) => old.filter((f) => f.id !== selected));
      setSelected("");
      resetReview();
    }
  };
  return (
    <section className="k-section em-panel">
      <div className="k-heading">
        <div>
          <span className="eyebrow">EMPLOYEE MATERIALS · K2</span>
          <h2>
            {t(
              hr ? "员工材料整理与归档" : "我的已归档材料",
              hr ? "Sắp xếp và lưu hồ sơ nhân viên" : "Tài liệu đã lưu của tôi",
            )}
          </h2>
        </div>
        <button
          className="button"
          disabled={c.busy || reading}
          onClick={() => void c.reload()}
        >
          {t("重新读取档案", "Đọc lại hồ sơ")}
        </button>
      </div>
      <p className="k-note">
        {t(
          "仅合成资料 · 规则提取而非实时 AI · 本地四身份不是真实鉴权。归档不改员工字段、不代表原件核验或 B2 材料齐全。员工只读 HR 明确开放给本人的当前原文与建议值，不含内部归档说明；旧版不自动恢复。",
          "Chỉ dữ liệu tổng hợp · trích xuất theo quy tắc, không AI trực tiếp · bốn vai trò cục bộ không phải xác thực. Lưu hồ sơ không đổi trường nhân viên, không xác minh bản gốc hay hoàn tất B2. Nhân viên chỉ đọc bản gốc và đề xuất hiện tại HR cho phép, không gồm ghi chú nội bộ; không tự khôi phục bản cũ.",
        )}
      </p>
      {c.status !== "ready" && (
        <p role="status">
          {t(
            c.status === "loading"
              ? "正在读取档案…"
              : "档案读取受阻，未覆盖记录；请保留输入后重试。",
            c.status === "loading"
              ? "Đang đọc hồ sơ…"
              : "Không đọc được; giữ nguyên bản gốc, giữ nội dung và thử lại.",
          )}
        </p>
      )}
      {c.error && (
        <p role="alert" className="k-error">
          {c.error}
        </p>
      )}
      {hr && (
        <fieldset className="em-edit" disabled={c.busy || reading}>
          <div className="k-toolbar">
            <label>
              {t("归属员工", "Nhân viên sở hữu")}
              <select
                disabled={!!employeeId || reading || c.busy}
                value={selectedEmployee}
                onChange={(e) => {
                  if (!canChangeReview()) return;
                  setSelectedEmployee(e.target.value);
                  setBatchHistory([]);
                  resetReview();
                }}
              >
                <option value="">
                  {t(
                    "选择已有员工，不自动建人",
                    "Chọn nhân viên có sẵn, không tự tạo",
                  )}
                </option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.id} · {e.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="em-check">
            <input
              type="checkbox"
              checked={synthetic}
              disabled={c.busy || reading}
              onChange={(e) => setSynthetic(e.target.checked)}
            />
            {t(
              "我确认仅使用合成资料，不含真实个人资料",
              "Tôi xác nhận chỉ dùng dữ liệu tổng hợp, không có dữ liệu cá nhân thật",
            )}
          </label>
          {intakeDelivery && (
            <div className="fi-delivery-note" role="status">
              <p>
                {t(
                  "统一入口文件尚未接收：请先选择已有员工并确认合成资料，再交给此表单逐份核对。不会自动归档。",
                  "Chưa nhận tệp từ lối chung: chọn nhân viên có sẵn và xác nhận dữ liệu tổng hợp, rồi nhận để kiểm tra từng bản. Không tự lưu hồ sơ.",
                )}
              </p>
              <strong>{intakeDelivery.file.name}</strong>
              <button
                type="button"
                className="button primary"
                disabled={
                  !employee ||
                  !synthetic ||
                  reading ||
                  c.busy ||
                  c.status !== "ready"
                }
                onClick={async () => {
                  if (consumedDeliveries.current.has(intakeDelivery.id)) return;
                  if (
                    !claimIntakeDelivery(
                      intakeDelivery,
                      role,
                      "employee",
                      consumedDeliveries.current,
                    )
                  ) {
                    onIntakeReceipt?.({
                      id: intakeDelivery.id,
                      entryId: intakeDelivery.entryId,
                      accepted: false,
                    });
                    return;
                  }
                  const accepted = await readFiles([intakeDelivery.file]);
                  if (live.current)
                    onIntakeReceipt?.({
                      id: intakeDelivery.id,
                      entryId: intakeDelivery.entryId,
                      accepted,
                    });
                }}
              >
                {t("接收文件，开始原核对", "Nhận tệp, bắt đầu kiểm tra gốc")}
              </button>
            </div>
          )}
          <div
            className="k-drop"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (c.status === "ready") void readFiles(e.dataTransfer.files);
            }}
          >
            <strong>
              {t(
                "拖入该员工的多份材料，逐份核对",
                "Kéo nhiều tài liệu của nhân viên, kiểm tra từng bản",
              )}
            </strong>
            <span>
              {t(
                "UTF-8 TXT / MD / 两列 CSV · 64 KiB/份 · 最多 10 份待处理；只保留读出的文本，不保存二进制原件",
                "UTF-8 TXT / MD / CSV hai cột · 64 KiB/tệp · tối đa 10 bản chờ; chỉ lưu văn bản đã đọc, không lưu bản nhị phân",
              )}
            </span>
            <input
              aria-label={t("选择员工材料", "Chọn tài liệu nhân viên")}
              type="file"
              multiple
              accept=".txt,.md,.csv"
              disabled={
                !synthetic ||
                !employee ||
                reading ||
                c.busy ||
                c.status !== "ready"
              }
              onChange={(e) => {
                if (e.target.files) void readFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </div>
          <details>
            <summary>
              {t(
                "或粘贴合成文本（标签: 值）",
                "Hoặc dán văn bản tổng hợp (nhãn: giá trị)",
              )}
            </summary>
            <div className="k-toolbar">
              <label>
                {t("来源名称", "Tên nguồn")}
                <input
                  value={sourceName}
                  maxLength={180}
                  onChange={(e) => setSourceName(e.target.value)}
                />
              </label>
            </div>
            <label>
              {t("材料原文", "Nội dung gốc")}
              <textarea
                value={paste}
                onChange={(e) => setPaste(e.target.value)}
                placeholder={
                  "工号: VN-007\n姓名: Bùi Thị Ngọc\n教育经历: 合成培训记录"
                }
              />
            </label>
            <button
              className="button"
              disabled={
                !employee ||
                !synthetic ||
                !paste.trim() ||
                !sourceName.trim() ||
                intake.length >= 10 ||
                c.busy ||
                reading ||
                c.status !== "ready"
              }
              onClick={() => {
                if (!canChangeReview()) return;
                if (new TextEncoder().encode(paste).length > MATERIAL_LIMIT) {
                  setMessage(t("文本超过 64 KiB", "Văn bản vượt 64 KiB"));
                  return;
                }
                const id = crypto.randomUUID();
                setIntake((old) => [
                  ...old,
                  {
                    id,
                    name: sourceName.trim(),
                    error: "",
                    source: {
                      name: sourceName.trim(),
                      format: "txt",
                      text: paste,
                    },
                  },
                ]);
                setSelected(id);
                resetReview();
                setPaste("");
                setSourceName("");
              }}
            >
              {t("加入待核对区", "Thêm vào vùng chờ")}
            </button>
          </details>
          {message && (
            <p className="k-error" role="alert">
              {message}
            </p>
          )}
          {!!intake.length && (
            <div className="em-intake">
              <h3>
                {t(
                  "待处理 · 原文未归档，离开前请处理",
                  "Chờ xử lý · chưa lưu bản gốc; xử lý trước khi rời",
                )}
              </h3>
              {intake.map((f) => (
                <div className="em-queue-row" key={f.id}>
                  <button
                    className={`button ${f.id === selected ? "primary" : ""}`}
                    disabled={c.busy || reading}
                    onClick={() => {
                      if (f.id === selected || !canChangeReview()) return;
                      setSelected(f.id);
                      resetReview();
                    }}
                  >
                    {f.name} ·{" "}
                    {f.error
                      ? t("未读取", "Chưa đọc")
                      : t("待核对", "Chờ kiểm tra")}
                  </button>
                  <button
                    className="button"
                    disabled={c.busy || reading}
                    onClick={() => {
                      if (
                        !window.confirm(
                          t(
                            "移出这份未归档材料？原文件不受影响。",
                            "Bỏ tài liệu chưa lưu này? Tệp gốc không đổi.",
                          ),
                        )
                      )
                        return;
                      setIntake((old) => old.filter((x) => x.id !== f.id));
                      if (f.id === selected) {
                        setSelected("");
                        resetReview();
                      }
                    }}
                  >
                    {t("移出", "Bỏ khỏi vùng chờ")}
                  </button>
                  {f.error && <p className="k-error">{f.error}</p>}
                </div>
              ))}
            </div>
          )}
          {batchReview && batchReview.documents.length > 1 && (
            <MaterialBatchIntake
              key={batchKey}
              review={batchReview}
              disabled={c.busy || reading || !synthetic}
              onApply={(id, choices, note) => {
                if (
                  c.busy ||
                  reading ||
                  c.status !== "ready" ||
                  !synthetic ||
                  !employee ||
                  !intake.some((d) => d.id === id)
                )
                  return;
                try {
                  const prepared = prepareBatchFile(
                    batchReview,
                    id,
                    choices,
                    note,
                    lang,
                  );
                  if (!canChangeReview()) return;
                  resetReview();
                  setSelected(id);
                  setProposed(prepared.proposed);
                  setReason(prepared.reason);
                  setReviewed(true);
                  requestAnimationFrame(() => {
                    reviewRef.current?.focus();
                    reviewRef.current?.scrollIntoView({ block: "start" });
                  });
                } catch (error) {
                  setMessage((error as Error).message);
                }
              }}
            />
          )}
          {entry?.source && (
            <div className="em-review" ref={reviewRef} tabIndex={-1}>
              <h3>
                {t(
                  "核对归属、原文与建议",
                  "Kiểm tra người sở hữu, bản gốc và đề xuất",
                )}
              </h3>
              <p>
                {entry.name} ·{" "}
                {selectedEmployee || t("未选员工", "Chưa chọn nhân viên")}
              </p>
              <pre className="em-source">{entry.source.text}</pre>
              <p className="k-note">
                {t(
                  "只识别明确标签：工号、姓名、部门、岗位、出生日期、合同起始日、合同结束日、教育经历（也支持界面越语标签与英文字段名）。CSV 为字段、值两列；其他原文不推断。来源定位为文本行 / CSV 逻辑记录，不虚构页码。",
                  "Chỉ đọc nhãn rõ: mã, họ tên, phòng ban, chức danh, ngày sinh, ngày hợp đồng, học vấn; hỗ trợ nhãn tiếng Việt và khóa tiếng Anh. CSV hai cột. Không suy diễn phần khác. Vị trí là dòng văn bản / bản ghi CSV, không phải trang.",
                )}
              </p>
              {matchError && (
                <p role="alert" className="k-error">
                  {matchError}
                </p>
              )}
              <MaterialDuplicateCheck
                key={entry.id}
                status={c.status}
                busy={c.busy || reading}
                archives={c.archives}
                withdrawals={c.withdrawals}
                employee={employee}
                source={entry.source}
              />
              <button
                className="button"
                disabled={!!matchError || !employee || c.busy || reading}
                onClick={() => {
                  if (!canChangeReview()) return;
                  setProposed(
                    Object.fromEntries(evidence.map((e) => [e.field, e.value])),
                  );
                  setReviewed(true);
                  setConfirmed(false);
                }}
              >
                {t(
                  "提取标签字段（规则）",
                  "Trích xuất trường theo nhãn (quy tắc)",
                )}
              </button>
              {reviewed && !matchError && employee && (
                <>
                  <div className="em-fields">
                    {evidence.map((e) => (
                      <div className="em-field" key={e.field}>
                        <strong>
                          {t(
                            materialFields[e.field][0],
                            materialFields[e.field][1],
                          )}
                        </strong>
                        <div>
                          <small>
                            {t(
                              "员工主记录（不写入）",
                              "Bản chính nhân viên (không ghi)",
                            )}
                          </small>
                          <p>
                            {previousMaterialValue(employee, e.field) ||
                              t(
                                "主记录无此字段",
                                "Bản chính không có trường này",
                              )}
                          </p>
                        </div>
                        <div>
                          <small>
                            {t("来源字段", "Trường nguồn")} ·{" "}
                            {entry.source!.format === "csv"
                              ? t("记录", "Bản ghi")
                              : t("行", "Dòng")}{" "}
                            {e.location}
                          </small>
                          <p>{e.excerpt}</p>
                        </div>
                        <label>
                          {t(
                            "归档建议值（不是主记录变更）",
                            "Giá trị đề xuất lưu (không đổi bản chính)",
                          )}
                          <input
                            aria-label={
                              t("建议值：", "Đề xuất: ") +
                              t(
                                materialFields[e.field][0],
                                materialFields[e.field][1],
                              )
                            }
                            maxLength={1000}
                            value={proposed[e.field] ?? ""}
                            onChange={(event) => {
                              setProposed((old) => ({
                                ...old,
                                [e.field]: event.target.value,
                              }));
                              setConfirmed(false);
                            }}
                          />
                        </label>
                        {materialConflict(
                          employee,
                          e.field,
                          proposed[e.field] ?? "",
                        ) && (
                          <p className="em-warning">
                            {t(
                              "与主记录不一致，保留主记录，须在归档说明解释冲突",
                              "Khác bản chính; giữ bản chính, giải thích trong ghi chú",
                            )}
                          </p>
                        )}
                        {proposed[e.field] !== e.value && (
                          <p className="em-warning">
                            {t(
                              "已人工修正，原提取值与原文将同时保留",
                              "Đã sửa thủ công; giữ cả giá trị trích xuất và nguồn",
                            )}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="k-toolbar">
                    <label>
                      {t("人工确认材料类型", "Xác nhận loại tài liệu")}
                      <select
                        value={kind}
                        onChange={(e) => {
                          setKind(e.target.value as MaterialKind);
                          setSupersedes("");
                          setConfirmed(false);
                        }}
                      >
                        <option value="">{t("请选择", "Vui lòng chọn")}</option>
                        {Object.entries(materialKinds).map(([id, labels]) => (
                          <option key={id} value={id}>
                            {t(labels[0], labels[1])}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      {t(
                        "版本关联（不按文件名自动覆盖）",
                        "Liên kết phiên bản (không ghi đè theo tên tệp)",
                      )}
                      <select
                        value={supersedes}
                        onChange={(e) => {
                          setSupersedes(e.target.value);
                          setConfirmed(false);
                        }}
                      >
                        <option value="">
                          {t("作为独立材料归档", "Lưu tài liệu riêng")}
                        </option>
                        {supersedes &&
                          !current.some(
                            (a) => a.id === supersedes && a.kind === kind,
                          ) && (
                            <option value={supersedes} disabled>
                              {t(
                                "原选择已不可用，请重新核对",
                                "Lựa chọn cũ không khả dụng, cần kiểm tra lại",
                              )}
                            </option>
                          )}
                        {current
                          .filter((a) => a.kind === kind)
                          .map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.id} · {a.source.name} · {a.at}
                            </option>
                          ))}
                      </select>
                    </label>
                  </div>
                  <label>
                    {t(
                      "归档说明 / 修正或冲突依据（必填）",
                      "Ghi chú / căn cứ sửa hoặc khác biệt (bắt buộc)",
                    )}
                    <textarea
                      maxLength={2000}
                      value={reason}
                      onChange={(e) => {
                        setReason(e.target.value);
                        setConfirmed(false);
                      }}
                    />
                  </label>
                  <label className="em-check">
                    <input
                      type="checkbox"
                      checked={shareOwn}
                      onChange={(e) => {
                        setShareOwn(e.target.checked);
                        setConfirmed(false);
                      }}
                    />
                    {t(
                      "向员工本人开放这份当前材料的原文与建议值（默认仅 HR）",
                      "Cho chính nhân viên đọc bản gốc và đề xuất hiện tại (mặc định chỉ HR)",
                    )}
                  </label>
                  {kind && (
                    <MaterialRevisionImpact
                      key={`${entry.id}:${supersedes}`}
                      status={c.status}
                      busy={c.busy || reading}
                      archives={c.archives}
                      withdrawals={c.withdrawals}
                      employee={employee}
                      input={{
                        source: entry.source!,
                        kind,
                        proposed,
                        shareOwn,
                        supersedes,
                      }}
                    />
                  )}
                  <label className="em-check">
                    <input
                      type="checkbox"
                      checked={confirmed}
                      onChange={(e) => setConfirmed(e.target.checked)}
                    />
                    {t(
                      "已核对工号、姓名、材料范围与字段；只归档，不采用为员工事实、不推进入职",
                      "Đã kiểm tra mã, tên, phạm vi, trường; chỉ lưu, không áp dụng thành sự thật hay chuyển tiếp nhận",
                    )}
                  </label>
                  <button
                    className="button primary"
                    disabled={
                      !confirmed ||
                      !synthetic ||
                      !kind ||
                      !reason.trim() ||
                      c.busy ||
                      reading ||
                      c.status !== "ready"
                    }
                    onClick={() => void archive()}
                  >
                    {t(
                      c.busy ? "保存中…" : "确认归档这份材料",
                      c.busy ? "Đang lưu…" : "Xác nhận lưu tài liệu này",
                    )}
                  </button>
                </>
              )}
            </div>
          )}
        </fieldset>
      )}
      <h3>
        {t(
          hr ? "归档与版本记录" : "本人当前可读材料",
          hr ? "Hồ sơ và lịch sử phiên bản" : "Tài liệu hiện tại tôi được đọc",
        )}
      </h3>
      <MaterialArchiveSearch
        status={c.status}
        filters={archiveFilters}
        onChange={setArchiveFilters}
        total={lookup?.total ?? 0}
        count={lookup?.matches.length ?? 0}
      />
      {hr && fromBatch && c.status === "ready" && !c.busy && (
        <p role="status" className="em-archive-location">
          {resolvedArchive && locatedArchive?.request === target.request
            ? t(
                "已按本次批次请求定位对应归档；仅打开原记录，不关联材料项或改变业务。后续查找、收起及语言切换不会重复定位。",
                "Đã định vị đúng hồ sơ theo yêu cầu từ đợt; chỉ mở bản gốc, không gắn mục hay đổi nghiệp vụ. Tìm kiếm, thu gọn hoặc đổi ngôn ngữ sau đó không định vị lại.",
              )
            : t(
                "本次归档定位不可用或已非当前版，未改选其他归档；请返回原批次重读后核对。",
                "Không thể định vị hồ sơ hoặc bản này không còn hiện tại; không chọn thay bản khác. Quay lại đợt gốc, đọc lại và kiểm tra.",
              )}
        </p>
      )}
      {c.status === "ready" && !records.length && (
        <p>
          {t(
            "暂无可读归档；不会自动导入样本。",
            "Chưa có tài liệu được đọc; không tự nhập mẫu.",
          )}
        </p>
      )}
      {hr && lookup && lookup.total > 0 && !lookup.matches.length && (
        <p>
          {t(
            "没有匹配归档；可清除筛选查看当前员工范围的全部记录。",
            "Không có hồ sơ khớp; xóa bộ lọc để xem mọi bản trong phạm vi nhân viên đã chọn.",
          )}
        </p>
      )}
      {displayedRecords.map((a) => {
        const withdrawal = c.withdrawals.find((w) => w.archiveId === a.id);
        const replaced = records.some((n) => n.supersedes === a.id);
        return (
          <details
            key={a.id}
            className="em-record"
            data-archive-id={a.id}
            tabIndex={-1}
            ref={(element) => {
              if (element) archiveElements.current.set(a.id, element);
              else archiveElements.current.delete(a.id);
            }}
          >
            <summary>
              {t(materialKinds[a.kind][0], materialKinds[a.kind][1])} ·{" "}
              {a.source.name} · {a.employee.id} ·{" "}
              {withdrawal
                ? t("已撤回", "Đã rút")
                : replaced
                  ? t("历史版本", "Bản cũ")
                  : t("当前归档", "Bản hiện tại")}
            </summary>
            <p className="mono">
              {a.id} · {a.at} · HR
            </p>
            <p>
              {t("归档时员工：", "Nhân viên lúc lưu: ")}
              {a.employee.name} · {a.employee.id}
            </p>
            {hr && <p>{a.reason}</p>}
            {hr && (
              <p>
                {a.shareOwn
                  ? t("明确向本人开放", "Đã mở cho chính nhân viên")
                  : t("仅 HR", "Chỉ HR")}
                {a.supersedes && ` · ${t("替代", "Thay thế")} ${a.supersedes}`}
              </p>
            )}
            <pre className="em-source">{a.source.text}</pre>
            <dl>
              {a.evidence.map((e) => (
                <div key={e.field}>
                  <dt>
                    {t(materialFields[e.field][0], materialFields[e.field][1])}{" "}
                    · {t("来源定位", "Vị trí nguồn")} {e.location}
                  </dt>
                  <dd>
                    {e.value} → {a.proposed[e.field]}
                    {hr && (
                      <small>
                        {" "}
                        · {t("归档时主记录", "Bản chính lúc lưu")}:{" "}
                        {previousMaterialValue(a.employee, e.field) || "—"}
                      </small>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
            {withdrawal && (
              <p className="k-error">
                {t("撤回原因", "Lý do rút")}: {withdrawal.reason} ·{" "}
                {withdrawal.at}
              </p>
            )}
            <MaterialArchiveComparison
              archiveId={a.id}
              archives={c.archives}
              withdrawals={c.withdrawals}
              status={c.status}
            />
            <ArchiveOnboardingLinks archiveId={a.id} />
            <ContractDateCheck
              archiveId={a.id}
              archives={c.archives}
              withdrawals={c.withdrawals}
              status={c.status}
              busy={c.busy}
              reference={contractReferences[a.id] ?? ""}
              onReference={(value) =>
                setContractReferences((old) => ({ ...old, [a.id]: value }))
              }
            />
            {hr && !withdrawal && (
              <button
                className="button"
                disabled={c.busy}
                onClick={() => {
                  setWithdrawId(a.id);
                  setWithdrawReason("");
                }}
              >
                {t("撤回这份归档", "Rút bản lưu này")}
              </button>
            )}
          </details>
        );
      })}
      {hr && withdrawId && (
        <div className="em-review">
          <p className="mono">{withdrawId}</p>
          <MaterialWithdrawalCheck
            key={withdrawId}
            selectedId={withdrawId}
            archives={c.archives}
            withdrawals={c.withdrawals}
            status={c.status}
            busy={c.busy}
          />
          <label>
            {t(
              "撤回原因（历史保留，不恢复旧版）",
              "Lý do rút (giữ lịch sử, không khôi phục bản cũ)",
            )}
            <textarea
              value={withdrawReason}
              maxLength={2000}
              onChange={(e) => setWithdrawReason(e.target.value)}
            />
          </label>
          <button
            className="button"
            disabled={!withdrawReason.trim() || c.busy || c.status !== "ready"}
            onClick={async () => {
              if (await c.withdraw(withdrawId, withdrawReason)) {
                setWithdrawId("");
                setWithdrawReason("");
              }
            }}
          >
            {t("确认撤回并保留记录", "Xác nhận rút và giữ lịch sử")}
          </button>
          <button
            className="button"
            disabled={c.busy}
            onClick={() => {
              setWithdrawId("");
              setWithdrawReason("");
            }}
          >
            {t("取消撤回", "Hủy rút")}
          </button>
        </div>
      )}
    </section>
  );
}
