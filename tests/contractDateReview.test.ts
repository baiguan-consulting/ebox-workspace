import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceContext, type Workspace } from "../src/context";
import { ContractDateCheck } from "../src/ContractDateCheck";
import { reviewContractDates } from "../src/contractDateReview";
import type { MaterialArchive, MaterialState } from "../src/employeeMaterials";
import type { Role } from "../src/workflow";

const archive = (patch: Partial<MaterialArchive> = {}): MaterialArchive => ({
  id: "K26-current",
  kind: "contract",
  employee: {
    id: "VN-007",
    name: "PRIVATE_NAME",
    department: "quality",
    job: "qc",
    birth: "",
  },
  source: { name: "PRIVATE_FILENAME", text: "PRIVATE_RAW", format: "txt" },
  proposed: { contractStart: "2026-12-01", contractEnd: "2026-12-31" },
  evidence: [],
  reason: "PRIVATE_REASON",
  shareOwn: false,
  supersedes: "",
  at: "2026-12-07T00:00:00.000Z",
  actor: "hr",
  ...patch,
});
const review = (proposed = archive().proposed, reference = "2026-12-07") =>
  reviewContractDates(
    "hr",
    "ready",
    false,
    [archive({ proposed })],
    [],
    "K26-current",
    reference,
  )!;

for (const role of ["manager", "successor", "employee"] as const)
  test(`${role} gets no date summary even with shared contract`, () => {
    assert.equal(
      reviewContractDates(
        role,
        "ready",
        false,
        [archive({ shareOwn: true })],
        [],
        "K26-current",
        "2026-12-07",
      ),
      null,
    );
  });
for (const status of ["loading", "blocked"] as const)
  test(`${status} hides stale date summary`, () => {
    assert.equal(
      reviewContractDates(
        "hr",
        status,
        false,
        [archive()],
        [],
        "K26-current",
        "2026-12-07",
      ),
      null,
    );
  });
test("busy hides summary", () =>
  assert.equal(
    reviewContractDates(
      "hr",
      "ready",
      true,
      [archive()],
      [],
      "K26-current",
      "2026-12-07",
    ),
    null,
  ));
test("unknown complete archive ID does not fallback", () =>
  assert.equal(
    reviewContractDates(
      "hr",
      "ready",
      false,
      [archive()],
      [],
      "current",
      "2026-12-07",
    ),
    null,
  ));
test("duplicate archive IDs fail closed", () =>
  assert.equal(
    reviewContractDates(
      "hr",
      "ready",
      false,
      [archive(), archive()],
      [],
      "K26-current",
      "2026-12-07",
    ),
    null,
  ));
for (const kind of ["resume", "certificate", "registration"] as const)
  test(`${kind} does not become contract from date fields`, () =>
    assert.equal(
      reviewContractDates(
        "hr",
        "ready",
        false,
        [archive({ kind })],
        [],
        "K26-current",
        "2026-12-07",
      ),
      null,
    ));
const withdrawal: MaterialState["withdrawals"][number] = {
  archiveId: "K26-current",
  actor: "hr",
  at: "2026-12-07T00:00:00.000Z",
  reason: "PRIVATE_WITHDRAWAL",
};
test("withdrawn current contract is hidden", () =>
  assert.equal(
    reviewContractDates(
      "hr",
      "ready",
      false,
      [archive()],
      [withdrawal],
      "K26-current",
      "2026-12-07",
    ),
    null,
  ));
test("filtered-out successor still makes selected archive historical", () =>
  assert.equal(
    reviewContractDates(
      "hr",
      "ready",
      false,
      [archive(), archive({ id: "next", supersedes: "K26-current" })],
      [],
      "K26-current",
      "2026-12-07",
    ),
    null,
  ));
test("withdrawn successor never restores old date summary", () =>
  assert.equal(
    reviewContractDates(
      "hr",
      "ready",
      false,
      [archive(), archive({ id: "next", supersedes: "K26-current" })],
      [{ ...withdrawal, archiveId: "next" }],
      "K26-current",
      "2026-12-07",
    ),
    null,
  ));
test("independent same-kind archives do not supersede or merge dates", () => {
  const result = reviewContractDates(
    "hr",
    "ready",
    false,
    [
      archive(),
      archive({ id: "other", proposed: { contractEnd: "2099-01-01" } }),
    ],
    [],
    "K26-current",
    "2026-12-07",
  );
  assert.deepEqual(result?.difference, { start: -6, end: 24 });
});
for (const proposed of [
  {},
  { contractStart: "2026-12-01" },
  { contractEnd: "2026-12-31" },
])
  test(`missing dates do not infer indefinite term or zero: ${JSON.stringify(proposed)}`, () => {
    assert.equal(review(proposed).issue, "missing");
    assert.equal(review(proposed).difference, null);
  });
for (const date of [
  "",
  "2026-02-29",
  "2026-13-01",
  "2026-04-31",
  " 2026-12-01",
  "2026-12-01T00:00:00Z",
  "2026-1-01",
])
  test(`invalid saved date rejected: ${JSON.stringify(date)}`, () => {
    assert.equal(
      review({ contractStart: date, contractEnd: "2026-12-31" }).issue,
      "invalid",
    );
    assert.equal(
      review({ contractStart: "2026-12-01", contractEnd: date }).difference,
      null,
    );
  });
test("reverse dates do not calculate", () => {
  const r = review({ contractStart: "2027-01-01", contractEnd: "2026-12-31" });
  assert.equal(r.issue, "order");
  assert.equal(r.difference, null);
});
test("blank reference has no default system or B2 date", () => {
  assert.equal(review(undefined, "").issue, "reference-missing");
  assert.equal(review(undefined, "").difference, null);
});
test("invalid reference does not normalize or calculate", () => {
  assert.equal(review(undefined, "2026-02-30").issue, "reference-invalid");
  assert.equal(review(undefined, " 2026-12-07 ").difference, null);
});
test("before, on and after end are plain calendar differences", () => {
  assert.deepEqual(review(undefined, "2026-11-30").difference, {
    start: 1,
    end: 31,
  });
  assert.deepEqual(review(undefined, "2026-12-01").difference, {
    start: 0,
    end: 30,
  });
  assert.deepEqual(review(undefined, "2026-12-31").difference, {
    start: -30,
    end: 0,
  });
  assert.deepEqual(review(undefined, "2027-01-01").difference, {
    start: -31,
    end: -1,
  });
});
test("equal start and end are allowed", () =>
  assert.deepEqual(
    review({ contractStart: "2026-12-07", contractEnd: "2026-12-07" })
      .difference,
    { start: 0, end: 0 },
  ));
test("leap day and DST crossing are calendar days", () => {
  assert.deepEqual(
    review(
      { contractStart: "2024-02-28", contractEnd: "2024-03-01" },
      "2024-02-29",
    ).difference,
    { start: -1, end: 1 },
  );
  assert.deepEqual(
    review(
      { contractStart: "2026-03-07", contractEnd: "2026-03-09" },
      "2026-03-08",
    ).difference,
    { start: -1, end: 1 },
  );
});
test("early and late four digit years calculate without year-1900 shift", () =>
  assert.deepEqual(
    review(
      { contractStart: "0001-01-01", contractEnd: "9999-12-31" },
      "0001-01-01",
    ).difference,
    { start: 0, end: 3652058 },
  ));
test("projection contains no original file, person, evidence or internal notes; inputs unchanged", () => {
  const records = [archive()];
  const before = JSON.stringify(records);
  const result = reviewContractDates(
    "hr",
    "ready",
    false,
    records,
    [],
    "K26-current",
    "2026-12-07",
  );
  assert.ok(!JSON.stringify(result).includes("PRIVATE"));
  assert.equal(JSON.stringify(records), before);
});
for (const role of ["hr", "manager", "successor", "employee"] as Role[])
  test(`component collapsed and role-gated: ${role}`, () => {
    const html = renderToStaticMarkup(
      createElement(
        WorkspaceContext.Provider,
        { value: { role, t: (zh: string) => zh } as Workspace },
        createElement(ContractDateCheck, {
          archiveId: "K26-current",
          archives: [archive()],
          withdrawals: [],
          status: "ready",
          busy: false,
          reference: "2026-12-07",
          onReference: () => {
            throw Error("No write during render");
          },
        }),
      ),
    );
    if (role !== "hr") assert.equal(html, "");
    else {
      assert.ok(html.includes("合同日期核对"));
      assert.ok(!html.includes(" open="));
      assert.ok(!html.includes("PRIVATE") && !html.includes("2026-12-07"));
    }
  });
