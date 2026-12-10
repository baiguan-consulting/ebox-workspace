import { useState } from "react";
import {
  ArrowRight,
  Check,
  ClipboardList,
  FileText,
  Handshake,
  MessageSquare,
  ShieldAlert,
  Upload,
  Users,
} from "lucide-react";
import { usePageMemory, useUnsavedChanges, useWorkspace } from "./context";
import { handoverTarget, vendorProgress } from "./presentation";
import { Badge, Empty, Modal, Status } from "./ui";
import { roles, canHandle, type Batch, type HandoverItem } from "./workflow";
import { batchCounts, batchBlockers } from "./onboardingRules";
import { BatchMaterials } from "./BatchMaterials";
import { BatchArchiveReview } from "./MaterialReviewBridge";
import { EmployeeDates } from "./EmployeeDates";
import { TaskKnowledge } from "./TaskKnowledge";

export function EventLog({ refId }: { refId: string }) {
  const { flow, t } = useWorkspace();
  const events = flow.events
    .filter((e) => e.ref === refId)
    .slice()
    .reverse();
  return (
    <div className="flow-history">
      <h3>{t("办理轨迹", "Lịch sử xử lý")}</h3>
      {!events.length && (
        <p className="muted">
          {t(
            "尚无新办理记录，以下业务信息为预置演示资料。",
            "Chưa có xử lý mới; dữ liệu ban đầu là mẫu.",
          )}
        </p>
      )}
      {events.map((e, i) => (
        <article key={i}>
          <span className="history-dot" />
          <div>
            <strong>{t(e.zh, e.vi)}</strong>
            {e.note && <p className="raw-note">{e.note}</p>}
            <small>
              {e.actor} ·{" "}
              {new Date(e.at).toLocaleString(undefined, {
                timeZone: "Asia/Ho_Chi_Minh",
                hour12: false,
              })}{" "}
              · {t("越南时间", "Giờ Việt Nam")}
            </small>
          </div>
        </article>
      ))}
    </div>
  );
}

function MessageBox({ refId }: { refId: string }) {
  const { t, act } = useWorkspace();
  const [note, setNote] = useState("");
  useUnsavedChanges(!!note.trim());
  return (
    <div className="message-box">
      <label className="form-field">
        {t(
          "追问 / 补充说明（原文保留，不自动翻译）",
          "Hỏi / bổ sung (giữ nguyên văn, không tự dịch)",
        )}
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t(
            "说明具体问题、承诺或需要补的材料",
            "Nêu câu hỏi, cam kết hoặc hồ sơ cần bổ sung",
          )}
        />
      </label>
      <button
        className="button"
        disabled={!note.trim()}
        onClick={() => {
          if (act({ type: "message", ref: refId, note })) setNote("");
        }}
      >
        <MessageSquare size={16} />
        {t("记录留言", "Lưu trao đổi")}
      </button>
    </div>
  );
}

function PageTitle({
  kicker,
  title,
  description,
  children,
}: {
  kicker: string;
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  return (
    <header className="workbench-title">
      <div>
        <span className="eyebrow">{kicker}</span>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {children && <div className="workbench-title-actions">{children}</div>}
    </header>
  );
}

export { RoleHome } from "./RoleWorkbench";

export function Onboarding() {
  const {
    t,
    flow,
    tasks,
    role,
    setImportOpen,
    focusedBatch,
    setFocusedBatch,
    confirmLeave,
  } = useWorkspace();
  const batch =
    flow.batches.find((b) => b.id === focusedBatch) || flow.batches.at(-1);
  return (
    <>
      <PageTitle
        kicker={t("人员 / 入职批次", "NHÂN SỰ / ĐỢT TIẾP NHẬN")}
        title={t("入职批次", "Đợt tiếp nhận")}
        description={t(
          "准备、审批和实际到岗分开记录；导入后不会自动成为在职员工。",
          "Tách riêng chuẩn bị, phê duyệt và nhận việc; nhập danh sách không tự chuyển sang đang làm việc.",
        )}
      >
        {role === "hr" && (
          <button
            className="button primary"
            onClick={() => setImportOpen(true)}
          >
            <Upload size={16} />
            {t("导入新批次", "Nhập đợt mới")}
          </button>
        )}
      </PageTitle>
      <div className="batch-tabs">
        {flow.batches.map((b) => (
          <button
            key={b.id}
            className={batch?.id === b.id ? "active" : ""}
            onClick={() => {
              if (b.id !== batch?.id && confirmLeave()) setFocusedBatch(b.id);
            }}
          >
            <strong>{b.id}</strong>
            <small>
              {b.employeeIds.length} {t("人", "người")}
            </small>
            <Status
              status={
                tasks.find((task) => task.id === b.taskId)?.status || "progress"
              }
            />
          </button>
        ))}
      </div>
      {batch &&
        flow.imports?.some((d) => d.batchId === batch.id && d.recruitment) && (
          <div className="callout">
            <div>
              <strong>{batch.source}</strong>
              <p>
                {t(
                  "本批来自 BGOne 招聘交接，不属于原明远样例。共用本地演练存储及原 B2 规则，不代表多公司授权隔离；拟录用不等于实际到岗。",
                  "Đợt này từ tuyển dụng BGOne, không thuộc mẫu Minh Viễn. Chung bộ nhớ diễn tập và quy tắc B2, không phải cách ly quyền đa công ty; dự định tuyển không phải đã nhận việc.",
                )}
              </p>
            </div>
          </div>
        )}
      {batch ? (
        <BatchDetail key={`${batch.id}-${role}`} batch={batch} />
      ) : (
        <Empty>
          {t(
            "尚无入职批次。请切换 HR 导入越语名单。",
            "Chưa có đợt tiếp nhận. Chuyển sang HR để nhập danh sách.",
          )}
          <span className="inline-disclaimer">
            {t(
              "如需切换体验身份，请从顶部姓名菜单进入。",
              "Để đổi vai trò trải nghiệm, mở menu tên ở đầu trang.",
            )}
          </span>
        </Empty>
      )}
    </>
  );
}

function BatchDetail({ batch }: { batch: Batch }) {
  const {
    pageMemory,
    t,
    flow,
    tasks,
    employees,
    role,
    act,
    setDetail,
    navigate,
    confirmLeave,
  } = useWorkspace();
  const task = tasks.find((task) => task.id === batch.taskId)!;
  const recruitmentImport = flow.imports?.find(
    (d) => d.batchId === batch.id && d.recruitment,
  );
  const handler = canHandle(role, task);
  const editable =
    handler &&
    ["progress", "returned"].includes(task.status) &&
    task.approvalDecision !== "approved";
  const [draft, setDraft] = useState<Record<string, string>>({});
  const hasUnsaved = batch.preparation.some(
    (p) => draft[p.id] !== undefined && draft[p.id] !== p.evidence,
  );
  const [reason, setReason] = useState("");
  const [decision, setDecision] = useState<null | {
    returned: boolean;
    version: number;
  }>(null);
  const [arrival, setArrival] = useState<string | null>(null);
  const [arrivalStatus, setArrivalStatus] = useState<
    "arrived" | "delayed" | "cancelled" | "plan"
  >("arrived");
  const [date, setDate] = useState("2026-12-02"),
    [note, setNote] = useState("");
  const [expectedDate, setExpectedDate] = useState("");
  const [arrivalRevision, setArrivalRevision] = useState(0);
  const [decisionResult, setDecisionResult] = useState("");
  useUnsavedChanges(
    hasUnsaved || (decision !== null && !!reason.trim()) || arrival !== null,
  );
  const closeArrival = () => {
    if (
      window.confirm(
        t("结果尚未提交，确定放弃？", "Kết quả chưa gửi. Bỏ thay đổi?"),
      )
    )
      setArrival(null);
  };
  const closeDecision = () => {
    if (
      reason.trim() &&
      !window.confirm(
        t(
          "退回原因尚未提交，确定放弃？",
          "Lý do trả lại chưa gửi. Bỏ nội dung?",
        ),
      )
    )
      return;
    setDecision(null);
  };
  const { arrived, delayed, cancelled, unresolved } = batchCounts(batch);
  const blockers = batchBlockers(batch, flow);
  const approved =
    task.approvalDecision === "approved" &&
    task.decisionVersion === task.version;
  return (
    <>
      <button
        className="text-link back-to-queue"
        onClick={() => navigate("home")}
      >
        {t("返回工作台队列", "Quay lại hàng đợi")}
      </button>
      {decisionResult && (
        <div className="flow-alert" role="status">
          {decisionResult}
        </div>
      )}
      <div className="case-head">
        <div>
          <span className="mono">
            {batch.id} / {task.id} · v{task.version}
          </span>
          <h2>{t(task.zh, task.vi)}</h2>
          <p>
            {task.owner} · {t("批次办理期限", "Hạn xử lý đợt")} {task.due}
          </p>
        </div>
        <Status status={task.status} />
      </div>
      {role === "manager" && task.status === "approval" && (
        <section className="approval-purpose">
          <span className="eyebrow">
            {t("这次需要决定", "NỘI DUNG CẦN QUYẾT ĐỊNH")}
          </span>
          <h2>
            {t(
              "是否批准当前入职准备安排",
              "Có phê duyệt kế hoạch chuẩn bị hiện tại?",
            )}
          </h2>
          <p>
            {t(
              `核对以下三项依据后处理 v${task.version}。批准不代表人员到岗、材料齐备或批次办结。`,
              `Kiểm tra ba mục căn cứ trước khi quyết định v${task.version}. Phê duyệt không xác nhận đã nhận việc, đủ hồ sơ hay hoàn tất đợt.`,
            )}
          </p>
        </section>
      )}
      <div className="flow-steps">
        {[
          t("名单入库", "Nhập hồ sơ"),
          t("准备安排", "Chuẩn bị"),
          t("管理层确认", "Quản lý duyệt"),
          t("人员结果明确", "Kết quả từng người"),
        ].map((label, i) => (
          <div
            key={i}
            className={
              i === 0 ||
              (i === 1 && batch.preparation.every((p) => p.evidence)) ||
              (i === 2 && approved) ||
              (i === 3 && unresolved === 0)
                ? "complete"
                : ""
            }
          >
            <span>{i + 1}</span>
            {label}
          </div>
        ))}
      </div>
      <div className="case-layout">
        <div className="case-main">
          <section className="work-card case-section">
            <div className="work-section-heading">
              <h2>{t("准备依据", "Căn cứ chuẩn bị")}</h2>
              <span>
                {t(
                  "至少写清责任人、时间和安排",
                  "Nêu người, thời gian và kế hoạch",
                )}
              </span>
            </div>
            {task.status === "returned" && (
              <div className="flow-alert">
                {t(
                  "已退回，请根据原文原因补充后重新提交。",
                  "Đã trả lại. Bổ sung theo lý do gốc rồi gửi lại.",
                )}
                <p>{task.history.at(-1)}</p>
              </div>
            )}
            {batch.preparation.map((p) => (
              <div className="preparation-row" key={p.id}>
                <label className="form-field">
                  <strong>{t(p.zh, p.vi)}</strong>
                  {editable ? (
                    <textarea
                      aria-label={t(p.zh, p.vi)}
                      value={draft[p.id] ?? p.evidence}
                      onChange={(e) =>
                        setDraft({ ...draft, [p.id]: e.target.value })
                      }
                      placeholder={t(
                        "填写具体安排，至少 6 个字符；保存后才可提交",
                        "Nhập kế hoạch cụ thể, tối thiểu 6 ký tự; lưu trước khi gửi",
                      )}
                    />
                  ) : (
                    <p className="raw-note">
                      {p.evidence || t("尚未提供", "Chưa cung cấp")}
                    </p>
                  )}
                </label>
                {editable && (
                  <button
                    className="button"
                    disabled={
                      (draft[p.id] ?? p.evidence).trim().length < 6 ||
                      (draft[p.id] ?? p.evidence) === p.evidence
                    }
                    onClick={() =>
                      act({
                        type: "prepare",
                        batchId: batch.id,
                        itemId: p.id,
                        evidence: draft[p.id] ?? p.evidence,
                        version: task.version,
                      })
                    }
                  >
                    {t("保存安排", "Lưu kế hoạch")}
                  </button>
                )}
              </div>
            ))}
            {editable && (
              <div className="case-actions">
                <button
                  className="button primary"
                  disabled={
                    hasUnsaved ||
                    !batch.preparation.every(
                      (p) => p.evidence.trim().length >= 6,
                    )
                  }
                  onClick={() =>
                    act({
                      type: "submit",
                      batchId: batch.id,
                      version: task.version,
                    })
                  }
                >
                  {t(
                    task.status === "returned"
                      ? "补充后重新提交"
                      : "提交准备审批",
                    task.status === "returned"
                      ? "Gửi lại sau bổ sung"
                      : "Gửi duyệt kế hoạch",
                  )}
                  <ArrowRight size={16} />
                </button>
                {hasUnsaved && (
                  <small>
                    {t(
                      "有未保存的安排，请逐项保存后提交。",
                      "Có kế hoạch chưa lưu; hãy lưu từng mục trước khi gửi.",
                    )}
                  </small>
                )}
              </div>
            )}
            {role === "manager" && task.status === "approval" && (
              <div className="case-actions approval-actions">
                <button
                  className="button"
                  onClick={() => {
                    setReason("");
                    setDecision({ returned: true, version: task.version });
                  }}
                >
                  {t("退回补充", "Trả lại bổ sung")}
                </button>
                <button
                  className="button primary"
                  onClick={() =>
                    setDecision({ returned: false, version: task.version })
                  }
                >
                  {t("批准当前准备版本", "Duyệt phiên bản chuẩn bị này")}
                </button>
              </div>
            )}
            <p className="inline-disclaimer">
              {t(
                "以上为人工填写原文；无自动翻译。预置示例提供双语说明。审批仅确认准备安排，不代表资料齐备或已经到岗。",
                "Nội dung nhập thủ công, chưa tự dịch. Mẫu có giải thích song ngữ. Phê duyệt kế hoạch không xác nhận hồ sơ đầy đủ hay đã nhận việc.",
              )}
            </p>
          </section>
          <section className="work-card case-section">
            <div className="work-section-heading">
              <h2>{t("逐人到岗登记", "Ghi nhận từng người")}</h2>
              <span>
                {arrived} / {batch.employeeIds.length}{" "}
                {t("已到岗", "đã nhận việc")} · {delayed} {t("延期", "hoãn")} ·{" "}
                {cancelled} {t("取消", "hủy")}
              </span>
            </div>
            {batch.employeeIds.map((id) => {
              const employee = employees.find((e) => e.id === id)!;
              const record = batch.arrivals[id];
              return (
                <div className="arrival-row" key={id}>
                  <button
                    className="person-link"
                    onClick={() => setDetail({ kind: "employee", id })}
                  >
                    <span className="avatar">
                      {employee.name.split(" ").at(-1)?.slice(0, 2)}
                    </span>
                    <span>
                      <strong>{employee.name}</strong>
                      <small>
                        {id} · {employee.source}
                      </small>
                      <EmployeeDates employee={employee} />
                    </span>
                  </button>
                  <div>
                    {record ? (
                      <Badge
                        tone={
                          record.status === "arrived"
                            ? "green"
                            : record.status === "cancelled"
                              ? "neutral"
                              : "amber"
                        }
                      >
                        {record.status === "arrived"
                          ? t("演练已到岗", "Đã nhận việc (mẫu)")
                          : record.status === "cancelled"
                            ? t("已取消入职", "Đã hủy nhận việc")
                            : t("延期，仍待入职", "Hoãn, chưa nhận việc")}
                      </Badge>
                    ) : (
                      <Status status="incoming" />
                    )}
                    {record?.note && (
                      <small className="raw-note">{record.note}</small>
                    )}
                  </div>
                  {handler &&
                    ["progress", "returned"].includes(task.status) &&
                    !["arrived", "cancelled"].includes(
                      record?.status || "",
                    ) && (
                      <button
                        className="button"
                        onClick={() => {
                          setArrival(id);
                          setArrivalStatus(approved ? "arrived" : "plan");
                          setArrivalRevision(batch.revision || 0);
                          setDate(
                            approved
                              ? "2026-12-02"
                              : employee.adjustedExpectedDate ||
                                  employee.expectedDate ||
                                  "2026-12-02",
                          );
                          setExpectedDate(employee.adjustedExpectedDate || "");
                          setNote("");
                        }}
                      >
                        {t("日期 / 结果", "Ngày / kết quả")}
                      </button>
                    )}
                </div>
              );
            })}
            {!approved && (
              <p className="inline-disclaimer">
                {t(
                  "准备审批通过后，当前负责人才能登记到岗。",
                  "Chỉ người phụ trách ghi nhận sau khi kế hoạch được duyệt.",
                )}
              </p>
            )}
            {handler && task.status !== "done" && (
              <div className="case-actions">
                <button
                  className="button"
                  disabled={!approved || blockers.length > 0}
                  onClick={() => {
                    if (confirmLeave())
                      act({ type: "finishBatch", batchId: batch.id });
                  }}
                >
                  {t("确认批次办结", "Hoàn tất đợt")}
                </button>
                <small>
                  {t(
                    "办结需人员结果明确、原导入候选处理完、阻断材料齐备并人工确认；允许后补项仍跟进。",
                    "Đóng khi rõ kết quả, xử lý hết dòng nhập, đủ hồ sơ bắt buộc và xác nhận thủ công; vẫn theo dõi bổ sung.",
                  )}
                </small>
              </div>
            )}
            {task.status !== "done" && blockers.length > 0 && (
              <div className="flow-alert">
                <strong>{t("当前办结阻断", "Chưa thể đóng")}</strong>
                <ul>
                  {blockers.map(([zh, vi]) => (
                    <li key={zh}>{t(zh, vi)}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>
          <BatchArchiveReview batch={batch} />
          <BatchMaterials batch={batch} />
          {batch.audit.length > 0 && (
            <section className="work-card case-section">
              <h3>{t("导入修正记录", "Lịch sử sửa dữ liệu nhập")}</h3>
              {batch.audit.map((a, i) => (
                <p className="audit-line" key={i}>
                  {t("原始行", "Dòng gốc")} {a.line} · {a.field}:{" "}
                  <del>{a.before || "∅"}</del> → <strong>{a.after}</strong> ·{" "}
                  {a.reason}
                </p>
              ))}
            </section>
          )}
        </div>
        <aside className="case-aside">
          <section className="work-card case-section">
            <h3>{t("这是一条连续的业务", "Một chuỗi công việc liên tục")}</h3>
            <dl className="fact-list">
              <dt>
                {recruitmentImport
                  ? t("人工交接来源", "Nguồn chuyển thủ công")
                  : t("原始文件", "Tệp nguồn")}
              </dt>
              <dd>{batch.source}</dd>
              <dt>{t("当前负责人", "Người phụ trách")}</dt>
              <dd>{task.owner}</dd>
              <dt>{t("审批结果", "Kết quả duyệt")}</dt>
              <dd>
                {approved
                  ? t("当前版本已通过", "Phiên bản hiện tại đã duyệt")
                  : t("尚未通过当前版本", "Chưa duyệt phiên bản hiện tại")}
              </dd>
            </dl>
            {recruitmentImport && role !== "employee" && (
              <p>
                <button
                  className="text-link"
                  onClick={() => {
                    if (!confirmLeave()) return;
                    pageMemory.set(`${role}:recruit-tab`, "compare");
                    pageMemory.set(`${role}:recruit-job`, "hr");
                    pageMemory.set(
                      `${role}:recruit-candidate`,
                      recruitmentImport.recruitment![0].candidateId,
                    );
                    navigate("recruitment");
                  }}
                >
                  {t("回招聘来源报告", "Về báo cáo tuyển dụng nguồn")} ·{" "}
                  {recruitmentImport.recruitment![0].candidateId}
                </button>
              </p>
            )}
            <p className="inline-disclaimer">
              {recruitmentImport
                ? t(
                    "原 HR 人工交接字段、来源版本指针及修正保存在同一审核记录；无 CSV 原件，不包含面试正文。",
                    "Giữ trường chuyển thủ công, phiên bản nguồn và sửa đổi trong cùng đợt kiểm tra; không có CSV hay nội dung phỏng vấn.",
                  )
                : t(
                    "保留来源摘要；B2 审核记录另存原始单元格与候选。原件二进制未存档，不能替代正式证据库。",
                    "Giữ thông tin nguồn; đợt kiểm tra B2 lưu ô gốc và dữ liệu dự kiến. Chưa lưu tệp nhị phân, không thay kho chứng cứ chính thức.",
                  )}
            </p>
          </section>
          <EventLog refId={batch.id} />
          <MessageBox refId={batch.id} />
        </aside>
      </div>
      {decision && (
        <Modal
          title={
            decision.returned
              ? t("退回当前准备版本", "Trả lại phiên bản chuẩn bị")
              : t("确认准备安排", "Xác nhận kế hoạch")
          }
          close={closeDecision}
        >
          <div className="detail-body">
            <p>
              {batch.id} · v{decision.version} · {batch.employeeIds.length}{" "}
              {t(
                "名预计入职人员。批准不会改变在职人数。",
                "người dự kiến. Duyệt không đổi số người đang làm việc.",
              )}
            </p>
            <div className="approval-evidence">
              <h3>
                {t(
                  "本次决定依据 · 人工填写原文",
                  "Căn cứ quyết định · Nguyên văn thủ công",
                )}
              </h3>
              {batch.preparation.map((p) => (
                <section key={p.id}>
                  <h4>{t(p.zh, p.vi)}</h4>
                  <p className="raw-note">{p.evidence}</p>
                </section>
              ))}
              <p className="inline-disclaimer">
                {batch.source} ·{" "}
                {t(
                  "仅来源摘要，原件未存档；自由文本无自动翻译。",
                  "Chỉ tóm tắt nguồn, chưa lưu tệp gốc; chưa tự dịch văn bản tự do.",
                )}
              </p>
            </div>
            {decision.returned && (
              <label className="form-field">
                {t("具体退回原因（原文传递）", "Lý do cụ thể (giữ nguyên văn)")}
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
            )}
            <div className="modal-actions approval-confirm-actions">
              <button className="button" onClick={closeDecision}>
                {t("取消", "Hủy")}
              </button>
              <button
                className="button primary"
                disabled={decision.returned && !reason.trim()}
                onClick={() => {
                  if (
                    act({
                      type: "decide",
                      taskId: task.id,
                      version: decision.version,
                      returned: decision.returned,
                      reason,
                    })
                  ) {
                    setDecisionResult(
                      decision.returned
                        ? t(
                            "已在当前浏览器记录退回，负责人在原批次补充后重提。",
                            "Đã ghi trả lại trong trình duyệt; người phụ trách bổ sung và gửi lại trên đợt gốc.",
                          )
                        : t(
                            "已在当前浏览器记录批准；原业务继续办理，人员仍需逐人登记到岗。",
                            "Đã ghi phê duyệt trong trình duyệt; tiếp tục việc gốc và ghi nhận từng người nhận việc.",
                          ),
                    );
                    setReason("");
                    setDecision(null);
                  }
                }}
              >
                {decision.returned
                  ? t("确认退回当前版本", "Xác nhận trả lại phiên bản")
                  : t("确认批准当前版本", "Xác nhận duyệt phiên bản")}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {arrival && (
        <Modal
          title={t("登记日期与入职结果", "Ghi ngày và kết quả nhận việc")}
          close={closeArrival}
        >
          <div className="detail-body">
            <div className="flow-alert">
              {t(
                "仅合成人员演练。业务日 2026-12-02，不代表真实员工已到岗。",
                "Chỉ nhân viên giả lập. Ngày diễn tập 02/12/2026, không xác nhận người thật.",
              )}
            </div>
            <label className="form-field">
              {t("结果", "Kết quả")}
              <select
                value={arrivalStatus}
                onChange={(e) => {
                  const status = e.target.value as typeof arrivalStatus;
                  setArrivalStatus(status);
                  const employee = employees.find(
                    (person) => person.id === arrival,
                  );
                  setDate(
                    status === "plan"
                      ? employee?.adjustedExpectedDate ||
                          employee?.expectedDate ||
                          "2026-12-02"
                      : "2026-12-02",
                  );
                }}
              >
                <option value="arrived" disabled={!approved}>
                  {t("已到岗", "Đã nhận việc")}
                </option>
                <option value="delayed" disabled={!approved}>
                  {t("延期 / 未到岗", "Hoãn / Chưa nhận việc")}
                </option>
                <option value="plan">
                  {t(
                    "调整预计日期（非到岗）",
                    "Đổi ngày dự kiến (chưa nhận việc)",
                  )}
                </option>
                <option value="cancelled">
                  {t("取消入职（保留记录）", "Hủy nhận việc (giữ hồ sơ)")}
                </option>
              </select>
            </label>
            <label className="form-field">
              {arrivalStatus === "plan"
                ? t("调整后的预计日期", "Ngày dự kiến mới")
                : t("结果登记日期", "Ngày ghi kết quả")}
              <input
                type="date"
                max={arrivalStatus === "plan" ? undefined : "2026-12-02"}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
            {arrivalStatus === "delayed" && (
              <label className="form-field">
                {t(
                  "调整后的预计到岗日期（未知可留空）",
                  "Ngày dự kiến mới (để trống nếu chưa rõ)",
                )}
                <input
                  type="date"
                  min={date}
                  value={expectedDate}
                  onChange={(e) => setExpectedDate(e.target.value)}
                />
              </label>
            )}
            <label className="form-field">
              {t(
                "原因 / 依据（延期、取消、调期必填）",
                "Lý do / căn cứ (bắt buộc khi hoãn, hủy, đổi ngày)",
              )}
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
            <button
              className="button primary"
              disabled={!date || (arrivalStatus !== "arrived" && !note.trim())}
              onClick={() => {
                if (
                  act(
                    arrivalStatus === "plan"
                      ? {
                          type: "reschedule",
                          batchId: batch.id,
                          employeeId: arrival,
                          date,
                          reason: note,
                          revision: arrivalRevision,
                        }
                      : {
                          type: "arrival",
                          batchId: batch.id,
                          employeeId: arrival,
                          status: arrivalStatus,
                          date,
                          note,
                          expectedDate:
                            arrivalStatus === "delayed"
                              ? expectedDate
                              : undefined,
                          revision: arrivalRevision,
                        },
                  )
                )
                  setArrival(null);
              }}
            >
              {t("确认登记", "Xác nhận ghi nhận")}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

export function HandoverDesk() {
  const {
    flow,
    t,
    role,
    act,
    navigate,
    tasks,
    setFocusedBatch,
    setDetail,
    notify,
  } = useWorkspace();
  const pkg = flow.handover;
  const [activeId, setActiveId] = usePageMemory("handover.active", "");
  const active = pkg.items.find((item) => item.id === activeId) || pkg.items[0];
  const openItem = (item: HandoverItem) => {
    if (
      item.taskId &&
      tasks.some((task) => task.id === item.taskId && task.admin)
    ) {
      navigate("tasks");
      setDetail({ kind: "task", id: item.taskId });
      return;
    }
    const target = handoverTarget(flow, item);
    if (!target) {
      notify(
        t(
          "关联原记录无法定位，请核对业务来源；未跳转到其他事项。",
          "Không tìm thấy bản ghi gốc; kiểm tra nguồn, không chuyển sang việc khác.",
        ),
      );
      return;
    }
    if (target.batchId) setFocusedBatch(target.batchId);
    navigate(target.page);
  };
  const [selected, setSelected] = useState<HandoverItem | null>(null),
    [status, setStatus] = useState<HandoverItem["status"]>("accepted"),
    [note, setNote] = useState(""),
    [due, setDue] = useState("2026-12-03"),
    [owner, setOwner] = useState(roles.successor.name),
    [confirm, setConfirm] = useState<number | null>(null),
    [ack, setAck] = useState(false);
  const reviewDirty =
    !!selected &&
    (note !== selected.note ||
      status !==
        (selected.status === "pending" ? "accepted" : selected.status) ||
      (status === "gap" &&
        (owner !== (selected.gapOwner || roles.successor.name) ||
          due !== (selected.gapDue || "2026-12-03"))));
  useUnsavedChanges(reviewDirty);
  const closeReview = () => {
    if (
      reviewDirty &&
      !window.confirm(
        t(
          "接收结论尚未保存，确定放弃？",
          "Kết luận tiếp nhận chưa lưu. Bỏ thay đổi?",
        ),
      )
    )
      return;
    setSelected(null);
  };
  const labels: Record<string, [string, string]> = {
    draft: ["前任准备交出", "Chuẩn bị bàn giao"],
    review: ["接任者核对中", "Người tiếp nhận kiểm tra"],
    ready: ["待主管确认", "Chờ quản lý xác nhận"],
    confirmed: [
      "责任已转交，原业务继续",
      "Đã chuyển trách nhiệm, việc gốc tiếp tục",
    ],
    pending: ["待核对", "Chưa kiểm tra"],
    accepted: ["已核对接收", "Đã tiếp nhận"],
    gap: ["带缺口接收", "Tiếp nhận có thiếu sót"],
    disputed: ["存在异议", "Có ý kiến khác"],
  };
  const ready = pkg.items.every((i) => ["accepted", "gap"].includes(i.status));
  return (
    <>
      <button
        className="text-link back-to-queue"
        onClick={() => navigate("home")}
      >
        {t("返回工作台队列", "Quay lại hàng đợi")}
      </button>
      <PageTitle
        kicker={t("岗位 / 责任接管", "VỊ TRÍ / TIẾP NHẬN")}
        title={t("岗位交接", "Bàn giao vị trí")}
        description={t(
          "交出背景、依据、承诺和下一步；接任者核对后，主管确认责任生效。",
          "Bàn giao bối cảnh, căn cứ, cam kết và bước tiếp theo; quản lý xác nhận sau kiểm tra.",
        )}
      />
      <div className="handover-banner">
        <div>
          <Badge tone={pkg.stage === "confirmed" ? "green" : "amber"}>
            {t(...labels[pkg.stage])}
          </Badge>
          <h2>
            {t("行政人事岗位接管", "Tiếp nhận vị trí hành chính nhân sự")}
          </h2>
          <p>
            Nguyễn Thị Mai <ArrowRight size={15} /> Trần Thị Linh · v
            {pkg.version}
          </p>
        </div>
        <div className="handover-progress">
          <strong>
            {
              pkg.items.filter((i) => ["accepted", "gap"].includes(i.status))
                .length
            }
            <small> / {pkg.items.length}</small>
          </strong>
          <span>{t("项已形成接收结论", "mục có kết quả tiếp nhận")}</span>
        </div>
      </div>
      <div
        className="handover-counts"
        aria-label={t("交接范围摘要", "Tóm tắt phạm vi bàn giao")}
      >
        <span>
          {t("待核对", "Chưa kiểm tra")}{" "}
          <strong>
            {pkg.items.filter((i) => i.status === "pending").length}
          </strong>
        </span>
        <span>
          {t("有异议", "Có ý kiến")}{" "}
          <strong>
            {pkg.items.filter((i) => i.status === "disputed").length}
          </strong>
        </span>
        <span>
          {t("未解决缺口", "Thiếu sót chưa giải quyết")}{" "}
          <strong>
            {pkg.items.filter((i) => i.status === "gap" && !i.resolved).length}
          </strong>
        </span>
      </div>
      <nav
        className="handover-item-nav"
        aria-label={t("选择交接项", "Chọn mục bàn giao")}
      >
        {pkg.items.map((item) => (
          <button
            key={item.id}
            className={active?.id === item.id ? "selected" : ""}
            aria-pressed={active?.id === item.id}
            onClick={() => setActiveId(item.id)}
          >
            <small>{item.taskId || t("岗位资料", "Tài liệu vị trí")}</small>
            <strong>{t(item.zh, item.vi)}</strong>
            <span>
              {item.resolved
                ? t("缺口已解决，历史保留", "Đã giải quyết, giữ lịch sử")
                : t(...labels[item.status])}
            </span>
          </button>
        ))}
      </nav>
      <div className="case-layout">
        <section className="work-card case-section">
          <div className="work-section-heading">
            <h2>{t("逐项看清，再接收", "Kiểm tra từng mục")}</h2>
            <span>
              {t(
                "原事项不复制，不提前办结",
                "Không sao chép hay đóng sớm việc gốc",
              )}
            </span>
          </div>
          {pkg.items
            .filter((item) => item.id === active?.id)
            .map((item) => (
              <article className="handover-case" key={item.id}>
                <div className="handover-case-top">
                  <h3>{t(item.zh, item.vi)}</h3>
                  <Badge
                    tone={
                      item.status === "gap" || item.status === "disputed"
                        ? "amber"
                        : item.status === "accepted"
                          ? "green"
                          : "neutral"
                    }
                  >
                    {item.resolved
                      ? t(
                          "缺口已解决，保留接收记录",
                          "Đã giải quyết, giữ lịch sử tiếp nhận",
                        )
                      : t(...labels[item.status])}
                  </Badge>
                </div>
                <p>
                  {item.id === "vendor"
                    ? t(
                        "业务背景（合成示例）：11 月保洁服务对账，公司待付款。前任曾承诺 12 月 1 日跟进材料，齐备后交财务。当前进度见下方原事项事实。",
                        "Bối cảnh giả lập: đối soát vệ sinh tháng 11, khoản phải trả. Người trước cam kết theo dõi hồ sơ 01/12 rồi chuyển kế toán khi đủ. Tiến độ hiện tại ở phần dữ kiện dưới đây.",
                      )
                    : item.id === "calendar"
                      ? t(
                          "每月 1 日收服务商材料 → 3 日前核对 → 交财务；遇缺件单独登记，不覆盖上月记录。周期生成引擎尚未接入。",
                          "Ngày 1 thu hồ sơ → trước ngày 3 đối chiếu → chuyển kế toán. Ghi riêng hồ sơ thiếu, giữ tháng trước. Chưa có bộ tạo việc định kỳ.",
                        )
                      : item.id === "recruiting"
                        ? t(
                            "普工招聘：由 HR 维护渠道联系人、费用依据与在招岗位；详见岗位手册。账号访问需重新授权，不交明文密码。",
                            "Tuyển công nhân: HR duy trì đầu mối, căn cứ chi phí và vị trí đang tuyển. Xem sổ tay. Cấp quyền riêng, không bàn giao mật khẩu.",
                          )
                        : tasks.some(
                              (task) => task.id === item.taskId && task.admin,
                            )
                          ? t(
                              "保留本事项申请、办理方案、审批版本、等待原因与执行结果；责任确认后由接任者继续同一行政事项，不重新申请或提前办结。",
                              "Giữ đề nghị, phương án, phiên bản duyệt, lý do chờ và kết quả; sau xác nhận trách nhiệm, người tiếp nhận tiếp tục cùng việc hành chính, không tạo lại hay đóng sớm.",
                            )
                          : t(
                              "保留预计人员、准备依据、审批版本和未到岗情况；接管后继续在原批次登记。",
                              "Giữ danh sách dự kiến, căn cứ, phiên bản duyệt và người chưa nhận việc; tiếp tục trên đợt gốc.",
                            )}
                </p>
                {item.id === "vendor" && (
                  <div className="current-case-fact">
                    <strong>
                      {t("当前原事项事实", "Dữ kiện hiện tại của việc gốc")}
                    </strong>
                    <p>{t(...vendorProgress(flow))}</p>
                    {flow.vendor.invoice && (
                      <p className="raw-note">
                        {t("人工登记依据", "Căn cứ ghi thủ công")}:{" "}
                        {flow.vendor.invoice}
                      </p>
                    )}
                  </div>
                )}
                {item.note && (
                  <div className="item-conclusion">
                    <strong>{t("接任者结论", "Kết luận tiếp nhận")}</strong>
                    <p className="raw-note">{item.note}</p>
                    {item.status === "gap" && (
                      <small>
                        {item.gapOwner} · {item.gapDue} ·{" "}
                        {item.resolved
                          ? t(
                              "已补齐并办结原事项",
                              "Đã bổ sung và hoàn tất việc gốc",
                            )
                          : item.id === "vendor" && flow.vendor.invoice
                            ? t(
                                "发票已登记，继续核对财务结果",
                                "Đã ghi hóa đơn, tiếp tục đối chiếu kế toán",
                              )
                            : t("缺口持续跟进", "Tiếp tục theo dõi thiếu sót")}
                      </small>
                    )}
                  </div>
                )}
                <div className="case-actions">
                  <button className="text-link" onClick={() => openItem(item)}>
                    {item.taskId
                      ? t("查看原业务", "Xem việc gốc")
                      : t("查看岗位资料目录", "Xem mục lục tài liệu vị trí")}
                    <ArrowRight size={15} />
                  </button>
                  {role === "successor" && pkg.stage === "review" && (
                    <button
                      className="button"
                      onClick={() => {
                        setSelected(item);
                        setStatus(
                          item.status === "pending" ? "accepted" : item.status,
                        );
                        setNote(item.note);
                        setOwner(item.gapOwner || roles.successor.name);
                        setDue(item.gapDue || "2026-12-03");
                      }}
                    >
                      {t("核对并记录结论", "Kiểm tra và ghi kết luận")}
                    </button>
                  )}
                </div>
                {item.taskId && (
                  <small className="muted">
                    {item.taskId} ·{" "}
                    {tasks.find((task) => task.id === item.taskId)?.owner} ·{" "}
                    {t("原记录保留", "Giữ bản ghi gốc")}
                  </small>
                )}
              </article>
            ))}
          <div className="case-actions">
            {role === "hr" && pkg.stage === "draft" && (
              <button
                className="button primary"
                onClick={() => act({ type: "sendHandover" })}
              >
                {t("提交交接包给接任者", "Gửi gói cho người tiếp nhận")}
              </button>
            )}
            {role === "successor" && pkg.stage === "review" && (
              <button
                className="button primary"
                disabled={!ready}
                onClick={() => act({ type: "submitHandover" })}
              >
                {t("提交主管确认", "Gửi quản lý xác nhận")}
              </button>
            )}
            {role === "manager" && pkg.stage === "ready" && (
              <button
                className="button primary"
                onClick={() => {
                  setAck(false);
                  setConfirm(pkg.version);
                }}
              >
                {t("核对责任转交", "Kiểm tra chuyển trách nhiệm")}
              </button>
            )}
            {pkg.stage === "confirmed" && active && (
              <button
                className="button primary"
                onClick={() => openItem(active)}
              >
                {active.taskId
                  ? t("继续所选原业务", "Tiếp tục việc gốc đã chọn")
                  : t("打开所选岗位资料目录", "Mở mục lục tài liệu đã chọn")}
                <ArrowRight size={16} />
              </button>
            )}
          </div>
        </section>
        <aside className="case-aside">
          <section className="risk-card">
            <h3>{t("接管的三条底线", "Ba nguyên tắc tiếp nhận")}</h3>
            <ol>
              <li>
                {t(
                  "异议未解决，不能提交主管。",
                  "Chưa giải quyết ý kiến thì chưa gửi quản lý.",
                )}
              </li>
              <li>
                {t(
                  "缺口要有人负责、有期限。",
                  "Thiếu sót có người và hạn xử lý.",
                )}
              </li>
              <li>
                {t(
                  "转交责任不等于原业务办结。",
                  "Chuyển trách nhiệm không đóng việc gốc.",
                )}
              </li>
            </ol>
            <p className="inline-disclaimer">
              {t(
                "演示身份仅验证交互；没有真实撤权、系统授权或离职手续执行。",
                "Vai trò mẫu chỉ kiểm tra giao diện; chưa thu hồi hay cấp quyền thật.",
              )}
            </p>
          </section>
          <EventLog refId="HANDOVER" />
          <MessageBox refId="HANDOVER" />
        </aside>
      </div>
      {selected && (
        <Modal
          title={t("记录这项工作的接收结论", "Ghi kết luận tiếp nhận mục này")}
          close={closeReview}
        >
          <div className="detail-body">
            <p className="mono">HANDOVER · v{pkg.version}</p>
            <h3>{t(selected.zh, selected.vi)}</h3>
            <label className="form-field">
              {t("接收方式", "Cách tiếp nhận")}
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as typeof status)}
              >
                <option value="accepted">
                  {t("已核对接收", "Đã kiểm tra và tiếp nhận")}
                </option>
                <option value="gap">
                  {t("带缺口接收", "Tiếp nhận có thiếu sót")}
                </option>
                <option value="disputed">
                  {t("有异议，需要追问", "Có ý kiến, cần làm rõ")}
                </option>
              </select>
            </label>
            <label className="form-field">
              {t(
                "说明 / 缺什么 / 下一步（原文）",
                "Ghi chú / thiếu gì / bước tiếp theo (nguyên văn)",
              )}
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
            {status === "gap" && (
              <>
                <label className="form-field">
                  {t("缺口跟进人", "Người theo dõi thiếu sót")}
                  <input
                    value={owner}
                    onChange={(e) => setOwner(e.target.value)}
                  />
                </label>
                <label className="form-field">
                  {t("跟进期限", "Hạn theo dõi")}
                  <input
                    type="date"
                    value={due}
                    onChange={(e) => setDue(e.target.value)}
                  />
                </label>
              </>
            )}
            <button
              className="button primary"
              disabled={status !== "accepted" && !note.trim()}
              onClick={() => {
                if (
                  act({
                    type: "reviewHandover",
                    itemId: selected.id,
                    status,
                    note,
                    gapOwner: owner,
                    gapDue: due,
                  })
                )
                  setSelected(null);
              }}
            >
              {t("保存结论", "Lưu kết luận")}
            </button>
          </div>
        </Modal>
      )}
      {confirm !== null && (
        <Modal
          title={t("确认责任转交生效", "Xác nhận chuyển trách nhiệm")}
          close={() => setConfirm(null)}
        >
          <div className="detail-body">
            <p className="mono">HANDOVER · v{confirm}</p>
            <p>
              {t(
                "转交给 Trần Thị Linh。原业务状态、期限和历史保留，缺件继续办理。账号权限回收另行核对。",
                "Chuyển cho Trần Thị Linh. Giữ trạng thái, hạn và lịch sử; tiếp tục bổ sung hồ sơ. Kiểm tra thu hồi quyền riêng.",
              )}
            </p>
            <h3>
              {t(
                "交接包完整范围与责任影响",
                "Phạm vi gói và tác động trách nhiệm",
              )}
            </h3>
            <p className="inline-disclaimer">
              {t(
                "仅转交包内未办结原事项。已办结条目只保留历史，不更换负责人；岗位资料不代表账号授权。",
                "Chỉ chuyển việc gốc chưa hoàn tất trong gói. Mục đã đóng giữ lịch sử và người phụ trách; tài liệu không cấp quyền tài khoản.",
              )}
            </p>
            <ul className="handover-scope">
              {pkg.items.map((item) => (
                <li key={item.id}>
                  <strong>
                    {item.taskId || t("岗位资料", "Tài liệu vị trí")} ·{" "}
                    {t(item.zh, item.vi)}
                  </strong>
                  <span>{t(...labels[item.status])}</span>
                  {item.taskId && (
                    <small>
                      {tasks.find((task) => task.id === item.taskId)?.owner} ·{" "}
                      {tasks.find((task) => task.id === item.taskId)?.status ===
                      "done"
                        ? t(
                            "已办结 · 仅保留历史，不转移责任",
                            "Đã đóng · Chỉ giữ lịch sử, không chuyển trách nhiệm",
                          )
                        : t(
                            "转交未完原事项 · 保留记录与状态",
                            "Chuyển việc chưa xong · Giữ bản ghi và trạng thái",
                          )}
                    </small>
                  )}
                </li>
              ))}
            </ul>
            <h3>
              {t("带缺口接收的责任与期限", "Trách nhiệm và hạn cho thiếu sót")}
            </h3>
            <ul>
              {pkg.items
                .filter((i) => i.status === "gap")
                .map((i) => (
                  <li key={i.id}>
                    {t(i.zh, i.vi)} · {i.gapOwner} · {i.gapDue}
                    <p className="raw-note">{i.note}</p>
                  </li>
                ))}
            </ul>
            <label className="import-ack">
              <input
                type="checkbox"
                checked={ack}
                onChange={(e) => setAck(e.target.checked)}
              />
              {t(
                "我确认上述缺口责任及转交范围",
                "Tôi xác nhận trách nhiệm thiếu sót và phạm vi bàn giao",
              )}
            </label>
            <button
              className="button primary"
              disabled={!ack}
              onClick={() => {
                if (
                  act({
                    type: "confirmHandover",
                    version: confirm,
                    acknowledgeGaps: ack,
                  })
                )
                  setConfirm(null);
              }}
            >
              {t("确认责任转交生效", "Xác nhận hiệu lực chuyển trách nhiệm")}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

export function VendorCase() {
  const { t, flow, tasks, role, act, navigate } = useWorkspace();
  const v = flow.vendor;
  const task = tasks.find((task) => task.id === "AD-018")!;
  const handler = canHandle(role, task) && task.status !== "done";
  const [invoice, setInvoice] = useState(""),
    [ref, setRef] = useState(""),
    [closing, setClosing] = useState(false);
  useUnsavedChanges(!!invoice.trim() || (!!ref.trim() && ref !== v.financeRef));
  return (
    <div className="vendor-detail">
      <button
        className="text-link back-to-queue"
        onClick={() => navigate("home")}
      >
        <ArrowRight size={14} />
        {t("返回工作台", "Về bàn làm việc")}
      </button>
      <PageTitle
        kicker="AD-018 / ADMINISTRATION"
        title={t(
          "保洁服务 · 11 月对账与付款跟进",
          "Vệ sinh tháng 11 · Đối soát và theo dõi thanh toán",
        )}
        description={t(
          "接任后继续办理同一事项。本系统不付款、不记账；财务确认须注明人工登记依据。",
          "Tiếp tục cùng việc sau bàn giao. Không thanh toán hay ghi sổ; nêu căn cứ xác nhận kế toán thủ công.",
        )}
      />
      <div className="case-head">
        <div>
          <span className="mono">
            AD-018 · {t("公司待付款", "Khoản phải trả")}
          </span>
          <h2>{task.owner}</h2>
          <p>
            {t("截止日期", "Hạn")} {task.due} ·{" "}
            {t("不因交接而改变", "Không đổi khi bàn giao")}
          </p>
        </div>
        <Status status={task.status} />
      </div>
      <div
        className="vendor-process"
        aria-label={t("办理进度", "Tiến độ xử lý")}
      >
        {[
          ["发票依据", "Căn cứ hóa đơn", !!v.invoice],
          ["材料对应", "Đối chiếu hồ sơ", v.checked],
          ["交财务", "Chuyển kế toán", v.sent],
          ["人工确认", "Xác nhận thủ công", !!v.financeRef],
          ["办结", "Hoàn tất", task.status === "done"],
        ].map(([zh, vi, done], i) => (
          <span key={String(zh)} className={done ? "complete" : ""}>
            {done ? (
              <Check size={13} />
            ) : (
              <span className="mono">0{i + 1}</span>
            )}
            {t(String(zh), String(vi))}
          </span>
        ))}
      </div>
      <div className="inline-context vendor-next">
        <span className="eyebrow">
          {t("当前卡点 / 下一步", "ĐIỂM NGHẼN / BƯỚC TIẾP THEO")}
        </span>
        <h3>{t(...vendorProgress(flow))}</h3>
        <p>
          {handler
            ? t(
                "按下方步骤补充依据；保存、交财务记录和办结分别确认。",
                "Bổ sung căn cứ theo các bước; lưu, ghi chuyển kế toán và đóng việc là các bước riêng.",
              )
            : t(
                `当前由 ${task.owner} 办理。你可以查看依据与留言，不代替经办或财务。`,
                `${task.owner} đang phụ trách. Bạn xem căn cứ, trao đổi; không thay người xử lý hay kế toán.`,
              )}
        </p>
      </div>
      <TaskKnowledge taskId={task.id} />
      <div className="case-layout">
        <div className="case-main">
          <section className="work-card case-section">
            <h2>
              {t("业务背景与前任承诺", "Bối cảnh và cam kết trước bàn giao")}
            </h2>
            <p className="reading-text">
              {t(
                "11 月厂区保洁服务已提供服务记录，待核对发票后提交财务。前任在交接中说明：12 月 1 日向服务商跟进发票。当前没有已核实金额或真实付款凭证，不能声称已经支付。",
                "Đã nhận biên bản vệ sinh tháng 11; cần đối chiếu hóa đơn rồi chuyển kế toán. Người bàn giao cam kết theo dõi hóa đơn ngày 01/12. Chưa có số tiền xác minh hoặc chứng từ thật; không khẳng định đã thanh toán.",
              )}
            </p>
            <button className="text-link" onClick={() => navigate("handover")}>
              {t("查看责任接管记录", "Xem lịch sử bàn giao")}
              <ArrowRight size={15} />
            </button>
          </section>
          <section className="work-card case-section">
            <div className="work-section-heading">
              <h2>{t("办理步骤与依据", "Các bước và căn cứ")}</h2>
              <span>
                {t("操作不会发送到财务系统", "Không gửi đến hệ thống kế toán")}
              </span>
            </div>
            <div className="vendor-step">
              <span>01</span>
              <div>
                <h3>{t("补发票依据", "Bổ sung căn cứ hóa đơn")}</h3>
                <p>
                  {v.invoice ||
                    t(
                      "缺失。这里只能登记编号和存放说明，尚不存储真实文件。",
                      "Còn thiếu. Chỉ ghi số và vị trí, chưa lưu tệp thật.",
                    )}
                </p>
                {handler && !v.sent && (
                  <div className="inline-form">
                    <input
                      aria-label={t("发票编号及依据", "Số hóa đơn và căn cứ")}
                      placeholder={t(
                        "如：DEMO-INV-11，合成发票说明",
                        "Ví dụ: DEMO-INV-11, mô tả hóa đơn mẫu",
                      )}
                      value={invoice}
                      onChange={(e) => setInvoice(e.target.value)}
                    />
                    <button
                      className="button"
                      disabled={invoice.trim().length < 6}
                      onClick={() => {
                        if (act({ type: "invoice", value: invoice }))
                          setInvoice("");
                      }}
                    >
                      {t("记录依据", "Lưu căn cứ")}
                    </button>
                  </div>
                )}
              </div>
              {v.invoice && <Check size={18} />}
            </div>
            <div className="vendor-step">
              <span>02</span>
              <div>
                <h3>
                  {t("核对服务记录和发票", "Đối chiếu biên bản và hóa đơn")}
                </h3>
                <p>
                  {t(
                    "确认两者对应，不是仅勾选“已收文件”。",
                    "Xác nhận hai căn cứ khớp, không chỉ đã nhận tệp.",
                  )}
                </p>
                {handler && (
                  <button
                    className="button"
                    disabled={!v.invoice || v.checked}
                    onClick={() => act({ type: "checkService" })}
                  >
                    {v.checked
                      ? t("已记录核对", "Đã ghi đối chiếu")
                      : t("确认材料对应", "Xác nhận căn cứ khớp")}
                  </button>
                )}
              </div>
              {v.checked && <Check size={18} />}
            </div>
            <div className="vendor-step">
              <span>03</span>
              <div>
                <h3>{t("交财务核对", "Chuyển kế toán kiểm tra")}</h3>
                <p>
                  {t(
                    "仅记录已交办，无外部接口和自动通知。",
                    "Chỉ ghi nhận giao việc, không có API hay thông báo ngoài.",
                  )}
                </p>
                {handler && (
                  <button
                    className="button"
                    disabled={!v.checked || v.sent}
                    onClick={() => act({ type: "sendFinance" })}
                  >
                    {v.sent
                      ? t("已登记交财务", "Đã ghi chuyển kế toán")
                      : t("登记已交财务", "Ghi đã chuyển kế toán")}
                  </button>
                )}
              </div>
              {v.sent && <Check size={18} />}
            </div>
            <div className="vendor-step">
              <span>04</span>
              <div>
                <h3>{t("登记财务确认结果", "Ghi kết quả kế toán")}</h3>
                <p>
                  {v.financeRef ||
                    t(
                      "尚未收到确认依据；不能当作已付款。",
                      "Chưa có căn cứ xác nhận; không coi là đã thanh toán.",
                    )}
                </p>
                {handler && v.sent && !v.financeRef && (
                  <div className="inline-form">
                    <input
                      aria-label={t("财务确认依据", "Căn cứ xác nhận kế toán")}
                      value={ref}
                      onChange={(e) => setRef(e.target.value)}
                      placeholder={t(
                        "记录合成确认编号、确认人和结果",
                        "Ghi số xác nhận mẫu, người và kết quả",
                      )}
                    />
                    <button
                      className="button"
                      disabled={ref.trim().length < 6}
                      onClick={() => act({ type: "financeResult", value: ref })}
                    >
                      {t("保存人工确认", "Lưu xác nhận thủ công")}
                    </button>
                  </div>
                )}
              </div>
              {v.financeRef && <Check size={18} />}
            </div>
            {handler && (
              <div className="case-actions">
                <button
                  className="button primary"
                  disabled={!v.financeRef}
                  onClick={() => setClosing(true)}
                >
                  {t("核对并办结原事项", "Kiểm tra và hoàn tất việc gốc")}
                </button>
              </div>
            )}
          </section>
        </div>
        <aside className="case-aside">
          <section className="risk-card">
            <h3>
              {handler
                ? t("当前由你继续办理", "Bạn tiếp tục phụ trách")
                : t("按当前责任人办理", "Người phụ trách hiện tại xử lý")}
            </h3>
            <p>{task.owner}</p>
            <p>
              {t(
                "交接确认后前任不再办理；新负责人接着做，保留前任记录。管理层可查看和留言，但不冒充财务付款。",
                "Sau bàn giao, người cũ không xử lý nữa. Người mới tiếp tục, giữ lịch sử. Quản lý xem và trao đổi, không thay kế toán thanh toán.",
              )}
            </p>
          </section>
          <EventLog refId="AD-018" />
          <MessageBox refId="AD-018" />
        </aside>
      </div>
      {closing && (
        <Modal
          title={t("确认办理结果", "Xác nhận kết quả xử lý")}
          close={() => setClosing(false)}
        >
          <div className="detail-body">
            <p>
              {t(
                "以下均为演练人工登记，不代表真实资金已支付。确认后原事项 AD-018 办结，历史不清除。",
                "Tất cả là ghi nhận diễn tập thủ công, không xác nhận tiền thật đã trả. Xác nhận sẽ đóng AD-018, giữ lịch sử.",
              )}
            </p>
            <p className="raw-note">{v.invoice}</p>
            <p className="raw-note">{v.financeRef}</p>
            <button
              className="button primary"
              onClick={() => {
                if (act({ type: "finishVendor" })) setClosing(false);
              }}
            >
              {t("确认办结", "Xác nhận hoàn tất")}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

export function StarterGuide() {
  const { t } = useWorkspace();
  const [section, setSection] = useState(0);
  const [read, setRead] = useState<number[]>([]);
  const articles = [
    {
      zh: "公司做什么",
      vi: "Công ty làm gì",
      zhText:
        "这是越南制造工厂的示例介绍目录。正式启用时由客户填写产品、主要业务和工厂概况，不能把此处示例当作真实企业介绍。",
      viText:
        "Đây là danh mục giới thiệu nhà máy mẫu. Khách hàng cần điền sản phẩm, hoạt động và tổng quan khi triển khai. Không coi nội dung mẫu là giới thiệu thật.",
      stepsZh: ["主要产品与客户：待企业提供", "生产流程与工厂布局：待企业发布"],
      stepsVi: [
        "Sản phẩm, khách hàng: chờ doanh nghiệp cung cấp",
        "Quy trình, sơ đồ: chờ doanh nghiệp đăng",
      ],
    },
    {
      zh: "部门怎么协作",
      vi: "Các phòng ban phối hợp",
      zhText:
        "示例职责：生产安排制造，品质负责检验，仓储办理出入库，HR 处理人员与入职，行政提供日常服务。实际职责以客户发布版本为准。",
      viText:
        "Trách nhiệm mẫu: sản xuất tổ chức chế tạo, chất lượng kiểm tra, kho quản lý nhập xuất, HR xử lý nhân sự, hành chính hỗ trợ hàng ngày. Theo bản doanh nghiệp đã đăng.",
      stepsZh: ["部门负责人和联系方式：待提供", "跨部门办事流程：待发布"],
      stepsVi: [
        "Trưởng bộ phận và liên hệ: chờ cung cấp",
        "Quy trình liên phòng: chờ đăng",
      ],
    },
    {
      zh: "第一天去哪里、找谁",
      vi: "Ngày đầu đến đâu, gặp ai",
      zhText:
        "入职第一天通常需要接待、材料核对、岗位安排和安全培训。这里只展示路径，具体时间、地点、接待人由企业确认后发布。",
      viText:
        "Ngày đầu thường gồm tiếp đón, kiểm tra hồ sơ, bố trí vị trí và đào tạo an toàn. Đây là lộ trình mẫu; doanh nghiệp xác nhận giờ, nơi và người tiếp đón.",
      stepsZh: ["报到地点 / 接待人：待确认", "所需材料 / 培训安排：待确认"],
      stepsVi: [
        "Nơi, người tiếp đón: chờ xác nhận",
        "Hồ sơ, đào tạo: chờ xác nhận",
      ],
    },
    {
      zh: "行政可以帮我什么",
      vi: "Hành chính hỗ trợ gì",
      zhText:
        "可按企业实际提供工服、门禁、食宿、办公用品等服务入口。未开通的服务明确标记，不提供假的联系人和办理成功提示。",
      viText:
        "Có thể cung cấp đồng phục, thẻ ra vào, ăn ở, văn phòng phẩm theo thực tế. Dịch vụ chưa mở phải ghi rõ, không tạo liên hệ hay thông báo thành công giả.",
      stepsZh: [
        "行政服务联系人：待企业提供",
        "普通员工考勤：未接入，不显示虚假打卡",
      ],
      stepsVi: [
        "Liên hệ hành chính: chờ cung cấp",
        "Chấm công: chưa kết nối, không tạo chấm công giả",
      ],
    },
  ];
  const current = articles[section];
  return (
    <>
      <PageTitle
        kicker={t("新人 / 公司与行政服务", "NHÂN VIÊN MỚI / CÔNG TY & HỖ TRỢ")}
        title={t("第一天，先把这些弄明白。", "Ngày đầu, bắt đầu từ đây.")}
        description={t(
          "这是受限的新人入口，不展示同事档案、财务事项和管理审批。公司内容仍为示例，待客户提供。",
          "Lối vào giới hạn: không hiển thị hồ sơ đồng nghiệp, tài chính hay phê duyệt. Nội dung công ty là mẫu, chờ khách hàng cung cấp.",
        )}
      />
      <div className="starter-layout">
        <nav className="starter-nav">
          {articles.map((a, i) => (
            <button
              key={i}
              className={section === i ? "active" : ""}
              onClick={() => setSection(i)}
            >
              <span>0{i + 1}</span>
              {t(a.zh, a.vi)}
              {read.includes(i) && <Check size={16} />}
            </button>
          ))}
        </nav>
        <article className="work-card starter-article">
          <Badge tone="amber">
            {t(
              "示例指引 · 尚非企业正式发布",
              "Hướng dẫn mẫu · Chưa đăng chính thức",
            )}
          </Badge>
          <h2>{t(current.zh, current.vi)}</h2>
          <p>{t(current.zhText, current.viText)}</p>
          <ul>
            {(t("zh", "vi") === "zh" ? current.stepsZh : current.stepsVi).map(
              (s) => (
                <li key={s}>{s}</li>
              ),
            )}
          </ul>
          <button
            className="button"
            onClick={() => setRead([...new Set([...read, section])])}
          >
            {read.includes(section)
              ? t("本次已阅", "Đã đọc lần này")
              : t("标记本次已阅", "Đánh dấu đã đọc")}
          </button>
          <small>
            {t(
              "仅本次页面会话；不代表培训通过、合同同意或正式签收。",
              "Chỉ trong phiên này; không xác nhận đào tạo, hợp đồng hay ký nhận.",
            )}
          </small>
        </article>
      </div>
    </>
  );
}
