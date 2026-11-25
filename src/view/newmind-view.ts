import { Notice, TextFileView, setIcon, type WorkspaceLeaf } from "obsidian";
import { ChartStore, type ChartCommand, type ChartCommandResult, type NavigationDirection } from "../model/chart-store";
import { NewMindFormatError, normalizeNewlines, type NewMindDocument, type NewMindNode } from "../model/document";
import { parseNewMindMarkdown, serializeNewMindMarkdown } from "../model/file-format";
import { buildScene, type ChartScene } from "../render/scene";
import { paintScene } from "../render/svg-painter";
import {
  CANVAS_COLOR,
  createTextMeasurer,
  layoutChart,
  type ChartLayout,
  type LayoutNode,
  type MeasureText,
} from "../layout/layout-chart";
import { NoteModal } from "./note-modal";
import { debugLog } from "../debug-log";

export const VIEW_TYPE_NEWMIND = "newmind-chart";

type Viewport = { scale: number; x: number; y: number };

const MIN_SCALE = 0.2;
const MAX_SCALE = 3;
const FIT_PADDING = 72;
const PAN_STEP = 80;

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
  private error: { message: string; detail: string } | null = null;
  private conflictDiskText: string | null = null;
  private viewport: Viewport = { scale: 1, x: 0, y: 0 };
  private hoveredId: string | null = null;
  private editingId: string | null = null;
  private needsInitialFit = false;

  private readonly measureText: MeasureText;
  private rootEl: HTMLElement | null = null;
  private svgEl: SVGSVGElement | null = null;
  private canvasEl: HTMLElement | null = null;
  private editorEl: HTMLTextAreaElement | null = null;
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

  constructor(leaf: WorkspaceLeaf, measureText: MeasureText = createTextMeasurer()) {
    super(leaf);
    this.measureText = measureText;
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

    this.undoButton = addTool("undo-2", "撤销（⌘Z）", () => this.undo());
    this.redoButton = addTool("redo-2", "重做（⇧⌘Z）", () => this.redo());
    addTool("zoom-out", "缩小（⌘−）", () => this.zoomBy(0.9));
    this.zoomLabelEl = toolbar.createSpan({ cls: "newmind-zoom-label", text: "100%" });
    addTool("zoom-in", "放大（⌘=）", () => this.zoomBy(1.1));
    addTool("maximize", "适应画布（⇧⌘0）", () => this.fit());
    addTool("crosshair", "回到中心主题（⌘R）", () => this.centerRoot());
    this.noteButton = addTool("sticky-note", "编辑备注（⇧⌘N）", () => this.openNote());

    this.statusEl = toolbar.createSpan({ cls: "newmind-status" });

    const canvas = root.createDiv({ cls: "newmind-canvas-wrap" });
    this.canvasEl = canvas;
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "application");
    canvas.setAttribute("aria-label", "NewMind 逻辑图画布。Tab 新建子节点，回车新建同级节点。");

    const svg = canvas.createSvg("svg", { cls: "newmind-svg", attr: { "aria-hidden": "true" } });
    this.svgEl = svg;

    const editor = canvas.createEl("textarea", {
      cls: "newmind-node-editor",
      attr: { "aria-label": "编辑节点文本", rows: "1", spellcheck: "false" },
    });
    editor.hidden = true;
    this.editorEl = editor;

    this.buildBanner(root);
    this.buildErrorPanel(root);

    this.registerDomEvent(canvas, "pointerdown", (event) => this.onPointerDown(event));
    this.registerDomEvent(canvas, "pointermove", (event) => this.onPointerMove(event));
    this.registerDomEvent(canvas, "pointerup", (event) => this.onPointerUp(event));
    this.registerDomEvent(canvas, "pointercancel", () => this.endPan());
    this.registerDomEvent(canvas, "dblclick", (event) => this.onDoubleClick(event));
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
    this.rootEl?.remove();
    this.rootEl = null;
    this.svgEl = null;
    this.canvasEl = null;
    this.editorEl = null;
  }

  clear(): void {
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
      const document = parseNewMindMarkdown(data);
      const firstLoad = this.store === null;
      this.store = new ChartStore(document, undefined);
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
    this.updateStatus();
    if (clear) this.clear();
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
    const store = this.store;
    if (!store) {
      this.svgEl?.replaceChildren();
      this.updateStatus();
      return;
    }
    this.layout = layoutChart(store.getState().document, this.measureText);
    if (this.needsInitialFit) {
      this.needsInitialFit = false;
      this.fitViewport();
    }
    const scene = buildScene(this.layout, {
      selectedId: store.getState().selectedId,
      hoveredId: this.hoveredId,
      editingId: this.editingId,
    });
    this.paint(scene);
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
    editor.style.borderRadius = `${16 * this.viewport.scale}px`;
    this.applyEditorMetrics(node);
  }

  private applyEditorMetrics(node: LayoutNode): void {
    const editor = this.editorEl;
    if (!editor) return;
    const scale = this.viewport.scale;
    const available = Math.max(40, node.width - 24);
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
    this.statusEl.textContent = payload === this.baseline ? "已保存" : "未保存的更改";
  }

  /** 命令面板也走这条路：内部快捷键与 Obsidian 命令必须完全同一套行为。 */
  runCommand(command: ChartCommand): ChartCommandResult | null {
    const store = this.store;
    if (!store) return null;
    if (this.editingId) this.commitEdit();
    const result = store.execute(command);
    if (result.changed) {
      if (result.editNodeId) this.startEdit(result.editNodeId, result.editSelectAll === true);
      else this.ensureVisible(store.getState().selectedId);
      this.render();
    }
    return result;
  }

  private commitText(id: string, text: string): void {
    const store = this.store;
    if (!store) return;
    const target = findNode(store.getState().document.root, id);
    if (!target || normalizeNewlines(target.text) === normalizeNewlines(text)) {
      this.render();
      return;
    }
    store.execute({ type: "set-text", id, text });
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
    debugLog("openNote");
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
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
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
      if (x >= node.x && x <= node.x + node.width && y >= node.y && y <= node.y + node.height) return node.id;
    }
    return null;
  }

  private onPointerDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    const target = event.target as Element | null;
    this.focusCanvas();
    if (this.editingId) this.commitEdit();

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

    const nodeTarget = target?.closest("[data-node-id]");
    if (nodeTarget instanceof Element) {
      const id = nodeTarget.getAttribute("data-node-id");
      if (id) this.runCommand({ type: "select", id });
      return;
    }

    const canvas = this.canvasEl;
    if (!canvas) return;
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

  private onPointerMove(event: PointerEvent): void {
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
    if (this.panState && event.pointerId === this.panState.pointerId) this.endPan();
  }

  private endPan(): void {
    if (!this.panState) return;
    const canvas = this.canvasEl;
    if (canvas?.hasPointerCapture(this.panState.pointerId)) {
      canvas.releasePointerCapture(this.panState.pointerId);
    }
    canvas?.removeClass("is-panning");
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

  private onWindowKeydown(event: KeyboardEvent): void {
    if (this.isActiveView() && !this.editingId) {
      debugLog(
        `key ${event.key} code=${event.code} mod=${event.metaKey || event.ctrlKey} shift=${event.shiftKey} ` +
          `alt=${event.altKey} modal=${document.querySelector(".modal-container") !== null} ` +
          `defaultPrevented=${event.defaultPrevented}`,
      );
    }
    if (this.editingId) return;
    if (!this.isActiveView()) return;
    if (document.querySelector(".modal-container") !== null) return;
    const store = this.store;
    if (!store) return;

    const mod = event.metaKey || event.ctrlKey;
    const key = event.key;

    if (event.altKey && !mod && (key === "ArrowUp" || key === "ArrowDown")) {
      event.preventDefault();
        event.stopPropagation();
      this.runCommand({ type: "reorder", direction: key === "ArrowUp" ? -1 : 1 });
      return;
    }

    if (mod) {
      const lower = key.toLowerCase();
      if (lower === "z") {
        event.preventDefault();
        event.stopPropagation();
        if (event.shiftKey) this.redo();
        else this.undo();
        return;
      }
      if (key === "/" || key === "?" || event.code === "Slash") {
        event.preventDefault();
        event.stopPropagation();
        this.runCommand(event.shiftKey ? { type: "toggle-all-collapse" } : { type: "toggle-collapse" });
        return;
      }
      if (key === "Enter") {
        // 插入父主题：把选中节点包一层。XMind 官方文档没记录这个快捷键，这里按 ⌘Enter 自定义。
        event.preventDefault();
        event.stopPropagation();
        this.runCommand({ type: "insert-parent" });
        return;
      }
      if (lower === "r") {
        event.preventDefault();
        event.stopPropagation();
        this.centerRoot();
        return;
      }
      if (key === "=" || key === "+") {
        event.preventDefault();
        event.stopPropagation();
        this.zoomBy(1.1);
        return;
      }
      if (key === "-" || key === "_") {
        event.preventDefault();
        event.stopPropagation();
        this.zoomBy(0.9);
        return;
      }
      if (key === "0" || key === ")" || event.code === "Digit0") {
        event.preventDefault();
        event.stopPropagation();
        // XMind 的 ⌘0 是「实际大小」(100%)；「适应画布」官方没有快捷键，这里给 ⇧⌘0。
        if (event.shiftKey) this.fit();
        else this.actualSize();
        return;
      }
      return;
    }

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
        this.runCommand({ type: "delete" });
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

