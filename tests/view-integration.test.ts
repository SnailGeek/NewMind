// @vitest-environment jsdom
/**
 * NewMindView 的集成测试：在 jsdom + obsidian 替身里跑真实的视图生命周期，
 * 覆盖渲染、快捷键编辑、折叠、撤销、保存与冲突保护。
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NewMindView } from "../src/view/newmind-view";
import { parseNewMindMarkdown } from "../src/model/file-format";
import { TFile } from "./support/obsidian-stub";
import type { PlatformId } from "../src/view/keymap";
import type { WorkspaceLeaf } from "obsidian";
import type { TFile as ObsidianFile } from "obsidian";

const EXAMPLE = readFileSync(path.resolve(process.cwd(), "docs/examples/classic-dark.newmind.md"), "utf8");

type Harness = ReturnType<typeof createHarness>;

function createHarness(diskText = EXAMPLE, platform?: PlatformId) {
  const files = new Map<string, string>([["逻辑图.md", diskText]]);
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
    create: async () => file,
    getAbstractFileByPath: () => null,
    adapter: { exists: async () => false },
  };

  // 真实 Obsidian 里 activeLeaf 会指向正在使用的叶子；替身默认如此，测试可以改 activeLeaf 模拟「切到别的标签页」。
  const state: { activeLeaf: unknown } = { activeLeaf: null };
  let view: NewMindView;
  const workspace = {
    on: () => ({ id: "event" }),
    offref: () => {},
    trigger: () => {},
    getActiveViewOfType: () => (state.activeLeaf === leaf ? view : null),
    getLeavesOfType: () => [],
    getMostRecentLeaf: () => null,
    get activeLeaf() {
      return state.activeLeaf;
    },
    getLeaf: () => ({ setViewState: async () => {} }),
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

  return { view, app, file, files, writes, notices, leaf, state };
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

  it("没有改动时不产生写入", async () => {
    await harness.view.save();
    expect(harness.writes).toHaveLength(0);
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
});
