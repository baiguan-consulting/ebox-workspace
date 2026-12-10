import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { initialEmployees } from "../src/data";
import { WorkspaceContext, type Workspace } from "../src/context";
import { MaterialBatchIntake } from "../src/MaterialBatchIntake";
import {
  compareMaterialBatch,
  prepareBatchFile,
  type BatchDocument,
} from "../src/materialBatchReview";
import {
  archiveMaterial,
  emptyMaterials,
  validMaterials,
  visibleMaterials,
} from "../src/employeeMaterials";

const person = initialEmployees.find((e) => e.id === "VN-007")!;
const doc = (
  id: string,
  fields: string,
  patch: Partial<BatchDocument> = {},
): BatchDocument => ({
  id,
  name: `${id}.txt`,
  error: "",
  source: {
    name: `${id}.txt`,
    format: "txt",
    text: `合成材料\n工号: ${person.id}\n姓名: ${person.name}\n${fields}`,
  },
  ...patch,
});
const documents = [
  doc("resume", "出生日期: 2002-01-10\n教育经历: 合成课程"),
  doc("contract", "合同起始日: 2026-12-02\n合同结束日: 2027-12-01"),
  doc("registration", "出生日期: 2002-01-09\n部门: 品质部\n岗位: 品质检验员"),
];
const compare = (docs = documents) =>
  compareMaterialBatch("hr", true, person, docs)!;
const note = "依据本轮合成入职登记提出建议，仍待原件核实。";
const birthChoice = (review = compare()) =>
  String(
    review.fields
      .find((f) => f.field === "birth")!
      .options.findIndex((o) => o.value === "2002-01-09"),
  );

for (const role of ["manager", "employee", "successor"] as const) {
  test(`U2 ${role} cannot compare or receive material projection`, () => {
    assert.equal(compareMaterialBatch(role, true, person, documents), null);
  });
}
test("U2 absent employee and unreadable controller fail closed", () => {
  assert.equal(compareMaterialBatch("hr", true, undefined, documents), null);
  assert.equal(compareMaterialBatch("hr", false, person, documents), null);
});
test("U2 three same-person materials produce one evidenced birth conflict", () => {
  const review = compare();
  assert.deepEqual(
    review.fields.filter((r) => r.conflict).map((r) => r.field),
    ["birth"],
  );
  const row = review.fields.find((r) => r.field === "birth")!;
  assert.equal(row.previous, "2002-01-09");
  assert.equal(row.options.length, 2);
  assert.equal(row.options[0].references[0].evidence.location, 4);
  assert.equal(
    row.options[0].references[0].evidence.excerpt,
    "出生日期: 2002-01-10",
  );
});
test("U2 absent master fields are not missing facts invented as conflicts", () => {
  assert.equal(
    compare().fields.find((r) => r.field === "education")!.conflict,
    false,
  );
  assert.equal(
    compare().fields.find((r) => r.field === "contractStart")!.previous,
    "",
  );
});
for (const [label, bad] of [
  ["mixed people", doc("mixed", "备注: VN-008\n出生日期: 2000-01-01")],
  [
    "wrong name",
    doc("wrong", "").source!.text.replace(person.name, "Other Person"),
  ],
  ["wrong id", doc("wrong", "").source!.text.replace(person.id, "VN-008")],
  [
    "duplicate field",
    doc("duplicate", "出生日期: 2000-01-01\n出生日期: 2001-01-01"),
  ],
] as const) {
  test(`U2 ${label} excluded without polluting valid comparisons`, () => {
    const invalid =
      typeof bad === "string"
        ? doc("invalid", "", {
            source: { name: "invalid.txt", format: "txt", text: bad },
          })
        : bad;
    const review = compare([...documents, invalid]);
    assert.ok(review.documents.at(-1)!.error);
    assert.equal(review.documents.at(-1)!.evidence.length, 0);
    assert.equal(
      review.fields.find((f) => f.field === "birth")!.options.length,
      2,
    );
    assert.throws(() =>
      prepareBatchFile(
        review,
        invalid.id,
        { birth: birthChoice() },
        note,
        "zh",
      ),
    );
  });
}
test("U2 read errors and absent sources do not expose invented evidence", () => {
  const review = compare([
    doc("read", "", { error: "IO failure" }),
    { id: "missing", name: "missing.txt", error: "" },
  ]);
  assert.equal(review.fields.length, 0);
  assert.ok(review.documents.every((d) => d.error && !d.evidence.length));
});
test("U2 master-only alternative is clearly not a document citation", () => {
  const review = compare([documents[0]]);
  const row = review.fields.find((f) => f.field === "birth")!;
  assert.equal(row.options[1].value, person.birth);
  assert.deepEqual(row.options[1].references, []);
});
test("U2 original department/job aliases and NFC do not cause false conflicts", () => {
  const a = doc("a", `部门: ${person.department}\n岗位: ${person.job}`);
  const b = doc("b", "部门: 品质部\n岗位: 品质检验员");
  b.source!.text = b.source!.text.normalize("NFD");
  assert.equal(
    compare([a, b]).fields.some((f) => f.conflict),
    false,
  );
});
test("U2 input objects are never mutated by comparison or preparation", () => {
  const before = JSON.stringify({ documents, person });
  const review = compare();
  const snapshot = JSON.stringify(review);
  prepareBatchFile(
    review,
    "resume",
    { birth: birthChoice(review) },
    note,
    "zh",
  );
  assert.equal(JSON.stringify(review), snapshot);
  assert.equal(JSON.stringify({ documents, person }), before);
});
for (const choice of [undefined, "", "2", "-1", "01", "toString"]) {
  test(`U2 invalid decision ${String(choice)} is rejected`, () => {
    assert.throws(() =>
      prepareBatchFile(compare(), "resume", { birth: choice }, note, "zh"),
    );
  });
}
for (const invalid of ["", "   ", "a".repeat(401), "bad\u0000note"]) {
  test(`U2 invalid reason length ${invalid.length} rejected`, () => {
    assert.throws(() =>
      prepareBatchFile(compare(), "resume", { birth: "source" }, invalid, "zh"),
    );
  });
}
test("U2 explicit retain-source decision keeps each document's own differing value", () => {
  const review = compare();
  const a = prepareBatchFile(review, "resume", { birth: "source" }, note, "zh");
  const b = prepareBatchFile(
    review,
    "registration",
    { birth: "source" },
    note,
    "zh",
  );
  assert.equal(a.proposed.birth, "2002-01-10");
  assert.equal(b.proposed.birth, "2002-01-09");
  assert.match(a.reason, /差异待核实/);
  assert.match(a.reason, /resume.txt#4/);
  assert.match(a.reason, /registration.txt#4/);
});
test("U2 explicit common suggestion does not add absent fields to other documents", () => {
  const review = compare();
  const result = prepareBatchFile(
    review,
    "contract",
    { birth: birthChoice(review) },
    note,
    "zh",
  );
  assert.equal(result.proposed.birth, undefined);
  assert.deepEqual(Object.keys(result.proposed).sort(), [
    "contractEnd",
    "contractStart",
    "name",
  ]);
});
test("U2 archived source remains comparable but cannot be applied again", () => {
  const review = compare(
    documents.map((d) => (d.id === "resume" ? { ...d, archived: true } : d)),
  );
  assert.equal(
    review.fields.find((f) => f.field === "birth")!.options.length,
    2,
  );
  assert.throws(() =>
    prepareBatchFile(
      review,
      "resume",
      { birth: birthChoice(review) },
      note,
      "zh",
    ),
  );
  assert.equal(
    prepareBatchFile(
      review,
      "registration",
      { birth: birthChoice(review) },
      note,
      "zh",
    ).proposed.birth,
    person.birth,
  );
});
test("U2 original per-file archive keeps source/evidence and original privacy/schema", () => {
  const review = compare();
  let state = emptyMaterials();
  for (const document of documents) {
    const prepared = prepareBatchFile(
      review,
      document.id,
      { birth: birthChoice(review) },
      note,
      "zh",
    );
    state = archiveMaterial(state, "hr", person, {
      source: document.source!,
      kind: document.id as "resume" | "contract" | "registration",
      ...prepared,
      synthetic: true,
      confirmedPerson: true,
      shareOwn: false,
      supersedes: "",
    });
  }
  assert.ok(validMaterials(state));
  assert.equal(state.archives.length, 3);
  assert.equal(state.archives[0].proposed.birth, "2002-01-09");
  assert.equal(
    state.archives[0].evidence.find((e) => e.field === "birth")!.value,
    "2002-01-10",
  );
  assert.equal(state.archives[0].source.text, documents[0].source!.text);
  assert.equal(person.birth, "2002-01-09");
  assert.deepEqual(visibleMaterials(state, "employee"), []);
  assert.deepEqual(Object.keys(state).sort(), [
    "archives",
    "version",
    "withdrawals",
  ]);
});
test("U2 original date validation still rejects invalid suggestions", () => {
  const review = compare([doc("invalid-date", "出生日期: not-a-date")]);
  const prepared = prepareBatchFile(
    review,
    "invalid-date",
    { birth: "source" },
    note,
    "zh",
  );
  assert.throws(() =>
    archiveMaterial(emptyMaterials(), "hr", person, {
      source: review.documents[0].source!,
      kind: "resume",
      ...prepared,
      synthetic: true,
      confirmedPerson: true,
      shareOwn: false,
      supersedes: "",
    }),
  );
});
test("U2 oversized evidence notes fail without silently truncating sources", () => {
  const review = compare([
    doc("a", `教育经历: ${"a".repeat(1000)}`),
    doc("b", `教育经历: ${"b".repeat(1000)}`),
  ]);
  assert.throws(
    () => prepareBatchFile(review, "a", { education: "source" }, note, "zh"),
    /上限/,
  );
});
test("U2 changed employee does not reuse another person's comparison", () => {
  const other = initialEmployees.find((e) => e.id !== person.id)!;
  const review = compareMaterialBatch("hr", true, other, documents)!;
  assert.equal(review.fields.length, 0);
  assert.ok(review.documents.every((d) => !!d.error));
});
for (const lang of ["zh", "vi"] as const) {
  test(`U2 ${lang} resolution is recorded in the existing internal reason`, () => {
    const result = prepareBatchFile(
      compare(),
      "resume",
      { birth: birthChoice() },
      note,
      lang,
    );
    assert.match(
      result.reason,
      lang === "zh" ? /多材料人工核对/ : /Kiểm tra nhiều tài liệu/,
    );
  });
  for (const role of ["hr", "manager", "successor", "employee"] as const) {
    test(`U2 ${role}/${lang} component privacy and initial decision gate`, () => {
      const html = renderToStaticMarkup(
        createElement(
          WorkspaceContext.Provider,
          {
            value: {
              role,
              t: (zh: string, vi: string) => (lang === "zh" ? zh : vi),
            } as Workspace,
          },
          createElement(MaterialBatchIntake, {
            review: compare(),
            disabled: false,
            onApply: () => assert.fail("SSR must not apply"),
          }),
        ),
      );
      if (role !== "hr") assert.equal(html, "");
      else {
        assert.match(html, /resume.txt/);
        assert.match(html, /disabled=""/);
        assert.doesNotMatch(html, /<option[^>]*selected=""[^>]*value="[0-9]"/);
      }
    });
  }
}
