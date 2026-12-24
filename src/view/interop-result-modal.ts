import { Modal, Notice, type App } from "obsidian";

export type InteropResultKind = "import" | "export";

export type InteropResult = {
  kind: InteropResultKind;
  /** 已完成的操作结果，不含警告条数，例如“已导入 2 张画布”。 */
  summary: string;
  /** 互导生产者提供的完整警告列表；展示层不截断、不重排。 */
  warnings: readonly string[];
  /** 关闭后恢复焦点的安全目标；调用时再解析当前活跃视图，避免持有已被卸载的节点。 */
  restoreFocus?: () => HTMLElement | null;
};

type ResultDialogOptions = InteropResult & { warnings: string[] };

let nextDialogId = 0;

function titleOf(kind: InteropResultKind): string {
  return `${kind === "import" ? "导入" : "导出"}样式兼容性提示`;
}

function summaryOf(result: InteropResult): string {
  return `${result.summary}，共 ${result.warnings.length} 条警告。`;
}

/** 零警告沿用普通成功 Notice；有警告时给出简短成功状态并打开完整结果对话框。 */
export function presentInteropResult(app: App, result: InteropResult): void {
  const warnings = [...result.warnings];
  if (warnings.length === 0) {
    new Notice(result.summary);
    return;
  }
  new Notice(summaryOf({ ...result, warnings }));
  new InteropResultModal(app, { ...result, warnings }).open();
}

class InteropResultModal extends Modal {
  private readonly titleText: string;
  private readonly fullSummary: string;
  private readonly titleId: string;
  private readonly summaryId: string;
  private previousFocus: HTMLElement | null = null;
  private closed = false;

  constructor(
    app: App,
    private readonly result: ResultDialogOptions,
  ) {
    super(app);
    this.titleText = titleOf(result.kind);
    this.fullSummary = summaryOf(result);
    nextDialogId += 1;
    this.titleId = `newmind-interop-title-${nextDialogId}`;
    this.summaryId = `newmind-interop-summary-${nextDialogId}`;
  }

  onOpen(): void {
    this.previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.modalEl.addClass("newmind-interop-result-modal");
    this.setTitle(this.titleText);
    this.titleEl.id = this.titleId;
    this.modalEl.setAttribute("role", "dialog");
    this.modalEl.setAttribute("aria-modal", "true");
    this.modalEl.setAttribute("aria-labelledby", this.titleId);
    this.modalEl.setAttribute("aria-describedby", this.summaryId);
    this.modalEl.tabIndex = -1;

    this.contentEl.addClass("modal-content", "newmind-interop-result-content");
    const summary = this.contentEl.createEl("p", {
      cls: "newmind-interop-result-summary",
      text: this.fullSummary,
    });
    summary.id = this.summaryId;

    const region = this.contentEl.createDiv({
      cls: "newmind-interop-warnings-region",
      attr: {
        role: "region",
        "aria-label": `${this.titleText}：全部 ${this.result.warnings.length} 条警告`,
        tabindex: "0",
      },
    });
    const list = region.createEl("ol", { cls: "newmind-interop-warning-list" });
    for (const warning of this.result.warnings) {
      // 警告来自外部文件或用户内容，只作为纯文本进入 DOM，绝不解析为 HTML。
      list.createEl("li", { cls: "newmind-interop-warning-item", text: warning });
    }

    const actions = this.contentEl.createDiv({ cls: "newmind-interop-result-actions" });
    const close = actions.createEl("button", {
      cls: "mod-cta newmind-interop-result-close",
      text: "知道了",
      attr: { type: "button" },
    });
    close.addEventListener("click", () => this.close());

    document.addEventListener("keydown", this.onKeydown, true);
    this.modalEl.focus({ preventScroll: true });
  }

  onClose(): void {
    document.removeEventListener("keydown", this.onKeydown, true);
    if (this.closed) return;
    this.closed = true;
    this.contentEl.empty();
    this.restoreFocus();
    // 宿主 Modal.close 可能在 onClose 之后再把焦点还给旧入口；下一拍再校正一次。
    queueMicrotask(() => this.restoreFocus());
  }

  private readonly onKeydown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || this.closed) return;
    event.preventDefault();
    event.stopPropagation();
    this.close();
  };

  private restoreFocus(): void {
    const candidates = [this.result.restoreFocus?.() ?? null, this.previousFocus];
    for (const candidate of candidates) {
      if (!candidate || !candidate.isConnected || this.containerEl.contains(candidate)) continue;
      candidate.focus({ preventScroll: true });
      if (document.activeElement === candidate) return;
    }
  }
}
