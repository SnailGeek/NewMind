import { Menu, Notice, Platform, TextFileView, setIcon, type TFile, type WorkspaceLeaf } from "obsidian";
import {
  ChartStore,
  type ChartCommand,
  type ChartCommandResult,
  type NavigationDirection,
  type TopicPatch,
} from "../model/chart-store";
import {
  NewMindFormatError,
  activeCompact,
  activeSheet,
  activeStructure,
  normalizeNewlines,
  type NewMindDocument,
  type NewMindNode,
  type NumberingPattern,
  type StructureType,
  type TopicStyle,
} from "../model/document";
import { toggleMark, type RichTextMark } from "../model/rich-text";
import {
  THEME_SKELETONS,
  resolveTheme,
} from "../model/themes";
import { MARKERS, MARKER_GROUPS } from "../model/markers";
import { parseNewMindMarkdown, parseNewMindMarkdownDetailed, serializeNewMindMarkdown } from "../model/file-format";
import { buildScene, relationshipCurve, type ChartScene } from "../render/scene";
import { paintScene } from "../render/svg-painter";
import {
  CANVAS_COLOR,
  createTextMeasurer,
  hitTestLayoutNode,
  layoutChart,
  type ChartLayout,
  type LayoutNode,
  type MeasureText,
} from "../layout/layout-chart";
import {
  DEFAULT_BORDER_WIDTH,
  isEditableBorderWidth,
  isOpaqueHexColor,
  isSupportedTopicAlign,
  isSupportedTopicShape,
  normalizeOpaqueHexColor,
  type TopicAlign,
  type TopicShape,
} from "../model/topic-style";
import { buildDocumentIndex, resolveDropTarget, type DocumentIndex, type DropTarget } from "../layout/drop-target";
import {
  draggedBounds,
  dropIndicator,
  floatingSlot,
  indicatorKey,
  type DropIndicator,
  type DropRect,
  type DropGeometryOptions,
} from "../layout/drop-geometry";
import { buildDragPreview } from "../model/drag-preview";
import { NoteModal } from "./note-modal";
import { NotesOverviewModal } from "./notes-overview-modal";
import { OutlinerModal } from "./outliner-modal";
import { PitchModal } from "./pitch-modal";
import { TextPromptModal } from "./media-modal";
import { XMindFileModal } from "./xmind-file-modal";
import { presentInteropResult, type InteropResultKind } from "./interop-result-modal";
import { exportXMind, importXMind } from "../model/xmind";
import { documentToMarkdown, documentToOpml, markdownToDocument, opmlToDocument } from "../model/outline-formats";
import { chartToSvg, svgToPng } from "../render/svg-export";
import {
  detectPlatform,
  matchShortcut,
  shortcutLabel,
  type PlatformId,
  type ShortcutId,
} from "./keymap";

export const VIEW_TYPE_NEWMIND = "newmind-chart";

type Viewport = { scale: number; x: number; y: number };

const MIN_SCALE = 0.2;
const MAX_SCALE = 3;
const FIT_PADDING = 72;
const PAN_STEP = 80;

function findParent(node: NewMindNode, id: string): { parent: NewMindNode; index: number } | null {
  const index = node.children.findIndex((child) => child.id === id);
  if (index >= 0) return { parent: node, index };
  for (const child of node.children) {
    const found = findParent(child, id);
    if (found) return found;
  }
  return null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function findNode(node: NewMindNode, id: string): NewMindNode | null {
  if (node.id === id) return node;
  for (const child of node.children) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

function describeFormatError(error: unknown): { message: string; detail: string } {
  if (error instanceof NewMindFormatError) {
    return {
      message: error.message,
      detail: error.code === "UNSUPPORTED_VERSION" ? "这张图由更新版本的 NewMind 保存。" : "文件内容不是有效的 NewMind 逻辑图。",
    };
  }
  return {
    message: error instanceof Error ? error.message : String(error),
    detail: "读取文件时发生未知错误。",
  };
}

export class NewMindView extends TextFileView {
  private store: ChartStore | null = null;
  private layout: ChartLayout | null = null;
  private baseline = "";
  /** 最近一次读到/写下的磁盘原文，用于判断文件是否被外部改动。 */
  private diskText = "";
  /** 当前文件来自 v1；第一次真正写盘前需要先留 .bak。 */
  private legacyBackupPending = false;
  private error: { message: string; detail: string } | null = null;
  private conflictDiskText: string | null = null;
  private viewport: Viewport = { scale: 1, x: 0, y: 0 };
  private hoveredId: string | null = null;
  private editingId: string | null = null;
  private relationshipSourceId: string | null = null;
  private selectedRelationshipId: string | null = null;
  private relationshipHandleDrag: { pointerId: number; relationshipId: string; index: number } | null = null;
  private readonly selectedIds = new Set<string>();
  private dragState:
    | { pointerId: number; id: string; startX: number; startY: number; moved: boolean }
    | null = null;
  private dragGrabX = 0.5;
  private dragGrabY = 0.5;
  /** 当前落点（松手即生效）；在指针暂停/抬起时据此提交。 */
  private dropTarget: DropTarget | null = null;
  /** 拖动中要画的指示器（胶囊/槽框/虚线框），落点不变就不重画。 */
  private dragIndicator: DropIndicator | null = null;
  /** 拖拽开始时的布局与文档快照：落点解析始终基于它，拖动中布局不变。 */
  private dragBaseLayout: ChartLayout | null = null;
  private dragBaseDocument: NewMindDocument | null = null;
  private dragBaseIndex: DocumentIndex | null = null;
  private dragIds: string[] = [];
  /** 拖到画布边缘时自动平移视口：rAF 循环与最后一次指针位置。 */
  private dragScrollFrame = 0;
  private dragScrollPointer: { x: number; y: number } | null = null;
  /** 跟手卡：DOM 元素，拖动中只改 transform，不进 SVG 场景。 */
  private dragCardEl: HTMLDivElement | null = null;
  /** 最近一次拖拽指针位置：外部重绘后用来把跟手卡补回原位。 */
  private dragClient: { x: number; y: number } | null = null;
  private marqueeState:
    | { pointerId: number; startX: number; startY: number; currentX: number; currentY: number }
    | null = null;
  private clipboard: NewMindNode[] = [];
  private findBarEl: HTMLElement | null = null;
  private zenMode = false;
  private findInputEl: HTMLInputElement | null = null;
  private replaceInputEl: HTMLInputElement | null = null;
  private findCountEl: HTMLElement | null = null;
  private findFilterEl: HTMLInputElement | null = null;
  private findMatches: string[] = [];
  private findIndex = -1;
  private needsInitialFit = false;
  private sheetBarEl: HTMLElement | null = null;

  private readonly measureText: MeasureText;
  private readonly platform: PlatformId;
  private rootEl: HTMLElement | null = null;
  private svgEl: SVGSVGElement | null = null;
  private canvasEl: HTMLElement | null = null;
  private editorEl: HTMLTextAreaElement | null = null;
  private formatBarEl: HTMLElement | null = null;
  private inspectorEl: HTMLElement | null = null;
  private labelsInputEl: HTMLInputElement | null = null;
  private todoInputEl: HTMLInputElement | null = null;
  private numberingSelectEl: HTMLSelectElement | null = null;
  private structureSelectEl: HTMLSelectElement | null = null;
  private compactInputEl: HTMLInputElement | null = null;
  private skeletonSelectEl: HTMLSelectElement | null = null;
  private fontFamilySelectEl: HTMLSelectElement | null = null;
  private fontSizeInputEl: HTMLInputElement | null = null;
  private lineWidthInputEl: HTMLInputElement | null = null;
  private styleSectionEl: HTMLElement | null = null;
  private styleColorInputs = new Map<"fill" | "textColor" | "borderColor", HTMLInputElement>();
  private styleColorStates = new Map<"fill" | "textColor" | "borderColor", HTMLElement>();
  private styleColorResetButtons = new Map<"fill" | "textColor" | "borderColor", HTMLButtonElement>();
  private styleColorPinButtons = new Map<"fill" | "textColor" | "borderColor", HTMLButtonElement>();
  private styleBorderWidthInputEl: HTMLInputElement | null = null;
  private styleBorderWidthStateEl: HTMLElement | null = null;
  private styleBorderWidthResetEl: HTMLButtonElement | null = null;
  private styleShapeButtons = new Map<TopicShape, HTMLButtonElement>();
  private styleShapeStateEl: HTMLElement | null = null;
  private styleShapeResetEl: HTMLButtonElement | null = null;
  private styleClearButtonEl: HTMLButtonElement | null = null;
  private alignButtons = new Map<TopicAlign, HTMLButtonElement>();
  private alignResetButtonEl: HTMLButtonElement | null = null;
  private markerButtons = new Map<string, HTMLButtonElement>();
  private zoomLabelEl: HTMLElement | null = null;
  private statusEl: HTMLElement | null = null;
  private bannerEl: HTMLElement | null = null;
  private bannerTextEl: HTMLElement | null = null;
  private errorEl: HTMLElement | null = null;
  private errorMessageEl: HTMLElement | null = null;
  private errorDetailEl: HTMLElement | null = null;
  private undoButton: HTMLButtonElement | null = null;
  private redoButton: HTMLButtonElement | null = null;
  private noteButton: HTMLButtonElement | null = null;

  private panState: { pointerId: number; startX: number; startY: number; originX: number; originY: number } | null =
    null;
  private hoverFrame = 0;
  private composing = false;

  constructor(
    leaf: WorkspaceLeaf,
    measureText: MeasureText = createTextMeasurer(),
    platform: PlatformId = detectPlatform(Platform),
  ) {
    super(leaf);
    this.measureText = measureText;
    this.platform = platform;
  }

  getViewType(): string {
    return VIEW_TYPE_NEWMIND;
  }

  getDisplayText(): string {
    return this.file?.basename ?? "NewMind 逻辑图";
  }

  getIcon(): string {
    return "git-fork";
  }

  protected async onOpen(): Promise<void> {
    this.contentEl.empty();
    this.contentEl.addClass("newmind-view-content");
    const root = this.contentEl.createDiv({ cls: "newmind-root" });
    this.rootEl = root;
    root.style.background = CANVAS_COLOR;

    const toolbar = root.createDiv({ cls: "newmind-toolbar" });
    const addTool = (icon: string, label: string, onClick: () => void): HTMLButtonElement => {
      const button = toolbar.createEl("button", {
        cls: "newmind-tool",
        attr: { type: "button", title: label, "aria-label": label },
      });
      button.tabIndex = -1;
      setIcon(button, icon);
      this.registerDomEvent(button, "click", (event) => {
        event.preventDefault();
        button.blur();
        onClick();
        this.focusCanvas();
      });
      return button;
    };

    const hint = (id: ShortcutId): string => shortcutLabel(id, this.platform);
    this.undoButton = addTool("undo-2", `撤销（${hint("undo")}）`, () => this.undo());
    this.redoButton = addTool("redo-2", `重做（${hint("redo")}）`, () => this.redo());
    addTool("zoom-out", `缩小（${hint("zoom-out")}）`, () => this.zoomBy(0.9));
    this.zoomLabelEl = toolbar.createSpan({ cls: "newmind-zoom-label", text: "100%" });
    addTool("zoom-in", `放大（${hint("zoom-in")}）`, () => this.zoomBy(1.1));
    addTool("maximize", `适应画布（${hint("fit")}）`, () => this.fit());
    addTool("crosshair", `回到中心主题（${hint("center-root")}）`, () => this.centerRoot());
    this.noteButton = addTool("sticky-note", `编辑备注（${hint("open-note")}）`, () => this.openNote());
    addTool("download", "导入 .xmind", () => void this.importXMindFile());
    addTool("upload", "导出 .xmind", () => void this.exportXMindFile());

    this.statusEl = toolbar.createSpan({ cls: "newmind-status" });

    const sheetBar = root.createDiv({ cls: "newmind-sheet-bar" });
    this.sheetBarEl = sheetBar;

    const canvas = root.createDiv({ cls: "newmind-canvas-wrap" });
    this.canvasEl = canvas;
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "application");
    canvas.setAttribute(
      "aria-label",
      `NewMind 逻辑图画布。Tab 新建子节点，回车新建同级节点，${shortcutLabel("toggle-collapse", this.platform)} 折叠分支，${shortcutLabel("undo", this.platform)} 撤销。`,
    );

    const svg = canvas.createSvg("svg", { cls: "newmind-svg", attr: { "aria-hidden": "true" } });
    this.svgEl = svg;

    const editor = canvas.createEl("textarea", {
      cls: "newmind-node-editor",
      attr: { "aria-label": "编辑节点文本", rows: "1", spellcheck: "false" },
    });
    editor.hidden = true;
    this.editorEl = editor;

    const formatBar = canvas.createDiv({ cls: "newmind-format-bar" });
    formatBar.hidden = true;
    this.formatBarEl = formatBar;
    this.registerDomEvent(formatBar, "mousedown", (event) => event.preventDefault());
    this.registerDomEvent(formatBar, "pointerdown", (event) => event.stopPropagation());
    const addFormat = (label: string, title: string, onClick: () => void): HTMLButtonElement => {
      const button = formatBar.createEl("button", {
        cls: "newmind-format-button",
        text: label,
        attr: { type: "button", title, "aria-label": title },
      });
      button.tabIndex = -1;
      this.registerDomEvent(button, "click", (event) => {
        event.preventDefault();
        onClick();
      });
      return button;
    };
    addFormat("B", "粗体（Ctrl/Cmd+B）", () => this.applyRichMark({ bold: true }));
    addFormat("I", "斜体（Ctrl/Cmd+I）", () => this.applyRichMark({ italic: true }));
    addFormat("U", "下划线（Ctrl/Cmd+U）", () => this.applyRichMark({ underline: true }));
    addFormat("S", "删除线", () => this.applyRichMark({ strike: true }));
    for (const [color, name] of [
      ["#FFFFFF", "白色"],
      ["#F22916", "红色"],
      ["#F2B804", "黄色"],
      ["#233ED9", "蓝色"],
      ["#2E9E5B", "绿色"],
    ] as const) {
      const swatch = addFormat("", `文字颜色：${name}`, () => this.applyRichMark({ color }));
      swatch.style.background = color;
      swatch.addClass("newmind-format-swatch");
    }
    addFormat("默认色", "恢复默认文字颜色", () => this.applyRichMark({ color: undefined }));
    for (const [align, label, title] of [
      ["left", "左", "左对齐"],
      ["center", "中", "居中"],
      ["right", "右", "右对齐"],
    ] as const) {
      const button = addFormat(label, title, () => this.applyAlign(align));
      button.tabIndex = 0;
      button.dataset.align = align;
      this.alignButtons.set(align, button);
    }
    const alignReset = addFormat("默认", "恢复默认对齐（居中）", () => this.resetAlign());
    alignReset.tabIndex = 0;
    alignReset.dataset.alignReset = "";
    this.alignResetButtonEl = alignReset;

    this.buildInspector(canvas);
    this.buildFindBar(canvas);

    this.buildBanner(root);
    this.buildErrorPanel(root);

    this.registerDomEvent(canvas, "pointerdown", (event) => this.onPointerDown(event));
    this.registerDomEvent(canvas, "pointermove", (event) => this.onPointerMove(event));
    this.registerDomEvent(canvas, "pointerup", (event) => this.onPointerUp(event));
    this.registerDomEvent(canvas, "pointercancel", () => {
      this.dragState = null;
      this.marqueeState = null;
      this.stopDragAutoscroll();
      this.clearDragPreview();
      this.hideDragCard();
      this.endPan();
      this.render();
    });
    this.registerDomEvent(canvas, "dblclick", (event) => this.onDoubleClick(event));
    this.registerDomEvent(canvas, "contextmenu", (event) => this.onContextMenu(event));
    this.registerDomEvent(
      canvas,
      "wheel",
      (event) => this.onWheel(event),
      { passive: false },
    );
    this.registerDomEvent(canvas, "lostpointercapture", () => this.endPan());

    this.registerDomEvent(editor, "keydown", (event) => this.onEditorKeydown(event));
    this.registerDomEvent(editor, "input", () => {
      const node = this.editingId ? this.layout?.nodeById.get(this.editingId) : null;
      if (node) this.applyEditorMetrics(node);
    });
    this.registerDomEvent(editor, "compositionstart", () => {
      this.composing = true;
    });
    this.registerDomEvent(editor, "compositionend", () => {
      this.composing = false;
    });
    // 捕获阶段监听：Obsidian 的全局快捷键处理跑在 document 的冒泡阶段，
    // 冒泡阶段注册会被它抢先（⌘/、⌘Enter、⇧⌘N 在真机里就是这样失效的）。
    this.registerDomEvent(window, "keydown", (event) => this.onWindowKeydown(event), { capture: true });

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(() => {
        if (!this.store) return;
        this.render();
      });
      observer.observe(canvas);
      this.register(() => observer.disconnect());
    }

    this.render();
  }

  protected async onClose(): Promise<void> {
    this.hideDragCard();
    this.rootEl?.remove();
    this.rootEl = null;
    this.svgEl = null;
    this.canvasEl = null;
    this.editorEl = null;
  }

  clear(): void {
    this.hideDragCard();
    this.store = null;
    this.layout = null;
    this.error = null;
    this.conflictDiskText = null;
    this.baseline = "";
    this.diskText = "";
    this.editingId = null;
    this.hoveredId = null;
    this.viewport = { scale: 1, x: 0, y: 0 };
    this.svgEl?.replaceChildren();
    this.setEditorVisible(false);
    if (this.formatBarEl) this.formatBarEl.hidden = true;
    if (this.inspectorEl) this.inspectorEl.hidden = true;
    this.showBanner(null);
    this.showError(null);
    this.updateStatus();
  }

  getViewData(): string {
    if (!this.store) return this.data ?? "";
    return serializeNewMindMarkdown(this.store.getState().document);
  }

  setViewData(data: string, clear: boolean): void {
    this.data = data;
    if (clear) {
      this.store = null;
      this.layout = null;
      this.error = null;
      this.conflictDiskText = null;
      this.editingId = null;
      this.viewport = { scale: 1, x: 0, y: 0 };
      this.showBanner(null);
      this.showError(null);
    }

    if (this.store) {
      const current = serializeNewMindMarkdown(this.store.getState().document);
      const sameAsDisk = this.sameDocument(data, current);
      if (sameAsDisk) {
        this.baseline = current;
        this.diskText = data;
        this.updateStatus();
        return;
      }
      const dirty = current !== this.baseline;
      if (dirty) {
        this.conflictDiskText = data;
        this.showBanner("文件已在外部修改。你的编辑仍保留在画布上，请选择如何处理。");
        this.updateStatus();
        return;
      }
    }

    try {
      const parsed = parseNewMindMarkdownDetailed(data);
      const document = parsed.document;
      const firstLoad = this.store === null;
      this.store = new ChartStore(document, undefined);
      this.legacyBackupPending = parsed.sourceVersion === 1;
      this.store.subscribe(() => {
        this.render();
        this.requestSave();
      });
      this.baseline = serializeNewMindMarkdown(document);
      this.diskText = data;
      this.error = null;
      this.conflictDiskText = null;
      this.showError(null);
      this.showBanner(null);
      if (firstLoad || clear) this.needsInitialFit = true;
      this.render();
    } catch (error) {
      this.store = null;
      this.layout = null;
      this.legacyBackupPending = false;
      this.baseline = data;
      this.diskText = data;
      this.error = describeFormatError(error);
      this.showError(this.error);
      this.render();
    }
  }

  async save(clear = false): Promise<void> {
    const file = this.file;
    const store = this.store;
    if (!file || !store) return;

    const payload = serializeNewMindMarkdown(store.getState().document);
    if (payload === this.baseline) {
      if (clear) this.clear();
      return;
    }
    if (this.conflictDiskText !== null) {
      if (clear) this.clear();
      return;
    }

    if (this.legacyBackupPending && !(await this.ensureLegacyBackup(file.path))) {
      if (clear) this.clear();
      return;
    }

    let conflicted = false;
    try {
      await this.app.vault.process(file, (diskText) => {
        // 磁盘必须仍逐字等于我们最近一次读到/写下的原文，否则视为外部修改。
        // 只比语义会漏掉用户在 JSON 块外追加的文字，那种情况下覆盖就是静默丢数据。
        if (diskText === this.diskText) return payload;
        conflicted = true;
        return diskText;
      });
    } catch (error) {
      new Notice(`NewMind 保存失败：${error instanceof Error ? error.message : String(error)}`);
      if (clear) this.clear();
      return;
    }

    if (conflicted) {
      this.conflictDiskText = await this.app.vault.read(file).catch(() => "");
      this.showBanner("文件已在磁盘上被修改，本次没有覆盖。你的编辑仍保留在画布上。");
      this.updateStatus();
      if (clear) this.clear();
      return;
    }

    this.baseline = payload;
    this.diskText = payload;
    this.data = payload;
    if (this.legacyBackupPending) {
      this.legacyBackupPending = false;
      new Notice(`NewMind 已把这张 v1 图升级为 v2，原文件备份为 ${file.path}.bak`);
    }
    this.updateStatus();
    if (clear) this.clear();
  }

  private async ensureLegacyBackup(path: string): Promise<boolean> {
    const backupPath = `${path}.bak`;
    try {
      // 已经存在就不覆盖：它可能保存着更早的 v1 原文。
      if (!(await this.app.vault.adapter.exists(backupPath))) {
        await this.app.vault.adapter.write(backupPath, this.diskText);
      }
      return true;
    } catch (error) {
      new Notice(`NewMind 无法创建 v1 备份（${backupPath}）：${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  }

  private sameDocument(diskText: string, canonical: string): boolean {
    try {
      return serializeNewMindMarkdown(parseNewMindMarkdown(diskText)) === canonical;
    } catch {
      return false;
    }
  }

  private currentDocument(): NewMindDocument | null {
    return this.store?.getState().document ?? null;
  }

  private buildBanner(root: HTMLElement): void {
    const banner = root.createDiv({ cls: "newmind-banner", attr: { role: "alert" } });
    banner.hidden = true;
    this.bannerEl = banner;
    this.bannerTextEl = banner.createSpan({ cls: "newmind-banner-text" });
    const actions = banner.createDiv({ cls: "newmind-banner-actions" });
    const reload = actions.createEl("button", { text: "载入磁盘版本", cls: "newmind-banner-button" });
    const overwrite = actions.createEl("button", { text: "用我的版本覆盖", cls: "newmind-banner-button mod-warning" });
    const dismiss = actions.createEl("button", { text: "稍后处理", cls: "newmind-banner-button" });
    this.registerDomEvent(reload, "click", () => void this.reloadFromDisk());
    this.registerDomEvent(overwrite, "click", () => void this.overwriteDisk());
    this.registerDomEvent(dismiss, "click", () => {
      banner.hidden = true;
    });
  }

  private buildErrorPanel(root: HTMLElement): void {
    const panel = root.createDiv({ cls: "newmind-error", attr: { role: "alert" } });
    panel.hidden = true;
    this.errorEl = panel;
    panel.createEl("h3", { text: "无法打开这张逻辑图" });
    this.errorMessageEl = panel.createEl("p", { cls: "newmind-error-message" });
    this.errorDetailEl = panel.createEl("p", { cls: "newmind-error-detail" });
    panel.createEl("p", {
      cls: "newmind-error-hint",
      text: "为防止覆盖数据，这个视图不会保存。可以在 Markdown 源视图里修复文件，或重新载入。",
    });
    const actions = panel.createDiv({ cls: "newmind-error-actions" });
    const reload = actions.createEl("button", { text: "重新载入" });
    const source = actions.createEl("button", { text: "以 Markdown 源打开" });
    this.registerDomEvent(reload, "click", () => void this.reloadFromDisk());
    this.registerDomEvent(source, "click", () => void this.openAsMarkdown());
  }

  private showBanner(message: string | null): void {
    if (!this.bannerEl) return;
    if (message === null) {
      this.bannerEl.hidden = true;
      return;
    }
    if (this.bannerTextEl) this.bannerTextEl.textContent = message;
    this.bannerEl.hidden = false;
  }

  private showError(error: { message: string; detail: string } | null): void {
    if (!this.errorEl) return;
    if (!error) {
      this.errorEl.hidden = true;
      return;
    }
    if (this.errorMessageEl) this.errorMessageEl.textContent = error.message;
    if (this.errorDetailEl) this.errorDetailEl.textContent = error.detail;
    this.errorEl.hidden = false;
  }

  private async reloadFromDisk(): Promise<void> {
    const file = this.file;
    if (!file) return;
    try {
      const text = await this.app.vault.read(file);
      this.data = text;
      this.store = null;
      this.conflictDiskText = null;
      this.showBanner(null);
      this.setViewData(text, false);
      this.updateStatus();
    } catch (error) {
      new Notice(`NewMind 重新载入失败：${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async overwriteDisk(): Promise<void> {
    const file = this.file;
    const store = this.store;
    if (!file || !store) return;
    const payload = serializeNewMindMarkdown(store.getState().document);
    try {
      await this.app.vault.process(file, () => payload);
      this.baseline = payload;
      this.diskText = payload;
      this.data = payload;
      this.conflictDiskText = null;
      this.showBanner(null);
      this.updateStatus();
    } catch (error) {
      new Notice(`NewMind 覆盖失败：${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async openAsMarkdown(): Promise<void> {
    const file = this.file;
    if (!file) return;
    await this.leaf.setViewState({ type: "markdown", state: { file: file.path }, active: true });
  }

  private render(): void {
    this.renderSheetTabs();
    const store = this.store;
    if (!store) {
      this.svgEl?.replaceChildren();
      if (this.formatBarEl) this.formatBarEl.hidden = true;
      if (this.inspectorEl) this.inspectorEl.hidden = true;
      this.updateStatus();
      return;
    }
    // 拖动中整张图保持静止：场景永远画存储里的文档，不再跑"假设松手"的临时布局。
    const document = store.getState().document;
    this.layout = layoutChart(document, this.measureText);
    if (this.needsInitialFit && (this.canvasEl?.clientWidth ?? 0) > 0 && (this.canvasEl?.clientHeight ?? 0) > 0) {
      this.needsInitialFit = false;
      this.fitViewport();
    }
    const activeDragIds = this.dragState?.moved ? this.dragIds : [];
    const dragGhostIds =
      this.dragState?.moved && this.dragBaseDocument
        ? [...this.draggedSubtreeIds(this.dragIds, this.dragBaseDocument)]
        : activeDragIds;
    const scene = buildScene(this.layout, {
      selectedId: this.selectedRelationshipId ? null : store.getState().selectedId,
      selectedIds: this.selectedRelationshipId ? [] : [...this.selectedIds],
      hoveredId: this.hoveredId,
      editingId: this.editingId,
      dropIndicator: this.dragIndicator,
      marquee: this.marqueeRect(),
      dimmedIds: this.findDimmedIds(),
      selectedRelationshipId: this.selectedRelationshipId,
      draggedIds: activeDragIds,
      ghostIds: dragGhostIds,
    });
    for (const image of scene.images) {
      if (!/^https?:\/\//i.test(image.href)) image.href = this.resolveResource(image.href);
    }
    this.paint(scene);
    // 文件被外部改动等场景会触发整体重绘；拖拽中重绘后把跟手卡补回来，避免卡片凭空消失。
    if (this.dragState?.moved && this.dragIds.length > 0) {
      if (!this.dragCardEl) this.showDragCard();
      if (this.dragClient) this.updateDragCard(this.dragClient.x, this.dragClient.y);
    }
    this.positionFormatBar();
    this.syncInspector();
    this.syncEditor();
    this.updateStatus();
  }

  private paint(scene: ChartScene): void {
    const svg = this.svgEl;
    if (!svg) return;
    paintScene(svg, scene, this.viewport);
    if (this.zoomLabelEl) this.zoomLabelEl.textContent = `${Math.round(this.viewport.scale * 100)}%`;
  }

  private syncEditor(): void {
    const editor = this.editorEl;
    if (!editor) return;
    if (!this.editingId) {
      this.setEditorVisible(false);
      return;
    }
    const node = this.layout?.nodeById.get(this.editingId);
    if (!node) {
      this.editingId = null;
      this.setEditorVisible(false);
      this.render();
      return;
    }
    this.setEditorVisible(true);
    editor.style.left = `${node.x * this.viewport.scale + this.viewport.x}px`;
    editor.style.top = `${node.y * this.viewport.scale + this.viewport.y}px`;
    editor.style.width = `${node.width * this.viewport.scale}px`;
    editor.style.fontSize = `${node.fontSize * this.viewport.scale}px`;
    editor.style.lineHeight = `${node.lineHeight * this.viewport.scale}px`;
    editor.style.fontWeight = String(node.fontWeight);
    editor.style.fontFamily = node.fontFamily;
    editor.style.color = node.textColor;
    editor.style.caretColor = node.textColor;
    editor.style.textAlign = node.align;
    editor.style.paddingLeft = `${node.paddingLeft * this.viewport.scale}px`;
    editor.style.paddingRight = `${node.paddingRight * this.viewport.scale}px`;
    editor.style.borderRadius =
      node.shape === "ellipse" ? "50%" : node.shape === "rect" ? "0px" : `${16 * this.viewport.scale}px`;
    editor.style.boxShadow = "none";
    this.applyEditorMetrics(node);
  }

  private applyEditorMetrics(node: LayoutNode): void {
    const editor = this.editorEl;
    if (!editor) return;
    const scale = this.viewport.scale;
    const available = Math.max(1, node.width - node.paddingLeft - node.paddingRight);
    const style = { fontFamily: node.fontFamily, fontSize: node.fontSize, fontWeight: node.fontWeight };
    let lines = 0;
    for (const line of editor.value.split("\n")) {
      const width = this.measureText(line, style);
      lines += Math.max(1, Math.ceil(width / available));
    }
    const contentHeight = Math.max(1, lines) * node.lineHeight;
    const height = Math.max(node.height, contentHeight + 24);
    editor.style.height = `${height * scale}px`;
    editor.style.paddingTop = `${Math.max(0, (height - contentHeight) / 2) * scale}px`;
  }

  private setEditorVisible(visible: boolean): void {
    if (!this.editorEl) return;
    this.editorEl.hidden = !visible;
  }

  private updateStatus(): void {
    if (this.undoButton) this.undoButton.disabled = !this.store?.canUndo;
    if (this.redoButton) this.redoButton.disabled = !this.store?.canRedo;
    if (this.noteButton) this.noteButton.disabled = this.store === null;
    if (this.zoomLabelEl) this.zoomLabelEl.textContent = `${Math.round(this.viewport.scale * 100)}%`;
    if (!this.statusEl) return;
    if (!this.store) {
      this.statusEl.textContent = this.error ? "只读：文件无法解析" : "";
      return;
    }
    if (this.conflictDiskText !== null) {
      this.statusEl.textContent = "有未解决的磁盘冲突";
      return;
    }
    const payload = serializeNewMindMarkdown(this.store.getState().document);
    const count = this.allNodes().length;
    this.statusEl.textContent = `${payload === this.baseline ? "已保存" : "未保存的更改"} · ${count} 个主题`;
  }

  /** 命令面板也走这条路：内部快捷键与 Obsidian 命令必须完全同一套行为。 */
  runCommand(command: ChartCommand): ChartCommandResult | null {
    const store = this.store;
    if (!store) return null;
    if (this.editingId) this.commitEdit();
    if (command.type !== "select") this.selectedIds.clear();
    const result = store.execute(command);
    if (result.changed) {
      if (result.editNodeId) this.startEdit(result.editNodeId, result.editSelectAll === true);
      // 拖拽中（含刚按下的平移）不能顺手把画布滚到选中节点：否则实时预览会让地图在指针下跳动。
      else if (!this.dragState && !this.panState) this.ensureVisible(store.getState().selectedId);
      this.render();
    }
    return result;
  }

  private applyRichMark(mark: RichTextMark): void {
    const store = this.store;
    if (!store) return;
    const id = store.getState().selectedId;
    const target = findNode(store.getState().document.root, id);
    if (!target) return;
    let start = 0;
    let end = target.text.length;
    if (this.editingId === id && this.editorEl) {
      const selectionStart = this.editorEl.selectionStart;
      const selectionEnd = this.editorEl.selectionEnd;
      if (selectionEnd > selectionStart) {
        start = selectionStart;
        end = selectionEnd;
      }
    }
    const spans = toggleMark(target.spans, target.text, start, end, mark);
    const command = spans === undefined ? { type: "set-spans" as const, id } : { type: "set-spans" as const, id, spans };
    if (!store.execute(command).changed) return;
    this.render();
    if (this.editingId === id && this.editorEl) {
      this.editorEl.focus({ preventScroll: true });
      this.editorEl.setSelectionRange(start, end);
    }
  }

  private applyAlign(align: "left" | "center" | "right"): void {
    const target = this.editableStyleTarget();
    if (!target) return;
    this.setStyleFields({ align });
  }

  private resetAlign(): void {
    const target = this.editableStyleTarget();
    if (!target) return;
    this.resetStyleField("align");
  }

  private findTopicById(id: string): NewMindNode | null {
    const document = this.currentDocument();
    if (!document) return null;
    const tree = findNode(document.root, id);
    if (tree) return tree;
    for (const floating of activeSheet(document).floating ?? []) {
      const found = findNode(floating, id);
      if (found) return found;
    }
    return null;
  }

  private editableStyleTarget(): NewMindNode | null {
    const store = this.store;
    if (!store) return null;
    const id = store.getState().selectedId;
    if (this.selectedRelationshipId) return null;
    if (this.selectedIds.size > 1) return null;
    if (this.selectedIds.size === 1 && !this.selectedIds.has(id)) return null;
    return this.findTopicById(id);
  }

  private setStyleFields(patch: TopicStyle): void {
    const store = this.store;
    const target = this.editableStyleTarget();
    if (!store || !target) return;
    store.execute({ type: "patch-topic", id: target.id, patch: { style: patch } });
    this.render();
  }

  private resetStyleField(field: keyof TopicStyle): void {
    const store = this.store;
    const target = this.editableStyleTarget();
    if (!store || !target) return;
    store.execute({
      type: "patch-topic",
      id: target.id,
      patch: { style: { [field]: undefined } as TopicStyle },
    });
    this.render();
  }

  private positionFormatBar(): void {
    const bar = this.formatBarEl;
    const canvas = this.canvasEl;
    if (!bar || !canvas) return;
    const store = this.store;
    const node = store ? this.layout?.nodeById.get(store.getState().selectedId) : null;
    if (!node || this.error) {
      bar.hidden = true;
      return;
    }
    const scale = this.viewport.scale;
    const left = node.centerX * scale + this.viewport.x;
    const top = node.y * scale + this.viewport.y - 10;
    bar.hidden = false;
    bar.style.left = `${Math.max(96, Math.min(left, canvas.clientWidth - 96))}px`;
    bar.style.top = `${Math.max(48, top)}px`;
  }

  private buildInspector(canvas: HTMLElement): void {
    const panel = canvas.createDiv({ cls: "newmind-inspector" });
    panel.hidden = true;
    this.inspectorEl = panel;
    this.registerDomEvent(panel, "pointerdown", (event) => event.stopPropagation());
    this.registerDomEvent(panel, "mousedown", (event) => event.stopPropagation());

    panel.createDiv({ cls: "newmind-inspector-title", text: "主题属性" });

    for (const { group, title } of MARKER_GROUPS) {
      const section = panel.createDiv({ cls: "newmind-inspector-section" });
      section.createDiv({ cls: "newmind-inspector-label", text: title });
      const grid = section.createDiv({ cls: "newmind-marker-grid" });
      for (const marker of MARKERS.filter((entry) => entry.group === group)) {
        const button = grid.createEl("button", {
          cls: "newmind-marker-button",
          text: marker.label,
          attr: { type: "button", title: marker.title, "aria-label": marker.title },
        });
        button.style.color = marker.color;
        button.dataset.markerId = marker.id;
        this.markerButtons.set(marker.id, button);
        this.registerDomEvent(button, "click", (event) => {
          event.preventDefault();
          this.toggleMarker(marker.id);
        });
      }
    }

    const labelsSection = panel.createDiv({ cls: "newmind-inspector-section" });
    labelsSection.createDiv({ cls: "newmind-inspector-label", text: "标签" });
    const labelsRow = labelsSection.createDiv({ cls: "newmind-inspector-row" });
    this.labelsInputEl = labelsRow.createEl("input", {
      cls: "newmind-inspector-input",
      attr: { type: "text", placeholder: "用逗号分隔", "aria-label": "主题标签" },
    });
    const applyLabels = (): void => {
      const value = this.labelsInputEl?.value ?? "";
      const labels = value
        .split(/[,，]/)
        .map((label) => label.trim())
        .filter((label, index, all) => label !== "" && all.indexOf(label) === index);
      this.patchSelected({ labels: labels.length > 0 ? labels : null });
    };
    const labelsButton = labelsRow.createEl("button", {
      cls: "newmind-inspector-button",
      text: "应用",
      attr: { type: "button" },
    });
    this.registerDomEvent(labelsButton, "click", (event) => {
      event.preventDefault();
      applyLabels();
    });
    this.registerDomEvent(this.labelsInputEl, "keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        applyLabels();
      }
    });

    const todoSection = panel.createDiv({ cls: "newmind-inspector-section" });
    todoSection.createDiv({ cls: "newmind-inspector-label", text: "待办" });
    const todoRow = todoSection.createDiv({ cls: "newmind-inspector-row" });
    const todoLabel = todoRow.createEl("label", { cls: "newmind-inspector-check" });
    this.todoInputEl = todoLabel.createEl("input", { attr: { type: "checkbox" } });
    todoLabel.createSpan({ text: "已完成" });
    this.registerDomEvent(this.todoInputEl, "change", () => {
      this.patchSelected({ todo: this.todoInputEl?.checked === true });
    });
    const clearTodo = todoRow.createEl("button", {
      cls: "newmind-inspector-button",
      text: "清除",
      attr: { type: "button" },
    });
    this.registerDomEvent(clearTodo, "click", (event) => {
      event.preventDefault();
      this.patchSelected({ todo: null });
    });

    const numberingSection = panel.createDiv({ cls: "newmind-inspector-section" });
    numberingSection.createDiv({ cls: "newmind-inspector-label", text: "子主题编号" });
    this.numberingSelectEl = numberingSection.createEl("select", {
      cls: "newmind-inspector-select",
      attr: { "aria-label": "子主题编号" },
    });
    for (const [value, label] of [
      ["none", "无"],
      ["arabic", "1, 2, 3"],
      ["alpha", "A, B, C"],
      ["roman", "I, II, III"],
    ] as const) {
      this.numberingSelectEl.createEl("option", { value, text: label });
    }
    this.registerDomEvent(this.numberingSelectEl, "change", () => {
      const pattern = (this.numberingSelectEl?.value ?? "none") as NumberingPattern;
      this.patchSelected({ numbering: pattern === "none" ? null : { pattern } });
    });

    const structureSection = panel.createDiv({ cls: "newmind-inspector-section" });
    structureSection.createDiv({ cls: "newmind-inspector-label", text: "画布结构" });
    this.structureSelectEl = structureSection.createEl("select", {
      cls: "newmind-inspector-select",
      attr: { "aria-label": "画布结构" },
    });
    for (const [value, label] of [
      ["logic-right", "逻辑图（向右）"],
      ["logic-left", "逻辑图（向左）"],
      ["mindmap", "思维导图"],
      ["org-down", "组织结构图（向下）"],
    ] as const) {
      this.structureSelectEl.createEl("option", { value, text: label });
    }
    this.registerDomEvent(this.structureSelectEl, "change", () => {
      const structure = (this.structureSelectEl?.value ?? "logic-right") as StructureType;
      if (this.store) this.store.execute({ type: "set-structure", structure });
    });

    const compactRow = structureSection.createDiv({ cls: "newmind-inspector-row" });
    const compactLabel = compactRow.createEl("label", { cls: "newmind-inspector-check" });
    this.compactInputEl = compactLabel.createEl("input", { attr: { type: "checkbox" } });
    compactLabel.createSpan({ text: "紧凑布局" });
    this.registerDomEvent(this.compactInputEl, "change", () => {
      if (this.store) this.store.execute({ type: "set-compact", compact: this.compactInputEl?.checked === true });
    });

    const themeSection = panel.createDiv({ cls: "newmind-inspector-section" });
    themeSection.createDiv({ cls: "newmind-inspector-label", text: "主题骨架" });
    this.skeletonSelectEl = themeSection.createEl("select", {
      cls: "newmind-inspector-select",
      attr: { "aria-label": "主题骨架" },
    });
    this.skeletonSelectEl.createEl("option", { value: "", text: "默认（经典深色）" });
    for (const skeleton of THEME_SKELETONS) {
      this.skeletonSelectEl.createEl("option", { value: skeleton.id, text: skeleton.name });
    }
    this.registerDomEvent(this.skeletonSelectEl, "change", () => {
      const id = this.skeletonSelectEl?.value ?? "";
      if (!this.store) return;
      this.store.execute({ type: "apply-skeleton", id: id.length === 0 ? null : id });
      this.render();
    });

    const fontRow = themeSection.createDiv({ cls: "newmind-inspector-row" });
    this.fontFamilySelectEl = fontRow.createEl("select", {
      cls: "newmind-inspector-select",
      attr: { "aria-label": "全局字体" },
    });
    for (const [value, label] of [
      ["", "默认字体"],
      ["serif", "衬线字体"],
      ["monospace", "等宽字体"],
    ] as const) {
      this.fontFamilySelectEl.createEl("option", { value, text: label });
    }
    this.registerDomEvent(this.fontFamilySelectEl, "change", () => {
      const family = this.fontFamilySelectEl?.value ?? "";
      if (!this.store) return;
      this.store.execute({
        type: "set-theme",
        theme: {
          fontFamily:
            family.length === 0 ? 'system-ui, "PingFang SC", "Microsoft YaHei", sans-serif' : family,
        },
      });
      this.render();
    });

    const sizeRow = themeSection.createDiv({ cls: "newmind-inspector-row" });
    sizeRow.createSpan({ cls: "newmind-inspector-hint", text: "中心字号" });
    this.fontSizeInputEl = sizeRow.createEl("input", {
      cls: "newmind-inspector-input",
      attr: { type: "number", min: "24", max: "140", step: "2", "aria-label": "中心字号" },
    });
    this.registerDomEvent(this.fontSizeInputEl, "change", () => {
      const value = Number(this.fontSizeInputEl?.value);
      if (!this.store || !Number.isFinite(value)) return;
      this.store.execute({ type: "set-theme", theme: { fontSize: value } });
      this.render();
    });

    const lineRow = themeSection.createDiv({ cls: "newmind-inspector-row" });
    lineRow.createSpan({ cls: "newmind-inspector-hint", text: "分支线宽" });
    this.lineWidthInputEl = lineRow.createEl("input", {
      cls: "newmind-inspector-input",
      attr: { type: "number", min: "1", max: "12", step: "1", "aria-label": "分支线宽" },
    });
    this.registerDomEvent(this.lineWidthInputEl, "change", () => {
      const value = Number(this.lineWidthInputEl?.value);
      if (!this.store || !Number.isFinite(value)) return;
      this.store.execute({ type: "set-theme", theme: { lineWidth: value } });
      this.render();
    });

    const styleSection = panel.createDiv({ cls: "newmind-inspector-section newmind-style-section" });
    styleSection.hidden = true;
    this.styleSectionEl = styleSection;
    styleSection.createDiv({ cls: "newmind-inspector-label", text: "主题样式" });

    const addColorRow = (
      field: "fill" | "textColor" | "borderColor",
      label: string,
    ): void => {
      const row = styleSection.createDiv({ cls: "newmind-inspector-row newmind-style-row" });
      row.createSpan({ cls: "newmind-inspector-hint newmind-style-label", text: label });
      const input = row.createEl("input", {
        cls: "newmind-style-color",
        attr: {
          type: "color",
          "aria-label": label,
          title: `${label}（未设置时跟随默认）`,
          "data-style-field": field,
        },
      });
      this.styleColorInputs.set(field, input);
      this.registerDomEvent(input, "change", () => {
        const value = normalizeOpaqueHexColor(input.value);
        if (value === null) {
          this.render();
          return;
        }
        this.setStyleFields({ [field]: value } as TopicStyle);
      });

      const state = row.createSpan({ cls: "newmind-style-state" });
      state.dataset.styleState = field;
      this.styleColorStates.set(field, state);

      const pin = row.createEl("button", {
        cls: "newmind-inspector-button newmind-style-button",
        text: "固定",
        attr: {
          type: "button",
          title: `将当前默认${label}固定为显式覆盖`,
          "aria-label": `固定覆盖${label}`,
          "data-style-pin": field,
        },
      });
      pin.hidden = true;
      this.styleColorPinButtons.set(field, pin);
      this.registerDomEvent(pin, "click", (event) => {
        event.preventDefault();
        const target = this.editableStyleTarget();
        const layoutNode = target ? this.layout?.nodeById.get(target.id) : null;
        if (!target || !layoutNode) return;
        const value = field === "fill" ? layoutNode.fill : field === "textColor" ? layoutNode.textColor : layoutNode.borderColor;
        const normalized = normalizeOpaqueHexColor(value);
        if (normalized !== null) this.setStyleFields({ [field]: normalized } as TopicStyle);
      });

      const reset = row.createEl("button", {
        cls: "newmind-inspector-button newmind-style-button",
        text: "恢复默认",
        attr: {
          type: "button",
          title: `恢复默认${label}`,
          "aria-label": `恢复默认${label}`,
          "data-style-reset": field,
        },
      });
      reset.disabled = true;
      this.styleColorResetButtons.set(field, reset);
      this.registerDomEvent(reset, "click", (event) => {
        event.preventDefault();
        this.resetStyleField(field);
      });
    };
    addColorRow("fill", "填充");
    addColorRow("textColor", "文字");
    addColorRow("borderColor", "边框");

    const widthRow = styleSection.createDiv({ cls: "newmind-inspector-row newmind-style-row" });
    widthRow.createSpan({ cls: "newmind-inspector-hint newmind-style-label", text: "边框宽度" });
    this.styleBorderWidthInputEl = widthRow.createEl("input", {
      cls: "newmind-inspector-input newmind-style-width-input",
      attr: {
        type: "number",
        min: "1",
        max: "12",
        step: "1",
        inputmode: "numeric",
        placeholder: "无边框",
        "aria-label": "边框宽度",
        "data-style-field": "borderWidth",
      },
    });
    this.registerDomEvent(this.styleBorderWidthInputEl, "change", () => {
      const input = this.styleBorderWidthInputEl;
      if (!input) return;
      const raw = input.value.trim();
      if (raw === "") {
        this.resetStyleField("borderWidth");
        return;
      }
      const value = Number(raw);
      if (!isEditableBorderWidth(value)) {
        this.render();
        return;
      }
      this.setStyleFields({ borderWidth: value });
    });
    const widthState = widthRow.createSpan({ cls: "newmind-style-state" });
    widthState.dataset.styleState = "borderWidth";
    this.styleBorderWidthStateEl = widthState;
    const widthReset = widthRow.createEl("button", {
      cls: "newmind-inspector-button newmind-style-button",
      text: "恢复默认",
      attr: {
        type: "button",
        title: "恢复默认边框宽度",
        "aria-label": "恢复默认边框宽度",
        "data-style-reset": "borderWidth",
      },
    });
    widthReset.disabled = true;
    this.styleBorderWidthResetEl = widthReset;
    this.registerDomEvent(widthReset, "click", (event) => {
      event.preventDefault();
      this.resetStyleField("borderWidth");
    });

    const shapeHeading = styleSection.createDiv({ cls: "newmind-inspector-hint newmind-style-subheading", text: "形状" });
    shapeHeading.dataset.styleSubheading = "shape";
    const shapeRow = styleSection.createDiv({ cls: "newmind-style-shapes" });
    const shapes: Array<{ value: TopicShape; label: string; title: string }> = [
      { value: "rounded", label: "圆角", title: "圆角矩形" },
      { value: "rect", label: "直角", title: "直角矩形" },
      { value: "ellipse", label: "椭圆", title: "椭圆" },
    ];
    for (const shape of shapes) {
      const button = shapeRow.createEl("button", {
        cls: "newmind-style-shape",
        text: shape.label,
        attr: {
          type: "button",
          title: `${shape.title}（点击保存为显式样式）`,
          "aria-label": `${shape.title}形状`,
          "data-style-shape": shape.value,
        },
      });
      this.styleShapeButtons.set(shape.value, button);
      this.registerDomEvent(button, "click", (event) => {
        event.preventDefault();
        this.setStyleFields({ shape: shape.value });
      });
    }
    const shapeMeta = styleSection.createDiv({ cls: "newmind-style-meta" });
    const shapeState = shapeMeta.createSpan({ cls: "newmind-style-state" });
    shapeState.dataset.styleState = "shape";
    this.styleShapeStateEl = shapeState;
    const shapeReset = shapeMeta.createEl("button", {
      cls: "newmind-inspector-button newmind-style-button",
      text: "恢复默认",
      attr: {
        type: "button",
        title: "恢复默认形状",
        "aria-label": "恢复默认形状",
        "data-style-reset": "shape",
      },
    });
    shapeReset.disabled = true;
    this.styleShapeResetEl = shapeReset;
    this.registerDomEvent(shapeReset, "click", (event) => {
      event.preventDefault();
      this.resetStyleField("shape");
    });

    const clearRow = styleSection.createDiv({ cls: "newmind-style-clear-row" });
      const clear = clearRow.createEl("button", {
        cls: "newmind-inspector-button newmind-style-clear",
        text: "清除主题样式",
        attr: {
          type: "button",
          title: "清除这个主题的全部显式样式",
          "aria-label": "清除主题样式",
          "data-style-clear": "",
        },
      });
    clear.disabled = true;
    this.styleClearButtonEl = clear;
    this.registerDomEvent(clear, "click", (event) => {
      event.preventDefault();
      const target = this.editableStyleTarget();
      if (!target || !this.store || !target.style) return;
      this.store.execute({ type: "patch-topic", id: target.id, patch: { style: null } });
      this.render();
    });
  }

  private buildFindBar(canvas: HTMLElement): void {
    const bar = canvas.createDiv({ cls: "newmind-find-bar" });
    bar.hidden = true;
    this.findBarEl = bar;
    this.registerDomEvent(bar, "pointerdown", (event) => event.stopPropagation());
    this.registerDomEvent(bar, "mousedown", (event) => event.stopPropagation());

    this.findInputEl = bar.createEl("input", {
      cls: "newmind-find-input",
      attr: { type: "search", placeholder: "查找主题或备注", "aria-label": "查找主题或备注" },
    });
    this.findCountEl = bar.createSpan({ cls: "newmind-find-count", text: "0/0" });
    const addButton = (label: string, title: string, onClick: () => void): void => {
      const button = bar.createEl("button", {
        cls: "newmind-find-button",
        text: label,
        attr: { type: "button", title, "aria-label": title },
      });
      this.registerDomEvent(button, "click", (event) => {
        event.preventDefault();
        onClick();
      });
    };
    addButton("上一个", "上一个匹配", () => this.jumpFind(-1));
    addButton("下一个", "下一个匹配", () => this.jumpFind(1));
    this.replaceInputEl = bar.createEl("input", {
      cls: "newmind-find-input",
      attr: { type: "text", placeholder: "替换为", "aria-label": "替换为" },
    });
    addButton("替换全部", "替换所有匹配", () => this.replaceAll());

    const filterLabel = bar.createEl("label", { cls: "newmind-find-filter" });
    this.findFilterEl = filterLabel.createEl("input", { attr: { type: "checkbox" } });
    filterLabel.createSpan({ text: "仅显示匹配分支" });
    this.registerDomEvent(this.findFilterEl, "change", () => this.refreshFind(false));
    addButton("关闭", "关闭查找", () => this.closeFind());

    this.registerDomEvent(this.findInputEl, "input", () => this.refreshFind(true));
    this.registerDomEvent(this.findInputEl, "keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        this.jumpFind(event.shiftKey ? -1 : 1);
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        this.closeFind();
      }
    });
    this.registerDomEvent(this.replaceInputEl, "keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        this.replaceAll();
      }
    });
  }

  openFind(): void {
    const bar = this.findBarEl;
    if (!bar) return;
    bar.hidden = false;
    this.findInputEl?.focus();
    this.findInputEl?.select();
  }

  openNotesOverview(): void {
    const entries = this.allNodes()
      .filter((node) => (node.note ?? "").trim() !== "")
      .map((node) => ({ id: node.id, title: node.text.split("\n")[0] ?? node.text, note: node.note ?? "" }));
    new NotesOverviewModal(this.app, entries, (id) => {
      this.runCommand({ type: "select", id });
      this.ensureVisible(id);
    }).open();
  }

  importXMindFile(): void {
    const files = this.app.vault
      .getFiles()
      .filter((file) => file.extension.toLowerCase() === "xmind")
      .sort((left, right) => left.path.localeCompare(right.path));
    if (files.length === 0) {
      new Notice("vault 里没有 .xmind 文件。");
      return;
    }
    new XMindFileModal(this.app, files, (file) => void this.importFromXMind(file)).open();
  }

  private async importFromXMind(file: TFile): Promise<void> {
    let canvasCount = 0;
    let warnings: readonly string[] = [];
    try {
      const bytes = new Uint8Array(await this.app.vault.adapter.readBinary(file.path));
      const folder = file.parent?.path ?? "";
      const assetFolder = [folder, "newmind-assets", file.basename].filter((part) => part !== "").join("/");
      const result = importXMind(bytes, (src) => {
        const name = src.split("/").pop() ?? "resource.bin";
        return `${assetFolder}/${name}`;
      });
      if (result.resources.length > 0) {
        try {
          await this.app.vault.createFolder(assetFolder);
        } catch {
          // 目录已存在。
        }
        for (const resource of result.resources) {
          await this.app.vault.adapter.writeBinary(resource.src, resource.bytes.slice().buffer);
        }
      }
      let path = [folder, `${file.basename}.md`].filter((part) => part !== "").join("/");
      let suffix = 2;
      while (await this.app.vault.adapter.exists(path)) {
        path = [folder, `${file.basename} ${suffix}.md`].filter((part) => part !== "").join("/");
        suffix += 1;
      }
      const created = await this.app.vault.create(path, serializeNewMindMarkdown(result.document));
      canvasCount = result.document.sheets?.length ?? 1;
      warnings = result.warnings;
      await this.app.workspace.getLeaf(false).openFile(created);
    } catch (error) {
      new Notice(`导入 .xmind 失败：${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    // 展示是成功之后的独立反馈：Notice 或对话框抛错不能改写成功结论，也不能回滚已写入/打开的文件。
    this.notifyInteropResult("import", `已导入 ${canvasCount} 张画布`, warnings);
  }

  async exportXMindFile(): Promise<void> {
    const file = this.file;
    const document = this.store?.getState().document;
    if (!file || !document) return;
    const target = file.path.replace(/\.md$/i, "") + ".xmind";
    let exportWarnings: string[] = [];
    try {
      const bytes = await exportXMind(document, {
        appVersion: "0.1.0",
        onWarnings: (warnings) => {
          exportWarnings = [...warnings];
        },
        loadResource: async (src) => {
          if (/^https?:/i.test(src) || src.startsWith("xap:")) return undefined;
          try {
            return new Uint8Array(await this.app.vault.adapter.readBinary(src));
          } catch {
            return undefined;
          }
        },
      });
      await this.app.vault.adapter.writeBinary(target, bytes.slice().buffer);
    } catch (error) {
      new Notice(`导出 .xmind 失败：${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    this.notifyInteropResult("export", `已导出 ${target}`, exportWarnings);
  }

  /** 统一构造互导结果展示参数；展示失败只记录，不把已完成的操作改报为失败。 */
  private notifyInteropResult(kind: InteropResultKind, summary: string, warnings: readonly string[]): void {
    try {
      presentInteropResult(this.app, {
        kind,
        summary,
        warnings: [...warnings],
        restoreFocus: () => this.safeFocusTarget(),
      });
    } catch (error) {
      console.error("NewMind: 展示互导结果失败", error);
    }
  }

  /** 结果对话框关闭后回到当前真正活跃视图的画布；导入打开新文件后旧视图可能已失效。 */
  private safeFocusTarget(): HTMLElement | null {
    const active = this.app.workspace.getActiveViewOfType?.(NewMindView) ?? null;
    const activeCanvas = active?.containerEl?.querySelector<HTMLElement>(".newmind-canvas-wrap") ?? null;
    if (activeCanvas?.isConnected) return activeCanvas;
    if (this.canvasEl?.isConnected) return this.canvasEl;
    if (active?.containerEl?.isConnected) return active.containerEl;
    if (this.rootEl?.isConnected) return this.rootEl;
    return null;
  }

  private exportBasePath(): string | null {
    const file = this.file;
    if (!file) return null;
    return file.path.replace(/\.md$/i, "");
  }

  private exportChartSvg(): ReturnType<typeof chartToSvg> | null {
    const document = this.store?.getState().document;
    if (!document) return null;
    const layout = layoutChart(document, this.measureText);
    const scene = buildScene(layout, { selectedId: null });
    return chartToSvg(layout, scene);
  }

  async exportMarkdownFile(): Promise<void> {
    const document = this.store?.getState().document;
    const base = this.exportBasePath();
    if (!document || !base) return;
    const target = `${base}.outline.md`;
    await this.app.vault.adapter.write(target, documentToMarkdown(document));
    new Notice(`已导出 Markdown 大纲：${target}`);
  }

  async exportOpmlFile(): Promise<void> {
    const document = this.store?.getState().document;
    const base = this.exportBasePath();
    if (!document || !base) return;
    const target = `${base}.opml`;
    await this.app.vault.adapter.write(target, documentToOpml(document));
    new Notice(`已导出 OPML：${target}`);
  }

  async exportSvgFile(): Promise<void> {
    const base = this.exportBasePath();
    const svg = this.exportChartSvg();
    if (!base || !svg) return;
    const target = `${base}.svg`;
    await this.app.vault.adapter.write(target, svg.markup);
    new Notice(`已导出 SVG：${target}`);
  }

  async exportPngFile(): Promise<void> {
    const base = this.exportBasePath();
    const svg = this.exportChartSvg();
    if (!base || !svg) return;
    try {
      const bytes = await svgToPng(svg.markup, svg.width, svg.height);
      const target = `${base}.png`;
      await this.app.vault.adapter.writeBinary(target, bytes.slice().buffer);
      new Notice(`已导出 PNG：${target}`);
    } catch (error) {
      new Notice(`导出 PNG 失败：${error instanceof Error ? error.message : String(error)}`);
    }
  }

  printChart(): void {
    const svg = this.exportChartSvg();
    if (!svg) return;
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      new Notice("浏览器拦截了打印窗口，请允许弹窗后重试。");
      return;
    }
    printWindow.document.write(
      `<!doctype html><html><head><meta charset="utf-8"><title>NewMind</title>` +
        `<style>@page{margin:12mm}body{margin:0;display:flex;align-items:center;justify-content:center}` +
        `svg{max-width:100%;height:auto}</style></head><body>${svg.markup}</body></html>`,
    );
    printWindow.document.close();
    printWindow.focus();
    window.setTimeout(() => printWindow.print(), 150);
  }

  importOutlineFile(extension: "md" | "opml"): void {
    const files = this.app.vault
      .getFiles()
      .filter((file) => file.extension.toLowerCase() === extension)
      .sort((left, right) => left.path.localeCompare(right.path));
    if (files.length === 0) {
      new Notice(`vault 里没有 .${extension} 文件。`);
      return;
    }
    const label = extension === "md" ? "Markdown 大纲" : "OPML 大纲";
    new XMindFileModal(
      this.app,
      files,
      (file) => void this.importOutline(file, extension),
      `导入 ${label}`,
      `搜索 vault 中的 .${extension} 文件`,
    ).open();
  }

  private async importOutline(file: TFile, extension: "md" | "opml"): Promise<void> {
    try {
      const text = await this.app.vault.adapter.read(file.path);
      const result = extension === "md" ? markdownToDocument(text) : opmlToDocument(text);
      const folder = file.parent?.path ?? "";
      let path = [folder, `${file.basename}.md`].filter((part) => part !== "").join("/");
      let suffix = 2;
      while (await this.app.vault.adapter.exists(path)) {
        path = [folder, `${file.basename} ${suffix}.md`].filter((part) => part !== "").join("/");
        suffix += 1;
      }
      const created = await this.app.vault.create(path, serializeNewMindMarkdown(result.document));
      const warning = result.warnings.length > 0 ? `；${result.warnings.slice(0, 3).join("；")}` : "";
      new Notice(`已导入大纲${warning}`);
      await this.app.workspace.getLeaf(false).openFile(created);
    } catch (error) {
      new Notice(`导入大纲失败：${error instanceof Error ? error.message : String(error)}`);
    }
  }

  openOutliner(): void {
    if (!this.store) return;
    new OutlinerModal(this.app, this.store, () => {
      this.render();
    }).open();
  }

  startPitch(): void {
    if (!this.store) return;
    new PitchModal(this.app, this.store).open();
  }

  toggleZen(): void {
    this.zenMode = !this.zenMode;
    this.rootEl?.toggleClass("newmind-zen", this.zenMode);
    if (this.zenMode) this.focusCanvas();
  }

  private closeFind(): void {
    if (this.findBarEl) this.findBarEl.hidden = true;
    this.findMatches = [];
    this.findIndex = -1;
    this.render();
  }

  private allNodes(): NewMindNode[] {
    const store = this.store;
    if (!store) return [];
    const nodes: NewMindNode[] = [];
    const visit = (node: NewMindNode): void => {
      nodes.push(node);
      node.children.forEach(visit);
      if (node.callout) visit(node.callout);
    };
    visit(store.getState().document.root);
    for (const floating of store.getState().document.sheets?.find(
      (sheet) => sheet.id === store.getState().document.activeSheetId,
    )?.floating ?? []) {
      visit(floating);
    }
    return nodes;
  }

  private refreshFind(reset: boolean): void {
    const query = this.findInputEl?.value.trim().toLowerCase() ?? "";
    if (query === "") {
      this.findMatches = [];
      this.findIndex = -1;
    } else {
      this.findMatches = this.allNodes()
        .filter(
          (node) =>
            node.text.toLowerCase().includes(query) || (node.note?.toLowerCase().includes(query) ?? false),
        )
        .map((node) => node.id);
      if (reset) this.findIndex = this.findMatches.length > 0 ? 0 : -1;
      else this.findIndex = Math.min(this.findIndex, this.findMatches.length - 1);
    }
    if (this.findCountEl) {
      this.findCountEl.textContent = `${this.findIndex + 1}/${this.findMatches.length}`;
    }
    if (reset && this.findIndex >= 0) this.jumpFind(0);
    else this.render();
  }

  private jumpFind(delta: number): void {
    if (this.findMatches.length === 0) return;
    this.findIndex = (this.findIndex + delta + this.findMatches.length) % this.findMatches.length;
    const id = this.findMatches[this.findIndex]!;
    this.runCommand({ type: "select", id });
    this.ensureVisible(id);
    if (this.findCountEl) this.findCountEl.textContent = `${this.findIndex + 1}/${this.findMatches.length}`;
  }

  private replaceAll(): void {
    const query = this.findInputEl?.value ?? "";
    const replacement = this.replaceInputEl?.value ?? "";
    if (query === "") return;
    const count = this.findMatches.length;
    this.runCommand({ type: "replace-text", query, replacement });
    this.refreshFind(true);
    new Notice(`已替换 ${count} 个主题中的「${query}」。`);
  }

  private findDimmedIds(): string[] | undefined {
    if (this.findFilterEl?.checked !== true || this.findMatches.length === 0) return undefined;
    const store = this.store;
    if (!store) return undefined;
    const parentOf = new Map<string, string>();
    const record = (node: NewMindNode): void => {
      for (const child of node.children) {
        parentOf.set(child.id, node.id);
        record(child);
      }
    };
    record(store.getState().document.root);
    const visible = new Set(this.findMatches);
    for (const id of this.findMatches) {
      let current: string | undefined = parentOf.get(id);
      while (current && !visible.has(current)) {
        visible.add(current);
        current = parentOf.get(current);
      }
    }
    return this.allNodes()
      .map((node) => node.id)
      .filter((id) => !visible.has(id));
  }

  private toggleMarker(markerId: string): void {
    const store = this.store;
    if (!store) return;
    const target = this.findTopicById(store.getState().selectedId);
    if (!target) return;
    const markers = [...(target.markers ?? [])];
    const index = markers.indexOf(markerId);
    if (index >= 0) markers.splice(index, 1);
    else markers.push(markerId);
    this.patchSelected({ markers: markers.length > 0 ? markers : null });
  }

  private resolveResource(path: string): string {
    const adapter = this.app.vault.adapter as { getResourcePath?: (path: string) => string };
    return adapter.getResourcePath ? adapter.getResourcePath(path) : path;
  }

  editLink(): void {
    const store = this.store;
    if (!store) return;
    const target = findNode(store.getState().document.root, store.getState().selectedId);
    new TextPromptModal(this.app, "超链接", "https://example.com 或笔记路径", target?.link ?? "", (value) => {
      this.patchSelected({ link: value === "" ? null : value });
    }).open();
  }

  addImage(): void {
    const store = this.store;
    if (!store) return;
    const target = findNode(store.getState().document.root, store.getState().selectedId);
    new TextPromptModal(this.app, "本地图片", "库内相对路径，例如 assets/图.png", target?.image?.src ?? "", (value) => {
      this.patchSelected({ image: value === "" ? null : { src: value } });
    }).open();
  }

  addAttachment(): void {
    const store = this.store;
    if (!store) return;
    const target = findNode(store.getState().document.root, store.getState().selectedId);
    new TextPromptModal(this.app, "附件", "库内相对路径，例如 files/资料.pdf", target?.attachment?.path ?? "", (value) => {
      this.patchSelected({ attachment: value === "" ? null : { path: value } });
    }).open();
  }

  addAudio(): void {
    const store = this.store;
    if (!store) return;
    const target = findNode(store.getState().document.root, store.getState().selectedId);
    new TextPromptModal(this.app, "音频备注", "库内相对路径，例如 audio/说明.mp3", target?.audio?.path ?? "", (value) => {
      this.patchSelected({ audio: value === "" ? null : { path: value } });
    }).open();
  }

  editEquation(): void {
    const store = this.store;
    if (!store) return;
    const target = findNode(store.getState().document.root, store.getState().selectedId);
    new TextPromptModal(this.app, "公式", "LaTeX，例如 E=mc^2", target?.equation ?? "", (value) => {
      this.patchSelected({ equation: value === "" ? null : value });
    }).open();
  }

  removeMedia(): void {
    this.patchSelected({ link: null, image: null, attachment: null, audio: null, equation: null });
  }

  openLink(url: string): void {
    window.open(url, "_blank");
  }

  openAttachment(path: string): void {
    void this.app.workspace.openLinkText(path, this.file?.path ?? "", false);
  }

  playAudio(path: string): void {
    const audio = new Audio(this.resolveResource(path));
    void audio.play().catch(() => new Notice("无法播放这个音频文件。"));
  }

  private patchSelected(patch: TopicPatch): void {
    const store = this.store;
    if (!store) return;
    store.execute({ type: "patch-topic", id: store.getState().selectedId, patch });
    this.render();
  }

  private renderSheetTabs(): void {
    const bar = this.sheetBarEl;
    if (!bar) return;
    const store = this.store;
    bar.empty();
    bar.hidden = store === null;
    if (!store) return;
    const documentState = store.getState().document;
    const sheets = documentState.sheets ?? [
      { id: "sheet_default", title: "Sheet 1", root: documentState.root },
    ];
    const activeId = documentState.activeSheetId ?? "sheet_default";
    for (const sheet of sheets) {
      const tab = bar.createEl("button", {
        cls: "newmind-sheet-tab",
        text: sheet.title,
        attr: { type: "button", title: "单击切换，双击重命名" },
      });
      tab.toggleClass("is-active", sheet.id === activeId);
      tab.addEventListener("click", () => {
        if (!this.store) return;
        this.store.execute({ type: "select-sheet", id: sheet.id });
        this.selectedIds.clear();
        this.hoveredId = null;
        this.editingId = null;
        this.relationshipSourceId = null;
        this.selectedRelationshipId = null;
        this.needsInitialFit = true;
        this.render();
      });
      tab.addEventListener("dblclick", (event) => {
        event.stopPropagation();
        this.renameSheet(sheet.id, sheet.title);
      });
      tab.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        if (sheets.length <= 1) return;
        const menu = new Menu();
        menu.addItem((item) =>
          item
            .setTitle("重命名 Sheet")
            .setIcon("pencil")
            .onClick(() => this.renameSheet(sheet.id, sheet.title)),
        );
        menu.addItem((item) =>
          item
            .setTitle("删除 Sheet")
            .setIcon("trash")
            .onClick(() => {
              this.store?.execute({ type: "remove-sheet", id: sheet.id });
              this.needsInitialFit = true;
              this.render();
            }),
        );
        menu.showAtMouseEvent(event);
      });
    }
    const add = bar.createEl("button", {
      cls: "newmind-sheet-add",
      text: "+",
      attr: { type: "button", title: "新建 Sheet" },
    });
    add.addEventListener("click", () => this.addSheet());
  }

  private renameSheet(id: string, currentTitle: string): void {
    new TextPromptModal(this.app, "重命名 Sheet", "Sheet 名称", currentTitle, (value) => {
      if (value.length === 0) return;
      this.store?.execute({ type: "rename-sheet", id, title: value });
      this.render();
    }).open();
  }

  /** 新建一张空白画布并切换到它；供命令与 Tab 按钮使用。 */
  addSheet(): void {
    if (!this.store) return;
    this.store.execute({ type: "add-sheet" });
    this.selectedIds.clear();
    this.hoveredId = null;
    this.editingId = null;
    this.needsInitialFit = true;
    this.render();
  }

  /** 删除当前活动 Sheet；最后一张不能删除。 */
  removeActiveSheet(): void {
    const store = this.store;
    if (!store) return;
    const documentState = store.getState().document;
    if (!documentState.sheets || documentState.sheets.length <= 1) {
      new Notice("至少要保留一个 Sheet。");
      return;
    }
    store.execute({ type: "remove-sheet", id: documentState.activeSheetId ?? "" });
    this.needsInitialFit = true;
    this.render();
  }

  private syncInspector(): void {
    const panel = this.inspectorEl;
    if (!panel) return;
    const store = this.store;
    const target = store ? this.findTopicById(store.getState().selectedId) : null;
    if (!target || this.error) {
      panel.hidden = true;
      return;
    }
    panel.hidden = false;
    const markers = new Set(target.markers ?? []);
    for (const [id, button] of this.markerButtons) {
      button.toggleClass("is-active", markers.has(id));
      button.setAttribute("aria-pressed", markers.has(id) ? "true" : "false");
    }
    if (this.labelsInputEl && document.activeElement !== this.labelsInputEl) {
      this.labelsInputEl.value = (target.labels ?? []).join(", ");
    }
    if (this.todoInputEl) {
      this.todoInputEl.checked = target.todo === true;
      this.todoInputEl.indeterminate = target.todo === undefined;
    }
    if (this.numberingSelectEl) {
      this.numberingSelectEl.value = target.numbering?.pattern ?? "none";
    }
    if (this.structureSelectEl && this.store) {
      this.structureSelectEl.value = activeStructure(this.store.getState().document);
    }
    if (this.compactInputEl && this.store) {
      this.compactInputEl.checked = activeCompact(this.store.getState().document);
    }
    if (this.store) {
      const theme = resolveTheme(activeSheet(this.store.getState().document).theme);
      if (this.skeletonSelectEl) {
        this.skeletonSelectEl.value = theme.skeleton ?? "";
      }
      if (this.fontFamilySelectEl) {
        this.fontFamilySelectEl.value =
          theme.fontFamily === "serif" || theme.fontFamily === "monospace" ? theme.fontFamily : "";
      }
      if (this.fontSizeInputEl && document.activeElement !== this.fontSizeInputEl) {
        this.fontSizeInputEl.value = String(Math.round(theme.fontSize));
      }
      if (this.lineWidthInputEl && document.activeElement !== this.lineWidthInputEl) {
        this.lineWidthInputEl.value = String(theme.lineWidth);
      }
    }
    this.syncStyleControls(target);
  }

  private syncStyleControls(target: NewMindNode | null): void {
    const section = this.styleSectionEl;
    if (!section) return;
    const layoutNode = target ? this.layout?.nodeById.get(target.id) : null;
    const editable = Boolean(target && layoutNode && this.editableStyleTarget());
    const canShow = editable && layoutNode !== null && layoutNode !== undefined;
    section.hidden = !canShow;
    const style = target?.style ?? {};
    const explicitFill = isOpaqueHexColor(style.fill) ? normalizeOpaqueHexColor(style.fill)! : undefined;
    const explicitText = isOpaqueHexColor(style.textColor) ? normalizeOpaqueHexColor(style.textColor)! : undefined;
    const explicitBorderColor = isOpaqueHexColor(style.borderColor)
      ? normalizeOpaqueHexColor(style.borderColor)!
      : undefined;
    const explicitBorderWidth =
      typeof style.borderWidth === "number" && Number.isFinite(style.borderWidth) && style.borderWidth > 0
        ? style.borderWidth
        : undefined;
    const explicitShape = isSupportedTopicShape(style.shape) ? style.shape : undefined;
    const explicitAlign = isSupportedTopicAlign(style.align) ? style.align : undefined;

    for (const [align, button] of this.alignButtons) {
      const active = editable && layoutNode?.align === align;
      button.disabled = !editable;
      button.toggleClass("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    }
    if (this.alignResetButtonEl) {
      this.alignResetButtonEl.disabled = !editable || explicitAlign === undefined;
    }

    if (!canShow || !layoutNode) {
      for (const input of this.styleColorInputs.values()) input.disabled = true;
      for (const input of this.styleColorPinButtons.values()) input.disabled = true;
      for (const button of this.styleColorResetButtons.values()) button.disabled = true;
      if (this.styleBorderWidthInputEl) this.styleBorderWidthInputEl.disabled = true;
      if (this.styleBorderWidthResetEl) this.styleBorderWidthResetEl.disabled = true;
      for (const button of this.styleShapeButtons.values()) button.disabled = true;
      if (this.styleShapeResetEl) this.styleShapeResetEl.disabled = true;
      if (this.styleClearButtonEl) this.styleClearButtonEl.disabled = true;
      section.dataset.editable = "false";
      return;
    }
    section.hidden = false;

    const syncColor = (
      field: "fill" | "textColor" | "borderColor",
      label: string,
      explicit: string | undefined,
      effective: string,
    ): void => {
      const input = this.styleColorInputs.get(field);
      const state = this.styleColorStates.get(field);
      const pin = this.styleColorPinButtons.get(field);
      const reset = this.styleColorResetButtons.get(field);
      const canonical = normalizeOpaqueHexColor(effective) ?? effective.toUpperCase();
      const stateText = explicit !== undefined ? `已覆盖 · ${explicit}` : `默认 · ${canonical}`;
      if (input) {
        input.disabled = false;
        input.value = (explicit ?? canonical).toLowerCase();
        input.title = `${label}：${stateText}。选择颜色将保存为显式覆盖。`;
      }
      if (state) {
        state.textContent = stateText;
        state.dataset.explicit = String(explicit !== undefined);
        state.dataset.styleState = field;
      }
      if (pin) {
        pin.hidden = explicit !== undefined;
        pin.disabled = explicit !== undefined;
      }
      if (reset) reset.disabled = explicit === undefined;
    };
    syncColor("fill", "填充", explicitFill, layoutNode.fill);
    syncColor("textColor", "文字", explicitText, layoutNode.textColor);
    syncColor("borderColor", "边框", explicitBorderColor, layoutNode.borderColor);

    const widthInput = this.styleBorderWidthInputEl;
    if (widthInput) {
      widthInput.disabled = false;
      if (document.activeElement !== widthInput) {
        widthInput.value = explicitBorderWidth !== undefined ? String(explicitBorderWidth) : "";
      }
      widthInput.placeholder =
        explicitBorderWidth !== undefined
          ? "1–12"
          : layoutNode.borderEnabled
            ? `默认 ${DEFAULT_BORDER_WIDTH}`
            : "无边框";
      const widthText =
        explicitBorderWidth !== undefined
          ? `已覆盖 · ${explicitBorderWidth}`
          : layoutNode.borderEnabled
            ? `默认 · ${DEFAULT_BORDER_WIDTH}`
            : "无边框";
      if (this.styleBorderWidthStateEl) {
        this.styleBorderWidthStateEl.textContent = widthText;
        this.styleBorderWidthStateEl.dataset.explicit = String(explicitBorderWidth !== undefined);
      }
      if (this.styleBorderWidthResetEl) {
        this.styleBorderWidthResetEl.disabled = explicitBorderWidth === undefined;
      }
    }

    const shapeLabels: Record<TopicShape, string> = { rounded: "圆角矩形", rect: "直角矩形", ellipse: "椭圆" };
    for (const [shape, button] of this.styleShapeButtons) {
      const active = layoutNode.shape === shape;
      button.disabled = false;
      button.toggleClass("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    }
    if (this.styleShapeStateEl) {
      this.styleShapeStateEl.textContent =
        explicitShape !== undefined
          ? `已覆盖 · ${shapeLabels[explicitShape]}`
          : `默认 · ${shapeLabels[layoutNode.shape]}`;
      this.styleShapeStateEl.dataset.explicit = String(explicitShape !== undefined);
    }
    if (this.styleShapeResetEl) this.styleShapeResetEl.disabled = explicitShape === undefined;
    if (this.styleClearButtonEl) {
      this.styleClearButtonEl.disabled = !target?.style || Object.keys(style).length === 0;
    }
    section.dataset.editable = "true";
  }

  private commitText(id: string, text: string): void {
    const store = this.store;
    if (!store) return;
    const target = findNode(store.getState().document.root, id);
    if (!target || normalizeNewlines(target.text) === normalizeNewlines(text)) {
      this.render();
      return;
    }
    const result = store.execute({ type: "set-text", id, text });
    // 空白文本等被模型视为无修改时不触发 store 订阅重绘；编辑框已隐藏，
    // 仍需恢复画布上的普通文字渲染，避免目标主题一直空着。
    if (!result.changed) this.render();
  }

  private startEdit(id: string, selectAll = false): void {
    if (this.editingId === id) return;
    if (this.editingId) this.commitEdit();
    const node = this.layout?.nodeById.get(id);
    const editor = this.editorEl;
    if (!node || !editor) return;
    this.editingId = id;
    editor.value = node.text;
    this.render();
    editor.focus({ preventScroll: true });
    if (selectAll) editor.setSelectionRange(0, editor.value.length);
    else editor.setSelectionRange(editor.value.length, editor.value.length);
    editor.scrollTop = 0;
  }

  private commitEdit(): void {
    const id = this.editingId;
    const editor = this.editorEl;
    if (!id || !editor) return;
    const value = editor.value;
    this.editingId = null;
    this.setEditorVisible(false);
    this.commitText(id, value);
    this.focusCanvas();
  }

  private cancelEdit(): void {
    const id = this.editingId;
    if (!id) return;
    this.editingId = null;
    this.setEditorVisible(false);
    this.render();
    this.focusCanvas();
  }

  openNote(): void {
    const store = this.store;
    if (!store) return;
    const id = store.getState().selectedId;
    const node = this.layout?.nodeById.get(id);
    if (!node) return;
    if (this.editingId) this.commitEdit();
    const modal = new NoteModal(this.app, this.currentNote(id), (result) => {
      if (result.action === "save") {
        store.execute({ type: "set-note", id, note: result.note });
      } else if (result.action === "delete") {
        store.execute({ type: "set-note", id, note: "" });
      }
      this.focusCanvas();
    });
    modal.open();
  }

  private currentNote(id: string): string {
    const document = this.currentDocument();
    if (!document) return "";
    return findNode(document.root, id)?.note ?? "";
  }

  startRelationship(): void {
    const store = this.store;
    if (!store) return;
    this.relationshipSourceId = store.getState().selectedId;
    new Notice("已选关系线起点：再点另一个主题完成，按 Esc 取消。");
  }

  selectRelationship(id: string): void {
    this.selectedRelationshipId = id;
    this.selectedIds.clear();
    this.relationshipSourceId = null;
    this.render();
  }

  addBoundary(): void {
    const store = this.store;
    if (!store) return;
    const id = store.getState().selectedId;
    this.runCommand({ type: "add-boundary", topicIds: [id] });
  }

  addSummary(): void {
    const store = this.store;
    if (!store) return;
    const id = store.getState().selectedId;
    const node = findNode(store.getState().document.root, id);
    if (!node || node.children.length === 0) {
      new Notice("概要需要主题至少有一个子主题。");
      return;
    }
    this.runCommand({ type: "add-summary", parentId: id });
  }

  addCallout(): void {
    const store = this.store;
    if (!store) return;
    this.runCommand({ type: "add-callout", parentId: store.getState().selectedId });
  }

  addFloating(): void {
    const canvas = this.canvasEl;
    if (!canvas) return;
    const x = (canvas.clientWidth / 2 - this.viewport.x) / this.viewport.scale;
    const y = (canvas.clientHeight / 2 - this.viewport.y) / this.viewport.scale;
    this.runCommand({ type: "add-floating", x, y });
  }

  removeRelationshipsForSelected(): void {
    const store = this.store;
    if (!store) return;
    const id = store.getState().selectedId;
    const relationships = this.layout?.relationships.filter(
      (item) => item.fromId === id || item.toId === id,
    ) ?? [];
    for (const relationship of relationships) {
      this.runCommand({ type: "remove-relationship", id: relationship.id });
    }
  }

  removeBoundariesForSelected(): void {
    const store = this.store;
    if (!store) return;
    const id = store.getState().selectedId;
    const boundaries = this.layout?.boundaries.filter((item) => item.topicIds.includes(id)) ?? [];
    for (const boundary of boundaries) {
      this.runCommand({ type: "remove-boundary", id: boundary.id });
    }
  }

  removeSummaryForSelected(): void {
    const store = this.store;
    if (!store) return;
    const id = store.getState().selectedId;
    const node = findNode(store.getState().document.root, id);
    const summary = node?.summaries?.[0];
    if (summary) this.runCommand({ type: "remove-summary", parentId: id, id: summary.id });
  }

  removeCalloutForSelected(): void {
    const store = this.store;
    if (!store) return;
    this.runCommand({ type: "remove-callout", parentId: store.getState().selectedId });
  }

  removeFloatingForSelected(): void {
    const store = this.store;
    if (!store) return;
    const id = store.getState().selectedId;
    this.runCommand({ type: "remove-floating", id });
  }

  private onContextMenu(event: MouseEvent): void {
    event.preventDefault();
    if (this.editingId) this.commitEdit();
    const canvas = this.canvasEl;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const id = this.nodeIdAt(event.clientX - rect.left, event.clientY - rect.top);
    if (id) this.runCommand({ type: "select", id });
    const menu = new Menu();
    menu.addItem((item) =>
      item.setTitle("添加关系线").setIcon("git-branch").onClick(() => this.startRelationship()),
    );
    menu.addItem((item) =>
      item.setTitle("添加外框").setIcon("square-dashed").onClick(() => this.addBoundary()),
    );
    menu.addItem((item) =>
      item.setTitle("添加概要").setIcon("brackets").onClick(() => this.addSummary()),
    );
    menu.addItem((item) =>
      item.setTitle("添加标注").setIcon("message-square").onClick(() => this.addCallout()),
    );
    menu.addItem((item) =>
      item.setTitle("添加浮动主题").setIcon("sticky-note").onClick(() => this.addFloating()),
    );
    menu.addSeparator();
    menu.addItem((item) => item.setTitle("超链接…").setIcon("link").onClick(() => this.editLink()));
    menu.addItem((item) => item.setTitle("本地图片…").setIcon("image").onClick(() => this.addImage()));
    menu.addItem((item) => item.setTitle("附件…").setIcon("paperclip").onClick(() => this.addAttachment()));
    menu.addItem((item) => item.setTitle("音频…").setIcon("volume-2").onClick(() => this.addAudio()));
    menu.addItem((item) => item.setTitle("公式…").setIcon("sigma").onClick(() => this.editEquation()));
    menu.addItem((item) => item.setTitle("清除媒体与链接").setIcon("eraser").onClick(() => this.removeMedia()));
    menu.addSeparator();
    menu.addItem((item) =>
      item.setTitle("删除选中主题的关系线").setIcon("unlink").onClick(() => this.removeRelationshipsForSelected()),
    );
    menu.addItem((item) =>
      item.setTitle("删除选中主题的外框").setIcon("square-dashed").onClick(() => this.removeBoundariesForSelected()),
    );
    menu.addItem((item) =>
      item.setTitle("删除选中主题的概要").setIcon("brackets").onClick(() => this.removeSummaryForSelected()),
    );
    menu.addItem((item) =>
      item.setTitle("删除选中主题的标注").setIcon("message-square").onClick(() => this.removeCalloutForSelected()),
    );
    menu.addItem((item) =>
      item.setTitle("删除选中浮动主题").setIcon("trash").onClick(() => this.removeFloatingForSelected()),
    );
    menu.showAtMouseEvent(event);
  }

  private undo(): void {
    if (this.editingId) this.cancelEdit();
    if (this.store?.undo()) {
      this.render();
      this.ensureVisible(this.store.getState().selectedId);
    }
  }

  private redo(): void {
    if (this.editingId) this.cancelEdit();
    if (this.store?.redo()) {
      this.render();
      this.ensureVisible(this.store.getState().selectedId);
    }
  }

  private zoomBy(factor: number): void {
    this.zoomAt(factor / this.viewport.scale, this.canvasEl?.clientWidth ?? 0, this.canvasEl?.clientHeight ?? 0);
  }

  private zoomAt(factor: number, screenX: number, screenY: number): void {
    if (this.editingId) this.commitEdit();
    const scale = clamp(this.viewport.scale * factor, MIN_SCALE, MAX_SCALE);
    const ratio = scale / this.viewport.scale;
    this.viewport = {
      scale,
      x: screenX - (screenX - this.viewport.x) * ratio,
      y: screenY - (screenY - this.viewport.y) * ratio,
    };
    this.render();
  }

  private actualSize(): void {
    if (this.editingId) this.commitEdit();
    const canvas = this.canvasEl;
    const layout = this.layout;
    if (!canvas || !layout || !this.store) return;
    const state = this.store.getState();
    const node = layout.nodeById.get(state.selectedId) ?? layout.nodeById.get(state.document.root.id);
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return;
    this.viewport = node
      ? {
          scale: 1,
          x: width / 2 - (node.x + node.width / 2),
          y: height / 2 - (node.y + node.height / 2),
        }
      : { scale: 1, x: 0, y: 0 };
    this.render();
  }

  private fit(): void {
    if (this.editingId) this.commitEdit();
    this.fitViewport();
    this.render();
  }

  private fitViewport(): void {
    const canvas = this.canvasEl;
    const layout = this.layout;
    if (!canvas || !layout) return;
    const inspectorVisible = this.inspectorEl !== null && !this.inspectorEl.hidden;
    const narrow = canvas.clientWidth <= 760;
    const reservedRight = inspectorVisible && !narrow ? 232 : 0;
    const reservedBottom = inspectorVisible && narrow ? canvas.clientHeight * 0.36 : 0;
    const width = canvas.clientWidth - reservedRight;
    const height = canvas.clientHeight - reservedBottom;
    if (width === 0 || height === 0) return;
    const scale = clamp(
      Math.min(
        (width - FIT_PADDING * 2) / Math.max(1, layout.bounds.width),
        (height - FIT_PADDING * 2) / Math.max(1, layout.bounds.height),
      ),
      MIN_SCALE,
      1,
    );
    this.viewport = {
      scale,
      x: width / 2 - (layout.bounds.minX + layout.bounds.width / 2) * scale,
      y: height / 2 - (layout.bounds.minY + layout.bounds.height / 2) * scale,
    };
  }

  private centerRoot(): void {
    const canvas = this.canvasEl;
    const layout = this.layout;
    if (!canvas || !layout || !this.store) return;
    const root = layout.nodeById.get(this.store.getState().document.root.id);
    if (!root) return;
    this.viewport = {
      scale: this.viewport.scale,
      x: canvas.clientWidth / 2 - root.centerX * this.viewport.scale,
      y: canvas.clientHeight / 2 - root.centerY * this.viewport.scale,
    };
    this.render();
  }

  private ensureVisible(id: string): void {
    const canvas = this.canvasEl;
    const node = this.layout?.nodeById.get(id);
    if (!canvas || !node) return;
    const margin = PAN_STEP;
    const left = node.x * this.viewport.scale + this.viewport.x;
    const top = node.y * this.viewport.scale + this.viewport.y;
    const right = left + node.width * this.viewport.scale;
    const bottom = top + node.height * this.viewport.scale;
    let dx = 0;
    let dy = 0;
    if (left < margin) dx = margin - left;
    if (right > canvas.clientWidth - margin) dx = canvas.clientWidth - margin - right;
    if (top < margin) dy = margin - top;
    if (bottom > canvas.clientHeight - margin) dy = canvas.clientHeight - margin - bottom;
    if (dx !== 0 || dy !== 0) {
      this.viewport = { scale: this.viewport.scale, x: this.viewport.x + dx, y: this.viewport.y + dy };
      this.render();
    }
  }

  private focusCanvas(): void {
    this.canvasEl?.focus({ preventScroll: true });
  }

  private nodeIdAt(clientX: number, clientY: number): string | null {
    const canvas = this.canvasEl;
    const layout = this.layout;
    if (!canvas || !layout) return null;
    const rect = canvas.getBoundingClientRect();
    const x = (clientX - rect.left - this.viewport.x) / this.viewport.scale;
    const y = (clientY - rect.top - this.viewport.y) / this.viewport.scale;
    for (let index = layout.nodes.length - 1; index >= 0; index -= 1) {
      const node = layout.nodes[index]!;
      if (hitTestLayoutNode(node, x, y)) return node.id;
    }
    return null;
  }

  private pointAt(clientX: number, clientY: number): { x: number; y: number } | null {
    const canvas = this.canvasEl;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - this.viewport.x) / this.viewport.scale,
      y: (clientY - rect.top - this.viewport.y) / this.viewport.scale,
    };
  }

  private marqueeRect(): { x: number; y: number; width: number; height: number } | null {
    if (!this.marqueeState) return null;
    const start = this.pointAt(this.marqueeState.startX, this.marqueeState.startY);
    const end = this.pointAt(this.marqueeState.currentX, this.marqueeState.currentY);
    if (!start || !end) return null;
    return {
      x: Math.min(start.x, end.x),
      y: Math.min(start.y, end.y),
      width: Math.abs(end.x - start.x),
      height: Math.abs(end.y - start.y),
    };
  }

  private onPointerDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    const target = event.target as Element | null;
    this.focusCanvas();
    if (this.editingId) this.commitEdit();

    const linkTarget = target?.closest("[data-link-url]");
    if (linkTarget instanceof Element) {
      event.preventDefault();
      const url = linkTarget.getAttribute("data-link-url");
      if (url) this.openLink(url);
      return;
    }
    const attachmentTarget = target?.closest("[data-attachment-id]");
    if (attachmentTarget instanceof Element) {
      event.preventDefault();
      const id = attachmentTarget.getAttribute("data-attachment-id");
      const node = this.store && id ? findNode(this.store.getState().document.root, id) : null;
      if (node?.attachment) this.openAttachment(node.attachment.path);
      return;
    }
    const audioTarget = target?.closest("[data-audio-id]");
    if (audioTarget instanceof Element) {
      event.preventDefault();
      const id = audioTarget.getAttribute("data-audio-id");
      const node = this.store && id ? findNode(this.store.getState().document.root, id) : null;
      if (node?.audio) this.playAudio(node.audio.path);
      return;
    }

    const noteTarget = target?.closest("[data-note-id]");
    if (noteTarget instanceof Element) {
      const id = noteTarget.getAttribute("data-note-id");
      if (id) {
        this.runCommand({ type: "select", id });
        this.openNote();
        return;
      }
    }
    const collapseTarget = target?.closest("[data-collapse-id]");
    if (collapseTarget instanceof Element) {
      const id = collapseTarget.getAttribute("data-collapse-id");
      if (id) {
        this.runCommand({ type: "select", id });
        this.runCommand({ type: "toggle-collapse", id });
        return;
      }
    }

    const plusTarget = target?.closest("[data-plus-id]");
    if (plusTarget instanceof Element) {
      const id = plusTarget.getAttribute("data-plus-id");
      if (id) {
        event.preventDefault();
        const kind = plusTarget.getAttribute("data-plus-kind");
        this.runCommand({ type: "select", id });
        this.runCommand(kind === "child" ? { type: "add-child" } : { type: "add-sibling", position: "after" });
        return;
      }
    }

    const handleTarget = target?.closest("[data-relationship-handle]");
    if (handleTarget instanceof Element) {
      const relationshipId = handleTarget.getAttribute("data-relationship-id");
      const index = Number(handleTarget.getAttribute("data-relationship-handle"));
      const canvas = this.canvasEl;
      if (relationshipId && Number.isInteger(index) && canvas) {
        event.preventDefault();
        this.selectRelationship(relationshipId);
        this.relationshipHandleDrag = { pointerId: event.pointerId, relationshipId, index };
        canvas.setPointerCapture(event.pointerId);
      }
      return;
    }

    const relationshipTarget = target?.closest("[data-relationship-id]");
    if (relationshipTarget instanceof Element) {
      const relationshipId = relationshipTarget.getAttribute("data-relationship-id");
      if (relationshipId) {
        event.preventDefault();
        this.selectRelationship(relationshipId);
      }
      return;
    }

    const nodeTarget = target?.closest("[data-node-id]");
    if (nodeTarget instanceof Element) {
      const id = nodeTarget.getAttribute("data-node-id");
      if (id) {
        this.selectedRelationshipId = null;
        const source = this.relationshipSourceId;
        if (source !== null) {
          this.relationshipSourceId = null;
          this.selectedIds.clear();
          this.runCommand({ type: "select", id });
          if (id !== source) this.runCommand({ type: "add-relationship", fromId: source, toId: id });
          return;
        }
        if (event.shiftKey) {
          if (this.selectedIds.has(id)) this.selectedIds.delete(id);
          else this.selectedIds.add(id);
          this.runCommand({ type: "select", id });
          return;
        }
        const canvas = this.canvasEl;
        const document = this.store?.getState().document;
        // 按住已选中的组员 = 整组拖动；点其他主题 = 单选它。
        const group =
          document && this.selectedIds.has(id) && this.selectedIds.size > 1
            ? this.orderedSubtreeIds(this.selectedIds, document)
            : null;
        if (!group) this.selectedIds.clear();
        if (document && id === document.root.id) {
          // 中心主题不能改父子；按住它拖动时改为平移画布。
          if (canvas) {
            this.panState = {
              pointerId: event.pointerId,
              startX: event.clientX,
              startY: event.clientY,
              originX: this.viewport.x,
              originY: this.viewport.y,
            };
            canvas.setPointerCapture(event.pointerId);
            canvas.addClass("is-panning");
            canvas.style.cursor = "grabbing";
          }
          this.runCommand({ type: "select", id });
          return;
        }
        const nodeRect = nodeTarget.getBoundingClientRect();
        this.dragGrabX = Math.max(0, Math.min(1, (event.clientX - nodeRect.left) / Math.max(1, nodeRect.width)));
        this.dragGrabY = Math.max(0, Math.min(1, (event.clientY - nodeRect.top) / Math.max(1, nodeRect.height)));
        this.dragBaseLayout = this.layout;
        this.dragBaseDocument = document ?? null;
        this.dragIds = group ?? [id];
        this.dragState = {
          pointerId: event.pointerId,
          id,
          startX: event.clientX,
          startY: event.clientY,
          moved: false,
        };
        if (canvas) canvas.setPointerCapture(event.pointerId);
        // 先登记拖拽态再选中：选中触发的 ensureVisible 不能在拖拽中把画布挪走。
        this.runCommand({ type: "select", id });
      }
      return;
    }

    const canvas = this.canvasEl;
    if (!canvas) return;
    if (this.selectedRelationshipId) {
      this.selectedRelationshipId = null;
      this.render();
    }
    if (event.shiftKey) {
      this.marqueeState = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        currentX: event.clientX,
        currentY: event.clientY,
      };
      canvas.setPointerCapture(event.pointerId);
      return;
    }
    this.panState = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: this.viewport.x,
      originY: this.viewport.y,
    };
    canvas.setPointerCapture(event.pointerId);
    canvas.addClass("is-panning");
  }

  private updateDropTarget(clientX: number, clientY: number, force = false): void {
    const drag = this.dragState;
    const base = this.dragBaseLayout;
    const baseDocument = this.dragBaseDocument;
    const point = this.pointAt(clientX, clientY);
    if (!drag || !base || !baseDocument || !point) return;
    const target = resolveDropTarget({
      layout: base,
      document: baseDocument,
      point,
      excludedIds: this.draggedSubtreeIds(this.dragIds, baseDocument),
      structure: base.structure,
      scale: this.viewport.scale,
    });
    const indicator = this.buildDragIndicator(base, baseDocument, target, point);
    const changed = !force && this.dragIndicator && indicatorKey(this.dragIndicator) === indicatorKey(indicator);
    this.dropTarget = target;
    if (changed) return;
    this.dragIndicator = indicator;
    this.render();
  }

  /** 跟手卡对应的"领头节点"矩形：多选时被按住的那个；用子树外框会让卡片和落点对不上。 */
  private dragLeaderRect(layout: ChartLayout): DropRect | null {
    const node = layout.nodeById.get(this.dragIds[0] ?? "");
    if (!node) return null;
    return { x: node.x, y: node.y, width: node.width, height: node.height };
  }

  /** 把落点翻译成几何：被拖矩形 + 指针 + 假设槽位 → 胶囊/槽框/虚线框。 */
  private buildDragIndicator(
    layout: ChartLayout,
    document: NewMindDocument,
    target: DropTarget,
    point: { x: number; y: number },
  ): DropIndicator {
    const index = this.dragBaseIndex ?? buildDocumentIndex(document);
    this.dragBaseIndex = index;
    const draggedRect = draggedBounds(layout, this.dragIds);
    const leader = this.dragLeaderRect(layout);
    return dropIndicator({
      layout,
      index,
      target,
      structure: layout.structure,
      pointer: point,
      draggedRect,
      floatingSlot: leader ? floatingSlot(leader, point, this.dragGrabX, this.dragGrabY) : null,
      childSlot: target.kind === "child" ? this.hypotheticalSlot(document, target) : null,
      draggedIds: this.dragIds,
    });
  }

  /** 子级落点要"松手后会落在哪"：只跑一次临时布局，取被拖节点的矩形。 */
  private hypotheticalSlot(document: NewMindDocument, target: DropTarget): DropRect | null {
    const preview = buildDragPreview(document, this.dragIds, target);
    const layout = layoutChart(preview, this.measureText);
    return draggedBounds(layout, this.dragIds);
  }

  /** 拖到画布边缘 48px 内时按距离加速平移视口，和 XMind 一样能拖到屏幕外的远处节点。 */
  private updateDragAutoscroll(clientX: number, clientY: number): void {
    this.dragScrollPointer = { x: clientX, y: clientY };
    const canvas = this.canvasEl;
    if (!canvas || !this.dragState) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const velocity = this.dragScrollVelocity(clientX, clientY, rect);
    if (velocity.x === 0 && velocity.y === 0) {
      this.stopDragAutoscroll();
      return;
    }
    if (this.dragScrollFrame !== 0) return;
    const step = (): void => {
      this.dragScrollFrame = 0;
      const pointer = this.dragScrollPointer;
      const active = this.canvasEl;
      if (!pointer || !active || !this.dragState) return;
      const currentRect = active.getBoundingClientRect();
      if (currentRect.width === 0 || currentRect.height === 0) return;
      const next = this.dragScrollVelocity(pointer.x, pointer.y, currentRect);
      if (next.x === 0 && next.y === 0) return;
      // 边缘越靠边越快；视口反方向平移，内容朝指针方向滚动。
      this.viewport = {
        scale: this.viewport.scale,
        x: this.viewport.x - next.x,
        y: this.viewport.y - next.y,
      };
      // 视口变了只需要挪 <g>，不用重画整张图；落点若同时变化，updateDropTarget 才重画。
      this.applyViewportTransform();
      this.updateDropTarget(pointer.x, pointer.y);
      this.dragScrollFrame = window.requestAnimationFrame(step);
    };
    this.dragScrollFrame = window.requestAnimationFrame(step);
  }

  private dragScrollVelocity(clientX: number, clientY: number, rect: DOMRect): { x: number; y: number } {
    const edge = 48;
    const max = 18;
    const axis = (value: number, start: number, end: number): number => {
      if (end - start <= 0) return 0;
      const fromStart = value - start;
      const fromEnd = end - value;
      const nearest = Math.min(fromStart, fromEnd);
      if (nearest >= edge) return 0;
      const ratio = (edge - Math.max(0, nearest)) / edge;
      return fromStart < fromEnd ? -ratio * max : ratio * max;
    };
    return { x: axis(clientX, rect.left, rect.right), y: axis(clientY, rect.top, rect.bottom) };
  }

  private stopDragAutoscroll(): void {
    if (this.dragScrollFrame !== 0) window.cancelAnimationFrame(this.dragScrollFrame);
    this.dragScrollFrame = 0;
    this.dragScrollPointer = null;
  }

  private draggedSubtreeIds(ids: string[], document: NewMindDocument): Set<string> {
    const excluded = new Set<string>();
    const visit = (current: NewMindNode): void => {
      excluded.add(current.id);
      for (const child of current.children) visit(child);
      if (current.callout) visit(current.callout);
    };
    for (const id of ids) {
      const node = this.findNodeEverywhere(document, id);
      if (node) visit(node);
    }
    return excluded;
  }

  /** 多选转成可拖动的一组：按文档顺序、祖先已选则整棵带走（后代不单独再移动一次）。 */
  private orderedSubtreeIds(ids: Iterable<string>, document: NewMindDocument): string[] {
    const chosen = new Set(ids);
    const ordered: string[] = [];
    const visit = (node: NewMindNode): void => {
      if (chosen.has(node.id)) {
        ordered.push(node.id);
        return;
      }
      for (const child of node.children) visit(child);
      if (node.callout) visit(node.callout);
    };
    visit(document.root);
    for (const floating of activeSheet(document).floating ?? []) visit(floating);
    return ordered;
  }

  private findNodeEverywhere(document: NewMindDocument, id: string): NewMindNode | null {
    const inTree = findNode(document.root, id);
    if (inTree) return inTree;
    for (const floating of activeSheet(document).floating ?? []) {
      const found = findNode(floating, id);
      if (found) return found;
    }
    return null;
  }

  private clearDragPreview(): void {
    this.dropTarget = null;
    this.dragIndicator = null;
    this.dragBaseLayout = null;
    this.dragBaseDocument = null;
    this.dragBaseIndex = null;
    this.dragIds = [];
    this.dragClient = null;
  }

  /** Esc 或 pointercancel：放弃本次拖拽，画面回到拖拽前。 */
  private cancelDrag(): void {
    const drag = this.dragState;
    if (!drag) return;
    const canvas = this.canvasEl;
    if (canvas?.hasPointerCapture(drag.pointerId)) canvas.releasePointerCapture(drag.pointerId);
    this.dragState = null;
    this.stopDragAutoscroll();
    this.clearDragPreview();
    this.hideDragCard();
    this.render();
  }

  private commitDrop(
    ids: string[],
    target: DropTarget,
    released?: { point: { x: number; y: number }; rect: DropRect },
  ): void {
    const store = this.store;
    const id = ids[0];
    if (!store || !id) return;
    const group = ids.length > 1;
    if (target.kind === "floating") {
      // 跟手卡把"抓取点"保持在指针下；松手落到浮动层时，浮动主题的左上角要和抓取点对齐。
      const x = released ? released.point.x - this.dragGrabX * released.rect.width : target.x;
      const y = released ? released.point.y - this.dragGrabY * released.rect.height : target.y;
      if (group) this.runCommand({ type: "move-nodes-to-floating", ids, x, y });
      else this.runCommand({ type: "move-node-to-floating", id, x, y });
      return;
    }
    if (target.kind === "child") {
      if (group) this.runCommand({ type: "move-nodes", ids, parentId: target.parentId, index: target.index });
      else this.runCommand({ type: "move-node", id, parentId: target.parentId, index: target.index });
      return;
    }
    const document = store.getState().document;
    const anchor = this.findNodeEverywhere(document, target.anchorId);
    const parent = anchor ? findParent(document.root, target.anchorId) : null;
    if (!parent) return;
    const index = target.side === "after" ? parent.index + 1 : parent.index;
    if (group) this.runCommand({ type: "move-nodes", ids, parentId: parent.parent.id, index });
    else this.runCommand({ type: "move-node", id, parentId: parent.parent.id, index });
  }
  /** 自动平移时只挪 <g>，避免每一帧都重画整张图。 */
  private applyViewportTransform(): void {
    const group = this.svgEl?.querySelector("g");
    if (group) group.setAttribute("transform", `translate(${this.viewport.x} ${this.viewport.y}) scale(${this.viewport.scale})`);
    if (this.zoomLabelEl) this.zoomLabelEl.textContent = `${Math.round(this.viewport.scale * 100)}%`;
  }

  /** 跟手卡：DOM 元素，拖动中只改 transform，不进 SVG 场景。 */
  private showDragCard(): void {
    const canvas = this.canvasEl;
    const layout = this.dragBaseLayout;
    if (!canvas || !layout) return;
    const node = layout.nodeById.get(this.dragIds[0] ?? "");
    if (!node) return;
    this.hideDragCard();
    const card = document.createElement("div");
    card.className = "newmind-drag-card";
    const label = document.createElement("span");
    label.className = "newmind-drag-card-label";
    label.textContent = node.text || " ";
    card.appendChild(label);
    if (this.dragIds.length > 1) {
      const count = document.createElement("span");
      count.className = "newmind-drag-card-count";
      count.textContent = `+${this.dragIds.length - 1}`;
      card.appendChild(count);
    }
    canvas.appendChild(card);
    this.dragCardEl = card;
    this.styleDragCard(node);
  }

  private styleDragCard(node: LayoutNode): void {
    const card = this.dragCardEl;
    if (!card) return;
    const scale = this.viewport.scale;
    card.style.width = `${node.width * scale}px`;
    card.style.height = `${node.height * scale}px`;
    card.style.borderRadius =
      node.shape === "ellipse" ? "50%" : node.shape === "rect" ? "0px" : `${16 * scale}px`;
    card.style.padding = `0 ${node.paddingRight * scale}px 0 ${node.paddingLeft * scale}px`;
    card.style.fontSize = `${node.fontSize * scale}px`;
    card.style.lineHeight = `${node.lineHeight * scale}px`;
    card.style.fontWeight = String(node.fontWeight);
    card.style.fontFamily = node.fontFamily;
    card.style.background = node.fill;
    card.style.color = node.textColor;
    card.style.textAlign = node.align;
    // 与 SVG 的居中描边一致：outline 不参与盒模型，并向形状边界内外各展开一半线宽。
    if (node.borderEnabled) {
      card.style.outlineStyle = "solid";
      card.style.outlineWidth = `${node.borderWidth * scale}px`;
      card.style.outlineColor = node.borderColor;
      card.style.outlineOffset = `${(-node.borderWidth * scale) / 2}px`;
    } else {
      card.style.outlineStyle = "none";
      card.style.outlineWidth = "0px";
      card.style.outlineColor = "transparent";
      card.style.outlineOffset = "0px";
    }
    const label = card.querySelector<HTMLElement>(".newmind-drag-card-label");
    if (label) label.style.textAlign = node.align;
  }

  private updateDragCard(clientX: number, clientY: number): void {
    const card = this.dragCardEl;
    const layout = this.dragBaseLayout;
    const canvas = this.canvasEl;
    if (!card || !layout || !canvas) return;
    const node = layout.nodeById.get(this.dragIds[0] ?? "");
    if (!node) return;
    const rect = canvas.getBoundingClientRect();
    const left = clientX - rect.left - this.dragGrabX * node.width * this.viewport.scale;
    const top = clientY - rect.top - this.dragGrabY * node.height * this.viewport.scale;
    card.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
  }

  private hideDragCard(): void {
    this.dragCardEl?.remove();
    this.dragCardEl = null;
  }

  private onPointerMove(event: PointerEvent): void {
    const handleDrag = this.relationshipHandleDrag;
    if (handleDrag && event.pointerId === handleDrag.pointerId) {
      const store = this.store;
      const layout = this.layout;
      const point = this.pointAt(event.clientX, event.clientY);
      if (!store || !layout || !point) return;
      const sheet = activeSheet(store.getState().document);
      const relationship = (sheet.relationships ?? []).find((item) => item.id === handleDrag.relationshipId);
      if (!relationship) return;
      const from = layout.nodeById.get(relationship.fromId);
      const to = layout.nodeById.get(relationship.toId);
      if (!from || !to) return;
      const curve = relationshipCurve(from, to, relationship);
      const points = curve.controlPoints.map((handle) => ({ x: handle.x, y: handle.y }));
      if (!points[handleDrag.index]) return;
      points[handleDrag.index] = point;
      this.runCommand({ type: "set-relationship-controls", id: relationship.id, controlPoints: points });
      return;
    }
    if (this.dragState && event.pointerId === this.dragState.pointerId) {
      const dx = event.clientX - this.dragState.startX;
      const dy = event.clientY - this.dragState.startY;
      if (!this.dragState.moved && Math.hypot(dx, dy) < 4) return;
      const firstMove = !this.dragState.moved;
      this.dragState.moved = true;
      this.dragClient = { x: event.clientX, y: event.clientY };
      if (firstMove) this.showDragCard();
      this.updateDragCard(event.clientX, event.clientY);
      this.updateDragAutoscroll(event.clientX, event.clientY);
      this.updateDropTarget(event.clientX, event.clientY, firstMove);
      return;
    }
    if (this.marqueeState && event.pointerId === this.marqueeState.pointerId) {
      this.marqueeState.currentX = event.clientX;
      this.marqueeState.currentY = event.clientY;
      this.render();
      return;
    }
    if (this.panState) {
      if (event.pointerId !== this.panState.pointerId) return;
      this.viewport = {
        scale: this.viewport.scale,
        x: this.panState.originX + (event.clientX - this.panState.startX),
        y: this.panState.originY + (event.clientY - this.panState.startY),
      };
      this.render();
      return;
    }
    if (this.hoverFrame !== 0) return;
    const clientX = event.clientX;
    const clientY = event.clientY;
    this.hoverFrame = window.requestAnimationFrame(() => {
      this.hoverFrame = 0;
      const id = this.nodeIdAt(clientX, clientY);
      if (id !== this.hoveredId) {
        this.hoveredId = id;
        this.render();
      }
    });
  }

  private onPointerUp(event: PointerEvent): void {
    const handleDrag = this.relationshipHandleDrag;
    if (handleDrag && event.pointerId === handleDrag.pointerId) {
      const canvas = this.canvasEl;
      if (canvas?.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      this.relationshipHandleDrag = null;
      return;
    }
    if (this.marqueeState && event.pointerId === this.marqueeState.pointerId) {
      const rect = this.marqueeRect();
      const canvas = this.canvasEl;
      if (canvas?.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      this.marqueeState = null;
      this.selectedIds.clear();
      if (rect && this.layout && (rect.width > 4 || rect.height > 4)) {
        for (const node of this.layout.nodes) {
          if (
            node.x + node.width >= rect.x &&
            node.x <= rect.x + rect.width &&
            node.y + node.height >= rect.y &&
            node.y <= rect.y + rect.height
          ) {
            this.selectedIds.add(node.id);
          }
        }
        const first = this.selectedIds.values().next().value;
        if (first) this.runCommand({ type: "select", id: first });
      }
      this.render();
      return;
    }
    const drag = this.dragState;
    if (drag && event.pointerId === drag.pointerId) {
      const canvas = this.canvasEl;
      if (canvas?.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      const base = this.dragBaseLayout;
      const baseDocument = this.dragBaseDocument;
      const point = this.pointAt(event.clientX, event.clientY);
      this.stopDragAutoscroll();
      const ids = [...this.dragIds];
      this.dragState = null;
      // 点一下组员不拖：按 XMind 的习惯把多选收成单选。
      if (!drag.moved) {
        this.selectedIds.clear();
        this.runCommand({ type: "select", id: drag.id });
      }
      let target: DropTarget | null = null;
      let indicator: DropIndicator | null = null;
      if (drag.moved && base && baseDocument && point) {
        target = resolveDropTarget({
          layout: base,
          document: baseDocument,
          point,
          excludedIds: this.draggedSubtreeIds(ids, baseDocument),
          structure: base.structure,
          scale: this.viewport.scale,
        });
        indicator = this.buildDragIndicator(base, baseDocument, target, point);
      }
      this.hideDragCard();
      // 无效落点（如浮动主题的同级/父级槽）不提交，预览与原位完全不动。
      const dropped = drag.moved && target !== null && indicator !== null && indicator.kind !== "invalid";
      let before: Map<string, DOMRect> | null = null;
      let droppedSuccessfully = false;
      try {
        if (dropped && target) {
          before = this.captureNodeRects();
          const rect = base ? this.dragLeaderRect(base) : null;
          this.commitDrop(ids, target, rect && point ? { point, rect } : undefined);
          droppedSuccessfully = true;
        }
      } catch (error) {
        // 提交期间的异常（例如持久化/订阅者报错）不能让落点条和跟手卡停在屏幕上。
        console.error("NewMind: 拖拽落点提交失败", error);
      } finally {
        this.clearDragPreview();
        this.hideDragCard();
        this.render();
      }
      if (droppedSuccessfully && before) this.animateMovedNodes(before);
      return;
    }
    if (this.panState && event.pointerId === this.panState.pointerId) this.endPan();
  }

  private captureNodeRects(): Map<string, DOMRect> {
    const rects = new Map<string, DOMRect>();
    for (const element of this.containerEl.querySelectorAll("[data-node-id]")) {
      const id = element.getAttribute("data-node-id");
      if (id) rects.set(id, element.getBoundingClientRect());
    }
    return rects;
  }

  /** FLIP：落点确定后让所有主题从旧位置滑到新位置，接近 XMind 的自动布局动画。 */
  private animateMovedNodes(before: Map<string, DOMRect>): void {
    for (const [id, oldRect] of before) {
      const element = this.containerEl.querySelector(`[data-node-id="${id}"]`);
      if (!(element instanceof Element)) continue;
      if (typeof element.animate !== "function") continue;
      const next = element.getBoundingClientRect();
      const dx = oldRect.left - next.left;
      const dy = oldRect.top - next.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
      element.animate(
        [
          { transform: `translate(${dx}px, ${dy}px)` },
          { transform: "translate(0px, 0px)" },
        ],
        { duration: 190, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
      );
    }
  }

  private endPan(): void {
    if (!this.panState) return;
    const canvas = this.canvasEl;
    if (canvas?.hasPointerCapture(this.panState.pointerId)) {
      canvas.releasePointerCapture(this.panState.pointerId);
    }
    canvas?.removeClass("is-panning");
    if (canvas) canvas.style.cursor = "";
    this.panState = null;
  }

  private onDoubleClick(event: MouseEvent): void {
    const target = event.target as Element | null;
    const nodeTarget = target?.closest("[data-node-id]");
    if (!(nodeTarget instanceof Element)) return;
    const id = nodeTarget.getAttribute("data-node-id");
    if (id) {
      event.preventDefault();
      this.startEdit(id);
    }
  }

  private onWheel(event: WheelEvent): void {
    event.preventDefault();
    if (this.editingId) this.commitEdit();
    if (event.metaKey || event.ctrlKey) {
      const canvas = this.canvasEl;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      this.zoomAt(Math.exp(-event.deltaY * 0.002), event.clientX - rect.left, event.clientY - rect.top);
      return;
    }
    this.viewport = {
      scale: this.viewport.scale,
      x: this.viewport.x - event.deltaX,
      y: this.viewport.y - event.deltaY,
    };
    this.render();
  }

  private onEditorKeydown(event: KeyboardEvent): void {
    if (event.isComposing || this.composing) return;
    const mod = event.metaKey || event.ctrlKey;
    if (mod && !event.altKey) {
      const mark: RichTextMark | null =
        event.key.toLowerCase() === "b"
          ? { bold: true }
          : event.key.toLowerCase() === "i"
            ? { italic: true }
            : event.key.toLowerCase() === "u"
              ? { underline: true }
              : null;
      if (mark) {
        event.preventDefault();
        event.stopPropagation();
        this.applyRichMark(mark);
        return;
      }
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
        event.stopPropagation();
      this.commitEdit();
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
        event.stopPropagation();
      this.cancelEdit();
      return;
    }
    if (event.key === "Tab") {
      event.preventDefault();
        event.stopPropagation();
      this.commitEdit();
      this.runCommand({ type: "add-child" });
    }
  }

  private selectedNodeIds(): string[] {
    const store = this.store;
    if (!store) return [];
    const root = store.getState().document.root;
    const ids = this.selectedIds.size > 0 ? [...this.selectedIds] : [store.getState().selectedId];
    return ids.filter((id) => findNode(root, id) !== null);
  }

  private copySelection(cut: boolean): void {
    const store = this.store;
    if (!store) return;
    const root = store.getState().document.root;
    const nodes = this.selectedNodeIds()
      .map((id) => findNode(root, id))
      .filter((node): node is NewMindNode => node !== null)
      .map((node) => JSON.parse(JSON.stringify(node)) as NewMindNode);
    if (nodes.length === 0) return;
    this.clipboard = nodes;
    if (cut) {
      this.runCommand({ type: "delete-many", ids: this.selectedNodeIds() });
      new Notice(`已剪切 ${nodes.length} 个主题。`);
    } else {
      new Notice(`已复制 ${nodes.length} 个主题。`);
    }
  }

  private pasteSelection(): void {
    const store = this.store;
    if (!store || this.clipboard.length === 0) return;
    const parentId = store.getState().selectedId;
    const parent = findNode(store.getState().document.root, parentId);
    this.runCommand({
      type: "paste-subtrees",
      parentId,
      nodes: this.clipboard,
    });
    new Notice(`已粘贴 ${this.clipboard.length} 个主题${parent ? `到「${parent.text}」` : ""}。`);
  }

  private onWindowKeydown(event: KeyboardEvent): void {
    if (this.editingId) return;
    const eventTarget = event.target;
    if (eventTarget instanceof Element) {
      if (
        eventTarget.closest(
          'input, textarea, select, [contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]',
        )
      ) {
        return;
      }
      if (
        eventTarget.closest(".newmind-inspector button, .newmind-format-bar button") &&
        !(event.ctrlKey || event.metaKey)
      ) {
        return;
      }
    }
    if (!this.isActiveView()) return;
    if (document.querySelector(".modal-container") !== null) return;
    const store = this.store;
    if (!store) return;

    if (event.key === "Escape" && this.dragState?.moved) {
      event.preventDefault();
      event.stopPropagation();
      this.cancelDrag();
      return;
    }

    if (event.key === "Escape" && this.relationshipSourceId !== null) {
      event.preventDefault();
      event.stopPropagation();
      this.relationshipSourceId = null;
      new Notice("已取消关系线。");
      return;
    }

    if (event.key === "Escape" && this.selectedRelationshipId !== null) {
      event.preventDefault();
      event.stopPropagation();
      this.selectedRelationshipId = null;
      this.render();
      return;
    }

    const mod = event.metaKey || event.ctrlKey;
    const key = event.key;

    // 中文 / 日文输入法组字期间的按键交给输入法，否则回车会被当成「新建同级节点」。
    if (event.isComposing) return;

    if (this.findBarEl && this.findBarEl.hidden === false && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      this.closeFind();
      return;
    }

    if (this.zenMode && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      this.toggleZen();
      return;
    }

    const action = matchShortcut(event, this.platform);
    if (action !== null) {
      event.preventDefault();
      event.stopPropagation();
      this.runShortcut(action);
      return;
    }

    if (mod && !event.altKey) {
      const lower = key.toLowerCase();
      if (lower === "f") {
        event.preventDefault();
        event.stopPropagation();
        this.openFind();
        return;
      }
      if (lower === "c") {
        event.preventDefault();
        event.stopPropagation();
        this.copySelection(false);
        return;
      }
      if (lower === "x") {
        event.preventDefault();
        event.stopPropagation();
        this.copySelection(true);
        return;
      }
      if (lower === "v") {
        event.preventDefault();
        event.stopPropagation();
        this.pasteSelection();
        return;
      }
    }

    // 没被快捷键表认下的组合键原样放行：Obsidian 的全局命令、系统的 Win+… 都还要用。
    if (mod || event.altKey) return;

    switch (key) {
      case "Tab":
        event.preventDefault();
        event.stopPropagation();
        this.runCommand({ type: "add-child" });
        return;
      case "Enter":
        event.preventDefault();
        event.stopPropagation();
        this.runCommand({ type: "add-sibling", position: event.shiftKey ? "before" : "after" });
        return;
      case "Delete":
        event.preventDefault();
        event.stopPropagation();
        if (this.selectedRelationshipId) {
          const id = this.selectedRelationshipId;
          this.selectedRelationshipId = null;
          this.runCommand({ type: "remove-relationship", id });
        } else if (this.selectedIds.size > 0) this.runCommand({ type: "delete-many", ids: [...this.selectedIds] });
        else this.runCommand({ type: "delete" });
        return;
      case "Backspace":
        // 与 XMind 一致：只删当前节点，子节点提升到父级；删整棵子树用 Delete。
        event.preventDefault();
        event.stopPropagation();
        this.runCommand({ type: "delete-single" });
        return;
      case "ArrowUp":
      case "ArrowDown":
      case "ArrowLeft":
      case "ArrowRight": {
        event.preventDefault();
        event.stopPropagation();
        const direction: NavigationDirection =
          key === "ArrowUp" ? "up" : key === "ArrowDown" ? "down" : key === "ArrowLeft" ? "left" : "right";
        this.runCommand({ type: "navigate", direction });
        this.ensureVisible(store.getState().selectedId);
        return;
      }
      case " ":
        event.preventDefault();
        event.stopPropagation();
        this.startEdit(store.getState().selectedId);
        return;
      default:
        return;
    }
  }

  /** 把快捷键表里的动作落到视图方法上；按键本身长什么样由 keymap 决定。 */
  private runShortcut(action: ShortcutId): void {
    switch (action) {
      case "undo":
        this.undo();
        return;
      case "redo":
        this.redo();
        return;
      case "toggle-collapse":
        this.runCommand({ type: "toggle-collapse" });
        return;
      case "toggle-all-collapse":
        this.runCommand({ type: "toggle-all-collapse" });
        return;
      case "open-note":
        this.openNote();
        return;
      case "insert-parent":
        this.runCommand({ type: "insert-parent" });
        return;
      case "center-root":
        this.centerRoot();
        return;
      case "zoom-in":
        this.zoomBy(1.1);
        return;
      case "zoom-out":
        this.zoomBy(0.9);
        return;
      case "actual-size":
        this.actualSize();
        return;
      case "fit":
        this.fit();
        return;
      case "reorder-up":
        this.runCommand({ type: "reorder", direction: -1 });
        return;
      case "reorder-down":
        this.runCommand({ type: "reorder", direction: 1 });
        return;
      case "add-relationship":
        this.startRelationship();
        return;
      case "add-boundary":
        this.addBoundary();
        return;
      case "add-image":
        this.addImage();
        return;
      case "edit-link":
        this.editLink();
        return;
    }
  }

  private isActiveView(): boolean {
    const workspace = this.app.workspace;
    // getActiveViewOfType 在"最近活跃的同类视图"上也会命中：用户切到 Markdown 源码后，
    // 已经不显示的旧图视图仍会被当成活跃视图，快捷键就会作用在看不见的画布上。
    if (workspace.activeLeaf !== this.leaf) {
      return this.containerEl.contains(document.activeElement);
    }
    return workspace.getActiveViewOfType(NewMindView) === this;
  }
}
