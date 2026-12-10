import { useEffect, useRef, useState } from "react";
import { useWorkspace } from "./context";
import { useKnowledge } from "./KnowledgeContext";
import {
  answerFromKnowledge,
  type KnowledgeAnswer,
} from "./knowledgeAnswerLogic";

export function KnowledgeAnswerPanel() {
  const k = useKnowledge();
  const { role, t } = useWorkspace();
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<{
    question: string;
    day: string;
    result: KnowledgeAnswer;
  } | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const mounted = useRef(true);
  const request = useRef(0);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  if (!k) return null;
  const ask = async () => {
    const prompt = question;
    const requestId = ++request.current;
    setPending(true);
    setError(false);
    setAnswer(null);
    try {
      const result = await k.searchFresh(prompt);
      if (!mounted.current || request.current !== requestId) return;
      setAnswer({
        question: prompt,
        day: result.day,
        result: answerFromKnowledge(result.result, prompt, result.day),
      });
    } catch {
      if (mounted.current && request.current === requestId) setError(true);
    } finally {
      if (mounted.current && request.current === requestId) setPending(false);
    }
  };
  const currentAnswer =
    answer?.question === question &&
    answer.day === k.day &&
    k.status === "ready"
      ? answer.result
      : null;
  return (
    <section className="k-answer" aria-label="KB-01 controlled answer">
      <h3>
        {t(
          "依据受控答复 · 仅摘录原文",
          "Trả lời có kiểm soát · Chỉ trích nguyên văn",
        )}
      </h3>
      <p className="muted small">
        {t(
          "只查当前角色可读、当前有效的已发布版本。所有关键词必须同时出现在同一正文行；逐字摘录并附版本/行号。不是 AI、语义理解或翻译；没有依据就转 HR。",
          "Chỉ tra phiên bản đã đăng, còn hiệu lực và vai trò hiện tại được đọc. Mọi từ khóa phải cùng xuất hiện trong một dòng nội dung; trích nguyên văn kèm phiên bản/số dòng. Không phải AI, hiểu ngữ nghĩa hay dịch; thiếu căn cứ thì hỏi HR.",
        )}
      </p>
      <label>
        {t(
          "问题 / 关键词（限 160 字、8 个词）",
          "Câu hỏi / từ khóa (tối đa 160 ký tự, 8 từ)",
        )}
        <textarea
          aria-label="KB-01 question"
          rows={2}
          maxLength={160}
          value={question}
          onChange={(event) => {
            request.current++;
            setPending(false);
            setQuestion(event.target.value);
            setAnswer(null);
            setError(false);
          }}
        />
      </label>
      <button
        className="button"
        disabled={pending || !question.trim() || k.status !== "ready"}
        onClick={() => void ask()}
      >
        {pending
          ? t("正在核对当前发布版本…", "Đang kiểm tra phiên bản hiện tại…")
          : t("查找可引用依据", "Tìm căn cứ có thể trích dẫn")}
      </button>
      {error && (
        <p role="alert">
          {t(
            "当前知识库无法重新读取；不返回旧答案，请恢复读取后重试。",
            "Không đọc lại được kho tri thức; không trả lời cũ. Khôi phục rồi thử lại.",
          )}
        </p>
      )}
      {currentAnswer?.status === "unavailable" && (
        <p role="alert">
          {t(
            "当前知识库或业务日期不可用，未生成答复。",
            "Kho tri thức hoặc ngày nghiệp vụ không khả dụng; chưa tạo trả lời.",
          )}
        </p>
      )}
      {currentAnswer?.status === "invalid-query" && (
        <p role="alert">
          {t(
            "问题条件超出允许范围；请缩短到 160 字和 8 个词以内，不会自动删词后查询。",
            "Điều kiện vượt giới hạn; rút xuống tối đa 160 ký tự và 8 từ. Không tự bỏ từ để tra cứu.",
          )}
        </p>
      )}
      {currentAnswer?.status === "no-evidence" && (
        <p role="status">
          {t(
            "当前角色可读的有效发布版本中，没有一条正文行同时支持全部关键词；不猜答，请转 HR 核实。",
            "Không có dòng nào trong phiên bản hiện hành mà vai trò này đọc được hỗ trợ đủ từ khóa; không suy đoán, hãy hỏi HR.",
          )}
        </p>
      )}
      {currentAnswer?.status === "review-original" && (
        <p role="status">
          {t(
            "命中原文过长，未截断生成答复；请打开发布版本人工核对。",
            "Dòng nguồn quá dài; không cắt ngắn để trả lời. Hãy mở bản đã đăng để kiểm tra.",
          )}
        </p>
      )}
      {!!currentAnswer?.excerpts.length && (
        <div aria-label="KB-01 evidence excerpts">
          {currentAnswer.excerpts.map((item, index) => (
            <blockquote key={`${item.reference}-${item.line}-${index}`}>
              <p>{item.quote}</p>
              <p className="k-citation">
                {t("正文第", "Dòng")} {item.line}{" "}
                {t("行 · 原文引用", "· trích nguyên văn")}
              </p>
              <pre>{item.reference}</pre>
            </blockquote>
          ))}
          <p className="muted small">
            {t(
              "答复仅由上述原文行组成；适用性与发布有效期以重新读取的知识版本为准。",
              "Trả lời chỉ gồm các dòng nguồn trên; phạm vi và hiệu lực theo phiên bản vừa đọc lại.",
            )}
          </p>
        </div>
      )}
    </section>
  );
}
