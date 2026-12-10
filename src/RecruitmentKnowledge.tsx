import { useId, useState } from "react";
import { BookOpen } from "lucide-react";
import { useWorkspace } from "./context";
import { useKnowledge } from "./KnowledgeContext";
import { KnowledgeReading } from "./KnowledgeReading";
import { knowledgeCategories, type Category } from "./knowledge";
import { KNOWLEDGE_QUERY_LIMIT, KNOWLEDGE_TERM_LIMIT } from "./knowledgeSearch";

// Deliberately exclude mutation methods and unfiltered revisions/assets.
export type RecruitmentKnowledgeReader = Pick<
  NonNullable<ReturnType<typeof useKnowledge>>,
  "status" | "busy" | "day" | "search" | "reload"
>;

export function RecruitmentKnowledge() {
  const { role } = useWorkspace();
  const reader = useKnowledge();
  if (role !== "hr" || !reader) return null;
  return <RecruitmentKnowledgeReference reader={reader} />;
}

export function RecruitmentKnowledgeReference({
  reader,
  context = "recruitment",
}: {
  reader: RecruitmentKnowledgeReader;
  context?: "recruitment" | "task";
}) {
  const { role, t } = useWorkspace();
  const id = useId();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [selected, setSelected] = useState("");
  const [request, setRequest] = useState(0);
  if (context === "recruitment" ? role !== "hr" : role === "employee")
    return null;
  const ready = reader.status === "ready";
  const search = ready ? reader.search(query, category) : null;
  const results = search?.error ? [] : search?.results || [];
  const read = results.find((hit) => hit.id === selected);
  return (
    <details
      className={`k-section rec-knowledge ${context === "task" ? "task-knowledge" : ""}`}
    >
      <summary>
        <BookOpen size={16} aria-hidden="true" />
        {context === "task"
          ? t(
              "事项知识参考 · 只读",
              "Tri thức tham khảo cho công việc · Chỉ đọc",
            )
          : t("公司知识参考 · 只读", "Tham khảo tri thức công ty · Chỉ đọc")}
      </summary>
      <p className="k-note">
        {context === "task"
          ? t(
              "当前事项与知识条目没有自动关联。请核对公司、地点、适用人群、生效期及当前事项版本；分类或关键词相同不证明适用。知识不是本事项附件、发票或已收到材料，不代表材料齐备、审批通过、服务完成或已付款。",
              "Công việc và mục tri thức chưa được tự liên kết. Kiểm tra công ty, địa điểm, đối tượng, hiệu lực và phiên bản công việc; cùng nhóm hay từ khóa không chứng minh phù hợp. Tri thức không phải tệp đính kèm, hóa đơn hay hồ sơ đã nhận; không chứng minh đủ hồ sơ, được duyệt, hoàn thành dịch vụ hoặc đã trả tiền.",
            )
          : t(
              "知识库尚未与 BGOne 建立企业关联。请逐项核对公司、地点、生效期、适用人群及对外披露授权；员工可读不等于候选人可见，福利说明不自动成为招聘承诺。",
              "Kho tri thức chưa có liên kết doanh nghiệp với BGOne. Kiểm tra công ty, địa điểm, hiệu lực, đối tượng và quyền công bố; nhân viên được đọc không có nghĩa ứng viên được xem, hướng dẫn phúc lợi không tự thành cam kết tuyển dụng.",
            )}
      </p>
      <p className="muted small">
        {context === "task"
          ? t(
              "仅查阅当前身份适用的有效发布，不是实时 AI。不自动填写处理说明、不保存关联、不审批或推进事项；责任交接不转移知识维护权，也不绕过原经办权限。查询、阅读、收起、重读和切语言不离开办理区。",
              "Chỉ đọc bản đăng còn hiệu lực phù hợp vai trò, không phải AI trực tiếp. Không tự điền ghi chú, lưu liên kết, duyệt hay chuyển bước; bàn giao trách nhiệm không chuyển quyền quản lý tri thức hoặc bỏ qua quyền xử lý gốc. Tìm, đọc, đóng, đọc lại và đổi ngôn ngữ không rời vùng xử lý.",
            )
          : t(
              "仅查阅当前身份适用的有效发布，不是实时 AI。不自动填入企业资料或 JD，不保存关联，不进入招聘物料；手动修改后仍须保存新版本并按原流程重新确认。展开、收起及查询不离开编辑区。",
              "Chỉ tra bản đăng còn hiệu lực phù hợp vai trò, không phải AI trực tiếp. Không tự điền hồ sơ hay JD, không lưu liên kết hoặc đưa vào ấn phẩm; sửa thủ công vẫn cần lưu bản mới và xác nhận lại theo quy trình. Mở, đóng và tìm không rời vùng sửa.",
            )}
      </p>
      <div className="k-toolbar">
        <label htmlFor={`${id}-query`}>
          {t("参考关键词", "Từ khóa tham khảo")}
          <input
            id={`${id}-query`}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelected("");
            }}
            onKeyDown={(e) => {
              // This component also lives inside the company-version form.
              if (e.key === "Enter") e.preventDefault();
            }}
          />
        </label>
        <label htmlFor={`${id}-category`}>
          {t("参考分类", "Nhóm tham khảo")}
          <select
            id={`${id}-category`}
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setSelected("");
            }}
          >
            <option value="">{t("全部分类", "Mọi nhóm")}</option>
            {Object.entries(knowledgeCategories).map(([key, label]) => (
              <option key={key} value={key}>
                {t(...label)}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="button"
          disabled={reader.busy || reader.status === "loading"}
          onClick={() => void reader.reload()}
        >
          {t("重新读取知识", "Đọc lại tri thức")}
        </button>
      </div>
      <p className="muted small">
        {t(
          `最多 ${KNOWLEDGE_QUERY_LIMIT} 字符、${KNOWLEDGE_TERM_LIMIT} 个不同关键词，空格分隔且全部匹配；空白显示全部适用发布。不自动翻译或推断企业归属。`,
          `Tối đa ${KNOWLEDGE_QUERY_LIMIT} ký tự, ${KNOWLEDGE_TERM_LIMIT} từ khóa khác nhau, cách bằng khoảng trắng và phải khớp tất cả; để trống xem mọi bản phù hợp. Không tự dịch hay suy đoán doanh nghiệp.`,
        )}
      </p>
      {!ready ? (
        <p role={reader.status === "blocked" ? "alert" : "status"}>
          {reader.status === "blocked"
            ? t(
                "知识读取失败；已隐藏旧结果与引用。保留当前输入，可重新读取；不会覆盖损坏记录，请勿重置。",
                "Không đọc được tri thức; đã ẩn kết quả và tham chiếu cũ. Giữ nội dung nhập, có thể đọc lại; không ghi đè dữ liệu lỗi, không đặt lại.",
              )
            : t(
                "正在读取知识，暂不展示结果。",
                "Đang đọc tri thức, tạm ẩn kết quả.",
              )}
        </p>
      ) : search?.error ? (
        <p className="k-error" role="alert">
          {t(
            "无法查询：条件超限、不合法或知识暂不可用。请调整或重新读取；未截取条件返回部分结果。",
            "Không thể tìm: điều kiện vượt giới hạn, không hợp lệ hoặc kho chưa sẵn sàng. Điều chỉnh hoặc đọc lại; không bỏ bớt điều kiện để trả kết quả.",
          )}
        </p>
      ) : (
        <>
          <p className="muted small" role="status">
            {t(`匹配 ${results.length} 条`, `Khớp ${results.length} mục`)}
          </p>
          {!results.length && (
            <p>
              {t(
                "没有适用的已发布知识或没有匹配结果；不补造回答。",
                "Không có bản đăng phù hợp hoặc không khớp; không bịa câu trả lời.",
              )}
            </p>
          )}
          <div className="k-list">
            {results.map((hit) => (
              <button
                type="button"
                key={hit.id}
                className={`k-row ${read?.id === hit.id ? "selected" : ""}`}
                onClick={() => {
                  setSelected(hit.id);
                  setRequest((n) => n + 1);
                }}
              >
                <span>
                  <strong>{hit.title}</strong>
                  <small>
                    v{hit.number} ·{" "}
                    {t(...knowledgeCategories[hit.category as Category])} ·{" "}
                    {hit.sourceLabel}
                  </small>
                  {hit.matches.map((match, i) => (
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
              </button>
            ))}
          </div>
          {read && (
            <KnowledgeReading
              key={read.id}
              hit={read}
              day={reader.day}
              request={request}
              line={read.matches.find((match) => match.field === "body")?.line}
              copyAvailable={!reader.busy}
            />
          )}
        </>
      )}
    </details>
  );
}
