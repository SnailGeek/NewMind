import { MarkdownView, Notice, Plugin, TFile, normalizePath, type WorkspaceLeaf } from "obsidian";
import { createDocument, createNode } from "./model/document";
import { serializeNewMindMarkdown } from "./model/file-format";
import { NewMindView, VIEW_TYPE_NEWMIND } from "./view/newmind-view";
import { debugLog, initDebugLog } from "./debug-log";

const FRONTMATTER_MARKER = /^newmind[ \t]*:[ \t]*true[ \t]*$/m;

export default class NewMindPlugin extends Plugin {
  private switchingView = false;

  async onload(): Promise<void> {
    initDebugLog(this.app);
    debugLog(`plugin onload, version ${this.manifest.version}`);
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
        const view = this.app.workspace.getActiveViewOfType(NewMindView);
        if (!view) return false;
        if (!checking) void this.openAsMarkdown(view);
        return true;
      },
    });

    this.addCommand({
      id: "edit-note",
      name: "编辑选中主题的备注",
      checkCallback: (checking) => {
        const view = this.app.workspace.getActiveViewOfType(NewMindView);
        if (!view) return false;
        if (!checking) view.openNote();
        return true;
      },
    });

    this.addCommand({
      id: "toggle-collapse",
      name: "折叠 / 展开选中主题",
      checkCallback: (checking) => {
        const view = this.app.workspace.getActiveViewOfType(NewMindView);
        if (!view) return false;
        if (!checking) view.runCommand({ type: "toggle-collapse" });
        return true;
      },
    });

    this.addCommand({
      id: "insert-parent",
      name: "插入父主题",
      checkCallback: (checking) => {
        const view = this.app.workspace.getActiveViewOfType(NewMindView);
        if (!view) return false;
        if (!checking) view.runCommand({ type: "insert-parent" });
        return true;
      },
    });

    this.registerEvent(
      this.app.workspace.on("file-open", (file) => {
        void this.handleFileOpen(file);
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

  private async handleFileOpen(file: TFile | null): Promise<void> {
    if (!file) {
      debugLog("file-open: null");
      return;
    }
    if (file.extension !== "md") {
      debugLog(`file-open: skip non-md ${file.path}`);
      return;
    }
    if (this.switchingView) {
      debugLog(`file-open: skip (switching) ${file.path}`);
      return;
    }
    const leaves = this.app.workspace
      .getLeavesOfType("markdown")
      .map((leaf) => (leaf.view instanceof MarkdownView ? leaf.view.file?.path ?? "?" : leaf.view.getViewType()));
    const leaf = this.findMarkdownLeaf(file.path);
    debugLog(`file-open: ${file.path} markdownLeaves=[${leaves.join(", ")}] leafFound=${leaf !== null}`);
    // 先占位再 await：否则两次快速 file-open 会同时通过守卫、各切一次视图。
    this.switchingView = true;
    try {
      const marked = await this.hasChartMarker(file);
      debugLog(`file-open: marker=${marked} ${file.path}`);
      if (!marked) return;
      if (!leaf) return;
      await leaf.setViewState({ type: VIEW_TYPE_NEWMIND, state: { file: file.path }, active: true });
      debugLog(`file-open: switched ${file.path}`);
    } catch (error) {
      debugLog(`file-open: error ${file.path} ${String(error)}`);
    } finally {
      this.switchingView = false;
    }
  }

  private findMarkdownLeaf(filePath: string): WorkspaceLeaf | null {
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
    await view.leaf.setViewState({ type: "markdown", state: { file: file.path }, active: true });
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
