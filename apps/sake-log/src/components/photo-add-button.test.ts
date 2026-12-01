import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { act, createElement, type ComponentType } from "react";
import type { Root } from "react-dom/client";
import { testCase } from "../lib/test-case.ts";

// jsdom は別アプリの依存としてワークスペースにある。差分を apps/sake-log に閉じるため、ここから読む。
function workspaceJsdomPath(): string {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 8; i += 1) {
    const pnpm = path.join(dir, "node_modules/.pnpm");
    if (existsSync(pnpm)) {
      const name = readdirSync(pnpm).find((entry) => entry.startsWith("jsdom@"));
      if (name) return path.join(pnpm, name, "node_modules/jsdom");
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error("workspace jsdom not found");
}

function installDom(): void {
  const require = createRequire(fileURLToPath(import.meta.url));
  const { JSDOM } = require(workspaceJsdomPath()) as {
    JSDOM: new (html: string, options?: object) => { window: Window & typeof globalThis };
  };
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/",
    pretendToBeVisual: true,
  });
  const view = dom.window;
  const assign = globalThis as unknown as Record<string, unknown>;
  function expose(key: string, value: unknown) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
    if (descriptor && !descriptor.configurable && !descriptor.writable) return;
    assign[key] = value;
  }
  expose("window", view);
  expose("document", view.document);
  expose("HTMLElement", view.HTMLElement);
  expose("HTMLInputElement", view.HTMLInputElement);
  expose("HTMLButtonElement", view.HTMLButtonElement);
  expose("SVGElement", view.SVGElement);
  expose("Element", view.Element);
  expose("Node", view.Node);
  expose("DocumentFragment", view.DocumentFragment);
  expose("MutationObserver", view.MutationObserver);
  expose("getComputedStyle", view.getComputedStyle.bind(view));
  expose("requestAnimationFrame", (callback: FrameRequestCallback) =>
    setTimeout(() => callback(0), 0),
  );
  expose("cancelAnimationFrame", (id: number) => clearTimeout(id));
  expose("IS_REACT_ACT_ENVIRONMENT", true);
  expose(
    "ResizeObserver",
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
  view.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener(): void {},
    removeEventListener(): void {},
    addListener(): void {},
    removeListener(): void {},
    dispatchEvent(): boolean {
      return false;
    },
  })) as typeof window.matchMedia;
  assign.matchMedia = view.matchMedia;
}

installDom();

const { createRoot } = await import("react-dom/client");
const { MantineProvider } = await import("@mantine/core");
const buttonModule = await import("./PhotoAddButton.tsx");
const PhotoAddButton = buttonModule.PhotoAddButton as ComponentType<{
  onPhoto: (event: Event) => void;
  busy?: boolean;
}>;

function doc(): Document {
  return globalThis.document;
}

function addButton(): HTMLButtonElement {
  const found = [...doc().querySelectorAll("button")].find(
    (button) => button.getAttribute("aria-label") === "写真を追加",
  );
  if (!found) throw new Error("button not found: 写真を追加");
  return found;
}

function fileInput(): HTMLInputElement {
  const inputs = [...doc().querySelectorAll('input[type="file"]')];
  assert.equal(inputs.length, 1);
  const input = inputs[0];
  if (!(input instanceof HTMLInputElement)) throw new Error("file input missing");
  return input;
}

async function renderButton(
  onPhoto: (event: Event) => void = () => {},
): Promise<() => Promise<void>> {
  const container = doc().createElement("div");
  doc().body.appendChild(container);
  const root: Root = createRoot(container);
  await act(async () => {
    root.render(createElement(MantineProvider, null, createElement(PhotoAddButton, { onPhoto })));
  });
  return async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  };
}

testCase("＋は capture なしの image input をその場で開く", async () => {
  const seen: string[] = [];
  const unmount = await renderButton((event) => {
    const input = event.currentTarget ?? event.target;
    if (input instanceof HTMLInputElement) seen.push(input.accept);
  });

  const input = fileInput();
  assert.equal(input.getAttribute("accept"), "image/*");
  assert.equal(input.hasAttribute("capture"), false);
  assert.equal(input.getAttribute("type"), "file");

  const button = addButton();
  assert.equal(button.getAttribute("aria-expanded"), null);
  assert.equal(button.textContent?.replace(/\s+/g, ""), "＋");
  assert.equal(doc().querySelector("[data-photo-backdrop]"), null);
  assert.equal(
    [...doc().querySelectorAll("button")].some((item) => {
      const label = item.getAttribute("aria-label") ?? "";
      const text = item.textContent?.replace(/\s+/g, "") ?? "";
      return label === "撮る" || label === "選ぶ" || text === "撮る" || text === "選ぶ";
    }),
    false,
  );

  let clicks = 0;
  input.click = () => {
    clicks += 1;
  };
  await act(async () => {
    button.click();
  });
  assert.equal(clicks, 1);

  await act(async () => {
    input.dispatchEvent(new window.Event("change", { bubbles: true }));
  });
  assert.deepEqual(seen, ["image/*"]);
  await unmount();
});
