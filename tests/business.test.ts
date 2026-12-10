import test from "node:test";
import assert from "node:assert/strict";
import { decideApproval, transferResponsibility } from "../src/business";
import { initialEmployees, initialTasks, sampleCsv } from "../src/data";
import {
  importFields,
  readRoster,
  reviewRoster,
  suggestedMapping,
} from "../src/importer";
import { csvCell, parseCsv } from "../src/storage";

test("Vietnamese template maps all six columns and keeps names unchanged", () => {
  const { headers, rows } = readRoster(sampleCsv);
  const map = suggestedMapping(headers);
  assert.equal(new Set(Object.values(map)).size, 6);
  assert.ok(importFields.every((f) => map[f] >= 0));
  const output = reviewRoster(
    rows,
    map,
    initialEmployees,
    "sample.csv",
    "2026-11-30",
  );
  assert.equal(output[0].employee.name, "Nguyễn Văn Hải");
  assert.equal(output[0].employee.department, "production");
  assert.equal(output[0].employee.status, "incoming");
  assert.ok(output.every((x) => !x.error && !x.duplicate));
});
test("reimport is skipped, not duplicated", () => {
  const { headers, rows } = readRoster(sampleCsv);
  const map = suggestedMapping(headers);
  const first = reviewRoster(
    rows,
    map,
    initialEmployees,
    "sample.csv",
    "2026-11-30",
  );
  const second = reviewRoster(
    rows,
    map,
    [...initialEmployees, ...first.map((x) => x.employee)],
    "sample.csv",
    "2026-11-30",
  );
  assert.ok(second.every((x) => x.duplicate && !x.error));
});
test("conflicting employee ID does not overwrite master record", () => {
  const { headers, rows } = readRoster(sampleCsv);
  rows[0][0] = "VN-001";
  assert.equal(
    reviewRoster(
      rows,
      suggestedMapping(headers),
      initialEmployees,
      "s.csv",
      "2026-11-30",
    )[0].error,
    "conflict",
  );
});
test("same name with different ID requires human verification", () => {
  const { headers, rows } = readRoster(sampleCsv);
  rows[0][1] = initialEmployees[0].name;
  assert.equal(
    reviewRoster(
      rows,
      suggestedMapping(headers),
      initialEmployees,
      "s.csv",
      "2026-11-30",
    )[0].error,
    "sameName",
  );
});
test("impossible dates and unknown department are not silently accepted", () => {
  const { headers, rows } = readRoster(sampleCsv);
  rows[0][4] = "2001-02-30";
  rows[1][2] = "Unknown";
  const output = reviewRoster(
    rows,
    suggestedMapping(headers),
    initialEmployees,
    "s.csv",
    "2026-11-30",
  );
  assert.equal(output[0].error, "date");
  assert.equal(output[1].error, "dictionary");
});
test("duplicates within a batch are flagged", () => {
  const { headers, rows } = readRoster(sampleCsv);
  rows[1][0] = rows[0][0];
  assert.equal(
    reviewRoster(
      rows,
      suggestedMapping(headers),
      initialEmployees,
      "s.csv",
      "2026-11-30",
    )[1].error,
    "repeated",
  );
});
test("CSV handles BOM, escaped quotes, CRLF and multiline fields", () => {
  assert.deepEqual(
    parseCsv('\ufeffa,b\r\n"x,y","hello ""world""\nsecond line"\r\n'),
    [
      ["a", "b"],
      ["x,y", 'hello "world"\nsecond line'],
    ],
  );
  assert.throws(() => parseCsv('a,b\n"open,b'));
});
test("CSV export neutralizes spreadsheet formulas", () => {
  assert.equal(csvCell("=SUM(A1:A2)"), '"\'=SUM(A1:A2)"');
  assert.equal(csvCell("Nguyễn Văn Hải"), '"Nguyễn Văn Hải"');
});
test("roster limits and decoding errors are explicit", () => {
  assert.throws(() => readRoster("a,b"));
  assert.throws(() => readRoster("a,b\n\ufffd,c"));
  assert.throws(() => readRoster("a,b\n" + "1,2\n".repeat(201)));
});
test("approval moves to in-progress, never completes the underlying case", () => {
  const task = initialTasks[0];
  const result = decideApproval(task, task.version, false)!;
  assert.equal(result.status, "progress");
  assert.equal(result.approvalDecision, "approved");
  assert.equal(result.decisionVersion, task.version);
  assert.equal(task.status, "approval");
  assert.equal(result.history.length, task.history.length + 1);
});
test("old versions, repeat approval and empty return reason are rejected", () => {
  const task = initialTasks[0];
  assert.equal(decideApproval(task, 2, false), null);
  assert.equal(decideApproval(task, 1, true, ""), null);
  const result = decideApproval(task, 1, true, "补材料")!;
  assert.equal(result.status, "returned");
  assert.equal(decideApproval(result, 1, false), null);
});
test("handover changes responsibility but preserves original case statuses and IDs", () => {
  const result = transferResponsibility(initialTasks, "Trần Thị Linh");
  assert.equal(result.length, initialTasks.length);
  for (const id of ["HR-026", "AD-018"]) {
    const before = initialTasks.find((t) => t.id === id)!;
    const after = result.find((t) => t.id === id)!;
    assert.equal(after.status, before.status);
    assert.equal(after.due, before.due);
    assert.equal(after.owner, "Trần Thị Linh");
  }
  assert.equal(result.find((t) => t.id === "AD-021")?.status, "done");
  assert.deepEqual(transferResponsibility(result, "Trần Thị Linh"), result);
});
