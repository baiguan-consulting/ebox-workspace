import { useState } from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  Check,
  CheckCheck,
  ChevronRight,
  CircleHelp,
  Clock3,
  Copy,
  FileCheck2,
  FileText,
  FolderOpen,
  Globe2,
  Handshake,
  LayoutGrid,
  List,
  Mail,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Users,
  Workflow,
} from "lucide-react";
import { useWorkspace } from "./context";
import { FileIntakeRouter } from "./FileIntakeRouter";
import {
  Badge,
  Empty,
  Modal,
  PageHeader,
  SectionTitle,
  Status,
  TaskRows,
  TextLink,
} from "./ui";
import { departments, documents, jobs, sampleCsv } from "./data";
import { download } from "./storage";
import { EmployeeDateView } from "./EmployeeDates";
import {
  EmployeeAccessSettings,
  useEmployeeAccess,
} from "./EmployeeAccessContext";
import { roles } from "./workflow";
import { roleScope } from "./workspaceNavigation";
import { AdminCreate } from "./AdminCase";
import { createDeferredFeature } from "./DeferredFeature";

const DeferredProfessional = createDeferredFeature<Record<string, never>>(() =>
  import("./ProfessionalService").then((module) => ({
    default: module.ProfessionalFoundation,
  })),
);
const DeferredTalent = createDeferredFeature<Record<string, never>>(() =>
  import("./TalentService").then((module) => ({
    default: module.TalentService,
  })),
);

export function People() {
  const { t, lang, setDetail, setImportOpen, role, navigate, notify } =
    useWorkspace();
  const access = useEmployeeAccess();
  const [talentOpen, setTalentOpen] = useState(false);
  const employees = access?.read("list") ?? [];
  const [query, setQuery] = useState(""),
    [status, setStatus] = useState("all"),
    [dept, setDept] = useState("all");
  const filtered = employees.filter(
    (e) =>
      (status === "all" || e.status === status) &&
      (dept === "all" || e.department === dept) &&
      `${e.name} ${e.id}`
        .toLocaleLowerCase()
        .includes(query.toLocaleLowerCase()),
  );
  const exportRows = () => {
    const csv = access?.exportCsv(
      lang,
      filtered.map((e) => e.id),
    );
    if (csv) download(t("中文员工名单.csv", "Danh_sach_nhan_vien.csv"), csv);
    else
      notify(t("当前无可导出的员工记录", "Không có nhân viên được phép xuất"));
  };
  return (
    <>
      <PageHeader
        eyebrow="PEOPLE & ONBOARDING"
        title={t("员工档案", "Hồ sơ nhân viên")}
        description={t(
          "仅显示当前获准的员工与字段，不代表全公司人数；原始值保留，界面翻译不改主档。",
          "Chỉ hiện nhân viên và trường được phép, không phải tổng công ty; giữ giá trị gốc, dịch giao diện không đổi bản chính.",
        )}
        actions={
          <>
            <button
              className="button"
              disabled={!filtered.length}
              onClick={exportRows}
            >
              <ArrowDownToLine size={16} />
              {t("导出当前视图", "Xuất chế độ xem")}
            </button>
            <button className="button" onClick={() => navigate("onboarding")}>
              {t("入职批次", "Đợt tiếp nhận")}
              <ArrowRight size={16} />
            </button>
            {role === "hr" && (
              <button
                className="button primary"
                onClick={() => setImportOpen(true)}
              >
                <Upload size={16} />
                {t("导入员工", "Nhập nhân viên")}
              </button>
            )}
          </>
        }
      />
      <section className="panel">
        <div className="view-tabs">
          {[
            ["all", t("全部人员", "Tất cả")],
            ["active", t("在职", "Đang làm việc")],
            ["incoming", t("待入职", "Dự kiến nhận việc")],
            ["cancelled", t("已取消入职", "Đã hủy nhận việc")],
          ].map(([id, label]) => (
            <button
              key={id}
              className={status === id ? "active" : ""}
              onClick={() => setStatus(id)}
            >
              {label}
              <span>
                {
                  employees.filter((e) => id === "all" || e.status === id)
                    .length
                }
              </span>
            </button>
          ))}
        </div>
        <div className="table-toolbar">
          <div className="search-field">
            <Search size={16} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("搜索姓名或工号", "Tìm tên hoặc mã nhân viên")}
              aria-label={t("搜索员工", "Tìm nhân viên")}
            />
          </div>
          <label className="filter-select">
            <SlidersHorizontal size={15} />
            <select
              value={dept}
              onChange={(e) => setDept(e.target.value)}
              aria-label={t("部门筛选", "Lọc phòng ban")}
            >
              <option value="all">{t("所有部门", "Tất cả phòng ban")}</option>
              {Object.entries(departments).map(([id, names]) => (
                <option key={id} value={id}>
                  {t(...names)}
                </option>
              ))}
            </select>
          </label>
          <span className="toolbar-meta">
            {t(`${filtered.length} 条记录`, `${filtered.length} bản ghi`)}
          </span>
        </div>
        <div className="table-scroll">
          <table className="data-table people-table">
            <thead>
              <tr>
                {[
                  t("员工", "Nhân viên"),
                  t("部门 / 岗位", "Phòng ban / Chức danh"),
                  t("预计 / 实际日期", "Ngày dự kiến / thực tế"),
                  t("状态", "Trạng thái"),
                  t("资料来源", "Nguồn"),
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((e, index) => (
                <tr key={e.id}>
                  <td>
                    <button
                      className="person-cell"
                      onClick={() => setDetail({ kind: "employee", id: e.id })}
                    >
                      <span className={`avatar color-${index % 4}`}>
                        {e.name.split(" ").slice(-1)[0].slice(0, 1)}
                      </span>
                      <span>
                        <strong>{e.name}</strong>
                        <small>
                          {e.id}
                          {e.recruitment ? " · BGOne" : ""}
                        </small>
                      </span>
                    </button>
                  </td>
                  <td>
                    <strong>
                      {t(
                        departments[e.department]?.[0] || e.department,
                        departments[e.department]?.[1] || e.department,
                      )}
                    </strong>
                    <small>
                      {t(jobs[e.job]?.[0] || e.job, jobs[e.job]?.[1] || e.job)}
                    </small>
                  </td>
                  <td className="mono">
                    <EmployeeDateView dates={e.dates} />
                  </td>
                  <td>
                    <Status status={e.status} />
                  </td>
                  <td>
                    <button
                      className="source-label"
                      onClick={() => setDetail({ kind: "employee", id: e.id })}
                    >
                      <FileText size={14} />
                      {t(
                        role === "hr" ? "查看来源" : "查看获准字段",
                        role === "hr" ? "Xem nguồn" : "Xem trường được phép",
                      )}
                      <ArrowUpRight size={12} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!filtered.length && (
          <Empty>
            {t("没有符合筛选条件的员工", "Không có nhân viên phù hợp")}
          </Empty>
        )}
        <div className="table-footer">
          <span>
            {t(
              "预计入职人员不会自动计为在职。",
              "Nhân viên dự kiến không tự tính là đang làm việc.",
            )}
          </span>
          <span>{t("本地演示名册", "Danh sách demo cục bộ")}</span>
        </div>
      </section>
      <div className="info-strip">
        <ShieldCheck size={19} />
        <p>
          {t(
            "界面翻译不修改原始身份信息。证件、合同等缺失资料不会由 AI 自动补猜。",
            "Dịch giao diện không thay đổi dữ liệu định danh gốc. AI không tự đoán giấy tờ hoặc hợp đồng còn thiếu.",
          )}
        </p>
      </div>
      {role !== "employee" && (
        <>
          <button
            className="button"
            aria-label="T1 open"
            onClick={() => setTalentOpen(true)}
          >
            {t(
              "人才人效 · 合成证据与行动",
              "Nhân tài và hiệu suất · Bằng chứng và hành động mô phỏng",
            )}
          </button>
          {talentOpen && (
            <DeferredTalent
              featureProps={{}}
              loading={
                <p role="status">
                  {t(
                    "正在加载人才人效界面，不执行提交。",
                    "Đang tải giao diện nhân tài, chưa gửi dữ liệu.",
                  )}
                </p>
              }
              failed={(retry) => (
                <div role="alert">
                  <p>
                    {t(
                      "人才人效界面未载入，没有提交或重置；可重试，仍失败时保存其他编辑后刷新，不清浏览器数据。",
                      "Chưa tải được giao diện; chưa gửi hay đặt lại. Thử lại, nếu vẫn lỗi hãy lưu chỉnh sửa khác rồi làm mới, không xóa dữ liệu trình duyệt.",
                    )}
                  </p>
                  <button className="button" onClick={retry}>
                    {t("重试加载", "Thử tải lại")}
                  </button>
                </div>
              )}
            />
          )}
        </>
      )}
    </>
  );
}

export function Tasks() {
  const { t, tasks, setDetail, role } = useWorkspace();
  const [filter, setFilter] = useState("all"),
    [layout, setLayout] = useState("list"),
    [creating, setCreating] = useState(false);
  const filtered = tasks.filter((x) => filter === "all" || x.status === filter);
  return (
    <>
      <PageHeader
        eyebrow="CASES & ACTIONS"
        title={t("行政事项", "Công việc hành chính")}
        description={t(
          "看清负责人、等待原因与办理依据，不让业务停在聊天记录里。",
          "Rõ người phụ trách, lý do chờ và căn cứ; không để công việc mắc kẹt trong tin nhắn.",
        )}
        actions={
          ["hr", "successor"].includes(role) ? (
            <button
              className="button primary"
              onClick={() => setCreating(true)}
            >
              <Plus size={17} />
              {t("新建事项", "Tạo công việc")}
            </button>
          ) : undefined
        }
      />
      <section className="panel">
        <div className="table-toolbar task-toolbar">
          <div className="segmented">
            {[
              ["all", t("全部事项", "Tất cả")],
              ["approval", t("待审批", "Chờ duyệt")],
              ["waiting", t("等待外部", "Chờ bên ngoài")],
              ["progress", t("办理中", "Đang xử lý")],
              ["done", t("已办结", "Đã hoàn tất")],
              ["returned", t("已退回", "Đã trả lại")],
            ].map(([id, label]) => (
              <button
                key={id}
                className={filter === id ? "active" : ""}
                onClick={() => setFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="layout-switch">
            <button
              className={layout === "list" ? "active" : ""}
              onClick={() => setLayout("list")}
              aria-label={t("列表视图", "Dạng danh sách")}
            >
              <List size={17} />
            </button>
            <button
              className={layout === "board" ? "active" : ""}
              onClick={() => setLayout("board")}
              aria-label={t("看板视图", "Dạng bảng")}
            >
              <LayoutGrid size={17} />
            </button>
          </div>
        </div>
        {layout === "list" ? (
          <div>
            {filtered.map((task) => (
              <button
                className="case-row"
                key={task.id}
                onClick={() => setDetail({ kind: "task", id: task.id })}
              >
                <span className="case-id mono">{task.id}</span>
                <div className="case-title">
                  <strong>{t(task.zh, task.vi)}</strong>
                  <small>
                    {t("下一步：", "Bước tiếp theo: ")}
                    {t(task.nextZh, task.nextVi)}
                  </small>
                </div>
                <Status status={task.status} />
                <span className="case-owner">{task.owner}</span>
                <span className="mono case-due">{task.due}</span>
                <ChevronRight size={16} />
              </button>
            ))}
            {!filtered.length && (
              <Empty>
                {t(
                  "此视图下暂无事项",
                  "Chưa có công việc trong chế độ xem này",
                )}
              </Empty>
            )}
          </div>
        ) : (
          <div className="kanban">
            {["approval", "progress", "waiting", "done", "returned"]
              .filter((s) => filter === "all" || filter === s)
              .map((s) => (
                <div className="kanban-column" key={s}>
                  <header>
                    <Status status={s} />
                    <span>{filtered.filter((x) => x.status === s).length}</span>
                  </header>
                  {filtered
                    .filter((x) => x.status === s)
                    .map((task) => (
                      <button
                        className="kanban-card"
                        key={task.id}
                        onClick={() => setDetail({ kind: "task", id: task.id })}
                      >
                        <small className="mono">{task.id}</small>
                        <strong>{t(task.zh, task.vi)}</strong>
                        <p>{t(task.nextZh, task.nextVi)}</p>
                        <footer>
                          <span>{task.owner}</span>
                          <span>{task.due.slice(5)}</span>
                        </footer>
                      </button>
                    ))}
                </div>
              ))}
          </div>
        )}
        <div className="table-footer">
          {t(
            "审批、业务办理和财务结果分别记录；看板不能拖动绕过确认。",
            "Phê duyệt, xử lý công việc và kết quả tài chính được ghi riêng; không kéo thả để bỏ qua xác nhận.",
          )}
        </div>
      </section>
      {creating && <AdminCreate close={() => setCreating(false)} />}
    </>
  );
}

export function Files() {
  const { t, setDetail } = useWorkspace();
  const [category, setCategory] = useState("all");
  return (
    <>
      <PageHeader
        eyebrow="DOCUMENTS & SOURCES"
        title={t("文件资料", "Tài liệu")}
        description={t(
          "按资料用途进入现有流程。上传不等于确认，读取不等于发布或归档。",
          "Chọn luồng theo mục đích tài liệu. Tải lên không phải xác nhận; đọc không phải đăng hay lưu hồ sơ.",
        )}
      />
      <FileIntakeRouter />
      <div className="document-summary">
        <div>
          <FolderOpen size={23} />
          <span>
            <strong>{documents.length}</strong>
            {t("份示例资料", "tài liệu mẫu")}
          </span>
        </div>
        <div>
          <FileCheck2 size={23} />
          <span>
            <strong>01</strong>
            {t("份已核对记录", "bản đã kiểm tra")}
          </span>
        </div>
        <p>
          {t(
            "下方仅保留原阅读样例，不是本次上传或归档清单；不提供实时翻译。已保存资料在各自流程查阅。",
            "Bên dưới chỉ là mẫu đọc cũ, không phải danh sách vừa tải lên hay lưu hồ sơ; không dịch trực tiếp. Xem tài liệu đã lưu trong từng luồng.",
          )}
        </p>
      </div>
      <section className="panel">
        <div className="view-tabs">
          {[
            ["all", t("全部资料", "Tất cả")],
            ["hr", t("人员资料", "Nhân sự")],
            ["admin", t("行政业务", "Hành chính")],
            ["knowledge", t("公司知识", "Tri thức")],
          ].map(([id, label]) => (
            <button
              key={id}
              onClick={() => setCategory(id)}
              className={category === id ? "active" : ""}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="file-grid">
          {documents
            .filter((d) => category === "all" || category === d.category)
            .map((doc) => (
              <button
                className="file-card"
                key={doc.id}
                onClick={() => setDetail({ kind: "document", id: doc.id })}
              >
                <div className="file-card-top">
                  <span
                    className={`file-icon ${doc.category === "hr" ? "sage" : "sand"}`}
                  >
                    <FileText size={28} />
                    <small>{doc.title.split(".").pop()?.toUpperCase()}</small>
                  </span>
                  <ArrowUpRight size={17} />
                </div>
                <h3>{t(doc.zh, doc.vi)}</h3>
                <p className="filename">{doc.title}</p>
                <Status status={doc.status} />
                <div className="file-card-bottom">
                  <span>Tiếng Việt → 中文</span>
                  <span>{doc.date.slice(5).replace("-", "/")}</span>
                </div>
              </button>
            ))}
        </div>
      </section>
    </>
  );
}

const knowledgeEntries = [
  {
    id: "company",
    zh: "认识公司",
    vi: "Về công ty",
    number: "01",
    icon: Globe2,
  },
  {
    id: "departments",
    zh: "部门与服务",
    vi: "Phòng ban & dịch vụ",
    number: "02",
    icon: Users,
  },
  {
    id: "newcomer",
    zh: "新人第一周",
    vi: "Tuần đầu nhận việc",
    number: "03",
    icon: CalendarDays,
  },
  {
    id: "admin",
    zh: "行政岗位手册",
    vi: "Sổ tay hành chính",
    number: "04",
    icon: BookOpen,
  },
  {
    id: "recruitment",
    zh: "招聘方式与渠道",
    vi: "Kênh tuyển dụng",
    number: "05",
    icon: Workflow,
  },
];
export function Knowledge() {
  const { t, navigate, setAssistantOpen } = useWorkspace();
  const [selected, setSelected] = useState("company"),
    [read, setRead] = useState<string[]>([]);
  const entry = knowledgeEntries.find((k) => k.id === selected)!;
  const content: Record<
    string,
    {
      intro: [string, string];
      sections: { title: [string, string]; body: [string, string] }[];
    }
  > = {
    company: {
      intro: [
        "先了解公司做什么，再了解你在其中的位置。以下为结构示例，实际交付时由客户提供并确认内容。",
        "Hiểu công ty làm gì, rồi hiểu vai trò của bạn. Đây là cấu trúc mẫu; khách hàng cung cấp và xác nhận nội dung thực tế.",
      ],
      sections: [
        {
          title: ["我们的业务", "Hoạt động của chúng ta"],
          body: [
            "明远制造是虚构的示例企业。此区域用于介绍客户的产品、生产流程、客户类型及工厂情况，不自动编造公司背景。",
            "Minh Viễn là doanh nghiệp giả định. Khu vực này giới thiệu sản phẩm, quy trình, khách hàng và nhà máy; không tự tạo thông tin doanh nghiệp.",
          ],
        },
        {
          title: ["从订单到交付", "Từ đơn hàng đến giao hàng"],
          body: [
            "订单确认 → 生产计划 → 原料与仓储 → 制造 → 品质检查 → 出货。正式流程需由企业负责人核对。",
            "Xác nhận đơn → Kế hoạch sản xuất → Vật tư & kho → Sản xuất → Kiểm tra chất lượng → Giao hàng. Người phụ trách xác nhận quy trình chính thức.",
          ],
        },
        {
          title: ["遇到问题找谁", "Liên hệ ai khi cần hỗ trợ"],
          body: [
            "人事资料、入职与制度：HR；行政服务与服务商：行政；生产安排：部门负责人。正式联系人由企业维护。",
            "Hồ sơ, nhận việc, nội quy: HR; dịch vụ và nhà cung cấp: hành chính; sản xuất: trưởng bộ phận. Doanh nghiệp duy trì đầu mối chính thức.",
          ],
        },
      ],
    },
    departments: {
      intro: [
        "知道每个部门负责什么，比记住组织架构更重要。",
        "Biết trách nhiệm từng phòng ban quan trọng hơn chỉ nhớ sơ đồ tổ chức.",
      ],
      sections: [
        {
          title: ["行政人事", "Hành chính nhân sự"],
          body: [
            "员工资料、入职协作、制度说明、行政服务与岗位交接。涉及财务、法律的专业决定仍交相应负责人。",
            "Hồ sơ, tiếp nhận, giải thích nội quy, dịch vụ và bàn giao. Quyết định tài chính, pháp lý thuộc người có trách nhiệm chuyên môn.",
          ],
        },
        {
          title: ["生产与品质", "Sản xuất & chất lượng"],
          body: [
            "生产负责人安排工作和现场培训；品质人员负责检验与质量反馈。安全培训不能由阅读本指南代替。",
            "Phụ trách sản xuất bố trí việc và đào tạo tại chỗ; bộ phận chất lượng kiểm tra và phản hồi. Đọc hướng dẫn không thay đào tạo an toàn.",
          ],
        },
      ],
    },
    newcomer: {
      intro: [
        "把第一周最需要的事情，整理成一份可以直接使用的路线图。",
        "Sắp xếp việc cần nhất trong tuần đầu thành lộ trình dễ sử dụng.",
      ],
      sections: [
        {
          title: ["到岗第一天", "Ngày đầu nhận việc"],
          body: [
            "向 HR 报到并核验材料；确认部门、岗位及直属负责人；了解工作地点和求助渠道。",
            "Báo cáo HR, xác minh hồ sơ; xác nhận phòng ban, vị trí, quản lý trực tiếp; tìm hiểu nơi làm và đầu mối hỗ trợ.",
          ],
        },
        {
          title: ["工作与安全准备", "Chuẩn bị công việc & an toàn"],
          body: [
            "按岗位完成必要的现场培训、安全说明及工具领取。培训完成情况由负责人员另行记录，不以已读代替。",
            "Hoàn thành đào tạo tại chỗ, hướng dẫn an toàn và nhận công cụ theo vị trí. Người phụ trách ghi nhận đào tạo riêng; đã đọc không thay hoàn thành.",
          ],
        },
        {
          title: ["需要帮助时", "Khi cần hỗ trợ"],
          body: [
            "先查看部门服务指引；未找到答案可向 HR 提问。个人敏感资料不在公共评论中发布。",
            "Xem hướng dẫn dịch vụ; hỏi HR nếu chưa rõ. Không đăng thông tin cá nhân nhạy cảm trong bình luận công khai.",
          ],
        },
      ],
    },
    admin: {
      intro: [
        "这不是岗位口号，而是接任者能照着继续办事的操作目录。",
        "Không phải khẩu hiệu; đây là mục lục thao tác để người tiếp nhận làm tiếp.",
      ],
      sections: [
        {
          title: ["每天先看什么", "Kiểm tra gì mỗi ngày"],
          body: [
            "打开事项查看待办、等待外部与到期工作；对每个事项保留负责人、下一步、期限和材料。",
            "Mở công việc để xem việc cần làm, chờ bên ngoài và đến hạn; giữ rõ người phụ trách, bước tiếp theo, hạn và hồ sơ.",
          ],
        },
        {
          title: ["每月固定工作", "Công việc định kỳ"],
          body: [
            "服务商对账、材料归档及台账核对等按客户实际模板生成。每期留独立记录，不覆盖上期结果。",
            "Tạo đối soát, lưu hồ sơ và kiểm tra sổ theo mẫu khách hàng. Mỗi kỳ có bản ghi riêng, không ghi đè kỳ trước.",
          ],
        },
        {
          title: ["离岗如何交接", "Bàn giao khi rời vị trí"],
          body: [
            "汇总原事项与周期模板，核对资料缺口，接任人接收、主管确认。密码和密钥不写入岗位手册。",
            "Tổng hợp công việc và mẫu định kỳ, kiểm tra hồ sơ thiếu, người mới tiếp nhận và quản lý xác nhận. Không ghi mật khẩu hay khóa vào sổ tay.",
          ],
        },
      ],
    },
    recruitment: {
      intro: [
        "把企业真正使用过的渠道和操作方法留下来，而不是由 AI 虚构招聘效果。",
        "Lưu kênh và cách làm thực tế, không để AI tạo kết quả tuyển dụng giả.",
      ],
      sections: [
        {
          title: ["可维护的渠道资料", "Thông tin kênh có thể duy trì"],
          body: [
            "渠道名称、适用岗位、联系人、费用约定、操作步骤、历史招聘记录和注意事项。此原型尚未接通任何招聘平台。",
            "Tên kênh, vị trí phù hợp, liên hệ, thỏa thuận phí, bước thao tác, lịch sử và lưu ý. Nguyên mẫu chưa kết nối nền tảng tuyển dụng.",
          ],
        },
        {
          title: ["从需求到到岗", "Từ nhu cầu đến nhận việc"],
          body: [
            "负责人确认需求 → HR 选择渠道 → 跟进候选人 → 确认预计到岗 → 创建准备事项 → 核实实际到岗。",
            "Xác nhận nhu cầu → HR chọn kênh → Theo dõi ứng viên → Xác nhận dự kiến → Tạo việc chuẩn bị → Xác minh nhận việc thực tế.",
          ],
        },
      ],
    },
  };
  return (
    <>
      <PageHeader
        eyebrow="COMPANY & PLAYBOOKS"
        title={t("公司与岗位", "Công ty & vị trí")}
        description={t(
          "新人知道从哪开始，接任者知道怎么继续。不是只存文件，而是清晰的办事指引。",
          "Người mới biết bắt đầu, người tiếp nhận biết tiếp tục. Không chỉ lưu tệp, mà là hướng dẫn rõ ràng.",
        )}
      />
      <div className="knowledge-layout">
        <aside className="panel knowledge-nav">
          <span className="eyebrow">{t("从这里开始", "BẮT ĐẦU TỪ ĐÂY")}</span>
          {knowledgeEntries.map((e) => (
            <button
              className={selected === e.id ? "active" : ""}
              key={e.id}
              onClick={() => setSelected(e.id)}
            >
              <e.icon size={17} />
              <span>{t(e.zh, e.vi)}</span>
              {read.includes(e.id) && <Check size={14} />}
            </button>
          ))}
          <div className="knowledge-help">
            <CircleHelp size={20} />
            <p>{t("不知道去哪里找？", "Chưa biết tìm ở đâu?")}</p>
            <button
              className="text-link"
              onClick={() => setAssistantOpen(true)}
            >
              {t("问双语助手", "Hỏi trợ lý song ngữ")}
              <ArrowRight size={14} />
            </button>
          </div>
        </aside>
        <article className="panel knowledge-article" key={selected}>
          <div className="article-meta">
            <Badge tone="amber">
              {t("示例内容 · 非正式制度", "Nội dung mẫu · Không phải nội quy")}
            </Badge>
            <span>{t("版本 1.0", "Phiên bản 1.0")}</span>
          </div>
          <span className="article-number">PLAYBOOK / {entry.number}</span>
          <h2>{t(entry.zh, entry.vi)}</h2>
          <p className="article-intro">{t(...content[selected].intro)}</p>
          {content[selected].sections.map((section, i) => (
            <section key={i}>
              <h3>
                <span>{String(i + 1).padStart(2, "0")}</span>
                {t(...section.title)}
              </h3>
              <p>{t(...section.body)}</p>
            </section>
          ))}
          <div className="article-bottom">
            <small>
              {t(
                "维护责任：企业管理员 · 示例版本",
                "Phụ trách: Quản trị doanh nghiệp · Bản mẫu",
              )}
            </small>
            <button
              className="button"
              disabled={read.includes(selected)}
              onClick={() => setRead((old) => [...old, selected])}
            >
              <Check size={16} />
              {read.includes(selected)
                ? t("本次已阅读", "Đã đọc trong phiên này")
                : t("标记已阅读", "Đánh dấu đã đọc")}
            </button>
          </div>
          {selected === "admin" && (
            <button className="text-link" onClick={() => navigate("handover")}>
              {t("进入岗位交接", "Mở bàn giao vị trí")}
              <ArrowRight size={15} />
            </button>
          )}
        </article>
      </div>
    </>
  );
}

export function Regulations() {
  const { t, navigate } = useWorkspace();
  const [selected, setSelected] = useState(0);
  const steps = [
    {
      zh: "发现更新",
      vi: "Phát hiện cập nhật",
      descZh: "只对已确认可访问的来源开展监测，记录最后成功时间和失败原因。",
      descVi:
        "Chỉ theo dõi nguồn đã xác nhận truy cập được; ghi lần kiểm tra thành công và lỗi.",
    },
    {
      zh: "核验原文",
      vi: "Xác minh văn bản",
      descZh:
        "专业维护人员确认文件来源、生效时间、适用范围与替代关系；自动采集不直接发布结论。",
      descVi:
        "Người có chuyên môn xác minh nguồn, hiệu lực, phạm vi và văn bản thay thế; không tự đăng kết luận.",
    },
    {
      zh: "判断本厂影响",
      vi: "Đánh giá với nhà máy",
      descZh:
        "提供双语摘要，由 HR 结合实际用工确认适用性；资料不足时显示无法判断。",
      descVi:
        "Cung cấp tóm tắt song ngữ; HR xác nhận theo thực tế. Thiếu dữ liệu thì chưa thể kết luận.",
    },
    {
      zh: "跟踪行动",
      vi: "Theo dõi hành động",
      descZh:
        "确认后创建负责人、期限与所需材料；提交完成依据再复核，不把已读当作合规。",
      descVi:
        "Sau xác nhận, tạo người phụ trách, hạn và hồ sơ; kiểm tra căn cứ hoàn thành, không coi đã đọc là tuân thủ.",
    },
  ];
  return (
    <>
      <PageHeader
        eyebrow="REGULATIONS TO ACTIONS"
        title={t("法规与行动", "Pháp lý & hành động")}
        description={t(
          "从原文到双语解读，再到本厂行动；每一步都保留核验状态。",
          "Từ văn bản gốc đến giải thích song ngữ và hành động; rõ trạng thái xác minh từng bước.",
        )}
      />
      <section className="legal-notice">
        <ShieldCheck size={28} />
        <div>
          <h3>{t("法规服务尚未启用", "Dịch vụ pháp lý chưa được bật")}</h3>
          <p>
            {t(
              "当前没有接入官方来源，没有已核验法条。此页展示真实产品的维护与行动流程，不提供法律意见或“实时合规”承诺。",
              "Chưa kết nối nguồn chính thức, chưa có văn bản đã xác minh. Trang minh họa quy trình; không cung cấp tư vấn pháp lý hay cam kết tuân thủ tức thời.",
            )}
          </p>
        </div>
        <Badge>{t("未连接", "Chưa kết nối")}</Badge>
      </section>
      <DeferredProfessional
        featureProps={{}}
        loading={
          <p role="status">
            {t("正在载入事实与依据任务…", "Đang tải tác vụ sự kiện và căn cứ…")}
          </p>
        }
        failed={(retry) => (
          <section className="panel" role="alert">
            <p>
              {t(
                "事实与依据任务未能载入，没有分配职责或写入数据。请重试；仍失败时先保存其他编辑再刷新，不清空浏览器数据。",
                "Chưa tải được tác vụ; không phân công hay ghi dữ liệu. Thử lại; nếu vẫn lỗi, lưu chỉnh sửa khác rồi tải lại, không xóa dữ liệu trình duyệt.",
              )}
            </p>
            <button className="button" onClick={retry}>
              {t("重试事实任务界面", "Thử tải lại giao diện sự kiện")}
            </button>
          </section>
        )}
      />
      <section className="panel legal-process">
        <SectionTitle
          title={t("法规如何成为行动", "Từ pháp lý đến hành động")}
          meta={t(
            "流程预览 · 不是法规内容",
            "Xem quy trình · Không phải văn bản pháp luật",
          )}
        />
        <div className="legal-steps">
          {steps.map((step, i) => (
            <button
              key={i}
              onClick={() => setSelected(i)}
              className={selected === i ? "active" : ""}
            >
              <span>{String(i + 1).padStart(2, "0")}</span>
              <strong>{t(step.zh, step.vi)}</strong>
              <ArrowRight size={17} />
            </button>
          ))}
        </div>
        <div className="legal-step-content">
          <span className="eyebrow">
            STEP / {String(selected + 1).padStart(2, "0")}
          </span>
          <h2>{t(steps[selected].zh, steps[selected].vi)}</h2>
          <p>{t(steps[selected].descZh, steps[selected].descVi)}</p>
        </div>
      </section>
      <div className="legal-bottom">
        <section className="panel">
          <Globe2 size={23} />
          <h3>{t("来源状态要看得见", "Hiển thị trạng thái nguồn")}</h3>
          <p>
            {t(
              "监测中断和内容未核验必须明确显示。“未发现更新”不等于“没有新法规”。",
              "Phải hiển thị gián đoạn và chưa xác minh. Không phát hiện cập nhật không có nghĩa là không có quy định mới.",
            )}
          </p>
          <button className="text-link" onClick={() => navigate("settings")}>
            {t("查看连接设置", "Xem cài đặt kết nối")}
            <ArrowRight size={15} />
          </button>
        </section>
        <section className="panel">
          <Workflow size={23} />
          <h3>{t("最终落到具体事项", "Cuối cùng là việc cụ thể")}</h3>
          <p>
            {t(
              "有负责人、有期限、有办理依据。尚无法确定适用性时，不生成绿色合规评分。",
              "Có người phụ trách, hạn và căn cứ. Chưa rõ áp dụng thì không tạo điểm tuân thủ màu xanh.",
            )}
          </p>
          <button className="text-link" onClick={() => navigate("tasks")}>
            {t("查看事项结构", "Xem cấu trúc công việc")}
            <ArrowRight size={15} />
          </button>
        </section>
      </div>
    </>
  );
}

export function Settings() {
  const { t, role, resetWorkspace, notify } = useWorkspace();
  const [reset, setReset] = useState(false);
  const sources = [
    {
      name: "Frappe HR",
      role: t("员工档案、用工信息", "Hồ sơ, quan hệ lao động"),
      letter: "F",
    },
    {
      name: "ERP / Finance",
      role: t(
        "服务商、对账与财务结果",
        "Nhà cung cấp, đối soát, kết quả tài chính",
      ),
      letter: "E",
    },
    {
      name: t("考勤系统", "Hệ thống chấm công"),
      role: t("打卡与班次数据", "Chấm công, ca làm"),
      letter: "T",
    },
  ];
  return (
    <>
      <PageHeader
        eyebrow="WORKSPACE SETTINGS"
        title={t("工作区设置", "Cài đặt không gian")}
        description={t(
          "先明确数据由谁维护，再决定如何连接。不另造一套互相冲突的主数据。",
          "Xác định ai duy trì dữ liệu trước khi kết nối; tránh tạo nguồn dữ liệu xung đột.",
        )}
      />
      <div className="settings-grid">
        <section className="panel settings-card">
          <SectionTitle title={t("工作空间", "Không gian làm việc")} />
          <div className="setting-line">
            <span>{t("企业", "Doanh nghiệp")}</span>
            <strong>
              {t("明远制造 · 示例企业", "Minh Viễn · Doanh nghiệp mẫu")}
            </strong>
          </div>
          <div className="setting-line">
            <span>{t("业务时区", "Múi giờ nghiệp vụ")}</span>
            <strong>Asia/Ho_Chi_Minh</strong>
          </div>
          <div className="setting-line">
            <span>{t("支持语言", "Ngôn ngữ")}</span>
            <strong>中文 / Tiếng Việt</strong>
          </div>
          <div className="setting-line">
            <span>{t("当前身份", "Danh tính hiện tại")}</span>
            <Badge tone="blue">
              {roles[role].name} · {t(roles[role].zh, roles[role].vi)}
            </Badge>
          </div>
          <p className="muted small">{t(...roleScope[role])}</p>
          <p className="inline-disclaimer">
            {t(
              "个人语言与体验身份从顶部姓名菜单管理；HR / 行政尚未拆权，非真实账号授权。",
              "Ngôn ngữ và vai trò trải nghiệm nằm trong menu tên; HR / hành chính chưa tách quyền, không phải tài khoản thật.",
            )}
          </p>
        </section>
        <section className="panel settings-card">
          <SectionTitle title={t("数据与隐私", "Dữ liệu & riêng tư")} />
          <div className="privacy-icon">
            <ShieldCheck size={26} />
          </div>
          <h3>
            {t(
              "演示数据，只在当前浏览器。",
              "Dữ liệu demo, chỉ trong trình duyệt này.",
            )}
          </h3>
          <p>
            {t(
              "语言偏好、名册、事项和交接保存在 localStorage。没有上传到外部 AI；清除浏览器数据后会丢失。",
              "Ngôn ngữ, danh sách, công việc và bàn giao lưu ở localStorage. Không tải lên AI ngoài; xóa dữ liệu trình duyệt sẽ mất.",
            )}
          </p>
          <details className="danger-zone">
            <summary>
              {t(
                "危险操作：重置原业务数据",
                "Nguy hiểm: đặt lại dữ liệu nghiệp vụ gốc",
              )}
            </summary>
            <p>
              {t(
                "仅重置当前命名空间的 B2 名册、事项与交接；不会清除独立 R1 招聘键或其他空间。不要用重置开始体验。",
                "Chỉ đặt lại danh sách, công việc và bàn giao B2 của không gian hiện tại; không xóa tuyển dụng R1 hay không gian khác. Không dùng đặt lại để bắt đầu trải nghiệm.",
              )}
            </p>
            <button className="button" onClick={() => setReset(true)}>
              {t("重置演示数据", "Đặt lại dữ liệu demo")}
            </button>
          </details>
        </section>
      </div>
      <EmployeeAccessSettings />
      <section className="panel integration-panel">
        <SectionTitle
          title={t("外部系统连接", "Kết nối hệ thống ngoài")}
          meta={t("连接规划，尚未实施", "Kế hoạch kết nối, chưa triển khai")}
        />
        {sources.map((s) => (
          <div className="integration-row" key={s.name}>
            <span className="integration-logo">{s.letter}</span>
            <div>
              <strong>{s.name}</strong>
              <p>{s.role}</p>
            </div>
            <Badge>{t("未连接", "Chưa kết nối")}</Badge>
          </div>
        ))}
        <div className="info-strip">
          <CircleHelp size={18} />
          <p>
            {t(
              "文件导入与 API 同步是两种能力。当前仅支持员工 CSV 导入，不以“连接中”冒充已实现接口。",
              "Nhập tệp và đồng bộ API là hai khả năng khác nhau. Hiện chỉ nhập CSV nhân viên; không giả vờ đã có API.",
            )}
          </p>
        </div>
      </section>
      <section className="design-reference">
        <span className="eyebrow">DESIGN RESEARCH / ORIGINAL INTERFACE</span>
        <p>
          {t(
            "参考成熟项目的业务交互，不复制代码、商标或完整界面。",
            "Tham khảo tương tác nghiệp vụ, không sao chép mã, thương hiệu hoặc toàn bộ giao diện.",
          )}
        </p>
        <div>
          {[
            ["Twenty", "https://github.com/twentyhq/twenty"],
            ["Frappe HR", "https://github.com/frappe/hrms"],
            ["Onyx", "https://github.com/onyx-dot-app/onyx"],
            ["Docmost", "https://github.com/docmost/docmost"],
            ["Dify", "https://github.com/langgenius/dify"],
          ].map(([name, url]) => (
            <a href={url} key={name} target="_blank" rel="noreferrer">
              {name}
              <ArrowUpRight size={13} />
            </a>
          ))}
        </div>
      </section>
      {reset && (
        <Modal
          title={t("重置本地演示？", "Đặt lại demo cục bộ?")}
          close={() => setReset(false)}
        >
          <div className="detail-body">
            <p className="reading-text">
              {t(
                "将恢复初始名册、事项和交接记录，你在此浏览器中导入和创建的演示数据会被移除。其他项目文件不受影响。",
                "Khôi phục danh sách, công việc và bàn giao ban đầu. Dữ liệu demo đã nhập hoặc tạo trong trình duyệt sẽ bị xóa. Không ảnh hưởng tệp dự án khác.",
              )}
            </p>
            <div className="modal-actions">
              <button className="button" onClick={() => setReset(false)}>
                {t("取消", "Hủy")}
              </button>
              <button
                className="button primary"
                onClick={() => {
                  resetWorkspace();
                  setReset(false);
                  notify(t("演示数据已恢复", "Đã khôi phục dữ liệu demo"));
                }}
              >
                {t("确认重置", "Xác nhận đặt lại")}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
