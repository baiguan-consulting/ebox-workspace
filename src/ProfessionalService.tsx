import { useEffect, useRef, useState } from "react";
import { useUnsavedChanges, useWorkspace } from "./context";
import { employeeAccessScope } from "./employeeAccess";
import { createServiceTask, type ServiceSnapshot } from "./serviceTask";
import {
  acceptProfessional,
  assignProfessional,
  changeProfessionalDraft,
  configureProfessional,
  newProfessionalSession,
  professionalAdapter,
  professionalCheck,
  professionalFrame,
  professionalRuleVersions,
  readProfessionalPacket,
  reviewProfessional,
  revokeProfessional,
  submitProfessional,
  type Fact,
  type ProfessionalDomain,
  type ProfessionalSession,
} from "./professionalFoundation";

const labels: Record<string, [string, string]> = {
  baseSalary: ["基本工资（整数 VND）", "Lương cơ bản (VND nguyên)"],
  allowance: ["津贴（整数 VND）", "Phụ cấp (VND nguyên)"],
  bonus: ["奖金（整数 VND）", "Thưởng (VND nguyên)"],
  workLocation: ["工作地点与区域映射", "Địa điểm và phân vùng"],
  residency: ["居民身份与扣除依据", "Cư trú và căn cứ giảm trừ"],
  insuranceScope: ["保险适用范围", "Phạm vi bảo hiểm"],
  jobCategory: ["岗位资格与适用制度", "Loại vị trí và chế độ"],
  contract: ["合同与双方说法", "Hợp đồng và lời trình bày"],
  actualHours: ["实际工时与加班记录", "Giờ thực tế và tăng ca"],
  eventDate: ["事件日期（YYYY-MM-DD）", "Ngày sự kiện (YYYY-MM-DD)"],
};

// Use the root's memory identity, not its contents: ordinary role switching clears pageMemory.
// This private cache lives only with that root/tab; all outputs still pass domain authorization.
const sessions = new WeakMap<
  Map<string, unknown>,
  Map<string, ProfessionalSession>
>();
function sessionMemory(owner: Map<string, unknown>) {
  let memory = sessions.get(owner);
  if (!memory) {
    memory = new Map();
    sessions.set(owner, memory);
  }
  return memory;
}

export function ProfessionalFoundation() {
  const { t, role, pageMemory, flowReadFailed } = useWorkspace();
  const workspace = employeeAccessScope(
    typeof location === "undefined" ? "" : location.search,
  );
  const memory = sessionMemory(pageMemory);
  const [session, setSession] = useState<ProfessionalSession>(
    () => memory.get(workspace) || newProfessionalSession(workspace),
  );
  const [note, setNote] = useState("");
  const [due, setDue] = useState("");
  const [error, setError] = useState(false);
  const [, tick] = useState(0);
  const current = useRef({
    session,
    role,
    workspace,
    ready: flowReadFailed === false,
  });
  current.current = {
    session,
    role,
    workspace,
    ready: flowReadFailed === false,
  };
  const [runner] = useState(() =>
    createServiceTask(professionalAdapter, () => {
      const c = current.current;
      return professionalFrame(
        c.session,
        c.role,
        c.workspace,
        c.ready,
        Date.now(),
      );
    }),
  );
  const [, setSnapshot] = useState<ServiceSnapshot>(() => runner.read());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    const timer = setInterval(() => tick((v) => v + 1), 5000);
    return () => {
      mounted.current = false;
      clearInterval(timer);
      queueMicrotask(() => {
        if (!mounted.current) runner.dispose();
      });
    };
  }, [runner]);
  const now = Date.now(),
    ready = flowReadFailed === false;
  const frame = professionalFrame(session, role, workspace, ready, now);
  const packet = readProfessionalPacket(session, role, workspace, ready, now);
  const visible = runner.read();
  const check = frame ? professionalCheck(frame.input) : null;
  useUnsavedChanges(
    !!note ||
      !!due ||
      visible.state === "running" ||
      (visible.state === "needs_review" && !packet),
  );
  const refresh = () => setSnapshot(runner.read());
  const save = (next: ProfessionalSession) => {
    memory.set(workspace, next);
    setSession(next);
    setNote("");
    setDue("");
    setError(false);
  };
  const action = (fn: () => ProfessionalSession) => {
    try {
      save(fn());
    } catch {
      setError(true);
    }
  };
  const edit = (field: string, patch: Partial<Fact>) =>
    action(() =>
      changeProfessionalDraft(session, role, workspace, ready, Date.now(), {
        ...session.draft,
        facts: session.draft.facts.map((f) =>
          f.field === field ? { ...f, ...patch } : f,
        ),
      }),
    );
  const packetStates = {
    needs_review: t("待独立复核", "Chờ kiểm tra độc lập"),
    returned: t("已退回补正", "Đã trả lại bổ sung"),
    reviewed: t(
      "缺口包已复核，未接手",
      "Đã kiểm tra thiếu sót, chưa tiếp nhận",
    ),
    accepted: t("站内待补任务已接手", "Đã nhận việc bổ sung nội bộ"),
  };
  return (
    <section
      className="panel professional-service"
      aria-label="L1 professional foundation"
    >
      <h2>
        {t(
          "薪酬 / 劳法 · 事实与依据共用任务",
          "Lương / pháp lý · Tác vụ sự kiện và căn cứ",
        )}
      </h2>
      <p className="muted small">
        {t(
          "仅本地合成框架。专业结果始终阻断；不计算法定税保、净薪或法律结论。职责、草稿、接手包仅当前标签会话，切身份可交接，刷新全部失效。没有新增持久化结构。",
          "Chỉ là khung mô phỏng cục bộ. Luôn chặn kết quả chuyên môn; chưa tính thuế, bảo hiểm, thực lĩnh hay kết luận pháp lý. Phạm vi, bản nháp và bàn giao chỉ trong thẻ hiện tại; đổi vai trò được, tải lại sẽ mất. Không thêm lưu trữ lâu dài.",
        )}
      </p>
      <p className="muted small">
        {t(
          "S1 七类规则仍待专业核验，两个版本均只是核验请求。材料核对、规则审核、个案专业复核和业务批准是不同动作；本次仅办理材料/缺口接手。",
          "Bảy nhóm quy tắc S1 chưa được chuyên gia xác minh; cả hai phiên bản chỉ là yêu cầu. Kiểm tra hồ sơ, duyệt quy tắc, tư vấn vụ việc và duyệt nghiệp vụ khác nhau; lần này chỉ bàn giao thiếu sót.",
        )}
      </p>
      {role === "hr" && ready && (
        <>
          <div className="em-edit">
            <label className="form-field">
              {t(
                "合成服务域（切换清空旧事实与范围）",
                "Miền mô phỏng (đổi sẽ xóa sự kiện và phạm vi)",
              )}
              <select
                aria-label="L1 domain"
                value={session.draft.domain}
                onChange={(e) =>
                  action(() =>
                    configureProfessional(
                      session,
                      role,
                      e.target.value as ProfessionalDomain,
                      session.draft.period,
                    ),
                  )
                }
              >
                <option value="payroll">
                  {t("薪酬 PAY-01 / LAB-E001", "Lương PAY-01 / LAB-E001")}
                </option>
                <option value="labor">
                  {t("用工 LAB-CASE-001", "Lao động LAB-CASE-001")}
                </option>
              </select>
            </label>
            <label className="form-field">
              {t(
                "适用期间（月；切换须重录事实/授权）",
                "Kỳ áp dụng (tháng; đổi cần nhập và giao quyền lại)",
              )}
              <input
                type="month"
                aria-label="L1 period"
                value={session.draft.period}
                onChange={(e) =>
                  action(() =>
                    configureProfessional(
                      session,
                      role,
                      session.draft.domain,
                      e.target.value,
                    ),
                  )
                }
              />
            </label>
          </div>
          <p className="muted small">
            {t(
              "普通 HR、主管和接任无默认薪酬权限。下列分配仅授权本次独立合成对象/期间/列示字段：HR 准备；接任独立核对缺口/出处并接手，不读取金额或原文。不是现实自授权或专业资质认证。",
              "HR, quản lý và người tiếp nhận không mặc nhiên được xem lương. Phân công chỉ cho đối tượng/kỳ/trường mô phỏng: HR chuẩn bị; người tiếp nhận kiểm tra thiếu sót/nguồn, không đọc số tiền hay nguyên văn. Không phải tự cấp quyền thực tế hoặc chứng nhận chuyên môn.",
            )}
          </p>
          <div className="modal-actions">
            <button
              className="button"
              onClick={() =>
                action(() =>
                  assignProfessional(
                    session,
                    role,
                    workspace,
                    ready,
                    Date.now(),
                  ),
                )
              }
            >
              {t(
                "分配本次合成职责（30分钟）",
                "Phân công mô phỏng lần này (30 phút)",
              )}
            </button>
            <button
              className="button"
              disabled={!session.grant}
              onClick={() => action(() => revokeProfessional(session, role))}
            >
              {t("撤销本次范围", "Thu hồi phạm vi lần này")}
            </button>
          </div>
        </>
      )}
      {!frame && !packet && (
        <p role="status">
          {t(
            "无当前有效职责，或输入/期间/授权已变化：不提供事实、金额、来源或旧接手包。需 HR 明确分配后重新处理；管理层不自动获得明细。",
            "Không có nhiệm vụ hợp lệ hoặc đầu vào/kỳ/quyền đã đổi: không cung cấp sự kiện, số tiền, nguồn hay hồ sơ cũ. Cần HR phân công và xử lý lại; quản lý không tự có chi tiết.",
          )}
        </p>
      )}
      {frame && (
        <>
          <p className="muted small">
            {frame.object.id} · {frame.input.period} · input v
            {frame.input.revision} · {frame.input.ruleVersion} ·{" "}
            {professionalAdapter.version} · local-rules
          </p>
          <p className="muted small">
            {t("本次字段范围", "Trường được phép")}:{" "}
            {session.grant!.fields.join(", ")} ·{" "}
            {t(
              "本次合成复核：接任角色",
              "Kiểm tra mô phỏng: vai trò tiếp nhận",
            )}
          </p>
          {frame.input.domain === "payroll" && (
            <button
              className="button"
              onClick={() =>
                action(() =>
                  changeProfessionalDraft(
                    session,
                    role,
                    workspace,
                    ready,
                    Date.now(),
                    {
                      ...session.draft,
                      facts: session.draft.facts.map((f) => {
                        const amounts: Record<string, string> = {
                          baseSalary: "10000000",
                          allowance: "1000000",
                          bonus: "500000",
                        };
                        return f.field in amounts
                          ? {
                              ...f,
                              value: amounts[f.field],
                              ref: `S1/PAY-01/${f.field}`,
                              status: "checked",
                            }
                          : f;
                      }),
                    },
                  ),
                )
              }
            >
              {t(
                "载入 S1 三项合成收入（不补税保）",
                "Nạp ba khoản thu nhập S1 (không điền thuế/bảo hiểm)",
              )}
            </button>
          )}
          <fieldset className="em-edit" disabled={visible.state === "running"}>
            <legend>
              {t(
                "逐项事实与出处（核对不等于专业核验）",
                "Sự kiện và nguồn (không phải xác minh chuyên môn)",
              )}
            </legend>
            {frame.input.facts.map((f) => (
              <div key={f.field}>
                <label className="form-field">
                  {t(...labels[f.field])}
                  <input
                    aria-label={`L1 value ${f.field}`}
                    maxLength={200}
                    value={f.value}
                    onChange={(e) =>
                      edit(f.field, {
                        value: e.target.value,
                        status: "unverified",
                      })
                    }
                  />
                </label>
                <label className="form-field">
                  {t("出处 / 合成材料位置", "Nguồn / vị trí hồ sơ mô phỏng")}
                  <input
                    aria-label={`L1 ref ${f.field}`}
                    maxLength={200}
                    value={f.ref}
                    onChange={(e) =>
                      edit(f.field, {
                        ref: e.target.value,
                        status: "unverified",
                      })
                    }
                  />
                </label>
                <label className="form-field">
                  {t("事实状态", "Trạng thái sự kiện")}
                  <select
                    aria-label={`L1 status ${f.field}`}
                    value={f.status}
                    onChange={(e) =>
                      edit(f.field, {
                        status: e.target.value as Fact["status"],
                      })
                    }
                  >
                    <option value="unverified">
                      {t("待核对", "Chưa kiểm tra")}
                    </option>
                    <option value="checked">
                      {t("人工已核对本条", "Đã kiểm tra mục này")}
                    </option>
                    <option value="conflict">
                      {t("存在冲突", "Có mâu thuẫn")}
                    </option>
                  </select>
                </label>
              </div>
            ))}
            <label className="form-field">
              {t(
                "规则请求包版本（均未专业审核）",
                "Phiên bản yêu cầu (đều chưa duyệt chuyên môn)",
              )}
              <select
                aria-label="L1 rule version"
                value={frame.input.ruleVersion}
                onChange={(e) =>
                  action(() =>
                    changeProfessionalDraft(
                      session,
                      role,
                      workspace,
                      ready,
                      Date.now(),
                      { ...session.draft, ruleVersion: e.target.value },
                    ),
                  )
                }
              >
                {professionalRuleVersions.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          </fieldset>
          <p role="status">
            {t(
              "正式结果：已阻断；收入输入汇总：",
              "Kết quả chính thức: đã chặn; tổng đầu vào thu nhập: ",
            )}
            {check!.incomeSum === null
              ? t("未知，不按零", "Chưa rõ, không coi là 0")
              : `${check!.incomeSum.toLocaleString("en-US")} VND`}{" "}
            ·{" "}
            {t(
              "PIT / 保险 / 净薪 / 企业最终成本 / 法律结论：均未出具",
              "PIT / bảo hiểm / thực lĩnh / chi phí cuối / kết luận pháp lý: chưa có",
            )}
          </p>
          <div className="modal-actions">
            <button
              className="button"
              disabled={visible.state === "running"}
              onClick={async () => {
                if (runner.prepare()) {
                  const pending = runner.run();
                  refresh();
                  await pending;
                }
                if (mounted.current) refresh();
              }}
            >
              {t("运行事实与依据检查", "Chạy kiểm tra sự kiện và căn cứ")}
            </button>
            <button
              className="button primary"
              disabled={
                visible.state !== "needs_review" ||
                !visible.result ||
                (!!packet && packet.state !== "returned")
              }
              onClick={() =>
                action(() => {
                  const latest = runner.read();
                  if (latest.state !== "needs_review" || !latest.result)
                    throw Error("stale");
                  return submitProfessional(
                    session,
                    role,
                    workspace,
                    ready,
                    Date.now(),
                    latest.result,
                  );
                })
              }
            >
              {t(
                "提交缺口包供独立复核",
                "Gửi hồ sơ thiếu sót để kiểm tra độc lập",
              )}
            </button>
          </div>
          {visible.reason && visible.reason !== "not-prepared" && (
            <p role="status">
              {t(
                "当前任务已阻断/失效或失败；输入保留，请重新运行。",
                "Tác vụ bị chặn/hết hiệu lực hoặc lỗi; giữ đầu vào, hãy chạy lại.",
              )}
            </p>
          )}
          {visible.result && (
            <label className="form-field">
              {t(
                "检查结果（不是专业结论）",
                "Kết quả kiểm tra (không phải kết luận chuyên môn)",
              )}
              <textarea
                aria-label="L1 check result"
                readOnly
                rows={10}
                value={visible.result.text}
              />
            </label>
          )}
        </>
      )}
      {packet && (
        <>
          <h3>{packetStates[packet.state]}</h3>
          <label className="form-field">
            {t(
              "受限接手包（无金额/原文）",
              "Hồ sơ giới hạn (không số tiền/nguyên văn)",
            )}
            <textarea
              aria-label="L1 packet"
              readOnly
              rows={10}
              value={packet.result.text}
            />
          </label>
          <details>
            <summary>
              {t(
                "逐项最小出处与核对状态",
                "Nguồn tối thiểu và trạng thái từng mục",
              )}
            </summary>
            {packet.result.evidence.map((e, i) => (
              <p className="muted small" key={i}>
                {e.field} · {e.ref} · {e.value}
              </p>
            ))}
          </details>
          <p className="muted small">
            {t("准备人", "Người chuẩn bị")}: {packet.author} ·{" "}
            {packet.reviewer || "—"} · {packet.note}
          </p>
          {role === "successor" && packet.state === "needs_review" && (
            <>
              <label className="form-field">
                {t(
                  "独立材料/缺口复核说明",
                  "Ghi chú kiểm tra hồ sơ/thiếu sót độc lập",
                )}
                <textarea
                  aria-label="L1 review note"
                  maxLength={1000}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              <div className="modal-actions">
                <button
                  className="button"
                  disabled={!note.trim()}
                  onClick={() =>
                    action(() =>
                      reviewProfessional(
                        session,
                        role,
                        workspace,
                        ready,
                        Date.now(),
                        "return",
                        note,
                      ),
                    )
                  }
                >
                  {t("退回补正", "Trả lại bổ sung")}
                </button>
                <button
                  className="button primary"
                  disabled={!note.trim()}
                  onClick={() =>
                    action(() =>
                      reviewProfessional(
                        session,
                        role,
                        workspace,
                        ready,
                        Date.now(),
                        "review",
                        note,
                      ),
                    )
                  }
                >
                  {t(
                    "确认缺口包复核（非专业通过）",
                    "Xác nhận hồ sơ thiếu sót (không duyệt chuyên môn)",
                  )}
                </button>
              </div>
            </>
          )}
          {role === "successor" && packet.state === "reviewed" && (
            <>
              <label className="form-field">
                {t(
                  "本次接手期限（越南日期，不早于今天）",
                  "Hạn tiếp nhận (ngày Việt Nam, không trước hôm nay)",
                )}
                <input
                  type="date"
                  aria-label="L1 due"
                  value={due}
                  onChange={(e) => setDue(e.target.value)}
                />
              </label>
              <button
                className="button primary"
                disabled={!due}
                onClick={() =>
                  action(() =>
                    acceptProfessional(
                      session,
                      role,
                      workspace,
                      ready,
                      Date.now(),
                      due,
                    ),
                  )
                }
              >
                {t(
                  "接收站内待补任务（不外发）",
                  "Nhận việc bổ sung nội bộ (không gửi ngoài)",
                )}
              </button>
            </>
          )}
          {packet.state === "accepted" && (
            <p role="status">
              {t(
                "当前接手人：接任角色；期限",
                "Người nhận: vai trò tiếp nhận; hạn",
              )}
              : {packet.due} ·{" "}
              {t(
                "专业阻断仍保留。未保存工资、未批准、未付款/申报/发送。刷新不恢复此任务。",
                "Vẫn chặn chuyên môn. Chưa lưu bảng lương, duyệt, trả tiền, kê khai hay gửi đi. Tải lại sẽ mất tác vụ.",
              )}
            </p>
          )}
        </>
      )}
      {error && (
        <p role="alert">
          {t(
            "当前动作被拒绝，请核对期间、范围、独立职责、版本与日期；没有写入业务数据。",
            "Thao tác bị từ chối; kiểm tra kỳ, phạm vi, vai trò độc lập, phiên bản và ngày. Không ghi dữ liệu nghiệp vụ.",
          )}
        </p>
      )}
    </section>
  );
}
