import {
  ArrowUpRight,
  Check,
  ChevronRight,
  Clock3,
  FileText,
  X,
} from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { useWorkspace } from "./context";

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return (
    <span className={`badge ${tone}`}>
      <i />
      {children}
    </span>
  );
}
export function Status({ status }: { status: string }) {
  const { t } = useWorkspace();
  const labels: Record<string, [string, string, string]> = {
    approval: ["待审批", "Chờ phê duyệt", "amber"],
    progress: ["办理中", "Đang xử lý", "blue"],
    waiting: ["等待外部", "Chờ bên ngoài", "neutral"],
    done: ["已办结", "Đã hoàn tất", "green"],
    returned: ["已退回", "Đã trả lại", "red"],
    active: ["在职", "Đang làm việc", "green"],
    incoming: ["待入职", "Dự kiến nhận việc", "blue"],
    cancelled: ["已取消入职", "Đã hủy nhận việc", "neutral"],
    reviewed: ["已核对", "Đã kiểm tra", "green"],
    machine: ["机器参考译文", "Bản dịch máy tham khảo", "amber"],
    pending: ["待复核", "Chờ rà soát", "neutral"],
  };
  const item = labels[status] || [status, status, "neutral"];
  return <Badge tone={item[2]}>{t(item[0], item[1])}</Badge>;
}
export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div className="heading-actions">{actions}</div>
    </div>
  );
}
export function SectionTitle({
  title,
  meta,
  action,
}: {
  title: string;
  meta?: string;
  action?: ReactNode;
}) {
  return (
    <div className="section-title">
      <div>
        <h2>{title}</h2>
        {meta && <span>{meta}</span>}
      </div>
      {action}
    </div>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty">
      <FileText size={26} />
      <p>{children}</p>
    </div>
  );
}
export function Modal({
  title,
  children,
  close,
  wide = false,
  className = "",
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  wide?: boolean;
  className?: string;
}) {
  const { t, lang, setLanguage } = useWorkspace();
  const root = useRef<HTMLDivElement>(null);
  const closeRef = useRef(close);
  closeRef.current = close;
  const titleId = useId();
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    root.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopImmediatePropagation();
        closeRef.current();
      }
      if (event.key === "Tab") {
        const elements = Array.from(
          root.current?.querySelectorAll<HTMLElement>(
            'button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],[tabindex="0"]',
          ) || [],
        ).filter((element) => element.getClientRects().length > 0);
        if (!elements?.length) return;
        const first = elements[0],
          last = elements[elements.length - 1];
        if (
          event.shiftKey &&
          (document.activeElement === first ||
            document.activeElement === root.current)
        ) {
          event.preventDefault();
          last.focus();
        } else if (
          !event.shiftKey &&
          (document.activeElement === last ||
            document.activeElement === root.current)
        ) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, []);
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div
        ref={root}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`modal ${wide ? "wide" : ""} ${className}`}
      >
        <div className="modal-head">
          <div>
            <span className="eyebrow">Ebox</span>
            <h2 id={titleId}>{title}</h2>
          </div>
          <div className="modal-head-actions">
            <button
              className="modal-language"
              onClick={() => setLanguage(lang === "zh" ? "vi" : "zh")}
              aria-label={t("切换为越南语", "Chuyển sang tiếng Trung")}
            >
              {lang === "zh" ? "VI" : "中文"}
            </button>
            <button
              className="icon-button"
              onClick={close}
              aria-label={t("关闭", "Đóng")}
            >
              <X size={20} />
            </button>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}
export function TaskRows({ compact = false }: { compact?: boolean }) {
  const { tasks, t, lang, setDetail } = useWorkspace();
  const visible = compact
    ? tasks.filter((task) => task.status === "approval")
    : tasks;
  return (
    <div className="task-rows">
      {visible.map((task) => (
        <button
          className="task-row"
          key={task.id}
          onClick={() => setDetail({ kind: "task", id: task.id })}
        >
          <span
            className={`task-symbol ${task.type === "admin" ? "sand" : "sage"}`}
          >
            {task.type === "admin" ? (
              <FileText size={19} />
            ) : (
              <Check size={19} />
            )}
          </span>
          <div className="task-row-main">
            <strong>{lang === "zh" ? task.zh : task.vi}</strong>
            <span>
              {task.id} <i>·</i> {task.owner}
            </span>
          </div>
          <div className="task-row-meta">
            <Status status={task.status} />
            <span>
              <Clock3 size={12} /> {task.due.slice(5).replace("-", "/")}
            </span>
          </div>
          <ChevronRight size={17} className="muted" />
        </button>
      ))}
      {visible.length === 0 && (
        <Empty>
          {t("暂时没有待审批事项", "Không có công việc chờ phê duyệt")}
        </Empty>
      )}
    </div>
  );
}
export function TextLink({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button className="text-link" onClick={onClick}>
      {children}
      <ArrowUpRight size={15} />
    </button>
  );
}
