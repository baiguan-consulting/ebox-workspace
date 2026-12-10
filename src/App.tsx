import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useState,
  useRef,
} from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  CircleHelp,
  Command,
  FileText,
  FolderOpen,
  Globe2,
  Handshake,
  LayoutDashboard,
  Menu,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Users,
  Workflow,
  X,
} from "lucide-react";
import type { Page, Employee, Task } from "./data";
import {
  departments,
  initialEmployees,
  initialTasks,
  jobs,
  documents,
} from "./data";
import {
  WorkspaceContext,
  type Detail,
  type Language,
  useWorkspace,
  useUnsavedChanges,
} from "./context";
import { useStored, download } from "./storage";
import { validDay } from "./onboardingRules";
import { readRecruitmentSource } from "./recruitmentHandoff";
import { Modal, Status, Badge } from "./ui";
import {
  People,
  Tasks,
  Files,
  Knowledge,
  Regulations,
  Settings,
} from "./views";
import { createDeferredFeature, FeatureLoadNotice } from "./DeferredFeature";
import { KnowledgeProvider } from "./KnowledgeContext";
import {
  EmployeeServicesProvider,
  useEmployeeAccess,
} from "./EmployeeAccessContext";
import { EmployeeMaterialsPanel } from "./EmployeeMaterialsPanel";
import {
  requestMaterialReview,
  type MaterialReviewDestination,
  type MaterialReviewTarget,
} from "./materialBridge";
import { KnowledgeLibrary } from "./KnowledgePanel";
import { requestSourceVersionNavigation } from "./knowledgeSourceVersions";
import {
  requestKnowledgeVersionNavigation,
  type KnowledgeVersionTarget,
} from "./knowledgeQueueNavigation";
import {
  requestKnowledgeSourceNavigation,
  type KnowledgeSourceTarget,
} from "./knowledgeSourceNavigation";
import {
  requestRosterReview,
  type RosterReviewTarget,
} from "./rosterQueueNavigation";
import { TaskKnowledge } from "./TaskKnowledge";
import { AdminActions } from "./AdminCase";
import {
  workspaceQueue,
  readQueueRecruitment,
  resolveHomeEntry,
  type HomeEntry,
} from "./workspaceQueue";
import {
  createFlow,
  validFlow,
  runFlow,
  roles,
  type Role,
  type FlowCommand,
} from "./workflow";
import {
  RoleHome,
  Onboarding,
  HandoverDesk,
  VendorCase,
  StarterGuide,
} from "./Workbenches";
import {
  canVisitPage,
  navigationGroups,
  roleScope,
} from "./workspaceNavigation";

const DeferredRecruitment = createDeferredFeature(
  () => import("./RecruitmentDesk"),
);
const DeferredImportWizard = createDeferredFeature(
  () => import("./ImportWizard"),
);

function Recruitment() {
  return (
    <DeferredRecruitment
      featureProps={{}}
      loading={<FeatureLoadNotice kind="recruitment" />}
      failed={(retry) => <FeatureLoadNotice kind="recruitment" retry={retry} />}
    />
  );
}

function ImportWizard({ close }: { close: () => void }) {
  const { role, flowReadFailed } = useWorkspace();
  if (role !== "hr" || flowReadFailed !== false) return null;
  return (
    <DeferredImportWizard
      featureProps={{ close }}
      loading={<FeatureLoadNotice kind="roster" close={close} />}
      failed={(retry) => (
        <FeatureLoadNotice kind="roster" retry={retry} close={close} />
      )}
    />
  );
}

const navigation = [
  { id: "home", zh: "工作台", vi: "Bàn làm việc", icon: LayoutDashboard },
  { id: "recruitment", zh: "招聘协作", vi: "Tuyển dụng", icon: Users },
  { id: "people", zh: "员工与入职", vi: "Nhân viên", icon: Users },
  {
    id: "onboarding",
    zh: "入职批次",
    vi: "Đợt tiếp nhận",
    icon: Users,
    child: true,
  },
  { id: "tasks", zh: "行政与事项", vi: "Công việc", icon: Workflow },
  {
    id: "vendor",
    zh: "服务商办理",
    vi: "Xử lý nhà cung cấp",
    icon: FileText,
    child: true,
  },
  { id: "files", zh: "文件资料", vi: "Tài liệu", icon: FolderOpen },
  { id: "knowledge", zh: "公司与岗位", vi: "Công ty & vị trí", icon: BookOpen },
  { id: "handover", zh: "岗位交接", vi: "Bàn giao", icon: Handshake },
  {
    id: "regulations",
    zh: "法规与行动",
    vi: "Pháp lý & hành động",
    icon: ShieldCheck,
  },
  { id: "settings", zh: "工作区设置", vi: "Cài đặt", icon: Settings2 },
] as const;
const validEmployees = (value: unknown): value is Employee[] =>
  Array.isArray(value) &&
  value.every(
    (v) =>
      v &&
      ["id", "name", "department", "job", "joined", "birth", "source"].every(
        (k) => typeof v[k] === "string",
      ) &&
      ["active", "incoming", "cancelled"].includes(v.status) &&
      [v.expectedDate, v.adjustedExpectedDate, v.actualStartDate].every(
        (d) => d === undefined || validDay(d),
      ),
  );
const validTasks = (value: unknown): value is Task[] =>
  Array.isArray(value) &&
  value.every(
    (v) =>
      v &&
      [
        "id",
        "zh",
        "vi",
        "owner",
        "type",
        "due",
        "detailZh",
        "detailVi",
        "nextZh",
        "nextVi",
      ].every((k) => typeof v[k] === "string") &&
      ["approval", "progress", "waiting", "done", "returned"].includes(
        v.status,
      ) &&
      Number.isInteger(v.version) &&
      Array.isArray(v.history) &&
      v.history.every((h: unknown) => typeof h === "string"),
  );

export default function App() {
  const demoId = new URLSearchParams(location.search).get("demo");
  const isolated = !!demoId && /^[a-zA-Z0-9-]{1,40}$/.test(demoId);
  const [role, storeRole] = useStored<Role>(
    "workspace.role.v4",
    "manager",
    (v): v is Role => typeof v === "string" && v in roles,
  );
  const [lang, setLang] = useStored<Language>(
    "crossleaf.lang.v1",
    "zh",
    (v): v is Language => v === "zh" || v === "vi",
  );
  const [page, setPage] = useState<Page>(() =>
    navigation.some((n) => n.id === location.hash.slice(1))
      ? (location.hash.slice(1) as Page)
      : "home",
  );
  const pageMemory = useRef(new Map<string, unknown>()).current;
  const unsaved = useRef(new Set<string>());
  const scrollPositions = useRef(new Map<string, number>());
  const pageRef = useRef(page);
  const registerUnsaved = useCallback((id: string, dirty: boolean) => {
    if (dirty) unsaved.current.add(id);
    else unsaved.current.delete(id);
  }, []);
  const legacy = <T,>(
    key: string,
    fallback: T,
    validate: (v: unknown) => v is T,
  ) => {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(key) || "null");
      return validate(value) ? value : fallback;
    } catch {
      return fallback;
    }
  };
  const [flow, setFlow, flowReadFailed] = useStored(
    isolated ? `workspace.flow.b2.${demoId}` : "workspace.flow.b2",
    isolated
      ? createFlow()
      : createFlow(
          legacy("crossleaf.employees.v3", initialEmployees, validEmployees),
          legacy("crossleaf.tasks.v3", initialTasks, validTasks),
        ),
    (v): v is ReturnType<typeof createFlow> =>
      validFlow(v) && validEmployees(v.employees) && validTasks(v.tasks),
    [isolated ? `workspace.flow.v4.${demoId}` : "workspace.flow.v4"],
  );
  const flowRef = useRef(flow);
  flowRef.current = flow;
  const [focusedBatch, setFocusedBatch] = useState("");
  const [materialReviewTarget, setMaterialReviewTarget] =
    useState<MaterialReviewTarget>();
  const materialReviewRequest = useRef(0);
  const [knowledgeVersionTarget, setKnowledgeVersionTarget] =
    useState<KnowledgeVersionTarget>();
  const knowledgeVersionRequest = useRef(0);
  const [knowledgeSourceTarget, setKnowledgeSourceTarget] =
    useState<KnowledgeSourceTarget>();
  const knowledgeSourceRequest = useRef(0);
  const [rosterReviewTarget, setRosterReviewTarget] =
    useState<RosterReviewTarget>();
  const rosterReviewRequest = useRef(0);
  const employees =
    role === "employee"
      ? flow.employees.filter((e) => e.id === "VN-007")
      : flow.employees;
  const tasks = role === "employee" ? [] : flow.tasks;
  const setEmployees = (
    value: Employee[] | ((old: Employee[]) => Employee[]),
  ) =>
    setFlow((old) => ({
      ...old,
      employees: typeof value === "function" ? value(old.employees) : value,
    }));
  const setTasks = (value: Task[] | ((old: Task[]) => Task[])) =>
    setFlow((old) => ({
      ...old,
      tasks: typeof value === "function" ? value(old.tasks) : value,
    }));
  const transferred = flow.handover.stage === "confirmed";
  const [detail, setDetail] = useState<Detail>(null);
  const [importOpen, setImportOpenState] = useState(false),
    [assistantOpen, setAssistantOpen] = useState(false),
    [searchOpen, setSearchOpen] = useState(false),
    [menu, setMenu] = useState(false);
  const setImportOpen = (value: boolean) => {
    setRosterReviewTarget(undefined);
    setImportOpenState(value);
  };
  const [toast, setToast] = useState("");
  const [storageFailed, setStorageFailed] = useState(false);
  useEffect(() => {
    const fail = () => setStorageFailed(true);
    const recovered = () => setStorageFailed(false);
    window.addEventListener("crossleaf-storage-error", fail);
    window.addEventListener("crossleaf-storage-recovered", recovered);
    return () => {
      window.removeEventListener("crossleaf-storage-error", fail);
      window.removeEventListener("crossleaf-storage-recovered", recovered);
    };
  }, []);
  const t = (zh: string, vi: string) => (lang === "zh" ? zh : vi);
  const [identityOpen, setIdentityOpen] = useState(false);
  const canVisit = (next: Page) => canVisitPage(role, next);
  const safePage = canVisit(page) ? page : "home";
  const confirmLeave = () =>
    !unsaved.current.size ||
    window.confirm(
      t(
        "当前有未保存的编辑或尚未入库的名单。离开将丢失这些内容，确定放弃并离开？",
        "Có chỉnh sửa chưa lưu hoặc danh sách chưa nhập. Rời đi sẽ mất nội dung này. Bỏ thay đổi và rời đi?",
      ),
    );
  const setRole = (next: Role) => {
    if (next === role) {
      setIdentityOpen(false);
      return;
    }
    if (!confirmLeave()) return;
    if (!storeRole(next)) {
      setToast(
        t(
          "身份偏好保存失败，保持当前身份和输入，请检查存储后重试。",
          "Không lưu được tùy chọn vai trò; giữ vai trò và nội dung hiện tại, kiểm tra bộ nhớ rồi thử lại.",
        ),
      );
      return;
    }
    scrollPositions.current.set(`${role}:${pageRef.current}`, window.scrollY);
    pageRef.current = "home";
    pageMemory.clear();
    setFocusedBatch("");
    setMaterialReviewTarget(undefined);
    setKnowledgeVersionTarget(undefined);
    setKnowledgeSourceTarget(undefined);
    setIdentityOpen(false);
    setDetail(null);
    setImportOpen(false);
    setAssistantOpen(false);
    setSearchOpen(false);
    setMenu(false);
    setPage("home");
    location.hash = "home";
  };
  const act = (command: FlowCommand) => {
    try {
      if (flowReadFailed)
        throw new Error(
          t(
            "原记录读取失败，已阻止写入；原存储未覆盖",
            "Không đọc được dữ liệu gốc; đã chặn ghi, không ghi đè",
          ),
        );
      const next = runFlow(
        flowRef.current,
        role,
        command,
        new Date().toISOString(),
        command.type === "handoffRecruitment" ||
          (command.type === "commitImport" &&
            flowRef.current.imports?.find((d) => d.id === command.id)
              ?.recruitment)
          ? readRecruitmentSource(
              localStorage,
              new URLSearchParams(location.search).get("demo"),
            )
          : undefined,
      );
      if (!setFlow(next)) {
        setToast(
          t(
            "保存失败，未写入；请保留当前输入并检查浏览器存储",
            "Lưu thất bại, chưa ghi; giữ dữ liệu và kiểm tra bộ nhớ trình duyệt",
          ),
        );
        return false;
      }
      flowRef.current = next;
      setStorageFailed(false);
      setToast(t("记录已保存至当前浏览器", "Đã lưu trong trình duyệt này"));
      return true;
    } catch (error) {
      setToast(
        error instanceof Error
          ? error.message
          : t("操作未完成", "Chưa hoàn tất"),
      );
      return false;
    }
  };
  const navigate = (next: Page) => {
    if (!canVisit(next)) return;
    if (next !== pageRef.current && !confirmLeave()) return;
    setRosterReviewTarget(undefined);
    setMaterialReviewTarget(undefined);
    setKnowledgeVersionTarget(undefined);
    setKnowledgeSourceTarget(undefined);
    scrollPositions.current.set(`${role}:${pageRef.current}`, window.scrollY);
    pageRef.current = next;
    setPage(next);
    location.hash = next;
    setMenu(false);
    setDetail(null);
  };
  const openMaterialReview = (target: MaterialReviewDestination) =>
    requestMaterialReview(
      role,
      flowRef.current,
      target,
      flowReadFailed,
      confirmLeave,
      (destination) => {
        setRosterReviewTarget(undefined);
        setKnowledgeVersionTarget(undefined);
        setKnowledgeSourceTarget(undefined);
        const next: Page =
          destination.kind === "batch" ? "onboarding" : "people";
        scrollPositions.current.set(
          `${role}:${pageRef.current}`,
          window.scrollY,
        );
        pageRef.current = next;
        setPage(next);
        location.hash = next;
        setMenu(false);
        setMaterialReviewTarget({
          ...destination,
          request: ++materialReviewRequest.current,
        });
        if (destination.kind === "batch") {
          setFocusedBatch(destination.batchId);
          setDetail(null);
        } else {
          setDetail({ kind: "employee", id: destination.employeeId });
        }
      },
    );
  const navigateKnowledgeVersion = (id: string, sourceId?: string) => {
    setRosterReviewTarget(undefined);
    setKnowledgeSourceTarget(undefined);
    scrollPositions.current.set(`${role}:${pageRef.current}`, window.scrollY);
    pageRef.current = "knowledge";
    setPage("knowledge");
    location.hash = "knowledge";
    setMenu(false);
    setDetail(null);
    setMaterialReviewTarget(undefined);
    setKnowledgeVersionTarget({
      role,
      revisionId: id,
      request: ++knowledgeVersionRequest.current,
      ...(sourceId === undefined ? {} : { sourceId }),
    });
  };
  const openKnowledgeVersion = (revisionId: string) =>
    requestKnowledgeVersionNavigation(
      role,
      revisionId,
      flowReadFailed,
      confirmLeave,
      navigateKnowledgeVersion,
    );
  const openKnowledgeSourceVersion = (sourceId: string, revisionId: string) =>
    requestSourceVersionNavigation(
      role,
      sourceId,
      revisionId,
      flowReadFailed,
      confirmLeave,
      (source, id) => navigateKnowledgeVersion(id, source),
    );
  const openKnowledgeSource = (assetId: string) =>
    requestKnowledgeSourceNavigation(
      role,
      assetId,
      flowReadFailed,
      confirmLeave,
      (id) => {
        setRosterReviewTarget(undefined);
        scrollPositions.current.set(
          `${role}:${pageRef.current}`,
          window.scrollY,
        );
        pageRef.current = "files";
        setPage("files");
        location.hash = "files";
        setMenu(false);
        setDetail(null);
        setMaterialReviewTarget(undefined);
        setKnowledgeVersionTarget(undefined);
        setKnowledgeSourceTarget({
          role,
          assetId: id,
          request: ++knowledgeSourceRequest.current,
        });
      },
    );
  const openRosterReview = (id: string, version: number) =>
    requestRosterReview(
      role,
      flowRef.current.imports,
      flowReadFailed,
      id,
      version,
      confirmLeave,
      (record) => {
        setKnowledgeSourceTarget(undefined);
        setKnowledgeVersionTarget(undefined);
        setMaterialReviewTarget(undefined);
        setDetail(null);
        setRosterReviewTarget({
          role,
          ...record,
          request: ++rosterReviewRequest.current,
        });
        setImportOpenState(true);
      },
    );
  const openWorkbenchEntry = (entry: HomeEntry) => {
    const source = readQueueRecruitment(localStorage, demoId);
    const fresh = resolveHomeEntry(
      workspaceQueue(flowRef.current, role, source, flowReadFailed),
      entry,
    );
    if (!fresh) {
      setToast(
        t(
          "队列依据或责任已变化，请刷新工作台后重新选择；未跳转其他对象",
          "Căn cứ hoặc trách nhiệm đã đổi; làm mới bàn làm việc và chọn lại, không chuyển sang đối tượng khác",
        ),
      );
      return false;
    }
    const target = fresh.target;
    if (target.kind === "roster")
      return openRosterReview(target.id, target.version);
    if (!confirmLeave()) return false;
    const next: Page =
      target.kind === "batch"
        ? "onboarding"
        : target.kind === "handover"
          ? "handover"
          : target.kind === "recruitment"
            ? "recruitment"
            : target.id === "AD-018"
              ? "vendor"
              : "tasks";
    setRosterReviewTarget(undefined);
    setMaterialReviewTarget(undefined);
    setKnowledgeVersionTarget(undefined);
    setKnowledgeSourceTarget(undefined);
    scrollPositions.current.set(`${role}:${pageRef.current}`, window.scrollY);
    pageRef.current = next;
    setPage(next);
    location.hash = next;
    setMenu(false);
    setDetail(
      target.kind === "task" && target.id !== "AD-018"
        ? { kind: "task", id: target.id }
        : null,
    );
    if (target.kind === "batch") setFocusedBatch(target.id);
    if (target.kind === "recruitment") {
      pageMemory.set(`${role}:recruit-tab`, target.tab);
      pageMemory.set(`${role}:recruit-job`, target.job);
      pageMemory.set(`${role}:recruit-actor`, target.actor);
      if (target.candidate)
        pageMemory.set(`${role}:recruit-candidate`, target.candidate);
    }
    return true;
  };
  useLayoutEffect(() => {
    window.scrollTo(0, scrollPositions.current.get(`${role}:${safePage}`) || 0);
  }, [safePage, role]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!unsaved.current.size) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "vi";
    document.title = t(
      "Ebox · 中越行政人事工作台",
      "Ebox · Hành chính & nhân sự song ngữ",
    );
  }, [lang]);
  useEffect(() => {
    const update = () => {
      const id = location.hash.slice(1);
      if (!navigation.some((n) => n.id === id) || id === pageRef.current)
        return;
      if (!confirmLeave()) {
        history.replaceState(null, "", `#${pageRef.current}`);
        return;
      }
      scrollPositions.current.set(`${role}:${pageRef.current}`, window.scrollY);
      pageRef.current = id as Page;
      setRosterReviewTarget(undefined);
      setMaterialReviewTarget(undefined);
      setKnowledgeVersionTarget(undefined);
      setKnowledgeSourceTarget(undefined);
      setDetail(null);
      setPage(id as Page);
    };
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, [role, lang]);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(""), 4500);
    return () => clearTimeout(id);
  }, [toast]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenu(false);
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        if (
          role !== "employee" &&
          !identityOpen &&
          !detail &&
          !importOpen &&
          !assistantOpen
        ) {
          setMenu(false);
          setSearchOpen((v) => !v);
        }
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [detail, importOpen, assistantOpen, identityOpen, role]);
  const context = {
    pageMemory,
    registerUnsaved,
    confirmLeave,
    role,
    setRole,
    flow,
    flowReadFailed,
    act,
    focusedBatch,
    setFocusedBatch,
    resetWorkspace: () => {
      setFlow(createFlow());
    },
    lang,
    setLanguage: setLang,
    t,
    page: safePage,
    navigate,
    openKnowledgeVersion,
    openKnowledgeSourceVersion,
    knowledgeVersionTarget,
    openKnowledgeSource,
    knowledgeSourceTarget,
    openRosterReview,
    openWorkbenchEntry,
    rosterReviewTarget,
    openMaterialReview,
    materialReviewTarget,
    employees,
    setEmployees,
    tasks,
    setTasks,
    detail,
    setDetail,
    setImportOpen,
    setAssistantOpen,
    notify: setToast,
  };
  const View = {
    recruitment: Recruitment,
    home: role === "employee" ? EmployeeHome : RoleHome,
    people: People,
    onboarding: Onboarding,
    vendor: VendorCase,
    tasks: Tasks,
    files: Files,
    knowledge: KnowledgePage,
    handover: HandoverDesk,
    regulations: Regulations,
    settings: Settings,
  }[safePage];
  return (
    <WorkspaceContext.Provider value={context}>
      <KnowledgeProvider>
        <EmployeeServicesProvider>
          <div className="app-shell">
            {menu && (
              <button
                className="sidebar-shade"
                aria-label={t("关闭导航", "Đóng điều hướng")}
                onClick={() => setMenu(false)}
              />
            )}
            <aside
              id="workspace-navigation"
              className={`sidebar ${menu ? "open" : ""}`}
            >
              <button className="brand" onClick={() => navigate("home")}>
                <span className="brand-mark">E</span>
                <span>
                  <strong>Ebox</strong>
                  <small>{t("行政人事协作", "Hành chính & nhân sự")}</small>
                </span>
              </button>
              <div className="workspace-switch">
                <span className="factory-logo">
                  {safePage === "recruitment"
                    ? "B"
                    : flow.imports?.some((d) => d.recruitment)
                      ? "E"
                      : "M"}
                </span>
                <div>
                  <strong>
                    {safePage === "recruitment"
                      ? "BGOne · Bắc Ninh"
                      : flow.imports?.some((d) => d.recruitment)
                        ? t(
                            "BGOne / 明远 · 演练记录",
                            "BGOne / Minh Viễn · Diễn tập",
                          )
                        : t("明远制造 · 越南工厂", "Minh Viễn · Nhà máy VN")}
                  </strong>
                  <small>
                    {safePage !== "recruitment" &&
                    flow.imports?.some((d) => d.recruitment)
                      ? t(
                          "共享演练空间 · 非多公司授权",
                          "Diễn tập chung · Chưa phân quyền đa công ty",
                        )
                      : t("示例工作区", "Không gian minh họa")}
                  </small>
                </div>
              </div>
              <nav aria-label={t("主导航", "Điều hướng chính")}>
                {navigationGroups.map((group) => {
                  const items = group.pages
                    .map((id) => navigation.find((item) => item.id === id)!)
                    .filter((item) => canVisit(item.id));
                  if (!items.length) return null;
                  return (
                    <div className="nav-group" key={group.id}>
                      <div className="nav-label">{t(group.zh, group.vi)}</div>
                      {items.map((item) => (
                        <button
                          key={item.id}
                          className={`nav-item ${safePage === item.id ? "active" : ""} ${"child" in item ? "nav-child" : ""} ${item.id === "settings" ? "nav-settings" : ""}`}
                          aria-current={
                            safePage === item.id ? "page" : undefined
                          }
                          onClick={() => navigate(item.id)}
                        >
                          <item.icon size={18} />
                          <span>{t(item.zh, item.vi)}</span>
                          {item.id === "tasks" && (
                            <span className="nav-count">
                              {
                                tasks.filter((x) => x.status === "approval")
                                  .length
                              }
                            </span>
                          )}
                          {item.id === "handover" && !transferred && (
                            <i className="nav-dot" />
                          )}
                        </button>
                      ))}
                    </div>
                  );
                })}
              </nav>
              <div className="sidebar-bottom">
                <div className="workspace-note">
                  <Globe2 size={18} />
                  <span>
                    {t("跨语言，不跨权限", "Khác ngôn ngữ, cùng phân quyền")}
                    <small>{t("中文 · Tiếng Việt", "Tiếng Việt · 中文")}</small>
                  </span>
                </div>
                <button
                  className="profile"
                  onClick={() => setIdentityOpen(true)}
                >
                  <span className="avatar dark">
                    {roles[role].name.slice(0, 2)}
                  </span>
                  <span>
                    <strong>{roles[role].name}</strong>
                    <small>{t(roles[role].zh, roles[role].vi)}</small>
                  </span>
                  <Settings2 size={16} />
                </button>
              </div>
            </aside>
            <div className="workspace-main">
              <header className="topbar">
                <div className="breadcrumbs">
                  <button
                    className="icon-button mobile-menu"
                    aria-expanded={menu}
                    aria-controls="workspace-navigation"
                    onClick={() => setMenu(true)}
                    aria-label={t("打开导航", "Mở điều hướng")}
                  >
                    <Menu size={20} />
                  </button>
                  <span className="mobile-brand">Ebox</span>
                  <span>{t("工作空间", "Không gian")}</span>
                  <span className="breadcrumb-slash">/</span>
                  <strong>
                    {t(
                      navigation.find((n) => n.id === safePage)!.zh,
                      navigation.find((n) => n.id === safePage)!.vi,
                    )}
                  </strong>
                </div>
                <div className="topbar-actions">
                  {role !== "employee" && (
                    <button
                      className="icon-button mobile-assistant"
                      aria-label={t("问双语助手", "Hỏi trợ lý song ngữ")}
                      onClick={() => setAssistantOpen(true)}
                    >
                      <Sparkles size={18} />
                    </button>
                  )}
                  {role !== "employee" && (
                    <button
                      className="global-search"
                      aria-label={t("搜索工作空间", "Tìm kiếm không gian")}
                      onClick={() => setSearchOpen(true)}
                    >
                      <Search size={15} />
                      <span>
                        {t(
                          "搜索人员、事项、资料…",
                          "Tìm nhân viên, công việc…",
                        )}
                      </span>
                      <kbd>⌘ K</kbd>
                    </button>
                  )}
                  <button
                    className="language-button"
                    onClick={() => setLang(lang === "zh" ? "vi" : "zh")}
                    aria-label={t("切换为越南语", "Chuyển sang tiếng Trung")}
                  >
                    <Globe2 size={15} />
                    {lang === "zh" ? "中文" : "Tiếng Việt"}
                    <ChevronDown size={12} />
                  </button>
                  <button
                    className="identity-button"
                    onClick={() => setIdentityOpen(true)}
                    aria-haspopup="dialog"
                    aria-expanded={identityOpen}
                  >
                    <span className="avatar">
                      {roles[role].name.slice(0, 1)}
                    </span>
                    <span>
                      <strong>{roles[role].name}</strong>
                      <small>{t(roles[role].zh, roles[role].vi)}</small>
                    </span>
                    <ChevronDown size={13} />
                  </button>
                </div>
              </header>
              <div className="scope-strip">
                <span>{t(...roleScope[role])}</span>
                <button
                  className="text-link"
                  onClick={() => setIdentityOpen(true)}
                >
                  {t("身份与能力", "Vai trò & khả năng")}
                </button>
              </div>
              {storageFailed && (
                <div className="storage-warning" role="alert">
                  {t(
                    "浏览器保存失败：本次操作未写入，也未报告成功。请保留未提交输入，检查存储后重试；不要清空原数据。",
                    "Lưu thất bại: thao tác chưa ghi, không báo thành công. Giữ nội dung chưa gửi, kiểm tra bộ nhớ rồi thử lại; không xóa dữ liệu gốc.",
                  )}
                </div>
              )}
              <main className="page-content" key={`${safePage}-${role}`}>
                {flowReadFailed ? (
                  <div className="error-banner" role="alert">
                    {t(
                      "原本地记录无法通过校验，已停止展示业务和写入，未覆盖原存储。请保留此浏览器数据并联系维护者恢复；不要重置。",
                      "Dữ liệu cục bộ không hợp lệ; dừng hiển thị và ghi, không ghi đè. Giữ dữ liệu trình duyệt, liên hệ người bảo trì để khôi phục; không đặt lại.",
                    )}
                  </div>
                ) : (
                  <View />
                )}
              </main>
              <footer className="workspace-footer">
                <span>
                  <i />
                  {t(
                    "交互原型 · 全部为演示数据，仅保存在本浏览器",
                    "Nguyên mẫu · Dữ liệu minh họa chỉ lưu trong trình duyệt này",
                  )}
                </span>
                <span>Ebox · {t("界面统一 V1", "Giao diện V1")}</span>
              </footer>
            </div>
            {role !== "employee" && (
              <button
                className="assistant-fab"
                onClick={() => setAssistantOpen(true)}
              >
                <Sparkles size={18} />
                <span>{t("上下文助手", "Trợ lý ngữ cảnh")}</span>
              </button>
            )}
            <nav className="bottom-nav">
              {[
                {
                  id: "home",
                  icon: LayoutDashboard,
                  zh: "待我处理",
                  vi: "Cần xử lý",
                },
                ...(role === "employee"
                  ? [
                      {
                        id: "knowledge",
                        icon: BookOpen,
                        zh: "新人指引",
                        vi: "Hướng dẫn",
                      },
                    ]
                  : [
                      {
                        id: "people",
                        icon: Users,
                        zh: "人员",
                        vi: "Nhân viên",
                      },
                      {
                        id: "tasks",
                        icon: Workflow,
                        zh: "事项",
                        vi: "Công việc",
                      },
                    ]),
                { id: "menu", icon: Menu, zh: "我的 / 更多", vi: "Tôi / Thêm" },
              ].map((item) => (
                <button
                  key={item.id}
                  className={page === item.id ? "active" : ""}
                  onClick={() =>
                    item.id === "assistant"
                      ? setAssistantOpen(true)
                      : item.id === "menu"
                        ? setMenu(true)
                        : navigate(item.id as Page)
                  }
                >
                  <item.icon size={20} />
                  <span>{t(item.zh, item.vi)}</span>
                </button>
              ))}
            </nav>
            {detail && role !== "employee" && (
              <DetailPanel
                close={() => {
                  if (
                    (detail.kind === "task" ||
                      (role === "hr" && detail.kind === "employee")) &&
                    !confirmLeave()
                  )
                    return;
                  setMaterialReviewTarget(undefined);
                  setDetail(null);
                }}
              />
            )}
            {importOpen && role === "hr" && (
              <ImportWizard close={() => setImportOpen(false)} />
            )}
            {searchOpen && role !== "employee" && (
              <SearchDialog close={() => setSearchOpen(false)} />
            )}
            {assistantOpen && role !== "employee" && (
              <Assistant close={() => setAssistantOpen(false)} />
            )}
            {identityOpen && (
              <Modal
                title={t("当前身份与个人偏好", "Vai trò & tùy chọn cá nhân")}
                close={() => setIdentityOpen(false)}
                className="identity-modal"
              >
                <div className="detail-body">
                  <p className="muted small">
                    {t(
                      "切换体验身份，在同一浏览器串行办理。不是登录或自行授权；HR 与行政尚未拆权，六角色授权属于后续批次。",
                      "Đổi vai trò trải nghiệm, xử lý lần lượt trong cùng trình duyệt. Không phải đăng nhập hay tự cấp quyền; HR / hành chính chưa tách quyền. Mô hình sáu vai trò thuộc đợt sau.",
                    )}
                  </p>
                  <div
                    className="identity-options"
                    aria-label={t("四个体验身份", "Bốn vai trò trải nghiệm")}
                  >
                    {Object.entries(roles).map(([id, r]) => (
                      <button
                        key={id}
                        className={`identity-option ${role === id ? "selected" : ""}`}
                        aria-pressed={role === id}
                        onClick={() => setRole(id as Role)}
                      >
                        <span className="avatar">{r.name.slice(0, 1)}</span>
                        <span>
                          <strong>
                            {r.name} · {t(r.zh, r.vi)}
                          </strong>
                          <small>{t(...roleScope[id as Role])}</small>
                        </span>
                        {role === id && <Check size={17} />}
                      </button>
                    ))}
                  </div>
                  <div className="setting-line">
                    <span>{t("个人语言", "Ngôn ngữ cá nhân")}</span>
                    <button
                      className="button"
                      onClick={() => setLang(lang === "zh" ? "vi" : "zh")}
                    >
                      {lang === "zh"
                        ? "中文 → Tiếng Việt"
                        : "Tiếng Việt → 中文"}
                    </button>
                  </div>
                  <p className="inline-disclaimer">
                    {t(
                      "切身份保留当前语言，检查未保存输入并清理上一身份上下文。界面切语言不翻译自由文本，也不改变业务权限。",
                      "Đổi vai trò giữ ngôn ngữ, kiểm tra nội dung chưa lưu và xóa ngữ cảnh vai trò trước. Đổi ngôn ngữ không dịch văn bản tự do hay thay quyền.",
                    )}
                  </p>
                  <details className="capability-note">
                    <summary>
                      {t("版本、数据与 AI 能力", "Phiên bản, dữ liệu & AI")}
                    </summary>
                    <p>
                      {t(
                        "Ebox 界面统一 V1 · B2 / R1 / 知识 K1 / 材料 K2 · 包版本 0.4.0。仅本浏览器合成记录。K1 读取文本与 CSV、人工复核发布；K2 核对已有员工、规则提取字段、人工归档，不改员工事实或材料门槛。HR 可指定本次合成直属范围，刷新失效；无持久化组织关系，四体验身份不是正式授权。未接后台、真实模型与账号、OCR、自动翻译、外部发送或付款。勿输入真实个人资料。",
                        "Ebox V1 · B2 / R1 / Tri thức K1 / Hồ sơ K2 · Gói 0.4.0. Dữ liệu tổng hợp trong trình duyệt. K1 đọc văn bản và CSV, duyệt thủ công; K2 đối chiếu nhân viên, trích trường theo quy tắc, lưu thủ công, không đổi sự thật hay điều kiện B2. HR chọn cấp dưới tổng hợp trong phiên, tải lại sẽ mất; chưa có tổ chức bền vững, bốn vai trò không phải cấp quyền thật. Chưa có máy chủ, AI hay tài khoản thật, OCR, dịch tự động, gửi ngoài hoặc thanh toán. Không nhập dữ liệu cá nhân thật.",
                      )}
                    </p>
                  </details>
                </div>
              </Modal>
            )}
            {toast && (
              <div className="toast" role="status">
                {toast}
                <button
                  onClick={() => setToast("")}
                  aria-label={t("关闭", "Đóng")}
                >
                  <X size={15} />
                </button>
              </div>
            )}
          </div>
        </EmployeeServicesProvider>
      </KnowledgeProvider>
    </WorkspaceContext.Provider>
  );
}

function EmployeeHome() {
  return (
    <>
      <StarterGuide />
      <EmployeeMaterialsPanel self />
    </>
  );
}

function KnowledgePage() {
  const { role, t } = useWorkspace();
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">COMPANY & GUIDANCE</span>
          <h1>{t("公司与岗位", "Công ty & vị trí")}</h1>
          <p>
            {t(
              "阅读适用的已发布知识；原公司与新人指引继续保留。",
              "Đọc tri thức đã đăng phù hợp; giữ hướng dẫn công ty và người mới.",
            )}
          </p>
        </div>
      </div>
      <KnowledgeLibrary key={role} />
      <details className="k-legacy">
        <summary>
          {t(
            "原公司、岗位与新人指引（示例目录保留）",
            "Hướng dẫn công ty, vị trí & người mới (giữ danh mục mẫu)",
          )}
        </summary>
        {role === "employee" ? <StarterGuide /> : <Knowledge />}
      </details>
    </>
  );
}

function DetailPanel({ close }: { close: () => void }) {
  const access = useEmployeeAccess();
  const { detail, tasks, t, lang, role, flow, act, notify, navigate } =
    useWorkspace();
  const [reason, setReason] = useState("");
  const [returning, setReturning] = useState(false);
  useUnsavedChanges(returning && !!reason.trim());
  const [openedVersion] = useState(
    detail?.kind === "task"
      ? tasks.find((x) => x.id === detail.id)?.version
      : undefined,
  );
  if (!detail) return null;
  const employee =
    detail.kind === "employee"
      ? access?.read("detail", detail.id)[0]
      : undefined;
  const task =
    detail.kind === "task" ? tasks.find((x) => x.id === detail.id) : undefined;
  const doc =
    detail.kind === "document"
      ? documents.find((x) => x.id === detail.id)
      : undefined;
  const title =
    employee?.name ||
    (task
      ? t(task.zh, task.vi)
      : doc
        ? t(doc.zh, doc.vi)
        : t("记录不存在", "Không tìm thấy"));
  const approve = (returned: boolean) => {
    if (!task) return;
    if (task.version !== openedVersion) {
      notify(
        t(
          "内容版本已变化，请关闭后重新核对",
          "Phiên bản đã thay đổi. Vui lòng mở lại để kiểm tra",
        ),
      );
      return;
    }
    if (returned && !reason.trim()) return;
    if (
      !act({
        type: "decide",
        taskId: task.id,
        version: openedVersion!,
        returned,
        reason,
      })
    )
      return;
    notify(
      t(
        "审批已记录；未执行外部操作",
        "Đã lưu phê duyệt; không thực hiện thao tác ngoài",
      ),
    );
    setReturning(false);
  };
  return (
    <Modal title={title} close={close}>
      <div className="detail-body">
        {employee && (
          <>
            <div className="identity">
              <span className="avatar large">
                {employee.name.split(" ").slice(-1)[0].slice(0, 2)}
              </span>
              <div>
                <Status status={employee.status} />
                <p>
                  {employee.id} ·{" "}
                  {t(
                    departments[employee.department]?.[0] ||
                      employee.department,
                    departments[employee.department]?.[1] ||
                      employee.department,
                  )}
                </p>
              </div>
            </div>
            <div className="detail-grid">
              {[
                [
                  t("岗位", "Chức danh"),
                  t(
                    jobs[employee.job]?.[0] || employee.job,
                    jobs[employee.job]?.[1] || employee.job,
                  ),
                ],
                ...(employee.birth === undefined
                  ? []
                  : [[t("出生日期", "Ngày sinh"), employee.birth]]),
                [
                  t("原预计日期", "Ngày dự kiến gốc"),
                  employee.dates.expected || t("待复核", "Cần kiểm tra"),
                ],
                [
                  t("调整预计日期", "Ngày dự kiến mới"),
                  employee.dates.adjusted || "—",
                ],
                [
                  t("实际到岗日期", "Ngày nhận việc thực tế"),
                  employee.dates.actual || "—",
                ],
                ...(employee.dates.legacy
                  ? [
                      [
                        t("旧日期（含义待复核）", "Ngày cũ (cần xác minh)"),
                        employee.dates.legacy,
                      ],
                    ]
                  : []),
                [t("用工地点", "Địa điểm"), "Việt Nam"],
              ].map(([label, value]) => (
                <div key={label}>
                  <small>{label}</small>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>
            {employee.source !== undefined && (
              <div className="callout">
                <FileText size={18} />
                <div>
                  <strong>{t("原始资料来源", "Nguồn tài liệu gốc")}</strong>
                  <p>{employee.source}</p>
                  <small>
                    {t(
                      "姓名保留越语原值；未提供的证件和合同不会被自动补全。",
                      "Giữ nguyên tên tiếng Việt. Không tự bổ sung giấy tờ hay hợp đồng còn thiếu.",
                    )}
                  </small>
                </div>
              </div>
            )}
            <EmployeeMaterialsPanel employeeId={employee.id} />
            <button
              className="button"
              onClick={() => {
                const csv = access?.exportCsv(lang, [employee.id], "detail");
                if (csv) download(`${employee.id}.csv`, csv);
                else
                  notify(
                    t(
                      "当前无可导出的员工记录",
                      "Không có nhân viên được phép xuất",
                    ),
                  );
              }}
            >
              <ArrowDownToLine size={16} />
              {t("导出当前语言档案摘要", "Xuất tóm tắt theo ngôn ngữ hiện tại")}
            </button>
          </>
        )}
        {task && (
          <>
            <div className="detail-meta">
              <span className="mono">
                {task.id} · v{task.version}
              </span>
              <div className="status-pair">
                <Status status={task.status} />
                {task.approvalDecision && (
                  <Badge
                    tone={
                      task.approvalDecision === "approved" ? "green" : "red"
                    }
                  >
                    {task.approvalDecision === "approved"
                      ? t("审批已通过", "Đã phê duyệt")
                      : t("审批已退回", "Đã trả lại phê duyệt")}{" "}
                    · v{task.decisionVersion}
                  </Badge>
                )}
              </div>
            </div>
            <div className="next-action">
              <span className="eyebrow">{t("下一步", "BƯỚC TIẾP THEO")}</span>
              <h3>{t(task.nextZh, task.nextVi)}</h3>
            </div>
            <div className="detail-grid">
              <div>
                <small>{t("当前负责人", "Người phụ trách")}</small>
                <strong>{task.owner}</strong>
              </div>
              <div>
                <small>{t("截止日期 · 越南时间", "Hạn · Giờ Việt Nam")}</small>
                <strong>{task.due}</strong>
              </div>
            </div>
            <h3>{t("业务说明", "Mô tả công việc")}</h3>
            <p className="reading-text">{t(task.detailZh, task.detailVi)}</p>
            <TaskKnowledge taskId={task.id} />
            {task.admin && <AdminActions key={task.id} task={task} />}
            {(flow.batches.some((b) => b.taskId === task.id) ||
              ["AD-018", "AD-021"].includes(task.id)) && (
              <button
                className="button primary"
                onClick={() =>
                  navigate(
                    task.id === "AD-018"
                      ? "vendor"
                      : task.id === "AD-021"
                        ? "handover"
                        : "onboarding",
                  )
                }
              >
                {t("进入原业务办理页", "Mở trang xử lý việc gốc")}
                <ArrowRight size={16} />
              </button>
            )}
            <div className="source-box">
              <FileText size={18} />
              <div>
                <strong>
                  {t("关联依据 · 演示记录", "Căn cứ liên quan · Bản ghi demo")}
                </strong>
                <small>
                  {task.id === "HR-026"
                    ? t(
                        "2 名预计入职员工；状态未转为在职",
                        "2 nhân viên dự kiến; chưa chuyển sang đang làm việc",
                      )
                    : t("当前事项内容 v", "Nội dung công việc v") +
                      task.version}
                </small>
              </div>
            </div>
            <h3>{t("处理记录", "Lịch sử xử lý")}</h3>
            <div className="timeline-entry">
              <i />
              <div>
                <strong>{t("已创建事项", "Đã tạo công việc")}</strong>
                <p>
                  {task.admin
                    ? t(
                        "本地合成申请；创建依据见下方原记录",
                        "Đề nghị mẫu cục bộ; xem bản ghi tạo bên dưới",
                      )
                    : t("演示记录 · 2026/11/30", "Bản ghi demo · 30/11/2026")}
                </p>
              </div>
            </div>
            {task.history.map((h, i) => (
              <div className="timeline-entry" key={i}>
                <i />
                <div>
                  <strong>{h}</strong>
                </div>
              </div>
            ))}
            {returning && (
              <label className="form-field">
                {t("退回原因（必填）", "Lý do trả lại (bắt buộc)")}
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={t(
                    "请说明需要补充什么",
                    "Nêu rõ thông tin cần bổ sung",
                  )}
                />
              </label>
            )}
            {task.status === "approval" &&
              role === "manager" &&
              !flow.batches.some((b) => b.taskId === task.id) && (
                <div className="modal-actions sticky-actions">
                  {returning ? (
                    <>
                      <button
                        className="button"
                        onClick={() => setReturning(false)}
                      >
                        {t("取消", "Hủy")}
                      </button>
                      <button
                        className="button primary"
                        disabled={!reason.trim()}
                        onClick={() => approve(true)}
                      >
                        {t("确认退回", "Xác nhận trả lại")}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        className="button"
                        onClick={() => setReturning(true)}
                      >
                        {t("退回补充", "Trả lại bổ sung")}
                      </button>
                      <button
                        className="button primary"
                        onClick={() => approve(false)}
                      >
                        <Check size={16} />
                        {t("确认当前版本", "Xác nhận phiên bản này")}
                      </button>
                    </>
                  )}
                </div>
              )}
          </>
        )}
        {doc && (
          <>
            <div className="detail-meta">
              <Badge tone="blue">Tiếng Việt → 中文</Badge>
              <Status status={doc.status} />
            </div>
            <p className="reading-text">
              {t(
                "此处为文件阅读交互示例。未接入真实文档翻译服务，以下为人工编写的双语样例，不是对上传附件的实时翻译。",
                "Đây là giao diện đọc tài liệu minh họa. Chưa kết nối dịch tài liệu. Nội dung song ngữ dưới đây được soạn sẵn, không phải bản dịch trực tiếp.",
              )}
            </p>
            <div className="bilingual-preview">
              <section>
                <span className="eyebrow">
                  TIẾNG VIỆT · {t("原文示例", "Mẫu gốc")}
                </span>
                <h3>{doc.vi}</h3>
                <p>
                  {doc.id === "handbook"
                    ? "Nhân viên mới tìm hiểu sản phẩm, các phòng ban và đầu mối hỗ trợ hành chính."
                    : doc.id === "vendor"
                      ? "Đã nhận biên bản dịch vụ. Chờ nhà cung cấp bổ sung hóa đơn."
                      : "Danh sách nhân viên bao gồm mã, họ tên, phòng ban và ngày nhận việc."}
                </p>
              </section>
              <section>
                <span className="eyebrow">
                  中文 · {t("参考内容", "Tham khảo")}
                </span>
                <h3>{doc.zh}</h3>
                <p>
                  {doc.id === "handbook"
                    ? "新员工了解公司产品、各部门职责和行政服务联系人。"
                    : doc.id === "vendor"
                      ? "已收到服务记录，待服务商补充发票。"
                      : "员工名单包含工号、姓名、部门和入职日期。"}
                </p>
              </section>
            </div>
            <button
              className="button"
              onClick={() => {
                close();
                navigate(
                  doc.category === "hr"
                    ? "people"
                    : doc.category === "knowledge"
                      ? "knowledge"
                      : "tasks",
                );
              }}
            >
              {t("查看关联业务", "Xem công việc liên quan")}
              <ArrowRight size={16} />
            </button>
          </>
        )}
      </div>
    </Modal>
  );
}

function SearchDialog({ close }: { close: () => void }) {
  const { tasks, t, setDetail, navigate } = useWorkspace();
  const employees = useEmployeeAccess()?.read("search") ?? [];
  const [query, setQuery] = useState("");
  const q = query.toLocaleLowerCase().trim();
  const results = [
    ...employees.map((e) => ({
      title: e.name,
      sub: `${e.id} · ${t("员工档案", "Hồ sơ nhân viên")}`,
      kind: "employee" as const,
      id: e.id,
    })),
    ...tasks.map((x) => ({
      title: t(x.zh, x.vi),
      sub: x.id,
      kind: "task" as const,
      id: x.id,
    })),
    ...documents.map((d) => ({
      title: t(d.zh, d.vi),
      sub: d.title,
      kind: "document" as const,
      id: d.id,
    })),
  ].filter((r) => !q || (r.title + r.sub).toLocaleLowerCase().includes(q));
  return (
    <Modal title={t("搜索工作空间", "Tìm kiếm không gian")} close={close}>
      <div className="search-dialog">
        <div className="search-field">
          <Search size={19} />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t(
              "搜索姓名、工号、事项或文件",
              "Tìm tên, mã, công việc hoặc tài liệu",
            )}
          />
        </div>
        <p className="muted small">
          {t(
            "仅搜索当前浏览器中的演示记录",
            "Chỉ tìm trong bản ghi demo của trình duyệt này",
          )}
        </p>
        <div className="search-results">
          {results.slice(0, 15).map((r) => (
            <button
              key={r.kind + r.id}
              onClick={() => {
                close();
                setDetail({ kind: r.kind, id: r.id });
              }}
            >
              <span className="task-symbol sage">
                {r.kind === "employee" ? (
                  <Users size={18} />
                ) : (
                  <FileText size={18} />
                )}
              </span>
              <div>
                <strong>{r.title}</strong>
                <small>{r.sub}</small>
              </div>
              <ArrowRight size={15} />
            </button>
          ))}
          {!results.length && (
            <p className="empty">
              {t(
                "没有匹配记录，可换一个关键词",
                "Không tìm thấy. Thử từ khóa khác.",
              )}
            </p>
          )}
        </div>
        <button
          className="text-link"
          onClick={() => {
            close();
            navigate("files");
          }}
        >
          {t("浏览文件中心", "Duyệt tài liệu")}
          <ArrowRight size={15} />
        </button>
      </div>
    </Modal>
  );
}

function Assistant({ close }: { close: () => void }) {
  const { t, lang, tasks, navigate, page } = useWorkspace();
  const access = useEmployeeAccess();
  const [query, setQuery] = useState("");
  const [answer, setAnswer] = useState("");
  const [source, setSource] = useState<Page>("people");
  useEffect(() => {
    setAnswer("");
  }, [access?.summaryVersion, lang]);
  const ask = (question: string) => {
    const employees = access?.read("summary") ?? [];
    setQuery(question);
    if (/入职|nhận việc|nhân viên|员工/.test(question)) {
      setAnswer(
        t(
          `当前获准查看的员工有 ${employees.length} 人，其中 ${employees.filter((e) => e.status === "incoming").length} 人待入职；不是全公司人数。预计入职不等于已到岗。仅本地受控记录，不是外部 HR 系统。`,
          `Có ${employees.length} nhân viên được phép xem, ${employees.filter((e) => e.status === "incoming").length} người dự kiến nhận việc; không phải tổng công ty. Dự kiến không có nghĩa đã đến. Chỉ bản ghi được phép cục bộ, không phải HR ngoài.`,
        ),
      );
      setSource("people");
    } else if (/交接|bàn giao/.test(question)) {
      setAnswer(
        t(
          "先阅读行政岗位手册，再核对未完成事项、周期工作和资料缺口。接收和主管确认后继续原业务，不会复制任务，也不会将业务自动办结。",
          "Đọc sổ tay hành chính, kiểm tra việc chưa xong, việc định kỳ và hồ sơ thiếu. Sau khi tiếp nhận và quản lý xác nhận, tiếp tục công việc gốc; không sao chép hay tự hoàn tất.",
        ),
      );
      setSource("handover");
    } else if (/待办|审批|công việc|phê duyệt/.test(question)) {
      setAnswer(
        t(
          `当前有 ${tasks.filter((x) => x.status === "approval").length} 项待审批。请进入事项查看具体内容及版本，再确认或退回；本助手不会自动替你审批。`,
          `Có ${tasks.filter((x) => x.status === "approval").length} công việc chờ phê duyệt. Mở công việc để kiểm tra nội dung và phiên bản trước khi xác nhận hoặc trả lại. Trợ lý không tự phê duyệt.`,
        ),
      );
      setSource("tasks");
    } else {
      setAnswer(
        t(
          "当前是规则驱动的交互演示，尚未连接真实大模型或企业知识库，不能回答这个问题。你可以查看相关资料，或尝试下方的示例问题。",
          "Đây là demo theo quy tắc, chưa kết nối mô hình AI hay kho tri thức doanh nghiệp. Chưa thể trả lời câu hỏi này. Hãy xem tài liệu hoặc thử câu hỏi mẫu.",
        ),
      );
      setSource("knowledge");
    }
  };
  return (
    <Modal title={t("上下文助手", "Trợ lý ngữ cảnh")} close={close}>
      <div className="assistant-content">
        <div className="assistant-intro">
          <span className="assistant-orb">
            <Sparkles size={26} />
          </span>
          <span className="eyebrow">CONTEXT, NOT GUESSWORK.</span>
          <h3>
            {t(
              "从你的业务出发，找到下一步。",
              "Từ công việc của bạn, tìm bước tiếp theo.",
            )}
          </h3>
          <p>
            {t(
              "当前范围：本浏览器业务记录 · 下方显示来源入口",
              "Phạm vi: bản ghi trong trình duyệt · Có liên kết nguồn bên dưới",
            )}
          </p>
          <Badge>
            {t("规则整理 · 未连接 AI 服务", "Theo quy tắc · Chưa kết nối AI")}
          </Badge>
        </div>
        <div className="prompt-list">
          {[
            [
              t(
                "待入职员工有多少？",
                "Có bao nhiêu nhân viên dự kiến nhận việc？",
              ),
              "people",
            ],
            [
              t("我有哪些待审批事项？", "Có công việc nào chờ phê duyệt？"),
              "tasks",
            ],
            [
              t(
                "新行政如何接手交接？",
                "Tiếp nhận bàn giao hành chính thế nào？",
              ),
              "handover",
            ],
          ].map(([label]) => (
            <button key={label} onClick={() => ask(label)}>
              {label}
              <ArrowUpRightIcon />
            </button>
          ))}
        </div>
        {answer && (
          <div className="assistant-answer" aria-live="polite">
            <span className="eyebrow">
              {t("规则整理结果", "KẾT QUẢ THEO QUY TẮC")}
            </span>
            <p>{answer}</p>
            <button
              className="source-citation"
              onClick={() => {
                close();
                navigate(source);
              }}
            >
              <FileText size={15} />
              {t(
                "依据：本地演示业务记录 · 查看",
                "Nguồn: Bản ghi demo cục bộ · Xem",
              )}
              <ArrowRight size={14} />
            </button>
          </div>
        )}
        <form
          className="assistant-input"
          onSubmit={(e) => {
            e.preventDefault();
            if (query.trim()) ask(query);
          }}
        >
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t(
              "用中文或越语提问…",
              "Đặt câu hỏi bằng tiếng Việt hoặc Trung…",
            )}
            aria-label={t("问题", "Câu hỏi")}
          />
          <button
            className="button primary icon-only"
            disabled={!query.trim()}
            aria-label={t("发送问题", "Gửi câu hỏi")}
          >
            <ArrowRight size={18} />
          </button>
        </form>
        <p className="inline-disclaimer">
          {t(
            "仅匹配员工 / 入职、交接、待办 / 审批等固定关键词，不支持任意语义分析；自由文本不自动翻译。",
            "Chỉ khớp từ khóa cố định về nhân viên / nhận việc, bàn giao, công việc / phê duyệt; không phân tích ngữ nghĩa tùy ý hay tự dịch văn bản.",
          )}
        </p>
        <small className="muted">
          {t(
            "演示不上传资料、不执行外部动作。当前页面：",
            "Demo không tải dữ liệu lên hoặc thực hiện hành động ngoài. Trang: ",
          )}
          {page}
        </small>
      </div>
    </Modal>
  );
}
function ArrowUpRightIcon() {
  return <ArrowRight size={15} className="diagonal-arrow" />;
}
