import { Modal, Setting, type App } from "obsidian";

export type NoteModalResult = { action: "save"; note: string } | { action: "delete" } | { action: "cancel" };

export class NoteModal extends Modal {
  private textarea: HTMLTextAreaElement | null = null;
  private resolved = false;

  constructor(
    app: App,
    private readonly initialNote: string,
    private readonly onResult: (result: NoteModalResult) => void,
  ) {
    super(app);
  }

  onOpen(): void {
    this.setTitle("备注");
    this.modalEl.addClass("newmind-note-modal");

    const description = this.contentEl.createEl("p", {
      text: "备注只保存纯文本，可以换行。空备注会自动移除。",
      cls: "newmind-note-hint",
    });
    description.setAttribute("aria-live", "polite");

    this.textarea = this.contentEl.createEl("textarea", {
      cls: "newmind-note-input",
      attr: { rows: "8", placeholder: "写点提示、链接或补充说明" },
    });
    this.textarea.value = this.initialNote;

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

    this.textarea.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        this.finish({ action: "save", note: this.textarea?.value ?? "" });
      }
    });
    window.setTimeout(() => this.textarea?.focus(), 0);
  }

  onClose(): void {
    this.contentEl.empty();
    if (!this.resolved) {
      this.resolved = true;
      this.onResult({ action: "cancel" });
    }
  }

  private finish(result: NoteModalResult): void {
    if (this.resolved) return;
    this.resolved = true;
    this.onResult(result);
    this.close();
  }
}
