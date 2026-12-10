import test from "node:test";
import assert from "node:assert/strict";
import { createFlow, roles } from "../src/workflow";
import {
  handoverTarget,
  reviewGroup,
  taskTarget,
  vendorProgress,
  workQueue,
} from "../src/presentation";

test("manager queue includes the ready handover once, alongside pending decisions", () => {
  const flow = structuredClone(createFlow());
  flow.handover.stage = "ready";
  const queue = workQueue(flow, "manager");
  assert.equal(
    queue.length,
    flow.tasks.filter((t) => t.status === "approval" && t.id !== "AD-021")
      .length + 1,
  );
  assert.equal(queue.filter((t) => t.id === "AD-021").length, 1);
  assert.equal(queue.find((t) => t.id === "AD-021")?.owner, roles.manager.name);
  assert.equal(workQueue(flow, "employee").length, 0);
});

test("handover is actionable in the appropriate stage, never duplicated by legacy task", () => {
  const flow = structuredClone(createFlow());
  assert.equal(
    workQueue(flow, "manager").some((t) => t.id === "AD-021"),
    false,
  );
  assert.equal(
    workQueue(flow, "successor").filter((t) => t.id === "AD-021").length,
    1,
  );
  flow.handover.stage = "confirmed";
  assert.equal(
    workQueue(flow, "successor").some((t) => t.id === "AD-021"),
    false,
  );
});

test("work queue uses current ownership, excludes completed work, does not mutate facts", () => {
  const flow = structuredClone(createFlow());
  const before = structuredClone(flow);
  workQueue(flow, "hr");
  assert.deepEqual(flow, before);
  const task = flow.tasks.find((t) => t.id === "AD-018")!;
  task.owner = roles.successor.name;
  assert.equal(
    workQueue(flow, "hr").some((t) => t.id === task.id),
    false,
  );
  assert.equal(
    workQueue(flow, "successor").some((t) => t.id === task.id),
    true,
  );
  task.status = "done";
  assert.equal(
    workQueue(flow, "successor").some((t) => t.id === task.id),
    false,
  );
});

test("review categories are exclusive and errors take precedence over duplicates", () => {
  assert.equal(reviewGroup({ error: "", duplicate: false }), "valid");
  assert.equal(reviewGroup({ error: "", duplicate: true }), "duplicate");
  for (const error of ["conflict", "sameName", "repeated"])
    assert.equal(reviewGroup({ error, duplicate: true }), "conflict");
  for (const error of ["date", "missing", "columns", "dictionary"])
    assert.equal(reviewGroup({ error, duplicate: true }), "issue");
});

test("selected handover item opens its exact original batch or knowledge directory", () => {
  const flow = structuredClone(createFlow());
  assert.deepEqual(
    handoverTarget(
      flow,
      flow.handover.items.find((i) => i.id === "onboarding")!,
    ),
    { page: "onboarding", batchId: "ONB-1202" },
  );
  assert.deepEqual(
    handoverTarget(
      flow,
      flow.handover.items.find((i) => i.id === "vendor")!,
    ),
    { page: "vendor" },
  );
  assert.deepEqual(
    handoverTarget(
      flow,
      flow.handover.items.find((i) => i.id === "calendar")!,
    ),
    { page: "knowledge" },
  );
  assert.equal(
    handoverTarget(flow, { ...flow.handover.items[0], taskId: "missing" }),
    null,
  );
  assert.equal(taskTarget(flow, "missing"), null);
});

test("vendor current facts change with evidence, retaining historical handover gaps", () => {
  const flow = structuredClone(createFlow());
  flow.handover.items[0].status = "gap";
  flow.handover.items[0].note = "missing invoice when received";
  assert.match(vendorProgress(flow)[0], /尚缺发票/);
  flow.vendor.invoice = "DEMO-INV-11";
  assert.doesNotMatch(vendorProgress(flow)[0], /尚缺发票/);
  flow.vendor.checked = true;
  assert.match(vendorProgress(flow)[0], /已核对/);
  flow.vendor.sent = true;
  assert.match(vendorProgress(flow)[0], /等待人工财务确认/);
  flow.vendor.financeRef = "DEMO-FIN-11";
  assert.match(vendorProgress(flow)[0], /等待经办人/);
  flow.tasks.find((t) => t.id === "AD-018")!.status = "done";
  assert.match(vendorProgress(flow)[0], /不代表本系统执行付款/);
  assert.equal(flow.handover.items[0].note, "missing invoice when received");
});
