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

let reduceMotion = false;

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
    matches: query.includes("prefers-reduced-motion") ? reduceMotion : false,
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
const dialModule = await import("./PhotoSpeedDial.tsx");
const PhotoSpeedDial = dialModule.PhotoSpeedDial as ComponentType<{
  onPhoto: (event: Event) => void;
  busy?: boolean;
}>;

function doc(): Document {
  return globalThis.document;
}

function buttonNamed(name: string): HTMLButtonElement {
  const found = [...doc().querySelectorAll("button")].find((button) => {
    const label = button.getAttribute("aria-label");
    const text = button.textContent?.replace(/\s+/g, "") ?? "";
    return label === name || text === name;
  });
  if (!found) throw new Error(`button not found: ${name}`);
  return found;
}

function fileInput(source: "shoot" | "choose"): HTMLInputElement {
  const input = doc().querySelector(`input[data-photo-input="${source}"]`);
  if (!(input instanceof HTMLInputElement)) throw new Error(`input not found: ${source}`);
  return input;
}

function trackClicks(): string[] {
  const clicked: string[] = [];
  for (const source of ["shoot", "choose"] as const) {
    const input = fileInput(source);
    input.click = () => {
      clicked.push(source);
    };
  }
  return clicked;
}

async function renderDial(
  onPhoto: (event: Event) => void = () => {},
): Promise<() => Promise<void>> {
  const container = doc().createElement("div");
  doc().body.appendChild(container);
  const root: Root = createRoot(container);
  await act(async () => {
    root.render(createElement(MantineProvider, null, createElement(PhotoSpeedDial, { onPhoto })));
  });
  return async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  };
}

async function click(element: HTMLElement): Promise<void> {
  await act(async () => {
    element.click();
  });
}

testCase("閉じた＋は写真を追加で、撮ると選ぶの input が分かれている", async () => {
  const unmount = await renderDial();
  const toggle = buttonNamed("写真を追加");
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  assert.equal(toggle.getAttribute("aria-label"), "写真を追加");

  const shoot = fileInput("shoot");
  const choose = fileInput("choose");
  assert.equal(shoot.getAttribute("accept"), "image/*");
  assert.equal(shoot.getAttribute("capture"), "environment");
  assert.equal(choose.getAttribute("accept"), "image/*");
  assert.equal(choose.hasAttribute("capture"), false);

  const shootButton = buttonNamed("撮る");
  const chooseButton = buttonNamed("選ぶ");
  assert.equal(shootButton.getAttribute("aria-hidden"), "true");
  assert.equal(chooseButton.getAttribute("aria-hidden"), "true");
  assert.equal(shootButton.style.pointerEvents, "none");
  assert.ok(
    Number.parseFloat(chooseButton.style.bottom) > Number.parseFloat(shootButton.style.bottom),
  );

  const clicked = trackClicks();
  await click(shootButton);
  await click(chooseButton);
  assert.deepEqual(clicked, []);
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  await unmount();
});

testCase("＋で開き、×・背景・Esc で閉じる", async () => {
  const unmount = await renderDial();
  await click(buttonNamed("写真を追加"));
  const close = buttonNamed("閉じる");
  assert.equal(close.getAttribute("aria-expanded"), "true");
  assert.equal(close.getAttribute("aria-label"), "閉じる");
  assert.equal(buttonNamed("撮る").getAttribute("aria-hidden"), null);
  assert.equal(buttonNamed("選ぶ").getAttribute("aria-hidden"), null);
  assert.equal(buttonNamed("撮る").style.opacity, "1");
  assert.equal(buttonNamed("選ぶ").style.opacity, "1");
  assert.match(buttonNamed("撮る").style.transform, /translateY\(0/);
  assert.match(
    close.querySelector(".sake-photo-dial-motion")?.getAttribute("style") ?? "",
    /rotate\(45deg\)/,
  );

  await click(close);
  assert.equal(buttonNamed("写真を追加").getAttribute("aria-expanded"), "false");

  await click(buttonNamed("写真を追加"));
  const backdrop = doc().querySelector("[data-photo-backdrop]");
  if (!(backdrop instanceof HTMLElement)) throw new Error("backdrop missing");
  await click(backdrop);
  assert.equal(buttonNamed("写真を追加").getAttribute("aria-expanded"), "false");
  assert.equal(doc().querySelector("[data-photo-backdrop]"), null);

  await click(buttonNamed("写真を追加"));
  await act(async () => {
    globalThis.window.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  });
  assert.equal(buttonNamed("写真を追加").getAttribute("aria-expanded"), "false");
  await unmount();
});

testCase("撮るは capture=environment の input を押して閉じる", async () => {
  const unmount = await renderDial();
  await click(buttonNamed("写真を追加"));
  const clicked = trackClicks();
  await click(buttonNamed("撮る"));
  assert.deepEqual(clicked, ["shoot"]);
  assert.equal(fileInput("shoot").getAttribute("capture"), "environment");
  assert.equal(buttonNamed("写真を追加").getAttribute("aria-expanded"), "false");
  await unmount();
});

testCase("選ぶは capture のない input を押して閉じる", async () => {
  const unmount = await renderDial();
  await click(buttonNamed("写真を追加"));
  const clicked = trackClicks();
  await click(buttonNamed("選ぶ"));
  assert.deepEqual(clicked, ["choose"]);
  assert.equal(fileInput("choose").hasAttribute("capture"), false);
  assert.equal(buttonNamed("写真を追加").getAttribute("aria-expanded"), "false");
  await unmount();
});

testCase("どちらの input も同じ onPhoto に載る", async () => {
  const seen: string[] = [];
  const unmount = await renderDial((event) => {
    const input = event.currentTarget ?? event.target;
    if (input instanceof HTMLInputElement) seen.push(input.dataset.photoInput ?? "");
  });
  for (const source of ["shoot", "choose"] as const) {
    await act(async () => {
      fileInput(source).dispatchEvent(new window.Event("change", { bubbles: true }));
    });
  }
  assert.deepEqual(seen, ["shoot", "choose"]);
  await unmount();
});

testCase("prefers-reduced-motion ではアニメを省く", async () => {
  reduceMotion = true;
  const unmount = await renderDial();
  await click(buttonNamed("写真を追加"));
  assert.equal(buttonNamed("撮る").style.transition, "none");
  assert.equal(buttonNamed("選ぶ").style.transition, "none");
  const plus = buttonNamed("閉じる").querySelector(".sake-photo-dial-motion");
  assert.match(plus?.getAttribute("style") ?? "", /transition:\s*none/);
  reduceMotion = false;
  await unmount();
});
