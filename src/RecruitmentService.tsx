import { useEffect, useRef, useState } from "react";
import { useUnsavedChanges, useWorkspace } from "./context";
import type { RecruitActor, RecruitmentState } from "./recruitment";
import {
  candidateSeeds,
  levels as ratingLevels,
  type SampleRating,
} from "./recruitmentData";
import { recruitmentKey } from "./recruitment";
import { createServiceTask } from "./serviceTask";
import {
  emptyRecruitGrant,
  recruitmentSource,
  recruitmentSourceResults,
  recruitmentMatchFrame,
  recruitmentMatchAdapter,
  matchDimensions,
  reviewedMatchRatings,
  type RecruitGrant,
} from "./recruitmentEvidence";

type Props = { state: RecruitmentState; actor: RecruitActor };
function Grant({
  grant,
  onChange,
}: {
  grant: RecruitGrant;
  onChange: (next: RecruitGrant) => void;
}) {
  const { t } = useWorkspace();
  return (
    <fieldset className="rec-refs">
      <legend>
        {t("本次合成来源与对象范围", "Nguồn mẫu và phạm vi lần này")}
      </legend>
      <label>
        {t("资料来源", "Nguồn tài liệu")}
        <select
          aria-label={t("资料来源", "Nguồn tài liệu")}
          value={grant.source}
          onChange={(e) =>
            onChange({ ...grant, source: e.target.value, confirmed: false })
          }
        >
          <option value="">
            {t("请选择，不默认授权", "Chọn nguồn, không cấp quyền mặc định")}
          </option>
          <option value={recruitmentSource}>{recruitmentSource}</option>
        </select>
      </label>
      {candidateSeeds.map((c) => (
        <label key={c.id}>
          <input
            type="checkbox"
            checked={grant.allowed.includes(c.id)}
            onChange={(e) =>
              onChange({
                ...grant,
                confirmed: false,
                allowed: e.target.checked
                  ? [...grant.allowed, c.id]
                  : grant.allowed.filter((id) => id !== c.id),
              })
            }
          />
          {c.id}
        </label>
      ))}
      <label>
        <input
          type="checkbox"
          style={{ flexShrink: 0 }}
          checked={grant.confirmed}
          onChange={(e) => onChange({ ...grant, confirmed: e.target.checked })}
        />
        {t(
          "确认仅在本次范围使用已载入且文字/归属已核对的合成材料；不代表真实渠道许可或候选人同意",
          "Xác nhận chỉ dùng tài liệu mẫu đã nạp và kiểm tra chữ/người nói trong phạm vi này; không phải giấy phép kênh hay đồng ý của ứng viên",
        )}
      </label>
    </fieldset>
  );
}
const reasonText = (reason: string, t: (zh: string, vi: string) => string) =>
  ({
    "not-authorized": t(
      "来源/对象未明确授权，或岗位/材料/读取状态不满足；不提供旧结果。",
      "Chưa xác định nguồn/quyền hoặc vị trí/tài liệu/lỗi đọc chưa đáp ứng; không cung cấp kết quả cũ.",
    ),
    "missing-query": t(
      "请至少填写一项岗位相关关键词。",
      "Nhập ít nhất một từ khóa liên quan công việc.",
    ),
    "query-limit": t(
      "每项最多 120 字、5 个词、每词 40 字；不截断条件。",
      "Mỗi mục tối đa 120 ký tự, 5 từ, 40 ký tự/từ; không cắt điều kiện.",
    ),
    "unrelated-filter": t(
      "不得用年龄、婚育等无关敏感属性筛选；请改用岗位相关证据。",
      "Không lọc bằng tuổi, hôn nhân hay thuộc tính nhạy cảm không liên quan; dùng bằng chứng công việc.",
    ),
    "source-too-long": t(
      "当前来源超出本批容量，请回原人工核对；不截断证据。",
      "Nguồn vượt dung lượng đợt này; kiểm tra thủ công, không cắt bằng chứng.",
    ),
    "context-changed": t(
      "输入、来源、权限或原评价草稿已变化，旧结果失效，请重新准备。",
      "Đầu vào, nguồn, quyền hoặc nháp gốc đã đổi; chuẩn bị lại.",
    ),
    "not-prepared": t(
      "明确来源与岗位关键词后准备任务。",
      "Xác định nguồn, từ khóa rồi chuẩn bị tác vụ.",
    ),
    delivered: t(
      "已带回原人工评价草稿，尚未保存或复核业务。",
      "Đã đưa về nháp đánh giá gốc; chưa lưu hay rà soát nghiệp vụ.",
    ),
  })[reason] ||
  t(
    "处理失败，输入保留，请重新准备或回原人工评价。",
    "Xử lý thất bại, giữ đầu vào; chuẩn bị lại hoặc đánh giá thủ công.",
  );

export function RecruitmentSourcing({
  state,
  actor,
  job,
  version,
  dirty,
  open,
}: Props & {
  job: string;
  version: number;
  dirty: boolean;
  open: (id: string) => void;
}) {
  const { role, t } = useWorkspace();
  const [grant, setGrant] = useState(emptyRecruitGrant);
  const [query, setQuery] = useState("");
  const [searched, setSearched] = useState(false);
  useUnsavedChanges(!!grant.source || grant.allowed.length > 0 || !!query);
  if (role !== "hr" || actor !== "coordinator" || job !== "hr") return null;
  const result = recruitmentSourceResults(
    state,
    role,
    actor,
    true,
    job,
    version,
    dirty,
    grant,
    query,
  );
  return (
    <details
      className="rec-panel rec-form"
      aria-label={t("授权合成寻访 R3", "Tìm trong nguồn mẫu được phép R3")}
    >
      <summary>
        {t("授权合成寻访 · R3", "Tìm nguồn mẫu được phép · R3")}
      </summary>
      <p className="rec-hint">
        {t(
          "仅在本地原 BGOne 三名样本中检索已核对的当前材料，不抓取、不建人、不排序或自动淘汰。空格分词，任一词原文包含即命中；不是语义画像。未载入/未核对材料不进结果，请先回原候选人核对。",
          "Chỉ tìm trong tài liệu hiện tại đã kiểm tra của ba mẫu BGOne; không thu thập ngoài, tạo người, xếp hạng hay loại tự động. Tách từ bằng dấu cách, chứa một từ là khớp; không phải phân tích ngữ nghĩa. Tài liệu chưa nạp/kiểm tra không vào kết quả.",
        )}
      </p>
      <Grant
        grant={grant}
        onChange={(g) => {
          setGrant(g);
          setSearched(false);
        }}
      />
      <label>
        {t("岗位相关寻访关键词", "Từ khóa tìm nguồn liên quan công việc")}
        <input
          aria-label={t(
            "岗位相关寻访关键词",
            "Từ khóa tìm nguồn liên quan công việc",
          )}
          value={query}
          maxLength={120}
          onChange={(e) => {
            setQuery(e.target.value);
            setSearched(false);
          }}
        />
      </label>
      <button
        type="button"
        className="button"
        onClick={() => setSearched(true)}
      >
        {t("检索本次授权样本", "Tìm trong mẫu được phép lần này")}
      </button>
      {searched &&
        (result.reason ? (
          <p role="status" className="rec-warning">
            {reasonText(result.reason, t)}
          </p>
        ) : (
          <>
            <p className="rec-hint">
              {t(
                "命中对象（不表示全库人数或能力合格）",
                "Đối tượng khớp (không phải tổng kho hay đạt năng lực)",
              )}
              : {result.items.length}
            </p>
            {result.items.map((c) => (
              <button
                type="button"
                className="rec-queue"
                key={c.id}
                onClick={() => {
                  const fresh = recruitmentSourceResults(
                    state,
                    role,
                    actor,
                    true,
                    job,
                    version,
                    dirty,
                    grant,
                    query,
                  );
                  if (
                    fresh.items.some(
                      (i) => i.id === c.id && i.revision === c.revision,
                    )
                  )
                    open(c.id);
                }}
              >
                <span>
                  {c.id} · T{c.revision} · {c.refs.join(" / ")} ·{" "}
                  {recruitmentSource}
                </span>
                <span>
                  {t("回原材料与匹配", "Về tài liệu và đối chiếu gốc")} →
                </span>
              </button>
            ))}
            {!result.items.length && (
              <p>
                {t(
                  "本次无命中；不推断不适岗，可调整岗位词或回原材料补核。",
                  "Lần này không khớp; không suy ra không phù hợp, đổi từ khóa hoặc kiểm tra tài liệu.",
                )}
              </p>
            )}
          </>
        ))}
    </details>
  );
}

export function RecruitmentMatching({
  state,
  actor,
  candidate,
  draftVersion,
  onAdopt,
}: Props & {
  candidate: string;
  draftVersion: string;
  onAdopt: (ratings: SampleRating[], note: string) => void;
}) {
  const { role, lang, t, notify } = useWorkspace();
  const [grant, setGrant] = useState(emptyRecruitGrant);
  const [queries, setQueries] = useState<string[]>(Array(5).fill(""));
  const [levels, setLevels] = useState<(number | null)[]>(Array(5).fill(null));
  const [note, setNote] = useState("");
  const workspace = recruitmentKey(
    typeof location === "undefined"
      ? null
      : new URLSearchParams(location.search).get("demo"),
  );
  const frame = recruitmentMatchFrame(
    state,
    role,
    actor,
    true,
    workspace,
    candidate,
    grant,
    queries,
    draftVersion,
  );
  const live = useRef(frame);
  live.current = frame;
  const [runner] = useState(() =>
    createServiceTask(recruitmentMatchAdapter, () => live.current),
  );
  const [, render] = useState(0);
  const mounted = useRef(true);
  const reviewed = useRef<{ ratings: SampleRating[]; note: string } | null>(
    null,
  );
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      queueMicrotask(() => {
        if (!mounted.current) runner.dispose();
      });
    };
  }, [runner]);
  const stamp = JSON.stringify(frame);
  useEffect(() => {
    runner.read();
    reviewed.current = null;
    setLevels(Array(5).fill(null));
    setNote("");
    render((n) => n + 1);
  }, [runner, stamp]);
  useUnsavedChanges(!!grant.source || !!note || queries.some(Boolean));
  if (role !== "hr" || actor !== "coordinator") return null;
  const snapshot = runner.read(),
    busy = snapshot.state === "running";
  const dimensions =
    frame && snapshot.result ? matchDimensions(frame.input) : [];
  const refresh = () => render((n) => n + 1);
  return (
    <details
      className="rec-panel rec-form"
      aria-label={t("证据画像与匹配 R3", "Hồ sơ bằng chứng và đối chiếu R3")}
    >
      <summary>
        {t(
          "证据画像与匹配 · 共用服务 R3",
          "Hồ sơ bằng chứng và đối chiếu · Dịch vụ chung R3",
        )}
      </summary>
      <p className="rec-hint">
        {t(
          "只把已核对的自述与当前岗位标准逐项对应，不作真实性核验。关键词命中不代表胜任，缺口仍待核；等级只由人工选择。带回会替换原表单未保存的五维草稿及依据，不保存、不复核、不录用。关闭/刷新不恢复本服务。",
          "Chỉ đối chiếu tự thuật đã kiểm tra với tiêu chuẩn hiện tại, không xác minh sự thật. Khớp từ khóa không phải đạt năng lực; thiếu vẫn cần xác minh, mức do người chọn. Đưa về thay nháp năm tiêu chí và căn cứ chưa lưu, không lưu/rà soát/tuyển. Đóng hoặc tải lại không khôi phục dịch vụ.",
        )}
      </p>
      <fieldset disabled={busy}>
        <Grant grant={grant} onChange={setGrant} />
        {(state.jobs[0].versions.at(-1)?.criteria || []).map((c, i) => (
          <label key={i}>
            {c.title[lang === "zh" ? 0 : 1]}
            <input
              aria-label={`R3 ${i + 1}`}
              value={queries[i] || ""}
              maxLength={120}
              onChange={(e) =>
                setQueries(
                  queries.map((q, n) => (n === i ? e.target.value : q)),
                )
              }
            />
          </label>
        ))}
        <p className="rec-hint">
          {t(
            "每维最多 5 个岗位词，空格分隔、任一词命中；空维度保留待核。中越原文均可检索，不翻译、不按敏感无关属性筛选。",
            "Tối đa 5 từ khóa mỗi tiêu chí, tách bằng dấu cách, khớp một từ; mục trống chờ xác minh. Tìm nguyên văn Trung/Việt, không dịch hay lọc thuộc tính nhạy cảm không liên quan.",
          )}
        </p>
        <div className="rec-actions">
          <button
            type="button"
            className="button"
            onClick={() => {
              reviewed.current = null;
              setNote("");
              setLevels(Array(5).fill(null));
              runner.prepare();
              refresh();
            }}
          >
            {t("准备 / 重新准备匹配", "Chuẩn bị / chuẩn bị lại đối chiếu")}
          </button>
          <button
            type="button"
            className="button primary"
            disabled={snapshot.state !== "prepared" || !!snapshot.reason}
            onClick={async () => {
              const pending = runner.run();
              refresh();
              await pending;
              if (mounted.current) refresh();
            }}
          >
            {t("运行本地证据匹配", "Chạy đối chiếu bằng chứng cục bộ")}
          </button>
        </div>
      </fieldset>
      <p className="rec-hint">
        R3-LITERAL-EVIDENCE-1 · local-rules · {snapshot.state} ·{" "}
        {snapshot.attempt}
      </p>
      {snapshot.reason && (
        <p role="status" className="rec-warning">
          {reasonText(snapshot.reason, t)}
        </p>
      )}
      {snapshot.result && (
        <>
          <label>
            {t("匹配结果（未采用）", "Kết quả đối chiếu (chưa áp dụng)")}
            <textarea readOnly value={snapshot.result.text} />
          </label>
          {dimensions.map((d, i) => (
            <section className="rec-criterion" key={i}>
              <h3>{d.criterion.title[lang === "zh" ? 0 : 1]}</h3>
              <p>{d.criterion.requirement[lang === "zh" ? 0 : 1]}</p>
              {d.paragraphs.map((p) => (
                <details className="rec-question" key={p.id}>
                  <summary>
                    {candidate} · T{frame!.input.transcript} · {p.id}
                  </summary>
                  <p>{p.text[lang === "zh" ? 0 : 1]}</p>
                </details>
              ))}
              {!d.paragraphs.length && (
                <p>
                  {t(
                    "无命中证据，待核，不评分。",
                    "Không có bằng chứng khớp, chờ xác minh, không chấm.",
                  )}
                </p>
              )}
              <label>
                {t(
                  "人工等级（非规则判断）",
                  "Mức thủ công (không do quy tắc đánh giá)",
                )}
                <select
                  aria-label={`R3 level ${i + 1}`}
                  disabled={
                    !d.paragraphs.length || snapshot.state !== "needs_review"
                  }
                  value={levels[i] ?? ""}
                  onChange={(e) =>
                    setLevels(
                      levels.map((n, j) =>
                        i === j
                          ? e.target.value
                            ? Number(e.target.value)
                            : null
                          : n,
                      ),
                    )
                  }
                >
                  <option value="">{t("待评估", "Chưa đánh giá")}</option>
                  {ratingLevels.map((label, n) => (
                    <option key={n} value={n + 1}>
                      {label[lang === "zh" ? 0 : 1]}
                    </option>
                  ))}
                </select>
              </label>
            </section>
          ))}
          {snapshot.state === "needs_review" && (
            <>
              <label>
                {t("本次人工复核说明", "Ghi chú kiểm tra thủ công lần này")}
                <textarea
                  aria-label={t(
                    "本次人工复核说明",
                    "Ghi chú kiểm tra thủ công lần này",
                  )}
                  maxLength={1000}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              <div className="rec-actions">
                <button
                  type="button"
                  className="button"
                  onClick={() => {
                    runner.reject();
                    reviewed.current = null;
                    setNote("");
                    setLevels(Array(5).fill(null));
                    refresh();
                  }}
                >
                  {t("退回本次匹配", "Trả lại đối chiếu lần này")}
                </button>
                <button
                  type="button"
                  className="button primary"
                  disabled={!note.trim()}
                  onClick={() => {
                    try {
                      if (!frame || !snapshot.result) return;
                      const ratings = reviewedMatchRatings(
                        frame.input,
                        snapshot.result,
                        levels,
                      );
                      if (runner.review(note))
                        reviewed.current = { ratings, note: note.trim() };
                      refresh();
                    } catch {
                      notify(
                        t(
                          "证据或选择已变化，请重新核对。",
                          "Bằng chứng hoặc lựa chọn đã đổi; kiểm tra lại.",
                        ),
                      );
                    }
                  }}
                >
                  {t("确认本次匹配复核", "Xác nhận kiểm tra đối chiếu")}
                </button>
              </div>
            </>
          )}
          {snapshot.state === "completed" && (
            <button
              type="button"
              className="button primary"
              onClick={() => {
                const delivery = runner.deliver(),
                  decision = reviewed.current;
                if (delivery && decision)
                  onAdopt(
                    decision.ratings,
                    `${delivery.text}\n人工复核 / Kiểm tra thủ công: ${decision.note}`,
                  );
                reviewed.current = null;
                setNote("");
                refresh();
              }}
            >
              {t(
                "带回原评价草稿（不保存）",
                "Đưa về nháp đánh giá gốc (không lưu)",
              )}
            </button>
          )}
        </>
      )}
    </details>
  );
}
