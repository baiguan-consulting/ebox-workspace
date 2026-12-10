import type { FlowState, Role } from "./workflow";
import { roles } from "./workflow";
import { workQueue, type QueueEntry } from "./presentation";
import { batchBlockers, batchCounts } from "./onboardingRules";
import { rosterQueueEntries } from "./documentQueue";
import {
  evaluationCurrent,
  latestEvaluation,
  reportCurrent,
  recruitmentKey,
  validRecruitment,
  type RecruitActor,
  type RecruitmentState,
} from "./recruitment";
import { recruitmentToken, sameRecruitmentToken } from "./recruitmentHandoff";
import { jobSeeds } from "./recruitmentData";

export type RecruitmentRead =
  | { status: "ready"; state: RecruitmentState }
  | { status: "missing" | "blocked" };
export function readQueueRecruitment(
  storage: Pick<Storage, "getItem">,
  demo: string | null,
): RecruitmentRead {
  try {
    const raw = storage.getItem(recruitmentKey(demo));
    if (raw === null) return { status: "missing" };
    const parsed: unknown = JSON.parse(raw);
    return validRecruitment(parsed)
      ? { status: "ready", state: parsed }
      : { status: "blocked" };
  } catch {
    return { status: "blocked" };
  }
}
export type HomeTarget =
  | { kind: "task"; id: string }
  | { kind: "batch"; id: string }
  | { kind: "handover" }
  | { kind: "roster"; id: string; version: number }
  | {
      kind: "recruitment";
      tab: "job" | "interview" | "compare";
      job: string;
      candidate?: string;
      actor: RecruitActor;
      revision: number;
    };
export type HomeEntry = QueueEntry & {
  key: string;
  target: HomeTarget;
  handling: "mine" | "other";
  handler?: string;
};

// A transient projection of original objects, never a second task store.
export function workspaceQueue(
  flow: FlowState,
  role: Role,
  source: RecruitmentRead,
  readFailed = false,
): HomeEntry[] {
  if (role === "employee" || readFailed) return [];
  const entries: HomeEntry[] = workQueue(flow, role).map((entry) => {
    const batch = flow.batches.find((b) => b.taskId === entry.id);
    const target: HomeTarget =
      entry.id === "AD-021"
        ? { kind: "handover" }
        : batch
          ? { kind: "batch", id: batch.id }
          : { kind: "task", id: entry.id };
    const owner =
      entry.status === "approval" ? roles.manager.name : entry.owner;
    const out: HomeEntry = {
      id: entry.id,
      zh: entry.zh,
      vi: entry.vi,
      type: entry.type,
      due: entry.due,
      version: entry.version,
      status: entry.status,
      nextZh: entry.nextZh,
      nextVi: entry.nextVi,
      key: `task:${entry.id}`,
      target,
      owner,
      handler: entry.owner,
      handling: owner === roles[role].name ? "mine" : "other",
    };
    if (batch && entry.status === "progress") {
      const task = flow.tasks.find((t) => t.id === batch.taskId)!;
      if (
        task.approvalDecision === "approved" &&
        task.decisionVersion === task.version
      ) {
        const counts = batchCounts(batch),
          blockers = batchBlockers(batch, flow);
        out.nextZh = counts.unresolved
          ? `原批次 ${batch.id}：${counts.unresolved} 人待到岗 / 延期，人工登记结果；不自动转在职`
          : blockers.length
            ? `原批次 ${batch.id}：${blockers.map((b) => b[0]).join("；")}，继续原材料办理`
            : `原批次 ${batch.id}：核对结果后明确办结`;
        out.nextVi = counts.unresolved
          ? `Đợt gốc ${batch.id}: ${counts.unresolved} người chờ / hoãn; ghi kết quả thủ công, không tự chuyển đang làm`
          : blockers.length
            ? `Đợt gốc ${batch.id}: ${blockers.map((b) => b[1]).join("; ")}; tiếp tục hồ sơ gốc`
            : `Đợt gốc ${batch.id}: kiểm tra kết quả rồi xác nhận hoàn tất`;
      } else {
        out.nextZh = `原批次 ${batch.id}：保存准备依据，再明确提交审批`;
        out.nextVi = `Đợt gốc ${batch.id}: lưu căn cứ chuẩn bị rồi gửi duyệt`;
      }
    }
    if (out.handling === "other") {
      out.nextZh = `等待 ${owner} 处理；可打开原记录核对进度，不代办`;
      out.nextVi = `Chờ ${owner} xử lý; có thể mở bản gốc xem tiến độ, không làm thay`;
    }
    return out;
  });
  for (const batch of flow.batches) {
    const task = flow.tasks.find((t) => t.id === batch.taskId);
    const open =
      batch.materials?.filter(
        (m) => m.kind === "followup" && m.status === "open",
      ) || [];
    if (
      task?.status !== "done" ||
      task.owner !== roles[role].name ||
      !open.length
    )
      continue;
    entries.push({
      id: task.id,
      version: task.version,
      type: "hr",
      status: "done",
      owner: task.owner,
      key: `followup:${batch.id}`,
      target: { kind: "batch", id: batch.id },
      handling: "mine",
      zh: `${batch.id} · 已办结批次的材料后补`,
      vi: `${batch.id} · Bổ sung hồ sơ sau hoàn tất`,
      due:
        open
          .map((m) => m.due)
          .filter(Boolean)
          .sort()[0] || task.due,
      nextZh: `${open.length} 项原材料未齐；回原批次后补，不重开批次或重复创建人员`,
      nextVi: `${open.length} mục hồ sơ gốc chưa đủ; bổ sung tại đợt gốc, không mở lại hay tạo người lần nữa`,
    });
  }
  for (const r of rosterQueueEntries(role, flow.imports, readFailed) || []) {
    const record = flow.imports!.find((d) => d.id === r.id)!;
    const receipt = record.recruitment?.at(-1);
    const token =
      receipt && source.status === "ready"
        ? recruitmentToken(source.state, receipt.candidateId)
        : null;
    const stale =
      !!receipt &&
      source.status === "ready" &&
      (!token || !sameRecruitmentToken(token, receipt));
    entries.push({
      key: `roster:${r.id}`,
      id: r.id,
      zh: r.source,
      vi: r.source,
      type: "roster",
      owner: roles.hr.name,
      due: "",
      version: r.version,
      status: "progress",
      handling: "mine",
      target: stale
        ? {
            kind: "recruitment",
            tab: "compare",
            job: "hr",
            candidate: receipt!.candidateId,
            actor: "coordinator",
            revision: source.status === "ready" ? source.state.revision : 0,
          }
        : { kind: "roster", id: r.id, version: r.version },
      nextZh: stale
        ? "招聘依据已变化，回精确候选人报告核对；仍是同一份审核，不新建或丢弃修正"
        : `${r.remaining} 行待审核（含重复 / 问题行，不等于新增人数）；打开原保存记录${receipt && source.status !== "ready" ? "；招聘依据尚不可读，创建时须恢复核对" : ""}`,
      nextVi: stale
        ? "Căn cứ tuyển dụng đã đổi; về đúng báo cáo ứng viên kiểm tra, giữ cùng đợt và chỉnh sửa"
        : `${r.remaining} dòng chờ kiểm tra (gồm trùng / lỗi, không phải số người mới); mở bản đã lưu${receipt && source.status !== "ready" ? "; căn cứ tuyển dụng chưa đọc được, cần kiểm tra lại trước khi tạo" : ""}`,
    });
  }
  if (source.status === "ready") {
    const s = source.state;
    const add = (
      id: string,
      label: [string, string],
      target: Omit<
        Extract<HomeTarget, { kind: "recruitment" }>,
        "kind" | "revision"
      >,
      version: number,
    ) =>
      entries.push({
        key: `recruitment:${id}`,
        id,
        zh: `BGOne · ${label[0]}`,
        vi: `BGOne · ${label[1]}`,
        type: "recruitment",
        owner: roles[role].name,
        due: "",
        version,
        status: "progress",
        handling: "mine",
        nextZh: "回原招聘对象人工办理；不创建人员、不代替审批或决定",
        nextVi:
          "Về đối tượng tuyển dụng gốc xử lý thủ công; không tạo nhân viên, không thay duyệt hay quyết định",
        target: { ...target, kind: "recruitment", revision: s.revision },
      });
    if (role === "manager")
      for (const job of s.jobs) {
        const v = job.versions.at(-1)!;
        const title = jobSeeds.find((j) => j.id === job.id)!.title;
        if (v.status === "submitted")
          add(
            `standard:${job.id}`,
            [
              `${title[0]} · 标准待业务确认`,
              `${title[1]} · Tiêu chuẩn chờ xác nhận`,
            ],
            { tab: "job", job: job.id, actor: "owner" },
            v.version,
          );
      }
    if (role === "hr")
      for (const job of s.jobs) {
        const v = job.versions.at(-1)!;
        const title = jobSeeds.find((j) => j.id === job.id)!.title;
        if (
          v.status === "draft" ||
          (v.status === "confirmed" &&
            (!v.pack ||
              !v.materialApproved ||
              v.companyRevision !== s.companyRevision))
        )
          add(
            `standard:${job.id}`,
            v.status === "draft"
              ? [
                  `${title[0]} · 岗位标准待准备`,
                  `${title[1]} · Chuẩn bị tiêu chuẩn vị trí`,
                ]
              : [
                  `${title[0]} · 面试包 / 招聘物料待准备`,
                  `${title[1]} · Chuẩn bị bộ phỏng vấn / ấn phẩm`,
                ],
            { tab: "job", job: job.id, actor: "coordinator" },
            v.version,
          );
      }
    for (const c of s.candidates) {
      const e = latestEvaluation(c),
        record = flow.imports?.find(
          (d) => d.recruitment?.[0].candidateId === c.id,
        );
      if (role === "hr" && record) continue;
      if (role === "hr" && !record && recruitmentToken(s, c.id))
        add(
          c.id,
          [`${c.id} · 拟录用待接收`, `${c.id} · Dự định tuyển chờ tiếp nhận`],
          { tab: "compare", job: "hr", candidate: c.id, actor: "coordinator" },
          e!.id,
        );
      else if (
        role === "manager" &&
        reportCurrent(s, c) &&
        (!c.decision || c.decisionEvaluation !== e!.id)
      )
        add(
          c.id,
          [`${c.id} · 报告待人工决定`, `${c.id} · Báo cáo chờ quyết định`],
          { tab: "compare", job: "hr", candidate: c.id, actor: "decision" },
          e!.id,
        );
      else if (role === "hr" && (!c.loaded || c.checkedRevision !== c.revision))
        add(
          c.id,
          [`${c.id} · 合成材料待核对`, `${c.id} · Kiểm tra tài liệu mẫu`],
          {
            tab: "interview",
            job: "hr",
            candidate: c.id,
            actor: "coordinator",
          },
          c.revision,
        );
      else if (
        role === "hr" &&
        evaluationCurrent(s, c) &&
        e?.reviewed &&
        !e.reportReviewed
      )
        add(
          c.id,
          [`${c.id} · 报告待 HR 复核`, `${c.id} · Báo cáo chờ HR rà soát`],
          { tab: "compare", job: "hr", candidate: c.id, actor: "coordinator" },
          e.id,
        );
      else if (
        role === "successor" &&
        c.loaded &&
        c.checkedRevision === c.revision &&
        (!evaluationCurrent(s, c) || !e?.reviewed)
      )
        add(
          c.id,
          [
            `${c.id} · 材料与评价待面试官核对`,
            `${c.id} · Tài liệu và đánh giá chờ người phỏng vấn`,
          ],
          {
            tab: "interview",
            job: "hr",
            candidate: c.id,
            actor: "interviewer",
          },
          c.revision,
        );
    }
  }
  return entries.sort(
    (a, b) =>
      (a.due || "9999").localeCompare(b.due || "9999") ||
      a.key.localeCompare(b.key),
  );
}

export function resolveHomeEntry(entries: HomeEntry[], selected: HomeEntry) {
  const matches = entries.filter((e) => e.key === selected.key);
  return matches.length === 1 &&
    JSON.stringify(matches[0]) === JSON.stringify(selected)
    ? matches[0]
    : null;
}
