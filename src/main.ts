import { MarkdownView, Notice, Plugin, TFile, normalizePath, type WorkspaceLeaf } from "obsidian";
import { createDocument, createNode } from "./model/document";
import { serializeNewMindMarkdown } from "./model/file-format";
import { NewMindView, VIEW_TYPE_NEWMIND } from "./view/newmind-view";

const FRONTMATTER_MARKER = /^newmind[ \t]*:[ \t]*true[ \t]*$/m;

export default class NewMindPlugin extends Plugin {
  /** 用户显式要求看 Markdown 源码时，短暂压制自动切换，避免 layout-change 立刻把他踢回图视图。 */
  private suppressedPath: string | null = null;
  private suppressedAt = 0;
  /** 刚切过的文件：Obsidian 之后还会补发 layout-change，别再切一次。 */
  private recentSwitch: { path: string; at: number } | null = null;
  /** 同一个文件正在切换：重复 file-open 直接忽略，避免 setViewState 被调用两次。 */
  private inflight = new Set<string>();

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

    this.addCommand({
      id: "add-relationship",
      name: "添加关系线（先选起点）",
      checkCallback: (checking) => {
        const view = this.activeChartView();
        if (!view) return false;
        if (!checking) view.startRelationship();
        return true;
      },
    });

    this.addCommand({
      id: "add-boundary",
      name: "给选中主题添加外框",
      checkCallback: (checking) => {
        const view = this.activeChartView();
        if (!view) return false;
        if (!checking) view.addBoundary();
        return true;
      },
    });

    this.addCommand({
      id: "add-summary",
      name: "给选中主题的子主题添加概要",
      checkCallback: (checking) => {
        const view = this.activeChartView();
        if (!view) return false;
        if (!checking) view.addSummary();
        return true;
      },
    });

    this.addCommand({
      id: "add-callout",
      name: "给选中主题添加标注",
      checkCallback: (checking) => {
        const view = this.activeChartView();
        if (!view) return false;
        if (!checking) view.addCallout();
        return true;
      },
    });

    this.addCommand({
      id: "add-floating-topic",
      name: "添加浮动主题",
      checkCallback: (checking) => {
        const view = this.activeChartView();
        if (!view) return false;
        if (!checking) view.addFloating();
        return true;
      },
    });

    this.addCommand({
      id: "add-sheet",
      name: "新建 Sheet",
      checkCallback: (checking) => {
        const view = this.activeChartView();
        if (!view) return false;
        if (!checking) view.addSheet();
        return true;
      },
    });

    this.addCommand({
      id: "remove-sheet",
      name: "删除当前 Sheet",
      checkCallback: (checking) => {
        const view = this.activeChartView();
        if (!view) return false;
        if (!checking) view.removeActiveSheet();
        return true;
      },
    });

    this.addCommand({
      id: "add-image",
      name: "给选中主题添加本地图片",
      checkCallback: (checking) => {
        const view = this.activeChartView();
        if (!view) return false;
        if (!checking) view.addImage();
        return true;
      },
    });

    this.addCommand({
      id: "edit-link",
      name: "给选中主题设置超链接",
      checkCallback: (checking) => {
        const view = this.activeChartView();
        if (!view) return false;
        if (!checking) view.editLink();
        return true;
      },
    });

    this.addCommand({
      id: "add-attachment",
      name: "给选中主题添加附件",
      checkCallback: (checking) => {
        const view = this.activeChartView();
        if (!view) return false;
        if (!checking) view.addAttachment();
        return true;
      },
    });

    this.addCommand({
      id: "add-audio",
      name: "给选中主题添加音频",
      checkCallback: (checking) => {
        const view = this.activeChartView();
        if (!view) return false;
        if (!checking) view.addAudio();
        return true;
      },
    });

    this.addCommand({
      id: "add-equation",
      name: "给选中主题添加公式",
      checkCallback: (checking) => {
        const view = this.activeChartView();
        if (!view) return false;
        if (!checking) view.editEquation();
        return true;
      },
    });

    this.addCommand({
      id: "find-topics",
      name: "查找或替换主题",
      checkCallback: (checking) => {
        const view = this.activeChartView();
        if (!view) return false;
        if (!checking) view.openFind();
        return true;
      },
    });

    this.addCommand({
      id: "view-all-notes",
      name: "备注总览",
      checkCallback: (checking) => {
        const view = this.activeChartView();
        if (!view) return false;
        if (!checking) view.openNotesOverview();
        return true;
      },
    });

    this.addCommand({
      id: "open-outliner",
      name: "打开大纲",
      checkCallback: (checking) => {
        const view = this.activeChartView();
        if (!view) return false;
        if (!checking) view.openOutliner();
        return true;
      },
    });

    const styleCommands: Array<{ id: string; name: string; run: (view: NewMindView) => void }> = [
      { id: "copy-style", name: "复制选中主题的样式", run: (view) => view.copyStyle() },
      { id: "paste-style", name: "粘贴样式到选中主题", run: (view) => view.pasteStyle() },
      {
        id: "update-style-same-level",
        name: "更新样式到同层主题",
        run: (view) => view.updateStyle("same-level"),
      },
      {
        id: "update-style-subtree",
        name: "更新样式到子树主题",
        run: (view) => view.updateStyle("subtree"),
      },
    ];
    for (const command of styleCommands) {
      this.addCommand({
        id: command.id,
        name: command.name,
        checkCallback: (checking) => {
          const view = this.activeChartView();
          if (!view) return false;
          if (!checking) command.run(view);
          return true;
        },
      });
    }

    this.addCommand({
      id: "start-pitch",
      name: "开始演示",
      checkCallback: (checking) => {
        const view = this.activeChartView();
        if (!view) return false;
        if (!checking) view.startPitch();
        return true;
      },
    });

    this.addCommand({
      id: "toggle-zen",
      name: "切换专注模式",
      checkCallback: (checking) => {
        const view = this.activeChartView();
        if (!view) return false;
        if (!checking) view.toggleZen();
        return true;
      },
    });

    this.addCommand({
      id: "import-xmind",
      name: "导入 .xmind 文件",
      checkCallback: (checking) => {
        const view = this.activeChartView();
        if (!view) return false;
        if (!checking) view.importXMindFile();
        return true;
      },
    });

    this.addCommand({
      id: "export-xmind",
      name: "导出为 .xmind 文件",
      checkCallback: (checking) => {
        const view = this.activeChartView();
        if (!view) return false;
        if (!checking) void view.exportXMindFile();
        return true;
      },
    });

    const fileCommands: Array<{ id: string; name: string; run: (view: NewMindView) => void }> = [
      { id: "import-markdown-outline", name: "从 Markdown 大纲导入", run: (view) => view.importOutlineFile("md") },
      { id: "import-opml", name: "从 OPML 导入", run: (view) => view.importOutlineFile("opml") },
      { id: "export-markdown-outline", name: "导出 Markdown 大纲", run: (view) => void view.exportMarkdownFile() },
      { id: "export-opml", name: "导出 OPML", run: (view) => void view.exportOpmlFile() },
      { id: "export-svg", name: "导出 SVG", run: (view) => void view.exportSvgFile() },
      { id: "export-png", name: "导出 PNG", run: (view) => void view.exportPngFile() },
      { id: "print-chart", name: "打印当前导图", run: (view) => view.printChart() },
    ];
    for (const command of fileCommands) {
      this.addCommand({
        id: command.id,
        name: command.name,
        checkCallback: (checking) => {
          const view = this.activeChartView();
          if (!view) return false;
          if (!checking) command.run(view);
          return true;
        },
      });
    }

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

    // Obsidian 对「点击已经处于激活状态的 Markdown 文件」不会补发 file-open：
    // 用户看到源码视图后再点同一个文件，什么都不会发生。这里直接监听文件列表点击补一刀。
    this.registerDomEvent(document, "click", (event) => {
      const target = event.target as HTMLElement | null;
      const item = target?.closest<HTMLElement>(".nav-file-title");
      const path = item?.getAttribute("data-path");
      if (!path) return;
      const file = this.app.vault.getAbstractFileByPath(path);
      if (!(file instanceof TFile) || file.extension !== "md") return;
      window.setTimeout(() => {
        void this.handleFileOpen(file);
      }, 80);
    });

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
    if (!file || file.extension !== "md") {
      return;
    }
    if (!(await this.hasChartMarker(file))) return;
    if (this.isSuppressed(file.path)) return;
    if (this.inflight.has(file.path)) return;
    const existing = this.app.workspace
      .getLeavesOfType(VIEW_TYPE_NEWMIND)
      .find((leaf) => (leaf.view as NewMindView).file?.path === file.path);
    if (existing) {
      this.app.workspace.setActiveLeaf(existing, { focus: true });
      return;
    }
    const leaf = (await this.waitForMarkdownLeaf(file.path)) ?? this.app.workspace.activeLeaf;
    if (!leaf) return;
    await this.showChart(leaf, file);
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
    for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
      if (leaf.view instanceof MarkdownView && leaf.view.file?.path === filePath) return leaf;
    }
    return null;
  }

  private async showChart(leaf: WorkspaceLeaf, file: TFile): Promise<void> {
    if (this.inflight.has(file.path)) return;
    this.inflight.add(file.path);
    this.recentSwitch = { path: file.path, at: Date.now() };
    try {
      await leaf.setViewState({ type: VIEW_TYPE_NEWMIND, state: { file: file.path }, active: true });
    } catch {
      // 切换失败就留在源码视图，不打断用户。
    } finally {
      this.inflight.delete(file.path);
    }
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

  private isSuppressed(path: string): boolean {
    if (this.suppressedPath !== path) {
      // 已经切到别的文件：上一条压制失效。
      this.suppressedPath = null;
      return false;
    }
    // 只压制打开源码后的几秒；用户之后重新打开同一文件仍应看到图。
    if (Date.now() - this.suppressedAt > 3000) {
      this.suppressedPath = null;
      return false;
    }
    return true;
  }

  private async openAsChart(file: TFile): Promise<void> {
    const leaf = this.app.workspace.getLeaf("tab");
    await leaf.setViewState({ type: VIEW_TYPE_NEWMIND, state: { file: file.path }, active: true });
  }

  private async openAsMarkdown(view: NewMindView): Promise<void> {
    const file = view.file;
    if (!file) return;
    this.suppressedPath = file.path;
    this.suppressedAt = Date.now();
    await view.leaf.setViewState({ type: "markdown", state: { file: file.path }, active: true });
  }

  /** 幂等：只要当前活跃叶子显示的是带标记的 Markdown，就把它换成图视图。 */
  private async switchActiveLeafIfChart(): Promise<void> {
    const leaf = this.app.workspace.activeLeaf;
    const view = leaf?.view;
    if (!view || view instanceof NewMindView) return;
    const file = (view as { file?: TFile | null }).file ?? null;
    if (!file || file.extension !== "md") return;
    if (this.isSuppressed(file.path)) return;
    const recent = this.recentSwitch;
    if (recent && recent.path === file.path && Date.now() - recent.at < 2000) return;
    if (!(await this.hasChartMarker(file))) return;
    if (this.isSuppressed(file.path)) return;
    if (!leaf) return;
    await this.showChart(leaf, file);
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
