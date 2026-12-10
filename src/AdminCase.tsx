import { useState } from "react";
import type { Task } from "./data";
import { adminKinds, type AdminCommand } from "./adminFlow";
import { useUnsavedChanges, useWorkspace } from "./context";
import { canHandle, roles } from "./workflow";
import { Modal } from "./ui";
import { AdminPlanService } from "./AdminPlanService";

export function AdminCreate({ close }: { close: () => void }) {
  const { t, role, flow, act, setDetail, confirmLeave, flowReadFailed } =
    useWorkspace();
  const [kind, setKind] = useState<"supplies" | "repair">("supplies");
  const [title, setTitle] = useState("");
  const [titleVi, setTitleVi] = useState("");
  const [request, setRequest] = useState("");
  const [due, setDue] = useState("");
  // Retain the original AD + six timestamp digits format; a collision is rejected.
  const [id] = useState(() => "AD-" + Date.now().toString().slice(-6));
  useUnsavedChanges(!!(title || titleVi || request || due));
  const cancel = () => {
    if (confirmLeave()) close();
  };
  return (
    <Modal title={t("新建行政事项", "Tạo công việc hành chính")} close={cancel}>
      <form
        className="detail-body admin-case"
        onSubmit={(e) => {
          e.preventDefault();
          if (
            act({ type: "createAdmin", id, kind, title, titleVi, request, due })
          ) {
            close();
            setDetail({ kind: "task", id });
          }
        }}
      >
        <p className="muted small">
          {t(
            "仅用合成资料。当前身份作为经办人，审批不代替实际领用、维修、付款或外发。自由文本不会自动翻译。",
            "Chỉ dùng dữ liệu mẫu. Vai trò hiện tại phụ trách; duyệt không thay việc cấp đồ, sửa chữa, thanh toán hay gửi ngoài. Không tự dịch văn bản.",
          )}
        </p>
        <label className="form-field">
          {t("事项类型", "Loại công việc")}
          <select
            aria-label={t("事项类型", "Loại công việc")}
            value={kind}
            onChange={(e) => setKind(e.target.value as typeof kind)}
          >
            {Object.entries(adminKinds).map(([k, v]) => (
              <option key={k} value={k}>
                {t(v[0], v[1])}
              </option>
            ))}
          </select>
        </label>
        <label className="form-field">
          {t("事项标题（必填）", "Tiêu đề (bắt buộc)")}
          <input
            required
            maxLength={4000}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label className="form-field">
          {t("另一语言标题（选填）", "Tiêu đề ngôn ngữ còn lại (tùy chọn)")}
          <input
            maxLength={4000}
            value={titleVi}
            onChange={(e) => setTitleVi(e.target.value)}
          />
        </label>
        <label className="form-field">
          {t(
            "申请说明（对象、数量或位置、原因）",
            "Mô tả đề nghị (đối tượng, số lượng hoặc vị trí, lý do)",
          )}
          <textarea
            aria-label={t(
              "申请说明（对象、数量或位置、原因）",
              "Mô tả đề nghị (đối tượng, số lượng hoặc vị trí, lý do)",
            )}
            required
            maxLength={4000}
            value={request}
            onChange={(e) => setRequest(e.target.value)}
          />
        </label>
        <div className="form-grid">
          <label className="form-field">
            {t("当前经办人", "Người phụ trách hiện tại")}
            <input readOnly value={roles[role].name} />
          </label>
          <label className="form-field">
            {t("截止日期", "Hạn")}
            <input
              required
              type="date"
              value={due}
              onChange={(e) => setDue(e.target.value)}
            />
          </label>
        </div>
        <p className="muted small">
          {flow.handover.stage === "draft" && role === "hr"
            ? t(
                "保存后纳入尚未交出的原交接包；交接确认不代替本事项办结。",
                "Sau khi lưu sẽ vào gói bàn giao chưa gửi; xác nhận bàn giao không đóng việc này.",
              )
            : t(
                "本事项不加入已交出的交接包，仍由当前经办继续负责。",
                "Việc này không thêm vào gói đã gửi, người phụ trách hiện tại tiếp tục xử lý.",
              )}
        </p>
        <div className="modal-actions">
          <button type="button" className="button" onClick={cancel}>
            {t("取消", "Hủy")}
          </button>
          <button
            className="button primary"
            disabled={
              flowReadFailed || !title.trim() || !request.trim() || !due
            }
          >
            {t("保存申请，继续办理", "Lưu đề nghị và tiếp tục")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function AdminActions({ task }: { task: Task }) {
  const { t, role, act, flowReadFailed } = useWorkspace();
  const a = task.admin!;
  const [plan, setPlan] = useState(a.plan);
  const [result, setResult] = useState(a.result);
  const [note, setNote] = useState("");
  const [revision, setRevision] = useState(a.revision);
  const [closing, setClosing] = useState(false);
  const dirty = plan !== a.plan || result !== a.result || !!note;
  useUnsavedChanges(dirty);
  const handler =
    canHandle(role, task) && task.status !== "done" && !flowReadFailed;
  const approved =
    task.approvalDecision === "approved" &&
    task.decisionVersion === task.version;
  const run = (
    type: Exclude<AdminCommand["type"], "createAdmin">,
    value = "",
  ) => {
    if (!act({ type, taskId: task.id, revision, note: value })) return;
    setRevision(revision + 1);
    if (type === "saveAdminPlan") setPlan(plan.trim());
    if (type === "saveAdminResult") setResult(result.trim());
    setNote("");
    setClosing(false);
  };
  return (
    <section
      className="admin-case"
      aria-label={t("行政事项办理", "Xử lý công việc hành chính")}
    >
      <h3>{t(adminKinds[a.kind][0], adminKinds[a.kind][1])}</h3>
      <p className="muted small">
        {t(
          "保存申请 ≠ 提交审批 ≠ 执行 ≠ 办结。以下自由文本保留原语言；仅作本地合成办理记录。",
          "Lưu đề nghị ≠ gửi duyệt ≠ thực hiện ≠ đóng việc. Giữ nguyên ngôn ngữ văn bản; chỉ ghi xử lý mẫu cục bộ.",
        )}
      </p>
      <label className="form-field">
        {t("办理方案与依据", "Phương án và căn cứ")}
        <textarea
          aria-label={t("办理方案与依据", "Phương án và căn cứ")}
          maxLength={4000}
          value={plan}
          readOnly={!handler || approved || task.status === "approval"}
          onChange={(e) => {
            setPlan(e.target.value);
            setClosing(false);
          }}
        />
      </label>
      {handler && !approved && task.status !== "approval" && (
        <AdminPlanService
          taskId={task.id}
          plan={plan}
          onAdopt={(text) => {
            setPlan(text);
            setClosing(false);
          }}
        />
      )}
      {handler && !approved && task.status !== "approval" && (
        <div className="modal-actions">
          <button
            className="button"
            disabled={!plan.trim() || plan === a.plan}
            onClick={() => run("saveAdminPlan", plan)}
          >
            {t("保存方案", "Lưu phương án")}
          </button>
          <button
            className="button primary"
            disabled={dirty || !a.plan.trim()}
            onClick={() => run("submitAdmin")}
          >
            {t("提交方案审批", "Gửi duyệt phương án")}
          </button>
        </div>
      )}
      {approved && (
        <>
          <label className="form-field">
            {t("人工执行结果与依据", "Kết quả thực hiện thủ công và căn cứ")}
            <textarea
              aria-label={t(
                "人工执行结果与依据",
                "Kết quả thực hiện thủ công và căn cứ",
              )}
              maxLength={4000}
              value={result}
              readOnly={!handler || task.status !== "progress"}
              onChange={(e) => {
                setResult(e.target.value);
                setClosing(false);
              }}
            />
          </label>
          {handler && task.status === "progress" && (
            <div className="modal-actions">
              <button
                className="button"
                disabled={!result.trim() || result === a.result}
                onClick={() => run("saveAdminResult", result)}
              >
                {t("保存执行结果", "Lưu kết quả thực hiện")}
              </button>
              <button
                className="button primary"
                disabled={dirty || !a.result.trim()}
                onClick={() => setClosing(true)}
              >
                {t("办结此事项", "Đóng công việc này")}
              </button>
            </div>
          )}
          {handler && (
            <>
              <label className="form-field">
                {task.status === "waiting"
                  ? t("恢复办理依据", "Căn cứ tiếp tục xử lý")
                  : t("等待原因与后续跟进", "Lý do chờ và bước theo dõi")}
                <textarea
                  aria-label={
                    task.status === "waiting"
                      ? t("恢复办理依据", "Căn cứ tiếp tục xử lý")
                      : t("等待原因与后续跟进", "Lý do chờ và bước theo dõi")
                  }
                  maxLength={4000}
                  value={note}
                  onChange={(e) => {
                    setNote(e.target.value);
                    setClosing(false);
                  }}
                />
              </label>
              <button
                className="button"
                disabled={
                  !note.trim() || plan !== a.plan || result !== a.result
                }
                onClick={() =>
                  run(
                    task.status === "waiting" ? "resumeAdmin" : "waitAdmin",
                    note,
                  )
                }
              >
                {task.status === "waiting"
                  ? t("恢复执行", "Tiếp tục thực hiện")
                  : t("登记等待", "Ghi nhận chờ")}
              </button>
            </>
          )}
          {closing && (
            <div className="callout">
              <div>
                <p>
                  {t(
                    "仅确认本事项人工登记结果，不付款、不发送、不关闭其他业务。",
                    "Chỉ xác nhận kết quả thủ công việc này; không thanh toán, gửi ngoài hay đóng việc khác.",
                  )}
                </p>
                <div className="modal-actions">
                  <button className="button" onClick={() => setClosing(false)}>
                    {t("取消办结", "Hủy đóng việc")}
                  </button>
                  <button
                    className="button primary"
                    disabled={dirty || !a.result.trim()}
                    onClick={() => run("finishAdmin")}
                  >
                    {t("确认办结", "Xác nhận đóng việc")}
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
