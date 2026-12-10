import { useEffect, useRef, useState } from "react";
import { useUnsavedChanges, useWorkspace } from "./context";
import {
  recruitmentKey,
  type RecruitActor,
  type RecruitmentState,
} from "./recruitment";
import { candidateSeeds } from "./recruitmentData";
import { createServiceTask } from "./serviceTask";
import {
  appendCandidateRecord,
  appointmentState,
  appointmentSummary,
  appointmentTimes,
  candidateAnswer,
  candidateServiceAdapter,
  candidateServiceFrame,
  emptyCandidateSession,
  type AppointmentAction,
  type CandidateSession,
} from "./candidateServiceAdapter";

export function CandidateService({
  state,
  actor,
  candidate,
  draftVersion,
  originalNote,
  onAdopt,
}: {
  state: RecruitmentState;
  actor: RecruitActor;
  candidate: string;
  draftVersion: string;
  originalNote: string;
  onAdopt: (note: string) => void;
}) {
  const { role, lang, t, notify } = useWorkspace();
  const [session, setSession] = useState(emptyCandidateSession);
  const [slot, setSlot] = useState("");
  const [review, setReview] = useState("");
  const adoptedReview = useRef("");
  const workspace = recruitmentKey(
    typeof location === "undefined"
      ? null
      : new URLSearchParams(location.search).get("demo"),
  );
  const frame = candidateServiceFrame(
    state,
    role,
    actor,
    true,
    workspace,
    candidate,
    session,
    JSON.stringify([draftVersion, slot]),
  );
  const live = useRef(frame);
  live.current = frame;
  const [runner] = useState(() =>
    createServiceTask(candidateServiceAdapter, () => live.current),
  );
  const [, render] = useState(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      queueMicrotask(() => {
        if (!mounted.current) runner.dispose();
      });
    };
  }, [runner]);
  const stamp = JSON.stringify([frame, slot]);
  useEffect(() => {
    runner.read();
    adoptedReview.current = "";
    setReview("");
    render((n) => n + 1);
  }, [runner, stamp]);
  useUnsavedChanges(
    session.scoped ||
      session.discloseJd ||
      !!session.reply ||
      !!session.refs.length ||
      !!session.appointment.length ||
      !!slot ||
      !!review,
  );
  if (role !== "hr" || actor !== "coordinator") return null;
  const snapshot = runner.read(),
    busy = snapshot.state === "running";
  const index = lang === "zh" ? 0 : 1;
  const standard = state.jobs.find((j) => j.id === "hr")!.versions.at(-1)!;
  const record = state.candidates.find((c) => c.id === candidate)!;
  const seed = candidateSeeds.find((c) => c.id === candidate)!;
  const plan = appointmentState(session.appointment);
  const change = (patch: Partial<CandidateSession>) =>
    setSession((s) => ({ ...s, ...patch }));
  const replyChange = (patch: Partial<CandidateSession>) => {
    const next: CandidateSession = {
      ...session,
      ...patch,
      appointment: session.appointment.length
        ? [...session.appointment, { type: "reset" }]
        : [],
    };
    try {
      appointmentState(next.appointment);
      setSession(next);
    } catch {
      notify(
        t(
          "本次时段动作已达容量，未更改回复；请回原表单或结束本次会话。",
          "Đã hết dung lượng thao tác giờ; chưa đổi phản hồi, về biểu mẫu gốc hoặc kết thúc phiên.",
        ),
      );
    }
  };
  const event = (action: AppointmentAction) => {
    const next = [...session.appointment, action];
    try {
      appointmentState(next);
      change({ appointment: next });
    } catch {
      notify(
        t(
          "时段/前置确认无效，或超过 20 次会话动作；未修改记录。",
          "Giờ/xác nhận không hợp lệ hoặc quá 20 thao tác; không thay đổi.",
        ),
      );
    }
  };
  const message = (reason: string) => {
    if (reason === "delivered")
      return t(
        "已追加到原草稿依据，未保存；原评分和决定未修改。",
        "Đã thêm vào căn cứ nháp gốc, chưa lưu; không đổi điểm/quyết định.",
      );
    if (reason === "missing-reply")
      return t(
        "选择意向后须记录本次合成回复，不由系统推断同意。",
        "Chọn ý định cần ghi phản hồi mẫu lần này; không tự suy ra đồng ý.",
      );
    if (reason === "source-too-long")
      return t(
        "本次来源/记录超出服务容量，回原人工表单，不截断证据。",
        "Nguồn/bản ghi vượt dung lượng; dùng biểu mẫu gốc, không cắt bằng chứng.",
      );
    if (reason === "context-changed")
      return t(
        "来源、权限、输入或原草稿变化，旧结果失效，请重新准备。",
        "Nguồn, quyền, đầu vào hoặc nháp đổi; chuẩn bị lại.",
      );
    if (reason === "not-prepared")
      return t(
        "明确本次合成范围，补充信息后准备。",
        "Xác nhận phạm vi mẫu, bổ sung rồi chuẩn bị.",
      );
    return t(
      "范围/来源/时段或处理状态不满足；输入保留，请核对后重新准备。",
      "Phạm vi/nguồn/giờ hoặc trạng thái chưa đáp ứng; giữ đầu vào, kiểm tra rồi chuẩn bị lại.",
    );
  };
  return (
    <details
      className="rec-panel rec-form"
      aria-label={t("候选人服务 R4", "Dịch vụ ứng viên R4")}
    >
      <summary>
        {t(
          "咨询 → 意向初筛 → 约面建议 · R4",
          "Tư vấn → Ý định/sơ tuyển → Đề xuất lịch · R4",
        )}
      </summary>
      <p className="rec-hint">
        {t(
          "仅本地合成演练。答复与 HR 内部记录分开，不读取员工知识、联系方式或真实日历；不发送、不真实约成、不评分/录用。确认后仅追加原 R1 草稿依据，另点原保存；关闭/刷新失效。",
          "Chỉ diễn tập mẫu nội bộ. Tách trả lời khỏi ghi chú HR; không đọc tri thức nhân viên, liên hệ hay lịch thật. Không gửi/hẹn thật/chấm/tuyển. Chỉ thêm vào căn cứ nháp R1, lưu riêng; đóng/tải lại mất phiên.",
        )}
      </p>
      <fieldset disabled={busy} className="rec-form">
        <legend>
          {t("本次对象与可披露来源", "Đối tượng và nguồn được công bố lần này")}
        </legend>
        <fieldset className="rec-refs">
          <label>
            <input
              type="checkbox"
              style={{ flexShrink: 0 }}
              aria-label="R4 scope"
              checked={session.scoped}
              onChange={(e) => change({ scoped: e.target.checked })}
            />
            {t(
              `确认仅处理 ${candidate} 当前已核对合成材料（BGONE-R1-CHECKED-SYNTHETIC），不是候选人真实授权`,
              `Chỉ xử lý tài liệu mẫu hiện tại đã kiểm tra của ${candidate} (BGONE-R1-CHECKED-SYNTHETIC), không phải quyền thật`,
            )}
          </label>
          <label>
            <input
              type="checkbox"
              style={{ flexShrink: 0 }}
              aria-label="R4 disclosure"
              checked={session.discloseJd}
              onChange={(e) => change({ discloseJd: e.target.checked })}
            />
            {t(
              "本次允许将已按原流程确认物料的当前 JD 用作合成对外职责来源；已逐句核对，不授权内部知识",
              "Cho dùng JD hiện tại đã kiểm tra ấn phẩm theo quy trình gốc làm nguồn nhiệm vụ công bố mẫu; kiểm tra từng câu, không cho tri thức nội bộ",
            )}
          </label>
        </fieldset>
        <p className="rec-hint">
          {standard.materialApproved
            ? t(
                "原当前版本物料已确认；仍需上方本次披露确认。",
                "Ấn phẩm bản hiện tại đã kiểm tra; vẫn cần xác nhận công bố lần này.",
              )
            : t(
                "原当前版本物料尚未确认，职责答复保留待核；请回原岗位物料流程，不自动批准。",
                "Ấn phẩm hiện tại chưa kiểm tra; trả lời nhiệm vụ chờ xác minh, về quy trình gốc, không tự duyệt.",
              )}
        </p>
        <label>
          {t(
            "咨询主题（固定范围，不作自由问答）",
            "Chủ đề (phạm vi cố định, không hỏi đáp tự do)",
          )}
          <select
            aria-label="R4 topic"
            value={session.topic}
            onChange={(e) =>
              change({ topic: e.target.value as CandidateSession["topic"] })
            }
          >
            <option value="duties">{t("岗位职责", "Nhiệm vụ vị trí")}</option>
            <option value="salary">
              {t("工资口径/金额", "Cơ sở/số tiền lương")}
            </option>
            <option value="night-bus">{t("夜班班车", "Xe ca đêm")}</option>
          </select>
        </label>
        <label>
          {t(
            "初筛关注维度（仅岗位相关）",
            "Tiêu chí sơ tuyển (liên quan công việc)",
          )}
          <select
            aria-label="R4 criterion"
            value={session.criterion}
            onChange={(e) =>
              change({ criterion: Number(e.target.value), refs: [] })
            }
          >
            {standard.criteria.map((c, i) => (
              <option key={i} value={i}>
                {c.title[index]}
              </option>
            ))}
          </select>
        </label>
        <p>{standard.criteria[session.criterion]?.requirement[index]}</p>
        <fieldset className="rec-refs">
          <legend>
            {t(
              "人工选择当前自述依据（最多 2 段，非真实经历核验）",
              "Chọn căn cứ tự thuật hiện tại (tối đa 2 đoạn, chưa xác minh kinh nghiệm)",
            )}
          </legend>
          {record.paragraphs
            .filter((_, i) => seed.paragraphs[i].answered)
            .map((p) => (
              <label key={p.id}>
                <input
                  type="checkbox"
                  checked={session.refs.includes(p.id)}
                  disabled={
                    !session.refs.includes(p.id) && session.refs.length >= 2
                  }
                  onChange={(e) =>
                    change({
                      refs: e.target.checked
                        ? [...session.refs, p.id]
                        : session.refs.filter((id) => id !== p.id),
                    })
                  }
                />
                {p.id}
              </label>
            ))}
        </fieldset>
        <label>
          {t("人工记录本次合成意向", "Ghi ý định mẫu lần này thủ công")}
          <select
            aria-label="R4 intent"
            value={session.intent}
            onChange={(e) =>
              replyChange({
                intent: e.target.value as CandidateSession["intent"],
              })
            }
          >
            <option value="unknown">
              {t("未明确/未回复", "Chưa rõ/chưa trả lời")}
            </option>
            <option value="interested">
              {t("有意继续了解", "Muốn tìm hiểu tiếp")}
            </option>
            <option value="clarify">
              {t("需澄清后决定", "Cần làm rõ trước")}
            </option>
            <option value="declined">
              {t("本次不继续", "Không tiếp tục lần này")}
            </option>
          </select>
        </label>
        <label>
          {t(
            "本次合成回复原文（不作指令或真实性证明）",
            "Nguyên văn phản hồi mẫu (không phải lệnh/bằng chứng sự thật)",
          )}
          <textarea
            aria-label="R4 reply"
            maxLength={400}
            value={session.reply}
            onChange={(e) => replyChange({ reply: e.target.value })}
          />
        </label>
        <label>
          {t("拟议时段 · 越南当地时间", "Giờ đề xuất · Giờ Việt Nam")}
          <input
            aria-label="R4 slot"
            type="datetime-local"
            value={slot}
            onChange={(e) => setSlot(e.target.value)}
          />
        </label>
        <button
          type="button"
          className="button"
          disabled={
            !appointmentTimes(slot) ||
            (plan?.slot === slot && plan.status !== "cancelled")
          }
          onClick={() => event({ type: "propose", slot })}
        >
          {t(
            "提出 / 改期（清除旧确认）",
            "Đề xuất / đổi giờ (xóa xác nhận cũ)",
          )}
        </button>
        {plan && (
          <>
            <p>
              {appointmentTimes(plan.slot)!.vietnam}
              <br />
              {appointmentTimes(plan.slot)!.china}
            </p>
            <fieldset className="rec-refs">
              <label>
                <input
                  aria-label="R4 available"
                  type="checkbox"
                  style={{ flexShrink: 0 }}
                  disabled={plan.status === "cancelled"}
                  checked={plan.available}
                  onChange={(e) =>
                    event({ type: "availability", checked: e.target.checked })
                  }
                />
                {t(
                  "人工核对本次面试官时段可用（不查真实日历）",
                  "Kiểm tra thủ công người phỏng vấn rảnh lần này (không đọc lịch thật)",
                )}
              </label>
              <label>
                <input
                  aria-label="R4 consent"
                  type="checkbox"
                  style={{ flexShrink: 0 }}
                  disabled={plan.status === "cancelled"}
                  checked={plan.consent}
                  onChange={(e) =>
                    event({ type: "consent", checked: e.target.checked })
                  }
                />
                {t(
                  "记录本次合成候选人同意该时段（不是已送达）",
                  "Ghi ứng viên mẫu đồng ý giờ này (không phải đã gửi)",
                )}
              </label>
            </fieldset>
            <div className="rec-actions">
              <button
                type="button"
                className="button"
                disabled={
                  session.intent !== "interested" ||
                  !session.reply.trim() ||
                  !plan.available ||
                  !plan.consent ||
                  plan.status !== "pending"
                }
                onClick={() => event({ type: "accept", reply: session.reply })}
              >
                {t(
                  "记录站内合成接受（未发送）",
                  "Ghi chấp nhận mô phỏng nội bộ (chưa gửi)",
                )}
              </button>
              <button
                type="button"
                className="button"
                disabled={plan.status === "cancelled"}
                onClick={() => event({ type: "cancel" })}
              >
                {t("取消本次合成安排", "Hủy sắp xếp mẫu lần này")}
              </button>
            </div>
          </>
        )}
        {session.appointment.length > 0 && (
          <details className="rec-question">
            <summary>
              {t(
                "本次原时段/改期记录（仅会话）",
                "Lịch sử giờ/đổi giờ lần này (chỉ trong phiên)",
              )}
            </summary>
            {session.appointment.map((e, i) => (
              <p key={i}>
                {i + 1}. {e.type}
                {e.type === "propose"
                  ? ` · ${appointmentTimes(e.slot)!.vietnam} / ${appointmentTimes(e.slot)!.china}`
                  : e.type === "availability" || e.type === "consent"
                    ? ` · ${e.checked}`
                    : ""}
              </p>
            ))}
          </details>
        )}
        <div className="rec-actions">
          <button
            type="button"
            className="button"
            onClick={() => {
              adoptedReview.current = "";
              setReview("");
              runner.prepare();
              render((n) => n + 1);
            }}
          >
            {t("准备候选服务", "Chuẩn bị dịch vụ ứng viên")}
          </button>
          <button
            type="button"
            className="button primary"
            disabled={snapshot.state !== "prepared" || !!snapshot.reason}
            onClick={async () => {
              const pending = runner.run();
              render((n) => n + 1);
              await pending;
              if (mounted.current) render((n) => n + 1);
            }}
          >
            {t("运行本地候选服务", "Chạy dịch vụ ứng viên cục bộ")}
          </button>
        </div>
      </fieldset>
      <p className="rec-hint">
        R4-CANDIDATE-1 · local-rules · {snapshot.state} · {snapshot.attempt}
      </p>
      {snapshot.reason && (
        <p role="status" className="rec-warning">
          {message(snapshot.reason)}
        </p>
      )}
      {snapshot.result && frame && (
        <>
          <label>
            {t("候选答复草稿（未发送）", "Nháp trả lời ứng viên (chưa gửi)")}
            <textarea
              readOnly
              aria-label="R4 public answer"
              value={candidateAnswer(frame.input)[index]}
            />
          </label>
          <p className="rec-warning">
            {t(
              "下方为 HR 内部初筛/约面记录，不是给候选人的答复。",
              "Bên dưới là ghi chú sơ tuyển/lịch nội bộ HR, không phải trả lời cho ứng viên.",
            )}
          </p>
          <p role="status">{appointmentSummary(frame.input)[index]}</p>
          <label>
            {t(
              "本次完整内部记录（未采用）",
              "Bản ghi nội bộ đầy đủ (chưa áp dụng)",
            )}
            <textarea
              readOnly
              aria-label="R4 internal result"
              value={snapshot.result.text}
            />
          </label>
          {snapshot.result.evidence.map((e, i) => (
            <details className="rec-question" key={i}>
              <summary>
                {e.ref} · {e.field}
              </summary>
              <p>{e.value}</p>
            </details>
          ))}
          {snapshot.state === "needs_review" && (
            <>
              <label>
                {t("本次服务人工复核说明", "Ghi chú kiểm tra dịch vụ lần này")}
                <textarea
                  aria-label="R4 review"
                  maxLength={1000}
                  value={review}
                  onChange={(e) => setReview(e.target.value)}
                />
              </label>
              <div className="rec-actions">
                <button
                  type="button"
                  className="button"
                  onClick={() => {
                    runner.reject();
                    setReview("");
                    adoptedReview.current = "";
                    render((n) => n + 1);
                  }}
                >
                  {t("退回候选服务", "Trả lại dịch vụ ứng viên")}
                </button>
                <button
                  type="button"
                  className="button primary"
                  disabled={!review.trim()}
                  onClick={() => {
                    if (runner.review(review))
                      adoptedReview.current = review.trim();
                    render((n) => n + 1);
                  }}
                >
                  {t("确认候选服务复核", "Xác nhận kiểm tra dịch vụ")}
                </button>
              </div>
            </>
          )}
          {snapshot.state === "completed" && (
            <button
              type="button"
              className="button primary"
              onClick={() => {
                try {
                  const current = runner.read();
                  if (!current.result || current.state !== "completed") return;
                  const next = appendCandidateRecord(
                    originalNote,
                    current.result,
                    adoptedReview.current,
                  );
                  if (runner.deliver()) onAdopt(next);
                  adoptedReview.current = "";
                  setReview("");
                  render((n) => n + 1);
                } catch {
                  notify(
                    t(
                      "原依据加本次记录超过容量或复核失效；未带回、不截断，请回原表单核对。",
                      "Căn cứ gốc cộng bản ghi vượt dung lượng hoặc kiểm tra hết hiệu lực; chưa áp dụng, không cắt, về biểu mẫu gốc.",
                    ),
                  );
                }
              }}
            >
              {t(
                "追加原草稿依据（不改评分、不保存）",
                "Thêm vào căn cứ nháp gốc (không đổi điểm/không lưu)",
              )}
            </button>
          )}
        </>
      )}
    </details>
  );
}
