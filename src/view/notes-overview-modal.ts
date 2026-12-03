import { App, Modal } from "obsidian";

export type NoteOverviewEntry = {
  id: string;
  title: string;
  note: string;
};

/** 「备注总览」：把所有带备注的主题收在一张列表里，点一条就跳回画布。 */
export class NotesOverviewModal extends Modal {
  private readonly entries: NoteOverviewEntry[];
  private readonly onPick: (id: string) => void;

  constructor(app: App, entries: NoteOverviewEntry[], onPick: (id: string) => void) {
    super(app);
    this.entries = entries;
    this.onPick = onPick;
  }

  override onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("newmind-notes-overview");
    contentEl.createEl("h2", { text: "备注总览" });
    if (this.entries.length === 0) {
      contentEl.createEl("p", { cls: "newmind-notes-empty", text: "这张图还没有任何备注。" });
      return;
    }
    const list = contentEl.createDiv({ cls: "newmind-notes-list" });
    for (const entry of this.entries) {
      const row = list.createDiv({ cls: "newmind-notes-row" });
      row.createDiv({ cls: "newmind-notes-title", text: entry.title || "未命名主题" });
      row.createDiv({ cls: "newmind-notes-body", text: entry.note });
      row.tabIndex = 0;
      row.setAttribute("role", "button");
      const pick = (): void => {
        this.onPick(entry.id);
        this.close();
      };
      row.addEventListener("click", pick);
      row.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          pick();
        }
      });
    }
  }

  override onClose(): void {
    this.contentEl.empty();
  }
}
