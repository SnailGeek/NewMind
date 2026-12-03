import { Modal, Setting, type App } from "obsidian";

/** 一个只收一行文本的小弹窗，用于图片/链接/附件/音频/公式地址。 */
export class TextPromptModal extends Modal {
  private input: HTMLInputElement | null = null;
  private resolved = false;

  constructor(
    app: App,
    private readonly title: string,
    private readonly placeholder: string,
    private readonly initialValue: string,
    private readonly onSubmit: (value: string) => void,
  ) {
    super(app);
  }

  onOpen(): void {
    this.setTitle(this.title);
    this.modalEl.addClass("newmind-text-modal");
    this.input = this.contentEl.createEl("input", {
      cls: "newmind-text-input",
      attr: { type: "text", placeholder: this.placeholder },
    });
    this.input.value = this.initialValue;

    const actions = new Setting(this.contentEl);
    actions.addButton((button) => button.setButtonText("取消").onClick(() => this.close()));
    actions.addButton((button) =>
      button
        .setButtonText("确定")
        .setCta()
        .onClick(() => this.finish()),
    );

    this.input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        this.finish();
      }
    });
    window.setTimeout(() => this.input?.focus(), 0);
  }

  onClose(): void {
    this.contentEl.empty();
    this.resolved = true;
  }

  private finish(): void {
    if (this.resolved) return;
    this.resolved = true;
    this.onSubmit(this.input?.value.trim() ?? "");
    this.close();
  }
}
