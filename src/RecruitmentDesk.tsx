import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  BriefcaseBusiness,
  Check,
  ClipboardCheck,
  FileText,
  GitCompareArrows,
  History,
  Image,
  Layers3,
  Printer,
  Save,
  Sparkles,
} from "lucide-react";
import { usePageMemory, useUnsavedChanges, useWorkspace } from "./context";
import { Badge, Modal, PageHeader } from "./ui";
import { useStored } from "./storage";
import {
  actorsForRole,
  canSeeCandidate,
  createRecruitment,
  evaluationCurrent,
  latestConfirmed,
  latestEvaluation,
  latestVersion,
  presetAvailable,
  recruitActors,
  recruitmentKey,
  reportCurrent,
  runRecruitment,
  validRecruitment,
  type CandidateRecord,
  type Evaluation,
  type JobVersion,
  type RecruitActor,
  type RecruitCommand,
  type RecruitmentState,
} from "./recruitment";
import {
  candidateSeeds,
  jobSeeds,
  levels,
  type Bi,
  type Criterion,
  type SampleRating,
} from "./recruitmentData";
import { downloadPoster, posterStyles, posterSvg } from "./recruitmentPoster";
import { RecruitmentKnowledge } from "./RecruitmentKnowledge";
import { RecruitmentTransfer } from "./RecruitmentTransfer";
import { recruitmentToken } from "./recruitmentHandoff";
import { RecruitmentSourcing, RecruitmentMatching } from "./RecruitmentService";
import { CandidateService } from "./CandidateService";

type Tab = "overview" | "job" | "interview" | "compare";
type Props = {
  state: RecruitmentState;
  actor: RecruitActor;
  act: (command: RecruitCommand) => boolean;
  go: (tab: Tab, job?: string, candidate?: string) => void;
};
const versionStatus: Record<JobVersion["status"], Bi> = {
  draft: ["草稿", "Bản nháp"],
  submitted: ["待业务确认", "Chờ xác nhận chuyên môn"],
  confirmed: ["标准已确认", "Đã xác nhận tiêu chuẩn"],
};
const decisions: Record<string, Bi> = {
  continue: ["继续面试", "Tiếp tục phỏng vấn"],
  hold: ["暂缓", "Tạm hoãn"],
  end: ["结束流程", "Kết thúc"],
  intent: ["拟录用（未入职）", "Dự định tuyển (chưa nhận việc)"],
};
function useBi() {
  const { lang } = useWorkspace();
  return (v: Bi) => v[lang === "zh" ? 0 : 1];
}

export default function Recruitment() {
  const { role, t, notify, confirmLeave } = useWorkspace();
  const bi = useBi();
  const [state, save, blocked] = useStored(
    recruitmentKey(new URLSearchParams(location.search).get("demo")),
    createRecruitment(),
    validRecruitment,
  );
  const ref = useRef(state);
  ref.current = state;
  const [tab, setTab] = usePageMemory<Tab>("recruit-tab", "overview");
  const [job, setJob] = usePageMemory("recruit-job", "hr");
  const [candidate, setCandidate] = usePageMemory(
    "recruit-candidate",
    "BG-C001",
  );
  const options = actorsForRole(role);
  const [selectedActor, setActor] = usePageMemory<RecruitActor>(
    "recruit-actor",
    options[0] || "coordinator",
  );
  const actor = options.includes(selectedActor) ? selectedActor : options[0];
  const [companyOpen, setCompanyOpen] = useState(false);
  if (!actor)
    return (
      <p>
        {t(
          "该身份无招聘资料访问权限。",
          "Vai trò này không được truy cập tuyển dụng.",
        )}
      </p>
    );
  const act = (command: RecruitCommand) => {
    try {
      if (blocked)
        throw new Error(
          t(
            "记录读取失败，不能覆盖原数据。",
            "Không đọc được dữ liệu; không ghi đè.",
          ),
        );
      const next = runRecruitment(
        ref.current,
        role,
        actor,
        command,
        ref.current.revision,
        new Date().toISOString(),
      );
      if (!save(next)) {
        notify(
          t(
            "保存失败，未推进业务；请保留输入后重试。",
            "Lưu thất bại, chưa chuyển bước; giữ nội dung và thử lại.",
          ),
        );
        return false;
      }
      ref.current = next;
      window.dispatchEvent(new Event("crossleaf-storage-recovered"));
      notify(
        t(
          "招聘演练记录已保存至当前浏览器。",
          "Đã lưu diễn tập tuyển dụng trong trình duyệt này.",
        ),
      );
      return true;
    } catch (e) {
      notify(
        e instanceof Error ? e.message : t("操作失败", "Thao tác thất bại"),
      );
      return false;
    }
  };
  const go: Props["go"] = (next, j, c) => {
    if (!confirmLeave()) return;
    if (j) setJob(j);
    if (c) setCandidate(c);
    setTab(next);
    window.scrollTo(0, 0);
  };
  const props: Props = { state, actor, act, go };
  const safeCandidate = canSeeCandidate(actor, candidate)
    ? candidate
    : "BG-C001";
  if (blocked)
    return (
      <div className="error-banner" role="alert">
        {t(
          "招聘记录无法校验，已停止展示与写入。原数据未覆盖，请保留浏览器记录联系维护者，不要重置。",
          "Dữ liệu tuyển dụng không hợp lệ; dừng hiển thị và ghi. Không ghi đè; giữ dữ liệu, không đặt lại.",
        )}
      </div>
    );
  return (
    <div className="recruitment">
      <PageHeader
        eyebrow="BGOne / RECRUITMENT LAB"
        title={t("招聘协作", "Phối hợp tuyển dụng")}
        description={t(
          "从岗位标准到面试证据，把每一次判断说清楚。",
          "Từ tiêu chuẩn vị trí đến bằng chứng phỏng vấn, làm rõ từng nhận định.",
        )}
        actions={
          <button className="button" onClick={() => setCompanyOpen(true)}>
            <BriefcaseBusiness size={16} />
            {t("模拟企业资料", "Hồ sơ công ty giả lập")}
          </button>
        }
      />
      <div className="rec-disclaimer">
        <Badge tone="amber">
          {t("合成资料 · 预置分析", "Dữ liệu giả lập · Phân tích có sẵn")}
        </Badge>
        <span>
          {t(
            "无真实模型、录音、后台或鉴权。只在本浏览器保存；勿录入真实个人资料。",
            "Chưa có mô hình, âm thanh, máy chủ hay xác thực thật. Chỉ lưu tại trình duyệt; không nhập dữ liệu cá nhân thật.",
          )}
        </span>
      </div>
      <div className="rec-toolbar">
        <label>
          {t(
            "招聘职责（受顶部演示身份约束）",
            "Nhiệm vụ (theo vai trò mẫu phía trên)",
          )}
          <select
            value={actor}
            onChange={(e) => {
              if (confirmLeave()) setActor(e.target.value as RecruitActor);
            }}
          >
            {options.map((a) => (
              <option key={a} value={a}>
                {bi(recruitActors[a])}
              </option>
            ))}
          </select>
        </label>
        <small>
          {t(
            "HR负责整理；管理层确认标准和决定；接任HR演示面试官。非真实授权。",
            "HR chuẩn bị; quản lý xác nhận và quyết định; người tiếp nhận đóng vai phỏng vấn. Không phải quyền thật.",
          )}
        </small>
      </div>
      <nav className="rec-tabs" aria-label={t("招聘模块", "Tuyển dụng")}>
        {(
          [
            ["overview", t("招聘工作台", "Bàn tuyển dụng"), BriefcaseBusiness],
            ["job", t("岗位与招聘物料", "Vị trí và ấn phẩm"), Layers3],
            ["interview", t("面试审核台", "Rà soát phỏng vấn"), ClipboardCheck],
            [
              "compare",
              t("对比与报告", "So sánh và báo cáo"),
              GitCompareArrows,
            ],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            className={tab === id ? "active" : ""}
            aria-current={tab === id ? "page" : undefined}
            onClick={() => go(id)}
          >
            <Icon size={17} />
            {label}
          </button>
        ))}
      </nav>
      {tab === "overview" && <RecruitOverview {...props} />}
      {tab === "job" && <JobDesk {...props} jobId={job} key={job} />}
      {tab === "interview" && (
        <InterviewDesk
          {...props}
          candidateId={safeCandidate}
          key={safeCandidate}
        />
      )}
      {tab === "compare" && (
        <Comparison {...props} initialCandidate={safeCandidate} />
      )}
      <details className="rec-panel rec-history">
        <summary>
          <History size={15} />
          {t("招聘操作记录", "Nhật ký tuyển dụng")} · {state.history.length}
        </summary>
        <p className="rec-hint">
          {t(
            "当前浏览器内的演示留痕，不是防篡改审计。",
            "Dấu vết mẫu trong trình duyệt, không phải kiểm toán chống sửa đổi.",
          )}
        </p>
        {state.history
          .filter(
            (h) =>
              actor !== "interviewer" ||
              !h.target.startsWith("BG-C") ||
              canSeeCandidate(actor, h.target),
          )
          .slice(-30)
          .reverse()
          .map((h, i) => (
            <div className="rec-log" key={i}>
              <time>{new Date(h.at).toLocaleString()}</time>
              <span>
                {bi(recruitActors[h.actor])} · {h.target} · {h.action}
              </span>
              <span>{h.note}</span>
            </div>
          ))}
      </details>
      {companyOpen && (
        <Modal
          title={t("BGOne 模拟企业资料", "Hồ sơ BGOne giả lập")}
          close={() => {
            if (confirmLeave()) setCompanyOpen(false);
          }}
        >
          <CompanyForm {...props} close={() => setCompanyOpen(false)} />
        </Modal>
      )}
    </div>
  );
}

function CompanyForm({
  state,
  actor,
  act,
  close,
}: Props & { close: () => void }) {
  const { t } = useWorkspace();
  const [draft, setDraft] = useState(state.company);
  const dirty = JSON.stringify(draft) !== JSON.stringify(state.company);
  useUnsavedChanges(dirty);
  return (
    <form
      className="rec-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (act({ type: "company", company: draft })) close();
      }}
    >
      <p className="rec-hint">
        {t(
          "模拟资料，不代表现实同名企业。名称固定；不提供虚构地址、资质、薪资或联系方式。修改后旧物料需按新企业版本重新确认。",
          "Hồ sơ giả lập, không đại diện công ty cùng tên. Tên cố định; không bịa địa chỉ, chứng nhận, lương hoặc liên hệ. Đổi hồ sơ cần xác nhận lại ấn phẩm theo phiên bản mới.",
        )}
      </p>
      {actor === "coordinator" && <RecruitmentKnowledge />}
      <label>
        {t("名称", "Tên")}
        <input value="BGOne" readOnly />
      </label>
      <label>
        {t("企业背景（原文保留）", "Giới thiệu (giữ nguyên văn)")}
        <textarea
          rows={7}
          value={draft.profile}
          readOnly={actor !== "coordinator"}
          onChange={(e) => setDraft({ ...draft, profile: e.target.value })}
        />
      </label>
      <label>
        {t("工作地点", "Địa điểm")}
        <input
          value={draft.location}
          readOnly={actor !== "coordinator"}
          onChange={(e) => setDraft({ ...draft, location: e.target.value })}
        />
      </label>
      <p>
        {t(
          "未确认：法定名称、详细地址、官网、品牌授权、薪资福利与联系方式。",
          "Chưa xác nhận: pháp danh, địa chỉ chi tiết, website, quyền thương hiệu, đãi ngộ và liên hệ.",
        )}
      </p>
      {actor === "coordinator" && (
        <button className="button primary" disabled={!dirty}>
          <Save size={16} />
          {t("保存企业新版本", "Lưu phiên bản công ty mới")}
        </button>
      )}
    </form>
  );
}

function RecruitOverview({ state, actor, go }: Props) {
  const { t, flow } = useWorkspace();
  const bi = useBi();
  const visible = state.candidates.filter((c) => canSeeCandidate(actor, c.id));
  const submitted = state.jobs.filter(
    (j) => j.versions.at(-1)!.status === "submitted",
  );
  const unchecked = visible.filter(
    (c) => !c.loaded || c.checkedRevision !== c.revision,
  );
  const pendingEval = visible.filter(
    (c) => !evaluationCurrent(state, c) || !latestEvaluation(c)?.reviewed,
  );
  const pendingReport = visible.filter(
    (c) =>
      evaluationCurrent(state, c) &&
      latestEvaluation(c)?.reviewed &&
      !latestEvaluation(c)?.reportReviewed,
  );
  return (
    <>
      <div className="rec-hero">
        <div>
          <span className="eyebrow">BGOne · BẮC NINH</span>
          <h2>
            {t("先有标准，再看证据。", "Tiêu chuẩn trước. Bằng chứng sau.")}
          </h2>
          <p>
            {t(
              "制造与贸易型模拟企业 · 五个岗位样本 · 一条完整招聘链",
              "Doanh nghiệp sản xuất và thương mại giả lập · 5 vị trí · 1 chuỗi tuyển dụng đầy đủ",
            )}
          </p>
          <button className="button primary" onClick={() => go("job", "hr")}>
            {t("进入人事行政主演示", "Mở ví dụ Nhân sự - Hành chính")}
            <ArrowRight size={16} />
          </button>
        </div>
        <div className="rec-hero-index">
          <strong>01—05</strong>
          <span>
            {t(
              "岗位样本，不是实际招聘数量",
              "Vị trí mẫu, không phải số lượng tuyển thật",
            )}
          </span>
        </div>
      </div>
      <div className="rec-stats">
        {[
          [t("待确认标准", "Tiêu chuẩn chờ xác nhận"), submitted.length],
          [t("待核对材料", "Tài liệu chờ kiểm tra"), unchecked.length],
          [
            t("待形成／复核评价", "Đánh giá chờ tạo / rà soát"),
            pendingEval.length,
          ],
          [t("待HR复核报告", "Báo cáo chờ HR rà soát"), pendingReport.length],
        ].map(([label, count]) => (
          <div className="rec-panel" key={label}>
            <span>{label}</span>
            <strong>{count}</strong>
          </div>
        ))}
      </div>
      <section className="rec-panel">
        <h2>{t("我的下一步", "Bước tiếp theo của tôi")}</h2>
        {actor === "owner" &&
          (submitted.length ? (
            submitted.map((j) => (
              <button
                className="rec-queue"
                key={j.id}
                onClick={() => go("job", j.id)}
              >
                {bi(jobSeeds.find((s) => s.id === j.id)!.title)} · V
                {j.versions.at(-1)!.version}
                <span>{t("待确认标准", "Chờ xác nhận tiêu chuẩn")} →</span>
              </button>
            ))
          ) : (
            <p className="rec-hint">
              {t(
                "暂无待确认标准。先由顶部 HR 身份提交岗位标准。",
                "Chưa có tiêu chuẩn chờ xác nhận. HR cần gửi tiêu chuẩn trước.",
              )}
            </p>
          ))}
        {actor === "coordinator" && (
          <>
            <button className="rec-queue" onClick={() => go("job", "hr")}>
              {t(
                "准备岗位标准、面试包与招聘物料",
                "Chuẩn bị tiêu chuẩn, câu hỏi và ấn phẩm",
              )}
              <ArrowRight size={16} />
            </button>
            {unchecked.map((c) => (
              <button
                className="rec-queue"
                key={c.id}
                onClick={() => go("interview", undefined, c.id)}
              >
                {c.id}
                <span>
                  {t("载入／核对合成材料", "Nạp / kiểm tra tài liệu giả lập")} →
                </span>
              </button>
            ))}
            {pendingReport.map((c) => (
              <button
                className="rec-queue"
                key={c.id}
                onClick={() => go("compare", undefined, c.id)}
              >
                {c.id}
                <span>{t("复核报告", "Rà soát báo cáo")} →</span>
              </button>
            ))}
            {visible
              .filter((c) => {
                const record = flow.imports?.find(
                  (d) => d.recruitment?.[0].candidateId === c.id,
                );
                return record
                  ? !record.processedLines.length
                  : !!recruitmentToken(state, c.id);
              })
              .map((c) => (
                <button
                  className="rec-queue"
                  key={`handoff-${c.id}`}
                  onClick={() => go("compare", undefined, c.id)}
                >
                  {c.id}
                  <span>
                    {t(
                      "接收 / 继续招聘入职交接",
                      "Nhận / tiếp tục chuyển sang nhận việc",
                    )}{" "}
                    →
                  </span>
                </button>
              ))}
          </>
        )}
        {actor === "interviewer" &&
          pendingEval.map((c) => (
            <button
              className="rec-queue"
              key={c.id}
              onClick={() => go("interview", undefined, c.id)}
            >
              {c.id}
              <span>
                {t("核对材料与评价", "Kiểm tra tài liệu và đánh giá")} →
              </span>
            </button>
          ))}
        {actor === "decision" && (
          <button className="rec-queue" onClick={() => go("compare")}>
            {t(
              "查看报告成熟度，再记录人工决定",
              "Xem mức hoàn thiện rồi ghi quyết định",
            )}
            <ArrowRight size={16} />
          </button>
        )}
      </section>
      <div className="rec-job-grid">
        {jobSeeds.map((seed) => {
          const v = latestVersion(state, seed.id);
          return (
            <button
              className="rec-panel rec-job-card"
              key={seed.id}
              onClick={() => go("job", seed.id)}
            >
              <Badge tone={v.status === "confirmed" ? "green" : "neutral"}>
                {bi(versionStatus[v.status])} · V{v.version}
              </Badge>
              <h3>{bi(seed.title)}</h3>
              <p>{bi(seed.department)}</p>
              <small>
                {seed.id === "hr"
                  ? t(
                      "完整链 · 3名合成候选人",
                      "Chuỗi đầy đủ · 3 ứng viên giả lập",
                    )
                  : t(
                      "岗位样本 · 无候选人案例",
                      "Vị trí mẫu · Chưa có ứng viên",
                    )}
              </small>
              <ArrowRight size={18} />
            </button>
          );
        })}
      </div>
    </>
  );
}

function JobDesk(props: Props & { jobId: string }) {
  const { state, jobId, actor, act, go } = props;
  const { t, confirmLeave } = useWorkspace();
  const bi = useBi();
  const [versionDirty, setVersionDirty] = useState(false);
  const job = state.jobs.find((j) => j.id === jobId)!;
  const seed = jobSeeds.find((j) => j.id === jobId)!;
  const [selectedVersion, setSelectedVersion] = useState<number | null>(null);
  const current = job.versions.at(-1)!;
  const v = job.versions.find((v) => v.version === selectedVersion) || current;
  const [note, setNote] = useState("");
  useUnsavedChanges(!!note.trim());
  return (
    <>
      <div className="rec-context">
        <label>
          {t("岗位", "Vị trí")}
          <select value={jobId} onChange={(e) => go("job", e.target.value)}>
            {jobSeeds.map((j) => (
              <option value={j.id} key={j.id}>
                {bi(j.title)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("查看版本", "Xem phiên bản")}
          <select
            value={v.version}
            onChange={(e) => {
              if (confirmLeave()) setSelectedVersion(Number(e.target.value));
            }}
          >
            {job.versions.map((v) => (
              <option key={v.version} value={v.version}>
                V{v.version} · {bi(versionStatus[v.status])}
              </option>
            ))}
          </select>
        </label>
        <Badge tone={v.status === "confirmed" ? "green" : "amber"}>
          {bi(versionStatus[v.status])}
        </Badge>
      </div>
      {v.version !== current.version && (
        <p className="rec-warning">
          {t(
            "历史版本，只读查看当时内容与状态；不能审批或导出。请切换最新版本继续。",
            "Phiên bản lịch sử, chỉ đọc nội dung và trạng thái khi đó; không duyệt hay xuất. Chọn bản mới nhất để tiếp tục.",
          )}
        </p>
      )}
      <div className="rec-panel">
        <h2>{bi(seed.title)}</h2>
        <p className="rec-hint">
          {bi(seed.department)} · {v.company.location} ·{" "}
          {t("企业资料版本", "Hồ sơ công ty")} C{v.companyRevision}
        </p>
        <p>{v.company.profile}</p>
        <p className="rec-hint">
          {t(
            "招聘人数：主演示1人；其他岗位待确认。薪资、福利、班次、必要语言条件与联系方式均待企业确认。",
            "Số lượng: ví dụ chính 1 người; vị trí khác chờ xác nhận. Lương, phúc lợi, ca, ngôn ngữ bắt buộc và liên hệ chờ công ty xác nhận.",
          )}
        </p>
      </div>
      {v.companyRevision !== state.companyRevision && (
        <div className="rec-warning">
          {t(
            "企业资料已有新版本。此处保留历史快照；新物料导出前须由HR另存新岗位版本并重新确认。",
            "Hồ sơ công ty đã đổi. Giữ bản cũ; HR cần lưu phiên bản vị trí mới và xác nhận trước khi xuất ấn phẩm.",
          )}
        </div>
      )}
      <VersionEditor
        {...props}
        act={(command) => {
          const ok = act(command);
          if (ok && command.type === "version") setSelectedVersion(null);
          return ok;
        }}
        version={v}
        onDirty={setVersionDirty}
        latest={v.version === current.version}
        key={v.version}
      />
      {v.version === current.version && (
        <section className="rec-panel rec-form">
          <h3>{t("标准确认", "Xác nhận tiêu chuẩn")}</h3>
          <p className="rec-hint">
            {t(
              "确认的是职责、维度、权重及行为尺度，不是录用决定。修改已确认内容需要新版本。",
              "Xác nhận nhiệm vụ, tiêu chí, trọng số và thang hành vi, không phải quyết định tuyển. Sửa cần phiên bản mới.",
            )}
          </p>
          <div className="rec-actions">
            {actor === "coordinator" && v.status === "draft" && (
              <button
                className="button primary"
                disabled={versionDirty}
                onClick={() => {
                  if (confirmLeave())
                    act({ type: "submit", job: jobId, version: v.version });
                }}
              >
                {t("提交业务确认", "Gửi xác nhận chuyên môn")}
              </button>
            )}
            {actor === "owner" && v.status === "submitted" && (
              <>
                <button
                  className="button primary"
                  onClick={() =>
                    act({ type: "confirm", job: jobId, version: v.version })
                  }
                >
                  <Check size={16} />
                  {t("确认此版本标准", "Xác nhận phiên bản này")}
                </button>
                <input
                  aria-label={t("退回理由", "Lý do trả lại")}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={t("退回必须填写理由", "Trả lại cần lý do")}
                />
                <button
                  className="button"
                  disabled={!note.trim()}
                  onClick={() => {
                    if (
                      act({
                        type: "return",
                        job: jobId,
                        version: v.version,
                        note,
                      })
                    )
                      setNote("");
                  }}
                >
                  {t("退回补充", "Trả lại bổ sung")}
                </button>
              </>
            )}
            {actor === "coordinator" && v.status === "confirmed" && !v.pack && (
              <button
                className="button primary"
                disabled={versionDirty}
                onClick={() =>
                  act({ type: "pack", job: jobId, version: v.version })
                }
              >
                <Sparkles size={16} />
                {jobId === "hr"
                  ? t("生成10题面试包（预置）", "Tạo bộ 10 câu (có sẵn)")
                  : t("生成问题方向（预置）", "Tạo hướng câu hỏi (có sẵn)")}
              </button>
            )}
          </div>
          <p className="rec-hint">
            {versionDirty &&
              t(
                "有未保存编辑，请先另存新版本。",
                "Có chỉnh sửa chưa lưu; lưu phiên bản mới trước.",
              )}
            {t(
              "顶部切换管理层可确认标准；HR负责提交与生成。",
              "Đổi sang quản lý phía trên để xác nhận; HR gửi và tạo nội dung.",
            )}
          </p>
        </section>
      )}
      {v.pack && (
        <section className="rec-panel">
          <h2>
            {jobId === "hr"
              ? t("10道核心题 · 绑定标准", "10 câu cốt lõi · Gắn tiêu chuẩn")
              : t(
                  "问题方向样本 · 非完整面试包",
                  "Hướng câu hỏi mẫu · Chưa đầy đủ",
                )}{" "}
            V{v.version}
          </h2>
          <p className="rec-hint">
            {t(
              "这是预置问题，不是实时模型生成。情境回答只证明思路，不证明做过。统一追问：情境、本人行动、结果与可核实依据。",
              "Câu hỏi có sẵn, không do mô hình tạo trực tiếp. Trả lời giả định không chứng minh đã làm. Hỏi thêm bối cảnh, hành động cá nhân, kết quả và căn cứ.",
            )}
          </p>
          <p className="rec-hint">
            {t(
              "修改岗位要求不会自动改写预置题，请人工核对适用性。",
              "Sửa yêu cầu không tự viết lại câu hỏi có sẵn; cần kiểm tra mức phù hợp thủ công.",
            )}
          </p>
          {seed.questions.map((q, i) => {
            const dimension =
              jobId === "hr" ? Math.floor(i / 2) : i % v.criteria.length;
            return (
              <details className="rec-question" key={i}>
                <summary>
                  <span>Q{String(i + 1).padStart(2, "0")}</span>
                  {bi(q)}
                </summary>
                <p>
                  <strong>{bi(v.criteria[dimension].title)}</strong> ·{" "}
                  {bi(v.criteria[dimension].requirement)}
                </p>
                <p>
                  {t(
                    "追问：你本人具体做了什么？结果如何记录？还有什么未核实？",
                    "Hỏi thêm: Bạn đã làm gì? Ghi kết quả ở đâu? Điều gì chưa xác minh?",
                  )}
                </p>
              </details>
            );
          })}
        </section>
      )}
      {jobId === "hr" && v.pack && (
        <RecruitMaterials
          {...props}
          version={v}
          draftDirty={versionDirty}
          latest={v.version === current.version}
        />
      )}
      {jobId === "hr" && (
        <RecruitmentSourcing
          state={state}
          actor={actor}
          job={jobId}
          version={v.version}
          dirty={versionDirty}
          open={(id) => go("interview", undefined, id)}
        />
      )}
      {jobId === "hr" && (
        <section className="rec-panel">
          <h2>{t("本岗位合成候选人", "Ứng viên giả lập của vị trí")}</h2>
          {candidateSeeds
            .filter((c) => canSeeCandidate(actor, c.id))
            .map((c) => (
              <button
                className="rec-queue"
                key={c.id}
                onClick={() => go("interview", undefined, c.id)}
              >
                <span>
                  <strong>{c.id}</strong> · {bi(c.summary)}
                </span>
                <ArrowRight size={16} />
              </button>
            ))}
        </section>
      )}
    </>
  );
}

function VersionEditor({
  state,
  actor,
  act,
  jobId,
  version: v,
  latest,
  onDirty,
}: Props & {
  jobId: string;
  version: JobVersion;
  latest: boolean;
  onDirty: (dirty: boolean) => void;
}) {
  const { t } = useWorkspace();
  const bi = useBi();
  const seed = jobSeeds.find((j) => j.id === jobId)!;
  const [jd, setJd] = useState<Bi>(v.jd);
  const [criteria, setCriteria] = useState<Criterion[]>(v.criteria);
  const [preview, setPreview] = useState(false);
  const dirty =
    JSON.stringify(jd) !== JSON.stringify(v.jd) ||
    JSON.stringify(criteria) !== JSON.stringify(v.criteria);
  useUnsavedChanges(dirty);
  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);
  const editable = actor === "coordinator" && latest;
  const update = (i: number, patch: Partial<Criterion>) =>
    setCriteria(criteria.map((c, n) => (n === i ? { ...c, ...patch } : c)));
  return (
    <section className="rec-panel rec-form">
      <div className="rec-section-title">
        <h2>{t("JD与评价标准", "JD và tiêu chuẩn")}</h2>
        {editable && (
          <button className="button" onClick={() => setPreview(true)}>
            <Sparkles size={15} />
            {t("预览预置岗位草稿", "Xem trước bản nháp có sẵn")}
          </button>
        )}
      </div>
      {editable && <RecruitmentKnowledge />}
      <div className="rec-two">
        {([0, 1] as const).map((i) => (
          <label key={i}>
            {i === 0 ? "JD · 中文" : "JD · Tiếng Việt"}
            <textarea
              rows={7}
              readOnly={!editable}
              value={jd[i]}
              onChange={(e) =>
                setJd(
                  i === 0 ? [e.target.value, jd[1]] : [jd[0], e.target.value],
                )
              }
            />
          </label>
        ))}
      </div>
      <p className="rec-hint">
        {t(
          "双语样本待母语复核；编辑保留原文，不会自动翻译。",
          "Bản song ngữ cần người bản ngữ rà soát; chỉnh sửa không tự dịch.",
        )}
      </p>
      <div className="rec-criteria">
        {criteria.map((c, i) => (
          <div className="rec-criterion" key={i}>
            <div>
              <strong>{bi(c.title)}</strong>
              <label className="rec-weight">
                {t("权重", "Trọng số")}
                <input
                  type="number"
                  min={1}
                  max={100}
                  readOnly={!editable}
                  value={c.weight}
                  onChange={(e) =>
                    update(i, { weight: Number(e.target.value) })
                  }
                />
                %
              </label>
            </div>
            <div className="rec-two">
              {([0, 1] as const).map((l) => (
                <label key={l}>
                  {l === 0 ? "标准 · 中文" : "Tiêu chuẩn · Tiếng Việt"}
                  <textarea
                    rows={2}
                    readOnly={!editable}
                    value={c.requirement[l]}
                    onChange={(e) =>
                      update(i, {
                        requirement:
                          l === 0
                            ? [e.target.value, c.requirement[1]]
                            : [c.requirement[0], e.target.value],
                      })
                    }
                  />
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
      <details className="rec-question">
        <summary>
          {t(
            "共同四级行为尺度（待业务确认）",
            "Thang hành vi bốn mức (chờ chuyên môn xác nhận)",
          )}
        </summary>
        {levels.map((l, i) => (
          <p key={i}>{bi(l)}</p>
        ))}
        <p>
          {t(
            "待评估不是0分；不根据声音、口音、性别或年龄推断能力。首批不启用百分制排名。",
            "Chưa đánh giá không phải 0; không suy đoán qua giọng, giới hay tuổi. Chưa dùng xếp hạng điểm phần trăm.",
          )}
        </p>
      </details>
      {editable && (
        <div className="rec-actions">
          <button
            className="button primary"
            disabled={!dirty && v.companyRevision === state.companyRevision}
            onClick={() => {
              if (act({ type: "version", job: jobId, jd, criteria })) {
                setJd(v.jd);
                setCriteria(v.criteria);
              }
            }}
          >
            <Save size={16} />
            {t("另存岗位新版本", "Lưu phiên bản vị trí mới")}
          </button>
          <span className="rec-hint">
            {t("权重合计", "Tổng trọng số")}{" "}
            {criteria.reduce((s, c) => s + c.weight, 0)}% ·{" "}
            {t("新版本需重新确认", "Phiên bản mới cần xác nhận lại")}
          </span>
        </div>
      )}
      {preview && (
        <Modal
          title={t(
            "预置草稿预览 · 不会直接覆盖",
            "Xem trước bản có sẵn · Không ghi đè trực tiếp",
          )}
          close={() => setPreview(false)}
        >
          <div className="rec-form">
            <p className="rec-hint">
              {t(
                "这不是实时生成。采用后仅替换编辑区，仍需另存新版本；不会自动补全你修改后的企业背景。",
                "Không tạo trực tiếp. Áp dụng chỉ thay vùng sửa, cần lưu bản mới; không tự thích nghi hồ sơ công ty đã sửa.",
              )}
            </p>
            <p>{bi(seed.jd)}</p>
            <ul>
              {seed.criteria.map((c, i) => (
                <li key={i}>
                  {bi(c.title)} · {c.weight}% · {bi(c.requirement)}
                </li>
              ))}
            </ul>
            <button
              className="button primary"
              onClick={() => {
                setJd(structuredClone(seed.jd));
                setCriteria(structuredClone(seed.criteria));
                setPreview(false);
              }}
            >
              {t("将预置内容放入编辑区", "Đưa nội dung có sẵn vào vùng sửa")}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}

function RecruitMaterials({
  state,
  actor,
  act,
  jobId,
  version: v,
  latest,
  draftDirty,
}: Props & {
  jobId: string;
  version: JobVersion;
  latest: boolean;
  draftDirty: boolean;
}) {
  const { t, notify } = useWorkspace();
  const bi = useBi();
  const [style, setStyle] = useState(0);
  const [language, setLanguage] = useState<"zh" | "vi" | "both">("both");
  const [busy, setBusy] = useState(false);
  const seed = jobSeeds.find((j) => j.id === jobId)!;
  const svg = posterSvg(seed.title, v, style, language);
  return (
    <section className="rec-panel">
      <h2>{t("招聘文案与模板海报", "Nội dung và áp phích mẫu")}</h2>
      <p className="rec-hint">
        {t(
          "预置双语文案＋确定性模板排版，不是图片模型。缺失信息不补造；导出始终带模拟标识。",
          "Nội dung song ngữ có sẵn + bố cục mẫu, không phải mô hình ảnh. Không bịa thông tin; xuất luôn có nhãn giả lập.",
        )}
      </p>
      <div className="rec-two">
        <div>
          <div className="rec-copy">
            <strong>BGOne · {bi(seed.title)}</strong>
            <p>{bi(v.jd)}</p>
            <p>{v.company.location}</p>
            <p>
              {t(
                "薪资、福利、班次、联系方式：待企业确认。模拟招聘，非正式发布。",
                "Lương, phúc lợi, ca, liên hệ: chờ xác nhận. Giả lập, không phải tin tuyển thật.",
              )}
            </p>
          </div>
          <div className="rec-form">
            <label>
              {t("版式", "Bố cục")}
              <select
                value={style}
                onChange={(e) => setStyle(Number(e.target.value))}
              >
                {posterStyles.map((s, i) => (
                  <option key={i} value={i}>
                    {bi(s)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("海报语言", "Ngôn ngữ áp phích")}
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as typeof language)}
              >
                <option value="both">中文 + Tiếng Việt</option>
                <option value="zh">中文</option>
                <option value="vi">Tiếng Việt</option>
              </select>
            </label>
          </div>
          {actor === "coordinator" && latest && !v.materialApproved && (
            <button
              className="button"
              disabled={
                draftDirty || v.companyRevision !== state.companyRevision
              }
              onClick={() =>
                act({ type: "material", job: jobId, version: v.version })
              }
            >
              {t("确认本版本演示物料", "Xác nhận ấn phẩm mẫu phiên bản này")}
            </button>
          )}
          <p className="rec-hint">
            {t(
              "物料确认仅表示演示内容已核对，不是品牌授权或正式发布审批。",
              "Xác nhận chỉ là kiểm tra nội dung mẫu, không phải quyền thương hiệu hay duyệt đăng thật.",
            )}
          </p>
          <button
            className="button primary"
            disabled={
              actor !== "coordinator" ||
              !v.materialApproved ||
              !latest ||
              draftDirty ||
              busy ||
              v.companyRevision !== state.companyRevision
            }
            onClick={async () => {
              setBusy(true);
              try {
                await downloadPoster(
                  svg,
                  `BGOne-${jobId}-v${v.version}-${language}-${style + 1}.png`,
                );
                notify(
                  t(
                    "已发起PNG下载，请检查下载文件。",
                    "Đã bắt đầu tải PNG; kiểm tra tệp tải xuống.",
                  ),
                );
              } catch {
                notify(
                  t(
                    "海报导出失败，可保留当前选择重试。",
                    "Xuất thất bại, giữ lựa chọn và thử lại.",
                  ),
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            <Image size={16} />
            {busy
              ? t("排版中…", "Đang dựng…")
              : t("导出模拟海报 PNG", "Xuất áp phích giả lập PNG")}
          </button>
        </div>
        <img
          className="rec-poster"
          src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
          alt={t("BGOne模拟招聘海报预览", "Xem trước áp phích BGOne giả lập")}
        />
      </div>
    </section>
  );
}

function InterviewDesk(props: Props & { candidateId: string }) {
  const { state, actor, act, go, candidateId } = props;
  const { t, confirmLeave } = useWorkspace();
  const bi = useBi();
  const c = state.candidates.find((c) => c.id === candidateId)!;
  const seed = candidateSeeds.find((s) => s.id === candidateId)!;
  const current = latestEvaluation(c);
  const valid = evaluationCurrent(state, c);
  const standard = latestConfirmed(state);
  const [oldId, setOldId] = useState<number | null>(null);
  const shown = c.evaluations.find((e) => e.id === oldId) || current;
  const [reviewNote, setReviewNote] = useState("");
  useUnsavedChanges(!!reviewNote.trim());
  const canEdit = actor === "coordinator" || actor === "interviewer";
  const checked = c.checkedRevision === c.revision;
  return (
    <>
      <div className="rec-context">
        <label>
          {t("合成候选人", "Ứng viên giả lập")}
          <select
            value={candidateId}
            onChange={(e) => go("interview", undefined, e.target.value)}
          >
            {candidateSeeds
              .filter((c) => canSeeCandidate(actor, c.id))
              .map((c) => (
                <option key={c.id}>{c.id}</option>
              ))}
          </select>
        </label>
        <Badge>
          {t("人事行政专员 · 第一轮", "Nhân sự - Hành chính · Vòng 1")}
        </Badge>
        <Badge tone={checked ? "green" : "amber"}>
          {checked
            ? t(
                "文字已核对，不代表经历核实",
                "Đã kiểm tra chữ, chưa xác minh kinh nghiệm",
              )
            : t("材料待核对", "Tài liệu chờ kiểm tra")}
        </Badge>
      </div>
      <div className="rec-panel">
        <h2>{c.id}</h2>
        <p>{bi(seed.summary)}</p>
        <p className="rec-hint">
          {t(
            "全部为合成回答；中文原始样本＋越文参考译文（待母语复核）。无录音，无真实时间戳。未问到的项目不能自动补答。",
            "Toàn bộ là trả lời giả lập; mẫu gốc tiếng Trung + bản dịch tiếng Việt tham khảo (chờ bản ngữ rà soát). Không có âm thanh hay mốc thời gian thật. Không tự điền câu chưa hỏi.",
          )}
        </p>
        {!standard?.pack && (
          <p className="rec-warning">
            {t(
              "先由HR提交岗位标准、管理层确认，再由HR生成面试包，才能形成评价。",
              "HR gửi tiêu chuẩn, quản lý xác nhận, HR tạo bộ câu hỏi trước khi đánh giá.",
            )}{" "}
            <button className="rec-link" onClick={() => go("job", "hr")}>
              {t("查看岗位 →", "Xem vị trí →")}
            </button>
          </p>
        )}
        {!c.loaded && canEdit && (
          <button
            className="button primary"
            onClick={() => act({ type: "load", candidate: c.id })}
          >
            {t("载入合成逐字稿", "Nạp bản ghi giả lập")}
          </button>
        )}
      </div>
      {c.loaded && (
        <>
          <div className="rec-review-layout">
            <TranscriptEditor
              {...props}
              candidate={c}
              key={`${c.id}-${c.revision}`}
            />
            <section className="rec-panel">
              <h2>{t("材料核对与评价", "Kiểm tra và đánh giá")}</h2>
              <p className="rec-hint">
                {t(
                  "核对范围：文字、说话人归属、原文与参考译文。候选人自述不等于已经核实的事实。",
                  "Kiểm tra chữ, người nói, bản gốc và bản dịch. Tự thuật của ứng viên không phải sự thật đã xác minh.",
                )}
              </p>
              <p>
                {t("逐字稿版本", "Phiên bản bản ghi")} T{c.revision} ·{" "}
                {standard
                  ? `V${standard.version}`
                  : t("标准未确认", "Chưa xác nhận tiêu chuẩn")}
              </p>
              {canEdit && !checked && (
                <button
                  className="button"
                  onClick={() => {
                    if (confirmLeave()) act({ type: "check", candidate: c.id });
                  }}
                >
                  <Check size={16} />
                  {t(
                    "确认文字与归属已核对",
                    "Xác nhận đã kiểm tra chữ và người nói",
                  )}
                </button>
              )}
              {canEdit && (
                <button
                  className="button primary"
                  disabled={
                    !checked ||
                    !standard?.pack ||
                    !presetAvailable(state, c) ||
                    valid
                  }
                  onClick={() => {
                    if (confirmLeave())
                      act({ type: "generate", candidate: c.id });
                  }}
                >
                  <Sparkles size={16} />
                  {t("载入预置评价草稿", "Nạp đánh giá nháp có sẵn")}
                </button>
              )}
              {!presetAvailable(state, c) && (
                <p className="rec-warning">
                  {t(
                    "企业、标准或逐字稿已偏离预置案例。禁止套用原分析，请核对后使用下方人工评价。",
                    "Hồ sơ, tiêu chuẩn hoặc bản ghi đã khác mẫu. Không dùng phân tích cũ; kiểm tra rồi đánh giá thủ công.",
                  )}
                </p>
              )}
              {current && !valid && (
                <p className="rec-warning">
                  {t(
                    "旧评价依据已变化，需重新评价和复核。历史记录仍保留。",
                    "Căn cứ đánh giá cũ đã đổi, cần đánh giá và rà soát lại. Giữ lịch sử.",
                  )}
                </p>
              )}
              <details className="rec-question">
                <summary>
                  {t("查看10道题的覆盖情况", "Xem độ phủ 10 câu hỏi")}
                </summary>
                {jobSeeds[0].questions.map((q, i) => {
                  const matching = seed.paragraphs.filter(
                    (p) =>
                      p.answered && questionNumbers(p.question).includes(i + 1),
                  );
                  return (
                    <p key={i}>
                      <strong>Q{i + 1}</strong> · {bi(q)}
                      <br />
                      <small>
                        {matching.length
                          ? matching.map((p) => p.id).join(" / ")
                          : t(
                              "未收集到回答，需补问",
                              "Chưa có câu trả lời, cần hỏi thêm",
                            )}
                      </small>
                    </p>
                  );
                })}
              </details>
            </section>
          </div>
          {shown && (
            <section className="rec-panel">
              <div className="rec-section-title">
                <h2>{t("证据评价", "Đánh giá có bằng chứng")}</h2>
                <label>
                  {t("评价历史", "Lịch sử đánh giá")}
                  <select
                    value={shown.id}
                    onChange={(e) => {
                      if (confirmLeave()) setOldId(Number(e.target.value));
                    }}
                  >
                    {c.evaluations.map((e) => (
                      <option value={e.id} key={e.id}>
                        E{e.id} · V{e.version} / T{e.transcriptRevision}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <p className="rec-hint">
                {t(
                  "评价只反映本次材料，不是人格判断、背景核实或录用概率。无证据不打分。",
                  "Chỉ đánh giá tài liệu lần này, không phải tính cách, xác minh lý lịch hay xác suất tuyển. Không có bằng chứng thì không chấm.",
                )}
              </p>
              <EvaluationCards
                state={state}
                candidate={c}
                evaluation={shown}
                locate
              />
            </section>
          )}
          {canEdit && checked && standard?.pack && (
            <ManualRatings
              {...props}
              candidate={c}
              key={`${c.id}-${c.revision}-${standard.version}-${current?.id || 0}`}
              onSaved={() => setOldId(null)}
            />
          )}
          {actor === "interviewer" && current && valid && !current.reviewed && (
            <section className="rec-panel rec-form">
              <h3>
                {t(
                  "面试官复核当前评价",
                  "Người phỏng vấn rà soát đánh giá hiện tại",
                )}
              </h3>
              <label>
                {t("复核说明", "Ghi chú rà soát")}
                <textarea
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder={t(
                    "说明引用、等级和待核实事项是否准确；不是确认经历真实。",
                    "Nêu độ đúng của dẫn chứng, mức và điểm cần xác minh; không xác nhận kinh nghiệm là thật.",
                  )}
                />
              </label>
              <button
                className="button primary"
                disabled={!reviewNote.trim()}
                onClick={() => {
                  if (
                    act({ type: "review", candidate: c.id, note: reviewNote })
                  )
                    setReviewNote("");
                }}
              >
                {t("确认本轮评价已复核", "Xác nhận đã rà soát đánh giá")}
              </button>
            </section>
          )}
          {current?.reviewed && valid && (
            <div className="rec-warning">
              {t(
                "面试官已复核。下一步由HR在报告页复核报告；仍非录用决定。",
                "Người phỏng vấn đã rà soát. HR rà soát báo cáo ở bước sau; chưa phải quyết định tuyển.",
              )}
              <button
                className="rec-link"
                onClick={() => go("compare", undefined, c.id)}
              >
                {t("查看对比与报告 →", "Xem so sánh và báo cáo →")}
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}

function questionNumbers(s: string) {
  const result: number[] = [];
  for (const part of s.split("、")) {
    const match = part.match(/Q(\d+)(?:–Q?(\d+))?/);
    if (match) {
      for (let i = Number(match[1]); i <= Number(match[2] || match[1]); i++)
        result.push(i);
    }
  }
  return result;
}

function TranscriptEditor({
  candidate: c,
  actor,
  act,
}: Props & { candidate: CandidateRecord }) {
  const { t } = useWorkspace();
  const seed = candidateSeeds.find((s) => s.id === c.id)!;
  const [draft, setDraft] = useState(c.paragraphs);
  const dirty = JSON.stringify(draft) !== JSON.stringify(c.paragraphs);
  useUnsavedChanges(dirty);
  const editable = actor === "coordinator" || actor === "interviewer";
  return (
    <section className="rec-panel rec-form">
      <h2>
        {t("逐字稿原文与参考译文", "Bản ghi gốc và bản dịch tham khảo")} · T
        {c.revision}
      </h2>
      {draft.map((p, i) => (
        <details
          className="rec-question"
          key={p.id}
          open={i === 0 ? true : undefined}
          id={`rec-source-${p.id}`}
          tabIndex={-1}
        >
          <summary>
            {p.id} · {seed.paragraphs[i].question} ·{" "}
            {seed.paragraphs[i].answered
              ? t("候选人合成回答", "Trả lời giả lập")
              : t("未问到", "Chưa hỏi")}
          </summary>
          {seed.paragraphs[i].answered ? (
            ([0, 1] as const).map((l) => (
              <label key={l}>
                {l === 0
                  ? "中文 · 原始合成样本"
                  : "Tiếng Việt · Bản dịch tham khảo"}
                <textarea
                  rows={4}
                  readOnly={!editable}
                  value={p.text[l]}
                  onChange={(e) =>
                    setDraft(
                      draft.map((p, n) =>
                        n === i
                          ? {
                              ...p,
                              text:
                                l === 0
                                  ? [e.target.value, p.text[1]]
                                  : [p.text[0], e.target.value],
                            }
                          : p,
                      ),
                    )
                  }
                />
              </label>
            ))
          ) : (
            <p>
              {t(
                "请另行收集回答；首批不将缺失标记直接改成有效面试证据。",
                "Cần thu thập câu trả lời riêng; không đổi nhãn thiếu thành bằng chứng trong bản đầu.",
              )}
            </p>
          )}
        </details>
      ))}
      {editable && (
        <button
          className="button"
          disabled={!dirty}
          onClick={() =>
            act({ type: "transcript", candidate: c.id, paragraphs: draft })
          }
        >
          <Save size={16} />
          {t(
            "保存修订（使旧评价待复核）",
            "Lưu sửa đổi (cần rà soát lại đánh giá cũ)",
          )}
        </button>
      )}
      {c.transcripts.length > 1 && (
        <details className="rec-question">
          <summary>
            {t("原文历史快照", "Lịch sử bản ghi")} · {c.transcripts.length}
          </summary>
          {c.transcripts.slice(0, -1).map((tr) => (
            <details className="rec-question" key={tr.revision}>
              <summary>T{tr.revision}</summary>
              {tr.paragraphs.map((p) => (
                <p key={p.id}>
                  <strong>{p.id}</strong>
                  <br />
                  {p.text[0]}
                  <br />
                  {p.text[1]}
                </p>
              ))}
            </details>
          ))}
        </details>
      )}
    </section>
  );
}

function EvaluationCards({
  state,
  candidate: c,
  evaluation: e,
  locate = false,
}: {
  state: RecruitmentState;
  candidate: CandidateRecord;
  evaluation: Evaluation;
  locate?: boolean;
}) {
  const { t } = useWorkspace();
  const bi = useBi();
  const version = state.jobs[0].versions.find((v) => v.version === e.version)!;
  const paragraphs = c.transcripts.find(
    (tr) => tr.revision === e.transcriptRevision,
  )!.paragraphs;
  const valid = evaluationCurrent(state, c, e);
  return (
    <div className="rec-evidence">
      <p>
        <Badge tone={valid ? "green" : "amber"}>
          {valid
            ? t("依据版本当前有效", "Căn cứ hiện tại hợp lệ")
            : t("历史依据／需重新评价", "Căn cứ lịch sử / Cần đánh giá lại")}
        </Badge>{" "}
        E{e.id} · V{e.version} / T{e.transcriptRevision} ·{" "}
        {e.reviewed
          ? t("面试官已复核", "Người phỏng vấn đã rà soát")
          : t("评价草稿待复核", "Đánh giá nháp chờ rà soát")}
      </p>
      {e.ratings.map((r, i) => (
        <article className="rec-evidence-card" key={i}>
          <div className="rec-section-title">
            <h3>
              {bi(version.criteria[i].title)}{" "}
              <small>{version.criteria[i].weight}%</small>
            </h3>
            <Badge tone={r.level === null ? "amber" : "blue"}>
              {r.level === null
                ? t("待评估", "Chưa đánh giá")
                : t(`${r.level}级`, `Mức ${r.level}`)}
            </Badge>
          </div>
          <p>{bi(r.reason)}</p>
          {r.refs.map((id) => {
            const p = paragraphs.find((p) => p.id === id)!;
            return (
              <blockquote key={id}>
                <strong>
                  {id} · T{e.transcriptRevision}
                </strong>
                <p>“{bi(p.text)}”</p>
                {locate && e.transcriptRevision === c.revision && (
                  <button
                    className="rec-link"
                    onClick={() => {
                      const el = document.getElementById(`rec-source-${id}`);
                      if (el instanceof HTMLDetailsElement) {
                        el.open = true;
                        el.scrollIntoView({
                          behavior: "smooth",
                          block: "center",
                        });
                        el.focus({ preventScroll: true });
                      }
                    }}
                  >
                    {t("定位原文", "Định vị bản gốc")}
                  </button>
                )}
              </blockquote>
            );
          })}
          <p className="rec-hint">
            <strong>{t("下一轮：", "Vòng sau: ")}</strong>
            {bi(r.followup)}
          </p>
        </article>
      ))}
      {e.reviewNote && (
        <p>
          {t("面试官复核说明：", "Ghi chú rà soát: ")}
          {e.reviewNote}
        </p>
      )}
    </div>
  );
}

function ManualRatings({
  state,
  actor,
  candidate: c,
  act,
  onSaved,
}: Props & { candidate: CandidateRecord; onSaved: () => void }) {
  const { t } = useWorkspace();
  const bi = useBi();
  const standard = latestConfirmed(state)!;
  const current = latestEvaluation(c);
  const blank: SampleRating[] = standard.criteria.map(() => ({
    level: null,
    refs: [],
    reason: ["证据不足，待评估。", "Thiếu bằng chứng, chưa đánh giá."],
    followup: ["补问具体行动与结果。", "Hỏi thêm hành động và kết quả cụ thể."],
  }));
  const initial =
    evaluationCurrent(state, c) && current ? current.ratings : blank;
  const [ratings, setRatings] = useState(initial);
  const [note, setNote] = useState("");
  const dirty =
    JSON.stringify(ratings) !== JSON.stringify(initial) || !!note.trim();
  useUnsavedChanges(dirty);
  const update = (index: number, patch: Partial<SampleRating>) =>
    setRatings(ratings.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  const seed = candidateSeeds.find((s) => s.id === c.id)!;
  return (
    <details className="rec-panel">
      <summary>
        {t(
          "人工补充／修订评价（另存，不覆盖历史）",
          "Bổ sung / sửa đánh giá thủ công (lưu mới, giữ lịch sử)",
        )}
      </summary>
      <div className="rec-form">
        <RecruitmentMatching
          state={state}
          actor={actor}
          candidate={c.id}
          draftVersion={JSON.stringify([ratings, note])}
          onAdopt={(next, basis) => {
            setRatings(next);
            setNote(basis);
          }}
        />
        <CandidateService
          state={state}
          actor={actor}
          candidate={c.id}
          draftVersion={JSON.stringify([ratings, note])}
          originalNote={note}
          onAdopt={setNote}
        />
        <p className="rec-hint">
          {t(
            "对修改后的材料不做假分析。人工选择等级、引用和理由；保留双语输入，不自动翻译。保存后须面试官重新复核。",
            "Không giả phân tích tài liệu đã sửa. Chọn mức, dẫn chứng, lý do thủ công; không tự dịch. Sau lưu cần người phỏng vấn rà soát lại.",
          )}
        </p>
        {ratings.map((r, i) => (
          <div className="rec-criterion" key={i}>
            <h3>{bi(standard.criteria[i].title)}</h3>
            <label>
              {t("等级", "Mức")}
              <select
                value={r.level ?? ""}
                onChange={(e) =>
                  update(i, {
                    level: e.target.value ? Number(e.target.value) : null,
                    refs: [],
                    reason: e.target.value
                      ? ["", ""]
                      : [
                          "证据不足，待评估。",
                          "Thiếu bằng chứng, chưa đánh giá.",
                        ],
                  })
                }
              >
                <option value="">{t("待评估", "Chưa đánh giá")}</option>
                {levels.map((l, n) => (
                  <option value={n + 1} key={n}>
                    {bi(l)}
                  </option>
                ))}
              </select>
            </label>
            {r.level !== null && (
              <fieldset className="rec-refs">
                <legend>
                  {t("选择依据（至少一段）", "Chọn căn cứ (ít nhất một đoạn)")}
                </legend>
                {seed.paragraphs
                  .filter((p) => p.answered)
                  .map((p) => (
                    <label key={p.id}>
                      <input
                        type="checkbox"
                        checked={r.refs.includes(p.id)}
                        onChange={(e) =>
                          update(i, {
                            refs: e.target.checked
                              ? [...r.refs, p.id]
                              : r.refs.filter((id) => id !== p.id),
                          })
                        }
                      />
                      {p.id} · {p.question}
                    </label>
                  ))}
              </fieldset>
            )}
            <div className="rec-two">
              {([0, 1] as const).map((l) => (
                <div key={l}>
                  <label>
                    {l === 0 ? "评价理由 · 中文" : "Lý do · Tiếng Việt"}
                    <textarea
                      rows={2}
                      value={r.reason[l]}
                      onChange={(e) =>
                        update(i, {
                          reason:
                            l === 0
                              ? [e.target.value, r.reason[1]]
                              : [r.reason[0], e.target.value],
                        })
                      }
                    />
                  </label>
                  <label>
                    {l === 0
                      ? "下一轮建议 · 中文"
                      : "Đề xuất vòng sau · Tiếng Việt"}
                    <textarea
                      rows={2}
                      value={r.followup[l]}
                      onChange={(e) =>
                        update(i, {
                          followup:
                            l === 0
                              ? [e.target.value, r.followup[1]]
                              : [r.followup[0], e.target.value],
                        })
                      }
                    />
                  </label>
                </div>
              ))}
            </div>
          </div>
        ))}
        <label>
          {t("修改／创建依据（必填）", "Căn cứ sửa / tạo (bắt buộc)")}
          <textarea value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <button
          className="button primary"
          disabled={!note.trim()}
          onClick={() => {
            if (act({ type: "rate", candidate: c.id, ratings, note })) {
              setNote("");
              onSaved();
            }
          }}
        >
          {t("另存人工评价草稿", "Lưu đánh giá nháp thủ công mới")}
        </button>
      </div>
    </details>
  );
}

function Comparison(props: Props & { initialCandidate: string }) {
  const { state, actor, go } = props;
  const { t, confirmLeave } = useWorkspace();
  const bi = useBi();
  const visible = state.candidates.filter((c) => canSeeCandidate(actor, c.id));
  const [selected, setSelected] = useState(props.initialCandidate);
  const c = visible.find((c) => c.id === selected) || visible[0];
  const v = latestConfirmed(state);
  return (
    <>
      <section className="rec-panel">
        <h2>{t("同岗位候选人对比", "So sánh ứng viên cùng vị trí")}</h2>
        <p>
          {t(
            "人事行政专员 · 第一轮 · 不按总分排序",
            "Nhân sự - Hành chính · Vòng 1 · Không xếp theo tổng điểm",
          )}
        </p>
        <p className="rec-hint">
          {t(
            "统一方法不代表所有岗位共用专业标准。仅当前同一标准版本、材料已核对的评价可进入当前对比；草稿不等于最终结论。",
            "Cùng phương pháp không có nghĩa cùng tiêu chuẩn chuyên môn. Chỉ so sánh đánh giá theo cùng tiêu chuẩn hiện tại và tài liệu đã kiểm tra; nháp chưa phải kết luận.",
          )}
        </p>
        <div className="rec-table-scroll">
          <table className="rec-table">
            <thead>
              <tr>
                <th>{t("维度", "Tiêu chí")}</th>
                {visible.map((c) => (
                  <th key={c.id}>
                    {c.id}
                    <br />
                    <small>
                      {bi(candidateSeeds.find((s) => s.id === c.id)!.summary)}
                    </small>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th>{t("可比性与成熟度", "Khả năng so sánh / Hoàn thiện")}</th>
                {visible.map((c) => {
                  const e = latestEvaluation(c);
                  const valid = evaluationCurrent(state, c);
                  return (
                    <td key={c.id}>
                      {!e
                        ? t("尚无评价", "Chưa đánh giá")
                        : !valid
                          ? t(
                              "依据过期，不参与当前比较",
                              "Căn cứ cũ, không so sánh hiện tại",
                            )
                          : e.reviewed
                            ? t("面试官已复核", "Người phỏng vấn đã rà soát")
                            : t("评价草稿待复核", "Đánh giá nháp chờ rà soát")}
                      {e && (
                        <small>
                          E{e.id} · V{e.version}/T{e.transcriptRevision}
                        </small>
                      )}
                    </td>
                  );
                })}
              </tr>
              {(v?.criteria || jobSeeds[0].criteria).map((criterion, i) => (
                <tr key={i}>
                  <th>
                    {bi(criterion.title)}
                    <small>{criterion.weight}%</small>
                  </th>
                  {visible.map((c) => {
                    const e = latestEvaluation(c);
                    const rating =
                      evaluationCurrent(state, c) && e
                        ? e.ratings[i]
                        : undefined;
                    return (
                      <td key={c.id}>
                        {rating ? (
                          <>
                            <Badge
                              tone={rating.level === null ? "amber" : "blue"}
                            >
                              {rating.level === null
                                ? t("待评估", "Chưa đánh giá")
                                : t(`${rating.level}级`, `Mức ${rating.level}`)}
                            </Badge>
                            <p>{bi(rating.reason)}</p>
                            <small>
                              {rating.refs.join(" / ") ||
                                t("无支持引用", "Chưa có dẫn chứng")}
                            </small>
                          </>
                        ) : (
                          t("— 尚不可比", "— Chưa so sánh")
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
              <tr>
                <th>{t("证据覆盖", "Độ phủ bằng chứng")}</th>
                {visible.map((c) => {
                  const e = latestEvaluation(c);
                  return (
                    <td key={c.id}>
                      {e && evaluationCurrent(state, c)
                        ? `${e.ratings.filter((r) => r.level !== null).length}/5`
                        : "—"}
                      <small>
                        {t(
                          "仅维度数量，不是胜任概率",
                          "Chỉ số tiêu chí, không phải xác suất phù hợp",
                        )}
                      </small>
                    </td>
                  );
                })}
              </tr>
              <tr>
                <th>{t("总分", "Tổng điểm")}</th>
                {visible.map((c) => (
                  <td key={c.id}>
                    {t("未启用百分制", "Chưa bật thang 100 điểm")}
                  </td>
                ))}
              </tr>
              <tr>
                <th>{t("查看依据", "Xem căn cứ")}</th>
                {visible.map((c) => (
                  <td key={c.id}>
                    <button
                      className="button"
                      onClick={() => go("interview", undefined, c.id)}
                    >
                      {t("打开审核台", "Mở rà soát")}
                    </button>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </section>
      <div className="rec-context">
        <label>
          {t("报告候选人", "Ứng viên báo cáo")}
          <select
            value={c.id}
            onChange={(e) => {
              if (confirmLeave()) setSelected(e.target.value);
            }}
          >
            {visible.map((c) => (
              <option key={c.id}>{c.id}</option>
            ))}
          </select>
        </label>
      </div>
      <CandidateReport
        {...props}
        candidate={c}
        key={`${c.id}-${latestEvaluation(c)?.id || 0}-${c.revision}`}
      />
    </>
  );
}

function CandidateReport(props: Props & { candidate: CandidateRecord }) {
  const { state, actor, act, candidate: c } = props;
  const { t } = useWorkspace();
  const bi = useBi();
  const e = latestEvaluation(c);
  const [note, setNote] = useState("");
  const [decision, setDecision] =
    useState<CandidateRecord["decision"]>("continue");
  useUnsavedChanges(!!note.trim());
  const current = evaluationCurrent(state, c);
  const ready = reportCurrent(state, c);
  const decisionCurrent = ready && c.decisionEvaluation === e?.id;
  const reportContent = !e ? (
    <p className="rec-hint">
      {t(
        "尚无评价。请先核对材料，形成有依据的评价草稿。",
        "Chưa có đánh giá. Kiểm tra tài liệu và tạo đánh giá có căn cứ trước.",
      )}
    </p>
  ) : (
    <div className="rec-print-report">
      <div className="rec-report-masthead">
        <strong>BGOne</strong>
        <span>
          {t(
            "模拟面试评估报告 · 非真实招聘结论",
            "Báo cáo phỏng vấn giả lập · Không phải kết luận tuyển thật",
          )}
        </span>
      </div>
      <h2>
        {c.id} · {t("人事行政专员", "Nhân viên Nhân sự - Hành chính")}
      </h2>
      <p>
        {t("标准版本", "Tiêu chuẩn")} V{e.version} · {t("材料版本", "Tài liệu")}{" "}
        T{e.transcriptRevision} · E{e.id}
      </p>
      <Badge tone={!current ? "amber" : ready ? "green" : "blue"}>
        {!current
          ? t(
              "依据变更，需重新评价／复核",
              "Căn cứ đổi, cần đánh giá / rà soát lại",
            )
          : ready
            ? t("HR已复核报告", "HR đã rà soát báo cáo")
            : e.reviewed
              ? t(
                  "面试官已复核，报告待HR复核",
                  "Đã rà soát đánh giá, chờ HR rà soát báo cáo",
                )
              : t("草稿，待面试官及HR复核", "Nháp, chờ người phỏng vấn và HR")}
      </Badge>
      <p className="rec-hint">
        {t(
          "仅依据合成逐字稿，不包含背景调查、语言能力核验或真实面试。自述与已验证事实分开，不自动录用或淘汰。未启用百分制。",
          "Chỉ dựa bản ghi giả lập, không có xác minh lý lịch, ngôn ngữ hay phỏng vấn thật. Tự thuật khác sự thật đã xác minh. Không tự tuyển hay loại; chưa bật thang 100.",
        )}
      </p>
      <h3>
        {t("已有支持证据与待核实事项", "Bằng chứng và điểm cần xác minh")}
      </h3>
      <EvaluationCards state={state} candidate={c} evaluation={e} />
      <h3>{t("下一轮验证计划", "Kế hoạch xác minh vòng sau")}</h3>
      <ol>
        {e.ratings.map((r, i) => (
          <li key={i}>{bi(r.followup)}</li>
        ))}
      </ol>
      <p>
        {t(
          "建议采用合成名单核对、延期记录或信息分享情境任务；只收集与岗位相关的证据。所有经历及结果在核实前仍属于候选人自述。",
          "Nên dùng bài kiểm tra danh sách, ghi hoãn hoặc tình huống chia sẻ dữ liệu giả lập; chỉ thu thập bằng chứng liên quan vị trí. Kinh nghiệm và kết quả chưa xác minh vẫn là tự thuật.",
        )}
      </p>
      {e.reportNote && (
        <p>
          {t("HR报告复核说明：", "HR rà soát báo cáo: ")}
          {e.reportNote}
        </p>
      )}
      {c.decision && (
        <p>
          <strong>
            {decisionCurrent
              ? t("当前人工决定：", "Quyết định hiện tại: ")
              : t(
                  "历史决定（依据变更后须重新确认）：",
                  "Quyết định cũ (cần xác nhận lại): ",
                )}
          </strong>
          {bi(decisions[c.decision])} · E{c.decisionEvaluation}
          <br />
          {c.decisionNote}
        </p>
      )}
    </div>
  );
  return (
    <section className="rec-panel">
      <div className="rec-section-title">
        <h2>
          {t("面试评估报告", "Báo cáo đánh giá phỏng vấn")} · {c.id}
        </h2>
        <button
          className="button rec-no-print"
          disabled={!e || !current}
          onClick={() => window.print()}
        >
          <Printer size={16} />
          {t("打印当前报告", "In báo cáo hiện tại")}
        </button>
      </div>
      {reportContent}
      {e &&
        createPortal(
          <div className="rec-print-only rec-panel">{reportContent}</div>,
          document.body,
        )}
      {e &&
        current &&
        ((actor === "coordinator" && e.reviewed && !e.reportReviewed) ||
          (actor === "decision" && ready)) && (
          <div className="rec-form rec-no-print">
            <h3>
              {actor === "coordinator"
                ? t("HR复核报告", "HR rà soát báo cáo")
                : t("记录人工决定", "Ghi quyết định thủ công")}
            </h3>
            {actor === "decision" && (
              <label>
                {t(
                  "流程决定，不是自动录用",
                  "Quyết định quy trình, không tự tuyển",
                )}
                <select
                  value={decision}
                  onChange={(ev) =>
                    setDecision(ev.target.value as CandidateRecord["decision"])
                  }
                >
                  {Object.entries(decisions).map(([value, label]) => (
                    <option key={value} value={value}>
                      {bi(label)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              {t("依据／说明（必填）", "Căn cứ / ghi chú (bắt buộc)")}
              <textarea
                value={note}
                onChange={(ev) => setNote(ev.target.value)}
              />
            </label>
            <button
              className="button primary"
              disabled={!note.trim()}
              onClick={() => {
                if (
                  act(
                    actor === "coordinator"
                      ? { type: "report", candidate: c.id, note }
                      : { type: "decision", candidate: c.id, decision, note },
                  )
                )
                  setNote("");
              }}
            >
              {actor === "coordinator"
                ? t("确认报告已复核", "Xác nhận đã rà soát báo cáo")
                : t("保存人工决定", "Lưu quyết định")}
            </button>
          </div>
        )}
      <RecruitmentTransfer state={state} candidateId={c.id} />
    </section>
  );
}
