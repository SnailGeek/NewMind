// @vitest-environment jsdom
/**
 * NewMindView 的集成测试：在 jsdom + obsidian 替身里跑真实的视图生命周期，
 * 覆盖渲染、快捷键编辑、折叠、撤销、保存与冲突保护。
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { strToU8 } from "fflate";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NewMindView } from "../src/view/newmind-view";
import { parseNewMindMarkdown, serializeNewMindMarkdown } from "../src/model/file-format";
import { createNode, type NewMindNode, type TopicStyle } from "../src/model/document";
import { exportXMind, importXMind } from "../src/model/xmind";
import { BRANCH_PALETTE, type ChartLayout } from "../src/layout/layout-chart";
import { TFile, Notice, MarkdownRenderer } from "./support/obsidian-stub";
import { xmindArchive } from "./support/xmind-fixtures";
import type { PlatformId } from "../src/view/keymap";
import type { WorkspaceLeaf } from "obsidian";
import type { TFile as ObsidianFile } from "obsidian";

const EXAMPLE = readFileSync(path.resolve(process.cwd(), "docs/examples/classic-dark.newmind.md"), "utf8");

type Harness = ReturnType<typeof createHarness>;

function createHarness(diskText = EXAMPLE, platform?: PlatformId) {
  const files = new Map<string, string>([["逻辑图.md", diskText]]);
  const backups = new Map<string, string>();
  const xmindFiles = new Map<string, Uint8Array>();
  const binaryWrites = new Map<string, Uint8Array>();
  const opened: string[] = [];
  const openedLinks: Array<{ href: string; sourcePath: string; newLeaf: boolean }> = [];
  const binaries = new Map<string, Uint8Array>();
  const writes: string[] = [];
  const notices: string[] = [];
  const file = new TFile("逻辑图.md");

  const vault = {
    read: async (target: TFile) => files.get(target.path) ?? "",
    cachedRead: async (target: TFile) => files.get(target.path) ?? "",
    process: async (target: TFile, mutate: (text: string) => string) => {
      const before = files.get(target.path) ?? "";
      const next = mutate(before);
      if (typeof next === "string" && next !== before) {
        files.set(target.path, next);
        writes.push(next);
      }
      return files.get(target.path) ?? "";
    },
    create: async (targetPath: string, data: string) => {
      files.set(targetPath, data);
      return new TFile(targetPath);
    },
    createFolder: async () => {},
    getFiles: () => [file, ...Array.from(xmindFiles.keys(), (path) => new TFile(path))],
    getAbstractFileByPath: () => null,
    adapter: {
      exists: async (path: string) =>
        backups.has(path) || files.has(path) || xmindFiles.has(path) || binaryWrites.has(path),
      write: async (path: string, data: string) => {
        backups.set(path, data);
      },
      readBinary: async (path: string) => {
        const bytes = xmindFiles.get(path) ?? binaries.get(path);
        if (!bytes) throw new Error(`没有这个文件：${path}`);
        return bytes.slice().buffer;
      },
      writeBinary: async (path: string, data: ArrayBuffer) => {
        if (state.writeBinaryError) throw state.writeBinaryError;
        const bytes = new Uint8Array(data);
        binaryWrites.set(path, bytes);
        binaries.set(path, bytes);
      },
    },
  };

  // 真实 Obsidian 里 activeLeaf 会指向正在使用的叶子；替身默认如此，测试可以改 activeLeaf 模拟「切到别的标签页」。
  const state: {
    activeLeaf: { view?: unknown } | unknown;
    openFileImpl?: (target: TFile) => void | Promise<void>;
    writeBinaryError?: Error;
  } = { activeLeaf: null };
  let view: NewMindView;
  const workspace = {
    on: () => ({ id: "event" }),
    offref: () => {},
    trigger: () => {},
    getActiveViewOfType: () => {
      const active = state.activeLeaf as { view?: unknown } | null;
      return active?.view ?? null;
    },
    getLeavesOfType: () => [],
    getMostRecentLeaf: () => null,
    get activeLeaf() {
      return state.activeLeaf;
    },
    getLeaf: () => ({
      openFile: async (target: TFile) => {
        opened.push(target.path);
        await state.openFileImpl?.(target);
      },
      setViewState: async () => {},
    }),
    openLinkText: async (href: string, sourcePath: string, newLeaf = false) => {
      openedLinks.push({ href, sourcePath, newLeaf });
    },
  };
  const app = {
    vault,
    workspace,
    metadataCache: { getFileCache: () => ({ frontmatter: { newmind: true } }) },
  };
  const leaf = { app, view: null as unknown as NewMindView, setViewState: async () => {} };
  view = new NewMindView(leaf as unknown as WorkspaceLeaf, undefined, platform);
  leaf.view = view;
  state.activeLeaf = leaf;
  view.file = file as unknown as ObsidianFile;

  return {
    view,
    app,
    file,
    files,
    backups,
    xmindFiles,
    binaryWrites,
    opened,
    openedLinks,
    binaries,
    writes,
    notices,
    leaf,
    state,
  };
}

function documentOf(view: NewMindView) {
  return parseNewMindMarkdown(view.getViewData());
}

function press(target: EventTarget, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

function nodes(view: NewMindView): Element[] {
  return Array.from(view.containerEl.querySelectorAll("[data-node-id]:not([data-note-id]):not([data-collapse-id])"));
}

function editorOf(view: NewMindView): HTMLTextAreaElement {
  return view.containerEl.querySelector("textarea.newmind-node-editor") as HTMLTextAreaElement;
}

let harness: Harness;

/** onOpen + 固定画布尺寸 + 灌入示例文件；换平台时复用同一套初始化。 */
async function open(target: Harness): Promise<Harness> {
  await (target.view as unknown as { onOpen(): Promise<void> }).onOpen();
  // jsdom 不做布局，画布尺寸恒为 0；给一个固定尺寸，让缩放/适应/居中的几何路径可测。
  const canvas = target.view.containerEl.querySelector(".newmind-canvas-wrap") as HTMLElement;
  Object.defineProperty(canvas, "clientWidth", { value: 900 });
  Object.defineProperty(canvas, "clientHeight", { value: 600 });
  target.view.setViewData(EXAMPLE, true);
  return target;
}

beforeEach(async () => {
  harness = await open(createHarness());
});

afterEach(() => {
  for (const dialog of Array.from(document.querySelectorAll<HTMLElement>(".newmind-interop-result-modal"))) {
    const close = Array.from(dialog.querySelectorAll("button")).find((button) => button.textContent === "知道了");
    close?.click();
  }
  harness?.view.unload();
  document.body.replaceChildren();
});

describe("NewMindView 渲染", () => {
  it("把示例文件画成九个主题并显示中心主题文字", () => {
    expect(nodes(harness.view)).toHaveLength(9);
    const texts = Array.from(harness.view.containerEl.querySelectorAll("text")).map((el) => el.textContent);
    expect(texts).toContain("中心主题");
    expect(texts).toContain("分支主题");
    expect(texts).toContain("子主题");
    expect(harness.view.containerEl.querySelector(".newmind-status")?.textContent).toBeTruthy();
  });

  it("缩放标签随视图缩放变化", () => {
    const label = harness.view.containerEl.querySelector(".newmind-zoom-label");
    expect(label?.textContent).toMatch(/^\d+%$/);
    press(window, { key: "=", metaKey: true });
    const zoomedIn = Number(label!.textContent!.replace("%", ""));
    press(window, { key: "-", metaKey: true });
    const zoomedOut = Number(label!.textContent!.replace("%", ""));
    expect(zoomedOut).toBeLessThan(zoomedIn);
  });

  it("⌘0 回到实际大小，⇧⌘0 适应画布", () => {
    const label = harness.view.containerEl.querySelector(".newmind-zoom-label");
    const scaleOf = () => Number(label!.textContent!.replace("%", ""));

    press(window, { key: "0", code: "Digit0", metaKey: true });
    expect(scaleOf()).toBe(100);

    press(window, { key: ")", code: "Digit0", metaKey: true, shiftKey: true });
    expect(scaleOf()).toBeLessThan(100);
    expect(scaleOf()).toBeGreaterThan(0);
  });
});

describe("NewMindView 透明原地编辑框", () => {
  const pluginCss = readFileSync(path.resolve(process.cwd(), "styles.css"), "utf8");
  // 模拟 Obsidian 默认主题里对普通 textarea 的通用普通态/聚焦态规则：
  // 浅色输入框背景、边框、外阴影和轮廓。插件的透明规则必须能压过它们。
  const hostCss = `
    body {
      --background-primary: #fafafa;
      --text-normal: #222222;
      --text-muted: #666666;
      --background-modifier-border: #d0d0d0;
      --background-modifier-border-focus: #7f6df2;
      --interactive-accent: #7f6df2;
      --font-interface: sans-serif;
      --font-ui-smaller: 12px;
      --font-ui-medium: 14px;
    }
    textarea {
      background-color: #ffffff;
      background-image: linear-gradient(#f8f8f8, #f8f8f8);
      border: 1px solid #d0d0d0;
      box-shadow: 0 0 0 1px #dddddd;
      outline: 2px solid #00aa00;
    }
    textarea:focus {
      background-color: #ffffff;
      background-image: linear-gradient(#ffffff, #ffffff);
      border-color: #7f6df2;
      box-shadow: 0 0 0 2px #ff0000;
      outline: 2px solid #ff8800;
    }
  `;
  type EditorInternals = {
    viewport: { x: number; y: number; scale: number };
    layout: ChartLayout;
    render: () => void;
    store: { execute: (command: unknown) => unknown };
  };
  const internals = (): EditorInternals => harness.view as unknown as EditorInternals;
  const setViewport = (viewport = { x: 0, y: 0, scale: 1 }): void => {
    internals().viewport = viewport;
    internals().render();
  };
  const cssColor = (hex: string): string => {
    const probe = document.createElement("span");
    probe.style.color = hex;
    return probe.style.color;
  };
  const canvasTexts = (): Array<string | null> =>
    Array.from(harness.view.containerEl.querySelectorAll(".newmind-svg text")).map((el) => el.textContent);

  let hostStyle: HTMLStyleElement;
  let pluginStyle: HTMLStyleElement;

  beforeEach(() => {
    hostStyle = document.createElement("style");
    hostStyle.textContent = hostCss;
    pluginStyle = document.createElement("style");
    pluginStyle.textContent = pluginCss;
    document.head.append(hostStyle, pluginStyle);
    // 真实焦点与 :focus 计算样式需要元素确实在 document 里。
    document.body.appendChild(harness.view.containerEl);
  });

  afterEach(() => {
    hostStyle.remove();
    pluginStyle.remove();
  });

  it("普通态与聚焦态透明，画布继续绘制真实主题并隐藏编辑中的节点文字", () => {
    internals().store.execute({
      type: "patch-topic",
      id: "root",
      patch: {
        style: {
          fill: "#112233",
          textColor: "#FAFAFA",
          borderColor: "#FF0000",
          borderWidth: 4,
          shape: "rounded",
          align: "center",
        },
      },
    });
    setViewport();

    press(window, { key: " " });
    const editor = editorOf(harness.view);
    expect(editor.hidden).toBe(false);
    expect(editor.value).toBe("中心主题");
    const node = internals().layout.nodeById.get("root")!;

    const assertTransparent = (): void => {
      const style = getComputedStyle(editor);
      expect(style.backgroundColor).toBe("rgba(0, 0, 0, 0)");
      expect(style.backgroundImage).toBe("none");
      expect(style.borderTopStyle).toBe("none");
      expect(style.boxShadow).toBe("none");
      expect(style.outlineStyle).toBe("none");
    };

    // 先看普通态，再看聚焦态：宿主的两套通用规则都不能再盖住主题。
    editor.blur();
    expect(editor.matches(":focus")).toBe(false);
    assertTransparent();
    editor.focus();
    expect(editor.matches(":focus")).toBe(true);
    assertTransparent();

    // 编辑文字与光标消费解析后的布局外观。
    expect(editor.style.color).toBe(cssColor(node.textColor));
    expect(editor.style.caretColor).toBe(cssColor(node.textColor));
    expect(editor.style.fontFamily).toBe(node.fontFamily);
    expect(editor.style.fontSize).toBe(`${node.fontSize}px`);
    expect(editor.style.lineHeight).toBe(`${node.lineHeight}px`);
    expect(editor.style.fontWeight).toBe(String(node.fontWeight));
    expect(editor.style.textAlign).toBe(node.align);
    expect(editor.style.paddingLeft).toBe(`${node.paddingLeft}px`);
    expect(editor.style.paddingRight).toBe(`${node.paddingRight}px`);
    expect(editor.style.paddingTop).toBe(`${(node.height - node.lineHeight) / 2}px`);
    expect(editor.style.borderRadius).toBe("16px");

    // 节点本体（填充、形状、边框）仍由画布 SVG 绘制，只是目标文字交给 textarea。
    const shape = harness.view.containerEl.querySelector('[data-node-id="root"]')!;
    expect(shape.tagName.toLowerCase()).toBe("rect");
    expect(shape.getAttribute("fill")).toBe("#112233");
    expect(shape.getAttribute("stroke")).toBe("#FF0000");
    expect(shape.getAttribute("stroke-width")).toBe("4");
    expect(shape.getAttribute("rx")).toBe("16");
    expect(canvasTexts()).not.toContain("中心主题");
    expect(canvasTexts()).toContain("分支主题");
  });

  it.each([
    {
      name: "浅色圆角",
      shape: "rounded" as const,
      fill: "#FFFFFF",
      textColor: "#222222",
      borderColor: "#FF8800",
      borderWidth: 3,
      align: "left" as const,
      tag: "rect",
      rx: "16",
      borderRadius: "16px",
    },
    {
      name: "深色直角",
      shape: "rect" as const,
      fill: "#1A1A1A",
      textColor: "#F5F5F5",
      borderColor: "#00AAFF",
      borderWidth: 2,
      align: "right" as const,
      tag: "rect",
      rx: "0",
      borderRadius: "0px",
    },
    {
      name: "椭圆",
      shape: "ellipse" as const,
      fill: "#336699",
      textColor: "#FFFFFF",
      borderColor: "#FFCC00",
      borderWidth: 5,
      align: "center" as const,
      tag: "ellipse",
      rx: null,
      borderRadius: "50%",
    },
  ])(
    "编辑 $name 主题时覆盖层透明，文字区域与画布形状一致",
    (scenario) => {
      internals().store.execute({
        type: "patch-topic",
        id: "root",
        patch: {
          style: {
            fill: scenario.fill,
            textColor: scenario.textColor,
            borderColor: scenario.borderColor,
            borderWidth: scenario.borderWidth,
            shape: scenario.shape,
            align: scenario.align,
          },
        },
      });
      setViewport();

      press(window, { key: " " });
      const editor = editorOf(harness.view);
      expect(editor.hidden).toBe(false);
      editor.focus();
      expect(getComputedStyle(editor).backgroundColor).toBe("rgba(0, 0, 0, 0)");
      expect(getComputedStyle(editor).boxShadow).toBe("none");

      const node = internals().layout.nodeById.get("root")!;
      expect(editor.style.color).toBe(cssColor(scenario.textColor));
      expect(editor.style.caretColor).toBe(cssColor(scenario.textColor));
      expect(editor.style.textAlign).toBe(scenario.align);
      expect(parseFloat(editor.style.paddingLeft)).toBeCloseTo(node.paddingLeft, 3);
      expect(parseFloat(editor.style.paddingRight)).toBeCloseTo(node.paddingRight, 3);
      expect(editor.style.borderRadius).toBe(scenario.borderRadius);

      const shape = harness.view.containerEl.querySelector('[data-node-id="root"]')!;
      expect(shape.tagName.toLowerCase()).toBe(scenario.tag);
      expect(shape.getAttribute("fill")).toBe(scenario.fill);
      expect(shape.getAttribute("stroke")).toBe(scenario.borderColor);
      expect(shape.getAttribute("stroke-width")).toBe(String(scenario.borderWidth));
      if (scenario.tag === "ellipse") {
        expect(parseFloat(shape.getAttribute("rx")!)).toBeCloseTo(node.width / 2, 6);
        expect(parseFloat(shape.getAttribute("ry")!)).toBeCloseTo(node.height / 2, 6);
      } else {
        expect(shape.getAttribute("rx")).toBe(scenario.rx);
      }
      expect(canvasTexts()).not.toContain("中心主题");
    },
  );

  it("没有显式填充的主题沿用默认分支外观，编辑覆盖层透明且文字样式来自解析布局", () => {
    // 示例的第一条分支没有任何显式 style：填充与文字色来自默认分支色板（色板值由 themes 单测固定）。
    const defaultBranch = BRANCH_PALETTE[0]!;
    setViewport();
    harness.view.containerEl
      .querySelector('[data-node-id="topic-1"]')!
      .dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    const editor = editorOf(harness.view);
    expect(editor.hidden).toBe(false);
    expect(editor.value).toBe("分支主题");
    editor.focus();

    const node = internals().layout.nodeById.get("topic-1")!;
    expect(node.fill).toBe(defaultBranch.branch);
    expect(node.textColor).toBe(defaultBranch.branchText);
    expect(getComputedStyle(editor).backgroundColor).toBe("rgba(0, 0, 0, 0)");
    expect(getComputedStyle(editor).backgroundImage).toBe("none");
    expect(getComputedStyle(editor).borderTopStyle).toBe("none");
    expect(getComputedStyle(editor).boxShadow).toBe("none");
    expect(editor.style.color).toBe(cssColor(defaultBranch.branchText));
    expect(editor.style.caretColor).toBe(cssColor(defaultBranch.branchText));
    expect(editor.style.fontFamily).toBe(node.fontFamily);
    expect(editor.style.fontSize).toBe(`${node.fontSize}px`);
    expect(editor.style.fontWeight).toBe(String(node.fontWeight));
    expect(editor.style.textAlign).toBe(node.align);
    expect(editor.style.paddingLeft).toBe(`${node.paddingLeft}px`);
    expect(editor.style.paddingRight).toBe(`${node.paddingRight}px`);
    expect(editor.style.borderRadius).toBe("16px");

    // 画布继续绘制默认填充与形状；被编辑的分支文字由 textarea 接管，其他分支照常显示。
    const shape = harness.view.containerEl.querySelector('[data-node-id="topic-1"]')!;
    expect(shape.tagName.toLowerCase()).toBe("rect");
    expect(shape.getAttribute("fill")).toBe(defaultBranch.branch);
    expect(shape.getAttribute("stroke")).toBeNull();
    expect(shape.getAttribute("rx")).toBe("16");
    expect(canvasTexts().filter((text) => text === "分支主题")).toHaveLength(3);
  });

  it("空白新主题在输入前就显示真实填充、形状与边框，输入后透明仍保持", () => {
    const root = createNode("", "root");
    root.style = {
      fill: "#F2B804",
      textColor: "#111111",
      borderColor: "#333333",
      borderWidth: 2,
      shape: "ellipse",
    };
    const blank = serializeNewMindMarkdown({ version: 2, root });
    harness.files.set("逻辑图.md", blank);
    harness.view.setViewData(blank, true);
    setViewport();

    press(window, { key: " " });
    const editor = editorOf(harness.view);
    expect(editor.hidden).toBe(false);
    expect(editor.value).toBe("");
    editor.focus();
    expect(getComputedStyle(editor).backgroundColor).toBe("rgba(0, 0, 0, 0)");
    expect(editor.style.color).toBe(cssColor("#111111"));
    expect(editor.style.caretColor).toBe(cssColor("#111111"));
    expect(editor.style.borderRadius).toBe("50%");

    const before = harness.view.containerEl.querySelector('[data-node-id="root"]')!;
    expect(before.tagName.toLowerCase()).toBe("ellipse");
    expect(before.getAttribute("fill")).toBe("#F2B804");
    expect(before.getAttribute("stroke")).toBe("#333333");
    expect(before.getAttribute("stroke-width")).toBe("2");

    editor.value = "第一个字";
    editor.dispatchEvent(new Event("input", { bubbles: true }));
    expect(getComputedStyle(editor).backgroundColor).toBe("rgba(0, 0, 0, 0)");
    const after = harness.view.containerEl.querySelector('[data-node-id="root"]')!;
    expect(after.getAttribute("fill")).toBe("#F2B804");
    expect(after.getAttribute("stroke")).toBe("#333333");

    press(editor, { key: "Enter" });
    expect(editor.hidden).toBe(true);
    expect(documentOf(harness.view).root.text).toBe("第一个字");
    expect(documentOf(harness.view).root.style).toEqual({
      fill: "#F2B804",
      textColor: "#111111",
      borderColor: "#333333",
      borderWidth: 2,
      shape: "ellipse",
    });
    expect(canvasTexts()).toContain("第一个字");
  });

  it("缩放、平移、多行增长和重绘后，覆盖层仍透明且与主题对齐", () => {
    internals().store.execute({
      type: "patch-topic",
      id: "root",
      patch: {
        style: {
          fill: "#223344",
          textColor: "#FFFFFF",
          borderColor: "#FFCC00",
          borderWidth: 3,
          shape: "rounded",
          align: "left",
        },
      },
    });
    setViewport();
    press(window, { key: "=", metaKey: true });
    expect(internals().viewport.scale).toBeGreaterThan(1);

    press(window, { key: " " });
    const editor = editorOf(harness.view);
    const node = internals().layout.nodeById.get("root")!;
    const firstViewport = internals().viewport;
    expect(editor.hidden).toBe(false);
    editor.focus();
    expect(getComputedStyle(editor).backgroundColor).toBe("rgba(0, 0, 0, 0)");
    expect(getComputedStyle(editor).boxShadow).toBe("none");
    const expectClose = (actual: string, expected: number): void => {
      expect(parseFloat(actual)).toBeCloseTo(expected, 3);
    };
    expectClose(editor.style.left, node.x * firstViewport.scale + firstViewport.x);
    expectClose(editor.style.top, node.y * firstViewport.scale + firstViewport.y);
    expectClose(editor.style.width, node.width * firstViewport.scale);
    expectClose(editor.style.fontSize, node.fontSize * firstViewport.scale);
    expectClose(editor.style.lineHeight, node.lineHeight * firstViewport.scale);

    const beforeHeight = parseFloat(editor.style.height);
    editor.value = "第一行\n第二行\n第三行\n第四行";
    editor.dispatchEvent(new Event("input", { bubbles: true }));
    expect(parseFloat(editor.style.height)).toBeGreaterThan(beforeHeight);
    expectClose(editor.style.width, node.width * firstViewport.scale);
    expect(getComputedStyle(editor).backgroundColor).toBe("rgba(0, 0, 0, 0)");

    // 编辑中画布平移/重绘（例如外部布局变化）后，覆盖层仍贴着主题并消费最新布局。
    internals().viewport = { scale: 1.5, x: 37, y: -21 };
    internals().render();
    const viewport = internals().viewport;
    expect(editor.hidden).toBe(false);
    expect(editor.value).toBe("第一行\n第二行\n第三行\n第四行");
    expectClose(editor.style.left, node.x * viewport.scale + viewport.x);
    expectClose(editor.style.top, node.y * viewport.scale + viewport.y);
    expectClose(editor.style.width, node.width * viewport.scale);
    expectClose(editor.style.fontSize, node.fontSize * viewport.scale);
    expectClose(editor.style.lineHeight, node.lineHeight * viewport.scale);
    expectClose(editor.style.borderRadius, 16 * viewport.scale);
    expect(parseFloat(editor.style.height)).toBeGreaterThan(beforeHeight);
    expect(getComputedStyle(editor).backgroundColor).toBe("rgba(0, 0, 0, 0)");
    expect(canvasTexts()).not.toContain("第一行");
    expect(harness.view.containerEl.querySelector('[data-node-id="root"]')?.getAttribute("fill")).toBe("#223344");

    press(editor, { key: "Enter" });
    expect(editor.hidden).toBe(true);
    expect(documentOf(harness.view).root.text).toBe("第一行\n第二行\n第三行\n第四行");
    expect(documentOf(harness.view).root.style).toEqual({
      fill: "#223344",
      textColor: "#FFFFFF",
      borderColor: "#FFCC00",
      borderWidth: 3,
      shape: "rounded",
      align: "left",
    });
    expect(canvasTexts()).toContain("第一行");
  });

  it("提交、取消、空白文本与撤销重做保持原语义，且编辑不写入样式历史", () => {
    const explicitStyle = {
      fill: "#123456",
      textColor: "#FEDCBA",
      borderColor: "#00FF00",
      borderWidth: 3,
      shape: "rect" as const,
      align: "right" as const,
    };
    internals().store.execute({
      type: "patch-topic",
      id: "root",
      patch: { style: explicitStyle },
    });
    setViewport();
    const before = harness.view.getViewData();
    const canvas = harness.view.containerEl.querySelector(".newmind-canvas-wrap") as HTMLElement;

    press(window, { key: " " });
    let editor = editorOf(harness.view);
    expect(editor.hidden).toBe(false);
    expect(harness.view.getViewData()).toBe(before);
    editor.value = "不该保存";
    press(editor, { key: "Escape" });
    expect(editor.hidden).toBe(true);
    expect(harness.view.getViewData()).toBe(before);
    expect(document.activeElement).toBe(canvas);
    expect(canvasTexts()).toContain("中心主题");
    expect(canvasTexts()).not.toContain("不该保存");

    // 空白文本仍视为没有修改，不新增撤销步骤。
    press(window, { key: " " });
    editor = editorOf(harness.view);
    editor.value = "   ";
    editor.dispatchEvent(new Event("input", { bubbles: true }));
    press(editor, { key: "Enter" });
    expect(editor.hidden).toBe(true);
    expect(harness.view.getViewData()).toBe(before);
    expect(canvasTexts()).toContain("中心主题");

    press(window, { key: " " });
    editor = editorOf(harness.view);
    editor.value = "提交后的文字";
    editor.dispatchEvent(new Event("input", { bubbles: true }));
    press(editor, { key: "Enter" });
    expect(editor.hidden).toBe(true);
    expect(document.activeElement).toBe(canvas);
    expect(documentOf(harness.view).root.text).toBe("提交后的文字");
    expect(documentOf(harness.view).root.style).toEqual(explicitStyle);
    expect(canvasTexts()).toContain("提交后的文字");

    // 文本修改只占一条历史：一次撤销就回到编辑前，样式覆盖不会被撤销或重写。
    press(window, { key: "z", metaKey: true });
    expect(documentOf(harness.view).root.text).toBe("中心主题");
    expect(documentOf(harness.view).root.style).toEqual(explicitStyle);
    expect(harness.view.getViewData()).toBe(before);
    press(window, { key: "z", metaKey: true, shiftKey: true });
    expect(documentOf(harness.view).root.text).toBe("提交后的文字");
    expect(documentOf(harness.view).root.style).toEqual(explicitStyle);
  });

  it("透明规则不泄露到备注、查找、大纲、属性面板和其他 textarea", () => {
    const canvas = harness.view.containerEl.querySelector(".newmind-canvas-wrap") as HTMLElement;
    const bareInCanvas = document.createElement("textarea");
    bareInCanvas.className = "unrelated-textarea";
    canvas.appendChild(bareInCanvas);
    const bareInBody = document.createElement("textarea");
    document.body.appendChild(bareInBody);
    for (const bare of [bareInCanvas, bareInBody]) {
      bare.focus();
      const style = getComputedStyle(bare);
      expect(style.backgroundColor).toBe("rgb(255, 255, 255)");
      expect(style.borderTopStyle).toBe("solid");
      expect(style.boxShadow).not.toBe("none");
    }

    const inspectorInput = canvas.querySelector(".newmind-inspector-input") as HTMLInputElement;
    inspectorInput.focus();
    expect(getComputedStyle(inspectorInput).backgroundColor).toBe("rgb(16, 16, 16)");
    expect(getComputedStyle(inspectorInput).borderTopStyle).toBe("solid");

    harness.view.openFind();
    const findInput = canvas.querySelector(".newmind-find-input") as HTMLInputElement;
    findInput.focus();
    expect(getComputedStyle(findInput).backgroundColor).toBe("rgb(26, 26, 26)");
    expect(getComputedStyle(findInput).borderTopStyle).toBe("solid");
    const findBar = canvas.querySelector(".newmind-find-bar") as HTMLElement;
    findBar.hidden = true;

    harness.view.openNote();
    const noteInput = document.querySelector(".newmind-note-modal textarea.newmind-note-input") as HTMLTextAreaElement;
    expect(noteInput).not.toBeNull();
    noteInput.focus();
    expect(getComputedStyle(noteInput).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
    expect(getComputedStyle(noteInput).borderTopStyle).toBe("solid");
    Array.from(document.querySelectorAll(".newmind-note-modal button"))
      .find((button) => button.textContent === "取消")!
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));

    harness.view.openOutliner();
    const outlinerInput = document.querySelector(".newmind-outliner-input") as HTMLInputElement;
    expect(outlinerInput).not.toBeNull();
    outlinerInput.focus();
    expect(getComputedStyle(outlinerInput).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
    expect(getComputedStyle(outlinerInput).borderTopStyle).toBe("solid");
    document.querySelectorAll(".modal-container").forEach((modal) => modal.remove());
  });

  it("选中 halo、跟手卡透明度和落点胶囊保持原有样式", () => {
    setViewport();
    const canvas = harness.view.containerEl.querySelector(".newmind-canvas-wrap") as HTMLElement;
    Object.defineProperty(canvas, "setPointerCapture", { value: () => {} });
    Object.defineProperty(canvas, "releasePointerCapture", { value: () => {} });
    Object.defineProperty(canvas, "hasPointerCapture", { value: () => false });
    const halo = Array.from(harness.view.containerEl.querySelectorAll("rect")).filter(
      (el) => el.getAttribute("stroke") === "#FFFFFF" && el.getAttribute("stroke-width") === "2",
    );
    expect(halo.length).toBeGreaterThan(0);

    const pointer = (type: string, x: number, y: number): MouseEvent => {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y });
      Object.defineProperty(event, "pointerId", { value: 1 });
      return event;
    };
    const source = internals().layout.nodeById.get("topic-3")!;
    const target = internals().layout.nodeById.get("topic-1")!;
    const sourceEl = nodes(harness.view).find((el) => el.getAttribute("data-node-id") === "topic-3")!;
    sourceEl.dispatchEvent(pointer("pointerdown", source.centerX, source.centerY));
    canvas.dispatchEvent(pointer("pointermove", target.centerX, target.y + 6));
    const card = canvas.querySelector(".newmind-drag-card") as HTMLElement;
    expect(card).not.toBeNull();
    expect(getComputedStyle(card).opacity).toBe("0.7");
    expect(getComputedStyle(card).borderTopStyle).toBe("none");
    expect(canvas.querySelector(".newmind-drop-slot")?.getAttribute("stroke")).toBe("#2EBDFF");
    expect(canvas.querySelectorAll(".newmind-drop-pill")).toHaveLength(1);
    canvas.dispatchEvent(pointer("pointerup", target.centerX, target.y + 6));
    expect(canvas.querySelector(".newmind-drag-card")).toBeNull();
  });

  it("编辑中导出 SVG、PNG 与打印仍使用真实主题，且不包含编辑覆盖层或编辑器 UI", async () => {
    internals().store.execute({
      type: "patch-topic",
      id: "root",
      patch: {
        style: {
          fill: "#112233",
          textColor: "#FAFAFA",
          borderColor: "#FF0000",
          borderWidth: 4,
          shape: "ellipse",
          align: "right",
        },
      },
    });
    setViewport();
    press(window, { key: " " });
    const editor = editorOf(harness.view);
    editor.value = "编辑中的草稿";
    editor.dispatchEvent(new Event("input", { bubbles: true }));
    expect(editor.hidden).toBe(false);
    expect(canvasTexts()).not.toContain("中心主题");

    const assertStaticMarkup = (markup: string): void => {
      expect(markup).toContain("中心主题");
      expect(markup).not.toContain("编辑中的草稿");
      expect(markup).not.toContain("newmind-node-editor");
      expect(markup).not.toContain("textarea");
      const host = document.createElement("div");
      host.innerHTML = markup;
      const shape = host.querySelector('[data-node-id="root"]')!;
      expect(shape.tagName.toLowerCase()).toBe("ellipse");
      expect(shape.getAttribute("fill")).toBe("#112233");
      expect(shape.getAttribute("stroke")).toBe("#FF0000");
      expect(shape.getAttribute("stroke-width")).toBe("4");
      const rendered = host.querySelector("text")!;
      expect(rendered.getAttribute("fill")).toBe("#FAFAFA");
      expect(rendered.getAttribute("text-anchor")).toBe("end");
    };

    await harness.view.exportSvgFile();
    const svgMarkup = harness.backups.get("逻辑图.svg")!;
    expect(svgMarkup).toBeTruthy();
    assertStaticMarkup(svgMarkup);

    const proto = HTMLCanvasElement.prototype;
    const originalGetContext = Object.getOwnPropertyDescriptor(proto, "getContext");
    const originalToBlob = Object.getOwnPropertyDescriptor(proto, "toBlob");
    const url = URL as unknown as Record<string, unknown>;
    const originalCreateObjectURL = url.createObjectURL;
    const originalRevokeObjectURL = url.revokeObjectURL;
    let lastBlob: Blob | null = null;
    let pngMarkup = "";
    url.createObjectURL = (blob: Blob) => {
      lastBlob = blob;
      return "blob:newmind-test";
    };
    url.revokeObjectURL = () => {};
    vi.stubGlobal(
      "Image",
      class {
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_value: string) {
          const blob = lastBlob;
          void (async () => {
            pngMarkup = blob ? await blob.text() : "";
            this.onload?.();
          })();
        }
      },
    );
    Object.defineProperty(proto, "getContext", {
      configurable: true,
      value: () => ({ scale() {}, drawImage() {} }),
    });
    Object.defineProperty(proto, "toBlob", {
      configurable: true,
      value: (callback: BlobCallback) =>
        callback(new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" })),
    });
    try {
      await harness.view.exportPngFile();
    } finally {
      vi.unstubAllGlobals();
      if (originalGetContext) Object.defineProperty(proto, "getContext", originalGetContext);
      else delete (proto as unknown as Record<string, unknown>).getContext;
      if (originalToBlob) Object.defineProperty(proto, "toBlob", originalToBlob);
      else delete (proto as unknown as Record<string, unknown>).toBlob;
      if (originalCreateObjectURL === undefined) delete url.createObjectURL;
      else url.createObjectURL = originalCreateObjectURL;
      if (originalRevokeObjectURL === undefined) delete url.revokeObjectURL;
      else url.revokeObjectURL = originalRevokeObjectURL;
    }
    expect(harness.binaries.get("逻辑图.png")).toEqual(new Uint8Array([137, 80, 78, 71]));
    assertStaticMarkup(pngMarkup);

    const printed: string[] = [];
    const fakeWindow = {
      document: { write: (html: string) => printed.push(html), close: () => {} },
      focus: () => {},
      print: () => {},
    };
    const openSpy = vi.spyOn(window, "open").mockReturnValue(fakeWindow as unknown as Window);
    const timerSpy = vi.spyOn(window, "setTimeout").mockImplementation((() => 0) as unknown as typeof setTimeout);
    try {
      harness.view.printChart();
    } finally {
      openSpy.mockRestore();
      timerSpy.mockRestore();
    }
    expect(printed).toHaveLength(1);
    assertStaticMarkup(printed[0]!.replace(/^[\s\S]*<body>/u, "").replace(/<\/body>[\s\S]*$/u, ""));
  });
});

describe("NewMindView 与 Obsidian 全局快捷键抢事件", () => {
  /** 模拟 Obsidian：在 document 的冒泡阶段先把 Cmd 组合键吃掉。 */
  function withObsidianSwallowing(handler: () => void): void {
    const swallow = (event: KeyboardEvent) => {
      if (!event.metaKey && !event.ctrlKey) return;
      event.preventDefault();
      event.stopPropagation();
    };
    document.addEventListener("keydown", swallow);
    try {
      handler();
    } finally {
      document.removeEventListener("keydown", swallow);
    }
  }

  it("⌘/ 折叠仍然生效", () => {
    press(window, { key: "ArrowRight" });
    const before = nodes(harness.view).length;
    withObsidianSwallowing(() => press(window, { key: "/", metaKey: true }));
    expect(nodes(harness.view).length).toBeLessThan(before);
  });

  it("⇧⌘/ 全部折叠仍然生效（美式键盘上报 key=?）", () => {
    press(window, { key: "ArrowRight" });
    withObsidianSwallowing(() => press(window, { key: "?", metaKey: true, shiftKey: true, code: "Slash" }));
    expect(nodes(harness.view)).toHaveLength(1);
  });

  it("⌘Enter 插入父主题仍然生效", () => {
    press(window, { key: "ArrowRight" });
    const branchId = documentOf(harness.view).root.children[0]!.id;
    withObsidianSwallowing(() => press(window, { key: "Enter", metaKey: true }));
    const first = documentOf(harness.view).root.children[0]!;
    expect(first.id).not.toBe(branchId);
    expect(first.children.map(child => child.id)).toEqual([branchId]);
  });

  it("⌥⌘N 打开备注弹窗（按 code 判定，兼容 macOS 死键）", () => {
    press(window, { key: "˜", code: "KeyN", metaKey: true, altKey: true });
    expect(document.querySelector(".modal-container")).not.toBeNull();
  });

  it("⇧⌘N 不再由 DOM 抢，交给 Obsidian 快捷键系统（命令带默认热键）", () => {
    press(window, { key: "ArrowRight" });
    const event = withObsidianSwallowing(() => press(window, { key: "N", metaKey: true, shiftKey: true }));
    expect(document.querySelector(".modal-container")).toBeNull();
    expect(event).not.toBeNull();
  });
});

describe("NewMindView 只在真正活跃时响应快捷键", () => {
  it("切到别的标签页后，快捷键不再作用在这张看不见的画布上", () => {
    const before = harness.view.getViewData();
    harness.state.activeLeaf = { view: {} }; // 用户切到了别的叶子
    press(window, { key: "Tab" });
    expect(harness.view.getViewData()).toBe(before);
  });
});

describe("NewMindView 键盘编辑", () => {
  it("Tab 给选中节点加子主题", () => {
    press(window, { key: "Tab" });
    expect(documentOf(harness.view).root.children).toHaveLength(5);
  });

  it("Enter 加同级并进入编辑，Shift+Enter 加在之前", () => {
    press(window, { key: "ArrowDown" });
    press(window, { key: "Enter" });
    expect(documentOf(harness.view).root.children).toHaveLength(5);

    const editor = editorOf(harness.view);
    expect(editor.hidden).toBe(false);
    press(editor, { key: "Escape" });
    press(window, { key: "Enter", shiftKey: true });
    expect(documentOf(harness.view).root.children).toHaveLength(6);
  });

  it("新节点带占位文字、编辑时全选，空文本提交不改数据", () => {
    press(window, { key: "Tab" });
    let editor = editorOf(harness.view);
    expect(editor.value).toBe("分支主题");
    expect(editor.selectionStart).toBe(0);
    expect(editor.selectionEnd).toBe("分支主题".length);

    // 编辑中按 Tab 由 textarea 上的处理器接管：先提交，再给这个节点加子节点。
    press(editorOf(harness.view), { key: "Tab" });
    editor = editorOf(harness.view);
    expect(editor.value).toBe("子主题");

    editor.value = "   ";
    editor.dispatchEvent(new Event("input", { bubbles: true }));
    press(editor, { key: "Enter" });
    const created = documentOf(harness.view).root.children[4]!;
    expect(created.text).toBe("分支主题");
    expect(created.children[0]!.text).toBe("子主题");
  });

  it("⌘Enter 插入父主题，把选中节点包进新父节点", () => {
    press(window, { key: "ArrowRight" });
    const branchId = documentOf(harness.view).root.children[0]!.id;
    press(window, { key: "Enter", metaKey: true });

    const first = documentOf(harness.view).root.children[0]!;
    expect(first.id).not.toBe(branchId);
    expect(first.children.map(child => child.id)).toEqual([branchId]);
    expect(first.text).toBe("分支主题");
    const editor = editorOf(harness.view);
    expect(editor.hidden).toBe(false);
    expect(editor.value).toBe("分支主题");
    expect(editor.selectionStart).toBe(0);
    expect(editor.selectionEnd).toBe(4);
  });

  it("空格进入编辑，Enter 提交文本", () => {
    press(window, { key: " " });
    const editor = editorOf(harness.view);
    expect(editor.hidden).toBe(false);
    editor.value = "改过的中心主题";
    editor.dispatchEvent(new Event("input", { bubbles: true }));
    press(editor, { key: "Enter" });
    expect(documentOf(harness.view).root.text).toBe("改过的中心主题");
    expect(editor.hidden).toBe(true);
  });

  it("多行文本以软换行保存", () => {
    press(window, { key: " " });
    const editor = editorOf(harness.view);
    editor.value = "第一行\n第二行";
    editor.dispatchEvent(new Event("input", { bubbles: true }));
    press(editor, { key: "Enter" });
    expect(documentOf(harness.view).root.text).toBe("第一行\n第二行");
  });

  it("Esc 放弃编辑不改数据", () => {
    press(window, { key: " " });
    const editor = editorOf(harness.view);
    editor.value = "不该保存";
    press(editor, { key: "Escape" });
    expect(documentOf(harness.view).root.text).toBe("中心主题");
  });

  it("⌘/ 折叠后子节点不再绘制，再按一次恢复", () => {
    press(window, { key: "ArrowRight" });
    press(window, { key: "/", metaKey: true });
    expect(nodes(harness.view)).toHaveLength(8);
    expect(documentOf(harness.view).root.children[0]!.collapsed).toBe(true);
    press(window, { key: "/", metaKey: true });
    expect(nodes(harness.view)).toHaveLength(9);
  });

  it("⌘/ 折叠中心主题时只剩中心主题本身", () => {
    press(window, { key: "/", metaKey: true });
    expect(nodes(harness.view)).toHaveLength(1);
    press(window, { key: "/", metaKey: true });
    expect(nodes(harness.view)).toHaveLength(9);
  });

  it("⌘Z 撤销刚才的新增，⇧⌘Z 重做", () => {
    press(window, { key: "Tab" });
    const editor = editorOf(harness.view);
    editor.value = "新主题";
    editor.dispatchEvent(new Event("input", { bubbles: true }));
    press(editor, { key: "Enter" });
    expect(documentOf(harness.view).root.children).toHaveLength(5);

    // 新增 + 写入文本是两条历史：两次撤销才回到 4 个分支。
    press(window, { key: "z", metaKey: true });
    press(window, { key: "z", metaKey: true });
    expect(documentOf(harness.view).root.children).toHaveLength(4);
    press(window, { key: "z", metaKey: true, shiftKey: true });
    press(window, { key: "z", metaKey: true, shiftKey: true });
    expect(documentOf(harness.view).root.children).toHaveLength(5);
  });

  it("Delete 删子树，Backspace 只删当前节点", () => {
    press(window, { key: "ArrowRight" });
    press(window, { key: "Backspace" });
    const afterBackspace = documentOf(harness.view);
    expect(afterBackspace.root.children).toHaveLength(4);
    expect(afterBackspace.root.children[0]!.id).toBe("topic-1-1");

    press(window, { key: "Delete" });
    expect(documentOf(harness.view).root.children).toHaveLength(3);
  });

  it("方向键移动选中并在画布上画出选中框", () => {
    press(window, { key: "ArrowRight" });
    const outlined = Array.from(harness.view.containerEl.querySelectorAll("rect")).filter(
      (el) => el.getAttribute("stroke") === "#FFFFFF",
    );
    expect(outlined.length).toBeGreaterThan(0);
  });
});

describe("NewMindView 拖拽反馈", () => {
  function pointer(type: string, x: number, y: number): MouseEvent {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y });
    Object.defineProperty(event, "pointerId", { value: 1 });
    return event;
  }

  it("拖动分支主题时在槽位上画青色描边（不再有跟手卡片），拖动中心主题时改为平移画布", async () => {
    const canvas = harness.view.containerEl.querySelector(".newmind-canvas-wrap") as HTMLElement;
    Object.defineProperty(canvas, "setPointerCapture", { value: () => {} });
    Object.defineProperty(canvas, "releasePointerCapture", { value: () => {} });
    Object.defineProperty(canvas, "hasPointerCapture", { value: () => false });

    const child = nodes(harness.view).find((node) => node.getAttribute("data-node-id") !== "root")!;
    child.dispatchEvent(pointer("pointerdown", 100, 100));
    canvas.dispatchEvent(pointer("pointermove", 130, 130));
    expect(canvas.querySelector(".newmind-drag-ghost")).toBeNull();
    expect(canvas.querySelector(".newmind-drop-slot")).not.toBeNull();
    canvas.dispatchEvent(pointer("pointerup", 130, 130));
    expect(canvas.querySelector(".newmind-drop-slot")).toBeNull();

    const root = nodes(harness.view).find((node) => node.getAttribute("data-node-id") === "root")!;
    root.dispatchEvent(pointer("pointerdown", 100, 100));
    expect(canvas.classList.contains("is-panning")).toBe(true);
    canvas.dispatchEvent(pointer("pointerup", 100, 100));
    expect(canvas.classList.contains("is-panning")).toBe(false);
  });

  const stubbedCanvases = new WeakSet<HTMLElement>();
  function canvasFor(): HTMLElement {
    const canvas = harness.view.containerEl.querySelector(".newmind-canvas-wrap") as HTMLElement;
    if (!stubbedCanvases.has(canvas)) {
      Object.defineProperty(canvas, "setPointerCapture", { value: () => {} });
      Object.defineProperty(canvas, "releasePointerCapture", { value: () => {} });
      Object.defineProperty(canvas, "hasPointerCapture", { value: () => false });
      stubbedCanvases.add(canvas);
    }
    return canvas;
  }

  function readyView(): {
    canvas: HTMLElement;
    nodeById: Map<
      string,
      {
        x: number;
        y: number;
        width: number;
        height: number;
        centerX: number;
        centerY: number;
        fill: string;
        textColor: string;
      }
    >;
  } {
    const view = harness.view as unknown as {
      viewport: { x: number; y: number; scale: number };
      render: () => void;
      layout: {
        nodeById: Map<
          string,
          {
            x: number;
            y: number;
            width: number;
            height: number;
            centerX: number;
            centerY: number;
            fill: string;
            textColor: string;
          }
        >;
      };
    };
    view.viewport = { x: 0, y: 0, scale: 1 };
    view.render();
    return { canvas: canvasFor(), nodeById: view.layout.nodeById };
  }

  function noteWithSummarizedOnlyChild(): string {
    const root = createNode("中心主题", "root");
    const target = createNode("目标分支", "term-target");
    const source = createNode("源分支", "term-source");
    source.children.push(createNode("待移动的子主题", "term-drag"));
    source.summaries = [{ id: "term-summary", text: "唯一子主题概要", startIndex: 0, endIndex: 0 }];
    root.children.push(target, source);
    return serializeNewMindMarkdown({ version: 2, root });
  }

  function dragNode(from: string, to: { x: number; y: number }): void {
    const { canvas, nodeById } = readyView();
    const source = nodeById.get(from)!;
    const el = nodes(harness.view).find((node) => node.getAttribute("data-node-id") === from)!;
    el.dispatchEvent(pointer("pointerdown", source.centerX, source.centerY));
    canvas.dispatchEvent(pointer("pointermove", to.x, to.y));
    canvas.dispatchEvent(pointer("pointerup", to.x, to.y));
  }

  const order = (): string[] => documentOf(harness.view).root.children.map((child) => child.id);

  it("拖到主题块上半部分插到它前面，下半部分插到它后面", () => {
    const first = readyView();
    const target = first.nodeById.get("topic-1")!;
    dragNode("topic-3", { x: target.centerX, y: target.y + 6 });
    expect(order()).toEqual(["topic-3", "topic-1", "topic-2", "topic-4"]);

    const second = readyView();
    const lower = second.nodeById.get("topic-2")!;
    dragNode("topic-4", { x: lower.centerX, y: lower.y + lower.height - 6 });
    expect(order()).toEqual(["topic-3", "topic-1", "topic-2", "topic-4"]);
  });

  it("拖到主题右侧通道里成为它的子级", () => {
    const { nodeById } = readyView();
    const parent = nodeById.get("topic-2")!;
    const child = nodeById.get("topic-2-1")!;
    dragNode("topic-4", { x: (parent.x + parent.width + child.x) / 2, y: child.y + 4 });
    const topic2 = documentOf(harness.view).root.children.find((node) => node.id === "topic-2")!;
    expect(topic2.children.map((node) => node.id)).toEqual(["topic-4", "topic-2-1"]);
  });

  it("拖到空白处变成浮动主题，落点保持抓取点相对位置", () => {
    const { nodeById } = readyView();
    const leader = nodeById.get("topic-3")!;
    dragNode("topic-3", { x: 2200, y: 1400 });
    const document = documentOf(harness.view);
    expect(document.root.children.map((node) => node.id)).toEqual(["topic-1", "topic-2", "topic-4"]);
    const floating = (document.sheets ?? []).flatMap((sheet) => sheet.floating ?? []);
    expect(floating.map((node) => node.id)).toEqual(["topic-3"]);
    // jsdom 里节点没有真实矩形，抓取点按 1、1 计算：落点 = 指针 - 卡片尺寸。
    expect(floating[0]!.position).toEqual({
      x: 2200 - leader.width,
      y: 1400 - leader.height,
    });
  });

  it("多选后拖动其中一个，整组按原顺序移动，并且只产生一步撤销", () => {
    const selected = (id: string): void => {
      const { nodeById } = readyView();
      const element = nodes(harness.view).find((node) => node.getAttribute("data-node-id") === id)!;
      const event = new MouseEvent("pointerdown", {
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX: nodeById.get(id)!.centerX,
        clientY: nodeById.get(id)!.centerY,
        shiftKey: true,
      });
      Object.defineProperty(event, "pointerId", { value: 1 });
      element.dispatchEvent(event);
    };
    selected("topic-3");
    selected("topic-4");
    // 每次 readyView 都重启视口：选中触发的 ensureVisible 会在 jsdom 里挪动视口。
    const { canvas, nodeById } = readyView();
    const target = nodeById.get("topic-1")!;
    const el = nodes(harness.view).find((node) => node.getAttribute("data-node-id") === "topic-3")!;
    el.dispatchEvent(pointer("pointerdown", nodeById.get("topic-3")!.centerX, nodeById.get("topic-3")!.centerY));
    canvas.dispatchEvent(pointer("pointermove", target.centerX, target.y + 6));
    const card = canvas.querySelector(".newmind-drag-card") as HTMLElement | null;
    expect(card?.textContent).toContain("分支主题");
    expect(card?.querySelector(".newmind-drag-card-count")?.textContent).toBe("+1");
    // 选中的每个根都变成淡影，仍然只保留一份跟手卡和一枚落点胶囊。
    expect(canvas.querySelector('[data-node-id="topic-3"]')?.getAttribute("opacity")).toBe("0.3");
    expect(canvas.querySelector('[data-node-id="topic-4"]')?.getAttribute("opacity")).toBe("0.3");
    expect(canvas.querySelectorAll(".newmind-drag-card")).toHaveLength(1);
    expect(canvas.querySelectorAll(".newmind-drop-pill")).toHaveLength(1);
    canvas.dispatchEvent(pointer("pointerup", target.centerX, target.y + 6));
    expect(canvas.querySelector(".newmind-drag-card")).toBeNull();

    expect(order()).toEqual(["topic-3", "topic-4", "topic-1", "topic-2"]);
    press(window, { key: "z", ctrlKey: true });
    expect(order()).toEqual(["topic-1", "topic-2", "topic-3", "topic-4"]);
  });

  it("拖动中显示原色半透明跟手卡、整层淡影和小胶囊，整图不重排，松手才落位", () => {
    const { canvas, nodeById } = readyView();
    const before = order();
    const source = nodeById.get("topic-3")!;
    const target = nodeById.get("topic-1")!;
    const el = nodes(harness.view).find((node) => node.getAttribute("data-node-id") === "topic-3")!;
    el.dispatchEvent(pointer("pointerdown", source.centerX, source.centerY));
    canvas.dispatchEvent(pointer("pointermove", target.centerX, target.y + 6));
    const card = canvas.querySelector(".newmind-drag-card") as HTMLElement | null;
    expect(card?.textContent).toBe("分支主题");
    // 跟手卡就是原主题的颜色和文字，不加深色描边、不把字洗成灰色。
    const probe = document.createElement("div");
    probe.style.background = source.fill;
    probe.style.color = source.textColor;
    expect(card?.style.background).toBe(probe.style.background);
    expect(card?.style.color).toBe(probe.style.color);
    expect(card?.style.width).toBe(`${source.width}px`);
    // 原位（含整棵子树）降到 30% 原色淡影；被抓住的根保留 2px 亮蓝轮廓。
    expect(canvas.querySelector('[data-node-id="topic-3"]')?.getAttribute("opacity")).toBe("0.3");
    expect(canvas.querySelector('[data-node-id="topic-3-1"]')?.getAttribute("opacity")).toBe("0.3");
    expect(canvas.querySelector('[data-node-id="topic-1"]')?.getAttribute("opacity")).toBeNull();
    const ghostOutline = canvas.querySelector(".newmind-drop-slot");
    expect(ghostOutline?.getAttribute("stroke")).toBe("#2EBDFF");
    expect(ghostOutline?.getAttribute("opacity")).toBe("1");
    // 两个 18px 实心加号照常会亮，不随淡影一起变灰，也不退化成一个小蓝点。
    const plusButtons = Array.from(canvas.querySelectorAll('[data-plus-id="topic-3"]'));
    expect(plusButtons).toHaveLength(2);
    for (const hit of plusButtons) {
      const dot = hit.nextElementSibling!;
      expect(dot.getAttribute("fill")).toBe("#479EED");
      expect(dot.getAttribute("opacity")).toBeNull();
    }
    // 拖动中树序不变：重排只发生在松手后。
    expect(order()).toEqual(before);
    // 插入位置是一枚 50×18 的蓝色胶囊和一条引导线。
    const pill = canvas.querySelector(".newmind-drop-pill");
    expect(pill?.getAttribute("width")).toBe("50");
    expect(pill?.getAttribute("height")).toBe("18");
    expect(pill?.getAttribute("rx")).toBe("9");
    expect(canvas.querySelectorAll(".newmind-drop-pill")).toHaveLength(1);
    expect(canvas.querySelector(".newmind-drop-line")).not.toBeNull();
    canvas.dispatchEvent(pointer("pointerup", target.centerX, target.y + 6));
    expect(canvas.querySelector(".newmind-drag-card")).toBeNull();
    expect(canvas.querySelector(".newmind-drop-pill")).toBeNull();
    expect(canvas.querySelector(".newmind-drop-line")).toBeNull();
    expect(canvas.querySelector('[data-node-id="topic-3"]')?.getAttribute("opacity")).toBeNull();
    expect(order()[0]).toBe("topic-3");
  });

  it("拖到主题右侧成为子主题：画蓝色胶囊与父主题连线，不画整槽框，松手后落入该主题", () => {
    const { canvas, nodeById } = readyView();
    const source = nodeById.get("topic-3")!;
    const parent = nodeById.get("topic-2")!;
    const el = nodes(harness.view).find((node) => node.getAttribute("data-node-id") === "topic-3")!;
    el.dispatchEvent(pointer("pointerdown", source.centerX, source.centerY));
    // 父主题右缘与现有子主题列之间的走廊是“成为子主题”的落点。
    canvas.dispatchEvent(pointer("pointermove", parent.x + parent.width + 36, parent.centerY));
    const pills = canvas.querySelectorAll(".newmind-drop-pill");
    expect(pills).toHaveLength(1);
    const pill = pills[0]!;
    expect(pill.getAttribute("width")).toBe("50");
    expect(pill.getAttribute("height")).toBe("18");
    expect(pill.getAttribute("rx")).toBe("9");
    expect(pill.getAttribute("fill")).toBe("#2EBDFF");
    // 胶囊贴住新子级列的首端，而不是围出一整座槽位框。
    expect(Number(pill.getAttribute("x"))).toBe(parent.x + parent.width + 52);
    const line = canvas.querySelector(".newmind-drop-line");
    expect(line?.getAttribute("stroke")).toBe("#2EBDFF");
    expect(line?.getAttribute("d")).toBeTruthy();
    expect(canvas.querySelector(".newmind-drop-frame-child")).toBeNull();
    expect(canvas.querySelector('[data-plus-id="topic-2:plus-child"]')).toBeNull();
    // 拖动中树序仍不变，落位发生在松手之后。
    expect(order()).toEqual(["topic-1", "topic-2", "topic-3", "topic-4"]);
    canvas.dispatchEvent(pointer("pointerup", parent.x + parent.width + 36, parent.centerY));
    expect(canvas.querySelector(".newmind-drag-card")).toBeNull();
    expect(canvas.querySelector(".newmind-drop-pill")).toBeNull();
    expect(canvas.querySelector(".newmind-drop-line")).toBeNull();
    expect(order()).toEqual(["topic-1", "topic-2", "topic-4"]);
    const parentAfter = documentOf(harness.view).root.children.find((node) => node.id === "topic-2")!;
    expect(parentAfter.children.map((node) => node.id)).toContain("topic-3");
  });

  it("拖到空白处：原位仍是淡影、跟手卡保持原色，不出现蓝框或提示文案", () => {
    const { canvas, nodeById } = readyView();
    const source = nodeById.get("topic-3")!;
    const el = nodes(harness.view).find((node) => node.getAttribute("data-node-id") === "topic-3")!;
    el.dispatchEvent(pointer("pointerdown", source.centerX, source.centerY));
    canvas.dispatchEvent(pointer("pointermove", 2200, 1400));
    const card = canvas.querySelector(".newmind-drag-card") as HTMLElement | null;
    const probe = document.createElement("div");
    probe.style.background = source.fill;
    expect(card?.style.background).toBe(probe.style.background);
    expect(canvas.querySelector('[data-node-id="topic-3"]')?.getAttribute("opacity")).toBe("0.3");
    expect(canvas.querySelector('[data-node-id="topic-3-1"]')?.getAttribute("opacity")).toBe("0.3");
    expect(canvas.querySelector(".newmind-drop-frame")).toBeNull();
    expect(canvas.querySelector(".newmind-drop-pill")).toBeNull();
    expect(canvas.querySelector(".newmind-drop-target")).toBeNull();
    // 跟手卡没有附加的虚线框、阴影或提示文字；文字单独包一层负责裁切，多选计数角标挂在卡片上才能伸出边界。
    expect(Array.from(card!.children).map((child) => child.className)).toEqual(["newmind-drag-card-label"]);
    const rawSource = documentOf(harness.view).root.children.find((node) => node.id === "topic-3")!;
    expect(card!.firstElementChild!.textContent).toBe(rawSource.text);
    expect(card!.querySelector(".newmind-drag-card-count")).toBeNull();
    expect(canvas.textContent).not.toContain("松手");
    expect(documentOf(harness.view).root.children.map((node) => node.id)).toEqual([
      "topic-1",
      "topic-2",
      "topic-3",
      "topic-4",
    ]);
    canvas.dispatchEvent(pointer("pointerup", 2200, 1400));
    expect(canvas.querySelector(".newmind-drag-card")).toBeNull();
  });

  it("拖拽过程中按 Esc 取消，文档不变", () => {
    const { canvas, nodeById } = readyView();
    const before = order();
    const source = nodeById.get("topic-3")!;
    const el = nodes(harness.view).find((node) => node.getAttribute("data-node-id") === "topic-3")!;
    el.dispatchEvent(pointer("pointerdown", source.centerX, source.centerY));
    canvas.dispatchEvent(pointer("pointermove", 2200, 1400));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    canvas.dispatchEvent(pointer("pointerup", 2200, 1400));
    expect(order()).toEqual(before);
    expect(canvas.querySelector(".newmind-drag-card")).toBeNull();
  });

  it("把分支的最后一个子主题拖走后，清除落点胶囊和已无对应子主题的概要", () => {
    const note = noteWithSummarizedOnlyChild();
    harness.files.set("逻辑图.md", note);
    harness.view.setViewData(note, true);
    const { canvas, nodeById } = readyView();
    const internals = harness.view as unknown as {
      dropTarget: unknown;
      dragIndicator: unknown;
      dragState: unknown;
    };
    const dragged = nodeById.get("term-drag")!;
    const target = nodeById.get("term-target")!;
    const el = nodes(harness.view).find((node) => node.getAttribute("data-node-id") === "term-drag")!;
    const dropX = target.x + target.width + 36;
    const dropY = target.centerY;
    el.dispatchEvent(pointer("pointerdown", dragged.centerX, dragged.centerY));
    canvas.dispatchEvent(pointer("pointermove", dropX, dropY));
    expect(internals.dropTarget).toMatchObject({ kind: "child", parentId: "term-target" });
    expect(canvas.querySelector(".newmind-drop-pill")).not.toBeNull();

    expect(() => canvas.dispatchEvent(pointer("pointerup", dropX, dropY))).not.toThrow();
    expect(canvas.querySelector(".newmind-drop-pill")).toBeNull();
    expect(internals.dragState).toBeNull();
    expect(internals.dropTarget).toBeNull();
    expect(internals.dragIndicator).toBeNull();

    const saved = documentOf(harness.view);
    const sourceAfter = saved.root.children.find((node) => node.id === "term-source")!;
    const targetAfter = saved.root.children.find((node) => node.id === "term-target")!;
    expect(sourceAfter.children).toEqual([]);
    expect(sourceAfter.summaries).toBeUndefined();
    expect(targetAfter.children.map((node) => node.id)).toEqual(["term-drag"]);
  });

  it("落点提交抛出异常时仍清除落点胶囊和拖拽预览", () => {
    const note = noteWithSummarizedOnlyChild();
    harness.files.set("逻辑图.md", note);
    harness.view.setViewData(note, true);
    const { canvas, nodeById } = readyView();
    const internals = harness.view as unknown as {
      commitDrop: (...args: unknown[]) => void;
      dropTarget: unknown;
      dragIndicator: unknown;
    };
    const original = internals.commitDrop;
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    internals.commitDrop = () => {
      throw new Error("模拟落点提交失败");
    };
    try {
      const dragged = nodeById.get("term-drag")!;
      const target = nodeById.get("term-target")!;
      const el = nodes(harness.view).find((node) => node.getAttribute("data-node-id") === "term-drag")!;
      el.dispatchEvent(pointer("pointerdown", dragged.centerX, dragged.centerY));
      canvas.dispatchEvent(pointer("pointermove", target.x + target.width + 36, target.centerY));
      expect(canvas.querySelector(".newmind-drop-pill")).not.toBeNull();

      expect(() => canvas.dispatchEvent(pointer("pointerup", target.x + target.width + 36, target.centerY))).not.toThrow();
      expect(canvas.querySelector(".newmind-drop-pill")).toBeNull();
      expect(internals.dropTarget).toBeNull();
      expect(internals.dragIndicator).toBeNull();
      expect(errors).toHaveBeenCalledWith("NewMind: 拖拽落点提交失败", expect.any(Error));
    } finally {
      internals.commitDrop = original;
      errors.mockRestore();
    }
  });
});

describe("NewMindView 保存与冲突", () => {
  it("保存写出规范的整个专用文件", async () => {
    press(window, { key: "Tab" });
    await harness.view.save();
    expect(harness.writes).toHaveLength(1);
    expect(harness.writes[0]).toContain("newmind: true");
    expect(parseNewMindMarkdown(harness.writes[0]!).root.children).toHaveLength(5);
  });

  it("磁盘被外部改动时拒绝覆盖并提示", async () => {
    press(window, { key: "Tab" });
    harness.files.set("逻辑图.md", harness.files.get("逻辑图.md")! + "\n外部改动");
    await harness.view.save();
    expect(harness.writes).toHaveLength(0);
    expect(harness.files.get("逻辑图.md")).toContain("外部改动");
    expect(harness.view.containerEl.querySelector(".newmind-banner")?.textContent).toContain("磁盘上被修改");
  });

  it("双击节点进入编辑", async () => {
    const node = nodes(harness.view).find((el) => el.getAttribute("data-node-id") === "topic-1-1")!;
    node.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    const editor = editorOf(harness.view);
    expect(editor.hidden).toBe(false);
    expect(editor.value).toBe("子主题");
  });

  it("属性面板可切换标记、标签、待办与编号", async () => {
    const panel = harness.view.containerEl.querySelector(".newmind-inspector") as HTMLElement;
    expect(panel.hidden).toBe(false);

    (panel.querySelector('[data-marker-id="star-red"]') as HTMLButtonElement).click();
    let root = documentOf(harness.view).root;
    expect(root.markers).toEqual(["star-red"]);

    const input = panel.querySelector(".newmind-inspector-input") as HTMLInputElement;
    input.value = "风险, 本周";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    root = documentOf(harness.view).root;
    expect(root.labels).toEqual(["风险", "本周"]);

    const checkbox = panel.querySelector('input[type="checkbox"]') as HTMLInputElement;
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event("change", { bubbles: true }));
    expect(documentOf(harness.view).root.todo).toBe(true);

    const select = panel.querySelector("select") as HTMLSelectElement;
    select.value = "roman";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    expect(documentOf(harness.view).root.numbering).toEqual({ pattern: "roman" });

    (panel.querySelector('[data-marker-id="star-red"]') as HTMLButtonElement).click();
    expect(documentOf(harness.view).root.markers).toBeUndefined();
  });

  it("浮动格式栏给选中主题加粗并设置对齐", async () => {
    press(window, { key: "ArrowRight" });
    const bar = harness.view.containerEl.querySelector(".newmind-format-bar") as HTMLElement;
    expect(bar.hidden).toBe(false);

    const button = (label: string) =>
      Array.from(bar.querySelectorAll("button")).find((entry) => entry.textContent === label)!;
    button("B").click();
    const document = documentOf(harness.view);
    expect(document.root.children[0]!.spans).toEqual([{ text: "分支主题", bold: true }]);

    button("右").click();
    expect(documentOf(harness.view).root.children[0]!.style).toEqual({ align: "right" });
    button("中").click();
    expect(documentOf(harness.view).root.children[0]!.style).toEqual({ align: "center" });
  });

  it("备注角标可打开并再次编辑备注", async () => {
    press(window, { key: "ArrowRight" });
    harness.view.openNote();

    const first = document.querySelector(".modal-container")!;
    expect(first).not.toBeNull();
    const input = first.querySelector("textarea") as HTMLTextAreaElement;
    input.value = "只有这里有说明";
    Array.from(first.querySelectorAll("button")).find((b) => b.textContent === "保存备注")!.click();
    expect(document.querySelector(".modal-container")).toBeNull();

    const badge = harness.view.containerEl.querySelector("[data-note-id='topic-1']")!;
    expect(badge).not.toBeNull();
    badge.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
    const reopened = document.querySelector(".modal-container");
    expect(reopened).not.toBeNull();
    expect((reopened!.querySelector("textarea") as HTMLTextAreaElement).value).toBe("只有这里有说明");
  });

  it("折叠角标可以折叠分支", async () => {
    press(window, { key: "ArrowRight" });
    const badge = harness.view.containerEl.querySelector("[data-collapse-id]");
    expect(badge).not.toBeNull();
    badge!.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
    expect(nodes(harness.view)).toHaveLength(8);
  });

  it("右键结构动作通过视图方法写入概要、标注、外框与浮动主题", async () => {
    harness.view.addSummary();
    harness.view.addCallout();
    harness.view.addBoundary();
    harness.view.addFloating();

    const document = documentOf(harness.view);
    const sheet = document.sheets![0]!;
    expect(sheet.root.summaries).toHaveLength(1);
    expect(sheet.root.summaries![0]).toMatchObject({ text: "概要", startIndex: 0, endIndex: 3 });
    expect(sheet.root.callout?.text).toBe("标注");
    expect(sheet.boundaries?.[0]?.topicIds).toEqual(["root"]);
    expect(sheet.floating).toHaveLength(1);
    expect(sheet.floating![0]!.position).toBeDefined();
    expect(nodes(harness.view).some((el) => el.getAttribute("data-node-id") === sheet.floating![0]!.id)).toBe(true);
  });

  it("没有改动时不产生写入", async () => {
    await harness.view.save();
    expect(harness.writes).toHaveLength(0);
  });

  it("打开 v1 文件后首次保存先写 .bak 再升级为 v2", async () => {
    const legacy = EXAMPLE.replace('"version": 2', '"version": 1');
    Notice.messages.length = 0;
    harness.files.set("逻辑图.md", legacy);
    harness.view.setViewData(legacy, true);

    await harness.view.save();
    expect(harness.writes).toHaveLength(0);
    expect(harness.backups.size).toBe(0);

    press(window, { key: "Tab" });
    await harness.view.save();
    expect(harness.backups.get("逻辑图.md.bak")).toBe(legacy);
    const written = harness.files.get("逻辑图.md")!;
    const json = JSON.parse(written.split(/```json\r?\n/)[1]!.split(/\r?\n```/)[0]!);
    expect(json.version).toBe(2);
    expect(Notice.messages.some((message) => message.includes("升级为 v2"))).toBe(true);
  });

  it("冲突后可以显式选择用画布内容覆盖磁盘", async () => {
    press(window, { key: "Tab" });
    harness.files.set("逻辑图.md", harness.files.get("逻辑图.md")! + "\n外部改动");
    await harness.view.save();
    expect(harness.writes).toHaveLength(0);

    const overwrite = Array.from(harness.view.containerEl.querySelectorAll("button")).find(
      (button) => button.textContent === "用我的版本覆盖",
    );
    overwrite!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(harness.writes).toHaveLength(1);
    expect(harness.files.get("逻辑图.md")).not.toContain("外部改动");
    expect(parseNewMindMarkdown(harness.files.get("逻辑图.md")!).root.children).toHaveLength(5);
  });

  it("损坏文件只读报错，不写盘", async () => {
    harness.view.setViewData("---\nnewmind: true\n---\n\n```json\n{ 坏掉的 }\n```\n", true);
    expect(harness.view.containerEl.querySelector(".newmind-error")).not.toBeNull();
    await harness.view.save();
    expect(harness.writes).toHaveLength(0);
  });
});

describe("NewMindView 在 Windows / Linux 上的快捷键", () => {
  let win: Harness;

  beforeEach(async () => {
    // 外层 beforeEach 已经建了一个 mac 视图；这里让它「失活」，避免同一按键被两个视图同时消费。
    harness.state.activeLeaf = { view: {} };
    win = await open(createHarness(EXAMPLE, "windows"));
  });

  afterEach(() => {
    win?.view.unload();
  });

  it("tooltip 显示 Ctrl 组合，不再出现 ⌘ 符号", () => {
    const titles = Array.from(win.view.containerEl.querySelectorAll(".newmind-tool")).map((button) =>
      button.getAttribute("title"),
    );
    expect(titles).toEqual([
      "撤销（Ctrl+Z）",
      "重做（Ctrl+Shift+Z / Ctrl+Y）",
      "缩小（Ctrl+−）",
      "放大（Ctrl+=）",
      "适应画布（Ctrl+Shift+0）",
      "回到中心主题（Ctrl+R）",
      "编辑备注（Ctrl+Alt+N / F2）",
      "导入 .xmind",
      "导出 .xmind",
    ]);
    expect(titles.join("")).not.toContain("⌘");
  });

  it("画布 aria-label 用 Ctrl 说明折叠与撤销", () => {
    const label = win.view.containerEl.querySelector(".newmind-canvas-wrap")!.getAttribute("aria-label");
    expect(label).toContain("Ctrl+/ 折叠分支");
    expect(label).toContain("Ctrl+Z 撤销");
  });

  it("Ctrl+/ 折叠、Ctrl+Shift+/ 全部折叠", () => {
    press(window, { key: "ArrowRight" });
    const before = nodes(win.view).length;
    press(window, { key: "/", ctrlKey: true });
    expect(nodes(win.view).length).toBeLessThan(before);

    press(window, { key: "?", shiftKey: true, ctrlKey: true, code: "Slash" });
    expect(nodes(win.view)).toHaveLength(1);
  });

  it("Ctrl+Z 撤销、Ctrl+Shift+Z 与 Ctrl+Y 重做", () => {
    const count = () => documentOf(win.view).root.children.length;
    const settle = () => press(editorOf(win.view), { key: "Enter" });

    press(window, { key: "Tab" });
    settle();
    expect(count()).toBe(5);

    // 新增与写入文本各是一条历史，撤销两次才回到 4 个分支。
    press(window, { key: "z", ctrlKey: true });
    press(window, { key: "z", ctrlKey: true });
    expect(count()).toBe(4);

    press(window, { key: "z", ctrlKey: true, shiftKey: true });
    press(window, { key: "z", ctrlKey: true, shiftKey: true });
    expect(count()).toBe(5);

    press(window, { key: "z", ctrlKey: true });
    press(window, { key: "y", ctrlKey: true });
    expect(count()).toBe(5);
  });

  it("Ctrl+F 打开查找，替换全部并支持过滤分支", () => {
    press(window, { key: "f", ctrlKey: true });
    const bar = win.view.containerEl.querySelector(".newmind-find-bar") as HTMLElement;
    expect(bar.hidden).toBe(false);

    const find = bar.querySelector('input[type="search"]') as HTMLInputElement;
    find.value = "中心主题";
    find.dispatchEvent(new Event("input", { bubbles: true }));
    expect(bar.querySelector(".newmind-find-count")?.textContent).toBe("1/1");

    const filter = bar.querySelector('input[type="checkbox"]') as HTMLInputElement;
    filter.checked = true;
    filter.dispatchEvent(new Event("change", { bubbles: true }));
    expect(nodes(win.view)).toHaveLength(1);
    expect(
      Array.from(win.view.containerEl.querySelectorAll(".newmind-node")).some(
        (node) => node.getAttribute("opacity") === "0.16",
      ),
    ).toBe(false);
    const banner = win.view.containerEl.querySelector(".newmind-filter-banner") as HTMLElement;
    expect(banner.hidden).toBe(false);
    expect(banner.textContent).toContain("仅显示 1 / 9 个主题");

    const replace = bar.querySelectorAll('input[type="text"]')[0] as HTMLInputElement;
    replace.value = "核心";
    const button = Array.from(bar.querySelectorAll("button")).find((entry) => entry.textContent === "替换全部")!;
    button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(documentOf(win.view).root.text).toBe("核心");
    // 替换后查询不再命中：自动退出隔离、回到全图，但仍可从“显示全部”一键清空条件。
    expect(nodes(win.view)).toHaveLength(9);
    expect(banner.textContent).toContain("没有匹配的主题");
    Array.from(banner.querySelectorAll("button")).find((entry) => entry.textContent === "显示全部")!.click();
    expect(find.value).toBe("");
    expect(filter.checked).toBe(false);
    expect(banner.hidden).toBe(true);
    expect(nodes(win.view)).toHaveLength(9);
  });

  it("Ctrl+Enter 插入父主题", () => {
    press(window, { key: "ArrowRight" });
    press(window, { key: "Enter", ctrlKey: true });
    const first = documentOf(win.view).root.children[0]!;
    expect(first.children).toHaveLength(1);
  });

  it("Ctrl+/ 之外的组合不会被 Win 键触发（metaKey 交给系统）", () => {
    press(window, { key: "ArrowRight" });
    const before = nodes(win.view).length;
    press(window, { key: "/", metaKey: true });
    expect(nodes(win.view).length).toBe(before);
  });

  it("Ctrl+Alt+N 与 F2 都能打开备注弹窗", () => {
    press(window, { key: "n", ctrlKey: true, altKey: true, code: "KeyN" });
    expect(document.querySelector(".modal-container")).not.toBeNull();
    document.body.replaceChildren();

    press(window, { key: "F2" });
    expect(document.querySelector(".modal-container")).not.toBeNull();
  });

  it("Ctrl+0 实际大小、Ctrl+Shift+0 适应画布、Ctrl+= / Ctrl+− 缩放", () => {
    const label = win.view.containerEl.querySelector(".newmind-zoom-label");
    const scaleOf = () => Number(label!.textContent!.replace("%", ""));

    press(window, { key: "=", ctrlKey: true });
    const zoomedIn = scaleOf();
    press(window, { key: "-", ctrlKey: true });
    expect(scaleOf()).toBeLessThan(zoomedIn);

    press(window, { key: "0", code: "Digit0", ctrlKey: true });
    expect(scaleOf()).toBe(100);

    press(window, { key: ")", code: "Digit0", ctrlKey: true, shiftKey: true });
    expect(scaleOf()).toBeLessThan(100);
  });

  it("Ctrl+R 回到中心主题", () => {
    const before = win.view.getViewData();
    press(window, { key: "=", ctrlKey: true });
    press(window, { key: "r", ctrlKey: true });
    expect(win.view.getViewData()).toBe(before);
    expect(win.view.containerEl.querySelector(".newmind-canvas-wrap")).not.toBeNull();
  });

  it("Alt+↑ / Alt+↓ 调整节点顺序", () => {
    press(window, { key: "ArrowRight" });
    press(window, { key: "ArrowDown" });
    const ids = () => documentOf(win.view).root.children.map((child) => child.id);
    const before = ids();
    press(window, { key: "ArrowUp", altKey: true });
    expect(ids()).not.toEqual(before);
  });
});

describe("NewMindView 备注", () => {
  it("备注命令打开弹窗，保存后写入 note", async () => {
    harness.view.setViewData(EXAMPLE, true);
    harness.view.openNote();
    const modal = document.querySelector(".newmind-note-modal");
    expect(modal).not.toBeNull();
    const textarea = modal!.querySelector("textarea") as HTMLTextAreaElement;
    textarea.value = "备注内容";
    const buttons = Array.from(modal!.querySelectorAll("button"));
    buttons.find((button) => button.textContent === "保存备注")!.click();
    await harness.view.save();
    expect(harness.files.get("逻辑图.md")).toContain("备注内容");
  });

  const flushNotes = async (): Promise<void> => {
    // 备注预览有 150ms 输入防抖；等定时器与渲染微任务都跑完。
    await new Promise((resolve) => window.setTimeout(resolve, 260));
  };

  const lastRender = () => MarkdownRenderer.calls[MarkdownRenderer.calls.length - 1];

  const saveNoteFromModal = async (markdown: string): Promise<void> => {
    harness.view.runCommand({ type: "select", id: "topic-1" });
    harness.view.openNote();
    const modal = document.querySelector(".newmind-note-modal")!;
    const textarea = modal.querySelector("textarea") as HTMLTextAreaElement;
    textarea.value = markdown;
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    Array.from(modal.querySelectorAll("button")).find((button) => button.textContent === "保存备注")!.click();
    await harness.view.save();
  };

  it("备注弹窗用 Obsidian 渲染器实时预览 Markdown，保存后保留原文", async () => {
    MarkdownRenderer.reset();
    const markdown =
      "## 标题\n\n- 甲\n- 乙\n\n**粗体** *斜体* `code`\n\n[[目标笔记]] 与 ![[嵌入笔记]]";
    harness.view.runCommand({ type: "select", id: "topic-1" });
    harness.view.openNote();
    const modal = document.querySelector(".newmind-note-modal")!;
    const textarea = modal.querySelector("textarea") as HTMLTextAreaElement;
    textarea.value = markdown;
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    await flushNotes();

    expect(lastRender()?.markdown).toBe(markdown);
    expect(lastRender()?.sourcePath).toBe("逻辑图.md");
    const preview = modal.querySelector(".newmind-note-preview")!;
    expect(preview.querySelector("h2")?.textContent).toBe("标题");
    expect(Array.from(preview.querySelectorAll("li")).map((item) => item.textContent)).toEqual(["甲", "乙"]);
    expect(preview.querySelector("strong")?.textContent).toBe("粗体");
    expect(preview.querySelector("em")?.textContent).toBe("斜体");
    expect(preview.querySelector("code")?.textContent).toBe("code");
    expect(preview.querySelector("a.internal-link")?.getAttribute("data-href")).toBe("目标笔记");
    expect(preview.querySelector(".internal-embed")?.getAttribute("data-src")).toBe("嵌入笔记");

    const previewLink = preview.querySelector("a.internal-link")!;
    previewLink.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(harness.openedLinks).toEqual([{ href: "目标笔记", sourcePath: "逻辑图.md", newLeaf: false }]);
    expect(document.querySelector(".newmind-note-modal")).not.toBeNull();

    Array.from(modal.querySelectorAll("button")).find((button) => button.textContent === "保存备注")!.click();
    await harness.view.save();
    expect(documentOf(harness.view).root.children[0]!.note).toBe(markdown);
    expect(harness.files.get("逻辑图.md")).toContain("嵌入笔记");
  });

  it("备注总览渲染 Markdown 预览：点标题跳回主题，点双链交给 Obsidian 打开", async () => {
    MarkdownRenderer.reset();
    await saveNoteFromModal("**加粗预览**\n\n[[目标笔记|别名]]");
    harness.view.runCommand({ type: "select", id: "root" });
    harness.view.openNotesOverview();
    await flushNotes();

    const overview = document.querySelector(".newmind-notes-overview")!;
    expect(overview).not.toBeNull();
    const row = overview.querySelector(".newmind-notes-row")!;
    expect(row.getAttribute("data-note-topic-id")).toBe("topic-1");
    expect(row.querySelector("strong")?.textContent).toBe("加粗预览");
    expect(lastRender()?.sourcePath).toBe("逻辑图.md");

    const link = row.querySelector("a.internal-link")!;
    expect(link.getAttribute("data-href")).toBe("目标笔记");
    link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(harness.openedLinks).toEqual([{ href: "目标笔记", sourcePath: "逻辑图.md", newLeaf: false }]);
    link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true }));
    expect(harness.openedLinks[1]).toEqual({ href: "目标笔记", sourcePath: "逻辑图.md", newLeaf: true });
    expect(document.querySelector(".newmind-notes-overview")).not.toBeNull();
    expect((harness.view as unknown as { store: { getState(): { selectedId: string } } }).store.getState().selectedId).toBe("root");

    row.querySelector("button.newmind-notes-title")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(document.querySelector(".newmind-notes-overview")).toBeNull();
    expect((harness.view as unknown as { store: { getState(): { selectedId: string } } }).store.getState().selectedId).toBe("topic-1");
  });

  it("旧的 noteSpans 备注在弹窗里以行内 Markdown 显示，保存后折叠为 Markdown 源", async () => {
    const doc = documentOf(harness.view);
    const target = doc.root.children[0]!;
    target.note = "普通加粗";
    target.noteSpans = [{ text: "普通" }, { text: "加粗", bold: true, color: "#FF0000" }];
    harness.view.setViewData(serializeNewMindMarkdown(doc), true);

    harness.view.runCommand({ type: "select", id: target.id });
    harness.view.openNote();
    const modal = document.querySelector(".newmind-note-modal")!;
    const textarea = modal.querySelector("textarea") as HTMLTextAreaElement;
    expect(textarea.value).toBe('普通<span style="color:#FF0000"><strong>加粗</strong></span>');
    await flushNotes();
    expect(modal.querySelector(".newmind-note-preview strong")?.textContent).toBe("加粗");

    Array.from(modal.querySelectorAll("button")).find((button) => button.textContent === "保存备注")!.click();
    await harness.view.save();
    const saved = documentOf(harness.view).root.children[0]!;
    expect(saved.note).toBe('普通<span style="color:#FF0000"><strong>加粗</strong></span>');
    expect(saved.noteSpans).toBeUndefined();
  });

  it("备注实时预览防抖取最新输入，每次渲染更换 Component，取消后不再渲染", async () => {
    MarkdownRenderer.reset();
    harness.view.runCommand({ type: "select", id: "topic-1" });
    harness.view.openNote();
    const modal = document.querySelector(".newmind-note-modal")!;
    const textarea = modal.querySelector("textarea") as HTMLTextAreaElement;
    textarea.value = "第一次";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    textarea.value = "第二次";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    await flushNotes();
    expect(MarkdownRenderer.calls.map((call) => call.markdown)).toEqual(["第二次"]);
    const firstComponent = MarkdownRenderer.calls[0]!.component;

    textarea.value = "第三次";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    await flushNotes();
    expect(MarkdownRenderer.calls.map((call) => call.markdown)).toEqual(["第二次", "第三次"]);
    expect(MarkdownRenderer.calls[1]!.component).not.toBe(firstComponent);

    Array.from(modal.querySelectorAll("button")).find((button) => button.textContent === "取消")!.click();
    textarea.value = "取消后的输入";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    await flushNotes();
    expect(MarkdownRenderer.calls).toHaveLength(2);
  });

  it("多 Sheet：新建后出现 Tab，切换活动画布，保存为 sheets 数组", async () => {
    harness.view.addSheet();
    const tabs = () =>
      Array.from(harness.view.containerEl.querySelectorAll(".newmind-sheet-tab")) as HTMLButtonElement[];
    expect(tabs().map((tab) => tab.textContent)).toEqual(["Sheet 1", "Sheet 2"]);
    expect(tabs()[1]!.classList.contains("is-active")).toBe(true);

    const text = harness.view.getViewData();
    const json = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(text)![1]!) as Record<string, unknown>;
    expect(json.root).toBeUndefined();
    expect(Array.isArray(json.sheets)).toBe(true);
    expect((json.sheets as unknown[]).length).toBe(2);

    tabs()[0]!.click();
    expect(tabs()[0]!.classList.contains("is-active")).toBe(true);
    expect(documentOf(harness.view).root.text).toBe("中心主题");

    await harness.view.save();
    expect(harness.files.get("逻辑图.md")).toContain('"sheets"');
  });
});

describe("NewMindView 主题样式检查器", () => {
  const styleOf = () => documentOf(harness.view).root.style;
  const section = () =>
    harness.view.containerEl.querySelector(".newmind-style-section") as HTMLElement;
  const control = <T extends HTMLElement>(selector: string): T => {
    const found = harness.view.containerEl.querySelector(selector) as T | null;
    if (!found) throw new Error(`找不到样式控件：${selector}`);
    return found;
  };
  const change = (selector: string, value: string): void => {
    const input = control<HTMLInputElement>(selector);
    input.value = value;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  };

  it("逐字段保存显式覆盖，支持固定默认值、单项恢复、整份清除与撤销", () => {
    const view = harness.view as unknown as {
      layout?: { nodeById: Map<string, { fill: string }> };
    };
    // 真实视图容器挂在 document 上；附加后才能验证按钮上的按键会冒泡到 window 快捷键处理器。
    document.body.appendChild(harness.view.containerEl);
    expect(section().hidden).toBe(false);
    expect(styleOf()).toBeUndefined();
    const defaultFill = view.layout!.nodeById.get("root")!.fill.toUpperCase();
    expect(control<HTMLElement>('[data-style-pin="fill"]').hidden).toBe(false);
    control<HTMLButtonElement>('[data-style-pin="fill"]').click();
    expect(styleOf()).toEqual({ fill: defaultFill });
    expect(control<HTMLElement>('[data-style-state="fill"]').textContent).toBe(`已覆盖 · ${defaultFill}`);
    expect(control<HTMLElement>('[data-style-pin="fill"]').hidden).toBe(true);

    control<HTMLButtonElement>('[data-style-reset="fill"]').click();
    expect(styleOf()).toBeUndefined();

    change('[data-style-field="fill"]', "#12ab34");
    expect(styleOf()).toEqual({ fill: "#12AB34" });
    change('[data-style-field="borderWidth"]', "6");
    expect(styleOf()).toEqual({ fill: "#12AB34", borderWidth: 6 });
    control<HTMLButtonElement>('[data-style-shape="ellipse"]').click();
    expect(styleOf()).toEqual({ fill: "#12AB34", borderWidth: 6, shape: "ellipse" });
    expect(control<HTMLButtonElement>('[data-style-shape="ellipse"]').getAttribute("aria-pressed")).toBe("true");

    const right = Array.from(
      harness.view.containerEl.querySelectorAll(".newmind-format-bar button"),
    ).find((button) => button.textContent === "右") as HTMLButtonElement;
    right.click();
    change('[data-style-field="borderColor"]', "#334455");
    expect(styleOf()).toEqual({
      fill: "#12AB34",
      borderWidth: 6,
      shape: "ellipse",
      align: "right",
      borderColor: "#334455",
    });
    expect((control<HTMLInputElement>('[data-style-field="fill"]')).value).toBe("#12ab34");
    expect(control<HTMLTextAreaElement | HTMLElement>('[data-style-state="borderWidth"]').textContent).toBe(
      "已覆盖 · 6",
    );

    press(window, { key: "z", ctrlKey: true });
    expect(styleOf()).toEqual({
      fill: "#12AB34",
      borderWidth: 6,
      shape: "ellipse",
      align: "right",
    });

    // 非修饰键在样式按钮上保留原生键盘行为，不能截走 Tab 去新增主题。
    const beforeChildren = documentOf(harness.view).root.children.length;
    const tabOnButton = press(control('[data-style-shape="ellipse"]'), { key: "Tab" });
    expect(tabOnButton.defaultPrevented).toBe(false);
    expect(documentOf(harness.view).root.children.length).toBe(beforeChildren);
    // 聚焦按钮时 Ctrl+Z 仍然执行画布撤销，不要求点回画布。
    const undoOnButton = press(control('[data-style-shape="ellipse"]'), { key: "z", ctrlKey: true });
    expect(undoOnButton.defaultPrevented).toBe(true);
    expect(styleOf()).toEqual({ fill: "#12AB34", borderWidth: 6, shape: "ellipse" });

    // 非法宽度不写入文档，界面回到已保存的显式值。
    change('[data-style-field="borderWidth"]', "13");
    expect(styleOf()).toEqual({ fill: "#12AB34", borderWidth: 6, shape: "ellipse" });
    expect(control<HTMLInputElement>('[data-style-field="borderWidth"]').value).toBe("6");

    const beforeClear = styleOf();
    control<HTMLButtonElement>('[data-style-clear]').click();
    expect(styleOf()).toBeUndefined();
    expect(control<HTMLButtonElement>('[data-style-shape="rounded"]').getAttribute("aria-pressed")).toBe("true");
    press(window, { key: "z", ctrlKey: true });
    expect(styleOf()).toEqual(beforeClear);
  });

  it("多选时启用样式区并批量修改：一次动作一步撤销，不波及未选主题", () => {
    const view = harness.view as unknown as {
      viewport: { x: number; y: number; scale: number };
      render: () => void;
      layout: { nodeById: Map<string, { centerX: number; centerY: number }> };
    };
    view.viewport = { x: 0, y: 0, scale: 1 };
    view.render();
    const selectWithShift = (id: string): void => {
      view.viewport = { x: 0, y: 0, scale: 1 };
      view.render();
      const node = view.layout.nodeById.get(id)!;
      const element = nodes(harness.view).find((entry) => entry.getAttribute("data-node-id") === id)!;
      const event = new MouseEvent("pointerdown", {
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX: node.centerX,
        clientY: node.centerY,
        shiftKey: true,
      });
      Object.defineProperty(event, "pointerId", { value: 1 });
      element.dispatchEvent(event);
    };
    const stylesOf = (ids: string[]) => {
      const byId = new Map<string, TopicStyle | undefined>();
      const visit = (node: NewMindNode): void => {
        byId.set(node.id, node.style);
        node.children.forEach(visit);
      };
      visit(documentOf(harness.view).root);
      return ids.map((id) => byId.get(id));
    };
    selectWithShift("topic-3");
    selectWithShift("topic-4");
    expect(section().hidden).toBe(false);
    expect(section().dataset.selection).toBe("multiple");
    expect(control<HTMLElement>("[data-style-selection-hint]").hidden).toBe(false);
    expect(control<HTMLElement>("[data-style-selection-hint]").textContent).toContain("2 个主题");
    expect(control<HTMLInputElement>('[data-style-field="fill"]').disabled).toBe(false);
    expect(control<HTMLButtonElement>('[data-style-shape="ellipse"]').disabled).toBe(false);
    expect(control<HTMLButtonElement>("[data-style-action='copy']").disabled).toBe(false);
    // 多选状态默认值不同：状态提示为混合，量化为几项已覆盖。
    expect(control<HTMLElement>('[data-style-state="fill"]').textContent).toBe("默认");

    control<HTMLButtonElement>('[data-style-shape="ellipse"]').click();
    change('[data-style-field="fill"]', "#12ab34");
    change('[data-style-field="fontSize"]', "20");
    expect(stylesOf(["topic-3", "topic-4"])).toEqual([
      { fill: "#12AB34", shape: "ellipse", fontSize: 20 },
      { fill: "#12AB34", shape: "ellipse", fontSize: 20 },
    ]);
    // 未选中的主题不受影响。
    expect(stylesOf(["topic-1", "topic-2", "topic-3-1"])).toEqual([undefined, undefined, undefined]);
    expect(control<HTMLElement>('[data-style-state="fill"]').textContent).toBe("已覆盖 · #12AB34");
    expect(control<HTMLElement>('[data-style-state="fontSize"]').textContent).toBe("已覆盖 · 20");
    expect(control<HTMLElement>("[data-style-selection-hint]").textContent).toContain("2 个主题");

    // 单项恢复同样批量生效，一步撤销恢复两个主题的字号。
    control<HTMLButtonElement>('[data-style-reset="fontSize"]').click();
    expect(stylesOf(["topic-3", "topic-4"])).toEqual([
      { fill: "#12AB34", shape: "ellipse" },
      { fill: "#12AB34", shape: "ellipse" },
    ]);
    press(window, { key: "z", ctrlKey: true });
    expect(stylesOf(["topic-3", "topic-4"])).toEqual([
      { fill: "#12AB34", shape: "ellipse", fontSize: 20 },
      { fill: "#12AB34", shape: "ellipse", fontSize: 20 },
    ]);

    // 一次撤销只回退最近一次批量动作（字号），两个主题一起回退。
    press(window, { key: "z", ctrlKey: true });
    expect(stylesOf(["topic-3", "topic-4"])).toEqual([
      { fill: "#12AB34", shape: "ellipse" },
      { fill: "#12AB34", shape: "ellipse" },
    ]);
    press(window, { key: "z", ctrlKey: true });
    press(window, { key: "z", ctrlKey: true });
    expect(stylesOf(["topic-3", "topic-4"])).toEqual([undefined, undefined]);

    // 整份清除也批量生效，一次撤销全部恢复。
    control<HTMLButtonElement>('[data-style-shape="rect"]').click();
    change('[data-style-field="fill"]', "#445566");
    control<HTMLButtonElement>("[data-style-clear]").click();
    expect(stylesOf(["topic-3", "topic-4"])).toEqual([undefined, undefined]);
    press(window, { key: "z", ctrlKey: true });
    expect(stylesOf(["topic-3", "topic-4"])).toEqual([
      { fill: "#445566", shape: "rect" },
      { fill: "#445566", shape: "rect" },
    ]);

    const key = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    control<HTMLInputElement>('[data-style-field="fill"]').dispatchEvent(key);
    expect(key.defaultPrevented).toBe(false);
    expect(documentOf(harness.view).root.children.map((node) => node.id)).toEqual([
      "topic-1",
      "topic-2",
      "topic-3",
      "topic-4",
    ]);
  });

  it("快速样式把外观预设应用到单主选或全部选中主题，保留排版覆盖且一步撤销", () => {
    const view = harness.view as unknown as {
      viewport: { x: number; y: number; scale: number };
      render: () => void;
      layout: { nodeById: Map<string, { centerX: number; centerY: number }> };
    };
    const selectWithShift = (id: string): void => {
      view.viewport = { x: 0, y: 0, scale: 1 };
      view.render();
      const node = view.layout.nodeById.get(id)!;
      const element = nodes(harness.view).find((entry) => entry.getAttribute("data-node-id") === id)!;
      const event = new MouseEvent("pointerdown", {
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX: node.centerX,
        clientY: node.centerY,
        shiftKey: true,
      });
      Object.defineProperty(event, "pointerId", { value: 1 });
      element.dispatchEvent(event);
    };
    const styleById = (id: string): TopicStyle | undefined => {
      const find = (node: NewMindNode): TopicStyle | undefined => {
        if (node.id === id) return node.style;
        for (const child of node.children) {
          const found = find(child);
          if (found !== undefined) return found;
        }
        return undefined;
      };
      return find(documentOf(harness.view).root);
    };
    const ocean = {
      fill: "#1E3A8A",
      textColor: "#FFFFFF",
      borderColor: "#60A5FA",
      borderWidth: 2,
      shape: "rounded",
    };
    const amber = {
      fill: "#FEF3C7",
      textColor: "#92400E",
      borderColor: "#F59E0B",
      borderWidth: 2,
      shape: "rect",
    };
    const mint = {
      fill: "#D1FAE5",
      textColor: "#065F46",
      borderColor: "#10B981",
      borderWidth: 2,
      shape: "rounded",
    };

    // 中心主题默认选中：快速样式写入显式外观，不改主题设置。
    control<HTMLButtonElement>('[data-quick-style="ocean"]').click();
    expect(styleById("root")).toEqual(ocean);

    // 单选分支主题：已有字体覆盖在快速样式后保留。
    harness.view.runCommand({ type: "select", id: "topic-1" });
    const family = control<HTMLSelectElement>('[data-style-field="fontFamily"]');
    family.value = "serif";
    family.dispatchEvent(new Event("change", { bubbles: true }));
    control<HTMLButtonElement>('[data-quick-style="amber"]').click();
    expect(styleById("topic-1")).toEqual({ ...amber, fontFamily: "serif" });
    expect(styleById("topic-1-1")).toBeUndefined();
    expect(styleById("root")).toEqual(ocean);

    // 多选：两个主题都写入预设；混合状态提示为 1/2 已覆盖。
    selectWithShift("topic-1");
    selectWithShift("topic-2");
    expect(section().dataset.selection).toBe("multiple");
    expect(control<HTMLElement>('[data-style-state="fill"]').textContent).toBe("混合（1/2 已覆盖）");
    expect(control<HTMLSelectElement>('[data-style-field="fontFamily"]').value).toBe("__mixed__");
    control<HTMLButtonElement>('[data-quick-style="mint"]').click();
    expect(styleById("topic-1")).toEqual({ ...mint, fontFamily: "serif" });
    expect(styleById("topic-2")).toEqual(mint);
    expect(styleById("topic-3")).toBeUndefined();
    expect(control<HTMLElement>('[data-style-state="shape"]').textContent).toBe("已覆盖 · 圆角矩形");

    // 一步撤销同时回退两个主题的快速样式。
    press(window, { key: "z", ctrlKey: true });
    expect(styleById("topic-1")).toEqual({ ...amber, fontFamily: "serif" });
    expect(styleById("topic-2")).toBeUndefined();
  });

  it("复制/粘贴样式：显式快照独立粘贴到多选，来源为默认外观时清除目标覆盖", () => {
    // 初始剪贴板为空：粘贴按钮禁用。
    expect(control<HTMLButtonElement>('[data-style-action="paste"]').disabled).toBe(true);
    harness.view.runCommand({ type: "select", id: "topic-1" });
    control<HTMLButtonElement>('[data-style-shape="ellipse"]').click();
    change('[data-style-field="fill"]', "#112233");
    change('[data-style-field="fontSize"]', "20");
    const copied = { fill: "#112233", shape: "ellipse", fontSize: 20 };
    expect(styleOfNode("topic-1")).toEqual(copied);

    Notice.messages.length = 0;
    control<HTMLButtonElement>('[data-style-action="copy"]').click();
    expect(Notice.messages.some((message) => message.includes("已复制"))).toBe(true);
    expect(control<HTMLButtonElement>('[data-style-action="paste"]').disabled).toBe(false);

    // 多选粘贴：两个目标都拿到独立副本，未选中的兄弟不受影响。
    selectTopicsWithShift(["topic-3", "topic-4"]);
    control<HTMLButtonElement>('[data-style-action="paste"]').click();
    expect(styleOfNode("topic-3")).toEqual(copied);
    expect(styleOfNode("topic-4")).toEqual(copied);
    expect(styleOfNode("topic-2")).toBeUndefined();
    expect(styleOfNode("topic-3-1")).toBeUndefined();
    press(window, { key: "z", ctrlKey: true });
    expect(styleOfNode("topic-3")).toBeUndefined();
    expect(styleOfNode("topic-4")).toBeUndefined();

    // 先给两个目标加上另一套显式样式，稍后验证默认外观粘贴会清除覆盖。
    const amber = {
      fill: "#FEF3C7",
      textColor: "#92400E",
      borderColor: "#F59E0B",
      borderWidth: 2,
      shape: "rect",
    };
    control<HTMLButtonElement>('[data-quick-style="amber"]').click();
    expect(styleOfNode("topic-3")).toEqual(amber);
    expect(styleOfNode("topic-4")).toEqual(amber);

    // 来源没有显式样式（默认外观）：复制空快照后粘贴，清除目标覆盖。
    (harness.view as unknown as { selectedIds: Set<string> }).selectedIds.clear();
    harness.view.runCommand({ type: "select", id: "topic-2" });
    control<HTMLButtonElement>('[data-style-action="copy"]').click();
    selectTopicsWithShift(["topic-3", "topic-4"]);
    control<HTMLButtonElement>('[data-style-action="paste"]').click();
    expect(styleOfNode("topic-3")).toBeUndefined();
    expect(styleOfNode("topic-4")).toBeUndefined();
    expect(styleOfNode("topic-1")).toEqual(copied);
    press(window, { key: "z", ctrlKey: true });
    expect(styleOfNode("topic-3")).toEqual(amber);
    expect(styleOfNode("topic-4")).toEqual(amber);

    function styleOfNode(id: string): TopicStyle | undefined {
      const find = (node: NewMindNode): TopicStyle | undefined => {
        if (node.id === id) return node.style;
        for (const child of node.children) {
          const found = find(child);
          if (found !== undefined) return found;
        }
        return undefined;
      };
      return find(documentOf(harness.view).root);
    }
    function selectTopicsWithShift(ids: string[]): void {
      const view = harness.view as unknown as {
        viewport: { x: number; y: number; scale: number };
        render: () => void;
        layout: { nodeById: Map<string, { centerX: number; centerY: number }> };
      };
      for (const id of ids) {
        view.viewport = { x: 0, y: 0, scale: 1 };
        view.render();
        const node = view.layout.nodeById.get(id)!;
        const element = nodes(harness.view).find((entry) => entry.getAttribute("data-node-id") === id)!;
        const event = new MouseEvent("pointerdown", {
          bubbles: true,
          cancelable: true,
          button: 0,
          clientX: node.centerX,
          clientY: node.centerY,
          shiftKey: true,
        });
        Object.defineProperty(event, "pointerId", { value: 1 });
        element.dispatchEvent(event);
      }
    }
  });

  it("更新样式到同层与子树：同层只覆盖兄弟、子树覆盖后代，各一步撤销", () => {
    const styleOfNode = (id: string): TopicStyle | undefined => {
      const find = (node: NewMindNode): TopicStyle | undefined => {
        if (node.id === id) return node.style;
        for (const child of node.children) {
          const found = find(child);
          if (found !== undefined) return found;
        }
        return undefined;
      };
      return find(documentOf(harness.view).root);
    };
    // 根主题没有同层兄弟，更新到同层按钮禁用。
    expect(control<HTMLButtonElement>('[data-style-action="update-same-level"]').disabled).toBe(true);

    harness.view.runCommand({ type: "select", id: "topic-1" });
    control<HTMLButtonElement>('[data-style-shape="ellipse"]').click();
    change('[data-style-field="fill"]', "#112233");
    change('[data-style-field="fontSize"]', "20");
    const source = { fill: "#112233", shape: "ellipse", fontSize: 20 };

    // 子主题先有自己的样式，验证同层更新不会级联。
    harness.view.runCommand({ type: "select", id: "topic-1-1" });
    change('[data-style-field="fill"]', "#AAAAAA");
    control<HTMLButtonElement>('[data-style-shape="rect"]').click();
    expect(styleOfNode("topic-1-1")).toEqual({ fill: "#AAAAAA", shape: "rect" });

    harness.view.runCommand({ type: "select", id: "topic-1" });
    expect(control<HTMLButtonElement>('[data-style-action="update-same-level"]').disabled).toBe(false);
    control<HTMLButtonElement>('[data-style-action="update-same-level"]').click();
    expect(styleOfNode("topic-1")).toEqual(source);
    expect(styleOfNode("topic-2")).toEqual(source);
    expect(styleOfNode("topic-3")).toEqual(source);
    expect(styleOfNode("topic-4")).toEqual(source);
    expect(styleOfNode("topic-1-1")).toEqual({ fill: "#AAAAAA", shape: "rect" });
    expect(styleOfNode("topic-2-1")).toBeUndefined();
    expect(styleOfNode("root")).toBeUndefined();

    // 一次撤销只回退同层更新，子主题从未被碰过。
    press(window, { key: "z", ctrlKey: true });
    expect(styleOfNode("topic-1")).toEqual(source);
    expect(styleOfNode("topic-2")).toBeUndefined();
    expect(styleOfNode("topic-3")).toBeUndefined();
    expect(styleOfNode("topic-4")).toBeUndefined();
    expect(styleOfNode("topic-1-1")).toEqual({ fill: "#AAAAAA", shape: "rect" });
    press(window, { key: "z", ctrlKey: true, shiftKey: true });

    // 更新到子树：来源和全部后代写入同一显式快照，兄弟分支不受影响。
    control<HTMLButtonElement>('[data-style-action="update-subtree"]').click();
    expect(styleOfNode("topic-1")).toEqual(source);
    expect(styleOfNode("topic-1-1")).toEqual(source);
    expect(styleOfNode("topic-2")).toEqual(source);
    expect(styleOfNode("topic-2-1")).toBeUndefined();
    press(window, { key: "z", ctrlKey: true });
    expect(styleOfNode("topic-1-1")).toEqual({ fill: "#AAAAAA", shape: "rect" });
    expect(styleOfNode("topic-2")).toEqual(source);
  });

  it("属性面板逐项设置字体、字号、字重并支持恢复与撤销", () => {
    press(window, { key: "ArrowRight" });
    // ArrowRight 把选区移到根的第一个子主题，样式写在该主题而不是根上。
    const selectedStyle = () => documentOf(harness.view).root.children[0]!.style;
    const layoutNode = () =>
      (harness.view as unknown as { layout: ChartLayout }).layout.nodeById.get("topic-1")!;
    expect(selectedStyle()).toBeUndefined();

    const family = control<HTMLSelectElement>('[data-style-field="fontFamily"]');
    family.value = "serif";
    family.dispatchEvent(new Event("change", { bubbles: true }));
    expect(selectedStyle()).toEqual({ fontFamily: "serif" });
    expect(control<HTMLElement>('[data-style-state="fontFamily"]').textContent).toBe("已覆盖 · serif");
    expect(layoutNode().fontFamily).toBe("serif");

    change('[data-style-field="fontSize"]', "44");
    expect(selectedStyle()).toEqual({ fontFamily: "serif", fontSize: 44 });
    expect(control<HTMLElement>('[data-style-state="fontSize"]').textContent).toBe("已覆盖 · 44");
    expect(layoutNode()).toMatchObject({ fontFamily: "serif", fontSize: 44, fontWeight: 600 });
    expect(control<HTMLInputElement>('[data-style-field="fontSize"]').value).toBe("44");

    change('[data-style-field="fontWeight"]', "700");
    expect(selectedStyle()).toEqual({ fontFamily: "serif", fontSize: 44, fontWeight: 700 });
    expect(control<HTMLElement>('[data-style-state="fontWeight"]').textContent).toBe("已覆盖 · 700");
    expect(layoutNode()).toMatchObject({ fontSize: 44, fontWeight: 700 });

    // 非法字号不写入，界面回到已保存的显式值。
    change('[data-style-field="fontSize"]', "999");
    expect(selectedStyle()).toEqual({ fontFamily: "serif", fontSize: 44, fontWeight: 700 });
    expect(control<HTMLInputElement>('[data-style-field="fontSize"]').value).toBe("44");

    control<HTMLButtonElement>('[data-style-reset="fontSize"]').click();
    expect(selectedStyle()).toEqual({ fontFamily: "serif", fontWeight: 700 });
    expect(control<HTMLElement>('[data-style-state="fontSize"]').textContent).toBe("默认 · 36");
    expect(layoutNode().fontSize).toBe(36);

    press(window, { key: "z", ctrlKey: true });
    expect(selectedStyle()).toEqual({ fontFamily: "serif", fontSize: 44, fontWeight: 700 });
    expect(control<HTMLInputElement>('[data-style-field="fontSize"]').value).toBe("44");

    family.value = "";
    family.dispatchEvent(new Event("change", { bubbles: true }));
    expect(selectedStyle()).toEqual({ fontSize: 44, fontWeight: 700 });
    expect(layoutNode().fontFamily).toBe("system-ui, sans-serif");
    control<HTMLButtonElement>('[data-style-reset="fontWeight"]').click();
    expect(selectedStyle()).toEqual({ fontSize: 44 });
    expect(layoutNode().fontWeight).toBe(600);
  });

  it("浮动格式栏对选中文字设置高亮、字体与字号并恢复", () => {
    press(window, { key: "ArrowRight" });
    const element = nodes(harness.view).find((entry) => entry.getAttribute("data-node-id") === "topic-1")!;
    element.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    const editor = editorOf(harness.view);
    expect(editor.hidden).toBe(false);
    expect(editor.value).toBe("分支主题");
    editor.setSelectionRange(0, 2);
    const bar = harness.view.containerEl.querySelector(".newmind-format-bar") as HTMLElement;
    expect(bar.hidden).toBe(false);

    (bar.querySelector('[data-highlight="#FFE27A"]') as HTMLButtonElement).click();
    let spans = documentOf(harness.view).root.children[0]!.spans;
    expect(spans).toEqual([{ text: "分支", highlight: "#FFE27A" }, { text: "主题" }]);
    expect(editor.selectionStart).toBe(0);
    expect(editor.selectionEnd).toBe(2);

    const familySelect = bar.querySelector(".newmind-format-select") as HTMLSelectElement;
    familySelect.value = "serif";
    familySelect.dispatchEvent(new Event("change", { bubbles: true }));
    expect(documentOf(harness.view).root.children[0]!.spans).toEqual([
      { text: "分支", highlight: "#FFE27A", fontFamily: "serif" },
      { text: "主题" },
    ]);

    const sizeInput = bar.querySelector(".newmind-format-input") as HTMLInputElement;
    sizeInput.value = "20";
    sizeInput.dispatchEvent(new Event("change", { bubbles: true }));
    spans = documentOf(harness.view).root.children[0]!.spans;
    expect(spans).toEqual([
      { text: "分支", highlight: "#FFE27A", fontFamily: "serif", fontSize: 20 },
      { text: "主题" },
    ]);

    press(editor, { key: "Escape" });
    expect(documentOf(harness.view).root.children[0]!.spans).toEqual(spans);
    expect(harness.view.containerEl.querySelectorAll(".newmind-text-highlight")).toHaveLength(1);
    const tspans = Array.from(harness.view.containerEl.querySelectorAll(".newmind-svg tspan"));
    expect(
      tspans.some(
        (tspan) =>
          tspan.textContent === "分支" &&
          tspan.getAttribute("font-size") === "20" &&
          tspan.getAttribute("font-family") === "serif",
      ),
    ).toBe(true);
    expect(tspans.some((tspan) => tspan.textContent === "主题" && tspan.getAttribute("font-size") === "36")).toBe(true);

    (bar.querySelector("[data-highlight-reset]") as HTMLButtonElement).click();
    spans = documentOf(harness.view).root.children[0]!.spans;
    expect(spans).toEqual([
      { text: "分支", fontFamily: "serif", fontSize: 20 },
      { text: "主题" },
    ]);
    expect(harness.view.containerEl.querySelectorAll(".newmind-text-highlight")).toHaveLength(0);
    expect(() => parseNewMindMarkdown(serializeNewMindMarkdown(documentOf(harness.view)))).not.toThrow();
  });

  it("拖动跟手卡绘制主题的检查器样式", () => {
    const view = harness.view as unknown as {
      store: { execute: (command: unknown) => unknown };
      viewport: { x: number; y: number; scale: number };
      render: () => void;
      layout: { nodeById: Map<string, { centerX: number; centerY: number }> };
    };
    view.store.execute({
      type: "patch-topic",
      id: "topic-1",
      patch: {
        style: {
          fill: "#112233",
          textColor: "#FAFAFA",
          borderColor: "#FF0000",
          borderWidth: 4,
          shape: "ellipse",
          align: "right",
        },
      },
    });
    view.viewport = { x: 0, y: 0, scale: 1 };
    view.render();
    const canvas = harness.view.containerEl.querySelector(".newmind-canvas-wrap") as HTMLElement;
    Object.defineProperty(canvas, "setPointerCapture", { value: () => {} });
    Object.defineProperty(canvas, "releasePointerCapture", { value: () => {} });
    Object.defineProperty(canvas, "hasPointerCapture", { value: () => false });
    const pointer = (type: string, x: number, y: number): MouseEvent => {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y });
      Object.defineProperty(event, "pointerId", { value: 1 });
      return event;
    };
    const node = view.layout.nodeById.get("topic-1")!;
    const element = nodes(harness.view).find((entry) => entry.getAttribute("data-node-id") === "topic-1")!;
    element.dispatchEvent(pointer("pointerdown", node.centerX, node.centerY));
    canvas.dispatchEvent(pointer("pointermove", node.centerX + 30, node.centerY + 20));
    const card = canvas.querySelector(".newmind-drag-card") as HTMLElement;
    expect(card).not.toBeNull();
    const probe = document.createElement("div");
    probe.style.background = "#112233";
    probe.style.color = "#FAFAFA";
    probe.style.outlineColor = "#FF0000";
    expect(card.style.borderRadius).toBe("50%");
    expect(card.style.outlineStyle).toBe("solid");
    expect(card.style.outlineWidth).toBe("4px");
    expect(card.style.outlineOffset).toBe("-2px");
    expect(card.style.outlineColor).toBe(probe.style.outlineColor);
    expect(card.style.backgroundColor).toBe(probe.style.backgroundColor);
    expect(card.style.color).toBe(probe.style.color);
    expect(card.style.textAlign).toBe("right");
    expect(card.querySelector<HTMLElement>(".newmind-drag-card-label")!.style.textAlign).toBe("right");
    canvas.dispatchEvent(pointer("pointerup", node.centerX + 30, node.centerY + 20));
    expect(canvas.querySelector(".newmind-drag-card")).toBeNull();
  });
});

function exportWarningMarkdown(): string {
  const root = createNode('导出主题 <img src=x onerror="window.__newmindPwned=1">', "root");
  root.style = {
    fill: "red",
    textColor: "blue",
    borderColor: "green",
    borderWidth: 13,
    fontFamily: "serif",
  } satisfies TopicStyle;
  const missingImage = createNode("缺图主题", "missing-image");
  missingImage.image = { src: "missing.png" };
  root.children.push(missingImage);
  return serializeNewMindMarkdown({ version: 2, root });
}

function importWarningFixture(): { bytes: Uint8Array; evilTitle: string } {
  const evilTitle = '<img src=x onerror="window.__newmindPwned=1"> & 主题';
  const sheets = [
    {
      id: "sheet-warn",
      class: "sheet",
      title: "警告画布",
      rootTopic: {
        id: "root-warn",
        title: "中心主题",
        children: {
          attached: [
            {
              id: "topic-warn",
              title: evilTitle,
              style: {
                properties: {
                  "svg:fill": "红色",
                  "fo:color": "blue",
                  "border-line-color": "green",
                  "shape-class": "org.xmind.topicShape.diamond",
                  "fo:text-align": "justify",
                  "fo:font-size": "22pt",
                },
              },
            },
          ],
        },
      },
    },
    { id: "sheet-clean", class: "sheet", title: "干净画布", rootTopic: { id: "root-clean", title: "干净中心" } },
  ];
  return { bytes: xmindArchive(sheets), evilTitle };
}

function resultDialog(): HTMLElement | null {
  return document.querySelector<HTMLElement>(".newmind-interop-result-modal");
}

function warningsInDialog(dialog: HTMLElement): string[] {
  return Array.from(dialog.querySelectorAll(".newmind-interop-warning-list li")).map(
    (item) => item.textContent ?? "",
  );
}

function clickToolbar(view: NewMindView, title: string): void {
  const button = Array.from(view.containerEl.querySelectorAll<HTMLButtonElement>("button.newmind-tool")).find(
    (entry) => entry.getAttribute("title") === title,
  );
  if (!button) throw new Error(`找不到工具按钮：${title}`);
  button.click();
}

function chooseXMindFile(path: string): void {
  const item = Array.from(document.querySelectorAll<HTMLButtonElement>(".newmind-xmind-item")).find((entry) =>
    entry.textContent?.includes(path),
  );
  if (!item) throw new Error(`找不到 .xmind 候选：${path}`);
  item.click();
}

async function settleAsync(): Promise<void> {
  for (let index = 0; index < 8; index += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

describe("NewMindView XMind 互导结果对话框", () => {
  it("导入超过三条警告时按原顺序完整展示，并仍写入和打开导入文件", async () => {
    Notice.messages.length = 0;
    document.body.appendChild(harness.view.containerEl);
    const { bytes, evilTitle } = importWarningFixture();
    harness.xmindFiles.set("source.xmind", bytes);
    const producerWarnings = importXMind(bytes).warnings;
    expect(producerWarnings.length).toBeGreaterThan(4);

    clickToolbar(harness.view, "导入 .xmind");
    chooseXMindFile("source.xmind");
    await vi.waitFor(() => expect(resultDialog()).not.toBeNull());

    const dialog = resultDialog()!;
    expect(harness.files.get("source.md")).toContain("newmind: true");
    expect(harness.opened).toEqual(["source.md"]);
    expect(document.querySelectorAll(".modal-container")).toHaveLength(1);

    const summary = dialog.querySelector(".newmind-interop-result-summary");
    expect(summary?.textContent).toContain("已导入 2 张画布");
    expect(summary?.textContent).toContain(`${producerWarnings.length} 条`);
    const texts = warningsInDialog(dialog);
    expect(texts).toEqual(producerWarnings);
    expect(texts[3]).toBeTruthy();
    expect(texts[4]).toBeTruthy();

    expect(Notice.messages).toHaveLength(1);
    expect(Notice.messages[0]).toContain("已导入 2 张画布");
    expect(Notice.messages[0]).toContain(`${producerWarnings.length} 条`);
    expect(Notice.messages[0]).not.toContain("主题样式降级");

    expect(dialog.textContent).toContain("导入样式兼容性提示");
    expect(dialog.getAttribute("role")).toBe("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    const labelId = dialog.getAttribute("aria-labelledby");
    expect(labelId).toBeTruthy();
    expect(document.getElementById(labelId!.split(" ")[0]!)?.textContent).toContain("导入样式兼容性提示");
    const describedId = dialog.getAttribute("aria-describedby");
    expect(describedId).toBeTruthy();
    expect(document.getElementById(describedId!)?.textContent).toContain("已导入 2 张画布");

    const region = dialog.querySelector<HTMLElement>(".newmind-interop-warnings-region");
    expect(region).not.toBeNull();
    expect(region!.querySelectorAll("li")).toHaveLength(producerWarnings.length);
    expect(region!.textContent).toContain("主题样式降级");
    expect(region!.textContent).not.toContain("已导入 2 张画布");
    expect(region!.querySelector("button")).toBeNull();
    expect(summary?.closest(".newmind-interop-warnings-region")).toBeNull();
    expect(region!.tabIndex).toBe(0);
    expect(region!.getAttribute("role")).toBe("region");

    expect(region!.textContent).toContain(evilTitle);
    expect(region!.querySelector("img")).toBeNull();
    expect(dialog.querySelector("script")).toBeNull();
    expect((window as unknown as { __newmindPwned?: unknown }).__newmindPwned).toBeUndefined();
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("导出超过三条警告时打开同一结果对话框并完整展示，目标文件仍已写入", async () => {
    Notice.messages.length = 0;
    document.body.appendChild(harness.view.containerEl);
    const evilTitle = '导出主题 <img src=x onerror="window.__newmindPwned=1">';
    const markdown = exportWarningMarkdown();
    harness.files.set("逻辑图.md", markdown);
    harness.view.setViewData(markdown, true);

    const producerWarnings: string[] = [];
    await exportXMind(parseNewMindMarkdown(markdown), {
      onWarnings: (warnings) => producerWarnings.push(...warnings),
    });
    expect(producerWarnings.length).toBeGreaterThan(4);

    clickToolbar(harness.view, "导出 .xmind");
    await vi.waitFor(() => expect(resultDialog()).not.toBeNull());
    const dialog = resultDialog()!;
    expect(harness.binaryWrites.has("逻辑图.xmind")).toBe(true);
    expect(document.querySelectorAll(".modal-container")).toHaveLength(1);

    const summary = dialog.querySelector(".newmind-interop-result-summary");
    expect(summary?.textContent).toContain("已导出 逻辑图.xmind");
    expect(summary?.textContent).toContain(`${producerWarnings.length} 条`);
    const texts = warningsInDialog(dialog);
    expect(texts).toEqual(producerWarnings);
    expect(texts[3]).toBeTruthy();
    expect(texts[4]).toBeTruthy();
    expect(Notice.messages).toHaveLength(1);
    expect(Notice.messages[0]).toContain("已导出 逻辑图.xmind");
    expect(Notice.messages[0]).toContain(`${producerWarnings.length} 条`);
    expect(Notice.messages[0]).not.toContain("未写入 .xmind");

    const labelId = dialog.getAttribute("aria-labelledby");
    expect(document.getElementById(labelId!.split(" ")[0]!)?.textContent).toContain("导出样式兼容性提示");
    const region = dialog.querySelector<HTMLElement>(".newmind-interop-warnings-region");
    expect(region?.textContent).toContain(evilTitle);
    expect(region?.querySelector("img")).toBeNull();
  });

  it("零警告的导入和导出只保留普通成功 Notice，不打开结果对话框", async () => {
    Notice.messages.length = 0;
    document.body.appendChild(harness.view.containerEl);
    const clean = xmindArchive([
      {
        id: "sheet-clean",
        class: "sheet",
        title: "干净画布",
        rootTopic: {
          id: "root-clean",
          title: "中心",
          children: { attached: [{ id: "child-clean", title: "分支" }] },
        },
      },
    ]);
    expect(importXMind(clean).warnings).toEqual([]);
    harness.xmindFiles.set("clean.xmind", clean);
    clickToolbar(harness.view, "导入 .xmind");
    chooseXMindFile("clean.xmind");
    await vi.waitFor(() => expect(harness.opened).toEqual(["clean.md"]));
    await settleAsync();
    expect(resultDialog()).toBeNull();
    expect(document.querySelectorAll(".modal-container")).toHaveLength(0);
    expect(Notice.messages).toEqual(["已导入 1 张画布"]);
    expect(harness.files.get("clean.md")).toContain("newmind: true");

    Notice.messages.length = 0;
    harness.files.set("逻辑图.md", EXAMPLE);
    harness.view.setViewData(EXAMPLE, true);
    clickToolbar(harness.view, "导出 .xmind");
    await vi.waitFor(() => expect(harness.binaryWrites.has("逻辑图.xmind")).toBe(true));
    await settleAsync();
    expect(resultDialog()).toBeNull();
    expect(document.querySelectorAll(".modal-container")).toHaveLength(0);
    expect(Notice.messages).toEqual(["已导出 逻辑图.xmind"]);
  });

  it("真正的导入或导出异常只给出原失败 Notice，不显示成功摘要或警告清单", async () => {
    Notice.messages.length = 0;
    document.body.appendChild(harness.view.containerEl);
    harness.xmindFiles.set("broken.xmind", strToU8("这不是一个 zip"));
    clickToolbar(harness.view, "导入 .xmind");
    chooseXMindFile("broken.xmind");
    await vi.waitFor(() => expect(Notice.messages.length).toBe(1));
    await settleAsync();
    expect(Notice.messages).toHaveLength(1);
    expect(Notice.messages[0]).toContain("导入 .xmind 失败");
    expect(resultDialog()).toBeNull();
    expect(document.querySelectorAll(".modal-container")).toHaveLength(0);
    expect(harness.files.has("broken.md")).toBe(false);

    Notice.messages.length = 0;
    const root = createNode("失败导出", "root-fail");
    root.style = {
      fill: "red",
      textColor: "blue",
      borderColor: "green",
      borderWidth: 13,
      fontFamily: "serif",
    } satisfies TopicStyle;
    const markdown = serializeNewMindMarkdown({ version: 2, root });
    harness.files.set("逻辑图.md", markdown);
    harness.view.setViewData(markdown, true);
    harness.state.writeBinaryError = new Error("磁盘已满");
    clickToolbar(harness.view, "导出 .xmind");
    await vi.waitFor(() => expect(Notice.messages.length).toBe(1));
    await settleAsync();
    expect(Notice.messages).toHaveLength(1);
    expect(Notice.messages[0]).toContain("导出 .xmind 失败");
    expect(Notice.messages[0]).toContain("磁盘已满");
    expect(resultDialog()).toBeNull();
    expect(document.querySelectorAll(".modal-container")).toHaveLength(0);
    expect(harness.binaryWrites.has("逻辑图.xmind")).toBe(false);
  });

  it("导入打开新文件后对话框仍存活，Escape 和“知道了”都关闭并把焦点还给新画布", async () => {
    Notice.messages.length = 0;
    document.body.appendChild(harness.view.containerEl);
    const newViewContainer = document.createElement("div");
    const newCanvas = document.createElement("div");
    newCanvas.className = "newmind-canvas-wrap";
    newCanvas.tabIndex = 0;
    newViewContainer.appendChild(newCanvas);
    document.body.appendChild(newViewContainer);
    const newLeaf = { view: { containerEl: newViewContainer, file: new TFile("source.md") } };
    harness.state.openFileImpl = () => {
      // 模拟导入打开新文件：旧视图被卸载，旧画布离开文档。
      harness.view.containerEl.remove();
      harness.state.activeLeaf = newLeaf;
    };
    const { bytes } = importWarningFixture();
    harness.xmindFiles.set("source.xmind", bytes);

    clickToolbar(harness.view, "导入 .xmind");
    chooseXMindFile("source.xmind");
    await vi.waitFor(() => expect(resultDialog()).not.toBeNull());
    const dialog = resultDialog()!;
    expect(dialog.isConnected).toBe(true);
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(dialog.querySelector<HTMLElement>(".newmind-interop-warnings-region")?.tabIndex).toBe(0);

    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(resultDialog()).toBeNull();
    expect(document.activeElement).toBe(newCanvas);

    Notice.messages.length = 0;
    clickToolbar(harness.view, "导入 .xmind");
    chooseXMindFile("source.xmind");
    await vi.waitFor(() => expect(resultDialog()).not.toBeNull());
    const secondDialog = resultDialog()!;
    expect(secondDialog.contains(document.activeElement)).toBe(true);
    const close = Array.from(secondDialog.querySelectorAll("button")).find((button) => button.textContent === "知道了");
    expect(close).toBeTruthy();
    close!.click();
    expect(resultDialog()).toBeNull();
    expect(document.activeElement).toBe(newCanvas);
  });

  it("宿主在打开后异步把焦点移到 BODY 或外部元素时，短暂窗口内自动恢复且不抢内部焦点", async () => {
    Notice.messages.length = 0;
    document.body.appendChild(harness.view.containerEl);
    const newViewContainer = document.createElement("div");
    const newCanvas = document.createElement("div");
    newCanvas.className = "newmind-canvas-wrap";
    newCanvas.tabIndex = 0;
    newViewContainer.appendChild(newCanvas);
    document.body.appendChild(newViewContainer);
    const external = document.createElement("button");
    external.type = "button";
    external.textContent = "外部入口";
    document.body.appendChild(external);
    const newLeaf = { view: { containerEl: newViewContainer, file: new TFile("source.md") } };
    let bodyStolen = false;
    harness.state.openFileImpl = () => {
      // 模拟真实 Obsidian：结果对话框打开后，导入的异步收尾把焦点重置到 BODY。
      window.setTimeout(() => {
        (document.activeElement as HTMLElement | null)?.blur();
        bodyStolen = true;
      }, 0);
      harness.view.containerEl.remove();
      harness.state.activeLeaf = newLeaf;
    };
    const { bytes } = importWarningFixture();
    harness.xmindFiles.set("source.xmind", bytes);

    clickToolbar(harness.view, "导入 .xmind");
    chooseXMindFile("source.xmind");
    await vi.waitFor(() => expect(resultDialog()).not.toBeNull());
    const dialog = resultDialog()!;
    await vi.waitFor(() => expect(bodyStolen).toBe(true));
    await vi.waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true), { timeout: 1500 });

    // 宿主随后把焦点移到一个外部可聚焦元素，对话框仍应短暂维持键盘焦点。
    let externalFocused = false;
    window.setTimeout(() => {
      external.focus();
      externalFocused = true;
    }, 0);
    await vi.waitFor(() => expect(externalFocused).toBe(true));
    await vi.waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true), { timeout: 1500 });

    // 焦点本来就在对话框内部时，守护计时器不得无谓抢走用户的 Tab 焦点。
    const region = dialog.querySelector<HTMLElement>(".newmind-interop-warnings-region")!;
    region.focus();
    expect(document.activeElement).toBe(region);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(document.activeElement).toBe(region);
  });

  it("关闭后停止焦点守护，旧对话框延迟抢焦点也不夺走恢复的新画布焦点", async () => {
    Notice.messages.length = 0;
    document.body.appendChild(harness.view.containerEl);
    const newViewContainer = document.createElement("div");
    const newCanvas = document.createElement("div");
    newCanvas.className = "newmind-canvas-wrap";
    newCanvas.tabIndex = 0;
    newViewContainer.appendChild(newCanvas);
    document.body.appendChild(newViewContainer);
    const newLeaf = { view: { containerEl: newViewContainer, file: new TFile("source.md") } };
    harness.state.openFileImpl = () => {
      harness.view.containerEl.remove();
      harness.state.activeLeaf = newLeaf;
    };
    const { bytes } = importWarningFixture();
    harness.xmindFiles.set("source.xmind", bytes);

    clickToolbar(harness.view, "导入 .xmind");
    chooseXMindFile("source.xmind");
    await vi.waitFor(() => expect(resultDialog()).not.toBeNull());
    const dialog = resultDialog()!;
    const focusSpy = vi.spyOn(dialog, "focus");
    const close = Array.from(dialog.querySelectorAll("button")).find((button) => button.textContent === "知道了");
    close!.click();
    expect(resultDialog()).toBeNull();
    expect(document.activeElement).toBe(newCanvas);

    // 若 onClose 没有停掉计时器，接下来几个守护周期会尝试把焦点拉回已关闭的对话框。
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(focusSpy).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(newCanvas);

    // 模拟宿主延迟尝试让旧对话框重新获得焦点；已关闭的对话框不能影响新画布焦点。
    window.setTimeout(() => dialog.focus(), 5);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(document.activeElement).toBe(newCanvas);
  });

  it("成功写入后展示抛错不改写成功结论，也不回滚文件或已打开目标", async () => {
    Notice.messages.length = 0;
    document.body.appendChild(harness.view.containerEl);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const noticePush = vi.spyOn(Notice.messages, "push");
    let appendSpy: ReturnType<typeof vi.spyOn> | null = null;
    try {
      // 导入无警告时结果展示走 Notice；Notice 抛错不能落入“导入失败”并回滚已写入/打开的文件。
      const clean = xmindArchive([
        {
          id: "sheet-clean",
          class: "sheet",
          title: "干净画布",
          rootTopic: { id: "root-clean", title: "中心" },
        },
      ]);
      harness.xmindFiles.set("clean.xmind", clean);
      noticePush.mockImplementationOnce(() => {
        throw new Error("Notice 显示失败");
      });
      clickToolbar(harness.view, "导入 .xmind");
      chooseXMindFile("clean.xmind");
      await vi.waitFor(() => expect(harness.opened).toEqual(["clean.md"]));
      await settleAsync();
      expect(harness.files.get("clean.md")).toContain("newmind: true");
      expect(Notice.messages.some((message) => message.includes("失败"))).toBe(false);
      expect(Notice.messages).toEqual([]);

      // 导出有警告时结果展示会打开对话框；对话框抛错同样不能让已写入的导出改报失败。
      Notice.messages.length = 0;
      const markdown = exportWarningMarkdown();
      harness.files.set("逻辑图.md", markdown);
      harness.view.setViewData(markdown, true);
      const originalAppend = document.body.appendChild.bind(document.body);
      appendSpy = vi.spyOn(document.body, "appendChild").mockImplementation((node: Node) => {
        if (node instanceof HTMLElement && node.classList.contains("modal-container")) {
          throw new Error("结果对话框显示失败");
        }
        return originalAppend(node);
      });
      clickToolbar(harness.view, "导出 .xmind");
      await vi.waitFor(() => expect(harness.binaryWrites.has("逻辑图.xmind")).toBe(true));
      await settleAsync();
      expect(resultDialog()).toBeNull();
      expect(Notice.messages).toHaveLength(1);
      expect(Notice.messages[0]).toContain("已导出 逻辑图.xmind");
      expect(Notice.messages[0]).not.toContain("失败");
    } finally {
      appendSpy?.mockRestore();
      noticePush.mockRestore();
      errorSpy.mockRestore();
    }
  });
});

function auxObjectMarkdown(): string {
  const root = createNode("中心", "root");
  const first = createNode("甲", "a");
  const second = createNode("乙", "b");
  root.children.push(first, second);
  root.summaries = [{ id: "sum-1", text: "总览", startIndex: 0, endIndex: 1 }];
  first.callout = createNode("旁注", "call-1");
  return serializeNewMindMarkdown({
    version: 2,
    root,
    sheets: [
      {
        id: "sheet-objects",
        title: "对象",
        root,
        relationships: [{ id: "rel-1", fromId: "a", toId: "b", text: "依赖" }],
        boundaries: [{ id: "frame-1", topicIds: ["a", "b"], text: "阶段" }],
      },
    ],
    activeSheetId: "sheet-objects",
  });
}

function clickAux(selector: string): void {
  const target = harness.view.containerEl.querySelector(selector);
  if (!(target instanceof Element)) throw new Error(`找不到辅助对象：${selector}`);
  target.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true, button: 0 }));
}

function changeField(field: string, value: string): void {
  const input = document.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
    `[data-aux-field="${field}"]`,
  );
  if (!input) throw new Error(`找不到弹窗字段：${field}`);
  input.value = value;
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function auxModal(): HTMLElement {
  const modal = document.querySelector<HTMLElement>(".newmind-aux-object-modal");
  if (!modal) throw new Error("找不到辅助对象属性弹窗");
  return modal;
}

describe("NewMindView 关系线/外框/概要/标注编辑", () => {
  it("点击关系线后 Enter 打开属性弹窗，保存文字与样式并持久化", () => {
    harness.view.setViewData(auxObjectMarkdown(), true);
    clickAux('[data-relationship-id="rel-1"]');
    const status = harness.view.containerEl.querySelector(".newmind-status");
    expect(status?.textContent).toContain("关系线已选中");
    press(window, { key: "Enter" });
    expect(auxModal().textContent).toContain("关系线属性");
    changeField("text", "新依赖");
    changeField("color", "#112233");
    changeField("width", "3.5");
    changeField("linePattern", "dotted");
    changeField("textColor", "#AABBCC");
    changeField("fontSize", "18");
    changeField("fontWeight", "700");
    const arrowEnd = document.querySelector<HTMLInputElement>('[data-aux-field="arrowEnd"]')!;
    arrowEnd.checked = true;
    arrowEnd.dispatchEvent(new Event("change", { bubbles: true }));
    auxModal().querySelector<HTMLButtonElement>('[data-aux-action="save"]')!.click();

    const relationship = documentOf(harness.view).sheets![0]!.relationships![0]!;
    expect(relationship).toMatchObject({
      text: "新依赖",
      style: {
        color: "#112233",
        width: 3.5,
        linePattern: "dotted",
        textColor: "#AABBCC",
        fontSize: 18,
        fontWeight: 700,
        arrowEnd: true,
      },
    });
    expect(relationship.style?.dashed).toBeUndefined();
  });

  it("点击外框与概要分别打开属性弹窗，保存填充、线型和文字", () => {
    harness.view.setViewData(auxObjectMarkdown(), true);
    clickAux('[data-boundary-id="frame-1"]');
    expect(harness.view.containerEl.querySelector(".newmind-status")?.textContent).toContain("外框已选中");
    press(window, { key: "Enter" });
    expect(auxModal().textContent).toContain("外框属性");
    changeField("text", "阶段二");
    changeField("fill", "#112233");
    changeField("color", "#445566");
    changeField("width", "3");
    changeField("linePattern", "dashed");
    auxModal().querySelector<HTMLButtonElement>('[data-aux-action="save"]')!.click();
    expect(documentOf(harness.view).sheets![0]!.boundaries![0]).toMatchObject({
      text: "阶段二",
      style: { fill: "#112233", color: "#445566", width: 3, linePattern: "dashed" },
    });

    clickAux('[data-summary-id="sum-1"]');
    expect(harness.view.containerEl.querySelector(".newmind-status")?.textContent).toContain("概要已选中");
    press(window, { key: "Enter" });
    expect(auxModal().textContent).toContain("概要属性");
    changeField("text", "新总览");
    changeField("fill", "#223344");
    changeField("color", "#556677");
    changeField("linePattern", "dotted");
    auxModal().querySelector<HTMLButtonElement>('[data-aux-action="save"]')!.click();
    expect(documentOf(harness.view).root.summaries![0]).toMatchObject({
      text: "新总览",
      style: { fill: "#223344", color: "#556677", linePattern: "dotted" },
    });
  });

  it("双击标注打开属性弹窗，保存后点击并按 Delete 可删除", () => {
    harness.view.setViewData(auxObjectMarkdown(), true);
    clickAux('[data-callout-id="call-1"]');
    expect(harness.view.containerEl.querySelector(".newmind-status")?.textContent).toContain("标注已选中");
    const calloutBox = harness.view.containerEl.querySelector('[data-callout-id="call-1"]')!;
    calloutBox.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true }));
    expect(auxModal().textContent).toContain("标注属性");
    changeField("text", "新旁注");
    changeField("fill", "#1E3A8A");
    changeField("color", "#60A5FA");
    changeField("width", "3");
    changeField("textColor", "#FFFFFF");
    auxModal().querySelector<HTMLButtonElement>('[data-aux-action="save"]')!.click();
    expect(documentOf(harness.view).root.children[0]!.callout).toMatchObject({
      text: "新旁注",
      style: { fill: "#1E3A8A", borderColor: "#60A5FA", borderWidth: 3, textColor: "#FFFFFF" },
    });

    clickAux('[data-callout-id="call-1"]');
    press(window, { key: "Delete" });
    expect(documentOf(harness.view).root.children[0]!.callout).toBeUndefined();
  });
});

describe("NewMindView 大纲面板", () => {
  beforeEach(() => {
    // 真实焦点需要元素在 document 里。
    document.body.appendChild(harness.view.containerEl);
  });

  const panel = () =>
    harness.view.containerEl.querySelector(".newmind-outline-panel") as HTMLElement;
  const row = (id: string) =>
    harness.view.containerEl.querySelector(`.newmind-outliner-row[data-id="${id}"]`) as HTMLElement | null;
  const input = (id: string) => row(id)?.querySelector(".newmind-outliner-input") as HTMLInputElement;
  const rowIds = () =>
    Array.from(harness.view.containerEl.querySelectorAll(".newmind-outliner-row")).map((el) =>
      el.getAttribute("data-id"),
    );
  const pressKey = (target: EventTarget, init: KeyboardEventInit) =>
    target.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
  const button = (label: string) =>
    Array.from(panel().querySelectorAll<HTMLButtonElement>(".newmind-outline-actions button")).find(
      (entry) => entry.textContent === label,
    )!;
  const viewStore = () =>
    (
      harness.view as unknown as {
        store: {
          getState(): { selectedId: string };
          undo(): boolean;
          execute(command: unknown): unknown;
        };
      }
    ).store;

  it("打开大纲面板为右侧停靠视图，开合状态进入视图 state 并可恢复", async () => {
    expect(panel().hidden).toBe(true);
    harness.view.openOutliner();
    expect(panel().hidden).toBe(false);
    expect(rowIds()).toEqual([
      "root",
      "topic-1",
      "topic-1-1",
      "topic-2",
      "topic-2-1",
      "topic-3",
      "topic-3-1",
      "topic-4",
      "topic-4-1",
    ]);
    expect(harness.view.getState().outlineOpen).toBe(true);
    expect(document.activeElement).toBe(input("root"));

    (panel().querySelector(".newmind-outline-close") as HTMLButtonElement).click();
    expect(panel().hidden).toBe(true);
    expect(harness.view.getState().outlineOpen).toBe(false);

    await harness.view.setState({ outlineOpen: true }, {} as never);
    expect(panel().hidden).toBe(false);
    harness.view.toggleOutliner();
    expect(panel().hidden).toBe(true);
  });

  it("大纲输入与画布双向同步：改文字走同一 store/撤销栈，画布选择高亮对应行", () => {
    harness.view.openOutliner();
    const canvas = harness.view.containerEl.querySelector(".newmind-canvas-wrap") as HTMLElement;
    canvas.focus();
    press(window, { key: " " });
    const editor = editorOf(harness.view);
    editor.value = "画布原地编辑";
    press(editor, { key: "Enter" });
    expect(documentOf(harness.view).root.text).toBe("画布原地编辑");
    expect(input("root").value).toBe("画布原地编辑");

    const rootInput = input("root");
    rootInput.focus();
    rootInput.value = "大纲改名";
    rootInput.dispatchEvent(new Event("input", { bubbles: true }));
    expect(documentOf(harness.view).root.text).toBe("大纲改名");
    expect(
      Array.from(harness.view.containerEl.querySelectorAll(".newmind-svg text")).some(
        (el) => el.textContent === "大纲改名",
      ),
    ).toBe(true);

    harness.view.runCommand({ type: "select", id: "topic-2" });
    expect(row("topic-2")!.classList.contains("is-selected")).toBe(true);
    expect(row("root")!.classList.contains("is-selected")).toBe(false);

    viewStore().execute({ type: "set-text", id: "topic-2", text: "画布改名" });
    expect(input("topic-2").value).toBe("画布改名");

    input("topic-3").focus();
    expect(viewStore().getState().selectedId).toBe("topic-3");
    expect(row("topic-3")!.classList.contains("is-selected")).toBe(true);
  });

  it("键盘支持新增同级/子主题、缩进/反缩进、上下排序与空行删除，且可撤销", () => {
    harness.view.openOutliner();
    const second = input("topic-2");
    second.focus();

    pressKey(second, { key: "Enter" });
    let doc = documentOf(harness.view);
    expect(doc.root.children).toHaveLength(5);
    const created = doc.root.children[2]!;
    expect(created.text).toBe("分支主题");
    expect(viewStore().getState().selectedId).toBe(created.id);
    const createdInput = input(created.id);
    expect(document.activeElement).toBe(createdInput);
    expect(createdInput.selectionStart).toBe(0);
    expect(createdInput.selectionEnd).toBe(createdInput.value.length);

    createdInput.value = "新同级";
    createdInput.dispatchEvent(new Event("input", { bubbles: true }));
    expect(documentOf(harness.view).root.children[2]!.text).toBe("新同级");

    pressKey(createdInput, { key: "Enter", ctrlKey: true });
    doc = documentOf(harness.view);
    const child = doc.root.children[2]!.children[0]!;
    expect(child.text).toBe("子主题");
    const childInput = input(child.id);
    expect(document.activeElement).toBe(childInput);
    childInput.value = "新子主题";
    childInput.dispatchEvent(new Event("input", { bubbles: true }));
    expect(documentOf(harness.view).root.children[2]!.children[0]!.text).toBe("新子主题");

    childInput.value = "";
    pressKey(childInput, { key: "Backspace" });
    expect(documentOf(harness.view).root.children[2]!.children).toHaveLength(0);
    expect(row(child.id)).toBeNull();
    expect(document.activeElement).toBe(input(created.id));
    expect(viewStore().undo()).toBe(true);
    expect(documentOf(harness.view).root.children[2]!.children[0]!.text).toBe("新子主题");
    expect(viewStore().undo()).toBe(true);
    expect(documentOf(harness.view).root.children[2]!.children[0]!.text).toBe("子主题");
    expect(viewStore().undo()).toBe(true);
    expect(documentOf(harness.view).root.children[2]!.children).toHaveLength(0);
    expect(viewStore().undo()).toBe(true);
    expect(documentOf(harness.view).root.children[2]!.text).toBe("分支主题");
    expect(viewStore().undo()).toBe(true);
    expect(documentOf(harness.view).root.children).toHaveLength(4);
    // 重做回新增同级主题，后面继续测缩进/排序。
    viewStore().execute({ type: "select", id: "topic-2" });
    input("topic-2").focus();
    pressKey(input("topic-2"), { key: "Enter" });
    doc = documentOf(harness.view);
    expect(doc.root.children).toHaveLength(5);
    // 重新创建后 id 可能不同：以当前结构为准。
    const recreated = doc.root.children[2]!;
    expect(recreated.text).toBe("分支主题");
    expect(document.activeElement).toBe(input(recreated.id));

    const topic2 = input("topic-2");
    topic2.focus();
    pressKey(topic2, { key: "Tab" });
    doc = documentOf(harness.view);
    expect(doc.root.children.map((node) => node.id)).toEqual(["topic-1", recreated.id, "topic-3", "topic-4"]);
    expect(doc.root.children[0]!.children.map((node) => node.id)).toEqual(["topic-1-1", "topic-2"]);
    expect(document.activeElement).toBe(input("topic-2"));

    pressKey(input("topic-2"), { key: "Tab", shiftKey: true });
    doc = documentOf(harness.view);
    expect(doc.root.children.map((node) => node.id)).toEqual([
      "topic-1",
      "topic-2",
      recreated.id,
      "topic-3",
      "topic-4",
    ]);
    expect(doc.root.children[0]!.children.map((node) => node.id)).toEqual(["topic-1-1"]);

    pressKey(input("topic-2"), { key: "ArrowDown", altKey: true });
    expect(documentOf(harness.view).root.children.map((node) => node.id)).toEqual([
      "topic-1",
      recreated.id,
      "topic-2",
      "topic-3",
      "topic-4",
    ]);
    expect(document.activeElement).toBe(input("topic-2"));
    pressKey(input("topic-2"), { key: "ArrowUp", altKey: true });
    expect(documentOf(harness.view).root.children.map((node) => node.id)).toEqual([
      "topic-1",
      "topic-2",
      recreated.id,
      "topic-3",
      "topic-4",
    ]);
  });

  it("折叠状态在画布与大纲共用；查找过滤命中并在 Enter 时展开定位", () => {
    harness.view.openOutliner();
    (row("topic-1")!.querySelector(".newmind-outliner-toggle") as HTMLButtonElement).click();
    expect(documentOf(harness.view).root.children[0]!.collapsed).toBe(true);
    expect(row("topic-1-1")).toBeNull();
    expect(nodes(harness.view)).toHaveLength(8);

    harness.view.runCommand({ type: "select", id: "topic-2" });
    harness.view.runCommand({ type: "toggle-collapse", id: "topic-2" });
    expect(row("topic-2-1")).toBeNull();
    expect(nodes(harness.view)).toHaveLength(7);

    const search = panel().querySelector(".newmind-outline-search") as HTMLInputElement;
    search.focus();
    search.value = "子主题";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    expect(panel().querySelector(".newmind-outline-count")!.textContent).toBe("4 个匹配");
    expect(row("topic-1-1")).not.toBeNull();
    expect(row("topic-2-1")).not.toBeNull();
    expect(panel().querySelectorAll(".newmind-outliner-row.is-match")).toHaveLength(4);

    pressKey(search, { key: "Enter" });
    expect(viewStore().getState().selectedId).toBe("topic-1-1");
    expect(documentOf(harness.view).root.children[0]!.collapsed).toBeUndefined();
    expect(panel().querySelector(".newmind-outline-count")!.textContent).toBe("1/4");
    expect(document.activeElement).toBe(search);
    expect(row("topic-1-1")!.classList.contains("is-selected")).toBe(true);

    pressKey(search, { key: "Enter" });
    expect(viewStore().getState().selectedId).toBe("topic-2-1");
    expect(documentOf(harness.view).root.children[1]!.collapsed).toBeUndefined();
    expect(panel().querySelector(".newmind-outline-count")!.textContent).toBe("2/4");

    pressKey(search, { key: "Enter", shiftKey: true });
    expect(viewStore().getState().selectedId).toBe("topic-1-1");
    expect(panel().querySelector(".newmind-outline-count")!.textContent).toBe("1/4");

    search.value = "不存在的主题";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    expect(panel().querySelector(".newmind-outline-count")!.textContent).toBe("无匹配");
    expect(rowIds()).toEqual([]);
    expect(panel().querySelector(".newmind-outline-empty")!.textContent).toContain("没有匹配");

    pressKey(search, { key: "Escape" });
    expect(search.value).toBe("");
    expect(rowIds()).toHaveLength(9);
    expect((panel().querySelector(".newmind-outline-empty") as HTMLElement).hidden).toBe(true);
  });

  it("拖动手柄可排序或降级为子主题，并产生一步可撤销的 move-node", () => {
    harness.view.openOutliner();
    const mockRects = (): void => {
      const rows = Array.from(harness.view.containerEl.querySelectorAll(".newmind-outliner-row")) as HTMLElement[];
      rows.forEach((el, index) => {
        const top = index * 30;
        el.getBoundingClientRect = () =>
          ({
            top,
            bottom: top + 28,
            height: 28,
            left: 0,
            right: 200,
            width: 200,
            x: 0,
            y: top,
            toJSON: () => ({}),
          }) as DOMRect;
      });
    };
    mockRects();

    const handle = row("topic-3")!.querySelector(".newmind-outliner-handle") as HTMLElement;
    handle.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, clientY: 160 }));
    window.dispatchEvent(new MouseEvent("pointermove", { bubbles: true, cancelable: true, clientY: 94 }));
    expect(row("topic-2")!.classList.contains("is-drop-before")).toBe(true);
    window.dispatchEvent(new MouseEvent("pointerup", { bubbles: true, cancelable: true, clientY: 94 }));
    let doc = documentOf(harness.view);
    expect(doc.root.children.map((node) => node.id)).toEqual(["topic-1", "topic-3", "topic-2", "topic-4"]);
    expect(doc.root.children[1]!.children.map((node) => node.id)).toEqual(["topic-3-1"]);
    expect(viewStore().getState().selectedId).toBe("topic-3");

    expect(viewStore().undo()).toBe(true);
    expect(documentOf(harness.view).root.children.map((node) => node.id)).toEqual([
      "topic-1",
      "topic-2",
      "topic-3",
      "topic-4",
    ]);

    mockRects();
    const handle4 = row("topic-4")!.querySelector(".newmind-outliner-handle") as HTMLElement;
    handle4.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, clientY: 220 }));
    window.dispatchEvent(new MouseEvent("pointermove", { bubbles: true, cancelable: true, clientY: 104 }));
    expect(row("topic-2")!.classList.contains("is-drop-child")).toBe(true);
    window.dispatchEvent(new MouseEvent("pointerup", { bubbles: true, cancelable: true, clientY: 104 }));
    doc = documentOf(harness.view);
    expect(doc.root.children.map((node) => node.id)).toEqual(["topic-1", "topic-2", "topic-3"]);
    expect(doc.root.children[1]!.children.map((node) => node.id)).toEqual(["topic-2-1", "topic-4"]);
  });

  it("面板按钮可新增子主题/同级并删除所选；根主题不可删除", () => {
    harness.view.openOutliner();
    input("topic-2").focus();
    button("＋ 子主题").click();
    let doc = documentOf(harness.view);
    expect(doc.root.children[1]!.children).toHaveLength(2);
    const createdId = doc.root.children[1]!.children[1]!.id;
    expect(input(createdId)).not.toBeNull();
    expect(document.activeElement).toBe(input(createdId));

    button("删除").click();
    expect(documentOf(harness.view).root.children[1]!.children).toHaveLength(1);
    expect(row(createdId)).toBeNull();

    input("root").focus();
    expect(button("删除").disabled).toBe(true);
    button("＋ 主题").click();
    doc = documentOf(harness.view);
    expect(doc.root.children).toHaveLength(5);
    expect(document.activeElement).toBe(input(doc.root.children[4]!.id));
  });
});

describe("NewMindView 查找替换与主题筛选 2.0", () => {
  const searchFixture = () => {
    const root = createNode("中心主题", "root");
    root.note = "根备注";
    const alpha = createNode("Alpha 项目", "alpha");
    alpha.note = "Alpha 备注";
    alpha.markers = ["priority-1", "flag-red"];
    alpha.labels = ["工作", "重要"];
    alpha.todo = true;
    const alphabet = createNode("alphabet", "alphabet");
    alphabet.note = "ALPHA 子备注";
    alphabet.labels = ["工作"];
    alpha.children.push(alphabet);
    const lower = createNode("alpha", "lower");
    lower.markers = ["task-start"];
    lower.labels = ["生活"];
    lower.todo = false;
    const beta = createNode("Beta", "beta");
    beta.note = "alpha keyword";
    root.children.push(alpha, lower, beta);
    return { version: 2 as const, root };
  };

  const findBar = () => harness.view.containerEl.querySelector(".newmind-find-bar") as HTMLElement;
  const findInput = () => findBar().querySelector('input[type="search"]') as HTMLInputElement;
  const replaceInput = () => findBar().querySelectorAll('input[type="text"]')[0] as HTMLInputElement;
  const labelInput = () =>
    findBar().querySelector(".newmind-find-label") as HTMLInputElement;
  const findButton = (label: string, scope: ParentNode = findBar()) =>
    Array.from(scope.querySelectorAll<HTMLButtonElement>("button")).find(
      (button) => button.textContent === label,
    )!;
  const findSelect = (label: string) =>
    findBar().querySelector(`select[aria-label="${label}"]`) as HTMLSelectElement;
  const count = () => findBar().querySelector(".newmind-find-count")!.textContent;
  const banner = () => harness.view.containerEl.querySelector(".newmind-filter-banner") as HTMLElement;
  const selectedId = () =>
    (harness.view as unknown as { store: { getState(): { selectedId: string } } }).store.getState().selectedId;
  const change = (element: HTMLInputElement | HTMLSelectElement, value: string, eventType = "change") => {
    element.value = value;
    element.dispatchEvent(new Event(eventType, { bubbles: true }));
  };
  const typeFind = (value: string) => change(findInput(), value, "input");

  beforeEach(() => {
    harness.view.setViewData(serializeNewMindMarkdown(searchFixture()), true);
  });

  it("支持大小写、全词与范围（主题/备注），替换沿用同一组选项", () => {
    harness.view.openFind();
    expect(findBar().hidden).toBe(false);
    typeFind("alpha");
    expect(count()).toBe("1/4");
    expect(selectedId()).toBe("alpha");

    findButton("Aa").click();
    expect(findButton("Aa").getAttribute("aria-pressed")).toBe("true");
    expect(count()).toBe("1/3");
    expect(selectedId()).toBe("alphabet");

    change(findSelect("查找范围"), "note");
    expect(count()).toBe("1/1");
    expect(selectedId()).toBe("beta");

    findButton("Aa").click();
    expect(count()).toBe("1/3");
    expect(selectedId()).toBe("alpha");

    change(findSelect("查找范围"), "topic");
    findButton("全词").click();
    expect(count()).toBe("1/2");
    expect(selectedId()).toBe("alpha");

    replaceInput().value = "Gamma";
    findButton("替换全部").click();
    const doc = documentOf(harness.view);
    expect(doc.root.children[0]!.text).toBe("Gamma 项目");
    expect(doc.root.children[0]!.note).toBe("Alpha 备注");
    expect(doc.root.children[0]!.children[0]!.text).toBe("alphabet");
    expect(doc.root.children[1]!.text).toBe("Gamma");
    expect(doc.root.children[2]!.note).toBe("alpha keyword");
    expect(count()).toBe("0/0");

    findButton("显示全部").click();
    expect(findInput().value).toBe("");
    expect(findSelect("查找范围").value).toBe("all");
    expect(findButton("Aa").getAttribute("aria-pressed")).toBe("false");
    expect(findButton("全词").getAttribute("aria-pressed")).toBe("false");
    expect(count()).toBe("0/0");
  });

  it("按标记、标签（逗号 AND）与待办筛选，并可用仅显示匹配真正隔离", () => {
    harness.view.openFind();
    change(findSelect("按标记筛选"), "priority-1");
    expect(count()).toBe("1/1");
    expect(selectedId()).toBe("alpha");
    expect(banner().hidden).toBe(false);
    expect(banner().textContent).toContain("筛选命中 1 / 5 个主题");
    expect(nodes(harness.view)).toHaveLength(5);

    const isolate = findBar().querySelector('input[type="checkbox"]') as HTMLInputElement;
    isolate.checked = true;
    isolate.dispatchEvent(new Event("change", { bubbles: true }));
    expect(nodes(harness.view)).toHaveLength(2);
    expect(harness.view.containerEl.querySelector('[data-node-id="alphabet"]')).toBeNull();
    expect(banner().textContent).toContain("仅显示 2 / 5 个主题");
    expect(documentOf(harness.view).root.children[0]!.children).toHaveLength(1);

    change(findSelect("按标记筛选"), "");
    change(labelInput(), "工作", "input");
    expect(count()).toBe("1/2");
    expect(nodes(harness.view)).toHaveLength(3);
    expect(banner().textContent).toContain("仅显示 3 / 5 个主题");

    change(labelInput(), "工作, 重要", "input");
    expect(count()).toBe("1/1");
    expect(selectedId()).toBe("alpha");
    expect(nodes(harness.view)).toHaveLength(2);

    change(labelInput(), "", "input");
    change(findSelect("按待办筛选"), "done");
    expect(count()).toBe("1/1");
    expect(selectedId()).toBe("alpha");
    change(findSelect("按待办筛选"), "open");
    expect(count()).toBe("1/1");
    expect(selectedId()).toBe("lower");
    expect(nodes(harness.view)).toHaveLength(2);
    change(findSelect("按待办筛选"), "has");
    expect(count()).toBe("1/2");
    expect(nodes(harness.view)).toHaveLength(3);
    change(findSelect("按待办筛选"), "none");
    expect(count()).toBe("1/3");
    expect(nodes(harness.view)).toHaveLength(4);

    // 查询 + 结构筛选组合：没有命中时隔离失效、回到全图，横幅仍给出退出提示。
    change(findSelect("按待办筛选"), "any");
    typeFind("Beta");
    expect(count()).toBe("1/1");
    change(findSelect("按待办筛选"), "done");
    expect(count()).toBe("0/0");
    expect(nodes(harness.view)).toHaveLength(5);
    expect(banner().textContent).toContain("没有匹配的主题");

    // 标记：有任何标记。
    findButton("显示全部").click();
    change(findSelect("按标记筛选"), "__any__");
    expect(count()).toBe("1/2");
    expect(selectedId()).toBe("alpha");
  });

  it("隔离后替换只作用于当前匹配/筛选主题，隐藏节点保持原样", () => {
    harness.view.openFind();
    typeFind("alpha");
    change(labelInput(), "工作", "input");
    expect(count()).toBe("1/2");
    expect(selectedId()).toBe("alpha");
    const isolate = findBar().querySelector('input[type="checkbox"]') as HTMLInputElement;
    isolate.checked = true;
    isolate.dispatchEvent(new Event("change", { bubbles: true }));
    expect(nodes(harness.view)).toHaveLength(3);

    replaceInput().value = "X";
    findButton("替换全部").click();
    const doc = documentOf(harness.view);
    expect(doc.root.children[0]!.text).toBe("X 项目");
    expect(doc.root.children[0]!.note).toBe("X 备注");
    expect(doc.root.children[0]!.children[0]!.text).toBe("Xbet");
    expect(doc.root.children[0]!.children[0]!.note).toBe("X 子备注");
    expect(doc.root.children[1]!.text).toBe("alpha");
    expect(doc.root.children[2]!.note).toBe("alpha keyword");
    expect(nodes(harness.view)).toHaveLength(5);
    expect(banner().textContent).toContain("没有匹配的主题");

    // 键盘 Escape 关闭查找栏并清空筛选，回到全图。
    findInput().dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    expect(findBar().hidden).toBe(true);
    expect(isolate.checked).toBe(false);
    expect(labelInput().value).toBe("");
    expect(banner().hidden).toBe(true);
    expect(nodes(harness.view)).toHaveLength(5);
  });

  it("查找定位会展开折叠的祖先并选中命中", () => {
    harness.view.runCommand({ type: "select", id: "alpha" });
    harness.view.runCommand({ type: "toggle-collapse", id: "alpha" });
    expect(documentOf(harness.view).root.children[0]!.collapsed).toBe(true);
    harness.view.openFind();
    typeFind("alphabet");
    expect(count()).toBe("1/1");
    expect(documentOf(harness.view).root.children[0]!.collapsed).toBeUndefined();
    expect(selectedId()).toBe("alphabet");
    expect(nodes(harness.view)).toHaveLength(5);
  });
});
