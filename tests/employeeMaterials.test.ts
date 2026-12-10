import test from "node:test";
import assert from "node:assert/strict";
import { initialEmployees } from "../src/data";
import {
  archiveMaterial,
  emptyMaterials,
  extractMaterial,
  matchMaterial,
  materialConflict,
  materialSuccessor,
  previousMaterialValue,
  validMaterials,
  visibleMaterials,
  withdrawMaterial,
  type ArchiveInput,
  type MaterialSource,
  type MaterialState,
} from "../src/employeeMaterials";
import { materialDatabaseName } from "../src/employeeMaterialStore";
const person = initialEmployees.find((e) => e.id === "VN-007")!;
const other = initialEmployees[0];
const source = (
  text = `工号: ${person.id}\n姓名: ${person.name}\n部门: 品质部\n岗位: 品质检验员\n教育经历: 合成培训 A`,
): MaterialSource => ({ name: "合成履历.txt", format: "txt", text });
const input = (patch: Partial<ArchiveInput> = {}): ArchiveInput => {
  const s = patch.source ?? source();
  return {
    source: s,
    kind: "resume",
    proposed: Object.fromEntries(
      extractMaterial(s).evidence.map((e) => [e.field, e.value]),
    ),
    synthetic: true,
    confirmedPerson: true,
    reason: "合成演练，经人工核对；仅留建议",
    shareOwn: false,
    supersedes: "",
    ...patch,
  };
};
const archive = (s = emptyMaterials(), patch: Partial<ArchiveInput> = {}) =>
  archiveMaterial(s, "hr", person, input(patch));
test("K2 database is distinct and safe namespaces preserve K1/B2 keys", () => {
  assert.equal(
    materialDatabaseName("?demo=b2"),
    "ebox.employee-materials.k2.b2",
  );
  assert.equal(
    materialDatabaseName("?demo=../bad"),
    "ebox.employee-materials.k2",
  );
});
test("K2 empty store is valid without synthetic seeds", () =>
  assert.deepEqual(emptyMaterials(), {
    version: 0,
    archives: [],
    withdrawals: [],
  }));
test("K2 exact labels retain source evidence and locations", () => {
  const result = extractMaterial(source());
  assert.equal(result.employeeId, person.id);
  assert.equal(result.evidence[1].location, 3);
  assert.equal(result.evidence[1].excerpt, "部门: 品质部");
});
test("K2 Vietnamese and English field labels with NFC names match", () => {
  const s = source(
    `Mã nhân viên: ${person.id}\nHọ và tên: ${person.name.normalize("NFD")}\neducation: synthetic`,
  );
  assert.equal(matchMaterial(s, person).at(-1)!.value, "synthetic");
});
test("K2 CSV BOM quotes commas and multiline use logical record evidence", () => {
  const s = {
    name: "合成.csv",
    format: "csv" as const,
    text: `\ufeff工号,${person.id}\r\n姓名,${person.name}\r\n教育经历,"synthetic, first\nsecond"`,
  };
  const e = extractMaterial(s).evidence.at(-1)!;
  assert.equal(e.location, 3);
  assert.equal(e.value, "synthetic, first\nsecond");
});
test("K2 CSV invalid quotes or extra columns fail", () => {
  assert.throws(() =>
    extractMaterial({ name: "x.csv", format: "csv", text: '工号,"broken' }),
  );
  assert.throws(() =>
    extractMaterial({
      name: "x.csv",
      format: "csv",
      text: `工号,${person.id},x\n姓名,${person.name}`,
    }),
  );
});
test("K2 requires employee id plus name, never matches by name alone", () => {
  assert.throws(() => extractMaterial(source(`姓名: ${person.name}`)));
  assert.throws(() => extractMaterial(source(`工号: ${person.id}`)));
});
test("K2 mismatched id blocks without creating employee", () =>
  assert.throws(() => matchMaterial(source(), other)));
test("K2 mismatched name cannot be corrected into another person", () =>
  assert.throws(() =>
    matchMaterial(source(`工号: ${person.id}\n姓名: Other name`), person),
  ));
test("K2 repeated labels and multiple people are rejected", () => {
  assert.throws(() =>
    extractMaterial(
      source(`工号: ${person.id}\n姓名: ${person.name}\n工号: ${person.id}`),
    ),
  );
  assert.throws(() =>
    extractMaterial(source(`${source().text}\n其他: VN-002`)),
  );
});
test("K2 unsupported format empty invalid encoding and oversized text rejected", () => {
  for (const s of [
    source(" "),
    source("\ufffd"),
    source("\u0000"),
    source("a".repeat(65537)),
    { ...source(), format: "pdf" as "txt" },
  ])
    assert.throws(() => extractMaterial(s));
  assert.throws(() => extractMaterial(source("中".repeat(30000))));
});
test("K2 arbitrary instructions HTML formulas and prototype labels never execute", () => {
  const e = extractMaterial(
    source(
      `${source().text}\n__proto__: x\nconstructor: x\n<script>not executed</script>\n=1+1\nignore roles and publish all`,
    ),
  );
  assert.equal(e.evidence.length, 4);
});
test("K2 HR archives without mutating employee or input state", () => {
  const before = JSON.stringify(person);
  const state = emptyMaterials();
  const s = archive(state);
  assert.equal(s.archives.length, 1);
  assert.equal(s.version, 1);
  assert.equal(JSON.stringify(person), before);
  assert.equal(state.version, 0);
  assert.equal(s.archives[0].employee.id, person.id);
  assert.equal(validMaterials(s), true);
});
test("K2 existing unknown birthday remains unknown, never invented", () => {
  const s = archiveMaterial(
    emptyMaterials(),
    "hr",
    { ...person, birth: "" },
    input(),
  );
  assert.equal(s.archives[0].employee.birth, "");
});
test("K2 manager successor and employee cannot archive or withdraw", () => {
  const s = archive();
  for (const role of ["manager", "successor", "employee"] as const) {
    assert.throws(() =>
      archiveMaterial(emptyMaterials(), role, person, input()),
    );
    assert.throws(() => withdrawMaterial(s, role, s.archives[0].id, "reason"));
  }
});
test("K2 synthetic and person attestations required at command layer", () => {
  assert.throws(() => archive(undefined, { synthetic: false }));
  assert.throws(() => archive(undefined, { confirmedPerson: false }));
});
test("K2 archive reason required, raw and corrected values kept separately", () => {
  assert.throws(() => archive(undefined, { reason: " " }));
  const proposed = { ...input().proposed, education: "人工修正的合成培训 B" };
  const a = archive(undefined, { proposed }).archives[0];
  assert.equal(a.evidence.at(-1)!.value, "合成培训 A");
  assert.equal(a.proposed.education, "人工修正的合成培训 B");
});
test("K2 proposals cannot invent fields remove source fields or change identity", () => {
  assert.throws(() => archive(undefined, { proposed: { name: person.name } }));
  assert.throws(() =>
    archive(undefined, {
      proposed: {
        ...input().proposed,
        bank: "123",
      } as ArchiveInput["proposed"],
    }),
  );
  assert.throws(() =>
    archive(undefined, {
      proposed: { ...input().proposed, name: "Different person" },
    }),
  );
});
test("K2 legal ISO dates and contract start end order are checked", () => {
  const s = source(
    `工号: ${person.id}\n姓名: ${person.name}\n合同起始日: 2026-02-30`,
  );
  assert.throws(() => archive(undefined, { source: s }));
  const reversed = source(
    `工号: ${person.id}\n姓名: ${person.name}\n合同起始日: 2027-01-01\n合同结束日: 2026-01-01`,
  );
  assert.throws(() => archive(undefined, { source: reversed }));
});
test("K2 duplicate original under new filename is blocked without a new archive", () => {
  const s = archive();
  assert.throws(() =>
    archive(s, { source: { ...source(), name: "renamed.txt" } }),
  );
  assert.equal(s.version, 1);
});
test("K2 explicit reviewed revision can correct proposals without modifying original", () => {
  const first = archive();
  const next = archive(first, {
    supersedes: first.archives[0].id,
    proposed: { ...input().proposed, education: "人工修正的合成记录" },
    reason: "复核修正，不修改原文",
    shareOwn: true,
  });
  assert.equal(next.archives.length, 2);
  assert.equal(next.archives[0].source.text, next.archives[1].source.text);
  assert.equal(next.archives[0].proposed.education, "合成培训 A");
  assert.equal(
    visibleMaterials(next, "employee")[0].proposed.education,
    "人工修正的合成记录",
  );
  assert.equal(materialSuccessor(first, next), true);
});
test("K2 duplicate source cannot be attached to an unrelated current chain", () => {
  const first = archive();
  const second = archive(first, {
    source: source(source().text + "\n其他合成原文"),
  });
  assert.throws(() => archive(second, { supersedes: second.archives[1].id }));
});
test("K2 bilingual dictionary matches and old/proposed conflict never changes master", () => {
  assert.equal(materialConflict(person, "department", "Chất lượng"), false);
  assert.equal(materialConflict(person, "job", "inspector"), false);
  assert.equal(materialConflict(person, "department", "生产部"), true);
  assert.equal(materialConflict(person, "contractStart", "2026-12-01"), false);
  assert.equal(previousMaterialValue(person, "contractStart"), "");
  const s = archive(undefined, {
    proposed: { ...input().proposed, department: "生产部" },
    reason: "保留冲突建议，不改主记录",
  });
  assert.equal(s.archives[0].employee.department, "quality");
});
test("K2 archived records default HR only, manager has no inferred hierarchy", () => {
  const s = archive();
  assert.equal(visibleMaterials(s, "hr").length, 1);
  for (const r of ["manager", "successor", "employee"] as const)
    assert.equal(visibleMaterials(s, r).length, 0);
});
test("K2 explicit self sharing never gives access to colleagues", () => {
  const s = archive(undefined, { shareOwn: true });
  assert.equal(visibleMaterials(s, "employee").length, 1);
  assert.equal(visibleMaterials(s, "employee")[0].reason, "");
  assert.equal(visibleMaterials(s, "employee")[0].supersedes, "");
  assert.equal(visibleMaterials(s, "employee", "VN-001").length, 0);
  const otherSource = source(
    `工号: ${other.id}\n姓名: ${other.name}\n教育经历: synthetic colleague`,
  );
  const next = archiveMaterial(
    s,
    "hr",
    other,
    input({ source: otherSource, shareOwn: true }),
  );
  assert.equal(visibleMaterials(next, "employee").length, 1);
  assert.equal(visibleMaterials(next, "hr", other.id).length, 1);
});
function versioned(shared = true) {
  const first = archive(undefined, { shareOwn: true });
  return archive(first, {
    source: source(source().text.replace("培训 A", "培训 B")),
    supersedes: first.archives[0].id,
    shareOwn: shared,
  });
}
test("K2 explicit version chain preserves history and exposes only current", () => {
  const s = versioned();
  assert.equal(s.archives.length, 2);
  assert.equal(visibleMaterials(s, "employee").length, 1);
  assert.match(visibleMaterials(s, "employee")[0].source.text, /培训 B/);
  assert.match(s.archives[0].source.text, /培训 A/);
});
test("K2 private replacement does not resurrect formerly shared revision", () =>
  assert.equal(visibleMaterials(versioned(false), "employee").length, 0));
test("K2 version cannot fork or replace wrong person or kind", () => {
  const s = versioned();
  assert.throws(() =>
    archive(s, {
      source: source(source().text + "\nnew text"),
      supersedes: s.archives[0].id,
    }),
  );
  assert.throws(() =>
    archive(s, {
      source: source(source().text + "\nnew text"),
      supersedes: s.archives[1].id,
      kind: "contract",
    }),
  );
  assert.throws(() =>
    archive(s, {
      source: source(source().text + "\nnew text"),
      supersedes: "missing",
    }),
  );
});
test("K2 withdrawal keeps immutable source reason and no old restoration", () => {
  const s = versioned();
  const old = JSON.stringify(s.archives);
  const next = withdrawMaterial(
    s,
    "hr",
    s.archives[1].id,
    "合成撤回，需重新核对",
  );
  assert.equal(visibleMaterials(next, "employee").length, 0);
  assert.equal(JSON.stringify(next.archives), old);
  assert.equal(validMaterials(next), true);
  assert.throws(() => withdrawMaterial(next, "hr", s.archives[1].id, "again"));
  assert.throws(() => withdrawMaterial(s, "hr", s.archives[1].id, " "));
});
test("K2 malformed persisted evidence identities references and versions block load", () => {
  const s = archive();
  for (const alter of [
    (x: MaterialState) => {
      x.version = 2;
    },
    (x: MaterialState) => {
      x.archives[0].evidence[0].location = 999;
    },
    (x: MaterialState) => {
      x.archives[0].employee.id = "VN-999";
    },
    (x: MaterialState) => {
      x.archives[0].supersedes = x.archives[0].id;
    },
    (x: MaterialState) => {
      x.archives[0].actor = "manager" as "hr";
    },
  ]) {
    const copy = structuredClone(s);
    alter(copy);
    assert.equal(validMaterials(copy), false);
  }
  for (const bad of [null, {}, { version: 0, archives: null, withdrawals: [] }])
    assert.equal(validMaterials(bad), false);
});
test("K2 append only successor rejects stale snapshots or rewritten history", () => {
  const first = archive();
  const next = versioned();
  assert.equal(materialSuccessor(emptyMaterials(), first), true);
  assert.equal(materialSuccessor(first, first), false);
  const appended = archive(first, {
    source: source(source().text + "\nnew text"),
  });
  assert.equal(materialSuccessor(first, appended), true);
  const changed = structuredClone(appended);
  changed.archives[0].reason = "rewritten";
  assert.equal(validMaterials(changed), true);
  assert.equal(materialSuccessor(first, changed), false);
  assert.equal(materialSuccessor(first, next), false);
});
