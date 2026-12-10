import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createFlow, type Role } from "../src/workflow";
import { WorkspaceContext, type Workspace } from "../src/context";
import {
  EmployeeAccessContext,
  EmployeeAccessSettings,
} from "../src/EmployeeAccessContext";
import { People } from "../src/views";
import {
  assignEmployeeReports,
  emptyEmployeeAccess,
  employeeAccessScope,
  employeeDirectoryCsv,
  employeeServiceContext,
  pruneEmployeeAccess,
  readEmployeeDirectory,
  type EmployeeChannel,
} from "../src/employeeAccess";
import { emptyMaterials, visibleMaterials } from "../src/employeeMaterials";

const scope = "b2:p1-synthetic";
const flow = () => structuredClone(createFlow());
const empty = () => emptyEmployeeAccess(scope);
const assigned = () =>
  assignEmployeeReports("hr", true, scope, empty(), flow(), ["VN-007"], 0);
const channels: EmployeeChannel[] = [
  "list",
  "detail",
  "search",
  "summary",
  "export",
  "service",
];
for (const channel of channels) {
  for (const role of ["hr", "manager", "employee", "successor"] as Role[]) {
    test(`P1 ${role}/${channel} object allowlist across all employee outlets`, () => {
      const records = readEmployeeDirectory(
        role,
        true,
        scope,
        assigned(),
        flow(),
        channel,
      );
      assert.equal(
        records.length,
        role === "hr" ? 8 : role === "successor" ? 0 : 1,
      );
      if (role === "manager" || role === "employee")
        assert.equal(records[0].id, "VN-007");
      for (const record of records) {
        assert.equal(
          Object.hasOwn(record, "birth"),
          ["hr", "employee"].includes(role) && channel === "detail",
        );
        assert.equal(
          Object.hasOwn(record, "source"),
          role === "hr" && ["detail", "export"].includes(channel),
        );
        assert.ok(!("salary" in record));
      }
    });
  }
  test(`P1 ${channel} manager without explicit relationship sees no directory data`, () => {
    assert.deepEqual(
      readEmployeeDirectory("manager", true, scope, empty(), flow(), channel),
      [],
    );
  });
  test(`P1 ${channel} read failure or workspace mismatch returns no stale data`, () => {
    assert.deepEqual(
      readEmployeeDirectory("hr", false, scope, assigned(), flow(), channel),
      [],
    );
    assert.deepEqual(
      readEmployeeDirectory("hr", true, "other", assigned(), flow(), channel),
      [],
    );
  });
}
for (const role of ["manager", "employee", "successor"] as const) {
  test(`P1 ${role} cannot create or revoke direct-report assignments`, () => {
    assert.throws(() =>
      assignEmployeeReports(role, true, scope, empty(), flow(), ["VN-007"], 0),
    );
    assert.throws(() =>
      assignEmployeeReports(role, true, scope, assigned(), flow(), [], 1),
    );
  });
}
test("P1 HR assignment requires ready data, exact workspace and current revision", () => {
  assert.throws(() =>
    assignEmployeeReports("hr", false, scope, empty(), flow(), [], 0),
  );
  assert.throws(() =>
    assignEmployeeReports("hr", true, "other", empty(), flow(), [], 0),
  );
  assert.throws(() =>
    assignEmployeeReports("hr", true, scope, assigned(), flow(), [], 0),
  );
});
for (const ids of [
  ["missing"],
  ["VN-007", "VN-007"],
  [" VN-007"],
  ["Bùi Thị Ngọc"],
]) {
  test(`P1 invalid assignment ${JSON.stringify(ids)} cannot infer a person`, () => {
    assert.throws(() =>
      assignEmployeeReports("hr", true, scope, empty(), flow(), ids, 0),
    );
  });
}
test("P1 same department and company management do not imply employee access", () => {
  const records = readEmployeeDirectory(
    "manager",
    true,
    scope,
    assigned(),
    flow(),
    "list",
  );
  assert.deepEqual(
    records.map((r) => r.id),
    ["VN-007"],
  );
  assert.ok(!records.some((r) => r.id === "VN-003"));
});
for (const change of [
  "name",
  "department",
  "job",
  "remove",
  "duplicate",
] as const) {
  test(`P1 ${change} invalidates direct relationship and prunes it permanently`, () => {
    const f = flow(),
      s = assigned(),
      e = f.employees.find((e) => e.id === "VN-007")!;
    if (change === "remove")
      f.employees = f.employees.filter((r) => r.id !== e.id);
    else if (change === "duplicate") f.employees.push({ ...e });
    else e[change] = "Changed";
    assert.deepEqual(
      readEmployeeDirectory("manager", true, scope, s, f, "detail"),
      [],
    );
    const pruned = pruneEmployeeAccess(s, f);
    assert.equal(pruned.revision, 2);
    assert.equal(pruned.reports.length, 0);
    assert.deepEqual(
      readEmployeeDirectory("manager", true, scope, pruned, flow(), "list"),
      [],
    );
  });
}
test("P1 unchanged relation keeps its object and revision without an update loop", () => {
  const s = assigned();
  assert.equal(pruneEmployeeAccess(s, flow()), s);
});
test("P1 duplicate employee cannot receive an assignment", () => {
  const f = flow();
  f.employees.push({ ...f.employees[6] });
  assert.throws(() =>
    assignEmployeeReports("hr", true, scope, empty(), f, ["VN-007"], 0),
  );
});
test("P1 revocation and refresh deny without changing employee facts or business state", () => {
  const f = flow(),
    before = JSON.stringify(f),
    s = assigned();
  const revoked = assignEmployeeReports("hr", true, scope, s, f, [], 1);
  assert.equal(revoked.revision, 2);
  assert.deepEqual(
    readEmployeeDirectory("manager", true, scope, revoked, f, "list"),
    [],
  );
  assert.deepEqual(
    readEmployeeDirectory("manager", true, scope, empty(), f, "list"),
    [],
  );
  assert.equal(JSON.stringify(f), before);
});
test("P1 cannot enumerate an unauthorized direct employee ID", () => {
  assert.deepEqual(
    readEmployeeDirectory(
      "manager",
      true,
      scope,
      assigned(),
      flow(),
      "detail",
      "VN-008",
    ),
    [],
  );
  assert.deepEqual(
    readEmployeeDirectory(
      "manager",
      true,
      scope,
      assigned(),
      flow(),
      "detail",
      "missing",
    ),
    [],
  );
});
test("P1 unknown roles/channels return no data", () => {
  assert.deepEqual(
    readEmployeeDirectory(
      "admin" as Role,
      true,
      scope,
      assigned(),
      flow(),
      "list",
    ),
    [],
  );
  assert.deepEqual(
    readEmployeeDirectory(
      "hr",
      true,
      scope,
      assigned(),
      flow(),
      "raw" as EmployeeChannel,
    ),
    [],
  );
});
test("P1 scope validation matches existing B2 namespace behavior", () => {
  assert.equal(employeeAccessScope("?demo=p1-01"), "b2:p1-01");
  for (const search of [
    "",
    "?demo=../bad",
    "?demo=a_b",
    "?demo=" + "a".repeat(41),
  ])
    assert.equal(employeeAccessScope(search), "b2");
});
test("P1 new raw sensitive fields never become allowed by spreading", () => {
  const f = flow();
  Object.assign(f.employees[6], {
    salary: "PRIVATE_SALARY",
    passport: "PRIVATE_PASSPORT",
    bank: "PRIVATE_BANK",
  });
  const output = readEmployeeDirectory(
    "hr",
    true,
    scope,
    assigned(),
    f,
    "detail",
  );
  assert.doesNotMatch(JSON.stringify(output), /PRIVATE_|salary|passport|bank/);
});
for (const role of ["hr", "manager", "employee", "successor"] as const) {
  test(`P1 ${role} service context excludes birth, original sources and all materials`, () => {
    const input = employeeServiceContext(role, true, scope, assigned(), flow());
    assert.doesNotMatch(
      JSON.stringify(input),
      /birth|source|archives|evidence|2002-01-09|Danh_sach_nhan_su/,
    );
    assert.deepEqual(visibleMaterials(emptyMaterials(), "manager"), []);
  });
}
for (const lang of ["zh", "vi"] as const) {
  test(`P1 ${lang} current-scope CSV keeps values and excludes private fields`, () => {
    const records = readEmployeeDirectory(
      "manager",
      true,
      scope,
      assigned(),
      flow(),
      "export",
    );
    const csv = employeeDirectoryCsv(records, lang);
    assert.match(csv, /VN-007/);
    assert.doesNotMatch(csv, /VN-008|2002-01-09|Danh_sach_nhan_su/);
    assert.equal(csv.split("\r\n").length, 2);
    const detail = employeeDirectoryCsv(records, lang, "detail");
    assert.equal(detail.split("\r\n")[0].split(",").length, 7);
  });
  test(`P1 ${lang} source export remains conditional on an authorized recruitment record`, () => {
    const records = readEmployeeDirectory(
      "hr",
      true,
      scope,
      assigned(),
      flow(),
      "export",
    );
    assert.doesNotMatch(
      employeeDirectoryCsv(records, lang),
      /Danh_sach_nhan_su/,
    );
    records[6].recruitment = true;
    assert.match(employeeDirectoryCsv(records, lang), /Danh_sach_nhan_su/);
  });
}
test("P1 exported untrusted cell still uses original formula escaping", () => {
  const records = readEmployeeDirectory(
    "hr",
    true,
    scope,
    assigned(),
    flow(),
    "export",
  );
  records[0].name = "=SYNTHETIC()";
  assert.match(employeeDirectoryCsv(records, "zh"), /'=SYNTHETIC/);
});

for (const role of ["hr", "manager", "successor", "employee"] as const)
  for (const lang of ["zh", "vi"] as const) {
    const render = (
      component: typeof People | typeof EmployeeAccessSettings,
    ) => {
      const session = assigned(),
        f = flow();
      const controller = {
        summaryVersion: "synthetic-summary-version",
        session: role === "hr" ? session : undefined,
        ready: true,
        read: (channel: EmployeeChannel, id?: string) =>
          readEmployeeDirectory(role, true, scope, session, f, channel, id),
        assign: () => assert.fail("SSR cannot grant"),
        exportCsv: () => {
          assert.fail("SSR cannot export");
          return null;
        },
      };
      return renderToStaticMarkup(
        createElement(
          WorkspaceContext.Provider,
          {
            value: {
              role,
              lang,
              t: (zh: string, vi: string) => (lang === "zh" ? zh : vi),
              flow: f,
            } as Workspace,
          },
          createElement(
            EmployeeAccessContext.Provider,
            { value: controller },
            createElement(component),
          ),
        ),
      );
    };
    test(`P1 ${role}/${lang} directory uses scoped counts and no sensitive attributes`, () => {
      const html = render(People);
      if (role === "hr") assert.match(html, /VN-008/);
      else assert.doesNotMatch(html, /VN-008|Hoàng Văn Nam/);
      if (role === "successor")
        assert.doesNotMatch(html, /VN-007|Bùi Thị Ngọc/);
      assert.doesNotMatch(html, /2002-01-09|Danh_sach_nhan_su/);
    });
    test(`P1 ${role}/${lang} only HR sees editable assignment objects`, () => {
      const html = render(EmployeeAccessSettings);
      assert.equal(html.includes('type="checkbox"'), role === "hr");
      if (role !== "hr")
        assert.doesNotMatch(html, /VN-007|VN-008|revision|fingerprint/);
    });
  }
