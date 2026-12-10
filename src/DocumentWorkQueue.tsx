import { ArrowRight, BookOpen, FileCheck2, FolderOpen } from "lucide-react";
import { useWorkspace } from "./context";
import { useKnowledge } from "./KnowledgeContext";
import { canMaintain } from "./knowledge";
import { KnowledgeVersionQueue } from "./KnowledgeVersionQueue";
import { KnowledgeSourceQueue } from "./KnowledgeSourceQueue";
import { RosterReviewQueue } from "./RosterReviewQueue";
import {
  knowledgeQueue,
  openRosterQueue,
  rosterQueue,
  type KnowledgeQueueReader,
} from "./documentQueue";

export function DocumentWorkQueueView({
  reader,
  hideRoster = false,
}: {
  reader: KnowledgeQueueReader | null;
  hideRoster?: boolean;
}) {
  const {
    role,
    t,
    flow,
    flowReadFailed,
    navigate,
    confirmLeave,
    setImportOpen,
  } = useWorkspace();
  if (!canMaintain(role)) return null;
  const knowledge = knowledgeQueue(role, reader);
  const roster =
    role === "hr"
      ? rosterQueue(role, flow.imports, flowReadFailed !== false)
      : null;
  const available = !!knowledge && !reader?.busy;
  return (
    <section
      className="dq-section"
      aria-label={t("资料待办", "Việc tài liệu cần xử lý")}
    >
      <div className="dq-heading">
        <div>
          <span className="eyebrow">DOCUMENT FOLLOW-UP</span>
          <h2>{t("资料待办", "Việc tài liệu cần xử lý")}</h2>
        </div>
        <span>
          {t(
            "已保存记录 · 按当前身份",
            "Bản ghi đã lưu · Theo vai trò hiện tại",
          )}
        </span>
      </div>
      <div
        className={`dq-grid ${role === "hr" && !hideRoster ? "" : "dq-two"}`}
      >
        <article className="dq-card">
          <h3>
            <FolderOpen size={17} />
            {t("知识原资料", "Nguồn tri thức")}
          </h3>
          {knowledge ? (
            <p className="dq-metric">
              <strong>{knowledge.intake}</strong>
              {t("份本人原资料待整理", "nguồn của tôi chờ biên soạn")}
            </p>
          ) : (
            <p className="dq-unavailable" role="status">
              {t(
                reader?.status === "loading"
                  ? "正在读取知识记录…"
                  : "知识记录不可用，未显示数量；未覆盖原记录。",
                reader?.status === "loading"
                  ? "Đang đọc bản ghi tri thức…"
                  : "Bản ghi tri thức không khả dụng; không hiển thị số lượng, giữ nguyên bản gốc.",
              )}
            </p>
          )}
          <p>
            {t(
              "仅统计本人已存、未拒绝且未用于版本的原资料；不包含临时上传。",
              "Chỉ đếm nguồn của tôi đã lưu, chưa từ chối hay dùng cho phiên bản; không gồm tệp tạm.",
            )}
          </p>
          <button
            type="button"
            className="button"
            disabled={!available}
            onClick={() => navigate("files")}
          >
            {t(
              "打开文件页，选择公司知识",
              "Mở tài liệu, chọn tri thức công ty",
            )}
            <ArrowRight size={14} />
          </button>
        </article>
        <article className="dq-card">
          <h3>
            <BookOpen size={17} />
            {t("知识版本", "Phiên bản tri thức")}
          </h3>
          {knowledge ? (
            <dl className="dq-counts">
              <div>
                <dt>{t("本人草稿", "Nháp của tôi")}</dt>
                <dd>{knowledge.drafts}</dd>
              </div>
              {role === "manager" && (
                <div>
                  <dt>{t("待我独立复核", "Chờ tôi duyệt độc lập")}</dt>
                  <dd>{knowledge.review}</dd>
                </div>
              )}
              <div>
                <dt>
                  {t(
                    "本人已提交 · 不计入待我复核",
                    "Tôi đã gửi · Không tính vào chờ tôi duyệt",
                  )}
                </dt>
                <dd>{knowledge.submitted}</dd>
              </div>
              <div>
                <dt>
                  {t("本人当前版待维护", "Bản hiện tại của tôi cần duy trì")}
                </dt>
                <dd>{knowledge.maintenance}</dd>
              </div>
            </dl>
          ) : (
            <p className="dq-unavailable">
              {t(
                "数量暂不可用，不沿用旧统计。",
                "Chưa có số lượng; không dùng thống kê cũ.",
              )}
            </p>
          )}
          <p>
            {t(
              "待维护指已过期或撤回、尚无后续草稿/提交的本人当前版；旧版不重复计数。",
              "Cần duy trì: bản hiện tại của tôi hết hạn hoặc thu hồi, chưa có nháp/đề nghị tiếp theo; không đếm lại bản cũ.",
            )}
          </p>
          <button
            type="button"
            className="button"
            disabled={!available}
            onClick={() => navigate("knowledge")}
          >
            {t(
              "打开知识页，进入维护与复核",
              "Mở tri thức, vào biên soạn & duyệt",
            )}
            <ArrowRight size={14} />
          </button>
        </article>
        {role === "hr" && !hideRoster && (
          <article className="dq-card">
            <h3>
              <FileCheck2 size={17} />
              {t("名单审核续办", "Tiếp tục kiểm tra danh sách")}
            </h3>
            {roster ? (
              <>
                <p className="dq-metric">
                  <strong>{roster.reviews}</strong>
                  {t(
                    "份已保存审核仍有未处理行",
                    "đợt đã lưu còn dòng chưa xử lý",
                  )}
                </p>
                <p className="dq-remaining">
                  {t(
                    `未处理 ${roster.rows} 行（含重复/问题行，不等于可新增人数）`,
                    `${roster.rows} dòng chưa xử lý (gồm dòng trùng/lỗi, không phải số người có thể thêm)`,
                  )}
                </p>
              </>
            ) : (
              <p className="dq-unavailable" role="status">
                {t(
                  "业务记录读取失败，未显示名单数量；原记录不重置。",
                  "Không đọc được bản ghi nghiệp vụ; không hiển thị số danh sách, không đặt lại bản gốc.",
                )}
              </p>
            )}
            <p>
              {t(
                "打开原审核台后自行选择保存记录；已处理行仍锁定，不重新导入。",
                "Mở bàn kiểm tra cũ rồi chọn bản ghi đã lưu; dòng đã xử lý vẫn khóa, không nhập lại.",
              )}
            </p>
            <button
              type="button"
              className="button"
              disabled={!roster || roster.reviews === 0}
              onClick={() =>
                openRosterQueue(
                  role,
                  flowReadFailed !== false,
                  confirmLeave,
                  () => setImportOpen(true),
                )
              }
            >
              {t("打开原审核台，选择记录", "Mở bàn kiểm tra, chọn bản ghi")}
              <ArrowRight size={14} />
            </button>
          </article>
        )}
      </div>
      <KnowledgeSourceQueue key={`source-${role}`} reader={reader} />
      <KnowledgeVersionQueue key={role} reader={reader} />
      {!hideRoster && <RosterReviewQueue key={`roster-${role}`} />}
      <p className="dq-boundary">
        {t(
          "来源：本浏览器已保存的 K1 知识与原名单审核记录，规则汇总而非实时 AI。个人材料归档不自动成为待采用任务，也不代表入职材料齐全；缺件仍在原业务跟进。",
          "Nguồn: tri thức K1 và bản kiểm tra danh sách đã lưu trong trình duyệt; tổng hợp theo quy tắc, không phải AI trực tiếp. Hồ sơ cá nhân đã lưu không tự thành nhiệm vụ áp dụng và không có nghĩa đủ hồ sơ nhận việc; theo dõi thiếu sót tại việc gốc.",
        )}
      </p>
      {reader?.busy && (
        <p role="status">
          {t(
            "知识正在保存，完成后可打开对应流程。",
            "Đang lưu tri thức; có thể mở luồng sau khi hoàn tất.",
          )}
        </p>
      )}
    </section>
  );
}

export function DocumentWorkQueue({
  hideRoster = false,
}: { hideRoster?: boolean } = {}) {
  const reader = useKnowledge();
  return <DocumentWorkQueueView reader={reader} hideRoster={hideRoster} />;
}
