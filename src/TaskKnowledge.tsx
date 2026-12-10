import { useWorkspace } from "./context";
import { useKnowledge } from "./KnowledgeContext";
import {
  RecruitmentKnowledgeReference as ContextKnowledgeReference,
  type RecruitmentKnowledgeReader,
} from "./RecruitmentKnowledge";

export function TaskKnowledge({ taskId }: { taskId: string }) {
  const reader = useKnowledge();
  if (!reader) return null;
  return <TaskKnowledgeReference taskId={taskId} reader={reader} />;
}

export function TaskKnowledgeReference({
  taskId,
  reader,
}: {
  taskId: string;
  reader: RecruitmentKnowledgeReader;
}) {
  const { role, tasks, t } = useWorkspace();
  const task = tasks.find((item) => item.id === taskId);
  if (role === "employee" || !task) return null;
  return (
    <section
      className="task-knowledge-context"
      aria-label={t(
        "当前事项的知识参考",
        "Tri thức tham khảo cho công việc hiện tại",
      )}
    >
      <p className="muted small">
        {t("当前事项", "Công việc hiện tại")}: {task.id} · v{task.version} ·{" "}
        {t(task.zh, task.vi)}
      </p>
      <ContextKnowledgeReference
        key={`${role}:${task.id}`}
        reader={reader}
        context="task"
      />
    </section>
  );
}
