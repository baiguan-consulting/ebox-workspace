import { useEffect, useRef, useState } from "react";
import { useUnsavedChanges, useWorkspace } from "./context";
import { employeeAccessScope } from "./employeeAccess";
import { createServiceTask } from "./serviceTask";
import {
  assignTalent,
  editTalent,
  followTalent,
  newTalentSession,
  readTalent,
  reviewTalent,
  revokeTalent,
  submitTalent,
  talentAdapter,
  talentFrame,
  vietnamToday,
  type TalentAction,
  type TalentDraft,
  type TalentField,
  type TalentMetrics,
  type TalentPerson,
  type TalentSession,
} from "./talentAnalysis";

// Private root/tab lifetime; do not put evaluations into generic page memory or employee stores.
const sessions = new WeakMap<
  Map<string, unknown>,
  Map<string, TalentSession>
>();
function memoryFor(root: Map<string, unknown>) {
  let map = sessions.get(root);
  if (!map) {
    map = new Map();
    sessions.set(root, map);
  }
  return map;
}
const fieldLabels: Record<TalentField, [string, string]> = {
  metrics: ["部门指标与口径", "Chỉ số và định nghĩa phòng ban"],
  job: ["任务、能力与岗位维度", "Nhiệm vụ, năng lực và chiều giá trị vị trí"],
  people: ["所选人员内部观察", "Quan sát nội bộ người được chọn"],
  executive: ["管理者评估缺口", "Thiếu sót đánh giá quản lý"],
};
const actionLabels: Record<TalentAction, [string, string]> = {
  training: [
    "30 天质量记录训练与观察",
    "Luyện ghi chất lượng và quan sát 30 ngày",
  ],
  scheduling: ["排班 / 流程假设核对", "Kiểm tra giả định ca làm / quy trình"],
  recruiting: [
    "进一步核对招聘方案（非增员批准）",
    "Kiểm tra phương án tuyển thêm (chưa duyệt biên chế)",
  ],
};
export function TalentService() {
  const { t, role, pageMemory, flowReadFailed } = useWorkspace();
  const workspace = employeeAccessScope(
    typeof location === "undefined" ? "" : location.search,
  );
  const memory = memoryFor(pageMemory);
  const [session, setSession] = useState(
    () => memory.get(workspace) || newTalentSession(workspace),
  );
  const [fields, setFields] = useState<TalentField[]>([]);
  const [people, setPeople] = useState<TalentPerson[]>([]);
  const [note, setNote] = useState("");
  const [due, setDue] = useState("");
  const [action, setAction] = useState<TalentAction>("training");
  const [date, setDate] = useState("");
  const [error, setError] = useState(false);
  const [, redraw] = useState(0);
  const ready = flowReadFailed === false;
  const current = useRef({ session, role, workspace, ready });
  current.current = { session, role, workspace, ready };
  const [runner] = useState(() =>
    createServiceTask(talentAdapter, () => {
      const c = current.current;
      return talentFrame(c.session, c.role, c.workspace, c.ready, Date.now());
    }),
  );
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    const timer = setInterval(() => redraw((n) => n + 1), 1000);
    return () => {
      clearInterval(timer);
      mounted.current = false;
      queueMicrotask(() => {
        if (!mounted.current) runner.dispose();
      });
    };
  }, [runner]);
  const now = Date.now();
  const frame = talentFrame(session, role, workspace, ready, now);
  const packet = readTalent(session, role, workspace, ready, now);
  const snapshot = runner.read();
  const draft: TalentDraft | undefined =
    packet && "draft" in packet ? packet.draft : undefined;
  useUnsavedChanges(
    !!note ||
      !!due ||
      !!date ||
      !!fields.length ||
      !!people.length ||
      snapshot.state === "needs_review" ||
      snapshot.state === "running",
  );
  const save = (next: TalentSession) => {
    memory.set(workspace, next);
    setSession(next);
    setError(false);
    setNote("");
    setDue("");
    setDate("");
  };
  const act = (fn: () => TalentSession) => {
    try {
      save(fn());
    } catch {
      setError(true);
    }
  };
  const edit = (patch: Partial<TalentMetrics>) =>
    act(() =>
      editTalent(session, role, workspace, ready, Date.now(), session.period, {
        ...session.metrics,
        ...patch,
      }),
    );
  const toggle = <T,>(values: T[], value: T) =>
    values.includes(value)
      ? values.filter((v) => v !== value)
      : [...values, value];
  return (
    <section
      className="panel talent-service"
      aria-label="T1 talent productivity"
    >
      <h2>
        {t(
          "人才人效 · 最小证据与行动链",
          "Nhân tài và hiệu suất · Chuỗi bằng chứng và hành động tối thiểu",
        )}
      </h2>
      <p className="muted small">
        {t(
          "仅 LAB 本地合成演练，不是全员人才库。职责、草稿、复核和跟进仅当前标签；切角色可续，刷新失效。普通 HR、管理层、接任均无默认内部评价范围。",
          "Chỉ mô phỏng LAB cục bộ, không phải kho nhân tài toàn công ty. Phạm vi, bản nháp, kiểm tra và theo dõi chỉ trong thẻ này; đổi vai trò được, tải lại sẽ mất. HR, quản lý và người kế nhiệm không mặc định được đọc đánh giá nội bộ.",
        )}
      </p>
      <p className="muted small">
        {t(
          "不生成分数、排名、九宫格、任免、降薪或裁员结论；人效不等于个人绩效或岗位价值。没有实际后测数据，不能声称改善。请勿输入真实个人资料。",
          "Không tạo điểm, xếp hạng, ma trận, bổ nhiệm, giảm lương hay sa thải. Hiệu suất không đồng nghĩa thành tích cá nhân hoặc giá trị vị trí. Chưa có dữ liệu sau hành động nên không tuyên bố cải thiện. Không nhập dữ liệu cá nhân thật.",
        )}
      </p>
      {role === "hr" && ready && (
        <fieldset>
          <legend>
            {t(
              "显式分配 30 分钟合成专项职责",
              "Giao phạm vi mô phỏng chuyên biệt 30 phút",
            )}
          </legend>
          <p className="small">
            {t(
              "HR 准备；管理层仅复核本包获准字段/人员；接任只收采用后的部门行动。此分配不等于生产自授权，不借用 P1 目录范围。",
              "HR chuẩn bị; quản lý chỉ kiểm tra trường/người được phép trong gói này; kế nhiệm chỉ nhận hành động phòng ban đã chọn. Đây không phải tự cấp quyền thực tế, không dùng phạm vi danh bạ P1.",
            )}
          </p>
          {(Object.keys(fieldLabels) as TalentField[]).map((f) => (
            <label key={f}>
              <input
                type="checkbox"
                aria-label={`T1 scope ${f}`}
                checked={fields.includes(f)}
                onChange={() => {
                  setFields(toggle(fields, f));
                  if (f === "people") setPeople([]);
                }}
              />
              {t(...fieldLabels[f])}
            </label>
          ))}
          {fields.includes("people") && (
            <div>
              {(["LAB-E001", "LAB-E002"] as TalentPerson[]).map((id) => (
                <label key={id}>
                  <input
                    type="checkbox"
                    aria-label={`T1 person ${id}`}
                    checked={people.includes(id)}
                    onChange={() => setPeople(toggle(people, id))}
                  />
                  {id}{" "}
                  {t(
                    "合成对象选择器，未授权不载入观察",
                    "Bộ chọn mô phỏng, chưa cấp quyền thì không tải quan sát",
                  )}
                </label>
              ))}
            </div>
          )}
          <button
            className="button"
            disabled={!fields.length}
            onClick={() => {
              act(() =>
                assignTalent(
                  session,
                  role,
                  workspace,
                  ready,
                  Date.now(),
                  fields,
                  people,
                ),
              );
              setFields([]);
              setPeople([]);
            }}
          >
            {t(
              "分配本次准备 / 独立复核 / 行动职责",
              "Giao trách nhiệm chuẩn bị / kiểm tra độc lập / hành động",
            )}
          </button>
          <button
            className="button"
            onClick={() => act(() => revokeTalent(session, role))}
          >
            {t("撤销并清除旧包", "Thu hồi và xóa gói cũ")}
          </button>
        </fieldset>
      )}
      {!frame && !packet && (
        <p role="status">
          {t(
            "当前无有效专项范围或可读任务；未返回指标、内部观察、标题或命中数。",
            "Chưa có phạm vi chuyên biệt hoặc tác vụ được phép; không trả chỉ số, quan sát nội bộ, tiêu đề hay số kết quả.",
          )}
        </p>
      )}
      {frame && (
        <>
          <p className="small">
            {t(
              "范围：LAB-QUALITY / ORG-01；合成期间",
              "Phạm vi: LAB-QUALITY / ORG-01; kỳ mô phỏng",
            )}{" "}
            {session.period}
          </p>
          {frame.input.metrics && (
            <fieldset>
              <legend>
                {t(
                  "目标与指标口径（改动后须重新核对）",
                  "Mục tiêu và định nghĩa (đổi phải kiểm tra lại)",
                )}
              </legend>
              <p className="small">
                {t(
                  "S1 ORG-01 原始算术输入；T1 另设 2026-12 合成期间，不是实际工厂月报。4 人是部门汇总，两份个人样本不是完整花名册。有效工时须同一质量/产出口径，假设生产率不变。",
                  "Đầu vào số học S1 ORG-01; T1 gán kỳ mô phỏng 2026-12, không phải báo cáo nhà máy thật. 4 người là tổng hợp; hai hồ sơ không phải danh sách đầy đủ. Giờ hiệu dụng và sản lượng phải cùng định nghĩa; giả định năng suất không đổi.",
                )}
              </p>
              <div className="talent-grid">
                <label>
                  {t(
                    "分析期间（换期清数据/权限）",
                    "Kỳ phân tích (đổi xóa dữ liệu/quyền)",
                  )}
                  <input
                    aria-label="T1 period"
                    type="month"
                    value={session.period}
                    onChange={(e) =>
                      act(() =>
                        editTalent(
                          session,
                          role,
                          workspace,
                          ready,
                          Date.now(),
                          e.target.value,
                          session.metrics,
                        ),
                      )
                    }
                  />
                </label>
                {(
                  [
                    ["people", "当前人数", "Số người hiện tại"],
                    ["hours", "可比有效工时", "Giờ hiệu dụng so sánh"],
                    ["units", "合格产出", "Sản lượng đạt chuẩn"],
                    ["target", "目标产出", "Sản lượng mục tiêu"],
                    ["hoursPerFte", "每 FTE 假设工时", "Giờ giả định mỗi FTE"],
                  ] as const
                ).map(([key, zh, vi]) => (
                  <label key={key}>
                    {t(zh, vi)}
                    <input
                      type="number"
                      min="0"
                      aria-label={`T1 ${key}`}
                      value={session.metrics[key] ?? ""}
                      onChange={(e) =>
                        edit({
                          [key]:
                            e.target.value === ""
                              ? null
                              : Number(e.target.value),
                        })
                      }
                    />
                  </label>
                ))}
                {(["hoursPeriod", "unitsPeriod"] as const).map((key) => (
                  <label key={key}>
                    {t(
                      key === "hoursPeriod" ? "工时期间" : "产出期间",
                      key === "hoursPeriod" ? "Kỳ giờ làm" : "Kỳ sản lượng",
                    )}
                    <input
                      aria-label={`T1 ${key}`}
                      type="month"
                      value={session.metrics[key]}
                      onChange={(e) => edit({ [key]: e.target.value })}
                    />
                  </label>
                ))}
                <label>
                  {t(
                    "合成来源引用（非真实性验证）",
                    "Tham chiếu mô phỏng (không xác minh thực tế)",
                  )}
                  <input
                    aria-label="T1 ref"
                    maxLength={200}
                    value={session.metrics.ref}
                    onChange={(e) => edit({ ref: e.target.value })}
                  />
                </label>
              </div>
              <label>
                <input
                  aria-label="T1 comparable"
                  type="checkbox"
                  checked={session.metrics.comparable}
                  onChange={(e) => edit({ comparable: e.target.checked })}
                />
                {t(
                  "人工确认相同期间和质量/产出口径",
                  "Xác nhận cùng kỳ và định nghĩa chất lượng/sản lượng",
                )}
              </label>
              <label>
                <input
                  aria-label="T1 unchanged"
                  type="checkbox"
                  checked={session.metrics.unchangedProductivity}
                  onChange={(e) =>
                    edit({ unchangedProductivity: e.target.checked })
                  }
                />
                {t(
                  "仅作生产率不变的情景假设",
                  "Chỉ giả định năng suất không đổi",
                )}
              </label>
              <label>
                <input
                  aria-label="T1 checked"
                  type="checkbox"
                  checked={session.metrics.checked}
                  onChange={(e) => edit({ checked: e.target.checked })}
                />
                {t(
                  "人工核对本次指标和出处",
                  "Đã kiểm tra chỉ số và tham chiếu lần này",
                )}
              </label>
            </fieldset>
          )}
          <div className="talent-actions">
            <button
              className="button"
              onClick={async () => {
                if (runner.prepare()) await runner.run();
                redraw((n) => n + 1);
              }}
            >
              {t(
                "运行本地证据与情景整理",
                "Chạy tổng hợp bằng chứng và kịch bản cục bộ",
              )}
            </button>
            {snapshot.state === "needs_review" && (
              <>
                <button
                  className="button"
                  onClick={() => {
                    runner.reject();
                    redraw((n) => n + 1);
                  }}
                >
                  {t("退回本地草稿", "Trả lại bản nháp cục bộ")}
                </button>
                <button
                  className="button primary"
                  onClick={() => {
                    if (
                      !runner.review(
                        "HR checked synthetic draft; independent manager review still required",
                      )
                    )
                      return;
                    const result = runner.deliver();
                    if (result)
                      act(() =>
                        submitTalent(
                          session,
                          role,
                          workspace,
                          ready,
                          Date.now(),
                          result.text,
                        ),
                      );
                    redraw((n) => n + 1);
                  }}
                >
                  {t(
                    "核对草稿并提交独立复核",
                    "Kiểm tra bản nháp và gửi kiểm tra độc lập",
                  )}
                </button>
              </>
            )}
          </div>
          <p role="status" aria-label="T1 task state">
            {snapshot.state} {snapshot.reason}
          </p>
          {snapshot.result && (
            <TalentDraftView draft={JSON.parse(snapshot.result.text)} />
          )}
        </>
      )}
      {packet && (
        <div aria-label="T1 packet">
          <h3>
            {t("受控复核 / 行动包", "Gói kiểm tra / hành động có kiểm soát")} ·{" "}
            {packet.state}
          </h3>
          {draft && <TalentDraftView draft={draft} />}
          {"note" in packet && packet.note && (
            <p>
              {t("独立复核说明", "Ghi chú kiểm tra độc lập")}: {packet.note}
            </p>
          )}
          {role === "manager" && packet.state === "needs_review" && (
            <fieldset>
              <legend>
                {t(
                  "独立人工选择，不是经营决策批准",
                  "Lựa chọn độc lập, chưa phê duyệt quyết định kinh doanh",
                )}
              </legend>
              <label>
                {t("复核说明（仅合成）", "Ghi chú kiểm tra (chỉ mô phỏng)")}
                <textarea
                  aria-label="T1 review note"
                  value={note}
                  maxLength={400}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              <label>
                {t("行动", "Hành động")}
                <select
                  aria-label="T1 action"
                  value={action}
                  onChange={(e) => setAction(e.target.value as TalentAction)}
                >
                  {(Object.keys(actionLabels) as TalentAction[]).map((a) => (
                    <option key={a} value={a}>
                      {t(...actionLabels[a])}
                    </option>
                  ))}
                </select>
              </label>
              <p>
                {t(
                  "负责人：接任（只收部门行动，不收个人评价）；训练计划为 30 天，随访日期由人明确填写（越南日期）。",
                  "Chủ trách: kế nhiệm (chỉ nhận hành động phòng ban, không nhận đánh giá cá nhân); kế hoạch luyện 30 ngày, người kiểm tra nhập ngày theo dõi theo giờ Việt Nam.",
                )}
              </p>
              <label>
                {t("跟进期限", "Hạn theo dõi")}
                <input
                  aria-label="T1 due"
                  type="date"
                  value={due}
                  onChange={(e) => setDue(e.target.value)}
                />
              </label>
              <button
                className="button"
                onClick={() =>
                  act(() =>
                    reviewTalent(
                      session,
                      role,
                      workspace,
                      ready,
                      Date.now(),
                      "return",
                      note,
                      "",
                    ),
                  )
                }
              >
                {t("退回补证", "Trả lại bổ sung bằng chứng")}
              </button>
              <button
                className="button primary"
                onClick={() =>
                  act(() =>
                    reviewTalent(
                      session,
                      role,
                      workspace,
                      ready,
                      Date.now(),
                      action,
                      note,
                      due,
                    ),
                  )
                }
              >
                {t(
                  "采用部门行动并交负责人",
                  "Chọn hành động phòng ban và giao chủ trách",
                )}
              </button>
            </fieldset>
          )}
          {packet.action && (
            <div aria-label="T1 adopted action">
              <p>
                {t(...actionLabels[packet.action.kind])} ·{" "}
                {t("负责人：接任", "Chủ trách: kế nhiệm")} · {packet.action.due}
              </p>
              <p className="small">
                {t(
                  "仅站内合成行动，没有外发、招聘批准或已达成改善。跟进只记录过程，不能代替后测证据。",
                  "Chỉ hành động mô phỏng nội bộ; chưa gửi, duyệt tuyển hay đạt cải thiện. Theo dõi chỉ ghi quá trình, không thay bằng chứng đo sau.",
                )}
              </p>
              {packet.action.followup ? (
                <p role="status">
                  {t(
                    "已记录过程，改善仍未知",
                    "Đã ghi quá trình, cải thiện vẫn chưa biết",
                  )}{" "}
                  · {packet.action.followup.date} ·{" "}
                  {packet.action.followup.status}
                </p>
              ) : (
                role === "successor" && (
                  <>
                    <label>
                      {t(
                        "实际过程记录日（不得未来）",
                        "Ngày ghi quá trình (không ở tương lai)",
                      )}
                      <input
                        aria-label="T1 follow date"
                        type="date"
                        max={vietnamToday(now)}
                        value={date}
                        onChange={(e) => setDate(e.target.value)}
                      />
                    </label>
                    <button
                      className="button"
                      onClick={() =>
                        act(() =>
                          followTalent(
                            session,
                            role,
                            workspace,
                            ready,
                            Date.now(),
                            date,
                            "started",
                          ),
                        )
                      }
                    >
                      {t("记录已开始", "Ghi đã bắt đầu")}
                    </button>
                    <button
                      className="button"
                      onClick={() =>
                        act(() =>
                          followTalent(
                            session,
                            role,
                            workspace,
                            ready,
                            Date.now(),
                            date,
                            "observed",
                          ),
                        )
                      }
                    >
                      {t("记录已观察，待后测", "Ghi đã quan sát, chờ đo sau")}
                    </button>
                  </>
                )
              )}
            </div>
          )}
        </div>
      )}
      {error && (
        <p role="alert">
          {t(
            "当前动作被阻断：检查权限、证据口径、独立职责、说明、日期或旧版本；没有执行写入。",
            "Đã chặn: kiểm tra quyền, định nghĩa, bằng chứng, vai trò độc lập, ghi chú, ngày hoặc phiên bản; chưa ghi nghiệp vụ.",
          )}
        </p>
      )}
    </section>
  );
}

export function TalentDraftView({ draft }: { draft: TalentDraft }) {
  const { t } = useWorkspace();
  const m = draft.metrics;
  return (
    <div className="talent-draft" aria-label="T1 evidence draft">
      <h3>
        {t(
          "证据草稿（非评价结论）",
          "Bản nháp bằng chứng (không phải kết luận đánh giá)",
        )}{" "}
        · {draft.period}
      </h3>
      <p className="small">{draft.version}</p>
      {draft.metricBasis && (
        <p className="small" aria-label="T1 metric basis">
          {t(
            "复核输入：人数 / 有效工时 / 合格产出 / 目标 / 工时每 FTE",
            "Đầu vào kiểm tra: số người / giờ hiệu dụng / sản lượng đạt / mục tiêu / giờ mỗi FTE",
          )}
          :{" "}
          {[
            draft.metricBasis.people,
            draft.metricBasis.hours,
            draft.metricBasis.units,
            draft.metricBasis.target,
            draft.metricBasis.hoursPerFte,
          ]
            .map((v) => v ?? t("未知", "Chưa biết"))
            .join(" / ")}
          {" · "}
          {t("工时期间 / 产出期间", "Kỳ giờ làm / kỳ sản lượng")}:{" "}
          {draft.metricBasis.hoursPeriod} / {draft.metricBasis.unitsPeriod}
          {" · "}
          {t(
            "可比口径 / 生产率不变假设 / 人工核对",
            "Định nghĩa so sánh / năng suất không đổi / đã kiểm tra",
          )}
          :{" "}
          {[
            draft.metricBasis.comparable,
            draft.metricBasis.unchangedProductivity,
            draft.metricBasis.checked,
          ]
            .map((v) => (v ? t("是", "Có") : t("否", "Không")))
            .join(" / ")}
        </p>
      )}
      {m.reason ? (
        <p role="status">
          {t(
            "指标阻断，不能据此采用行动",
            "Chỉ số bị chặn, chưa được chọn hành động theo số này",
          )}
          : {m.reason}
        </p>
      ) : (
        <p aria-label="T1 calculation">
          {t("合格件/小时", "Sản phẩm đạt/giờ")}: {m.unitsPerHour} ·{" "}
          {t("所需工时", "Giờ cần")}: {m.requiredHours} ·{" "}
          {t("缺口工时", "Giờ thiếu")}: {m.gapHours} · FTE:{" "}
          {m.additionalFteScenario}
        </p>
      )}
      <p className="small">
        {t(
          "FTE 是工时等价情景，非必须招聘人数；还应比较效率、流程和排班选项。",
          "FTE là kịch bản tương đương giờ làm, không phải số người bắt buộc tuyển; còn phải so sánh hiệu quả, quy trình và ca làm.",
        )}
      </p>
      {!!draft.strategicTasks.length && (
        <p>
          {t(
            "目标拆解：合格产出 → 质量记录任务 → 练习、观察和复核。能力证据：记录准确性与可追溯性；岗位价值仅列责任 / 技能 / 工作条件维度，责任和条件依据待补，不生成薪级。",
            "Phân rã: sản lượng đạt → ghi chép chất lượng → luyện tập, quan sát và kiểm tra. Năng lực cần chứng cứ về độ chính xác và truy vết; giá trị vị trí chỉ gồm trách nhiệm / kỹ năng / điều kiện, còn thiếu căn cứ trách nhiệm và điều kiện, không tạo bậc lương.",
          )}
        </p>
      )}
      {draft.people.map((p) => (
        <div key={p.id}>
          <strong>{p.id}</strong>
          <p>
            {t(
              p.finding === "further-assessment-only"
                ? "两条 T1 新增合成练习观察，仅建议进一步评估，不认定胜任/晋升。"
                : "缺观察证据，不评分、不排末位。",
              p.finding === "further-assessment-only"
                ? "Hai quan sát luyện tập mô phỏng mới T1; chỉ đề nghị đánh giá thêm, không kết luận đạt hay thăng chức."
                : "Thiếu chứng cứ quan sát; không cho điểm, không xếp cuối.",
            )}
          </p>
          {p.evidenceRefs.map((ref) => (
            <p key={ref} className="small">
              {ref}:{" "}
              {t(
                ref.endsWith("01")
                  ? "合成练习：完成质量记录字段填写示例；非实际工作业绩。"
                  : "合成练习：说明记录的来源追溯路径；非已核实历史。",
                ref.endsWith("01")
                  ? "Bài luyện mô phỏng: ví dụ điền trường ghi chất lượng; không phải thành tích thực tế."
                  : "Bài luyện mô phỏng: giải thích đường truy vết; không phải lịch sử đã xác minh.",
              )}
            </p>
          ))}
        </div>
      ))}
      {!!draft.executiveGaps.length && (
        <p>
          {t(
            "管理者：仅战略目标，缺绩效、结构化访谈和多方观察；仅列提问，不评分：目标如何分解？用何证据验证？",
            "Quản lý: chỉ có mục tiêu chiến lược, thiếu thành tích, phỏng vấn cấu trúc và quan sát đa nguồn; chỉ hỏi, không chấm điểm: phân rã mục tiêu thế nào? Xác minh bằng chứng gì?",
          )}
        </p>
      )}
      <p className="small">
        {t("出处 / 缺口", "Tham chiếu / thiếu sót")}:{" "}
        {[...draft.evidence, ...draft.gaps].join(" · ")}
      </p>
    </div>
  );
}
