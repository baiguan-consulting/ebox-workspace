import test from "node:test";
import assert from "node:assert/strict";
import {
  assignEmployeeReports,
  emptyEmployeeAccess,
  readEmployeeDirectory,
} from "../src/employeeAccess";
import { canOpenMaterialReview } from "../src/materialBridge";
import {
  newProfessionalSession,
  professionalFrame,
} from "../src/professionalFoundation";
import { newTalentSession, talentFrame } from "../src/talentAnalysis";
import { createFlow } from "../src/workflow";

test("P1 manager relationship does not confer material, payroll, or talent authority", () => {
  const workspace = "b2:cross-domain-synthetic";
  const flow = createFlow();
  const access = assignEmployeeReports(
    "hr",
    true,
    workspace,
    emptyEmployeeAccess(workspace),
    flow,
    ["VN-007"],
    0,
  );

  assert.equal(
    readEmployeeDirectory("manager", true, workspace, access, flow, "list")
      .length,
    1,
  );
  assert.equal(
    canOpenMaterialReview("manager", flow, {
      kind: "employee",
      employeeId: "VN-007",
    }),
    false,
  );
  assert.equal(
    professionalFrame(
      newProfessionalSession(workspace),
      "manager",
      workspace,
      true,
      Date.parse("2026-12-09T03:00:00Z"),
    ),
    null,
  );
  assert.equal(
    talentFrame(
      newTalentSession(workspace),
      "manager",
      workspace,
      true,
      Date.parse("2026-12-09T03:00:00Z"),
    ),
    null,
  );
});
