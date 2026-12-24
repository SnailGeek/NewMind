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

let nextDialogId = 0;

/** 打开后的短暂焦点守护窗口：宿主可能在 openFile 收尾时异步把焦点重置到 BODY。 */
const FOCUS_GUARD_DURATION_MS = 1500;
const FOCUS_GUARD_POLL_MS = 25;

function titleOf(kind: InteropResultKind): string {
  return `${kind === "import" ? "导入" : "导出"}样式兼容性提示`;
}

function summaryOf(result: InteropResult): string {
  return `${result.summary}，共 ${result.warnings.length} 条警告。`;
}

/** 零警告沿用普通成功 Notice；有警告时给出简短成功状态并打开完整结果对话框。 */
export function presentInteropResult(app: App, result: InteropResult): void {
  // 展示前一次性快照警告列表：Notice 与对话框读到同一份内容，不受调用方后续改写影响。
  const snapshot: InteropResult = { ...result, warnings: [...result.warnings] };
  if (snapshot.warnings.length === 0) {
    new Notice(snapshot.summary);
    return;
  }
  new Notice(summaryOf(snapshot));
  new InteropResultModal(app, snapshot).open();
}

class InteropResultModal extends Modal {
  private readonly titleText: string;
  private readonly fullSummary: string;
  private readonly titleId: string;
  private readonly summaryId: string;
  private previousFocus: HTMLElement | null = null;
  private closed = false;
  private focusGuardTimer: number | null = null;
  private focusGuardExpiresAt = 0;

  constructor(
    app: App,
    private readonly result: InteropResult,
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
    this.startFocusGuard();
  }

  onClose(): void {
    document.removeEventListener("keydown", this.onKeydown, true);
    this.stopFocusGuard();
    if (this.closed) return;
    this.closed = true;
    this.contentEl.empty();
    this.restoreFocus();
    // 宿主 Modal.close 可能在 onClose 之后再把焦点还给旧入口；下一拍再校正一次。
    queueMicrotask(() => this.restoreFocus());
  }

  private startFocusGuard(): void {
    this.stopFocusGuard();
    this.focusGuardExpiresAt = Date.now() + FOCUS_GUARD_DURATION_MS;
    this.focusGuardTimer = window.setTimeout(this.recheckFocus, FOCUS_GUARD_POLL_MS);
  }

  private stopFocusGuard(): void {
    if (this.focusGuardTimer !== null) {
      window.clearTimeout(this.focusGuardTimer);
      this.focusGuardTimer = null;
    }
    this.focusGuardExpiresAt = 0;
  }

  /** 仅在守护窗口内、对话框已打开且焦点确实落在对话框外时补回焦点。 */
  private readonly recheckFocus = (): void => {
    this.focusGuardTimer = null;
    if (this.closed || !this.modalEl.isConnected) {
      this.focusGuardExpiresAt = 0;
      return;
    }
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || !this.modalEl.contains(active)) {
      this.modalEl.focus({ preventScroll: true });
    }
    if (Date.now() < this.focusGuardExpiresAt) {
      this.focusGuardTimer = window.setTimeout(this.recheckFocus, FOCUS_GUARD_POLL_MS);
    } else {
      this.focusGuardExpiresAt = 0;
    }
  };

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
