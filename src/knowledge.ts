import type { Role } from "./workflow";
import { parseCsv } from "./storage";
import { validDay } from "./onboardingRules";

export type Category =
  | "company"
  | "organization"
  | "welfare"
  | "policy"
  | "service"
  | "template"
  | "safety";
export const knowledgeCategories: Record<Category, [string, string]> = {
  company: ["企业介绍", "Giới thiệu doanh nghiệp"],
  organization: ["组织与岗位", "Tổ chức & vị trí"],
  welfare: ["员工福利与生活", "Phúc lợi & đời sống"],
  policy: ["人事制度", "Quy chế nhân sự"],
  service: ["行政服务", "Dịch vụ hành chính"],
  template: ["流程与模板", "Quy trình & biểu mẫu"],
  safety: ["安全与合规指引", "An toàn & tuân thủ"],
};
export type Editor = "hr" | "manager";
export type Audience = "all" | "day" | "night";
export type Asset = {
  id: string;
  name: string;
  kind: "txt" | "md" | "csv" | "paste";
  text: string;
  hash: string;
  creator: Editor;
  at: string;
  rejected?: string;
};
export type Article = {
  id: string;
  owner: Editor;
  current?: string;
  withdrawn: boolean;
};
export type Revision = {
  id: string;
  articleId: string;
  number: number;
  author: Editor;
  status: "draft" | "review" | "published" | "superseded";
  title: string;
  category: Category | "";
  body: string;
  tags: string;
  audience: Audience | "";
  start: string;
  end: string;
  sourceIds: string[];
  sourceLabel: string;
  sourceLocation?: string;
  sourcesConfirmed: boolean;
  reason: string;
  reviewer?: Editor;
};
export type KnowledgeState = {
  schema: 1;
  version: number;
  assets: Asset[];
  articles: Article[];
  revisions: Revision[];
  events: {
    id: string;
    ref: string;
    actor: Editor;
    action: string;
    at: string;
    note: string;
    snapshot?: Revision;
  }[];
};
export const emptyKnowledge = (): KnowledgeState => ({
  schema: 1,
  version: 0,
  assets: [],
  articles: [],
  revisions: [],
  events: [],
});
export const canMaintain = (role: Role): role is Editor =>
  role === "hr" || role === "manager";
export function knowledgeDay(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  return ["year", "month", "day"]
    .map((p) => parts.find((v) => v.type === p)!.value)
    .join("-");
}
export const audienceLabels: Record<Audience, [string, string]> = {
  all: ["样本工厂 · 全员", "Nhà máy mẫu · Tất cả"],
  day: ["样本工厂 · 白班", "Nhà máy mẫu · Ca ngày"],
  night: ["样本工厂 · 夜班", "Nhà máy mẫu · Ca đêm"],
};
// Explicit synthetic readership, unrelated to language, nationality or B2 personnel.
export const readerAudience: Record<Role, Audience> = {
  manager: "day",
  hr: "day",
  successor: "night",
  employee: "day",
};
export function publishedKnowledge(s: KnowledgeState, role: Role, day: string) {
  return s.articles.flatMap((a) => {
    const r = s.revisions.find((v) => v.id === a.current);
    return !a.withdrawn &&
      r?.status === "published" &&
      r.start <= day &&
      (!r.end || day <= r.end) &&
      (r.audience === "all" || r.audience === readerAudience[role])
      ? [r]
      : [];
  });
}
export function canReadRevision(s: KnowledgeState, r: Revision, role: Role) {
  return (
    canMaintain(role) &&
    (r.author === role ||
      (role === "manager" &&
        r.author === "hr" &&
        (r.status === "review" || r.reviewer === "manager")))
  );
}
export function canReadAsset(s: KnowledgeState, a: Asset, role: Role) {
  return (
    a.creator === role ||
    s.revisions.some(
      (r) => r.sourceIds.includes(a.id) && canReadRevision(s, r, role),
    )
  );
}
export const MAX_FILE = 2 * 1024 * 1024;
export const MAX_TOTAL = 10 * 1024 * 1024;
export function inspectText(name: string, text: string, kind: Asset["kind"]) {
  if (!text.trim()) throw new Error("资料为空 / Nội dung trống");
  if (new TextEncoder().encode(text).length > MAX_FILE)
    throw new Error("单份不得超过 2 MiB / Tối đa 2 MiB mỗi tài liệu");
  if (/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(text))
    throw new Error("不是可读取的 UTF-8 文本 / Không phải văn bản UTF-8");
  if (
    /身份证|护照号码|银行账号|工资明细|薪资明细|劳动合同|số\s*(?:hộ chiếu|tài khoản)|hợp đồng lao động/i.test(
      name + "\n" + text,
    )
  )
    throw new Error(
      "疑似人员敏感材料，不属于 K1；仅使用合成低敏知识 / Có thể là hồ sơ nhạy cảm, ngoài phạm vi K1",
    );
  if (kind === "csv") parseCsv(text);
  return text.replace(/^\uFEFF/, "");
}
export function categorySuggestion(
  text: string,
): { category: Category; reason: [string, string] } | null {
  const rules: [RegExp, Category, string, string][] = [
    [
      /班车|食堂|宿舍|发车时间|xe đưa đón|nhà ăn|ký túc/i,
      "welfare",
      "匹配班车/生活服务关键词",
      "Khớp từ khóa xe đưa đón / đời sống",
    ],
    [
      /安全|应急|an toàn|khẩn cấp/i,
      "safety",
      "匹配安全/应急关键词",
      "Khớp từ khóa an toàn",
    ],
    [
      /考勤|请假|chấm công|nghỉ phép/i,
      "policy",
      "匹配考勤/请假关键词",
      "Khớp từ khóa chấm công / nghỉ phép",
    ],
    [
      /维修|访客|办公用品|sửa chữa|khách thăm/i,
      "service",
      "匹配行政服务关键词",
      "Khớp từ khóa dịch vụ hành chính",
    ],
    [
      /企业介绍|公司简介|发展历程|giới thiệu công ty/i,
      "company",
      "匹配企业介绍关键词",
      "Khớp từ khóa giới thiệu doanh nghiệp",
    ],
    [
      /岗位|部门职责|vị trí|phòng ban/i,
      "organization",
      "匹配组织/岗位关键词",
      "Khớp từ khóa tổ chức / vị trí",
    ],
    [
      /模板|表单|biểu mẫu/i,
      "template",
      "匹配模板/表单关键词",
      "Khớp từ khóa biểu mẫu",
    ],
  ];
  const rule = rules.find(([re]) => re.test(text));
  return rule ? { category: rule[1], reason: [rule[2], rule[3]] } : null;
}
type DraftFields = Pick<
  Revision,
  | "title"
  | "category"
  | "body"
  | "tags"
  | "audience"
  | "start"
  | "end"
  | "sourceLabel"
  | "sourceLocation"
  | "sourcesConfirmed"
>;
export type KnowledgeCommand =
  | { type: "intake"; asset: Asset }
  | { type: "reject"; assetId: string; reason: string }
  | { type: "draft"; assetId: string; articleId?: string }
  | { type: "edit"; id: string; fields: DraftFields }
  | { type: "submit" | "cancel" | "publish" | "next"; id: string }
  | { type: "return"; id: string; reason: string }
  | { type: "withdraw"; articleId: string; reason: string };
export function runKnowledge(
  original: KnowledgeState,
  role: Role,
  command: KnowledgeCommand,
  day = knowledgeDay(),
  at = new Date().toISOString(),
): KnowledgeState {
  const fail = (message: string): never => {
    throw new Error(message);
  };
  if (!canMaintain(role)) fail("无权办理 / Không có quyền xử lý");
  const actor = role as Editor;
  const s = structuredClone(original);
  const uid = () => crypto.randomUUID();
  let ref = "";
  let note = "";
  if (command.type === "intake") {
    const a = command.asset;
    if (
      a.creator !== actor ||
      !a.id ||
      !/^[a-f0-9]{64}$/.test(a.hash) ||
      !["txt", "md", "csv", "paste"].includes(a.kind)
    )
      fail("资料归属/格式无效 / Nguồn không hợp lệ");
    inspectText(a.name, a.text, a.kind);
    if (s.assets.some((v) => v.id === a.id)) fail("重复请求 / Yêu cầu trùng");
    if (s.assets.some((v) => v.hash === a.hash && canReadAsset(s, v, actor)))
      fail("已存在相同内容，请使用原资料 / Nội dung đã tồn tại");
    s.assets.push({ ...a, creator: actor, at, rejected: undefined });
    ref = a.id;
  } else if (command.type === "reject") {
    const a = s.assets.find((v) => v.id === command.assetId);
    if (
      !a ||
      a.creator !== actor ||
      a.rejected ||
      s.revisions.some((r) => r.sourceIds.includes(a.id))
    )
      fail("当前资料不能拒绝 / Không thể từ chối tài liệu");
    if (!command.reason.trim()) fail("请填写原因 / Cần lý do");
    a!.rejected = command.reason.trim();
    ref = a!.id;
    note = command.reason.trim();
  } else if (command.type === "draft") {
    const a = s.assets.find((v) => v.id === command.assetId);
    if (!a || a.creator !== actor || a.rejected)
      fail("无权使用此资料 / Không thể dùng nguồn");
    if (
      s.revisions.some(
        (r) =>
          r.sourceIds.includes(a!.id) &&
          (!command.articleId || r.articleId === command.articleId),
      )
    )
      fail("资料已关联草稿，请打开原条目 / Đã có bản nháp liên kết");
    let article = command.articleId
      ? s.articles.find((v) => v.id === command.articleId)
      : undefined;
    if (command.articleId && (!article || article.owner !== actor))
      fail("无权更新条目 / Không có quyền cập nhật");
    if (
      article &&
      s.revisions.some(
        (v) =>
          v.articleId === article!.id && ["draft", "review"].includes(v.status),
      )
    )
      fail("已有未完成版本，请先处理 / Đã có phiên bản chưa hoàn tất");
    if (!article) {
      article = { id: uid(), owner: actor, withdrawn: false };
      s.articles.push(article);
    }
    const previous = s.revisions.filter((v) => v.articleId === article!.id);
    const last = previous.slice().sort((x, y) => y.number - x.number)[0];
    const revision: Revision = {
      id: uid(),
      articleId: article.id,
      number: previous.length + 1,
      author: actor,
      status: "draft",
      title: a!.name.replace(/\.[^.]+$/, ""),
      body: a!.text,
      category: last?.category || "",
      tags: last?.tags || "",
      audience: last?.audience || "",
      start: "",
      end: "",
      sourceIds: [a!.id],
      sourceLabel: "",
      sourceLocation: "",
      sourcesConfirmed: false,
      reason: "",
    };
    s.revisions.push(revision);
    ref = revision.id;
  } else if (command.type === "withdraw") {
    const a = s.articles.find((v) => v.id === command.articleId);
    if (actor !== "manager" || !a?.current || a.withdrawn)
      fail("不能撤回 / Không thể thu hồi");
    if (!command.reason.trim()) fail("请填写原因 / Cần lý do");
    a!.withdrawn = true;
    ref = a!.id;
    note = command.reason.trim();
  } else {
    const r = s.revisions.find((v) => v.id === command.id);
    if (!r || !canReadRevision(s, r, actor))
      fail("无权查看此版本 / Không có quyền xem phiên bản");
    const revision = r!;
    const article = s.articles.find((v) => v.id === revision.articleId)!;
    const ownDraft = revision.author === actor && revision.status === "draft";
    ref = revision.id;
    if (command.type === "edit") {
      if (!ownDraft) fail("只可编辑本人草稿 / Chỉ sửa bản nháp của mình");
      const f = command.fields;
      if (
        !["", ...Object.keys(knowledgeCategories)].includes(f.category) ||
        !["", "all", "day", "night"].includes(f.audience) ||
        typeof f.sourcesConfirmed !== "boolean" ||
        [f.title, f.body, f.tags, f.start, f.end, f.sourceLabel].some(
          (v) => typeof v !== "string",
        ) ||
        (f.sourceLocation !== undefined && typeof f.sourceLocation !== "string")
      )
        fail("字段无效 / Trường không hợp lệ");
      if (
        f.title.length > 160 ||
        f.tags.length > 300 ||
        f.sourceLabel.length > 200
      )
        fail("标题/标签/来源过长 / Tiêu đề, nhãn hoặc nguồn quá dài");
      inspectText(f.title, f.body, "paste");
      // Explicit allowlist: do not accept author, status or source IDs from the editor.
      for (const key of [
        "title",
        "category",
        "body",
        "tags",
        "audience",
        "start",
        "end",
        "sourceLabel",
        "sourceLocation",
        "sourcesConfirmed",
      ] as const)
        Object.assign(revision, { [key]: f[key] });
    } else if (command.type === "submit") {
      if (!ownDraft) fail("不是可提交草稿 / Không thể gửi bản nháp");
      if (
        !revision.title.trim() ||
        !revision.body.trim() ||
        !revision.category ||
        !revision.audience ||
        !revision.sourceLabel.trim() ||
        !revision.sourceLocation?.trim() ||
        !revision.sourcesConfirmed ||
        !validDay(revision.start) ||
        revision.start > day ||
        (revision.end &&
          (!validDay(revision.end) ||
            revision.end < revision.start ||
            revision.end < day))
      )
        fail(
          "请确认分类、受众、来源及当前有效日期 / Xác nhận phân loại, đối tượng, nguồn và ngày hiệu lực",
        );
      if (
        s.revisions.some(
          (v) =>
            v.articleId !== revision.articleId &&
            v.title.trim() === revision.title.trim() &&
            v.audience === revision.audience &&
            ["review", "published"].includes(v.status),
        )
      )
        fail(
          "同范围已有同名知识，请核对并更新原条目 / Đã có mục cùng tên, kiểm tra bản gốc",
        );
      revision.status = "review";
    } else if (command.type === "cancel") {
      if (revision.author !== actor || revision.status !== "review")
        fail("不能撤回提交 / Không thể rút đề nghị");
      revision.status = "draft";
    } else if (command.type === "return" || command.type === "publish") {
      if (
        actor !== "manager" ||
        revision.author === actor ||
        revision.status !== "review"
      )
        fail(
          "须独立管理层复核当前提交版本 / Cần quản lý độc lập duyệt phiên bản hiện tại",
        );
      if (command.type === "return") {
        if (!command.reason.trim()) fail("请填写退回原因 / Cần lý do trả lại");
        revision.status = "draft";
        revision.reason = command.reason.trim();
        note = revision.reason;
      } else {
        if (revision.start > day || (revision.end && revision.end < day))
          fail("日期已失效 / Ngày hiệu lực không còn hợp lệ");
        const old = s.revisions.find((v) => v.id === article.current);
        if (old) old.status = "superseded";
        revision.status = "published";
        revision.reviewer = actor;
        article.current = revision.id;
        article.withdrawn = false;
      }
    } else if (command.type === "next") {
      if (
        article.owner !== actor ||
        !["published", "superseded"].includes(revision.status) ||
        s.revisions.some(
          (v) =>
            v.articleId === article.id &&
            ["draft", "review"].includes(v.status),
        )
      )
        fail("已有草稿或无权创建新版 / Đã có bản nháp hoặc không có quyền");
      const next = {
        ...revision,
        id: uid(),
        number:
          Math.max(
            ...s.revisions
              .filter((v) => v.articleId === article.id)
              .map((v) => v.number),
          ) + 1,
        status: "draft" as const,
        start: "",
        end: "",
        sourcesConfirmed: false,
        reviewer: undefined,
        reason: "",
      };
      s.revisions.push(next);
      ref = next.id;
    }
  }
  s.version++;
  s.events.push({
    id: uid(),
    ref,
    actor,
    action: command.type,
    at,
    note,
    snapshot: ["submit", "return", "publish"].includes(command.type)
      ? structuredClone(s.revisions.find((r) => r.id === ref))
      : undefined,
  });
  if (!validKnowledge(s))
    fail("资料结构异常，已阻止保存 / Dữ liệu không hợp lệ, đã chặn lưu");
  return s;
}

export function validKnowledge(value: unknown): value is KnowledgeState {
  try {
    const s = value as KnowledgeState;
    const str = (v: unknown): v is string => typeof v === "string";
    const editor = (v: unknown) => v === "hr" || v === "manager";
    if (
      !s ||
      s.schema !== 1 ||
      !Number.isInteger(s.version) ||
      s.version < 0 ||
      ![s.assets, s.articles, s.revisions, s.events].every(Array.isArray)
    )
      return false;
    for (const list of [s.assets, s.articles, s.revisions, s.events]) {
      if (
        list.some((v) => !v || !str(v.id) || !v.id) ||
        new Set(list.map((v) => v.id)).size !== list.length
      )
        return false;
    }
    if (
      s.assets.some(
        (a) =>
          ![a.name, a.text, a.hash, a.at].every(str) ||
          !editor(a.creator) ||
          !["txt", "md", "csv", "paste"].includes(a.kind) ||
          !/^[a-f0-9]{64}$/.test(a.hash) ||
          (a.rejected !== undefined && !str(a.rejected)),
      )
    )
      return false;
    if (
      s.articles.some(
        (a) =>
          !editor(a.owner) ||
          typeof a.withdrawn !== "boolean" ||
          (a.current !== undefined &&
            !s.revisions.some(
              (r) =>
                r.id === a.current &&
                r.articleId === a.id &&
                r.status === "published",
            )),
      )
    )
      return false;
    const invalidRevision = (r: Revision) =>
      !r ||
      ![
        r.articleId,
        r.title,
        r.body,
        r.tags,
        r.start,
        r.end,
        r.sourceLabel,
        r.reason,
      ].every(str) ||
      !editor(r.author) ||
      !s.articles.some((a) => a.id === r.articleId && a.owner === r.author) ||
      !Number.isInteger(r.number) ||
      r.number < 1 ||
      !["draft", "review", "published", "superseded"].includes(r.status) ||
      !["", ...Object.keys(knowledgeCategories)].includes(r.category) ||
      !["", "all", "day", "night"].includes(r.audience) ||
      typeof r.sourcesConfirmed !== "boolean" ||
      (r.sourceLocation !== undefined && !str(r.sourceLocation)) ||
      !Array.isArray(r.sourceIds) ||
      !r.sourceIds.length ||
      r.sourceIds.some(
        (id) =>
          !s.assets.some(
            (a) => a.id === id && a.creator === r.author && !a.rejected,
          ),
      ) ||
      (r.reviewer !== undefined &&
        (r.reviewer !== "manager" || r.author === "manager")) ||
      (["review", "published", "superseded"].includes(r.status) &&
        (!r.title.trim() ||
          !r.body.trim() ||
          !r.category ||
          !r.audience ||
          !r.sourcesConfirmed ||
          !r.sourceLabel.trim() ||
          !r.sourceLocation?.trim() ||
          !validDay(r.start) ||
          (r.end && (!validDay(r.end) || r.end < r.start)))) ||
      (["published", "superseded"].includes(r.status) &&
        r.reviewer !== "manager");
    if (s.revisions.some(invalidRevision)) return false;
    for (const a of s.articles) {
      const rs = s.revisions.filter((r) => r.articleId === a.id);
      if (
        !rs.length ||
        new Set(rs.map((r) => r.number)).size !== rs.length ||
        rs.filter((r) => ["draft", "review"].includes(r.status)).length > 1 ||
        rs.some((r) => r.status === "published" && r.id !== a.current)
      )
        return false;
    }
    return s.events.every(
      (e) =>
        editor(e.actor) &&
        [e.ref, e.action, e.at, e.note].every(str) &&
        (!e.snapshot ||
          (!invalidRevision(e.snapshot) && e.snapshot.id === e.ref)) &&
        [...s.assets, ...s.articles, ...s.revisions].some(
          (v) => v.id === e.ref,
        ),
    );
  } catch {
    return false;
  }
}
