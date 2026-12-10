import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCheck,
  FileSpreadsheet,
  FileText,
  Upload,
  X,
} from "lucide-react";
import { useUnsavedChanges, useWorkspace } from "./context";
import { reviewGroup, type ReviewGroup } from "./presentation";
import { departments, jobs, sampleCsv, scenarioCsv } from "./data";
import { Modal, Badge } from "./ui";
import type { Audit } from "./workflow";
import type { ImportDraft, SavedImport } from "./onboardingRules";
import { resolveRosterReviewTarget } from "./rosterQueueNavigation";
import { csvCell, download } from "./storage";
import {
  importFields,
  readRoster,
  reviewRoster,
  suggestedMapping,
  type ColumnMap,
} from "./importer";

const fieldNames: Record<string, [string, string]> = {
  id: ["工号", "Mã nhân viên"],
  name: ["姓名", "Họ và tên"],
  department: ["部门", "Phòng ban"],
  job: ["岗位", "Chức danh"],
  birth: ["出生日期", "Ngày sinh"],
  joined: ["预计入职日期", "Ngày dự kiến nhận việc"],
};
const errorLabels: Record<string, [string, string]> = {
  missing: ["必填字段缺失", "Thiếu trường bắt buộc"],
  date: ["日期无效或不符合先后关系", "Ngày không hợp lệ hoặc sai thứ tự"],
  dictionary: [
    "部门或岗位不在当前标准对照表",
    "Phòng ban hoặc chức danh chưa có trong từ điển",
  ],
  repeated: ["本文件工号重复", "Mã trùng trong tệp"],
  conflict: ["与现有档案冲突，未覆盖", "Xung đột hồ sơ hiện có; không ghi đè"],
  sameName: ["同名不同工号，需要人工确认", "Trùng tên, khác mã; cần kiểm tra"],
  columns: ["列数不完整", "Thiếu cột"],
};
const groupLabels: Record<ReviewGroup, [string, string]> = {
  valid: ["有效候选", "Hợp lệ"],
  duplicate: ["完全重复", "Trùng hoàn toàn"],
  conflict: ["身份冲突 / 重复工号", "Xung đột / trùng mã"],
  issue: ["缺失 / 格式问题", "Thiếu / sai định dạng"],
};

export default function ImportWizard({ close }: { close: () => void }) {
  const { role, flowReadFailed } = useWorkspace();
  if (role !== "hr" || flowReadFailed !== false) return null;
  return <ImportWizardBody close={close} />;
}
function ImportWizardBody({ close }: { close: () => void }) {
  const {
    t,
    employees,
    act,
    navigate,
    notify,
    flow,
    setFocusedBatch,
    confirmLeave,
    role,
    flowReadFailed,
    rosterReviewTarget,
  } = useWorkspace();
  const consumedTarget = useRef(0);
  const targetHeading = useRef<HTMLDivElement>(null);
  const [targetFocus, setTargetFocus] = useState(0);
  const [targetNotice, setTargetNotice] = useState<
    "" | "opened" | "unavailable"
  >("");
  const [savedId, setSavedId] = useState("");
  const [savedVersion, setSavedVersion] = useState(0);
  const [savedSnapshot, setSavedSnapshot] = useState("");
  const [originalRows, setOriginalRows] = useState<string[][]>([]);
  const [corrections, setCorrections] = useState<Audit[]>([]);
  const [editing, setEditing] = useState<number | null>(null),
    [rowDraft, setRowDraft] = useState<string[]>([]),
    [correctionReason, setCorrectionReason] = useState("");
  const [step, setStep] = useState(0),
    [filename, setFilename] = useState(""),
    [headers, setHeaders] = useState<string[]>([]),
    [rows, setRows] = useState<string[][]>([]),
    [mapping, setMapping] = useState<ColumnMap>({
      id: -1,
      name: -1,
      department: -1,
      job: -1,
      birth: -1,
      joined: -1,
    }),
    [error, setError] = useState(""),
    [count, setCount] = useState(0),
    [busy, setBusy] = useState(false),
    [ack, setAck] = useState(false),
    [groupFilter, setGroupFilter] = useState<ReviewGroup | "all" | "attention">(
      "attention",
    );
  const [outcome, setOutcome] = useState({
    skipped: 0,
    blocked: 0,
    issues: "",
  });
  const draft: ImportDraft = {
    source: filename,
    headers,
    originalRows,
    rows,
    mapping,
    audit: corrections,
    ...(flow.imports?.find((d) => d.id === savedId)?.recruitment
      ? {
          recruitment: flow.imports!.find((d) => d.id === savedId)!.recruitment,
        }
      : {}),
  };
  const draftSnapshot = JSON.stringify(draft);
  const processedLines =
    flow.imports?.find((d) => d.id === savedId)?.processedLines || [];
  const rowDirty =
    editing !== null &&
    (correctionReason.trim() !== "" ||
      rowDraft.some((value, i) => value !== rows[editing]?.[i]));
  const dirty =
    step > 0 && step < 3 && (draftSnapshot !== savedSnapshot || rowDirty);
  useUnsavedChanges(dirty);
  const resume = (record: SavedImport) => {
    setTargetNotice("");
    setSavedId(record.id);
    setSavedVersion(record.version);
    setFilename(record.source);
    setHeaders(record.headers);
    setOriginalRows(record.originalRows);
    setRows(record.rows);
    setMapping(record.mapping);
    setCorrections(record.audit);
    setSavedSnapshot(
      JSON.stringify({
        source: record.source,
        headers: record.headers,
        originalRows: record.originalRows,
        rows: record.rows,
        mapping: record.mapping,
        audit: record.audit,
        ...(record.recruitment ? { recruitment: record.recruitment } : {}),
      }),
    );
    setEditing(null);
    setAck(false);
    setError("");
    setGroupFilter("attention");
    setStep(2);
  };
  useEffect(() => {
    if (!rosterReviewTarget) return;
    if (consumedTarget.current === rosterReviewTarget.request) return;
    consumedTarget.current = rosterReviewTarget.request;
    const record = resolveRosterReviewTarget(
      role,
      flow.imports,
      flowReadFailed !== false,
      rosterReviewTarget,
    );
    if (!record) {
      setTargetNotice("unavailable");
      return;
    }
    resume(record);
    setTargetNotice("opened");
    setTargetFocus(rosterReviewTarget.request);
  }, [rosterReviewTarget, role, flowReadFailed]);
  useEffect(() => {
    if (targetFocus) targetHeading.current?.focus();
  }, [targetFocus]);
  const saveDraft = () => {
    if (editing !== null || !mapped) return null;
    if (savedId && draftSnapshot === savedSnapshot)
      return { id: savedId, version: savedVersion };
    const id = savedId || `IMP-${crypto.randomUUID()}`;
    if (!act({ type: "saveImport", id, version: savedVersion, draft }))
      return null;
    setSavedId(id);
    setSavedVersion(savedVersion + 1);
    setSavedSnapshot(draftSnapshot);
    return { id, version: savedVersion + 1 };
  };
  const discardRow = () =>
    !rowDirty ||
    window.confirm(
      t(
        "此行有未保存修正，确定放弃？",
        "Dòng này có chỉnh sửa chưa lưu. Bỏ thay đổi?",
      ),
    );
  const editRow = (index: number) => {
    if (index === editing || !discardRow()) return;
    setEditing(index);
    setRowDraft([...rows[index]]);
    setCorrectionReason("");
    setAck(false);
  };
  const requestClose = () => {
    if (busy) return;
    if (
      dirty &&
      !window.confirm(
        t(
          "有未保存的名单或修正。可先保存审核进度；确定放弃本次未保存内容并关闭？",
          "Có danh sách hoặc sửa đổi chưa lưu. Có thể lưu tiến độ trước; bỏ nội dung chưa lưu và đóng?",
        ),
      )
    )
      return;
    close();
  };
  const fileInput = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    bodyRef.current?.closest(".modal")?.scrollTo({ top: 0 });
  }, [step]);
  const today = "2026-12-02";
  const reviewed = useMemo(
    () =>
      reviewRoster(rows, mapping, employees, filename, today).filter(
        (r) => !processedLines.includes(r.line),
      ),
    [rows, mapping, employees, filename, today, processedLines],
  );
  const valid = reviewed.filter((x) => !x.error && !x.duplicate),
    errors = reviewed.filter((x) => x.error),
    duplicates = reviewed.filter((x) => x.duplicate && !x.error);
  const mapped =
    importFields.every((f) => mapping[f] >= 0) &&
    new Set(Object.values(mapping)).size === importFields.length;
  const inGroup = (row: (typeof reviewed)[number]) =>
    groupFilter === "all" ||
    (groupFilter === "attention"
      ? !!row.error
      : reviewGroup(row) === groupFilter);
  const issueCsv = () =>
    [
      [
        t("原始行号", "Dòng gốc"),
        t("工号", "Mã"),
        t("姓名", "Họ tên"),
        t("问题", "Vấn đề"),
      ],
      ...errors.map((row) => [
        String(row.line),
        row.employee.id,
        row.employee.name,
        t(...errorLabels[row.error]),
      ]),
    ]
      .map((row) => row.map(csvCell).join(","))
      .join("\r\n");
  const load = (text: string, name: string) => {
    try {
      const parsed = readRoster(text);
      setTargetNotice("");
      setHeaders(parsed.headers);
      setSavedId("");
      setSavedVersion(0);
      setSavedSnapshot("");
      setRows(parsed.rows);
      setOriginalRows(parsed.rows.map((row) => [...row]));
      setCorrections([]);
      setEditing(null);
      setGroupFilter("all");
      setMapping(suggestedMapping(parsed.headers));
      setFilename(name);
      setStep(1);
      setError("");
    } catch {
      setError(
        t(
          "无法解析。请使用带表头的 UTF-8 CSV，不超过 200 人、30 列，检查引号和内容。",
          "Không phân tích được. Dùng CSV UTF-8 có tiêu đề, tối đa 200 người và 30 cột; kiểm tra dấu ngoặc và nội dung.",
        ),
      );
    }
  };
  const readFile = async (file?: File) => {
    if (!file) return;
    if (
      !file.name.toLocaleLowerCase().endsWith(".csv") ||
      file.size > 1024 * 1024
    ) {
      setError(
        t(
          "仅支持不超过 1 MB 的 UTF-8 CSV 文件。Excel 请先另存为 CSV。",
          "Chỉ hỗ trợ CSV UTF-8 tối đa 1 MB. Hãy lưu Excel thành CSV trước.",
        ),
      );
      return;
    }
    setBusy(true);
    try {
      load(await file.text(), file.name);
    } catch {
      setError(t("读取失败，请重新选择文件", "Đọc thất bại, hãy chọn lại tệp"));
    } finally {
      setBusy(false);
    }
  };
  const commit = () => {
    if (
      !(valid.length || duplicates.length) ||
      !ack ||
      busy ||
      editing !== null
    )
      return;
    setBusy(true);
    const additions = valid.map((x) => x.employee);
    const result = {
      skipped: duplicates.length,
      blocked: errors.length,
      issues: issueCsv(),
    };
    const saved = saveDraft();
    if (!saved || !act({ type: "commitImport", ...saved })) {
      setBusy(false);
      return;
    }
    setSavedVersion(saved.version + 1);
    setCount(additions.length);
    setOutcome(result);
    setStep(3);
    setBusy(false);
    notify(
      t(
        "已保存至本浏览器；未发送到外部系统",
        "Đã lưu trong trình duyệt; không gửi đến hệ thống ngoài",
      ),
    );
  };
  const rowEditor = editing !== null && (
    <section className="import-row-editor">
      <div>
        <h3>{t(`修正原始行 ${editing + 2}`, `Sửa dòng gốc ${editing + 2}`)}</h3>
        <p>
          {t(
            "只修改入库候选，原文件不改写。请说明修正依据。",
            "Chỉ sửa dữ liệu dự kiến nhập, không sửa tệp gốc. Nêu căn cứ sửa.",
          )}
        </p>
      </div>
      <div className="editor-fields">
        {importFields.map((f) => (
          <label className="form-field" key={f}>
            {t(...fieldNames[f])}
            <small>
              {t("原值", "Giá trị gốc")}:{" "}
              {originalRows[editing]?.[mapping[f]] || "∅"}
            </small>
            <input
              aria-label={t("修正", "Sửa ") + t(...fieldNames[f])}
              value={rowDraft[mapping[f]] || ""}
              onChange={(e) => {
                const next = [...rowDraft];
                next[mapping[f]] = e.target.value;
                setRowDraft(next);
              }}
            />
            {f === "department" && (
              <small>
                {Object.values(departments)
                  .map((v) => t(...v))
                  .join(" / ")}
              </small>
            )}
            {f === "job" && (
              <small>
                {Object.values(jobs)
                  .map((v) => t(...v))
                  .join(" / ")}
              </small>
            )}
          </label>
        ))}
      </div>
      <label className="form-field">
        {t(
          "修正依据（必填，原文留存）",
          "Căn cứ sửa (bắt buộc, giữ nguyên văn)",
        )}
        <input
          aria-label={t("修正依据", "Căn cứ sửa")}
          value={correctionReason}
          onChange={(e) => setCorrectionReason(e.target.value)}
        />
      </label>
      <div className="case-actions">
        <button
          className="button"
          onClick={() => {
            if (discardRow()) setEditing(null);
          }}
        >
          {t("取消修正", "Hủy sửa")}
        </button>
        <button
          className="button primary"
          disabled={!correctionReason.trim()}
          onClick={() => {
            const audits: Audit[] = importFields
              .filter(
                (f) => rows[editing]?.[mapping[f]] !== rowDraft[mapping[f]],
              )
              .map((f) => ({
                line: editing + 2,
                field: headers[mapping[f]],
                before: rows[editing]?.[mapping[f]] || "",
                after: rowDraft[mapping[f]] || "",
                reason: correctionReason.trim(),
              }));
            setCorrections([...corrections, ...audits]);
            setRows(rows.map((r, i) => (i === editing ? [...rowDraft] : r)));
            setAck(false);
            setEditing(null);
          }}
        >
          {t("保存修正并重新校验", "Lưu sửa và kiểm tra lại")}
        </button>
      </div>
    </section>
  );
  return (
    <Modal
      title={
        draft.recruitment
          ? t(
              "招聘交接 → 原名单审核",
              "Chuyển tuyển dụng → Kiểm tra danh sách gốc",
            )
          : t(
              "越语名单 → 双语员工档案",
              "Danh sách tiếng Việt → Hồ sơ song ngữ",
            )
      }
      close={requestClose}
      wide
      className="import-modal"
    >
      <div className="import-body" ref={bodyRef}>
        {draft.recruitment && (
          <div className="callout" role="status">
            <div>
              <strong>BGOne · {draft.recruitment[0].candidateId} · R2</strong>
              <p>
                {draft.recruitment.map((r, i) => (
                  <span key={i}>
                    {i ? " → " : ""}V{r.jobVersion}/T{r.transcriptRevision}/E
                    {r.evaluationId}/D{r.decisionSequence}
                  </span>
                ))}
              </p>
              <p>
                {t(
                  "招聘交接，非明远名单；仅合成资料。同一演练存储，不代表多公司权限隔离。修正保留原值与来源，创建前再次核对当前拟录用依据。",
                  "Chuyển từ tuyển dụng BGOne, không phải danh sách Minh Viễn; chỉ dữ liệu giả lập. Chung bộ nhớ diễn tập, không phải phân quyền đa công ty. Giữ giá trị gốc; kiểm tra lại quyết định trước khi tạo.",
                )}
              </p>
              <button
                className="button"
                onClick={() => {
                  if (confirmLeave()) {
                    close();
                    navigate("recruitment");
                  }
                }}
              >
                {t("回招聘核对交接", "Về tuyển dụng kiểm tra")}
              </button>
            </div>
          </div>
        )}
        {targetNotice && (
          <p role="status" className="rq-target-note">
            {t(
              targetNotice === "opened"
                ? "已定位所选原保存记录。仅续读审核候选，未新增员工或处理行；保存与入库仍须人工确认。"
                : "所选记录版本已变化、已全部处理或不可用，未自动打开其他记录；可在原入口手动核对。",
              targetNotice === "opened"
                ? "Đã định vị đợt đã lưu. Chỉ đọc tiếp dữ liệu chờ, chưa thêm nhân viên hay xử lý dòng; lưu và nhập vẫn cần xác nhận thủ công."
                : "Phiên bản đã đổi, đã xử lý hết hoặc không khả dụng; không tự mở đợt khác. Có thể kiểm tra thủ công tại lối vào cũ.",
            )}
          </p>
        )}
        <div className="import-steps">
          {[
            [
              draft.recruitment
                ? t("接收交接", "Nhận chuyển")
                : t("上传名单", "Tải danh sách"),
            ],
            [
              draft.recruitment
                ? t("人工映射", "Ánh xạ thủ công")
                : t("字段映射", "Ánh xạ cột"),
            ],
            [t("核对数据", "Kiểm tra dữ liệu")],
            [t("入库结果", "Kết quả")],
          ].map(([label], i) => (
            <div
              className={step === i ? "active" : step > i ? "complete" : ""}
              key={i}
            >
              <span>{step > i ? <Check size={14} /> : i + 1}</span>
              <strong>{label}</strong>
              {i < 3 && <i />}
            </div>
          ))}
        </div>
        {step === 0 && (
          <>
            {!!flow.imports?.length && (
              <section className="saved-imports">
                <h3>
                  {t(
                    "本浏览器已保存的审核记录",
                    "Đợt kiểm tra đã lưu trong trình duyệt",
                  )}
                </h3>
                <p className="inline-disclaimer">
                  {t(
                    "仅本浏览器；无跨设备或账号同步。已处理行锁定，不重复新增。",
                    "Chỉ trình duyệt này; không đồng bộ tài khoản hay thiết bị. Khóa dòng đã xử lý, không thêm lại.",
                  )}
                </p>
                {flow.imports.map((record) => (
                  <button
                    key={record.id}
                    className="saved-import-row"
                    onClick={() => resume(record)}
                  >
                    <strong>{record.source}</strong>
                    <span>
                      {record.id} · v{record.version}
                    </span>
                    <span>
                      {t(
                        `已处理 ${record.processedLines.length} / ${record.rows.length} · 待处理 ${record.rows.length - record.processedLines.length}`,
                        `Đã xử lý ${record.processedLines.length} / ${record.rows.length} · Còn ${record.rows.length - record.processedLines.length}`,
                      )}{" "}
                      ·{" "}
                      {record.batchId ||
                        t("尚未创建入职批次", "Chưa tạo đợt tiếp nhận")}
                    </span>
                  </button>
                ))}
              </section>
            )}
            <div
              className="upload-zone"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void readFile(e.dataTransfer.files[0]);
              }}
            >
              <span className="upload-symbol">
                <Upload size={28} />
              </span>
              <h3>
                {t(
                  "把越语花名册，变成可用的档案。",
                  "Biến danh sách tiếng Việt thành hồ sơ hữu ích.",
                )}
              </h3>
              <p>
                {t(
                  "拖入文件，或选择本地 CSV",
                  "Kéo tệp vào hoặc chọn CSV từ máy",
                )}
              </p>
              <button
                className="button primary"
                disabled={busy}
                onClick={() => fileInput.current?.click()}
              >
                <Upload size={16} />
                {busy
                  ? t("读取中…", "Đang đọc…")
                  : t("选择 CSV 文件", "Chọn tệp CSV")}
              </button>
              <input
                ref={fileInput}
                type="file"
                accept=".csv,text/csv"
                hidden
                onChange={(e) => void readFile(e.target.files?.[0])}
              />
              <small>
                {t(
                  "UTF-8 CSV · 最多 200 人 · 1 MB · 仅在本浏览器处理",
                  "CSV UTF-8 · Tối đa 200 người · 1 MB · Chỉ xử lý tại trình duyệt",
                )}
              </small>
            </div>
            <div className="import-helpers">
              <button
                onClick={() => load(scenarioCsv, "Nhan_vien_12_dong_demo.csv")}
              >
                <FileSpreadsheet size={24} />
                <div>
                  <strong>
                    {t(
                      "完整业务演练：12 行越语名单",
                      "Diễn tập đầy đủ: 12 dòng tiếng Việt",
                    )}
                  </strong>
                  <span>
                    {t(
                      "8 条可新增、1 条重复、3 条待修正；全部为合成人员",
                      "8 thêm mới, 1 trùng, 3 cần sửa; toàn bộ giả lập",
                    )}
                  </span>
                </div>
                <ArrowRight size={17} />
              </button>
              <button onClick={() => load(sampleCsv, "Nhan_vien_moi_demo.csv")}>
                <SparkleFile />
                <div>
                  <strong>{t("先用示例体验", "Thử với dữ liệu mẫu")}</strong>
                  <span>
                    {t(
                      "2 名新员工，走完整个导入流程",
                      "2 nhân viên mới, thử toàn bộ quy trình",
                    )}
                  </span>
                </div>
                <ArrowRight size={17} />
              </button>
              <button onClick={() => download("Mau_nhan_vien.csv", sampleCsv)}>
                <ArrowDownToLine size={22} />
                <div>
                  <strong>{t("下载标准模板", "Tải mẫu chuẩn")}</strong>
                  <span>
                    {t(
                      "含越语表头与部门岗位示例",
                      "Có tiêu đề và dữ liệu mẫu tiếng Việt",
                    )}
                  </span>
                </div>
                <ArrowDownToLine size={17} />
              </button>
            </div>
            <div className="info-strip">
              <AlertCircle size={18} />
              <p>
                {t(
                  "此原型不支持 Excel/PDF/扫描件解析，不提供实时机器翻译。部门岗位使用经明确列出的双语对照。请勿上传真实个人资料。",
                  "Nguyên mẫu chưa phân tích Excel/PDF/ảnh, chưa dịch máy trực tiếp. Phòng ban và chức danh dùng từ điển cố định. Không tải dữ liệu cá nhân thật.",
                )}
              </p>
            </div>
          </>
        )}
        {step === 1 && (
          <>
            <div className="import-file">
              <FileSpreadsheet size={20} />
              <span>
                <strong>{filename}</strong>
                <small>
                  {t(
                    `${rows.length} 行待核对 · 原文件不被修改`,
                    `${rows.length} dòng cần kiểm tra · Không sửa tệp gốc`,
                  )}
                </small>
              </span>
              <Badge tone="blue">Tiếng Việt → 中文</Badge>
            </div>
            <div className="mapping-head">
              <h3>{t("确认每一列代表什么", "Xác nhận ý nghĩa từng cột")}</h3>
              <p>
                {t(
                  "只做建议，不自动写入档案。每个标准字段应对应不同的原始列。",
                  "Chỉ đề xuất, chưa ghi vào hồ sơ. Mỗi trường chuẩn phải tương ứng với một cột gốc khác nhau.",
                )}
              </p>
            </div>
            <div className="mapping-table">
              <div className="mapping-table-head">
                <span>{t("标准字段", "Trường chuẩn")}</span>
                <span>{t("原表中的列", "Cột trong tệp")}</span>
                <span>{t("第一行样例", "Ví dụ dòng đầu")}</span>
              </div>
              {importFields.map((f) => (
                <div className="mapping-row" key={f}>
                  <strong>
                    {t(...fieldNames[f])}
                    <span className="required">*</span>
                  </strong>
                  <select
                    disabled={!!savedId}
                    value={mapping[f]}
                    onChange={(e) =>
                      setMapping((old) => ({
                        ...old,
                        [f]: Number(e.target.value),
                      }))
                    }
                    aria-label={
                      t("映射字段：", "Ánh xạ: ") + t(...fieldNames[f])
                    }
                  >
                    <option value={-1}>
                      {t("请选择原始列", "Chọn cột gốc")}
                    </option>
                    {headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h}
                      </option>
                    ))}
                  </select>
                  <span className="mapping-sample">
                    {rows[0]?.[mapping[f]] || "—"}
                  </span>
                </div>
              ))}
            </div>
            <div className="mapping-dictionary">
              <strong>
                {t("当前支持的部门对照", "Phòng ban hiện hỗ trợ")}
              </strong>
              <p>
                {Object.values(departments)
                  .map((names) => names.join(" / "))
                  .join(" · ")}
              </p>
              <strong>
                {t("当前支持的岗位对照", "Chức danh hiện hỗ trợ")}
              </strong>
              <p>
                {Object.values(jobs)
                  .map((names) => names.join(" / "))
                  .join(" · ")}
              </p>
              <small>
                {t(
                  "日期格式：YYYY-MM-DD。其他部门岗位需先完善标准对照，本原型不会擅自翻译或归类。",
                  "Định dạng ngày: YYYY-MM-DD. Cần bổ sung từ điển cho phòng ban/chức danh khác; demo không tự dịch hoặc phân loại.",
                )}
              </small>
            </div>
          </>
        )}
        {step === 2 && (
          <>
            {savedId && (
              <div
                className="flow-alert rq-review-target"
                ref={targetHeading}
                tabIndex={-1}
              >
                {savedId} · v{savedVersion} ·{" "}
                {t(
                  `已处理并锁定 ${processedLines.length} 行`,
                  `Đã xử lý và khóa ${processedLines.length} dòng`,
                )}
                <p>
                  {t(
                    "续办新增回到同一入职批次；人数范围增加会使原准备审批及材料核对失效，需重新确认。",
                    "Thêm người vào cùng đợt; tăng phạm vi làm mất hiệu lực phê duyệt chuẩn bị và kiểm tra hồ sơ, cần xác nhận lại.",
                  )}
                </p>
              </div>
            )}
            {processedLines.length > 0 && (
              <details className="saved-imports">
                <summary>
                  {t(
                    "查看已处理行原始单元格（只读）",
                    "Xem ô gốc đã xử lý (chỉ đọc)",
                  )}
                </summary>
                {processedLines.map((line) => (
                  <p key={line} className="saved-source-row">
                    {line} · {originalRows[line - 2]?.join(" | ")}
                  </p>
                ))}
              </details>
            )}
            <div className="import-source-bar">
              <FileText size={18} />
              <div>
                <strong>{filename}</strong>
                <p>
                  {draft.recruitment
                    ? t(
                        "HR 人工交接来源 · 非 CSV 上传 · 原值与招聘版本指针保留",
                        "Nguồn chuyển thủ công từ HR · Không tải CSV · Giữ giá trị gốc và phiên bản tuyển dụng",
                      )
                    : t(
                        "CSV 来源摘要 · 原件二进制未存档 · 原值不被修正覆盖",
                        "Nguồn CSV · Chưa lưu tệp nhị phân · Không ghi đè giá trị gốc",
                      )}
                </p>
              </div>
            </div>
            <div
              className="review-group-tabs"
              aria-label={t("审核结果分类", "Phân loại kết quả")}
            >
              <button
                className={groupFilter === "attention" ? "active" : ""}
                onClick={() => setGroupFilter("attention")}
                aria-pressed={groupFilter === "attention"}
              >
                {t("优先核实", "Cần xác minh")}
                <strong>{errors.length}</strong>
              </button>
              <button
                className={groupFilter === "all" ? "active" : ""}
                onClick={() => setGroupFilter("all")}
                aria-pressed={groupFilter === "all"}
              >
                {t("全部", "Tất cả")}
                <strong>{reviewed.length}</strong>
              </button>
              {(["valid", "duplicate", "conflict", "issue"] as const).map(
                (key) => (
                  <button
                    key={key}
                    className={groupFilter === key ? "active" : ""}
                    aria-pressed={groupFilter === key}
                    onClick={() => setGroupFilter(key)}
                  >
                    {t(...groupLabels[key])}
                    <strong>
                      {
                        reviewed.filter((row) => reviewGroup(row) === key)
                          .length
                      }
                    </strong>
                  </button>
                ),
              )}
            </div>
            <div className="review-head">
              <h3>
                {t("选择一行，对照原值修正", "Chọn dòng để đối chiếu và sửa")}
              </h3>
              <button
                className="button"
                disabled={!errors.length}
                onClick={() => download("import_errors.csv", issueCsv())}
              >
                <ArrowDownToLine size={16} />
                {t("下载问题清单", "Tải danh sách lỗi")}
              </button>
            </div>
            <details className="review-rule-note">
              <summary>
                {t("字段规则与来源说明", "Quy tắc trường & nguồn")}
              </summary>
              <p>
                {t(
                  "以下为固定字段规则检查，不是 AI 提取或核验。姓名保留越语原值；部门与岗位使用固定双语映射。日期须为有效日期且符合先后关系。问题行请联系名单提供人核实，不自动补造。点击一行查看原单元格和拟写入值。",
                  "Kiểm tra theo quy tắc cố định, không phải AI trích xuất hay xác minh. Giữ nguyên tên tiếng Việt; phòng ban, chức danh dùng từ điển song ngữ. Ngày phải hợp lệ và đúng thứ tự. Xác minh dòng lỗi với người cung cấp, không tự bổ sung. Chọn dòng để xem ô gốc và giá trị dự kiến.",
                )}
              </p>
            </details>
            <div className="import-review-layout">
              <div
                className="review-candidates"
                aria-label={t("候选记录队列", "Hàng đợi bản ghi")}
              >
                {reviewed.filter(inGroup).map((row) => (
                  <button
                    key={row.line}
                    className={`review-candidate ${editing === row.line - 2 ? "selected" : ""}`}
                    aria-pressed={editing === row.line - 2}
                    onClick={() => editRow(row.line - 2)}
                  >
                    <small>
                      {t("原始行", "Dòng gốc")} {row.line} ·{" "}
                      {row.employee.id || t("工号待补", "Thiếu mã")}
                    </small>
                    <strong>
                      {row.employee.name || t("姓名待补", "Thiếu họ tên")}
                    </strong>
                    <span className={row.error ? "error-label" : "muted"}>
                      {row.error
                        ? t(...errorLabels[row.error])
                        : row.duplicate
                          ? t("完全重复，跳过", "Trùng hoàn toàn, bỏ qua")
                          : t("可新增", "Có thể thêm")}
                    </span>
                    <span>
                      {t("预计入职", "Dự kiến nhận việc")}:{" "}
                      {row.employee.joined || t("待补", "Cần bổ sung")}
                    </span>
                    <span className="candidate-original">
                      {t("原始姓名", "Tên gốc")}:{" "}
                      {originalRows[row.line - 2]?.[mapping.name] || "—"}
                    </span>
                    <span className="text-link">
                      {t("核对 / 修正", "Kiểm tra / Sửa")}
                      <ArrowRight size={14} />
                    </span>
                  </button>
                ))}
                {!reviewed.some(inGroup) && (
                  <p className="empty">
                    {t(
                      "此分类无记录。可切换到全部核对，确认前仍显示完整新增 / 跳过 / 未入库范围。",
                      "Không có bản ghi. Chuyển sang tất cả; trước xác nhận vẫn hiển thị đầy đủ số thêm / bỏ qua / chưa nhập.",
                    )}
                  </p>
                )}
              </div>
              <div className="review-editor-pane">
                {rowEditor || (
                  <div className="review-placeholder">
                    <FileSpreadsheet size={28} />
                    <h3>
                      {t("从左侧选择记录", "Chọn bản ghi trong danh sách")}
                    </h3>
                    <p>
                      {t(
                        "逐字段比较原值与拟写入值。修正需说明依据，不覆盖原文件。",
                        "Đối chiếu từng trường gốc và dự kiến nhập. Nêu căn cứ sửa, không ghi đè tệp gốc.",
                      )}
                    </p>
                  </div>
                )}
              </div>
            </div>
            <label className="import-ack">
              <input
                type="checkbox"
                checked={ack}
                onChange={(event) => setAck(event.target.checked)}
              />
              <span>
                {t(
                  `本次新增 ${valid.length} 人；跳过 ${duplicates.length} 条重复；${errors.length} 条问题不入库。现有档案不覆盖。`,
                  `Thêm ${valid.length} người; bỏ qua ${duplicates.length} dòng trùng; chưa nhập ${errors.length} dòng lỗi. Không ghi đè hồ sơ.`,
                )}
              </span>
            </label>
            <p className="inline-disclaimer">
              {t(
                "保存审核进度后可在同浏览器刷新续办；未保存输入仍会丢失。确认新增会同时保存剩余问题行，不覆盖现有档案；无跨设备同步。",
                "Lưu tiến độ để tiếp tục sau khi tải lại trong cùng trình duyệt; nội dung chưa lưu vẫn mất. Xác nhận thêm cũng lưu dòng lỗi, không ghi đè hồ sơ; không đồng bộ thiết bị.",
              )}
            </p>
          </>
        )}
        {step === 3 && (
          <div className="import-success">
            <span>
              <CheckCheck size={34} />
            </span>
            <span className="eyebrow">SAME DATA. TWO LANGUAGES.</span>
            <h2>
              {t(
                `${count} 人已建立待入职档案`,
                `Đã tạo ${count} hồ sơ dự kiến nhận việc`,
              )}
            </h2>
            <p className="import-result-counts">
              {t(
                `新增 ${count} · 跳过重复 ${outcome.skipped} · 未入库问题 ${outcome.blocked}`,
                `Thêm ${count} · Bỏ qua trùng ${outcome.skipped} · Lỗi chưa nhập ${outcome.blocked}`,
              )}
            </p>
            {outcome.blocked > 0 && (
              <div className="flow-alert">
                <p>
                  {t(
                    "仅有效子集已写入。问题行已保存到本浏览器审核记录，可在同一记录继续修正；不代表全部成功或云端保存。",
                    "Chỉ nhập phần hợp lệ. Dòng lỗi đã lưu trong đợt kiểm tra của trình duyệt để sửa tiếp; không phải toàn bộ thành công hay lưu trên đám mây.",
                  )}
                </p>
                <button
                  className="button"
                  onClick={() =>
                    download("import_unresolved.csv", outcome.issues)
                  }
                >
                  {t("下载未入库问题清单", "Tải lỗi chưa nhập")}
                </button>
              </div>
            )}
            {savedId && (
              <button
                className="button"
                onClick={() => {
                  const record = flow.imports?.find((d) => d.id === savedId);
                  if (record) resume(record);
                }}
              >
                {t("返回同一审核记录", "Trở lại cùng đợt kiểm tra")}
              </button>
            )}
            <p>
              {t(
                "中国管理层与越南 HR 看到的是同一份数据。可在员工页切换语言、查看来源和导出名单。",
                "Quản lý Trung Quốc và HR Việt Nam xem cùng dữ liệu. Đổi ngôn ngữ, xem nguồn và xuất danh sách tại trang nhân viên.",
              )}
            </p>
            <Badge tone="amber">
              {t(
                "仅本地演示 · 不是正式档案系统",
                "Chỉ demo cục bộ · Không phải hệ thống hồ sơ chính thức",
              )}
            </Badge>
            <button
              className="button primary"
              disabled={!flow.imports?.find((d) => d.id === savedId)?.batchId}
              onClick={() => {
                if (!confirmLeave()) return;
                const batchId = flow.imports?.find(
                  (d) => d.id === savedId,
                )?.batchId;
                if (batchId) setFocusedBatch(batchId);
                close();
                navigate("onboarding");
              }}
            >
              {t("进入入职批次，继续准备", "Mở đợt để tiếp tục chuẩn bị")}
              <ArrowRight size={17} />
            </button>
          </div>
        )}
        {error && (
          <div className="error-banner" role="alert">
            <AlertCircle size={18} />
            {error}
          </div>
        )}
        {step > 0 && step < 3 && (
          <div className="modal-actions import-footer">
            <button
              className="button"
              disabled={busy}
              onClick={() => {
                if (!discardRow()) return;
                setEditing(null);
                setStep(step - 1);
                setAck(false);
              }}
            >
              <ArrowLeft size={16} />
              {t("上一步", "Quay lại")}
            </button>
            <span className="small muted">
              {t("确认前不会写入员工档案", "Chưa ghi hồ sơ trước khi xác nhận")}
            </span>
            {step === 2 && (
              <button
                className="button"
                disabled={busy || editing !== null}
                onClick={() => {
                  if (saveDraft())
                    notify(
                      t(
                        "审核进度已保存到本浏览器",
                        "Đã lưu tiến độ trong trình duyệt",
                      ),
                    );
                }}
              >
                {t("保存审核进度", "Lưu tiến độ kiểm tra")}
              </button>
            )}
            {step === 1 ? (
              <button
                className="button primary"
                disabled={!mapped}
                onClick={() => {
                  setStep(2);
                  setGroupFilter(errors.length ? "attention" : "all");
                  setAck(false);
                }}
              >
                {t("开始核对", "Bắt đầu kiểm tra")}
                <ArrowRight size={16} />
              </button>
            ) : (
              <button
                className="button primary"
                disabled={
                  !(valid.length || duplicates.length) ||
                  !ack ||
                  busy ||
                  editing !== null
                }
                onClick={commit}
              >
                <Check size={16} />
                {t(
                  `确认新增 ${valid.length} 人`,
                  `Xác nhận thêm ${valid.length} người`,
                )}
              </button>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
function SparkleFile() {
  return <FileText size={24} />;
}
