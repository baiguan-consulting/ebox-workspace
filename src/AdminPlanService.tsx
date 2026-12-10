import { useEffect, useRef, useState } from "react";
import { useUnsavedChanges, useWorkspace } from "./context";
import { employeeAccessScope } from "./employeeAccess";
import {
  adminPlanAdapter,
  adminPlanFrame,
  emptyAdminPlanDraft,
  serviceCapabilities,
} from "./adminPlanAdapter";
import { createServiceTask, type ServiceSnapshot } from "./serviceTask";

export function AdminPlanService({
  taskId,
  plan,
  onAdopt,
}: {
  taskId: string;
  plan: string;
  onAdopt: (text: string) => void;
}) {
  const { t, role, flow, flowReadFailed } = useWorkspace();
  const [draft, setDraft] = useState(emptyAdminPlanDraft);
  const [note, setNote] = useState("");
  const workspace = employeeAccessScope(
    typeof location === "undefined" ? "" : location.search,
  );
  const frame = adminPlanFrame(
    flow,
    role,
    flowReadFailed === false,
    workspace,
    taskId,
    plan,
    draft,
  );
  const live = useRef(frame);
  live.current = frame;
  const [runner] = useState(() =>
    createServiceTask(serviceCapabilities["admin-plan"], () => live.current),
  );
  const [snapshot, setSnapshot] = useState<ServiceSnapshot>(() =>
    runner.read(),
  );
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // StrictMode replays setup before this microtask; real unmounts dispose the session.
      queueMicrotask(() => {
        if (!mounted.current) runner.dispose();
      });
    };
  }, [runner]);
  const stamp = JSON.stringify(frame);
  useEffect(() => {
    setSnapshot(runner.read());
  }, [runner, stamp]);
  useUnsavedChanges(
    Object.values(draft).some(Boolean) ||
      !!note ||
      snapshot.state === "running",
  );
  const refresh = () => setSnapshot(runner.read());
  const states = {
    prepared: t("准备输入", "Chuẩn bị đầu vào"),
    running: t("规则处理中", "Đang xử lý quy tắc"),
    needs_review: t("待人工复核", "Chờ kiểm tra thủ công"),
    blocked: t("已阻断", "Đã chặn"),
    failed: t("处理失败", "Xử lý thất bại"),
    completed: t("已复核，尚未保存业务", "Đã kiểm tra, chưa lưu nghiệp vụ"),
  };
  const reasons: Record<string, string> = {
    "not-prepared": t(
      "请补齐输入并准备任务。",
      "Bổ sung đầu vào rồi chuẩn bị tác vụ.",
    ),
    "missing-input": t(
      "范围、步骤和人工依据均必填；不自动补造。",
      "Cần phạm vi, các bước và căn cứ; không tự bịa.",
    ),
    "input-too-long": t(
      "每项最多 1000 字，保留输入后修改。",
      "Mỗi mục tối đa 1000 ký tự; sửa đầu vào đã giữ.",
    ),
    "context-changed": t(
      "对象、权限或输入已变化；旧结果失效，请重新准备。",
      "Đối tượng, quyền hoặc đầu vào đã đổi; chuẩn bị lại.",
    ),
    "not-authorized": t(
      "当前对象不可办理或读取受阻。",
      "Không được xử lý đối tượng hoặc lỗi đọc.",
    ),
    "prepare-failed": t(
      "准备失败，输入保留，可重新准备。",
      "Chuẩn bị thất bại; giữ đầu vào, có thể thử lại.",
    ),
    "processing-failed": t(
      "处理失败，输入保留，可重新准备。",
      "Xử lý thất bại; giữ đầu vào, có thể thử lại.",
    ),
    "invalid-result": t(
      "结果无效或超出原方案容量；请缩短输入后重试，不截断依据。",
      "Kết quả lỗi hoặc vượt dung lượng phương án; rút ngắn rồi thử lại, không cắt căn cứ.",
    ),
    delivered: t(
      "已带回上方原方案，尚未保存、提交审批或执行。",
      "Đã đưa về phương án bên trên; chưa lưu, gửi duyệt hay thực hiện.",
    ),
  };
  // Revalidate before rendering too: effects must not expose a stale result for one frame.
  const visible = runner.read();
  if (!frame) return null;
  const busy = visible.state === "running";
  return (
    <details
      className="panel"
      aria-label={t("共用服务任务 C1", "Tác vụ dịch vụ chung C1")}
    >
      <summary>
        {t("整理行政方案 · 共用服务 C1", "Soạn phương án · Dịch vụ chung C1")}
      </summary>
      <p className="muted small">
        {t(
          "仅本地规则整理，不判断维修可行性、采购价格或法律效力。输入仅当前获准事项与下列人工内容；不读取员工册、材料库或历史全文。任务仅本次面板会话有效，刷新/关闭不恢复。",
          "Chỉ sắp xếp theo quy tắc cục bộ, không xác minh sửa chữa, giá mua hay pháp lý. Chỉ đọc việc được phép và đầu vào thủ công, không đọc danh bạ, tài liệu hay toàn bộ lịch sử. Tác vụ hết khi đóng/tải lại.",
        )}
      </p>
      <p className="muted small">
        {taskId} · {adminPlanAdapter.version} · local-rules ·{" "}
        {states[visible.state]} · {visible.attempt}
      </p>
      <fieldset disabled={busy} className="em-edit">
        {(
          [
            ["scope", t("服务对象与范围", "Đối tượng và phạm vi")],
            ["steps", t("拟办理步骤", "Các bước dự kiến")],
            ["basis", t("人工核对依据", "Căn cứ kiểm tra thủ công")],
          ] as const
        ).map(([key, label]) => (
          <label className="form-field" key={key}>
            {label}
            <textarea
              aria-label={label}
              maxLength={1000}
              value={draft[key]}
              onChange={(e) => {
                setDraft({ ...draft, [key]: e.target.value });
                setNote("");
              }}
            />
          </label>
        ))}
        <div className="modal-actions">
          <button
            className="button"
            type="button"
            onClick={() => {
              runner.prepare();
              setNote("");
              refresh();
            }}
          >
            {t("准备 / 重新准备任务", "Chuẩn bị / chuẩn bị lại tác vụ")}
          </button>
          <button
            className="button primary"
            type="button"
            disabled={visible.state !== "prepared" || !!visible.reason}
            onClick={async () => {
              const pending = runner.run();
              refresh();
              await pending;
              if (mounted.current) refresh();
            }}
          >
            {t("运行本地规则", "Chạy quy tắc cục bộ")}
          </button>
        </div>
      </fieldset>
      {visible.reason && (
        <p role="status" className="muted small">
          {reasons[visible.reason] || reasons["context-changed"]}
        </p>
      )}
      {visible.result && (
        <>
          <label className="form-field">
            {t("本次整理结果（未采用）", "Kết quả lần này (chưa áp dụng)")}
            <textarea readOnly value={visible.result.text} />
          </label>
          <details>
            <summary>{t("查看受控依据", "Xem căn cứ được phép")}</summary>
            {visible.result.evidence.map((e, i) => (
              <p className="muted small" key={i}>
                {e.ref} · {e.field}: {e.value}
              </p>
            ))}
          </details>
          {visible.state === "needs_review" && (
            <>
              <label className="form-field">
                {t("人工复核说明", "Ghi chú kiểm tra thủ công")}
                <textarea
                  aria-label={t("人工复核说明", "Ghi chú kiểm tra thủ công")}
                  maxLength={1000}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              <div className="modal-actions">
                <button
                  className="button"
                  type="button"
                  onClick={() => {
                    runner.reject();
                    setNote("");
                    refresh();
                  }}
                >
                  {t("退回本次结果", "Trả lại kết quả này")}
                </button>
                <button
                  className="button primary"
                  type="button"
                  disabled={!note.trim()}
                  onClick={() => {
                    runner.review(note);
                    refresh();
                  }}
                >
                  {t("确认本次复核", "Xác nhận kiểm tra lần này")}
                </button>
              </div>
            </>
          )}
          {visible.state === "completed" && (
            <>
              <p className="muted small">
                {visible.review?.actor} · {visible.review?.note}
              </p>
              <button
                className="button primary"
                type="button"
                disabled={visible.delivered}
                onClick={() => {
                  const result = runner.deliver();
                  if (result) {
                    onAdopt(result.text);
                    setDraft(emptyAdminPlanDraft());
                    setNote("");
                  }
                  refresh();
                }}
              >
                {t("带回原方案（不保存）", "Đưa về phương án gốc (không lưu)")}
              </button>
            </>
          )}
        </>
      )}
      <p className="muted small">
        {t(
          "带回会替换上方未保存方案；原方案须另点保存，再独立提交审批。未连接模型、后台、外发或付款。",
          "Đưa về sẽ thay phương án chưa lưu bên trên; phải lưu riêng rồi gửi duyệt. Không kết nối mô hình, máy chủ, gửi ngoài hay thanh toán.",
        )}
      </p>
    </details>
  );
}
