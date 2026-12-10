import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  createDeferredFeature,
  FeatureLoadBoundary,
  FeatureLoadError,
  FeatureLoadNotice,
  loadFeature,
} from "../src/DeferredFeature";
import { WorkspaceContext, type Workspace } from "../src/context";
import { createFlow, type Role } from "../src/workflow";

test("deferred recruitment preserves the approved base-to-V1 CSS order", () => {
  const main = readFileSync(
    new URL("../src/main.tsx", import.meta.url),
    "utf8",
  );
  assert.ok(
    main.indexOf('"./recruitment.css"') < main.indexOf('"./styles.css"'),
  );
  assert.ok(main.indexOf('"./styles.css"') < main.indexOf('"./ebox.css"'));
  const recruitment = readFileSync(
    new URL("../src/RecruitmentDesk.tsx", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(recruitment, /import\s+["']\.\/recruitment\.css["']/);
});

function render(node: ReactNode, role: Role, lang: "zh" | "vi") {
  const flow = structuredClone(createFlow());
  const before = JSON.stringify(flow);
  const forbidden = () => {
    throw Error("A loading notice must not write or navigate");
  };
  const context: Workspace = {
    role,
    lang,
    flow,
    flowReadFailed: false,
    page: "home",
    pageMemory: new Map(),
    employees: flow.employees,
    tasks: flow.tasks,
    detail: null,
    focusedBatch: "",
    t: (zh, vi) => (lang === "zh" ? zh : vi),
    act: forbidden,
    resetWorkspace: forbidden,
    setEmployees: forbidden,
    setTasks: forbidden,
    setRole: forbidden,
    setLanguage: forbidden,
    registerUnsaved: forbidden,
    confirmLeave: forbidden,
    setFocusedBatch: forbidden,
    navigate: forbidden,
    setDetail: forbidden,
    setImportOpen: forbidden,
    setAssistantOpen: forbidden,
    notify: forbidden,
  };
  const html = renderToStaticMarkup(
    createElement(WorkspaceContext.Provider, { value: context }, node),
  );
  assert.equal(JSON.stringify(flow), before);
  return html;
}

test("feature loader returns the original module without calling its component", async () => {
  const module = {
    default: () => {
      throw Error("Must not mount during import");
    },
  };
  let calls = 0;
  assert.equal(
    await loadFeature(async () => {
      calls++;
      return module;
    }),
    module,
  );
  assert.equal(calls, 1);
});

for (const cause of [new TypeError("network"), "INTERNAL_PATH", undefined]) {
  test(`failed import is typed and retains its cause: ${typeof cause}`, async () => {
    await assert.rejects(
      loadFeature(async () => {
        throw cause;
      }),
      (error: unknown) => {
        assert.ok(error instanceof FeatureLoadError);
        assert.equal(error.cause, cause);
        assert.equal(error.message, "Feature module could not be loaded");
        return true;
      },
    );
  });
}

test("load boundary accepts only import failures, never editor runtime failures", () => {
  assert.deepEqual(
    FeatureLoadBoundary.getDerivedStateFromError(new FeatureLoadError(null)),
    { failed: true },
  );
  for (const error of [new Error("editor"), new TypeError("render"), null]) {
    assert.throws(
      () => FeatureLoadBoundary.getDerivedStateFromError(error),
      (caught) => caught === error,
    );
  }
  const boundary = new FeatureLoadBoundary({
    children: "editor",
    failed: "retry",
  });
  assert.equal(boundary.render(), "editor");
  boundary.state = { failed: true };
  assert.equal(boundary.render(), "retry");
});

test("feature factory does not import until mounted, shares the initial lazy request", () => {
  let calls = 0;
  const Feature = createDeferredFeature<{ label: string }>(() => {
    calls++;
    return new Promise(() => {});
  });
  assert.equal(calls, 0);
  const node = createElement(Feature, {
    featureProps: { label: "unused" },
    loading: createElement("p", null, "LOADING_ONLY"),
    failed: () => createElement("p", null, "FAILURE_ONLY"),
  });
  for (let i = 0; i < 2; i++) {
    const html = render(node, "hr", "zh");
    assert.match(html, /LOADING_ONLY/);
    assert.doesNotMatch(html, /FAILURE_ONLY|unused/);
  }
  assert.equal(calls, 1);
});

for (const lang of ["zh", "vi"] as const) {
  for (const role of ["hr", "manager", "successor", "employee"] as const) {
    test(`localized page loading and failure notice are read-only: ${role}/${lang}`, () => {
      const loading = render(
        createElement(FeatureLoadNotice, { kind: "recruitment" }),
        role,
        lang,
      );
      assert.match(loading, /role="status"/);
      assert.match(loading, /aria-busy="true"/);
      assert.doesNotMatch(loading, /<button|role="alert"/);
      const failed = render(
        createElement(FeatureLoadNotice, {
          kind: "recruitment",
          retry: () => {
            throw Error("Render must not retry");
          },
        }),
        role,
        lang,
      );
      assert.match(failed, /role="alert"/);
      assert.match(failed, /aria-busy="false"/);
      assert.match(
        failed,
        lang === "zh" ? /重试加载界面/ : /Thử tải lại giao diện/,
      );
      assert.match(failed, lang === "zh" ? /不要清空/ : /không xóa/);
      assert.doesNotMatch(failed, /INTERNAL_PATH|自动保存成功/);
    });
  }
  test(`roster load notice uses the original localized closable modal: ${lang}`, () => {
    const html = render(
      createElement(FeatureLoadNotice, {
        kind: "roster",
        close: () => {
          throw Error("Render must not close");
        },
      }),
      "hr",
      lang,
    );
    assert.match(html, /role="dialog"/);
    assert.match(html, /aria-modal="true"/);
    assert.match(html, lang === "zh" ? /名单审核/ : /Rà soát danh sách/);
    assert.match(html, lang === "zh" ? /关闭/ : /Đóng/);
  });
}
