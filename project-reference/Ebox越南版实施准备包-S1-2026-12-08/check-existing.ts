import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { initialEmployees } from "../crossleaf-workspace/src/data";
import {
  categorySuggestion,
  emptyKnowledge,
  inspectText,
  runKnowledge,
  type KnowledgeCommand,
  type KnowledgeState,
  type Editor,
} from "../crossleaf-workspace/src/knowledge";
import { searchKnowledge } from "../crossleaf-workspace/src/knowledgeSearch";
import {
  archiveMaterial,
  emptyMaterials,
  extractMaterial,
  matchMaterial,
  materialConflict,
  visibleMaterials,
  withdrawMaterial,
  type MaterialSource,
} from "../crossleaf-workspace/src/employeeMaterials";
import { canChooseIntake } from "../crossleaf-workspace/src/fileIntake";

// Read-only domain compatibility checks: no store, browser, network or application edits.
const root = path.dirname(fileURLToPath(import.meta.url));
const files = path.join(root, "fixtures", "files");
const text = (name: string) => fs.readFileSync(path.join(files, name), "utf8");
const source = (name: string): MaterialSource => ({
  name,
  format: "txt",
  text: text(name),
});
const checks: { name: string; passed: boolean; error?: string }[] = [];
const check = (name: string, fn: () => void) => {
  try {
    fn();
    checks.push({ name, passed: true });
  } catch (error) {
    checks.push({ name, passed: false, error: (error as Error).message });
  }
};
const employee = initialEmployees.find((e) => e.id === "VN-007")!;
const initialSnapshot = JSON.stringify(initialEmployees);

check("existing employee snapshot binding", () => {
  assert.equal(employee.name, "Bùi Thị Ngọc");
  assert.equal(employee.birth, "2002-01-09");
  assert.equal(employee.department, "quality");
});
check("bus text uses existing welfare category rule", () => {
  assert.equal(
    categorySuggestion(text("bus-schedule.md"))?.category,
    "welfare",
  );
  assert.equal(
    inspectText("bus-schedule.md", text("bus-schedule.md"), "md"),
    text("bus-schedule.md"),
  );
});
check("private bus file refused by existing K1 sensitive filter", () => {
  assert.throws(() =>
    inspectText("private-bus-list.md", text("private-bus-list.md"), "md"),
  );
});
check(
  "resume retains source date while identifying current synthetic employee",
  () => {
    const result = extractMaterial(source("employee-007-resume.txt"));
    assert.equal(result.employeeId, "VN-007");
    assert.equal(
      result.evidence.find((e) => e.field === "birth")?.value,
      "2002-01-10",
    );
  },
);
check(
  "existing matcher and conflict rule do not silently change main record",
  () => {
    const evidence = matchMaterial(source("employee-007-resume.txt"), employee);
    assert.equal(
      materialConflict(
        employee,
        "birth",
        evidence.find((e) => e.field === "birth")!.value,
      ),
      true,
    );
    assert.equal(employee.birth, "2002-01-09");
  },
);
check("registration fixture matches existing birth and department", () => {
  const evidence = matchMaterial(
    source("employee-007-registration.txt"),
    employee,
  );
  assert.equal(
    materialConflict(
      employee,
      "birth",
      evidence.find((e) => e.field === "birth")!.value,
    ),
    false,
  );
  assert.equal(
    materialConflict(
      employee,
      "department",
      evidence.find((e) => e.field === "department")!.value,
    ),
    false,
  );
});
check("mixed-person document rejected by existing K2 parser", () => {
  assert.throws(() => extractMaterial(source("mixed-persons.txt")));
});
check("wrong employee match rejected", () => {
  assert.throws(() =>
    matchMaterial(
      source("employee-007-resume.txt"),
      initialEmployees.find((e) => e.id === "VN-008")!,
    ),
  );
});

let materials = emptyMaterials();
check(
  "contract archive can be constructed purely in memory through original command",
  () => {
    const s = source("employee-007-contract.txt");
    const proposed = Object.fromEntries(
      extractMaterial(s).evidence.map((e) => [e.field, e.value]),
    );
    materials = archiveMaterial(
      materials,
      "hr",
      employee,
      {
        source: s,
        kind: "contract",
        proposed,
        reason: "合成样本纯函数验证，不写库",
        shareOwn: true,
        supersedes: "",
        synthetic: true,
        confirmedPerson: true,
      },
      "2026-12-08T02:00:00.000Z",
    );
    assert.equal(materials.archives.length, 1);
  },
);
check("existing HR and self share rules retain current behavior", () => {
  assert.equal(visibleMaterials(materials, "hr", "VN-007").length, 1);
  assert.equal(visibleMaterials(materials, "employee", "VN-007").length, 1);
  assert.equal(visibleMaterials(materials, "employee", "VN-008").length, 0);
});
check("manager and successor still cannot read K2", () => {
  assert.equal(visibleMaterials(materials, "manager", "VN-007").length, 0);
  assert.equal(visibleMaterials(materials, "successor", "VN-007").length, 0);
});
check(
  "withdrawal removes own reading but preserves original archive history",
  () => {
    assert.equal(materials.archives.length, 1);
    const withdrawn = withdrawMaterial(
      materials,
      "hr",
      materials.archives[0].id,
      "合成纯函数撤回",
      "2026-12-08T02:10:00.000Z",
    );
    assert.equal(visibleMaterials(withdrawn, "employee", "VN-007").length, 0);
    assert.equal(withdrawn.archives.length, 1);
    assert.equal(materials.withdrawals.length, 0);
  },
);
check("intake permissions retain original four roles", () => {
  assert.equal(canChooseIntake("hr", "employee"), true);
  assert.equal(canChooseIntake("manager", "knowledge"), true);
  assert.equal(canChooseIntake("manager", "employee"), false);
  assert.equal(canChooseIntake("employee", "knowledge"), false);
  assert.equal(canChooseIntake("successor", "employee"), false);
});

const day = "2026-12-08";
const at = "2026-12-08T02:00:00.000Z";
let knowledge = emptyKnowledge();
const act = (actor: Editor, command: KnowledgeCommand) => {
  knowledge = runKnowledge(knowledge, actor, command, day, at);
};
check(
  "bus fixture goes through existing pure K1 source and draft commands",
  () => {
    const body = text("bus-schedule.md");
    act("hr", {
      type: "intake",
      asset: {
        id: "s1-pure-source",
        creator: "hr",
        name: "bus-schedule.md",
        kind: "md",
        text: body,
        hash: crypto.createHash("sha256").update(body).digest("hex"),
        at,
      },
    });
    act("hr", { type: "draft", assetId: "s1-pure-source" });
    assert.equal(knowledge.revisions.length, 1);
    assert.equal(
      searchKnowledge(knowledge, "employee", day, "班车").results.length,
      0,
    );
  },
);
check(
  "original independent publish enables limited existing keyword retrieval",
  () => {
    const id = knowledge.revisions[0].id;
    act("hr", {
      type: "edit",
      id,
      fields: {
        title: "班车安排",
        body: text("bus-schedule.md"),
        category: "welfare",
        tags: "班车",
        audience: "all",
        start: "2026-12-01",
        end: "2026-12-31",
        sourceLabel: "S1 合成班车资料",
        sourceLocation: "第 4-5 行",
        sourcesConfirmed: true,
      },
    });
    act("hr", { type: "submit", id });
    assert.throws(() =>
      runKnowledge(knowledge, "hr", { type: "publish", id }, day, at),
    );
    act("manager", { type: "publish", id });
    const hits = searchKnowledge(knowledge, "employee", day, "班车").results;
    assert.equal(hits.length, 1);
    assert.ok(hits[0].body.includes("06:30"));
    assert.equal("sourceIds" in hits[0], false);
  },
);
check(
  "expired or withdrawn knowledge no longer appears in existing reader lookup",
  () => {
    assert.equal(
      searchKnowledge(knowledge, "employee", "2027-01-01", "班车").results
        .length,
      0,
    );
    const state: KnowledgeState = runKnowledge(
      knowledge,
      "manager",
      {
        type: "withdraw",
        articleId: knowledge.articles[0].id,
        reason: "合成纯函数检查",
      },
      day,
      at,
    );
    assert.equal(
      searchKnowledge(state, "employee", day, "班车").results.length,
      0,
    );
    assert.equal(knowledge.articles[0].withdrawn, false);
  },
);
check("original sample employee facts remain byte-equivalent in memory", () => {
  assert.equal(JSON.stringify(initialEmployees), initialSnapshot);
});

const report = {
  type: "existing-domain-pure-function-fixture-compatibility-only",
  checks: checks.length,
  passed: checks.filter((c) => c.passed).length,
  failed: checks.filter((c) => !c.passed).length,
  browserUsed: false,
  businessStorageReadOrWritten: false,
  fullApplicationBaselineRerun: false,
  newFunctionalityImplemented: false,
  professionalLegalValidation: false,
  results: checks,
};
fs.mkdirSync(path.join(root, "evidence"), { recursive: true });
fs.writeFileSync(
  path.join(root, "evidence", "existing-domain-checks.json"),
  JSON.stringify(report, null, 2) + "\n",
);
console.log(JSON.stringify(report, null, 2));
if (report.failed) process.exitCode = 1;
