import { App, Component, Modal } from "obsidian";
import { bindNoteLinkHandling, renderNoteMarkdown } from "./markdown-note";

export type NoteOverviewEntry = {
  id: string;
  title: string;
  note: string;
  /** 传给 Obsidian 渲染的 Markdown 源；缺省用 note 本身。 */
  markdown?: string;
};

/**
 * 「备注总览」：把所有带备注的主题收在一张列表里，每条用 Obsidian 渲染器预览 Markdown。
 * 点主题标题（或行内非链接区域）跳回画布；[[双链]]、![[嵌入]] 与外部链接按 Obsidian 语义打开。
 */
export class NotesOverviewModal extends Modal {
  private readonly entries: NoteOverviewEntry[];
  private readonly onPick: (id: string) => void;
  private readonly sourcePath: string;
  private readonly renderComponent = new Component();

  constructor(
    app: App,
    entries: NoteOverviewEntry[],
    onPick: (id: string) => void,
    sourcePath = "",
  ) {
    super(app);
    this.entries = entries;
    this.onPick = onPick;
    this.sourcePath = sourcePath;
  }

  override onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("newmind-notes-overview");
    this.renderComponent.load();
    bindNoteLinkHandling(this.app, contentEl, () => this.sourcePath, this.renderComponent);
    contentEl.createEl("h2", { text: "备注总览" });
    if (this.entries.length === 0) {
      contentEl.createEl("p", { cls: "newmind-notes-empty", text: "这张图还没有任何备注。" });
      return;
    }
    const list = contentEl.createDiv({ cls: "newmind-notes-list" });
    for (const entry of this.entries) {
      const row = list.createDiv({ cls: "newmind-notes-row" });
      row.setAttribute("data-note-topic-id", entry.id);
      const pick = (): void => {
        this.onPick(entry.id);
        this.close();
      };
      const title = row.createEl("button", {
        cls: "newmind-notes-title",
        text: entry.title || "未命名主题",
        attr: { type: "button", "aria-label": `跳转到主题：${entry.title || "未命名主题"}` },
      });
      title.addEventListener("click", (event) => {
        event.stopPropagation();
        pick();
      });
      const body = row.createDiv({ cls: "newmind-notes-body markdown-rendered" });
      // 点击列表里的双链/嵌入链接时交给 Obsidian 打开，不触发跳回主题。
      row.addEventListener("click", (event) => {
        if (event.target instanceof Element && event.target.closest("a")) return;
        pick();
      });
      void renderNoteMarkdown(this.app, entry.markdown ?? entry.note, body, this.sourcePath, this.renderComponent);
    }
  }

  override onClose(): void {
    this.renderComponent.unload();
    this.contentEl.empty();
  }
}
