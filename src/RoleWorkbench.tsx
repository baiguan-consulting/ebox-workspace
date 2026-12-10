import {
  ArrowRight,
  ClipboardList,
  Handshake,
  Upload,
  Users,
  Sparkles,
} from "lucide-react";
import { useState } from "react";
import { DocumentWorkQueue } from "./DocumentWorkQueue";
import { usePageMemory, useWorkspace } from "./context";
import { Badge, Empty, Status } from "./ui";
import {
  readQueueRecruitment,
  workspaceQueue,
  type HomeEntry,
} from "./workspaceQueue";

export function RoleHome() {
  const {
    role,
    t,
    flow,
    flowReadFailed,
    pageMemory,
    setImportOpen,
    openWorkbenchEntry,
  } = useWorkspace();
  const [filter, setFilter] = usePageMemory("home.filter", "all");
  const [kind, setKind] = usePageMemory("home.kind", "all");
  const [selected, setSelected] = usePageMemory("home.selected", "");
  const [summaryOpen, setSummaryOpen] = useState(false);
  const read = () => {
    try {
      return role === "employee"
        ? { status: "missing" as const }
        : readQueueRecruitment(
            localStorage,
            new URLSearchParams(location.search).get("demo"),
          );
    } catch {
      return { status: "blocked" as const };
    }
  };
  const [source, setSource] = useState(read);
  const queue = workspaceQueue(flow, role, source, !!flowReadFailed);
  const visible = queue.filter(
    (entry) =>
      (filter === "all" || filter === "mine"
        ? filter === "all" || entry.handling === "mine"
        : filter === "other"
          ? entry.handling === "other"
          : entry.status === filter) &&
      (kind === "all" || entry.type === kind),
  );
  const current =
    visible.find((entry) => entry.key === selected || entry.id === selected) ||
    visible[0];
  const open = (entry: HomeEntry) => {
    if (openWorkbenchEntry?.(entry)) {
      pageMemory.set(`${role}:home.selected`, entry.key);
      setSelected(entry.key);
    } else setSource(read());
  };
  const manager = role === "manager";
  if (role === "employee") return null;
  return (
    <>
      <header className="workbench-title compact-title">
        <div>
          <span className="eyebrow">
            {t("工作台 / 本人队列", "BÀN LÀM VIỆC / HÀNG ĐỢI CỦA TÔI")}
          </span>
          <h1>
            {manager
              ? t("企业工作台", "Bàn làm việc doanh nghiệp")
              : role === "hr"
                ? t("今天接着办", "Tiếp tục công việc")
                : t("接管与后续办理", "Tiếp nhận và tiếp tục xử lý")}
          </h1>
          <p>
            {t(
              "招聘、名单、入职和行政回到同一队列；每项回原对象办理，不在此代审批或执行。",
              "Tuyển dụng, danh sách, tiếp nhận và hành chính trong cùng hàng đợi; xử lý tại đối tượng gốc, không duyệt hay thực hiện thay ở đây.",
            )}
          </p>
        </div>
        <div className="heading-actions">
          <button
            className="button ai-button"
            aria-expanded={summaryOpen}
            onClick={() => setSummaryOpen(!summaryOpen)}
          >
            <Sparkles size={15} />
            {t("梳理今日重点", "Tóm tắt trọng tâm")}
          </button>
          <button className="button" onClick={() => setSource(read())}>
            {t("刷新队列依据", "Làm mới căn cứ hàng đợi")}
          </button>
          {role === "hr" && (
            <button
              className="button primary"
              onClick={() => setImportOpen(true)}
            >
              <Upload size={16} />
              {t("导入越语名单", "Nhập danh sách tiếng Việt")}
            </button>
          )}
        </div>
      </header>
      {source.status !== "ready" && (
        <p className="inline-disclaimer" role="status">
          {source.status === "blocked"
            ? t(
                "招聘记录读取受阻，未显示招聘数量或沿用旧队列；原 B2 待办仍可核对。请恢复读取后刷新，不要重置。",
                "Không đọc được tuyển dụng; không hiện số lượng hay dùng hàng đợi cũ. Vẫn xem việc B2 gốc; khôi phục đọc rồi làm mới, không đặt lại.",
              )
            : t(
                "当前空间尚无已保存招聘记录，不预置招聘任务；可从原招聘入口开始。",
                "Không có bản tuyển dụng đã lưu trong không gian này; không tạo sẵn việc tuyển dụng, có thể bắt đầu tại mục tuyển dụng gốc.",
              )}
        </p>
      )}
      {summaryOpen && (
        <section
          className="inline-context"
          aria-label={t("队列规则汇总", "Tổng hợp hàng đợi theo quy tắc")}
        >
          <h3>{t("当前队列重点", "Trọng tâm hàng đợi hiện tại")}</h3>
          <p>
            {t(
              `当前筛选 ${visible.length} / ${queue.length} 项。数量、重点与下方列表使用同一队列；按期限排序，摘要不是审批依据。`,
              `Bộ lọc hiện tại ${visible.length} / ${queue.length} việc. Số lượng, trọng tâm và danh sách dùng cùng hàng đợi; theo hạn, tóm tắt không thay căn cứ duyệt.`,
            )}
          </p>
          {visible.slice(0, 3).map((entry) => (
            <button
              className="attention-row"
              key={entry.key}
              onClick={() => open(entry)}
            >
              <strong>
                {entry.id} · {t(entry.zh, entry.vi)}
              </strong>
              <span>
                {entry.owner} · {t(entry.nextZh, entry.nextVi)}
              </span>
            </button>
          ))}
          <small>
            {t(
              "本浏览器规则汇总，非实时 AI；打开不写业务记录、不发通知。",
              "Tổng hợp theo quy tắc trong trình duyệt, không phải AI trực tiếp; mở không ghi nghiệp vụ hay gửi thông báo.",
            )}
          </small>
        </section>
      )}
      <div className="queue-toolbar">
        <div
          className="segmented"
          aria-label={t("队列状态", "Trạng thái hàng đợi")}
        >
          {[
            ["all", t("全部待办", "Tất cả cần xử lý")],
            ["mine", t("现在由我办理", "Tôi xử lý lúc này")],
            ["other", t("等待其他人", "Chờ người khác")],
            ["returned", t("退回待修", "Trả lại để sửa")],
            ["waiting", t("等待外部 / 交出", "Chờ bên ngoài / bàn giao")],
            ["approval", t("待审批", "Chờ duyệt")],
          ].map(([id, label]) => (
            <button
              key={id}
              aria-pressed={filter === id}
              className={filter === id ? "active" : ""}
              onClick={() => setFilter(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="queue-type">
          {t("业务类型", "Loại công việc")}
          <select
            aria-label={t("业务类型", "Loại công việc")}
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            {[
              ["all", "全部类型", "Tất cả"],
              ["recruitment", "招聘协作", "Tuyển dụng"],
              ["roster", "名单审核", "Kiểm tra danh sách"],
              ["hr", "人事与入职", "Nhân sự / tiếp nhận"],
              ["admin", "行政事项", "Hành chính"],
              ["handover", "岗位交接", "Bàn giao"],
            ].map(([id, zh, vi]) => (
              <option key={id} value={id}>
                {t(zh, vi)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="workbench-grid queue-layout">
        <section
          className="work-card decision-list"
          aria-label={t("工作队列", "Hàng đợi công việc")}
        >
          <div className="work-section-heading">
            <h2>{t("我的下一步", "Bước tiếp theo của tôi")}</h2>
            <span>
              {visible.length} / {queue.length}{" "}
              {t("项 · 按期限排序", "việc · Theo hạn")}
            </span>
          </div>
          {visible.map((entry) => (
            <article
              className={`queue-entry ${current?.key === entry.key ? "selected" : ""}`}
              key={entry.key}
            >
              <button
                className="decision-row"
                aria-pressed={current?.key === entry.key}
                onClick={() => setSelected(entry.key)}
              >
                <span className="case-symbol">
                  {entry.type === "handover" ? (
                    <Handshake size={20} />
                  ) : ["hr", "roster", "recruitment"].includes(entry.type) ? (
                    <Users size={20} />
                  ) : (
                    <ClipboardList size={20} />
                  )}
                </span>
                <div>
                  <small>
                    {entry.id} · v{entry.version}
                  </small>
                  <h3>{t(entry.zh, entry.vi)}</h3>
                  <p>{t(entry.nextZh, entry.nextVi)}</p>
                  <Status status={entry.status} />
                  <Badge tone={entry.handling === "mine" ? "blue" : "neutral"}>
                    {entry.handling === "mine"
                      ? t("现在由我办理", "Tôi xử lý lúc này")
                      : t("等待其他人", "Chờ người khác")}
                  </Badge>
                  <p className="queue-owner">
                    {t("当前责任", "Phụ trách lúc này")}: {entry.owner} ·{" "}
                    {t("期限", "Hạn")}{" "}
                    {entry.due || t("未设期限", "Chưa có hạn")}
                  </p>
                </div>
              </button>
              <button
                className="text-link queue-open"
                aria-label={
                  t("打开原流程：", "Mở luồng gốc: ") +
                  entry.id +
                  " · " +
                  entry.key
                }
                disabled={!openWorkbenchEntry}
                onClick={() => open(entry)}
              >
                {entry.handling === "mine"
                  ? t("打开原业务", "Mở việc gốc")
                  : t("查看原进度，不代办", "Xem tiến độ, không làm thay")}
                <ArrowRight size={15} />
              </button>
            </article>
          ))}
          {!visible.length && (
            <Empty>
              {queue.length
                ? t(
                    "此筛选下没有待办，可清除筛选。",
                    "Không có việc theo bộ lọc, có thể xóa bộ lọc.",
                  )
                : t(
                    "当前没有本身份待办；不代表其他业务已全部完成。",
                    "Không có việc cho vai trò này; không có nghĩa mọi nghiệp vụ đã xong.",
                  )}
              <button
                className="text-link"
                onClick={() => {
                  setFilter("all");
                  setKind("all");
                }}
              >
                {t("清除筛选", "Xóa bộ lọc")}
              </button>
            </Empty>
          )}
        </section>
        <aside className="workbench-side queue-context">
          {current && (
            <section
              className="work-card context-card"
              aria-label={t("选中事项上下文", "Ngữ cảnh việc đang chọn")}
            >
              <span className="eyebrow">{t("当前选中", "ĐANG CHỌN")}</span>
              <h2>{t(current.zh, current.vi)}</h2>
              <dl className="fact-list">
                <dt>{t("当前责任 / 期限", "Phụ trách / hạn")}</dt>
                <dd>
                  {current.owner} ·{" "}
                  {current.due || t("未设期限", "Chưa có hạn")}
                </dd>
                {current.handler && current.handler !== current.owner && (
                  <>
                    <dt>{t("原事项经办", "Người xử lý việc gốc")}</dt>
                    <dd>{current.handler}</dd>
                  </>
                )}
                <dt>{t("下一步 / 卡点", "Bước tiếp theo / điểm nghẽn")}</dt>
                <dd>{t(current.nextZh, current.nextVi)}</dd>
                <dt>{t("原对象", "Đối tượng gốc")}</dt>
                <dd>
                  {current.target.kind === "batch"
                    ? current.target.id
                    : current.id}{" "}
                  · v{current.version}
                </dd>
              </dl>
              <button
                className="button primary"
                disabled={!openWorkbenchEntry}
                onClick={() => open(current)}
              >
                {t("进入对应原流程", "Mở đúng luồng gốc")}
                <ArrowRight size={16} />
              </button>
              <p className="inline-disclaimer">
                {t(
                  "打开前重新核对当前队列依据；失效不跳到默认对象。办理与保存仍在原流程确认。",
                  "Kiểm tra lại căn cứ trước khi mở; nếu hết hiệu lực không chuyển đối tượng mặc định. Xử lý và lưu vẫn xác nhận tại luồng gốc.",
                )}
              </p>
            </section>
          )}
        </aside>
      </div>
      <section
        className="workbench-metrics compact-metrics"
        aria-label={t("当前记录摘要", "Tóm tắt bản ghi hiện tại")}
      >
        {[
          ["all", t("全部核心待办", "Tất cả việc cốt lõi"), queue.length],
          [
            "mine",
            t("现在由我办理", "Tôi xử lý lúc này"),
            queue.filter((e) => e.handling === "mine").length,
          ],
          [
            "other",
            t("等待其他人", "Chờ người khác"),
            queue.filter((e) => e.handling === "other").length,
          ],
        ].map(([id, label, count]) => (
          <button
            key={String(id)}
            onClick={() => {
              setFilter(String(id));
              setKind("all");
              document
                .querySelector(".queue-toolbar")
                ?.scrollIntoView({ block: "start" });
            }}
          >
            <span>{label}</span>
            <strong>
              {count}
              <small>{t("项", "việc")}</small>
            </strong>
          </button>
        ))}
      </section>
      {["hr", "manager"].includes(role) && (
        <details className="k-legacy">
          <summary>
            {t(
              "知识资料待办（保留原工具，名单已并入核心队列）",
              "Việc tri thức (giữ công cụ cũ, danh sách đã vào hàng đợi cốt lõi)",
            )}
          </summary>
          <DocumentWorkQueue hideRoster />
        </details>
      )}
      <p className="summary-note">
        {t(
          "本地合成记录快照，不保证跨标签实时同步。已办结批次仅未齐后补项进入队列，不重开批次；公司背景与来源仍以原对象为准。",
          "Ảnh chụp bản ghi mẫu cục bộ, không đảm bảo đồng bộ tab tức thời. Đợt đã đóng chỉ đưa phần bổ sung chưa đủ vào hàng đợi, không mở lại; công ty và nguồn theo đối tượng gốc.",
        )}
      </p>
    </>
  );
}
