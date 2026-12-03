import { Modal, type App } from "obsidian";
import type { ChartStore } from "../model/chart-store";
import { indentTopic, outlineRows, outdentTopic } from "../model/outliner";

export class OutlinerModal extends Modal {
  private listEl: HTMLElement | null = null;
  private focusId: string | null = null;

  constructor(
    app: App,
    private readonly store: ChartStore,
    private readonly onChange: () => void,
  ) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText("大纲");
    this.listEl = this.contentEl.createDiv({ cls: "newmind-outliner" });
    this.renderRows();
  }

  onClose(): void {
    this.contentEl.empty();
    this.onChange();
  }

  private renderRows(): void {
    if (!this.listEl) return;
    this.listEl.empty();
    const rows = outlineRows(this.store.getState().document);
    for (const row of rows) {
      const line = this.listEl.createDiv({ cls: "newmind-outliner-row" });
      line.style.paddingLeft = `${row.depth * 18}px`;
      const dot = line.createSpan({ cls: "newmind-outliner-dot", text: row.depth === 0 ? "●" : "•" });
      if (row.hasChildren) dot.addClass("is-parent");
      const input = line.createEl("input", {
        cls: "newmind-outliner-input",
        attr: { type: "text", value: row.text, "aria-label": `大纲主题：${row.text}` },
      });
      input.dataset.id = row.id;
      input.addEventListener("input", () => {
        this.store.execute({ type: "set-text", id: row.id, text: input.value });
        this.onChange();
      });
      input.addEventListener("keydown", (event) => {
        if (event.key === "Tab") {
          event.preventDefault();
          const moved = event.shiftKey ? outdentTopic(this.store, row.id) : indentTopic(this.store, row.id);
          if (moved) {
            this.focusId = row.id;
            this.onChange();
            this.renderRows();
          }
          return;
        }
        if (event.key === "Enter") {
          event.preventDefault();
          const index = rows.findIndex((entry) => entry.id === row.id);
          const next = rows[index + 1];
          if (next) this.focusRow(next.id);
        }
      });
      if (row.id === this.focusId) {
        window.setTimeout(() => {
          input.focus();
          input.select();
        }, 0);
      }
    }
  }

  private focusRow(id: string): void {
    const input = this.listEl?.querySelector<HTMLInputElement>(`input[data-id="${id}"]`);
    input?.focus();
    input?.select();
  }
}
