import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { BookOpen, FileText, Upload } from "lucide-react";
import { useUnsavedChanges, useWorkspace } from "./context";
import { useKnowledge } from "./KnowledgeContext";
import {
  audienceLabels,
  canMaintain,
  categorySuggestion,
  inspectText,
  knowledgeCategories,
  MAX_FILE,
  MAX_TOTAL,
  readerAudience,
  type Asset,
  type Audience,
  type Category,
  type Revision,
} from "./knowledge";
import { parseCsv } from "./storage";
import { Badge, Empty } from "./ui";
import { KnowledgeReading } from "./KnowledgeReading";
import { KnowledgeAnswerPanel } from "./KnowledgeAnswer";
import { KnowledgeReferenceCheck } from "./KnowledgeReferenceCheck";
import { lookupKnowledgeReference } from "./knowledgeReferenceLookup";
import { KnowledgeVersionComparison } from "./KnowledgeVersionComparison";
import { KnowledgeDraftChangeCheck } from "./KnowledgeDraftChangeCheck";
import { KnowledgeSubmissionCheck } from "./KnowledgeSubmissionCheck";
import { KnowledgePublicationCheck } from "./KnowledgePublicationCheck";
import { KnowledgeWithdrawalCheck } from "./KnowledgeWithdrawalCheck";
import { KnowledgeReviewCheck } from "./KnowledgeReviewCheck";
import { KnowledgeMaintenanceSearch } from "./KnowledgeMaintenanceSearch";
import { KnowledgeSourceSearch } from "./KnowledgeSourceSearch";
import { KnowledgeSourceVersionLinks } from "./KnowledgeSourceVersionLinks";
import { KnowledgeIntakeDuplicateCheck } from "./KnowledgeIntakeDuplicateCheck";
import {
  emptySourceFilters,
  lookupKnowledgeSources,
} from "./knowledgeSourceLookup";
import {
  emptyMaintenanceFilters,
  lookupMaintenanceVersions,
} from "./knowledgeMaintenanceLookup";
import { KNOWLEDGE_QUERY_LIMIT, KNOWLEDGE_TERM_LIMIT } from "./knowledgeSearch";
import { resolveKnowledgeQueueTarget } from "./knowledgeQueueNavigation";
import {
  resolveKnowledgeSourceTarget,
  type KnowledgeSourceTarget,
} from "./knowledgeSourceNavigation";
import {
  claimIntakeDelivery,
  type IntakeDeliveryProps,
} from "./intakeDelivery";

const actionLabels: Record<string, [string, string]> = {
  intake: ["保存原资料", "Lưu tài liệu gốc"],
  draft: ["创建草稿", "Tạo bản nháp"],
  edit: ["保存草稿", "Lưu bản nháp"],
  submit: ["提交复核", "Gửi duyệt"],
  cancel: ["撤回提交", "Rút đề nghị"],
  return: ["退回", "Trả lại"],
  publish: ["复核发布", "Duyệt và đăng"],
  next: ["创建新版草稿", "Tạo phiên bản nháp"],
  withdraw: ["撤回发布", "Thu hồi"],
  reject: ["拒绝资料", "Từ chối tài liệu"],
};
function KNote() {
  const { t } = useWorkspace();
  return (
    <p className="k-note">
      {t(
        "K1 · 合成知识工作区。文本在本浏览器读取并保存；分类为规则建议，不是实时 AI。无服务器备份或真实账号隔离，请勿放入真实个人资料。",
        "K1 · Không gian tri thức giả lập. Đọc và lưu văn bản trong trình duyệt; phân loại theo quy tắc, không phải AI trực tiếp. Không có sao lưu máy chủ hay phân quyền tài khoản thật; không nhập dữ liệu cá nhân thật.",
      )}
    </p>
  );
}
function KStatus() {
  const k = useKnowledge();
  const { t } = useWorkspace();
  if (!k) return null;
  return (
    <>
      {k.status === "loading" && (
        <p role="status">{t("正在读取本地资料库…", "Đang đọc kho cục bộ…")}</p>
      )}
      {k.error && (
        <div className="k-error" role="alert">
          {k.error}
        </div>
      )}
      {k.status === "blocked" && (
        <p>
          {t(
            "未覆盖损坏记录，请保留现场，不要重置。",
            "Dữ liệu lỗi được giữ nguyên; không đặt lại.",
          )}
        </p>
      )}
      {(k.error || k.status === "blocked") && (
        <button
          className="button"
          disabled={k.busy}
          onClick={() => void k.reload()}
        >
          {t("重新读取（不清空编辑）", "Đọc lại (giữ nội dung sửa)")}
        </button>
      )}
    </>
  );
}
async function digest(text: string) {
  const buffer = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(buffer)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
type UploadResult = {
  name: string;
  status: "reading" | "ready" | "saved" | "failed";
  message: string;
  asset?: Asset;
};
export function KnowledgeFilePanel({
  sourceTarget,
  ...deliveryProps
}: IntakeDeliveryProps & {
  sourceTarget?: KnowledgeSourceTarget;
}) {
  const { role, t, navigate, confirmLeave } = useWorkspace();
  if (!canMaintain(role)) return null;
  return (
    <FileIntake key={role} sourceTarget={sourceTarget} {...deliveryProps} />
  );
}
function FileIntake({
  sourceTarget,
  intakeDelivery,
  onIntakeReceipt,
  onIntakeReading,
}: IntakeDeliveryProps & {
  sourceTarget?: KnowledgeSourceTarget;
}) {
  const { role, t, navigate, confirmLeave } = useWorkspace();
  const k = useKnowledge();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [paste, setPaste] = useState("");
  const [results, setResults] = useState<UploadResult[]>([]);
  const [reading, setReading] = useState(false);
  const readingLock = useRef(false);
  const consumedDeliveries = useRef(new Set<string>());
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [sourceFilters, setSourceFilters] = useState(emptySourceFilters);
  const [selected, setSelected] = useState("");
  const [reason, setReason] = useState("");
  const [target, setTarget] = useState("");
  const consumedSource = useRef(0);
  const sourceDetail = useRef<HTMLDivElement>(null);
  const [sourceFocus, setSourceFocus] = useState(0);
  const [sourceNotice, setSourceNotice] = useState<
    "" | "loading" | "opened" | "unavailable"
  >("");
  useEffect(() => {
    if (!sourceTarget) {
      setSourceNotice("");
      return;
    }
    if (sourceTarget.request === consumedSource.current) return;
    if (k?.status === "loading" || k?.busy) {
      setSourceNotice("loading");
      return;
    }
    consumedSource.current = sourceTarget.request;
    const entry = resolveKnowledgeSourceTarget(role, k, sourceTarget);
    setSelected(entry?.id ?? "");
    setReason("");
    setTarget("");
    if (entry) {
      setFilter("ready");
      setSourceFilters(emptySourceFilters());
      setSourceNotice("opened");
      setSourceFocus(sourceTarget.request);
    } else setSourceNotice("unavailable");
  }, [sourceTarget, role, k?.status, k?.busy]);
  useEffect(() => {
    if (sourceFocus) sourceDetail.current?.focus();
  }, [sourceFocus]);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useUnsavedChanges(
    !!paste ||
      !!name ||
      !!reason ||
      results.some((r) => r.status === "ready") ||
      reading,
  );
  useEffect(() => {
    onIntakeReading?.(reading);
    return () => onIntakeReading?.(false);
  }, [reading, onIntakeReading]);
  useEffect(() => {
    if (
      !intakeDelivery ||
      !k ||
      consumedDeliveries.current.has(intakeDelivery.id) ||
      reading ||
      k.busy ||
      k.status === "loading"
    )
      return;
    const receipt = { id: intakeDelivery.id, entryId: intakeDelivery.entryId };
    if (
      k.status !== "ready" ||
      !claimIntakeDelivery(
        intakeDelivery,
        role,
        "knowledge",
        consumedDeliveries.current,
      )
    ) {
      onIntakeReceipt?.({ ...receipt, accepted: false });
      return;
    }
    setOpen(true);
    void acceptFiles([intakeDelivery.file], true).then((accepted) => {
      if (live.current) onIntakeReceipt?.({ ...receipt, accepted });
    });
  }, [intakeDelivery, role, k?.status, k?.busy, reading, onIntakeReceipt]);
  if (!k) return null;
  const disabled = reading || k.busy || k.status !== "ready";
  const sources =
    k.status === "ready" ? k.assets.filter((a) => a.creator === role) : [];
  const linked = (id: string) =>
    k.revisions.some((r) => r.sourceIds.includes(id));
  const sourceState = (a: Asset) =>
    a.rejected ? "rejected" : linked(a.id) ? "linked" : "ready";
  const sourceLabels: Record<string, [string, string]> = {
    ready: ["待整理", "Chờ biên soạn"],
    linked: ["已关联草稿", "Đã liên kết bản nháp"],
    rejected: ["已拒绝", "Đã từ chối"],
  };
  const staged = sources.filter(
    (a) => filter === "all" || sourceState(a) === filter,
  );
  const lookup = lookupKnowledgeSources(role, k.status, staged, sourceFilters);
  const visible = lookup?.matches ?? [];
  const source = sources.find((a) => a.id === selected);
  const acceptFiles = async (files: File[], confirmedDelivery = false) => {
    if (disabled || readingLock.current || !files.length) return false;
    if (
      !confirmedDelivery &&
      results.some((r) => r.status === "ready") &&
      !confirmLeave()
    )
      return false;
    if (
      files.length > 10 ||
      files.reduce((sum, f) => sum + f.size, 0) > MAX_TOTAL
    ) {
      setError(
        t(
          "每次最多 10 份，合计不超过 10 MiB。",
          "Tối đa 10 tệp, tổng không quá 10 MiB.",
        ),
      );
      return false;
    }
    readingLock.current = true;
    setReading(true);
    setError("");
    setResults(
      files.map((f) => ({ name: f.name, status: "reading", message: "" })),
    );
    const next: UploadResult[] = [];
    try {
      for (const file of files) {
        try {
          const kind = file.name.split(".").pop()?.toLowerCase();
          if (!["txt", "md", "csv"].includes(kind || ""))
            throw new Error(
              t(
                "暂不支持该格式；未解析",
                "Chưa hỗ trợ định dạng; chưa phân tích",
              ),
            );
          if (file.size > MAX_FILE)
            throw new Error(t("单份超过 2 MiB", "Tệp vượt quá 2 MiB"));
          const raw = new TextDecoder("utf-8", { fatal: true }).decode(
            await file.arrayBuffer(),
          );
          const text = inspectText(file.name, raw, kind as Asset["kind"]);
          const hash = await digest(text);
          next.push({
            name: file.name,
            status: "ready",
            message: t("已读取，尚未保存", "Đã đọc, chưa lưu"),
            asset: {
              id: crypto.randomUUID(),
              name: file.name,
              kind: kind as Asset["kind"],
              text,
              hash,
              creator: role as "hr" | "manager",
              at: new Date().toISOString(),
            },
          });
        } catch (e) {
          next.push({
            name: file.name,
            status: "failed",
            message: (e as Error).message,
          });
        }
        if (!live.current) return false;
        setResults([
          ...next,
          ...files.slice(next.length).map((f) => ({
            name: f.name,
            status: "reading" as const,
            message: "",
          })),
        ]);
      }
      return true;
    } finally {
      readingLock.current = false;
      if (live.current) setReading(false);
    }
  };
  const addPaste = async () => {
    try {
      if (!name.trim())
        throw new Error(t("请填写资料名称", "Cần tên tài liệu"));
      if (results.some((r) => r.status === "ready") && !confirmLeave()) return;
      setReading(true);
      const text = inspectText(name, paste, "paste");
      const hash = await digest(text);
      if (live.current)
        setResults([
          {
            name: name.trim(),
            status: "ready",
            message: t("已读取，尚未保存", "Đã đọc, chưa lưu"),
            asset: {
              id: crypto.randomUUID(),
              name: name.trim(),
              kind: "paste",
              text,
              hash,
              creator: role as "hr" | "manager",
              at: new Date().toISOString(),
            },
          },
        ]);
    } catch (e) {
      if (live.current) setError((e as Error).message);
    } finally {
      if (live.current) setReading(false);
    }
  };
  const saveSources = async () => {
    setReading(true);
    const next = [...results];
    for (let i = 0; i < next.length; i++) {
      const r = next[i];
      if (r.status !== "ready" || !r.asset) continue;
      const ok = await k.act({ type: "intake", asset: r.asset });
      if (!live.current) return;
      next[i] = {
        ...r,
        status: ok ? "saved" : "ready",
        message: ok
          ? t("已保存原资料，尚未发布", "Đã lưu nguồn, chưa đăng")
          : t("未保存；请查看错误并重试", "Chưa lưu; xem lỗi và thử lại"),
      };
      setResults([...next]);
      if (!ok) break;
    }
    if (live.current) {
      setReading(false);
      if (next.every((r) => r.status !== "ready")) {
        setName("");
        setPaste("");
      }
    }
  };
  return (
    <section
      className="k-section"
      aria-label={t("K1 待处理资料", "Tài liệu chờ xử lý K1")}
    >
      <div className="k-heading">
        <div>
          <span className="eyebrow">KNOWLEDGE INTAKE · K1</span>
          <h2>{t("上传并整理", "Thêm & biên soạn tài liệu")}</h2>
        </div>
        <button
          className="button primary"
          onClick={() => setOpen(!open)}
          disabled={disabled}
        >
          <Upload size={16} />
          {t(
            open ? "收起添加区" : "添加知识资料",
            open ? "Thu gọn" : "Thêm tài liệu tri thức",
          )}
        </button>
      </div>
      <KNote />
      <KStatus />
      {sourceNotice && (
        <p role="status" className="k-queue-target-note">
          {t(
            sourceNotice === "loading"
              ? "正在核对待整理原资料，请等待读取完成。"
              : sourceNotice === "opened"
                ? "已定位工作台所选原资料。仅打开原记录，尚未创建草稿、拒绝或发布。"
                : "所选原资料已不在本人待整理范围或记录不可用，未自动打开其他资料。",
            sourceNotice === "loading"
              ? "Đang kiểm tra nguồn chờ; chờ đọc xong."
              : sourceNotice === "opened"
                ? "Đã định vị nguồn đã chọn. Chỉ mở bản ghi gốc, chưa tạo nháp, từ chối hay đăng."
                : "Nguồn không còn trong danh sách chờ của tôi hoặc không khả dụng; không tự mở nguồn khác.",
          )}
        </p>
      )}
      {open && (
        <div className="k-intake">
          <label
            className="k-drop"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void acceptFiles([...e.dataTransfer.files]);
            }}
          >
            <Upload size={23} />
            <strong>
              {t(
                "拖入合成 TXT / Markdown / CSV",
                "Kéo TXT / Markdown / CSV giả lập vào đây",
              )}
            </strong>
            <span>
              {t(
                "UTF-8 · 每份 2 MiB · 每次 10 份 / 10 MiB；不支持 PDF、图片或 XLSX",
                "UTF-8 · 2 MiB/tệp · 10 tệp / 10 MiB; chưa hỗ trợ PDF, ảnh, XLSX",
              )}
            </span>
            <input
              aria-label={t("选择知识资料", "Chọn tài liệu tri thức")}
              type="file"
              multiple
              accept=".txt,.md,.csv"
              disabled={disabled}
              onChange={(e) => {
                void acceptFiles([...(e.target.files || [])]);
                e.target.value = "";
              }}
            />
          </label>
          <details>
            <summary>{t("或粘贴合成文本", "Hoặc dán văn bản giả lập")}</summary>
            <label className="form-field">
              {t("资料名称", "Tên tài liệu")}
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={disabled}
              />
            </label>
            <label className="form-field">
              {t("原文（不自动翻译）", "Nguyên văn (không tự dịch)")}
              <textarea
                value={paste}
                onChange={(e) => setPaste(e.target.value)}
                disabled={disabled}
              />
            </label>
            <button
              className="button"
              disabled={disabled || !paste.trim()}
              onClick={() => void addPaste()}
            >
              {t("读取粘贴内容", "Đọc nội dung đã dán")}
            </button>
          </details>
          {error && (
            <p className="k-error" role="alert">
              {error}
            </p>
          )}
          {results.length > 0 && (
            <ul className="k-results">
              {results.map((r, i) => (
                <li key={i}>
                  <strong>{r.name}</strong>
                  <span>
                    {r.status === "reading"
                      ? t("正在实际读取…", "Đang đọc…")
                      : r.message}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {results.some((r) => r.status === "ready") && (
            <KnowledgeIntakeDuplicateCheck
              key={results
                .map((r) => `${r.status}:${r.asset?.id ?? ""}`)
                .join("|")}
              status={k.status}
              busy={reading || k.busy}
              assets={k.assets}
              candidates={results}
            />
          )}
          {results.some((r) => r.status === "ready") && (
            <button
              className="button primary"
              disabled={disabled}
              onClick={() => void saveSources()}
            >
              {t(
                "保存已读取原资料（不发布）",
                "Lưu tài liệu đã đọc (chưa đăng)",
              )}
            </button>
          )}
          {results.length > 0 && (
            <button
              className="button"
              disabled={reading || k.busy}
              onClick={() => {
                if (confirmLeave()) {
                  setResults([]);
                  setError("");
                }
              }}
            >
              {t(
                "清除本次选择（不删已存资料）",
                "Bỏ lựa chọn (không xóa dữ liệu đã lưu)",
              )}
            </button>
          )}
        </div>
      )}
      {k.status === "ready" && (
        <>
          <div className="k-toolbar">
            <label>
              {t("资料状态", "Trạng thái nguồn")}
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="all">
                  {t("全部本人资料", "Tất cả nguồn của tôi")} ({sources.length})
                </option>
                {Object.entries(sourceLabels).map(([id, label]) => (
                  <option key={id} value={id}>
                    {t(...label)} (
                    {sources.filter((a) => sourceState(a) === id).length})
                  </option>
                ))}
              </select>
            </label>
          </div>
          <KnowledgeSourceSearch
            result={lookup}
            filters={sourceFilters}
            onChange={setSourceFilters}
          />
          {!visible.length ? (
            <Empty>
              {t(
                !sources.length
                  ? "尚无本人已存原资料。先添加合成资料，不会自动创建样本。"
                  : !staged.length
                    ? "当前资料状态暂无本人原资料，可切换上方状态。"
                    : "没有匹配的原资料；可清除查找或调整格式，不会更换当前详情。",
                !sources.length
                  ? "Chưa có nguồn đã lưu của tôi. Thêm nguồn giả lập; không tự tạo mẫu."
                  : !staged.length
                    ? "Chưa có nguồn của tôi trong trạng thái này; đổi trạng thái phía trên."
                    : "Không có nguồn khớp; xóa tìm kiếm hoặc đổi định dạng, không đổi chi tiết đang mở.",
              )}
            </Empty>
          ) : (
            <div className="k-list">
              {visible
                .slice()
                .reverse()
                .map((a) => (
                  <button
                    key={a.id}
                    className={`k-row ${selected === a.id ? "selected" : ""}`}
                    onClick={() => {
                      if (!reason || confirmLeave()) {
                        setSelected(a.id);
                        setReason("");
                        setTarget("");
                      }
                    }}
                  >
                    <FileText size={18} />
                    <span>
                      <strong>{a.name}</strong>
                      <small>
                        {a.kind.toUpperCase()} · {a.at.slice(0, 10)}
                      </small>
                      <small className="k-source-id">
                        {t("资料编号", "Mã nguồn")}: {a.id}
                      </small>
                    </span>
                    <Badge>{t(...sourceLabels[sourceState(a)])}</Badge>
                  </button>
                ))}
            </div>
          )}
          {source && !visible.some((a) => a.id === source.id) && (
            <p role="status" className="k-source-retained">
              {t(
                "当前原资料被筛选隐藏；下方详情与未保存输入仍保留，未自动选择其他资料。",
                "Nguồn đang mở bị bộ lọc ẩn; vẫn giữ chi tiết và nội dung chưa lưu phía dưới, không tự chọn nguồn khác.",
              )}
            </p>
          )}
        </>
      )}
      {k.status !== "ready" && (
        <p className="k-source-retained">
          {t(
            "读取尚未完成，暂不展示旧原资料、数量或详情；原选择和未保存输入仍保留，成功重读后继续。",
            "Chưa đọc xong; tạm ẩn nguồn cũ, số lượng và chi tiết. Giữ lựa chọn và nội dung chưa lưu để tiếp tục sau khi đọc thành công.",
          )}
        </p>
      )}
      {source && (
        <div
          className="k-source-detail k-queue-source-target"
          ref={sourceDetail}
          tabIndex={-1}
        >
          <h3>{source.name}</h3>
          <p className="muted small k-source-meta">
            {t("资料编号", "Mã nguồn")}: {source.id} ·{" "}
            {source.kind.toUpperCase()} · {source.at.slice(0, 10)}
          </p>
          <SourceText asset={source} />
          <KnowledgeSourceVersionLinks
            key={source.id}
            reader={k}
            sourceId={source.id}
          />
          {source.rejected && (
            <p>
              {t("拒绝原因", "Lý do từ chối")}: {source.rejected}
            </p>
          )}
          {linked(source.id) ? (
            <button
              className="button"
              onClick={() => {
                if (confirmLeave()) navigate("knowledge");
              }}
            >
              {t("到公司知识继续草稿", "Mở tri thức để tiếp tục")}
            </button>
          ) : (
            !source.rejected && (
              <>
                <label className="form-field">
                  {t("归入知识条目", "Liên kết mục tri thức")}
                  <select
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                  >
                    <option value="">{t("创建新条目", "Tạo mục mới")}</option>
                    {k.articles
                      .filter(
                        (a) =>
                          a.owner === role &&
                          !k.revisions.some(
                            (r) =>
                              r.articleId === a.id &&
                              ["draft", "review"].includes(r.status),
                          ),
                      )
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {k.revisions.find((r) => r.id === a.current)?.title ||
                            a.id}
                        </option>
                      ))}
                  </select>
                </label>
                <button
                  className="button primary"
                  disabled={disabled}
                  onClick={async () => {
                    if (
                      await k.act({
                        type: "draft",
                        assetId: source.id,
                        articleId: target || undefined,
                      })
                    ) {
                      setReason("");
                      navigate("knowledge");
                    }
                  }}
                >
                  {t(
                    "生成可编辑草稿（不发布）",
                    "Tạo bản nháp để sửa (chưa đăng)",
                  )}
                </button>
                <label className="form-field">
                  {t("拒绝资料原因", "Lý do từ chối tài liệu")}
                  <input
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </label>
                <button
                  className="button"
                  disabled={disabled || !reason.trim()}
                  onClick={async () => {
                    if (
                      await k.act({
                        type: "reject",
                        assetId: source.id,
                        reason,
                      })
                    )
                      setReason("");
                  }}
                >
                  {t("拒绝并留痕", "Từ chối & ghi nhận")}
                </button>
              </>
            )
          )}
        </div>
      )}
    </section>
  );
}

function SourceText({ asset }: { asset: Asset }) {
  const { t } = useWorkspace();
  if (asset.kind === "csv") {
    const rows = parseCsv(asset.text);
    return (
      <div
        className="k-source-scroll"
        tabIndex={0}
        aria-label={t("CSV 原始行列", "Hàng cột CSV gốc")}
      >
        <table className="k-source-table">
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                <th scope="row">{i + 1}</th>
                {row.map((cell, j) => (
                  <td key={j}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  return (
    <div className="k-source-scroll">
      <ol className="k-source-lines">
        {asset.text.split(/\r?\n/).map((line, i) => (
          <li key={i}>{line || " "}</li>
        ))}
      </ol>
    </div>
  );
}

export function KnowledgeLibrary() {
  const { role } = useWorkspace();
  return <Library key={role} />;
}
function Library() {
  const { role, t, confirmLeave, navigate, knowledgeVersionTarget } =
    useWorkspace();
  const k = useKnowledge();
  const [tab, setTab] = useState("read");
  const [selected, setSelected] = useState("");
  const [query, setQuery] = useState("");
  const [readRequest, setReadRequest] = useState(0);
  const [readLine, setReadLine] = useState<number>();
  const [category, setCategory] = useState("");
  const [stage, setStage] = useState("all");
  const [maintenanceFilters, setMaintenanceFilters] = useState(
    emptyMaintenanceFilters,
  );
  const consumedRequest = useRef(0);
  const editorTarget = useRef<HTMLDivElement>(null);
  const [targetNotice, setTargetNotice] = useState<
    "" | "loading" | "opened" | "unavailable"
  >("");
  const [targetFocus, setTargetFocus] = useState(0);
  useEffect(() => {
    if (!knowledgeVersionTarget) {
      setTargetNotice("");
      return;
    }
    if (knowledgeVersionTarget.request === consumedRequest.current) return;
    if (!canMaintain(role)) {
      consumedRequest.current = knowledgeVersionTarget.request;
      setTargetNotice("unavailable");
      return;
    }
    setTab("manage");
    setStage("all");
    setMaintenanceFilters(emptyMaintenanceFilters());
    setSelected("");
    if (k?.status === "loading" || k?.busy) {
      setTargetNotice("loading");
      return;
    }
    consumedRequest.current = knowledgeVersionTarget.request;
    const entry = resolveKnowledgeQueueTarget(role, k, knowledgeVersionTarget);
    if (entry) {
      setSelected(entry.id);
      setTargetNotice("opened");
      setTargetFocus(knowledgeVersionTarget.request);
    } else setTargetNotice("unavailable");
  }, [knowledgeVersionTarget, role, k?.status, k?.busy]);
  useEffect(() => {
    if (targetFocus) editorTarget.current?.focus();
  }, [targetFocus]);
  if (!k) return null;
  const maintain = canMaintain(role);
  const change = (fn: () => void) => {
    if (confirmLeave()) fn();
  };
  const search = k.search(query, category);
  const visiblePublished = search.results;
  const readableCount = k.status === "ready" ? k.published.length : 0;
  const versions = k.revisions.filter(
    (r) =>
      stage === "all" ||
      r.status === stage ||
      (stage === "maintenance" &&
        r.status === "published" &&
        (k.articles.find((a) => a.id === r.articleId)?.withdrawn ||
          (!!r.end && r.end < k.day))),
  );
  const current = versions.find((r) => r.id === selected);
  const maintenanceLookup = lookupMaintenanceVersions(
    role,
    k.status,
    versions,
    maintenanceFilters,
  );
  const maintenanceVersions = maintenanceLookup?.matches ?? [];
  const read = visiblePublished.find((r) => r.id === selected);
  return (
    <section
      className="k-section"
      aria-label={t("公司知识 K1", "Tri thức công ty K1")}
    >
      <div className="k-heading">
        <div>
          <span className="eyebrow">COMPANY KNOWLEDGE · K1</span>
          <h2>{t("公司知识", "Tri thức công ty")}</h2>
        </div>
        {maintain && (
          <button
            className="button"
            onClick={() => change(() => navigate("files"))}
          >
            <Upload size={16} />
            {t("添加资料", "Thêm tài liệu")}
          </button>
        )}
      </div>
      <KNote />
      <KStatus />
      {targetNotice && (
        <p className="k-queue-target-note" role="status">
          {t(
            targetNotice === "loading"
              ? "正在核对待办目标，请等待原记录读取完成。"
              : targetNotice === "opened"
                ? knowledgeVersionTarget?.sourceId
                  ? "已按原资料明确关联定位原版本；仅页面定位，不代表已保存、复核或发布。"
                  : "已定位工作台所选原版本；这只是页面定位，不代表已编辑、复核或发布。"
                : knowledgeVersionTarget?.sourceId
                  ? "所选原资料关联已变化或版本不可用，未自动打开其他版本；可按原权限手动查阅。"
                  : "所选版本已不在当前身份待办中或记录不可用，未自动打开其他版本；可按原权限手动查阅。",
            targetNotice === "loading"
              ? "Đang kiểm tra đích; chờ đọc xong bản ghi gốc."
              : targetNotice === "opened"
                ? knowledgeVersionTarget?.sourceId
                  ? "Đã định vị bản theo liên kết nguồn rõ ràng; chỉ điều hướng, chưa lưu, duyệt hay đăng."
                  : "Đã định vị phiên bản đã chọn; chỉ điều hướng, chưa sửa, duyệt hay đăng."
                : knowledgeVersionTarget?.sourceId
                  ? "Liên kết nguồn đã đổi hoặc bản không khả dụng; không tự mở bản khác. Có thể tra thủ công theo quyền gốc."
                  : "Phiên bản không còn trong việc của vai trò hiện tại hoặc bản ghi không khả dụng; không tự mở bản khác. Có thể tra thủ công theo quyền gốc.",
          )}
        </p>
      )}
      <p className="muted small">
        {t(
          "合成受众明确配置（非真实人员授权）",
          "Đối tượng giả lập (không phải phân quyền thật)",
        )}
        : {t(...audienceLabels[readerAudience[role]])} ·{" "}
        {t("工作区业务日期 / 越南时间", "Ngày nghiệp vụ / giờ Việt Nam")}:{" "}
        {k.day}
      </p>
      {maintain && (
        <div className="view-tabs">
          <button
            className={tab === "read" ? "active" : ""}
            onClick={() =>
              change(() => {
                setTab("read");
                setSelected("");
              })
            }
          >
            {t("已发布阅读", "Đọc bản đã đăng")} ({readableCount})
          </button>
          <button
            className={tab === "manage" ? "active" : ""}
            onClick={() =>
              change(() => {
                setTab("manage");
                setSelected("");
              })
            }
          >
            {t("维护与复核", "Biên soạn & duyệt")} (
            {k.status === "ready" ? k.revisions.length : "—"})
          </button>
        </div>
      )}
      {tab === "read" && (
        <>
          <KnowledgeAnswerPanel />
          <KnowledgeReferenceCheck
            reader={k}
            openReading={(ids) => {
              const checked = lookupKnowledgeReference(k, ids);
              if (checked.status !== "readable") return false;
              setQuery("");
              setCategory("");
              setSelected(checked.hit.id);
              setReadLine(undefined);
              setReadRequest((request) => request + 1);
              return true;
            }}
          />
          <div className="k-toolbar">
            <label>
              {t(
                "知识搜索（原文匹配，非 AI 问答）",
                "Tìm tri thức (khớp văn bản, không hỏi đáp AI)",
              )}
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t(
                  "如：班车 白班（空格分词，全部匹配）",
                  "Ví dụ: xe ca ngày (tách bằng khoảng trắng, khớp tất cả)",
                )}
              />
            </label>
            <label>
              {t("分类", "Phân loại")}
              <CategorySelect
                value={category}
                onChange={(v) => setCategory(v)}
              />
            </label>
          </div>
          <p className="muted small">
            {t(
              `最多 ${KNOWLEDGE_QUERY_LIMIT} 字符、${KNOWLEDGE_TERM_LIMIT} 个不同关键词，空格分隔；仅在标题、正文和标签中联合匹配，不做语义理解或自动翻译。空白搜索显示全部适用发布。`,
              `Tối đa ${KNOWLEDGE_QUERY_LIMIT} ký tự, ${KNOWLEDGE_TERM_LIMIT} từ khóa khác nhau, cách bằng khoảng trắng; khớp tất cả trong tiêu đề, nội dung, nhãn, không hiểu ngữ nghĩa hay tự dịch. Để trống để xem mọi bản phù hợp.`,
            )}
          </p>
          {search.error && search.error !== "unavailable" && (
            <p className="k-error" role="alert">
              {t(
                "查询条件不合法或关键词过多，请缩短后重试；未截取部分条件返回结果。",
                "Điều kiện không hợp lệ hoặc quá nhiều từ khóa; rút ngắn rồi thử lại, không bỏ bớt điều kiện để tìm.",
              )}
            </p>
          )}
          <p className="muted small">
            {t(
              `当前匹配 ${visiblePublished.length} / ${readableCount} 条`,
              `Khớp ${visiblePublished.length} / ${readableCount} mục`,
            )}
          </p>
          {!visiblePublished.length ? (
            <Empty>
              {t(
                "没有适用的已发布知识或没有匹配结果。不会用草稿、过期内容或预置回答补齐。",
                "Chưa có tri thức phù hợp hoặc không khớp. Không thay bằng bản nháp, hết hạn hay trả lời soạn sẵn.",
              )}
            </Empty>
          ) : (
            <div className="k-list">
              {visiblePublished.map((r) => (
                <button
                  className={`k-row ${read?.id === r.id ? "selected" : ""}`}
                  key={r.id}
                  onClick={() => {
                    setSelected(r.id);
                    setReadLine(
                      r.matches.find((match) => match.field === "body")?.line,
                    );
                    setReadRequest((request) => request + 1);
                  }}
                >
                  <BookOpen size={18} />
                  <span>
                    <strong>{r.title}</strong>
                    <small>
                      v{r.number} ·{" "}
                      {t(...knowledgeCategories[r.category as Category])} ·{" "}
                      {r.sourceLabel}
                    </small>
                    {r.matches.map((match, i) => (
                      <span className="k-search-match" key={i}>
                        <b>
                          {match.field === "body"
                            ? t(
                                `正文第 ${match.line} 行`,
                                `Dòng nội dung ${match.line}`,
                              )
                            : match.field === "title"
                              ? t("标题命中", "Khớp tiêu đề")
                              : t("标签命中", "Khớp nhãn")}
                        </b>
                        <span>{match.text}</span>
                      </span>
                    ))}
                  </span>
                  <Badge tone="green">{t("已发布", "Đã đăng")}</Badge>
                </button>
              ))}
            </div>
          )}
          {read && (
            <KnowledgeReading
              key={read.id}
              hit={read}
              day={k.day}
              request={readRequest}
              line={readLine}
              copyAvailable={!k.busy}
            />
          )}
        </>
      )}
      {maintain && tab === "manage" && (
        <>
          <div className="k-toolbar">
            <label>
              {t("版本状态", "Trạng thái phiên bản")}
              <select
                value={stage}
                onChange={(e) =>
                  change(() => {
                    setStage(e.target.value);
                    setSelected("");
                  })
                }
              >
                <option value="all">
                  {t("全部授权版本", "Tất cả bản được phép")}
                </option>
                {[
                  "draft",
                  "review",
                  "published",
                  "superseded",
                  "maintenance",
                ].map((id) => (
                  <option key={id} value={id}>
                    {t(...versionLabels[id])}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <KnowledgeMaintenanceSearch
            result={maintenanceLookup}
            filters={maintenanceFilters}
            onChange={setMaintenanceFilters}
          />
          {maintenanceLookup && !maintenanceVersions.length ? (
            <Empty>
              {t(
                !k.revisions.length
                  ? "没有可处理版本。先在文件资料中添加原文并创建草稿。"
                  : !maintenanceLookup.total
                    ? "当前版本状态下没有记录；可切换上方版本状态。"
                    : "没有匹配的维护版本；可清除查找与分类，原编辑区仍保留。",
                !k.revisions.length
                  ? "Chưa có phiên bản. Thêm tài liệu và tạo bản nháp trước."
                  : !maintenanceLookup.total
                    ? "Không có bản trong trạng thái này; đổi trạng thái phía trên."
                    : "Không có bản biên soạn khớp; xóa tìm kiếm và phân loại, vẫn giữ vùng sửa.",
              )}
            </Empty>
          ) : maintenanceLookup ? (
            <div className="k-list">
              {maintenanceVersions
                .slice()
                .reverse()
                .map((r) => (
                  <button
                    className={`k-row ${current?.id === r.id ? "selected" : ""}`}
                    key={r.id}
                    onClick={() => change(() => setSelected(r.id))}
                  >
                    <span>
                      <strong>
                        {r.title || t("未命名草稿", "Bản nháp chưa đặt tên")}
                      </strong>
                      <small>
                        v{r.number} · {r.author === "hr" ? "HR / Mai" : "刘远"}{" "}
                        · {r.articleId.slice(0, 8)}
                      </small>
                      <small className="k-maintenance-id">
                        {t("版本编号", "Mã phiên bản")}: {r.id} ·{" "}
                        {t("条目编号", "Mã mục")}: {r.articleId}
                      </small>
                    </span>
                    <Badge tone={r.status === "review" ? "amber" : "neutral"}>
                      {t(...versionLabels[r.status])}
                      {k.articles.find((a) => a.id === r.articleId)?.withdrawn
                        ? t(" · 已撤回", " · Đã thu hồi")
                        : ""}
                      {r.end && r.end < k.day
                        ? t(" · 已过期", " · Hết hạn")
                        : ""}
                    </Badge>
                  </button>
                ))}
            </div>
          ) : null}
          {current &&
            maintenanceLookup &&
            !maintenanceVersions.some((r) => r.id === current.id) && (
              <p className="k-maintenance-retained" role="status">
                {t(
                  "当前核对版本不在筛选结果中；编辑区仍保留，不会自动切换或保存。",
                  "Bản đang kiểm tra không nằm trong kết quả lọc; vẫn giữ vùng sửa, không tự chuyển hay lưu.",
                )}
              </p>
            )}
          {current && (
            <div
              ref={editorTarget}
              tabIndex={-1}
              className="k-queue-editor-target"
            >
              <RevisionEditor key={current.id} revision={current} />
            </div>
          )}
        </>
      )}
    </section>
  );
}
const versionLabels: Record<string, [string, string]> = {
  draft: ["草稿", "Bản nháp"],
  review: ["待复核", "Chờ duyệt"],
  published: ["已发布版本", "Bản đã đăng"],
  superseded: ["已被新版替代", "Đã thay bằng bản mới"],
  maintenance: ["待维护 / 过期 / 撤回", "Cần duy trì / hết hạn / thu hồi"],
};
function CategorySelect({
  value,
  onChange,
  disabled = false,
}: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  const { t } = useWorkspace();
  return (
    <select
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">{t("请选择 / 全部", "Chọn / Tất cả")}</option>
      {Object.entries(knowledgeCategories).map(([id, label]) => (
        <option value={id} key={id}>
          {t(...label)}
        </option>
      ))}
    </select>
  );
}
function RevisionEditor({ revision }: { revision: Revision }) {
  const { role, t } = useWorkspace();
  const k = useKnowledge()!;
  const pick = (r: Revision) => ({
    title: r.title,
    category: r.category,
    body: r.body,
    tags: r.tags,
    audience: r.audience,
    start: r.start,
    end: r.end,
    sourceLabel: r.sourceLabel,
    sourceLocation: r.sourceLocation || "",
    sourcesConfirmed: r.sourcesConfirmed,
  });
  const [fields, setFields] = useState(() => pick(revision));
  const [reason, setReason] = useState("");
  const [suggestion, setSuggestion] = useState<
    ReturnType<typeof categorySuggestion> | undefined
  >();
  const dirty = JSON.stringify(fields) !== JSON.stringify(pick(revision));
  const editable = revision.author === role && revision.status === "draft";
  useUnsavedChanges((editable && dirty) || !!reason.trim());
  const disabled = k.busy || k.status !== "ready";
  const article = k.articles.find((a) => a.id === revision.articleId)!;
  const update = (key: keyof typeof fields, value: string | boolean) =>
    setFields((f) => ({ ...f, [key]: value }));
  const field = (
    key: "title" | "tags" | "start" | "end" | "sourceLabel" | "sourceLocation",
    label: [string, string],
    type = "text",
  ) => (
    <label className="form-field">
      {t(...label)}
      <input
        type={type}
        value={fields[key]}
        disabled={!editable || disabled}
        onChange={(e) => update(key, e.target.value)}
        maxLength={
          key === "title" ? 160 : key === "sourceLabel" ? 200 : undefined
        }
      />
    </label>
  );
  return (
    <div className="k-editor">
      <div className="k-heading">
        <h3>
          {t("版本核对", "Kiểm tra phiên bản")} · v{revision.number}
        </h3>
        <Badge>{t(...versionLabels[revision.status])}</Badge>
      </div>
      {revision.reason && (
        <p className="k-error">
          {t("退回原因", "Lý do trả lại")}: {revision.reason}
        </p>
      )}
      {revision.author === "manager" && (
        <p className="k-note">
          {t(
            "管理层自建版本不能自审；当前缺另一名独立复核人，不能代点提交或改作者绕过。",
            "Quản lý không tự duyệt bản của mình; hiện chưa có người duyệt độc lập khác.",
          )}
        </p>
      )}
      <KnowledgeVersionComparison
        revisionId={revision.id}
        revisions={k.revisions}
        status={k.status}
        dirty={dirty}
      />
      <div className="k-editor-grid">
        <section>
          <h4>{t("原件与来源定位", "Nguồn & vị trí nguyên văn")}</h4>
          {revision.sourceIds.map((id) => {
            const a = k.assets.find((v) => v.id === id);
            return a ? (
              <details key={id} open>
                <summary>
                  {a.name} ·{" "}
                  {t(
                    "CSV 记录序号 / 文本行号",
                    "Số bản ghi CSV / dòng văn bản",
                  )}
                </summary>
                <SourceText asset={a} />
              </details>
            ) : (
              <p key={id}>
                {t("当前无权查看原件", "Không có quyền xem nguồn")}
              </p>
            );
          })}
        </section>
        <section>
          <h4>{t("知识正文与适用范围", "Nội dung & phạm vi áp dụng")}</h4>
          {field("title", ["标题", "Tiêu đề"])}
          <label className="form-field">
            {t("主分类", "Phân loại chính")}
            <CategorySelect
              value={fields.category}
              onChange={(v) => update("category", v)}
              disabled={!editable || disabled}
            />
          </label>
          {editable && (
            <>
              <button
                className="button"
                disabled={disabled}
                onClick={() => setSuggestion(categorySuggestion(fields.body))}
              >
                {t("获取分类建议（规则）", "Gợi ý phân loại (quy tắc)")}
              </button>
              {suggestion !== undefined && (
                <div className="k-note">
                  {suggestion ? (
                    <>
                      <p>
                        {t(...knowledgeCategories[suggestion.category])} ·{" "}
                        {t(...suggestion.reason)}
                      </p>
                      <button
                        className="button"
                        disabled={disabled}
                        onClick={() => update("category", suggestion.category)}
                      >
                        {t("采用分类到编辑区", "Áp dụng vào vùng sửa")}
                      </button>
                    </>
                  ) : (
                    t(
                      "未匹配规则，请人工选择；不编造分类。",
                      "Không khớp quy tắc; vui lòng chọn thủ công.",
                    )
                  )}
                </div>
              )}
            </>
          )}
          {field("tags", [
            "标签（逗号分隔）",
            "Nhãn (phân cách bằng dấu phẩy)",
          ])}
          <label className="form-field">
            {t(
              "正文（原文保留，不自动翻译）",
              "Nội dung (giữ nguyên văn, không tự dịch)",
            )}
            <textarea
              className="k-body-input"
              value={fields.body}
              disabled={!editable || disabled}
              onChange={(e) => update("body", e.target.value)}
            />
          </label>
          <label className="form-field">
            {t("合成适用受众", "Đối tượng giả lập")}
            <select
              value={fields.audience}
              disabled={!editable || disabled}
              onChange={(e) => update("audience", e.target.value)}
            >
              <option value="">{t("必须明确选择", "Cần chọn rõ")}</option>
              {Object.entries(audienceLabels).map(([id, label]) => (
                <option key={id} value={id}>
                  {t(...label)}
                </option>
              ))}
            </select>
          </label>
          <div className="k-date-fields">
            {field(
              "start",
              ["生效日（不支持未来定时发布）", "Ngày hiệu lực (không hẹn giờ)"],
              "date",
            )}
            {field(
              "end",
              [
                "失效日（含当天，可空）",
                "Ngày hết hạn (bao gồm ngày đó, tùy chọn)",
              ],
              "date",
            )}
          </div>
          {field("sourceLocation", [
            "原文定位说明（如 CSV 记录 2–3 / 文本行 1–8）",
            "Vị trí nguồn (VD: bản ghi CSV 2–3 / dòng 1–8)",
          ])}
          {field("sourceLabel", [
            "员工可见来源标签（勿含敏感原文件名）",
            "Nhãn nguồn cho nhân viên (không chứa tên tệp nhạy cảm)",
          ])}
          <label className="k-check">
            <input
              type="checkbox"
              checked={fields.sourcesConfirmed}
              disabled={!editable || disabled}
              onChange={(e) => update("sourcesConfirmed", e.target.checked)}
            />
            {t(
              "我已逐项核对原文、公开正文、受众和日期；未补造未知信息",
              "Tôi đã đối chiếu nguyên văn, nội dung công bố, đối tượng và ngày; không thêm thông tin chưa biết",
            )}
          </label>
        </section>
      </div>
      <KnowledgeDraftChangeCheck
        revisionId={revision.id}
        revisions={k.revisions}
        fields={fields}
        status={k.status}
        busy={k.busy}
      />
      <KnowledgeSubmissionCheck
        revisionId={revision.id}
        revisions={k.revisions}
        status={k.status}
        busy={k.busy}
        dirty={dirty}
        day={k.day}
      />
      <KnowledgePublicationCheck
        revisionId={revision.id}
        revisions={k.revisions}
        articles={k.articles}
        status={k.status}
        busy={k.busy}
        day={k.day}
      />
      <KnowledgeReviewCheck
        key={`cancel-${revision.id}`}
        action="cancel"
        selectedId={revision.id}
        articles={k.articles}
        revisions={k.revisions}
        status={k.status}
        busy={k.busy}
      />
      <div className="k-actions">
        {editable && (
          <>
            <button
              className="button primary"
              disabled={disabled || !dirty}
              onClick={() =>
                void k.act({ type: "edit", id: revision.id, fields })
              }
            >
              {t("保存草稿", "Lưu bản nháp")}
            </button>
            <button
              className="button"
              disabled={disabled || dirty}
              onClick={() => void k.act({ type: "submit", id: revision.id })}
            >
              {t("提交当前已保存版本", "Gửi phiên bản đã lưu")}
            </button>
            {dirty && (
              <small>
                {t(
                  "有未保存修改，先保存再提交",
                  "Có sửa chưa lưu, lưu trước khi gửi",
                )}
              </small>
            )}
          </>
        )}
        {revision.author === role && revision.status === "review" && (
          <button
            className="button"
            disabled={disabled}
            onClick={() => void k.act({ type: "cancel", id: revision.id })}
          >
            {t("撤回提交，继续编辑", "Rút đề nghị để sửa")}
          </button>
        )}
        {role === "manager" &&
          revision.author === "hr" &&
          revision.status === "review" && (
            <button
              className="button primary"
              disabled={disabled}
              onClick={() => {
                if (
                  window.confirm(
                    t(
                      `确认发布 v${revision.number}，适用范围 ${audienceLabels[revision.audience as Audience][0]}？不会发送通知。`,
                      `Đăng v${revision.number} cho ${audienceLabels[revision.audience as Audience][1]}? Không gửi thông báo.`,
                    ),
                  )
                )
                  void k.act({ type: "publish", id: revision.id });
              }}
            >
              {t("复核并发布当前版本", "Duyệt và đăng phiên bản hiện tại")}
            </button>
          )}
        {revision.author === role &&
          ["published", "superseded"].includes(revision.status) && (
            <button
              className="button"
              disabled={
                disabled ||
                k.revisions.some(
                  (r) =>
                    r.articleId === revision.articleId &&
                    ["draft", "review"].includes(r.status),
                )
              }
              onClick={() => void k.act({ type: "next", id: revision.id })}
            >
              {t("创建新版草稿", "Tạo phiên bản nháp mới")}
            </button>
          )}
      </div>
      {((role === "manager" &&
        revision.author === "hr" &&
        revision.status === "review") ||
        (role === "manager" && article.current && !article.withdrawn)) && (
        <div className="k-reason">
          <KnowledgeWithdrawalCheck
            selectedId={revision.id}
            articles={k.articles}
            revisions={k.revisions}
            status={k.status}
            busy={k.busy}
            day={k.day}
          />
          <KnowledgeReviewCheck
            key={`return-${revision.id}`}
            action="return"
            selectedId={revision.id}
            articles={k.articles}
            revisions={k.revisions}
            status={k.status}
            busy={k.busy}
          />
          <label className="form-field">
            {t("退回 / 撤回原因（必填）", "Lý do trả lại / thu hồi (bắt buộc)")}
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <div className="k-actions">
            {revision.status === "review" && (
              <button
                className="button"
                disabled={disabled || !reason.trim()}
                onClick={async () => {
                  if (await k.act({ type: "return", id: revision.id, reason }))
                    setReason("");
                }}
              >
                {t("退回修改", "Trả lại để sửa")}
              </button>
            )}
            {article.current && !article.withdrawn && (
              <button
                className="button"
                disabled={disabled || !reason.trim()}
                onClick={async () => {
                  if (
                    window.confirm(
                      t(
                        "撤回后员工立即不可读，保留历史。确认？",
                        "Thu hồi sẽ chặn nhân viên đọc, giữ lịch sử. Xác nhận?",
                      ),
                    ) &&
                    (await k.act({
                      type: "withdraw",
                      articleId: article.id,
                      reason,
                    }))
                  )
                    setReason("");
                }}
              >
                {t("撤回已发布条目", "Thu hồi mục đã đăng")}
              </button>
            )}
          </div>
        </div>
      )}
      <details className="k-history">
        <summary>
          {t("本条目操作记录与版本", "Lịch sử & phiên bản của mục")}
        </summary>
        <ol>
          {k.events
            .filter(
              (e) =>
                e.ref === article.id ||
                k.revisions.some(
                  (r) => r.articleId === article.id && r.id === e.ref,
                ),
            )
            .slice()
            .reverse()
            .map((e) => (
              <li key={e.id}>
                {t(...(actionLabels[e.action] || [e.action, e.action]))} ·{" "}
                {e.actor} · {e.at}
                {e.note && <p>{e.note}</p>}
                {e.snapshot && (
                  <details>
                    <summary>
                      {t("本次提交/复核快照", "Bản chụp lúc gửi/duyệt")}
                    </summary>
                    <p>
                      {e.snapshot.title} · {e.snapshot.start} — {e.snapshot.end}{" "}
                      · {e.snapshot.sourceLocation}
                    </p>
                    <div className="k-raw-body">{e.snapshot.body}</div>
                  </details>
                )}
              </li>
            ))}
        </ol>
      </details>
    </div>
  );
}

export function KnowledgeTasks() {
  const { role, t, navigate } = useWorkspace();
  const k = useKnowledge();
  if (!k || !canMaintain(role)) return null;
  const intake = k.assets.filter(
    (a) =>
      a.creator === role &&
      !a.rejected &&
      !k.revisions.some((r) => r.sourceIds.includes(a.id)),
  ).length;
  const drafts = k.revisions.filter(
    (r) => r.author === role && r.status === "draft",
  ).length;
  const review = k.revisions.filter(
    (r) => role === "manager" && r.author === "hr" && r.status === "review",
  ).length;
  const maintenance = k.revisions.filter(
    (r) =>
      r.status === "published" &&
      (k.articles.find((a) => a.id === r.articleId)?.withdrawn ||
        (!!r.end && r.end < k.day)),
  ).length;
  if (!intake && !drafts && !review && !maintenance && !k.error) return null;
  return (
    <section
      className="k-home"
      aria-label={t("知识处理待办", "Việc tri thức cần xử lý")}
    >
      <strong>
        {t("资料与知识 · 本人待办", "Tài liệu & tri thức · Việc của tôi")}
      </strong>
      <p>
        {t(
          `待整理 ${intake} · 本人草稿 ${drafts} · 待我复核 ${review} · 待维护 ${maintenance}`,
          `Chờ biên soạn ${intake} · Nháp ${drafts} · Cần tôi duyệt ${review} · Cần duy trì ${maintenance}`,
        )}
      </p>
      <button
        className="button"
        onClick={() => navigate(intake ? "files" : "knowledge")}
      >
        {t("继续处理原资料", "Tiếp tục xử lý")}
      </button>
      {k.error && <p role="alert">{k.error}</p>}
    </section>
  );
}
