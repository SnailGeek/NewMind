import type { ChartCommand, ChartCommandResult, ChartStore } from "../model/chart-store";
import {
  indentTopic,
  moveOutlineTopic,
  outdentTopic,
  outlineDropTarget,
  outlineRows,
  searchOutlineRows,
  type OutlineDropPosition,
  type OutlineDropTarget,
  type OutlineRow,
} from "../model/outliner";

export type OutlinePanelHost = {
  getStore(): ChartStore | null;
  /** 执行画布同源命令（提交画布上未完成的编辑，但不触发画布新建节点的原地编辑框）。 */
  execute(command: ChartCommand): ChartCommandResult | null;
  /** 查找定位：选中主题、展开祖先并滚到画布可见处。 */
  reveal(id: string): void;
  /** 把画布上可能正在原地编辑的文本提交掉。 */
  commitPendingEdit(): void;
  close(): void;
};

type OutlineRowView = {
  el: HTMLDivElement;
  toggle: HTMLButtonElement;
  handle: HTMLSpanElement;
  dot: HTMLSpanElement;
  input: HTMLInputElement;
};

type DragState = {
  id: string;
  targetId: string | null;
  position: OutlineDropPosition | null;
  drop: OutlineDropTarget | null;
};

function displayText(text: string): string {
  return text.replace(/\s*\n\s*/g, " ");
}

/**
 * 停靠在画布右侧的大纲编辑面板。
 * 和画布共用同一个 ChartStore：画布选择/文字/结构/折叠变化后由视图 render 驱动 sync()；
 * 面板里的操作也走 store.execute，因此两边天然同步、共用撤销栈与保存链路。
 */
export class OutlinePanel {
  readonly el: HTMLElement;
  private readonly listEl: HTMLElement;
  private readonly searchEl: HTMLInputElement;
  private readonly countEl: HTMLElement;
  private readonly emptyEl: HTMLElement;
  private readonly addSiblingBtn: HTMLButtonElement;
  private readonly addChildBtn: HTMLButtonElement;
  private readonly deleteBtn: HTMLButtonElement;
  private readonly rows = new Map<string, OutlineRowView>();
  private query = "";
  private activeId: string | null = null;
  private pendingFocus: { id: string; selectAll: boolean } | null = null;
  private visibleRows: OutlineRow[] = [];
  private allRows: OutlineRow[] = [];
  private matchIds = new Set<string>();
  private matches: string[] = [];
  private searchIndex = -1;
  private drag: DragState | null = null;
  private dragMoveHandler: ((event: MouseEvent) => void) | null = null;
  private dragEndHandler: ((event: MouseEvent) => void) | null = null;
  private dragCancelHandler: (() => void) | null = null;
  private lastSelectedId: string | null = null;

  constructor(private readonly host: OutlinePanelHost) {
    const doc = window.document;
    const make = <K extends keyof HTMLElementTagNameMap>(
      tag: K,
      className?: string,
      text?: string,
    ): HTMLElementTagNameMap[K] => {
      const element = doc.createElement(tag);
      if (className !== undefined) element.className = className;
      if (text !== undefined) element.textContent = text;
      return element;
    };

    this.el = make("aside", "newmind-outline-panel");
    this.el.hidden = true;
    this.el.setAttribute("aria-label", "大纲视图");

    const header = make("div", "newmind-outline-head");
    header.append(make("div", "newmind-outline-title", "大纲"));
    const closeBtn = make("button", "newmind-outline-close", "×");
    closeBtn.type = "button";
    closeBtn.title = "关闭大纲";
    closeBtn.setAttribute("aria-label", "关闭大纲");
    closeBtn.addEventListener("click", () => this.host.close());
    header.append(closeBtn);
    this.el.append(header);

    const tools = make("div", "newmind-outline-tools");
    this.searchEl = make("input", "newmind-outline-search");
    this.searchEl.type = "search";
    this.searchEl.placeholder = "查找主题，Enter 下一个…";
    this.searchEl.setAttribute("aria-label", "在大纲中查找主题");
    this.searchEl.autocomplete = "off";
    this.searchEl.spellcheck = false;
    this.searchEl.addEventListener("input", () => {
      this.query = this.searchEl.value;
      this.searchIndex = -1;
      this.sync();
    });
    this.searchEl.addEventListener("keydown", (event) => this.onSearchKeydown(event));
    this.countEl = make("span", "newmind-outline-count");
    tools.append(this.searchEl, this.countEl);
    this.el.append(tools);

    const actions = make("div", "newmind-outline-actions");
    this.addSiblingBtn = make("button", undefined, "＋ 主题");
    this.addChildBtn = make("button", undefined, "＋ 子主题");
    this.deleteBtn = make("button", undefined, "删除");
    for (const [button, title] of [
      [this.addSiblingBtn, "在所选主题后新增同级主题（Enter）"],
      [this.addChildBtn, "给所选主题新增子主题（Ctrl/Cmd+Enter）"],
      [this.deleteBtn, "删除所选主题及其子主题（空行按 Backspace/Delete）"],
    ] as const) {
      button.type = "button";
      button.title = title;
      button.setAttribute("aria-label", title);
      actions.append(button);
    }
    this.addSiblingBtn.addEventListener("click", () => {
      const store = this.host.getStore();
      if (store) this.addSibling(this.resolveActiveId(store));
    });
    this.addChildBtn.addEventListener("click", () => {
      const store = this.host.getStore();
      if (store) this.addChild(this.resolveActiveId(store));
    });
    this.deleteBtn.addEventListener("click", () => {
      const store = this.host.getStore();
      if (store) this.deleteTopic(this.resolveActiveId(store));
    });
    this.el.append(actions);

    this.listEl = make("div", "newmind-outliner");
    this.listEl.setAttribute("role", "tree");
    this.listEl.setAttribute("aria-label", "大纲");
    this.el.append(this.listEl);

    this.emptyEl = make("div", "newmind-outline-empty");
    this.el.append(this.emptyEl);

    const footer = make(
      "div",
      "newmind-outline-footer",
      "Enter 新增同级 · Ctrl/Cmd+Enter 新增子主题 · Tab/Shift+Tab 缩进 · Alt+↑/↓ 排序 · 拖动手柄排序 · 空行 Backspace 删除",
    );
    this.el.append(footer);
  }

  setVisible(open: boolean): void {
    this.el.hidden = !open;
    if (open) this.sync();
  }

  get isVisible(): boolean {
    return !this.el.hidden;
  }

  /** 切换文件时清掉查找状态与焦点缓存。 */
  resetForNewDocument(): void {
    this.query = "";
    this.searchEl.value = "";
    this.searchIndex = -1;
    this.activeId = null;
    this.pendingFocus = null;
    this.lastSelectedId = null;
    this.endDrag();
    this.sync();
  }

  dispose(): void {
    this.endDrag();
    this.rows.clear();
  }

  focusSearch(): void {
    this.searchEl.focus({ preventScroll: true });
    this.searchEl.select();
  }

  focusSelectedRow(): void {
    const store = this.host.getStore();
    if (!store) return;
    const selectedId = store.getState().selectedId;
    if (this.rows.has(selectedId)) this.focusRow(selectedId, false);
    else this.focusSearch();
  }

  /** 与画布同步：行顺序/文字/折叠/选中态、查找过滤与按钮可用性。 */
  sync(): void {
    const store = this.host.getStore();
    if (!store) {
      this.visibleRows = [];
      this.allRows = [];
      this.matchIds.clear();
      this.matches = [];
      this.removeAllRows();
      this.emptyEl.textContent = "没有可编辑的导图。";
      this.emptyEl.hidden = false;
      this.countEl.textContent = "";
      this.setControlsDisabled(true);
      return;
    }
    const document = store.getState().document;
    const full = outlineRows(document, { respectCollapsed: false });
    this.allRows = full;
    const trimmed = this.query.trim();
    let rows: OutlineRow[];
    if (trimmed === "") {
      rows = outlineRows(document);
      this.matchIds = new Set();
      this.matches = [];
      this.searchIndex = -1;
    } else {
      const result = searchOutlineRows(full, trimmed);
      rows = result.rows;
      this.matches = result.matchIds;
      this.matchIds = new Set(result.matchIds);
      if (this.matches.length === 0) this.searchIndex = -1;
      else if (this.searchIndex >= this.matches.length) this.searchIndex = 0;
    }
    this.visibleRows = rows;
    const selectedId = store.getState().selectedId;
    const doc = this.el.ownerDocument;
    const focusInPanel = this.el.contains(doc.activeElement);
    if (!focusInPanel || !this.activeId || !full.some((row) => row.id === this.activeId)) {
      this.activeId = selectedId;
    }
    this.reconcileRows(rows, selectedId);
    this.emptyEl.textContent =
      rows.length > 0
        ? ""
        : trimmed === ""
          ? "这张图还没有主题。"
          : `没有匹配「${trimmed}」的主题。`;
    this.emptyEl.hidden = rows.length > 0;
    this.updateCount();
    this.updateActionButtons(store);
    if (this.lastSelectedId !== selectedId && this.isVisible) {
      this.lastSelectedId = selectedId;
      const selectedView = this.rows.get(selectedId);
      if (selectedView) this.scrollRowIntoView(selectedView.el);
    }
    if (this.pendingFocus) {
      const pending = this.pendingFocus;
      this.pendingFocus = null;
      this.focusRow(pending.id, pending.selectAll);
    }
  }

  private removeAllRows(): void {
    for (const view of this.rows.values()) view.el.remove();
    this.rows.clear();
  }

  private reconcileRows(rows: OutlineRow[], selectedId: string): void {
    const wanted = new Set(rows.map((row) => row.id));
    for (const [id, view] of [...this.rows]) {
      if (wanted.has(id)) continue;
      view.el.remove();
      this.rows.delete(id);
    }
    let previous: HTMLElement | null = null;
    for (const row of rows) {
      let view = this.rows.get(row.id);
      if (!view) {
        view = this.createRowView(row.id);
        this.rows.set(row.id, view);
      }
      this.updateRowView(view, row, selectedId);
      // 只有顺序真的变化时才移动 DOM，避免输入中的 input 因节点移动而失焦。
      if (previous === null) {
        if (this.listEl.firstElementChild !== view.el) this.listEl.insertBefore(view.el, this.listEl.firstElementChild);
      } else if (previous.nextElementSibling !== view.el) {
        this.listEl.insertBefore(view.el, previous.nextElementSibling);
      }
      previous = view.el;
    }
    while (this.listEl.lastElementChild && !wanted.has((this.listEl.lastElementChild as HTMLElement).dataset.id ?? "")) {
      this.listEl.lastElementChild.remove();
    }
  }

  private createRowView(id: string): OutlineRowView {
    const doc = this.el.ownerDocument;
    const el = doc.createElement("div");
    el.className = "newmind-outliner-row";
    el.dataset.id = id;
    el.setAttribute("role", "treeitem");

    const toggle = doc.createElement("button");
    toggle.type = "button";
    toggle.className = "newmind-outliner-toggle";
    toggle.textContent = "▾";
    toggle.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.activeId = id;
      this.host.commitPendingEdit();
      this.host.execute({ type: "toggle-collapse", id });
    });

    const handle = doc.createElement("span");
    handle.className = "newmind-outliner-handle";
    handle.textContent = "⋮⋮";
    handle.title = "拖动排序";
    handle.setAttribute("aria-hidden", "true");
    handle.addEventListener("pointerdown", (event) => this.beginDrag(event, id));

    const dot = doc.createElement("span");
    dot.className = "newmind-outliner-dot";
    dot.textContent = "•";

    const input = doc.createElement("input");
    input.type = "text";
    input.className = "newmind-outliner-input";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.value = "";
    input.addEventListener("focus", () => {
      this.activeId = id;
      this.host.commitPendingEdit();
      const row = this.allRows.find((entry) => entry.id === id);
      if (row) input.value = displayText(row.text);
      const store = this.host.getStore();
      if (store && store.getState().selectedId !== id) this.host.execute({ type: "select", id });
    });
    input.addEventListener("input", () => {
      this.activeId = id;
      const store = this.host.getStore();
      if (!store) return;
      this.host.execute({ type: "set-text", id, text: input.value });
    });
    input.addEventListener("blur", () => {
      const row = this.allRows.find((entry) => entry.id === id);
      if (row) input.value = displayText(row.text);
    });
    input.addEventListener("keydown", (event) => this.onRowKeydown(event, id));

    el.append(toggle, handle, dot, input);
    return { el, toggle, handle, dot, input };
  }

  private updateRowView(view: OutlineRowView, row: OutlineRow, selectedId: string): void {
    view.el.dataset.depth = String(row.depth);
    view.el.dataset.parentId = row.parentId ?? "";
    view.el.style.paddingLeft = `${row.depth * 16}px`;
    view.el.classList.toggle("is-selected", row.id === selectedId);
    view.el.classList.toggle("is-match", this.matchIds.has(row.id));
    view.el.classList.toggle("is-root", row.parentId === null);
    view.el.setAttribute("aria-level", String(row.depth + 1));
    view.el.setAttribute("aria-selected", String(row.id === selectedId));
    if (row.hasChildren) {
      view.el.setAttribute("aria-expanded", String(!row.collapsed));
      view.toggle.hidden = false;
      view.toggle.textContent = row.collapsed ? "▸" : "▾";
      view.toggle.setAttribute("aria-expanded", String(!row.collapsed));
      view.toggle.setAttribute("aria-label", row.collapsed ? "展开主题" : "折叠主题");
    } else {
      view.el.removeAttribute("aria-expanded");
      view.toggle.hidden = true;
    }
    view.handle.hidden = row.parentId === null;
    view.dot.classList.toggle("is-parent", row.hasChildren);
    const text = displayText(row.text);
    if (view.input.value !== text && this.el.ownerDocument.activeElement !== view.input) {
      view.input.value = text;
    }
    view.input.setAttribute("aria-label", `大纲主题：${text}`);
  }

  private updateCount(): void {
    const trimmed = this.query.trim();
    if (trimmed === "") {
      this.countEl.textContent = `${this.allRows.length} 个主题`;
      return;
    }
    if (this.matches.length === 0) {
      this.countEl.textContent = "无匹配";
      return;
    }
    this.countEl.textContent =
      this.searchIndex >= 0 ? `${this.searchIndex + 1}/${this.matches.length}` : `${this.matches.length} 个匹配`;
  }

  private updateActionButtons(store: ChartStore): void {
    const active = this.resolveActiveId(store);
    const row = this.allRows.find((entry) => entry.id === active);
    this.addSiblingBtn.disabled = false;
    this.addChildBtn.disabled = false;
    this.deleteBtn.disabled = !row || row.parentId === null;
    this.searchEl.disabled = false;
  }

  private setControlsDisabled(disabled: boolean): void {
    if (disabled) {
      this.addSiblingBtn.disabled = true;
      this.addChildBtn.disabled = true;
      this.deleteBtn.disabled = true;
      this.searchEl.disabled = true;
    }
  }

  private resolveActiveId(store: ChartStore): string {
    if (this.activeId && this.allRows.some((row) => row.id === this.activeId)) return this.activeId;
    return store.getState().selectedId;
  }

  private setQuery(value: string): void {
    this.query = value;
    this.searchEl.value = value;
    this.searchIndex = -1;
    this.sync();
  }

  private clearQueryForStructure(): void {
    if (this.query !== "") this.setQuery("");
  }

  private onSearchKeydown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      this.moveSearchMatch(event.shiftKey ? -1 : 1);
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (this.query !== "") this.setQuery("");
      else this.searchEl.blur();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") {
      event.preventDefault();
      this.searchEl.select();
    }
  }

  private moveSearchMatch(direction: -1 | 1): void {
    if (this.matches.length === 0) return;
    if (this.searchIndex < 0) this.searchIndex = direction > 0 ? 0 : this.matches.length - 1;
    else this.searchIndex = (this.searchIndex + direction + this.matches.length) % this.matches.length;
    const id = this.matches[this.searchIndex]!;
    this.activeId = id;
    this.updateCount();
    this.host.reveal(id);
  }

  private onRowKeydown(event: KeyboardEvent, id: string): void {
    if (event.isComposing) return;
    const store = this.host.getStore();
    if (!store) return;
    const mod = event.metaKey || event.ctrlKey;
    const input = this.rows.get(id)?.input;
    if (event.key === "Enter") {
      event.preventDefault();
      if (mod) this.addChild(id);
      else this.addSibling(id);
      return;
    }
    if (event.key === "Tab") {
      event.preventDefault();
      this.clearQueryForStructure();
      this.host.commitPendingEdit();
      const moved = event.shiftKey ? outdentTopic(store, id) : indentTopic(store, id);
      if (moved) this.focusRow(id, false);
      return;
    }
    if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      event.preventDefault();
      this.clearQueryForStructure();
      this.host.commitPendingEdit();
      const moved = moveOutlineTopic(store, id, event.key === "ArrowUp" ? -1 : 1);
      if (moved) this.focusRow(id, false);
      return;
    }
    if ((event.key === "Backspace" || event.key === "Delete") && input?.value === "") {
      event.preventDefault();
      this.deleteTopic(id);
      return;
    }
    if (mod && event.key.toLowerCase() === "f") {
      event.preventDefault();
      this.focusSearch();
    }
  }

  private addSibling(id: string): void {
    const store = this.host.getStore();
    if (!store) return;
    this.clearQueryForStructure();
    this.host.commitPendingEdit();
    if (store.getState().selectedId !== id) this.host.execute({ type: "select", id });
    const result = this.host.execute({ type: "add-sibling", position: "after" });
    if (!result?.changed) return;
    const created = store.getState().selectedId;
    this.activeId = created;
    this.focusRow(created, true);
  }

  private addChild(id: string): void {
    const store = this.host.getStore();
    if (!store) return;
    this.clearQueryForStructure();
    this.host.commitPendingEdit();
    if (store.getState().selectedId !== id) this.host.execute({ type: "select", id });
    const result = this.host.execute({ type: "add-child" });
    if (!result?.changed) return;
    const created = store.getState().selectedId;
    this.activeId = created;
    this.focusRow(created, true);
  }

  private deleteTopic(id: string): void {
    const store = this.host.getStore();
    if (!store) return;
    const row = this.allRows.find((entry) => entry.id === id);
    if (!row || row.parentId === null) return;
    this.clearQueryForStructure();
    this.host.commitPendingEdit();
    if (store.getState().selectedId !== id) this.host.execute({ type: "select", id });
    const result = this.host.execute({ type: "delete" });
    if (!result?.changed) return;
    const selected = store.getState().selectedId;
    this.activeId = selected;
    this.focusRow(selected, false);
  }

  private focusRow(id: string, selectAll: boolean): void {
    const view = this.rows.get(id);
    if (!view) {
      this.pendingFocus = { id, selectAll };
      return;
    }
    this.activeId = id;
    view.input.focus({ preventScroll: true });
    if (selectAll) view.input.select();
    else {
      const end = view.input.value.length;
      try {
        view.input.setSelectionRange(end, end);
      } catch {
        // 某些输入类型不支持选区；忽略即可。
      }
    }
    this.scrollRowIntoView(view.el);
  }

  private scrollRowIntoView(el: HTMLElement): void {
    try {
      el.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    } catch {
      // jsdom 等环境没有布局实现，滚动是纯增强。
    }
  }

  private beginDrag(event: MouseEvent, id: string): void {
    if (event.button !== 0) return;
    const row = this.allRows.find((entry) => entry.id === id);
    if (!row || row.parentId === null) return;
    event.preventDefault();
    event.stopPropagation();
    this.endDrag();
    this.drag = { id, targetId: null, position: null, drop: null };
    this.rows.get(id)?.el.classList.add("is-drag-source");
    const win = this.el.ownerDocument.defaultView ?? window;
    this.dragMoveHandler = (moveEvent: MouseEvent) => {
      moveEvent.preventDefault();
      this.updateDragTarget(moveEvent.clientY);
    };
    this.dragEndHandler = (endEvent: MouseEvent) => this.finishDrag(endEvent);
    this.dragCancelHandler = () => this.endDrag();
    win.addEventListener("pointermove", this.dragMoveHandler);
    win.addEventListener("pointerup", this.dragEndHandler);
    win.addEventListener("pointercancel", this.dragCancelHandler);
  }

  private finishDrag(event: MouseEvent): void {
    const drag = this.drag;
    if (!drag) return;
    this.updateDragTarget(event.clientY);
    this.endDrag();
    if (!drag.drop) return;
    const store = this.host.getStore();
    if (!store) return;
    this.clearQueryForStructure();
    this.host.commitPendingEdit();
    const result = this.host.execute({
      type: "move-node",
      id: drag.id,
      parentId: drag.drop.parentId,
      index: drag.drop.index,
    });
    if (result?.changed) {
      this.activeId = store.getState().selectedId;
      this.focusRow(this.activeId, false);
    }
  }

  private updateDragTarget(clientY: number): void {
    const drag = this.drag;
    if (!drag) return;
    const hit = this.findDropTarget(clientY);
    let drop: OutlineDropTarget | null = null;
    if (hit) drop = outlineDropTarget(this.allRows, drag.id, hit.targetId, hit.position);
    this.clearDropIndicators();
    drag.targetId = hit && drop ? hit.targetId : null;
    drag.position = hit && drop ? hit.position : null;
    drag.drop = drop;
    if (hit && drop) {
      const view = this.rows.get(hit.targetId);
      if (view) view.el.classList.add(`is-drop-${hit.position}`);
    }
  }

  private findDropTarget(clientY: number): { targetId: string; position: OutlineDropPosition } | null {
    let best: { id: string; rect: DOMRect; distance: number } | null = null;
    for (const row of this.visibleRows) {
      const view = this.rows.get(row.id);
      if (!view) continue;
      const rect = view.el.getBoundingClientRect();
      const inside = clientY >= rect.top && clientY <= rect.bottom;
      const distance = inside ? 0 : Math.min(Math.abs(clientY - rect.top), Math.abs(clientY - rect.bottom));
      if (!best || distance < best.distance) best = { id: row.id, rect, distance };
    }
    if (!best) return null;
    const row = this.visibleRows.find((entry) => entry.id === best!.id);
    if (!row) return null;
    if (row.parentId === null) return { targetId: row.id, position: "child" };
    const height = best.rect.height || 1;
    const ratio = (clientY - best.rect.top) / height;
    const position: OutlineDropPosition = ratio < 0.3 ? "before" : ratio > 0.7 ? "after" : "child";
    return { targetId: row.id, position };
  }

  private clearDropIndicators(): void {
    for (const view of this.rows.values()) {
      view.el.classList.remove("is-drop-before", "is-drop-after", "is-drop-child");
    }
  }

  private endDrag(): void {
    const win = this.el.ownerDocument.defaultView ?? window;
    if (this.dragMoveHandler) win.removeEventListener("pointermove", this.dragMoveHandler);
    if (this.dragEndHandler) win.removeEventListener("pointerup", this.dragEndHandler);
    if (this.dragCancelHandler) win.removeEventListener("pointercancel", this.dragCancelHandler);
    this.dragMoveHandler = null;
    this.dragEndHandler = null;
    this.dragCancelHandler = null;
    this.drag = null;
    this.clearDropIndicators();
    for (const view of this.rows.values()) view.el.classList.remove("is-drag-source");
  }
}
