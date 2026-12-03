import { Modal, type App } from "obsidian";
import type { ChartStore } from "../model/chart-store";
import { pitchFrames, type PitchFrame } from "../model/outliner";

export class PitchModal extends Modal {
  private frames: PitchFrame[] = [];
  private index = 0;
  private stageEl: HTMLElement | null = null;
  private counterEl: HTMLElement | null = null;

  constructor(
    app: App,
    private readonly store: ChartStore,
  ) {
    super(app);
  }

  onOpen(): void {
    this.modalEl.addClass("newmind-pitch-modal");
    this.titleEl.setText("演示");
    this.frames = pitchFrames(this.store.getState().document);
    this.stageEl = this.contentEl.createDiv({ cls: "newmind-pitch-stage" });
    const controls = this.contentEl.createDiv({ cls: "newmind-pitch-controls" });
    const previous = controls.createEl("button", { text: "上一页", attr: { type: "button" } });
    previous.addEventListener("click", () => this.jump(-1));
    this.counterEl = controls.createSpan({ cls: "newmind-pitch-counter" });
    const next = controls.createEl("button", { text: "下一页", attr: { type: "button" } });
    next.addEventListener("click", () => this.jump(1));
    this.scope.register([], "ArrowRight", (event) => {
      event.preventDefault();
      this.jump(1);
      return false;
    });
    this.scope.register([], "ArrowLeft", (event) => {
      event.preventDefault();
      this.jump(-1);
      return false;
    });
    this.renderFrame();
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private jump(delta: number): void {
    if (this.frames.length === 0) return;
    const next = Math.min(Math.max(this.index + delta, 0), this.frames.length - 1);
    if (next === this.index) return;
    this.index = next;
    this.renderFrame();
  }

  private renderFrame(): void {
    if (!this.stageEl) return;
    this.stageEl.empty();
    const frame = this.frames[this.index];
    if (!frame) {
      this.stageEl.createDiv({ cls: "newmind-pitch-empty", text: "这张画布还没有主题。" });
      return;
    }
    this.stageEl.createDiv({
      cls: "newmind-pitch-breadcrumb",
      text: frame.path.slice(0, -1).join(" / ") || "中心主题",
    });
    this.stageEl.createDiv({
      cls: frame.depth === 0 ? "newmind-pitch-title is-root" : "newmind-pitch-title",
      text: frame.text,
    });
    if (frame.note) this.stageEl.createDiv({ cls: "newmind-pitch-note", text: frame.note });
    this.stageEl.createDiv({
      cls: "newmind-pitch-meta",
      text: frame.childCount > 0 ? `${frame.childCount} 个直接子主题` : "叶子主题",
    });
    this.counterEl?.setText(`${this.index + 1} / ${this.frames.length}`);
  }
}
