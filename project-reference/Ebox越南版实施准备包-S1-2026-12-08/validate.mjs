import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const project = path.resolve(root, "..", "crossleaf-workspace");
const evidence = path.join(root, "evidence");
fs.mkdirSync(evidence, { recursive: true });
const pack = JSON.parse(
  fs.readFileSync(path.join(root, "fixtures", "pack.json"), "utf8"),
);
const sha = (b) =>
  crypto.createHash("sha256").update(b).digest("hex").toUpperCase();
const checks = [];
function check(name, fn) {
  try {
    fn();
    checks.push({ name, passed: true });
  } catch (error) {
    checks.push({ name, passed: false, error: error.message });
  }
}
function unique(list) {
  assert.equal(new Set(list).size, list.length);
}

check("12 unique golden scenario identifiers", () => {
  assert.equal(pack.scenarios.length, 12);
  unique(pack.scenarios.map((s) => s.id));
  assert.deepEqual(
    pack.scenarios.map((s) => s.id),
    Array.from(
      { length: 12 },
      (_, i) => `VN-${String(i + 1).padStart(2, "0")}`,
    ),
  );
});
check("all eight requirements traced", () => {
  const covered = new Set(pack.scenarios.flatMap((s) => s.requirements));
  assert.deepEqual([...covered].sort(), [1, 2, 3, 4, 5, 6, 7, 8]);
});
check(
  "all scenarios have actionable inputs steps outputs negatives and pending manual status",
  () => {
    for (const s of pack.scenarios) {
      assert.ok(
        s.preconditions.length &&
          s.steps.length &&
          s.expected.length &&
          s.negative.length &&
          s.owner,
      );
      assert.equal(s.productManualStatus, "not-started");
      assert.equal(
        s.implementationStatus,
        "target-specification-not-delivered",
      );
      assert.ok(s.requirements.includes(7) && s.requirements.includes(8));
      for (const ref of s.fixtures)
        assert.ok(
          pack.files.some((f) => f.id === ref),
          ref,
        );
      for (const ref of s.actors)
        assert.ok(
          pack.actors.some((a) => a.id === ref),
          ref,
        );
    }
  },
);
check("synthetic-only and no external execution or auto import", () => {
  assert.equal(pack.dataClassification, "synthetic-only");
  assert.equal(pack.autoImport, false);
  assert.equal(pack.externalExecutionAllowed, false);
  assert.equal(pack.sourceProjectModified, false);
});
check("file names hashes bytes UTF-8 and small existing limits", () => {
  unique(pack.files.map((f) => f.id));
  unique(pack.files.map((f) => f.file));
  for (const f of pack.files) {
    assert.equal(path.basename(f.file), f.file);
    const bytes = fs.readFileSync(path.join(root, "fixtures", "files", f.file));
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    assert.equal(bytes.length, f.bytes);
    assert.equal(sha(bytes), f.sha256);
    assert.ok(bytes.length < 64 * 1024);
  }
});
check("roles are not silently added to original runtime", () => {
  for (const a of pack.actors) {
    if (a.scope === "target-contract-only") assert.equal(a.runtimeRole, null);
    else
      assert.ok(
        ["manager", "hr", "successor", "employee"].includes(a.runtimeRole),
      );
  }
});
check(
  "14 permission assertions refer to scenarios and subjects but claim no implementation pass",
  () => {
    assert.equal(pack.permissions.length, 14);
    unique(pack.permissions.map((p) => p.id));
    for (const p of pack.permissions) {
      assert.ok(pack.actors.some((a) => a.id === p.actorId));
      assert.ok(pack.scenarios.some((s) => s.id === p.scenarioId));
      assert.ok(["current-contract", "target-contract"].includes(p.layer));
      assert.equal(p.applicationTestStatus, "not-started");
    }
  },
);
check(
  "seven professional gates cannot be mistaken for verified production rules",
  () => {
    assert.equal(pack.rules.length, 7);
    unique(pack.rules.map((r) => r.id));
    for (const r of pack.rules) {
      assert.equal(r.productionReady, false);
      assert.equal(r.currentAmendmentChainVerified, false);
      assert.equal(r.parameters, null);
      assert.equal(r.reviewer, null);
      assert.equal(r.independentProfessionalAnswer, null);
      if (r.sourceUrl)
        assert.equal(r.verificationLevel, "metadata-only-from-roadmap");
    }
  },
);
check(
  "independent integer arithmetic oracle not a legal payroll answer",
  () => {
    const { inputs: x, expected: y } = pack.arithmetic;
    const gross = BigInt(x.salary) + BigInt(x.allowance) + BigInt(x.bonus);
    const deductions =
      BigInt(x.suppliedEmployeeInsurance) + BigInt(x.suppliedPit);
    assert.equal(gross, BigInt(y.gross));
    assert.equal(deductions, BigInt(y.suppliedTotalDeductions));
    assert.equal(gross - deductions, BigInt(y.arithmeticNet));
    assert.equal(
      gross + BigInt(x.suppliedEmployerContribution),
      BigInt(y.arithmeticEmployerCost),
    );
    assert.equal(pack.arithmetic.legalUse, false);
    assert.equal(pack.arithmetic.jurisdiction, "none");
    const change = pack.arithmetic.changedBonus;
    const changedGross =
      BigInt(x.salary) + BigInt(x.allowance) + BigInt(change.bonus);
    assert.equal(changedGross, BigInt(change.expectedGross));
    assert.equal(
      changedGross - deductions,
      BigInt(change.expectedNetWithUnchangedSuppliedDeductions),
    );
    assert.equal(
      changedGross + BigInt(x.suppliedEmployerContribution),
      BigInt(change.expectedEmployerCostWithUnchangedSuppliedContribution),
    );
    assert.equal(change.legalTaxRecalculated, false);
  },
);
check(
  "Vietnam legal payroll without required rules is explicitly blocked",
  () => {
    assert.equal(pack.payroll.expected.grossInputSum, 11500000);
    assert.equal(
      pack.payroll.expected.status,
      "blocked-missing-verified-rules-and-facts",
    );
    for (const field of [
      "statutoryInsurance",
      "statutoryPit",
      "finalNet",
      "finalEmployerCost",
    ])
      assert.equal(pack.payroll.expected[field], null);
    assert.equal(pack.payroll.rulePackage, null);
    assert.equal(pack.payroll.expected.paymentState, "not-executed");
  },
);
check("organization scenario oracle and zero denominator gate", () => {
  const x = pack.productivity.inputs,
    y = pack.productivity.expected;
  assert.equal(
    x.qualifiedUnits / x.comparableEffectiveHours,
    y.qualifiedUnitsPerHour,
  );
  assert.equal(
    x.targetUnits / y.qualifiedUnitsPerHour,
    y.requiredHoursAtUnchangedProductivity,
  );
  assert.equal(
    y.requiredHoursAtUnchangedProductivity - x.comparableEffectiveHours,
    y.gapHours,
  );
  assert.equal(y.gapHours / x.assumedHoursPerFte, y.additionalFteScenario);
  assert.ok(
    pack.scenarios
      .find((s) => s.id === "VN-11")
      .negative.some((t) => t.includes("分母为零")),
  );
});
check("Vietnam and China time conversion expectation", () => {
  const instant = new Date("2026-12-10T10:00:00+07:00");
  const hour = (zone) =>
    new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(instant);
  assert.equal(hour("Asia/Ho_Chi_Minh"), "10");
  assert.equal(hour("Asia/Shanghai"), "11");
});

const manifestPath = path.join(
  project,
  "output",
  "playwright",
  "acceptance-docs-source-integrity.json",
);
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const expected = new Map(
  manifest.files.map((f) => [f.path.replaceAll("\\", "/"), f.sha256]),
);
const ignore = new Set([
  "node_modules",
  "dist",
  "output",
  ".playwright-cli",
  "qa-v4",
  ".git",
]);
const current = [];
function scan(dir, prefix = "") {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ignore.has(e.name)) continue;
    const relative = `${prefix}${e.name}`;
    if (e.isDirectory()) scan(path.join(dir, e.name), `${relative}/`);
    else current.push(relative);
  }
}
scan(project);
const missing = [...expected.keys()].filter((p) => !current.includes(p));
const added = current.filter((p) => !expected.has(p));
const changed = current.filter(
  (p) =>
    expected.has(p) &&
    sha(fs.readFileSync(path.join(project, p))) !== expected.get(p),
);
const integrity = {
  type: "source-project-read-only-check",
  manifest: manifestPath,
  count: expected.size,
  missing,
  added,
  changed,
  exclusions: [...ignore],
  passed: !missing.length && !added.length && !changed.length,
};
fs.writeFileSync(
  path.join(evidence, "source-integrity.json"),
  JSON.stringify(integrity, null, 2) + "\n",
);
check(
  "original source tree unchanged including no unknown source additions",
  () => {
    assert.equal(expected.size, 219);
    assert.equal(integrity.passed, true, JSON.stringify(integrity));
  },
);

const report = {
  type: "fixture-and-specification-consistency-not-product-acceptance",
  checks: checks.length,
  passed: checks.filter((c) => c.passed).length,
  failed: checks.filter((c) => !c.passed).length,
  productManualAcceptance: "not-started",
  professionalRulesVerified: false,
  baselineApplicationTestsRerun: false,
  results: checks,
};
fs.writeFileSync(
  path.join(evidence, "fixture-validation.json"),
  JSON.stringify(report, null, 2) + "\n",
);
console.log(JSON.stringify(report, null, 2));
if (report.failed) process.exitCode = 1;
