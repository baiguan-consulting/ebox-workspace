export type Page =
  | "home"
  | "recruitment"
  | "people"
  | "onboarding"
  | "vendor"
  | "tasks"
  | "files"
  | "knowledge"
  | "handover"
  | "regulations"
  | "settings";
export type Employee = {
  id: string;
  name: string;
  department: string;
  job: string;
  joined: string;
  birth: string;
  status: "active" | "incoming" | "cancelled";
  expectedDate?: string;
  adjustedExpectedDate?: string;
  actualStartDate?: string;
  source: string;
};
export type Task = {
  id: string;
  zh: string;
  vi: string;
  type: string;
  owner: string;
  due: string;
  status: "approval" | "progress" | "waiting" | "done" | "returned";
  detailZh: string;
  detailVi: string;
  nextZh: string;
  nextVi: string;
  version: number;
  approvalDecision?: "approved" | "returned";
  decisionVersion?: number;
  history: string[];
  admin?: {
    kind: "supplies" | "repair";
    request: string;
    plan: string;
    result: string;
    revision: number;
  };
};
export const departments: Record<string, [string, string]> = {
  production: ["生产部", "Sản xuất"],
  quality: ["品质部", "Chất lượng"],
  admin: ["行政人事部", "Hành chính nhân sự"],
  warehouse: ["仓储部", "Kho vận"],
};
export const jobs: Record<string, [string, string]> = {
  operator: ["生产操作员", "Công nhân sản xuất"],
  inspector: ["品质检验员", "Nhân viên kiểm tra chất lượng"],
  hr: ["人事专员", "Chuyên viên nhân sự"],
  storekeeper: ["仓管员", "Nhân viên kho"],
};
export const initialEmployees: Employee[] = [
  {
    id: "VN-001",
    name: "Nguyễn Thị Mai",
    department: "admin",
    job: "hr",
    joined: "2025-03-10",
    birth: "1996-06-12",
    status: "active",
    source: "Danh_sach_nhan_su.csv · 2",
  },
  {
    id: "VN-002",
    name: "Trần Văn Minh",
    department: "production",
    job: "operator",
    joined: "2026-05-04",
    birth: "1998-02-21",
    status: "active",
    source: "Danh_sach_nhan_su.csv · 3",
  },
  {
    id: "VN-003",
    name: "Lê Thị Hương",
    department: "quality",
    job: "inspector",
    joined: "2026-07-13",
    birth: "2000-09-15",
    status: "active",
    source: "Danh_sach_nhan_su.csv · 4",
  },
  {
    id: "VN-004",
    name: "Phạm Quốc Bảo",
    department: "warehouse",
    job: "storekeeper",
    joined: "2026-08-03",
    birth: "1997-11-02",
    status: "active",
    source: "Danh_sach_nhan_su.csv · 5",
  },
  {
    id: "VN-005",
    name: "Đỗ Thị Lan",
    department: "production",
    job: "operator",
    joined: "2026-09-01",
    birth: "2001-04-17",
    status: "active",
    source: "Danh_sach_nhan_su.csv · 6",
  },
  {
    id: "VN-006",
    name: "Vũ Đức Anh",
    department: "production",
    job: "operator",
    joined: "2026-10-12",
    birth: "1999-08-30",
    status: "active",
    source: "Danh_sach_nhan_su.csv · 7",
  },
  {
    id: "VN-007",
    name: "Bùi Thị Ngọc",
    department: "quality",
    job: "inspector",
    joined: "2026-12-02",
    birth: "2002-01-09",
    status: "incoming",
    source: "Danh_sach_nhan_su.csv · 8",
  },
  {
    id: "VN-008",
    name: "Hoàng Văn Nam",
    department: "production",
    job: "operator",
    joined: "2026-12-02",
    birth: "1998-12-04",
    status: "incoming",
    source: "Danh_sach_nhan_su.csv · 9",
  },
];
export const initialTasks: Task[] = [
  {
    id: "HR-026",
    zh: "12 月首批新员工 · 入职准备",
    vi: "Chuẩn bị tiếp nhận nhân viên đợt đầu tháng 12",
    type: "hr",
    owner: "Nguyễn Thị Mai",
    due: "2026-12-02",
    status: "approval",
    detailZh:
      "确认 2 名预计入职人员的准备清单。工位与培训负责人已安排，仍需到岗后核验材料；本次审批不将人员提前转为在职。",
    detailVi:
      "Xác nhận danh sách chuẩn bị cho 2 nhân viên dự kiến. Đã bố trí vị trí và người đào tạo; hồ sơ cần xác minh khi nhận việc. Phê duyệt không tự chuyển sang đang làm việc.",
    nextZh: "中国管理层确认准备清单；HR 到岗后登记实际入职。",
    nextVi: "Quản lý xác nhận danh sách; HR ghi nhận ngày nhận việc thực tế.",
    version: 1,
    history: [],
  },
  {
    id: "AD-018",
    zh: "厂区保洁服务 · 11 月对账",
    vi: "Đối soát dịch vụ vệ sinh tháng 11",
    type: "admin",
    owner: "Nguyễn Thị Mai",
    due: "2026-12-01",
    status: "waiting",
    detailZh:
      "服务商已提交服务记录，尚未补齐发票。本事项只跟踪材料与对账，不代表付款指令或财务确认。",
    detailVi:
      "Nhà cung cấp đã gửi biên bản dịch vụ nhưng còn thiếu hóa đơn. Công việc chỉ theo dõi hồ sơ và đối soát, không phải lệnh thanh toán.",
    nextZh: "联系服务商补充发票，再交财务核对。",
    nextVi:
      "Liên hệ nhà cung cấp bổ sung hóa đơn, sau đó chuyển kế toán kiểm tra.",
    version: 1,
    history: [],
  },
  {
    id: "AD-021",
    zh: "行政岗位 · 交接清单确认",
    vi: "Xác nhận bàn giao vị trí hành chính",
    type: "handover",
    owner: "Trần Thị Linh",
    due: "2026-12-03",
    status: "progress",
    detailZh:
      "整理在办事项、周期工作和岗位资料；涉及的业务仍需各自办理，确认交接不会关闭原业务。",
    detailVi:
      "Tổng hợp việc đang xử lý, việc định kỳ và tài liệu. Xác nhận bàn giao không đóng các công việc gốc.",
    nextZh: "接任者核对交接包，主管确认责任转交。",
    nextVi:
      "Người tiếp nhận kiểm tra gói bàn giao, quản lý xác nhận chuyển trách nhiệm.",
    version: 1,
    history: [],
  },
  {
    id: "HR-024",
    zh: "新员工手册 · 双语内容复核",
    vi: "Rà soát song ngữ sổ tay nhân viên mới",
    type: "hr",
    owner: "Nguyễn Thị Mai",
    due: "2026-11-30",
    status: "approval",
    detailZh:
      "核对公司介绍、部门职责与行政服务入口。当前为示例内容，不是企业正式规章或劳动合同附件。",
    detailVi:
      "Kiểm tra giới thiệu công ty, trách nhiệm phòng ban và đầu mối hành chính. Đây là nội dung minh họa, không phải nội quy chính thức.",
    nextZh: "管理层复核后，交由内容负责人正式发布。",
    nextVi:
      "Quản lý rà soát, sau đó người phụ trách nội dung xuất bản chính thức.",
    version: 1,
    history: [],
  },
];
export const handoverItems = [
  {
    id: "case",
    zh: "保洁服务商 11 月对账",
    vi: "Đối soát vệ sinh tháng 11",
    subZh: "待补发票 · 关联 AD-018",
    subVi: "Chờ hóa đơn · Liên kết AD-018",
    kind: "task",
  },
  {
    id: "onboarding",
    zh: "12 月新员工入职准备",
    vi: "Chuẩn bị nhân viên mới tháng 12",
    subZh: "2 名预计到岗 · 关联 HR-026",
    subVi: "2 người dự kiến · Liên kết HR-026",
    kind: "task",
  },
  {
    id: "monthly",
    zh: "每月服务商对账与材料归档",
    vi: "Đối soát và lưu hồ sơ hàng tháng",
    subZh: "每月 1 日 · 周期工作",
    subVi: "Ngày 1 hàng tháng · Định kỳ",
    kind: "recurring",
  },
  {
    id: "guide",
    zh: "行政岗位手册与招聘渠道",
    vi: "Sổ tay hành chính và kênh tuyển dụng",
    subZh: "岗位指引 · 需阅读核对",
    subVi: "Hướng dẫn · Cần kiểm tra",
    kind: "knowledge",
  },
];
export const documents = [
  {
    id: "roster",
    title: "Danh_sach_nhan_su.csv",
    zh: "员工基础花名册",
    vi: "Danh sách nhân viên",
    category: "hr",
    status: "reviewed",
    date: "2026-11-30",
    size: "2.1 KB",
  },
  {
    id: "handbook",
    title: "So_tay_nhan_vien.md",
    zh: "公司与新人指南",
    vi: "Sổ tay nhân viên mới",
    category: "knowledge",
    status: "machine",
    date: "2026-11-29",
    size: "4.6 KB",
  },
  {
    id: "vendor",
    title: "Bien_ban_dich_vu_11.md",
    zh: "保洁服务记录",
    vi: "Biên bản dịch vụ vệ sinh",
    category: "admin",
    status: "pending",
    date: "2026-11-28",
    size: "1.4 KB",
  },
];
export const sampleCsv =
  "Mã nhân viên,Họ và tên,Phòng ban,Chức danh,Ngày sinh,Ngày vào làm\nVN-009,Nguyễn Văn Hải,Sản xuất,Công nhân sản xuất,1999-05-20,2026-12-02\nVN-010,Trần Thị Hoa,Chất lượng,Nhân viên kiểm tra chất lượng,2001-08-14,2026-12-02\n";

export const scenarioCsv = [
  "Mã nhân viên,Họ và tên,Phòng ban,Chức danh,Ngày sinh,Ngày vào làm",
  ...[
    "Nguyễn Văn Sơn",
    "Trần Thị Thu",
    "Lê Văn Long",
    "Phạm Thị Hà",
    "Đỗ Văn Hùng",
    "Vũ Thị Yến",
    "Bùi Văn Phúc",
    "Hoàng Thị Liên",
  ].map(
    (name, i) =>
      `VN-${101 + i},${name},Sản xuất,Công nhân sản xuất,1999-05-20,2026-12-02`,
  ),
  "VN-001,Nguyễn Thị Mai,Hành chính nhân sự,Chuyên viên nhân sự,1996-06-12,2025-03-10",
  "VN-109,Đặng Văn Tâm,Sản xuất,Công nhân sản xuất,2001-02-30,2026-12-02",
  "VN-110,Ngô Thị Hạnh,Bo phan moi,Công nhân sản xuất,2000-08-14,2026-12-02",
  "VN-111,Đinh Văn Đức,Sản xuất,Công nhân sản xuất,1998-04-06,",
].join("\n");
