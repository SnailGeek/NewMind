import { Component, Modal, Setting, type App } from "obsidian";
import { bindNoteLinkHandling, renderNoteMarkdown } from "./markdown-note";

export type NoteModalResult = { action: "save"; note: string } | { action: "delete" } | { action: "cancel" };

/** 输入停顿多久后刷新预览；避免每个击键都重渲染（尤其是含嵌入的备注）。 */
const NOTE_PREVIEW_DEBOUNCE_MS = 150;

/**
 * 备注弹窗：左边编辑 Markdown 原文，右边用 Obsidian 官方渲染器实时预览。
 * 备注以 Markdown 原文保存；`[[双链]]`、`![[嵌入]]`、列表、代码、粗斜体都由渲染器处理。
 * 渲染按轮次创建新的 Component：替换上一轮前先 unload，避免嵌入与后处理子组件累积。
 */
export class NoteModal extends Modal {
  private textarea: HTMLTextAreaElement | null = null;
  private previewEl: HTMLElement | null = null;
  /** 弹窗级生命周期：承载链接点击等 DOM 监听，关闭时统一卸载。 */
  private readonly lifecycle = new Component();
  /** 当前预览轮次的渲染 Component；每次替换前先卸载。 */
  private renderComponent: Component | null = null;
  private previewVersion = 0;
  private previewTimer: number | null = null;
  private previewChain: Promise<void> = Promise.resolve();
  private resolved = false;

  constructor(
    app: App,
    private readonly initialNote: string,
    private readonly onResult: (result: NoteModalResult) => void,
    private readonly sourcePath = "",
  ) {
    super(app);
  }

  onOpen(): void {
    this.setTitle("备注");
    this.modalEl.addClass("newmind-note-modal");
    this.lifecycle.load();

    const description = this.contentEl.createEl("p", {
      text: "备注按 Markdown 保存：支持列表、代码、**粗体**、*斜体*、[[双链]] 与 ![[嵌入]]；右侧实时预览，空备注会自动移除。",
      cls: "newmind-note-hint",
    });
    description.setAttribute("aria-live", "polite");

    const editor = this.contentEl.createDiv({ cls: "newmind-note-editor" });
    this.textarea = editor.createEl("textarea", {
      cls: "newmind-note-input",
      attr: {
        rows: "8",
        placeholder: "写点提示、链接或补充说明；支持 Markdown 与 [[双链]]",
        "aria-label": "备注 Markdown 原文",
      },
    });
    this.textarea.value = this.initialNote;

    const previewPane = editor.createDiv({ cls: "newmind-note-preview-pane" });
    previewPane.createDiv({ cls: "newmind-note-preview-label", text: "预览" });
    this.previewEl = previewPane.createDiv({
      cls: "newmind-note-preview markdown-rendered",
      attr: { "aria-label": "备注预览" },
    });

    bindNoteLinkHandling(this.app, this.contentEl, () => this.sourcePath, this.lifecycle);

    const actions = new Setting(this.contentEl).setClass("newmind-note-actions");
    actions.addButton((button) =>
      button.setButtonText("删除备注").onClick(() => {
        this.finish({ action: "delete" });
      }),
    );
    actions.addButton((button) =>
      button.setButtonText("取消").onClick(() => {
        this.finish({ action: "cancel" });
      }),
    );
    actions.addButton((button) =>
      button
        .setButtonText("保存备注")
        .setCta()
        .onClick(() => {
          this.finish({ action: "save", note: this.textarea?.value ?? "" });
        }),
    );

    this.textarea.addEventListener("input", () => this.schedulePreview(NOTE_PREVIEW_DEBOUNCE_MS));
    this.textarea.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        this.finish({ action: "save", note: this.textarea?.value ?? "" });
      }
    });
    this.schedulePreview(0);
    window.setTimeout(() => this.textarea?.focus(), 0);
  }

  onClose(): void {
    this.previewVersion += 1;
    if (this.previewTimer !== null) {
      window.clearTimeout(this.previewTimer);
      this.previewTimer = null;
    }
    this.previewEl = null;
    this.textarea = null;
    this.disposeRenderComponent();
    this.lifecycle.unload();
    this.contentEl.empty();
    if (!this.resolved) {
      this.resolved = true;
      this.onResult({ action: "cancel" });
    }
  }

  /** 防抖 + 单飞（latest-wins）：渲染队列串行，过期轮次在排队时直接跳过。 */
  private schedulePreview(delayMs: number): void {
    const version = ++this.previewVersion;
    const source = this.textarea?.value ?? "";
    if (this.previewTimer !== null) window.clearTimeout(this.previewTimer);
    this.previewTimer = window.setTimeout(() => {
      this.previewTimer = null;
      this.enqueuePreview(version, source);
    }, delayMs);
  }

  private enqueuePreview(version: number, source: string): void {
    this.previewChain = this.previewChain.then(async () => {
      if (version !== this.previewVersion) return;
      const target = this.previewEl;
      if (!target) return;
      this.disposeRenderComponent();
      if (source.trim() === "") {
        target.empty();
        target.createEl("p", { cls: "newmind-note-preview-empty", text: "还没有内容。" });
        return;
      }
      const component = new Component();
      component.load();
      this.renderComponent = component;
      await renderNoteMarkdown(this.app, source, target, this.sourcePath, component);
    });
  }

  private disposeRenderComponent(): void {
    this.renderComponent?.unload();
    this.renderComponent = null;
  }

  private finish(result: NoteModalResult): void {
    if (this.resolved) return;
    this.resolved = true;
    this.onResult(result);
    this.close();
  }
}
