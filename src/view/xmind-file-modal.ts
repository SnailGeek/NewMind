import { Modal, type App, type TFile } from "obsidian";

/** 从 vault 里挑一个文件。 */
export class XMindFileModal extends Modal {
  private listEl: HTMLElement | null = null;

  constructor(
    app: App,
    private readonly files: TFile[],
    private readonly onChoose: (file: TFile) => void,
    private readonly heading = "导入 .xmind",
    private readonly placeholder = "搜索 vault 中的 .xmind 文件",
  ) {
    super(app);
  }

  onOpen(): void {
    this.setTitle(this.heading);
    const input = this.contentEl.createEl("input", {
      cls: "newmind-text-input",
      attr: { type: "search", placeholder: this.placeholder },
    });
    this.listEl = this.contentEl.createDiv({ cls: "newmind-xmind-list" });
    const render = (query: string): void => {
      if (!this.listEl) return;
      this.listEl.empty();
      const needle = query.trim().toLowerCase();
      const matches = needle
        ? this.files.filter((file) => file.path.toLowerCase().includes(needle))
        : this.files;
      if (matches.length === 0) {
        this.listEl.createDiv({ cls: "newmind-suggest-hint", text: "没有匹配的 .xmind 文件" });
        return;
      }
      for (const file of matches.slice(0, 100)) {
        const button = this.listEl.createEl("button", {
          cls: "newmind-xmind-item",
          attr: { type: "button" },
        });
        button.createDiv({ text: file.basename });
        button.createDiv({ cls: "newmind-suggest-hint", text: file.path });
        button.addEventListener("click", () => {
          this.close();
          this.onChoose(file);
        });
      }
    };
    input.addEventListener("input", () => render(input.value));
    render("");
    window.setTimeout(() => input.focus(), 0);
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
