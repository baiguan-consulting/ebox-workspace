import test from "node:test";
import assert from "node:assert/strict";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkspaceContext, type Workspace } from "../src/context";
import { createFlow, roles, type Role } from "../src/workflow";
import {
  canVisitPage,
  navigationGroups,
  roleScope,
} from "../src/workspaceNavigation";
import { RoleHome } from "../src/RoleWorkbench";
import { VendorCase } from "../src/Workbenches";
import { Settings } from "../src/views";
import { Modal } from "../src/ui";
import { workQueue } from "../src/presentation";

function render(child: ReactNode, role: Role, lang: "zh" | "vi" = "zh") {
  const flow = createFlow();
  const forbidden = () => {
    throw new Error("Rendering must not mutate business data");
  };
  const context: Workspace = {
    role,
    lang,
    flow,
    page: "home",
    pageMemory: new Map(),
    focusedBatch: "",
    employees: flow.employees,
    tasks: flow.tasks,
    detail: null,
    t: (zh, vi) => (lang === "zh" ? zh : vi),
    act: forbidden,
    resetWorkspace: forbidden,
    setEmployees: forbidden,
    setTasks: forbidden,
    setRole: forbidden,
    setLanguage: forbidden,
    registerUnsaved: () => {},
    confirmLeave: () => true,
    setFocusedBatch: forbidden,
    navigate: forbidden,
    setDetail: forbidden,
    setImportOpen: forbidden,
    setAssistantOpen: forbidden,
    notify: forbidden,
  };
  return renderToStaticMarkup(
    createElement(WorkspaceContext.Provider, { value: context }, child),
  );
}

test("Ebox groups preserve every existing route exactly once", () => {
  const pages = navigationGroups.flatMap((g) => g.pages);
  assert.equal(pages.length, 11);
  assert.equal(new Set(pages).size, 11);
  assert.deepEqual(
    [...pages].sort(),
    [
      "home",
      "recruitment",
      "people",
      "onboarding",
      "tasks",
      "vendor",
      "handover",
      "files",
      "knowledge",
      "regulations",
      "settings",
    ].sort(),
  );
});

test("employee direct routes stay limited to the same two reading entries", () => {
  for (const page of navigationGroups.flatMap((g) => g.pages)) {
    assert.equal(
      canVisitPage("employee", page),
      ["home", "knowledge"].includes(page),
    );
  }
});

test("V1 does not pretend to implement six-role permission separation", () => {
  assert.deepEqual(Object.keys(roleScope).sort(), Object.keys(roles).sort());
  assert.equal(Object.keys(roleScope).length, 4);
  for (const role of ["manager", "hr", "successor"] as const) {
    assert.ok(
      navigationGroups
        .flatMap((g) => g.pages)
        .every((p) => canVisitPage(role, p)),
    );
  }
});

test("workbench renders existing queue counts and defers rule summary until requested", () => {
  for (const role of ["manager", "hr", "successor"] as const) {
    const html = render(createElement(RoleHome), role);
    const count = workQueue(createFlow(), role).length;
    assert.ok(html.includes(`${count} / ${count}`));
    assert.ok(html.includes('aria-expanded="false"'));
    assert.ok(!html.includes('aria-label="队列规则汇总"'));
  }
});

test("settings bind the actual identity in Chinese and Vietnamese", () => {
  for (const role of ["manager", "hr", "successor"] as const) {
    for (const lang of ["zh", "vi"] as const) {
      const html = render(createElement(Settings), role, lang);
      assert.ok(html.includes(roles[role].name));
      assert.ok(html.includes(roles[role][lang]));
      assert.ok(!html.includes("管理层演示"));
      assert.ok(!html.includes("Demo quản lý"));
      assert.ok(html.includes('class="danger-zone"'));
    }
  }
});

test("vendor keeps the original owner action boundary and missing-invoice blocker", () => {
  const manager = render(createElement(VendorCase), "manager");
  const hr = render(createElement(VendorCase), "hr");
  assert.ok(!manager.includes('aria-label="发票编号及依据"'));
  assert.ok(hr.includes('aria-label="发票编号及依据"'));
  assert.ok(hr.includes("尚缺发票"));
  assert.ok(hr.includes("不付款、不记账"));
  assert.ok(hr.includes('disabled="">确认材料对应'));
});

test("Ebox modal keeps an accessible labelled dialog and local language control", () => {
  const html = render(
    createElement(Modal, {
      title: "测试",
      close: () => {},
      children: "原始记录",
    }),
    "hr",
  );
  assert.ok(html.includes('role="dialog"'));
  assert.ok(html.includes('aria-modal="true"'));
  assert.ok(html.includes("aria-labelledby="));
  assert.ok(html.includes("Ebox"));
  assert.ok(html.includes("切换为越南语"));
});
