// @vitest-environment jsdom
/**
 * 插件入口（src/main.ts）的测试：视图/命令/ribbon 注册、file-open 自动切换、
 * 普通 Markdown 不被劫持、重入保护、新建逻辑图的文件名避让。
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import NewMindPlugin from "../src/main";
import { MarkdownView, TFile } from "./support/obsidian-stub";
import type { NewMindView } from "../src/view/newmind-view";
import { NewMindView as NewMindViewClass } from "../src/view/newmind-view";

type Handler = (...args: unknown[]) => unknown;

/** 让处理器里的 await / 定时器有机会跑完。 */
async function harvest(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await new Promise((resolve) => setTimeout(resolve, 0));
}

type FakeLeaf = {
  app: unknown;
  file: TFile | null;
  view?: unknown;
  setViewState: ReturnType<typeof vi.fn>;
  setViewStateImpl?: () => Promise<void>;
};

function createPlugin() {
  const files = new Map<string, string>();
  const handlers = new Map<string, Handler[]>();
  const leaves: FakeLeaf[] = [];
  const layoutReady: Array<() => void> = [];
  const detached: string[] = [];
  const notices: string[] = [];
  const created: Array<{ path: string; data: string }> = [];

  const markdownLeaf = (path: string): FakeLeaf => {
    const leaf: FakeLeaf = {
      app: {},
      file: new TFile(path),
      setViewState: vi.fn(async () => {
        await leaf.setViewStateImpl?.();
      }),
    };
    // findMarkdownLeaf 用 instanceof MarkdownView 判断，所以叶子视图要是真的 MarkdownView。
    const view = Object.create(MarkdownView.prototype) as { file: TFile | null };
    view.file = leaf.file;
    leaf.view = view;
    return leaf;
  };

  const workspace = {
    on(name: string, callback: Handler) {
      handlers.set(name, [...(handlers.get(name) ?? []), callback]);
      return { id: name };
    },
    offref: () => {},
    trigger: () => {},
    onLayoutReady(callback: () => void) {
      layoutReady.push(callback);
    },
    getActiveFile: () => currentFile,
    getActiveViewOfType: (type: unknown) => (activeViewType === type ? activeNewMindView : null),
    getLeavesOfType: (type: string) => (type === "markdown" ? markdownLeaves : []),
    getMostRecentLeaf: () => markdownLeaves[markdownLeaves.length - 1] ?? null,
    getLeaf: () => leaves[0]!,
    detachLeavesOfType: (type: string) => {
      detached.push(type);
    },
    get activeLeaf() {
      return activeLeaf;
    },
  };

  let currentFile: TFile | null = null;
  let activeLeaf: { view: unknown; setViewState: ReturnType<typeof vi.fn> } | null = null;
  let activeViewType: unknown = null;
  let activeNewMindView: NewMindView | null = null;
  const markdownLeaves: FakeLeaf[] = [];

  const vault = {
    cachedRead: async (file: TFile) => files.get(file.path) ?? "",
    read: async (file: TFile) => files.get(file.path) ?? "",
    getAbstractFileByPath: (path: string) => (files.has(path) ? new TFile(path) : null),
    create: async (path: string, data: string) => {
      created.push({ path, data });
      files.set(path, data);
      return new TFile(path);
    },
    adapter: { exists: async () => false, append: async () => {} },
  };

  const app = { vault, workspace, metadataCache: { getFileCache: () => null } };

  const plugin = new NewMindPlugin(app as never, {} as never) as NewMindPlugin & {
    views: Array<{ type: string }>;
    commands: Array<Record<string, unknown>>;
    ribbonIcons: Array<{ icon: string }>;
  };

  const emit = async (name: string, ...args: unknown[]) => {
    for (const handler of handlers.get(name) ?? []) await handler(...args);
    await Promise.resolve();
    await Promise.resolve();
  };

  return {
    plugin,
    files,
    created,
    leaves,
    markdownLeaves,
    detached,
    notices,
    emit,
    layoutReady,
    setCurrentFile(file: TFile | null) {
      currentFile = file;
    },
    /** 传 FakeLeaf 就是那个叶子；传视图对象就包一层（只关心 .view 的测试用）。 */
    setActiveLeafView(viewOrLeaf: unknown) {
      if (!viewOrLeaf) {
        activeLeaf = null;
        return;
      }
      const candidate = viewOrLeaf as { view?: unknown; setViewState?: unknown };
      activeLeaf = candidate.setViewState
        ? (viewOrLeaf as { view: unknown; setViewState: ReturnType<typeof vi.fn> })
        : { view: viewOrLeaf, setViewState: vi.fn(async () => {}) };
    },
    setActiveView(type: unknown, view: NewMindView | null) {
      activeViewType = type;
      activeNewMindView = view;
    },
    markdownLeaf,
    command(id: string) {
      return plugin.commands.find((command) => command.id === id);
    },
  };
}

let harness: ReturnType<typeof createPlugin>;

beforeEach(async () => {
  harness = createPlugin();
  document.body.replaceChildren();
  await harness.plugin.onload();
});

describe("插件入口注册", () => {
  it("注册视图、命令与 ribbon", () => {
    expect(harness.plugin.views.map((view) => view.type)).toEqual(["newmind-chart"]);
    expect(harness.plugin.commands.map((command) => command.id)).toEqual([
      "create-chart",
      "open-as-chart",
      "open-as-markdown",
      "edit-note",
      "toggle-collapse",
      "insert-parent",
      "add-relationship",
      "add-boundary",
      "add-summary",
      "add-callout",
      "add-floating-topic",
      "add-sheet",
      "remove-sheet",
      "add-image",
      "edit-link",
      "add-attachment",
      "add-audio",
      "add-equation",
      "find-topics",
      "view-all-notes",
      "open-outliner",
      "copy-style",
      "paste-style",
      "update-style-same-level",
      "update-style-subtree",
      "start-pitch",
      "toggle-zen",
      "import-xmind",
      "export-xmind",
      "import-markdown-outline",
      "import-opml",
      "export-markdown-outline",
      "export-opml",
      "export-svg",
      "export-png",
      "print-chart",
    ]);
    expect(harness.plugin.ribbonIcons).toHaveLength(1);
    expect(harness.plugin.ribbonIcons[0]!.icon).toBe("git-fork");
  });

  it("onunload 关闭所有逻辑图视图", () => {
    harness.plugin.onunload();
    expect(harness.detached).toEqual(["newmind-chart"]);
  });
});

describe("file-open 自动切换", () => {
  it("带 newmind 标记的文件切到逻辑图视图", async () => {
    const file = new TFile("笔记/图.md");
    harness.files.set(file.path, "---\nnewmind: true\n---\n\n```json\n{}\n```\n");
    const leaf = harness.markdownLeaf(file.path);
    harness.markdownLeaves.push(leaf);

    await harness.emit("file-open", file);

    expect(leaf.setViewState).toHaveBeenCalledWith({
      type: "newmind-chart",
      state: { file: file.path },
      active: true,
    });
  });

  it("file-open 时目标叶子还没创建，等它就绪后仍然切视图", async () => {
    const file = new TFile("笔记/延迟创建.md");
    harness.files.set(file.path, "---\nnewmind: true\n---\n\n```json\n{}\n```\n");
    const leaf = harness.markdownLeaf(file.path);
    // 真机日志里就是这个顺序：file-open 先到，Markdown 叶子随后才被创建。
    setTimeout(() => {
      harness.markdownLeaves.push(leaf);
    }, 100);

    await harness.emit("file-open", file);
    // file-open 的处理器是 fire-and-forget，内部还要轮询等叶子，所以这里等轮询结束。
    await new Promise((resolve) => setTimeout(resolve, 200));

    expect(leaf.setViewState).toHaveBeenCalledWith({
      type: "newmind-chart",
      state: { file: file.path },
      active: true,
    });
  });

  it("切换后 Obsidian 补发的 layout-change 不会重复切视图", async () => {
    const file = new TFile("笔记/图.md");
    harness.files.set(file.path, "---\nnewmind: true\n---\n\n```json\n{}\n```\n");
    const leaf = harness.markdownLeaf(file.path);
    harness.markdownLeaves.push(leaf);

    await harness.emit("file-open", file);
    expect(leaf.setViewState).toHaveBeenCalledTimes(1);

    harness.setActiveLeafView(leaf);
    await harness.emit("layout-change");
    await harvest();
    expect(leaf.setViewState).toHaveBeenCalledTimes(1);
  });

  it("file-open 时等不到叶子，layout-change 兜底把活跃叶子切成图视图", async () => {
    const file = new TFile("笔记/延迟出现.md");
    harness.files.set(file.path, "---\nnewmind: true\n---\n\n```json\n{}\n```\n");
    const leaf = harness.markdownLeaf(file.path);

    await harness.emit("file-open", file);
    await new Promise((resolve) => setTimeout(resolve, 600)); // 等轮询窗口走完
    expect(leaf.setViewState).not.toHaveBeenCalled();

    harness.markdownLeaves.push(leaf);
    harness.setActiveLeafView(leaf);
    await harness.emit("layout-change");
    await harvest();

    expect(leaf.setViewState).toHaveBeenCalledWith({
      type: "newmind-chart",
      state: { file: file.path },
      active: true,
    });
  });

  it("备注命令不带默认热键（⇧⌘N 属于 Obsidian 新建笔记，画布改绑 ⌥⌘N）", () => {
    expect(harness.command("edit-note")?.hotkeys).toBeUndefined();
  });

  it("普通 Markdown 不被劫持；已索引 frontmatter 时连文件内容都不读", async () => {
    const file = new TFile("笔记/普通.md");
    const leaf = harness.markdownLeaf(file.path);
    harness.markdownLeaves.push(leaf);
    harness.plugin.app.metadataCache.getFileCache = () => ({ frontmatter: { tags: ["笔记"] } });
    const read = vi.spyOn(harness.plugin.app.vault, "cachedRead");

    await harness.emit("file-open", file);

    expect(leaf.setViewState).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
  });

  it("frontmatter 还没索引时最多读一次内容判定", async () => {
    const file = new TFile("笔记/未索引.md");
    const leaf = harness.markdownLeaf(file.path);
    harness.markdownLeaves.push(leaf);
    harness.files.set(file.path, "# 普通笔记\n\n没有标记");

    await harness.emit("file-open", file);

    expect(leaf.setViewState).not.toHaveBeenCalled();
  });

  it("非 Markdown 文件直接忽略", async () => {
    const file = new TFile("附件/图.png");
    const leaf = harness.markdownLeaf(file.path);
    harness.markdownLeaves.push(leaf);

    await harness.emit("file-open", file);

    expect(leaf.setViewState).not.toHaveBeenCalled();
  });

  it("没有同文件的 Markdown 叶子时不动视图", async () => {
    const file = new TFile("笔记/别的.md");
    harness.files.set(file.path, "---\nnewmind: true\n---\n");
    const other = harness.markdownLeaf("笔记/另一个.md");
    harness.markdownLeaves.push(other);

    await harness.emit("file-open", file);

    expect(other.setViewState).not.toHaveBeenCalled();
  });

  it("切换进行中重复触发不会二次切换", async () => {
    const file = new TFile("笔记/图.md");
    harness.files.set(file.path, "---\nnewmind: true\n---\n");
    const leaf = harness.markdownLeaf(file.path);
    let release: (() => void) | null = null;
    leaf.setViewStateImpl = () =>
      new Promise<void>((resolve) => {
        release = resolve;
      });
    harness.markdownLeaves.push(leaf);

    const first = harness.emit("file-open", file);
    await Promise.resolve();
    await harness.emit("file-open", file);
    await first;
    release!();
    await Promise.resolve();
    await Promise.resolve();

    expect(leaf.setViewState).toHaveBeenCalledTimes(1);
  });

  it("metadataCache 里有 frontmatter 时不额外读文件", async () => {
    const file = new TFile("笔记/图.md");
    const leaf = harness.markdownLeaf(file.path);
    harness.markdownLeaves.push(leaf);
    harness.plugin.app.metadataCache.getFileCache = () => ({ frontmatter: { newmind: true } });
    const read = vi.spyOn(harness.plugin.app.vault, "cachedRead");

    await harness.emit("file-open", file);

    expect(leaf.setViewState).toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
  });
});

describe("新建逻辑图", () => {
  it("创建带标记的模板文件并打开逻辑图视图", async () => {
    const leaf = { app: {}, setViewState: vi.fn(async () => {}) };
    harness.leaves.push(leaf as never);

    const command = harness.command("create-chart") as { callback: () => void };
    command.callback();
    await vi.waitFor(() => expect(harness.created).toHaveLength(1));

    const file = harness.created[0]!;
    expect(file.path).toBe("未命名逻辑图.md");
    expect(file.data).toContain("newmind: true");
    expect(file.data).toContain("中心主题");
    expect(leaf.setViewState).toHaveBeenCalledWith({
      type: "newmind-chart",
      state: { file: "未命名逻辑图.md" },
      active: true,
    });
  });

  it("同名文件已存在时自动改名", async () => {
    const leaf = { app: {}, setViewState: vi.fn(async () => {}) };
    harness.leaves.push(leaf as never);
    harness.files.set("未命名逻辑图.md", "占位");

    const command = harness.command("create-chart") as { callback: () => void };
    command.callback();
    await vi.waitFor(() => expect(harness.created).toHaveLength(1));

    expect(harness.created[0]!.path).toBe("未命名逻辑图 1.md");
  });
});

describe("命令的可用性判断", () => {
  it("open-as-chart 只在当前文件是 Markdown 时可用", () => {
    const command = harness.command("open-as-chart") as { checkCallback: (checking: boolean) => boolean };
    expect(command.checkCallback(true)).toBe(false);
    harness.setCurrentFile(new TFile("笔记/图.md"));
    expect(command.checkCallback(true)).toBe(true);
    harness.setCurrentFile(new TFile("附件/图.png"));
    expect(command.checkCallback(true)).toBe(false);
  });

  it("open-as-markdown 只在逻辑图视图中可用", () => {
    const command = harness.command("open-as-markdown") as { checkCallback: (checking: boolean) => boolean };
    expect(command.checkCallback(true)).toBe(false);
    // activeChartView 用 instanceof 判定，所以这里要真的挂到 NewMindView 原型上。
    const view = Object.create(NewMindViewClass.prototype) as { file: TFile; leaf: { setViewState: () => void } };
    view.file = new TFile("笔记/图.md");
    view.leaf = { setViewState: () => {} };
    harness.setActiveLeafView(view);
    expect(command.checkCallback(true)).toBe(true);
  });
});
