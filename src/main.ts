import { MarkdownView, Notice, Plugin, TFile, normalizePath, type WorkspaceLeaf } from "obsidian";
import { createDocument, createNode } from "./model/document";
import { serializeNewMindMarkdown } from "./model/file-format";
import { NewMindView, VIEW_TYPE_NEWMIND } from "./view/newmind-view";

const FRONTMATTER_MARKER = /^newmind[ \t]*:[ \t]*true[ \t]*$/m;

export default class NewMindPlugin extends Plugin {
  private switchingView = false;
  /** 用户显式要求看 Markdown 源码时，别让自动切换把他踢回图视图。 */
  private suppressedPath: string | null = null;
  /** 刚切过的文件：Obsidian 之后还会补发 layout-change，别再切一次，否则会多开一个标签页。 */
  private recentSwitch: { path: string; at: number } | null = null;
  /** 正在切换时又来了 layout-change：等这次切完再补扫一次，别把请求丢掉。 */
  private pendingRescan = false;

  async onload(): Promise<void> {
    this.registerView(VIEW_TYPE_NEWMIND, (leaf) => new NewMindView(leaf));

    this.addRibbonIcon("git-fork", "新建 NewMind 逻辑图", () => {
      void this.createChart();
    });

    this.addCommand({
      id: "create-chart",
      name: "新建逻辑图",
      callback: () => {
        void this.createChart();
      },
    });

    this.addCommand({
      id: "open-as-chart",
      name: "以逻辑图视图打开当前文件",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (!file || file.extension !== "md") return false;
        if (!checking) void this.openAsChart(file);
        return true;
      },
    });

    this.addCommand({
      id: "open-as-markdown",
      name: "以 Markdown 源码打开当前文件",
      checkCallback: (checking) => {
        const view = this.activeChartView();
        if (!view) return false;
        if (!checking) void this.openAsMarkdown(view);
        return true;
      },
    });

    this.addCommand({
      id: "edit-note",
      name: "编辑选中主题的备注",
      // ⇧⌘N 被 Obsidian 的「新建笔记」占了，而且它在更早的捕获阶段就执行完，抢不回来。
      // 画布上的备注改绑 ⌥⌘N（见 NewMindView.onWindowKeydown）；命令本身不设默认键，用户可自行分配。
      checkCallback: (checking) => {
        const view = this.activeChartView();
        if (!view) return false;
        if (!checking) {
          view.openNote();
        }
        return true;
      },
    });

    this.addCommand({
      id: "toggle-collapse",
      name: "折叠 / 展开选中主题",
      checkCallback: (checking) => {
        const view = this.activeChartView();
        if (!view) return false;
        if (!checking) {
          view.runCommand({ type: "toggle-collapse" });
        }
        return true;
      },
    });

    this.addCommand({
      id: "insert-parent",
      name: "插入父主题",
      checkCallback: (checking) => {
        const view = this.activeChartView();
        if (!view) return false;
        if (!checking) {
          view.runCommand({ type: "insert-parent" });
        }
        return true;
      },
    });

    this.registerEvent(
      this.app.workspace.on("file-open", (file) => {
        void this.handleFileOpen(file);
      }),
    );

    // 新标签页的视图是延迟创建的：file-open 到达时叶子可能还是空的/旧的，
    // 布局真正换好之后不会再发 file-open，所以这里再补一刀。
    this.registerEvent(
      this.app.workspace.on("layout-change", () => {
        void this.switchActiveLeafIfChart();
      }),
    );
    this.registerEvent(
      this.app.workspace.on("active-leaf-change", () => {
        void this.switchActiveLeafIfChart();
      }),
    );

    this.registerEvent(
      this.app.workspace.on("file-menu", (menu, file) => {
        if (!(file instanceof TFile) || file.extension !== "md") return;
        menu.addItem((item) =>
          item
            .setTitle("以 NewMind 逻辑图打开")
            .setIcon("git-fork")
            .onClick(() => {
              void this.openAsChart(file);
            }),
        );
      }),
    );

    this.app.workspace.onLayoutReady(() => {
      void this.handleFileOpen(this.app.workspace.getActiveFile());
    });
  }

  onunload(): void {
    this.app.workspace.detachLeavesOfType(VIEW_TYPE_NEWMIND);
  }

  /** 命令只对真正活跃的逻辑图视图生效；getActiveViewOfType 会命中已经看不到的旧视图。 */
  private activeChartView(): NewMindView | null {
    const view = this.app.workspace.activeLeaf?.view;
    return view instanceof NewMindView ? view : null;
  }

  private async handleFileOpen(file: TFile | null): Promise<void> {
    if (!file) {
      return;
    }
    if (file.extension !== "md") {
      return;
    }
    if (this.switchingView) {
      return;
    }
    // 先占位再 await：否则两次快速 file-open 会同时通过守卫、各切一次视图。
    this.switchingView = true;
    try {
      const marked = await this.hasChartMarker(file);
      if (!marked) return;
      if (file.path === this.suppressedPath) return;
      const leaf = await this.waitForMarkdownLeaf(file.path);
      if (!leaf) {
        // 叶子还没建出来：先让「活跃叶子」这条路径兜底，布局变了会再触发一次。
        this.switchingView = false;
        await this.switchActiveLeafIfChart();
        return;
      }
      this.recentSwitch = { path: file.path, at: Date.now() };
      await leaf.setViewState({ type: VIEW_TYPE_NEWMIND, state: { file: file.path }, active: true });
    } catch {
      // 切换失败就留在源码视图，不打断用户。
    } finally {
      this.switchingView = false;
      if (this.pendingRescan) {
        this.pendingRescan = false;
        void this.switchActiveLeafIfChart();
      }
    }
  }

  /** 打开文件时 Markdown 叶子往往还没创建，file-open 只给路径；等它出现再切视图。 */
  private async waitForMarkdownLeaf(filePath: string): Promise<WorkspaceLeaf | null> {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const leaf = this.findMarkdownLeaf(filePath);
      if (leaf) return leaf;
      await new Promise<void>((resolve) => {
        window.setTimeout(resolve, 60);
      });
    }
    return this.findMarkdownLeaf(filePath);
  }

  private findMarkdownLeaf(filePath: string): WorkspaceLeaf | null {
    const active = this.app.workspace.activeLeaf;
    if (active && active.view instanceof MarkdownView && active.view.file?.path === filePath) return active;
    const leaves = this.app.workspace.getLeavesOfType("markdown");
    const recent = this.app.workspace.getMostRecentLeaf();
    if (recent && leaves.includes(recent) && recent.view instanceof MarkdownView) {
      if (recent.view.file?.path === filePath) return recent;
    }
    for (const leaf of leaves) {
      if (leaf.view instanceof MarkdownView && leaf.view.file?.path === filePath) return leaf;
    }
    return null;
  }

  private async hasChartMarker(file: TFile): Promise<boolean> {
    const cached = this.app.metadataCache.getFileCache(file)?.frontmatter;
    // frontmatter 已被索引时直接信任：这样普通笔记打开时不需要读文件内容。
    if (cached !== undefined) return cached["newmind"] === true;
    try {
      const text = await this.app.vault.cachedRead(file);
      const frontmatter = text.split("---")[1];
      return frontmatter !== undefined && FRONTMATTER_MARKER.test(frontmatter);
    } catch {
      return false;
    }
  }

  private async openAsChart(file: TFile): Promise<void> {
    const leaf = this.app.workspace.getLeaf("tab");
    await leaf.setViewState({ type: VIEW_TYPE_NEWMIND, state: { file: file.path }, active: true });
  }

  private async openAsMarkdown(view: NewMindView): Promise<void> {
    const file = view.file;
    if (!file) return;
    this.suppressedPath = file.path;
    await view.leaf.setViewState({ type: "markdown", state: { file: file.path }, active: true });
  }

  /** 幂等：只要当前活跃叶子显示的是带标记的 Markdown，就把它换成图视图。 */
  private async switchActiveLeafIfChart(): Promise<void> {
    if (this.switchingView) {
      this.pendingRescan = true;
      return;
    }
    const leaf = this.app.workspace.activeLeaf;
    const view = leaf?.view;
    if (!view || view instanceof NewMindView) return;
    const file = (view as { file?: TFile | null }).file ?? null;
    if (!file || file.extension !== "md") return;
    if (this.suppressedPath === file.path) return;
    const recent = this.recentSwitch;
    if (recent && recent.path === file.path && Date.now() - recent.at < 2000) return;
    // 先占位再 await：判定标记要读文件，这期间来的 layout-change 排队等这次切完。
    this.switchingView = true;
    try {
      if (!(await this.hasChartMarker(file))) return;
      if (this.suppressedPath === file.path) return;
      this.recentSwitch = { path: file.path, at: Date.now() };
      await leaf!.setViewState({ type: VIEW_TYPE_NEWMIND, state: { file: file.path }, active: true });
    } catch {
      // 切换失败就留在源码视图。
    } finally {
      this.switchingView = false;
      if (this.pendingRescan) {
        this.pendingRescan = false;
        void this.switchActiveLeafIfChart();
      }
    }
  }

  private async createChart(): Promise<void> {
    const document = createDocument("中心主题");
    document.root.children = [createNode("分支主题"), createNode("分支主题"), createNode("分支主题")];
    const markdown = serializeNewMindMarkdown(document);

    const folder = this.app.workspace.getActiveFile()?.parent?.path ?? "";
    let file: TFile | null = null;
    for (let index = 0; index < 50 && file === null; index += 1) {
      const name = index === 0 ? "未命名逻辑图.md" : `未命名逻辑图 ${index}.md`;
      const path = normalizePath(folder === "" || folder === "/" ? name : `${folder}/${name}`);
      if (this.app.vault.getAbstractFileByPath(path) !== null) continue;
      try {
        file = await this.app.vault.create(path, markdown);
      } catch (error) {
        if (index === 49) {
          new Notice(`NewMind 无法创建文件：${error instanceof Error ? error.message : String(error)}`);
        }
      }
    }
    if (!file) {
      new Notice("NewMind 无法创建文件：找不到可用的文件名。");
      return;
    }
    await (this.app.workspace.getLeaf("tab")).setViewState({
      type: VIEW_TYPE_NEWMIND,
      state: { file: file.path },
      active: true,
    });
  }
}
