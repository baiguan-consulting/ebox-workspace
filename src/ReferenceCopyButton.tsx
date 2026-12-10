import { useEffect, useRef, useState } from "react";
import { useWorkspace } from "./context";
import {
  copyReferenceText,
  type ReferenceCopyResult,
} from "./referenceClipboard";

export function ReferenceCopyButton({
  text,
  available = true,
  label,
}: {
  text: string;
  available?: boolean;
  label: [string, string];
}) {
  const { role, t } = useWorkspace();
  const [pending, setPending] = useState(false);
  const [attempt, setAttempt] = useState<{
    epoch: number;
    result: ReferenceCopyResult;
  }>();
  const lock = useRef(false);
  const mounted = useRef(false);
  const current = useRef({ text, available, role, epoch: 0 });
  if (
    current.current.text !== text ||
    current.current.available !== available ||
    current.current.role !== role
  )
    current.current = {
      text,
      available,
      role,
      epoch: current.current.epoch + 1,
    };
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const outcome =
    available && attempt?.epoch === current.current.epoch
      ? attempt.result
      : undefined;
  return (
    <div className="reference-copy">
      <button
        type="button"
        className="button"
        disabled={!available || pending || !text.trim()}
        onClick={async () => {
          if (
            lock.current ||
            !current.current.available ||
            !current.current.text.trim()
          )
            return;
          lock.current = true;
          setPending(true);
          setAttempt(undefined);
          const { text: snapshot, epoch } = current.current;
          const result = await copyReferenceText(snapshot, (value) => {
            if (
              typeof navigator === "undefined" ||
              !navigator.clipboard?.writeText
            )
              return Promise.reject(new Error("CLIPBOARD_UNAVAILABLE"));
            return navigator.clipboard.writeText(value);
          });
          lock.current = false;
          if (!mounted.current) return;
          setPending(false);
          // A late write cannot be cancelled, but cannot confirm a different reference.
          if (current.current.epoch === epoch && current.current.available)
            setAttempt({ epoch, result });
        }}
      >
        {pending
          ? t("正在完成已发起的复制…", "Đang hoàn tất lần sao chép đã bắt đầu…")
          : t(...label)}
      </button>
      <p className="muted small" role="status">
        {outcome === "copied"
          ? t(
              "引用已复制；只是点击时的快照，不代表材料核验或业务已提交。",
              "Đã sao chép tham chiếu; chỉ là bản tại lúc bấm, không xác nhận hồ sơ hay gửi nghiệp vụ.",
            )
          : outcome === "manual"
            ? t(
                "未能自动复制，请手动选取上方只读引用后复制；未确认剪贴板写入成功。",
                "Không thể tự sao chép; chọn tham chiếu chỉ đọc phía trên rồi sao chép thủ công. Chưa xác nhận ghi bảng nhớ tạm thành công.",
              )
            : t(
                "仅复制上方引用；版本变化不会更新或撤回已发起的剪贴板写入。仅向有权接收的地方粘贴。",
                "Chỉ sao chép tham chiếu phía trên; đổi phiên bản không cập nhật hay thu hồi lần ghi bảng nhớ tạm đã bắt đầu. Chỉ dán vào nơi được phép nhận.",
              )}
      </p>
    </div>
  );
}
