import type { Page } from "./data";
import type { Role } from "./workflow";

// Presentation policy only; business commands keep their existing role checks.
export const canVisitPage = (role: Role, page: Page) =>
  role !== "employee" || ["home", "knowledge"].includes(page);

export const navigationGroups: {
  id: string;
  zh: string;
  vi: string;
  pages: Page[];
}[] = [
  { id: "workspace", zh: "工作空间", vi: "Không gian", pages: ["home"] },
  {
    id: "people",
    zh: "人事协作",
    vi: "Nhân sự",
    pages: ["recruitment", "people", "onboarding"],
  },
  {
    id: "operations",
    zh: "行政运行",
    vi: "Hành chính",
    pages: ["tasks", "vendor", "handover"],
  },
  {
    id: "knowledge",
    zh: "资料与知识",
    vi: "Tài liệu & tri thức",
    pages: ["files", "knowledge", "regulations"],
  },
  {
    id: "settings",
    zh: "工作区管理",
    vi: "Quản trị không gian",
    pages: ["settings"],
  },
];

export const roleScope: Record<Role, [string, string]> = {
  manager: [
    "管理层 · 查看当前版本与依据，处理待决定事项",
    "Quản lý · Xem phiên bản, căn cứ và việc cần quyết định",
  ],
  hr: [
    "HR / 行政 · 名单审核、材料归档、入职准备与本人负责的行政事项",
    "HR / Hành chính · Kiểm tra danh sách, lưu hồ sơ, chuẩn bị tiếp nhận và việc được giao",
  ],
  successor: [
    "接任行政 / HR · 逐项核对，责任生效后继续原事项",
    "Người tiếp nhận · Kiểm tra từng mục, tiếp tục việc gốc khi bàn giao có hiệu lực",
  ],
  employee: [
    "新员工 · 公司与第一天指引、本人获开放的材料，不开放同事名册",
    "Nhân viên mới · Hướng dẫn công ty, ngày đầu và hồ sơ bản thân được mở; không xem danh sách đồng nghiệp",
  ],
};
