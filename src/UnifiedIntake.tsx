import { useEffect, useRef, useState } from "react";
import { useUnsavedChanges, useWorkspace } from "./context";
import { knowledgeCategories } from "./knowledge";
import type { IntakePurpose } from "./fileIntake";
import type { IntakeReceipt } from "./intakeDelivery";
import {
  canReadIntake,
  intakeBatchAllowed,
  readIntakeSuggestion,
  type IntakeReadResult,
} from "./intakeSuggestions";

type Entry = {
  id: string;
  file: File;
  result: IntakeReadResult;
  choice: IntakePurpose | "";
};
export function UnifiedIntake({
  busy,
  pendingEntry,
  receipt,
  onReading,
  onDeliver,
  onRoster,
  onCancel,
}: {
  busy: boolean;
  pendingEntry?: string;
  receipt?: IntakeReceipt;
  onReading: (reading: boolean) => void;
  onDeliver: (entryId: string, purpose: IntakePurpose, file: File) => boolean;
  onRoster: () => void;
  onCancel: () => void;
}) {
  const { role, t } = useWorkspace();
  const [synthetic, setSynthetic] = useState(false);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [reading, setReading] = useState(false);
  const [notice, setNotice] = useState("");
  const lock = useRef(false);
  const live = useRef(true);
  const consumedReceipt = useRef("");
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => {
    if (!receipt || consumedReceipt.current === receipt.id) return;
    consumedReceipt.current = receipt.id;
    if (receipt.accepted) {
      setEntries((old) => old.filter((e) => e.id !== receipt.entryId));
      setNotice(
        t(
          "已交给下方原表单，尚未保存、发布或归档。请在原流程继续办理。",
          "Đã chuyển tới biểu mẫu bên dưới, chưa lưu, đăng hay lưu hồ sơ. Tiếp tục trong luồng gốc.",
        ),
      );
    } else
      setNotice(
        t(
          "本次未交付，文件仍在待处理区，可核对后重试。",
          "Chưa chuyển; tệp vẫn chờ xử lý, kiểm tra rồi thử lại.",
        ),
      );
  }, [receipt, t]);
  useUnsavedChanges(reading || entries.length > 0);
  if (!canReadIntake(role)) return null;
  const disabled = busy || reading || !!pendingEntry;
  const read = async (files: File[]) => {
    if (lock.current || busy || pendingEntry) return;
    if (!synthetic) {
      setNotice(
        t(
          "请先确认仅使用合成资料；刚才文件未读取。",
          "Xác nhận chỉ dùng dữ liệu tổng hợp; tệp vừa chọn chưa được đọc.",
        ),
      );
      return;
    }
    if (
      !intakeBatchAllowed(
        entries.map((e) => e.file),
        files,
      )
    ) {
      setNotice(
        t(
          "待处理区最多 10 份，合计不超过 10 MiB；请先处理或移除。",
          "Tối đa 10 tệp chờ, tổng không quá 10 MiB; xử lý hoặc bỏ bớt trước.",
        ),
      );
      return;
    }
    lock.current = true;
    setReading(true);
    onReading(true);
    setNotice("");
    try {
      for (const file of files) {
        const result = await readIntakeSuggestion(role, synthetic, file);
        if (!live.current) return;
        setEntries((old) => [
          ...old,
          {
            id: crypto.randomUUID(),
            file,
            result,
            choice: result.ok ? result.suggestion.recommended : "",
          },
        ]);
      }
    } finally {
      lock.current = false;
      if (live.current) {
        setReading(false);
        onReading(false);
      }
    }
  };
  const purposeName = (purpose: IntakePurpose) =>
    purpose === "knowledge"
      ? t("公司知识", "Tri thức công ty")
      : purpose === "employee"
        ? t("员工材料", "Hồ sơ nhân viên")
        : t("员工名单", "Danh sách nhân viên");
  const reason = (result: IntakeReadResult) => {
    if (!result.ok)
      return {
        denied: t("当前身份不可读取", "Vai trò không được đọc"),
        confirmation: t("尚未确认合成资料", "Chưa xác nhận dữ liệu tổng hợp"),
        format: t(
          "未处理：仅支持 TXT / MD / CSV",
          "Chưa xử lý: chỉ TXT / MD / CSV",
        ),
        size: t(
          "未处理：空文件、超过 2 MiB 或文件名超过 180 字符",
          "Chưa xử lý: tệp rỗng, quá 2 MiB hoặc tên quá 180 ký tự",
        ),
        encoding: t(
          "未处理：请另存为 UTF-8 后重试",
          "Chưa xử lý: lưu lại UTF-8 rồi thử",
        ),
        text: t(
          "未处理：文本为空、含异常字符或 CSV 格式不完整",
          "Chưa xử lý: văn bản rỗng, ký tự lỗi hoặc CSV không hoàn chỉnh",
        ),
        read: t(
          "读取失败，可移除后重新选择原文件",
          "Đọc thất bại; bỏ rồi chọn lại tệp gốc",
        ),
      }[result.error];
    return {
      knowledge: t(
        "正文匹配知识分类关键词，需人工核对后办理",
        "Nội dung khớp từ khóa tri thức; cần kiểm tra trước khi xử lý",
      ),
      employee: t(
        "发现单人标签字段，仍需在原表单选人并核对",
        "Có trường nhãn một người; vẫn phải chọn và kiểm tra trong biểu mẫu gốc",
      ),
      "personal-review": t(
        "疑似个人材料，归属或格式需核实；不进入共享知识",
        "Có thể là hồ sơ cá nhân, cần xác minh chủ sở hữu/định dạng; không vào tri thức chung",
      ),
      roster: t(
        "发现名单表头；在原审核台重新选择此 CSV，本入口不带入名单",
        "Có tiêu đề danh sách; chọn lại CSV trong bàn kiểm tra gốc, không chuyển danh sách tại đây",
      ),
      unknown: t(
        "用途不明确，请人工指定；未作隐私审查结论",
        "Chưa rõ mục đích; chọn thủ công, chưa kết luận kiểm tra riêng tư",
      ),
      restricted: t(
        "疑似受限资料，当前身份无对应办理权限；未查询个人档案",
        "Có thể là tài liệu hạn chế; vai trò không được xử lý, chưa tra hồ sơ cá nhân",
      ),
      "material-limit": t(
        "疑似个人材料但超过 64 KiB；请拆分后走原核对",
        "Có thể là hồ sơ cá nhân nhưng quá 64 KiB; tách rồi kiểm tra theo luồng gốc",
      ),
    }[result.suggestion.reason];
  };
  return (
    <section
      className="panel fi-unified"
      aria-label={t("统一上传与分流", "Tải lên và phân luồng")}
    >
      <h2>
        {t("上传资料，确认后继续办理", "Tải tài liệu, xác nhận rồi xử lý")}
      </h2>
      <p>
        {t(
          "本地规则建议，不是实时 AI/OCR。未命中敏感词不代表安全，仍须人工核对。未保存文件仅在本页暂存，刷新或离开后不会恢复。",
          "Gợi ý theo quy tắc cục bộ, không phải AI/OCR trực tiếp. Không có từ khóa nhạy cảm không đồng nghĩa an toàn; vẫn cần kiểm tra. Tệp chưa lưu chỉ tạm giữ ở trang này, không khôi phục sau tải lại hay rời trang.",
        )}
      </p>
      <label className="em-check">
        <input
          type="checkbox"
          checked={synthetic}
          disabled={disabled}
          onChange={(e) => setSynthetic(e.target.checked)}
        />
        {t(
          "仅使用合成资料，不含真实个人资料",
          "Chỉ dùng dữ liệu tổng hợp, không có dữ liệu cá nhân thật",
        )}
      </label>
      <label
        className="k-drop fi-unified-drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void read(Array.from(e.dataTransfer.files));
        }}
      >
        <strong>
          {t("拖入资料，逐份确认用途", "Kéo tài liệu, xác nhận từng mục đích")}
        </strong>
        <span>
          {t(
            "UTF-8 TXT / MD / CSV · 最多 10 份 / 10 MiB；员工材料仍限 64 KiB/份",
            "UTF-8 TXT / MD / CSV · 10 tệp / 10 MiB; hồ sơ nhân viên vẫn tối đa 64 KiB/tệp",
          )}
        </span>
        <input
          type="file"
          multiple
          accept=".txt,.md,.csv"
          aria-label={t("选择待分流资料", "Chọn tài liệu cần phân luồng")}
          disabled={!synthetic || disabled}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            void read(files);
          }}
        />
      </label>
      {reading && (
        <p role="status">
          {t("正在本地读取，尚未保存…", "Đang đọc cục bộ, chưa lưu…")}
        </p>
      )}
      {notice && (
        <p role="status" className="fi-drop-note">
          {notice}
        </p>
      )}
      <ul className="fi-pending">
        {entries.map((entry) => (
          <li key={entry.id}>
            <strong>{entry.file.name}</strong>
            <p>
              {reason(entry.result)}
              {entry.result.ok && entry.result.suggestion.category
                ? ` · ${t(...knowledgeCategories[entry.result.suggestion.category])}`
                : ""}
            </p>
            {entry.result.ok && entry.result.suggestion.purposes.length > 0 && (
              <div className="fi-pending-actions">
                <label>
                  {t("本份资料用途", "Mục đích tệp này")}
                  <select
                    aria-label={`${t("用途", "Mục đích")}: ${entry.file.name}`}
                    value={entry.choice}
                    disabled={disabled}
                    onChange={(e) => {
                      const choice = e.target.value as IntakePurpose | "";
                      setEntries((old) =>
                        old.map((item) =>
                          item.id === entry.id ? { ...item, choice } : item,
                        ),
                      );
                    }}
                  >
                    <option value="">
                      {t("人工选择用途", "Chọn mục đích thủ công")}
                    </option>
                    {entry.result.suggestion.purposes.map((p) => (
                      <option key={p} value={p}>
                        {purposeName(p)}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="button primary"
                  disabled={disabled || !synthetic || !entry.choice}
                  onClick={() => {
                    if (
                      !entry.choice ||
                      !entry.result.ok ||
                      !entry.result.suggestion.purposes.includes(entry.choice)
                    )
                      return;
                    if (entry.choice === "roster") onRoster();
                    else onDeliver(entry.id, entry.choice, entry.file);
                  }}
                >
                  {entry.choice === "roster"
                    ? t(
                        "打开原审核台（需重新选文件）",
                        "Mở bàn kiểm tra gốc (chọn lại tệp)",
                      )
                    : t(
                        "确认用途，交给原表单",
                        "Xác nhận, chuyển tới biểu mẫu gốc",
                      )}
                </button>
              </div>
            )}
            <button
              type="button"
              className="button"
              disabled={disabled}
              onClick={() =>
                setEntries((old) => old.filter((item) => item.id !== entry.id))
              }
            >
              {t("移除", "Bỏ")}
            </button>
            {pendingEntry === entry.id && (
              <p role="status">
                {t(
                  "等待下方原表单接收；员工材料请先选人并确认合成资料。",
                  "Chờ biểu mẫu bên dưới nhận; với hồ sơ nhân viên, chọn người và xác nhận dữ liệu tổng hợp trước.",
                )}
                <button
                  type="button"
                  className="button"
                  disabled={busy || reading}
                  onClick={onCancel}
                >
                  {t("取消本次交付", "Hủy lần chuyển này")}
                </button>
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
