import {
  cloneDocument,
  createNode,
  createNodeId,
  normalizeNewlines,
  type NewMindDocument,
  type NewMindNode,
} from "./document";

export type NavigationDirection = "up" | "down" | "left" | "right";

export type ChartCommand =
  | { type: "select"; id: string }
  | { type: "navigate"; direction: NavigationDirection }
  | { type: "add-child" }
  | { type: "add-sibling"; position: "before" | "after" }
  | { type: "delete" }
  | { type: "delete-single" }
  | { type: "insert-parent" }
  | { type: "set-text"; id: string; text: string }
  | { type: "set-note"; id: string; note: string }
  | { type: "toggle-collapse"; id?: string }
  | { type: "toggle-all-collapse" }
  | { type: "reorder"; direction: -1 | 1 };

export type ChartState = {
  document: NewMindDocument;
  selectedId: string;
};

export type ChartCommandResult = {
  state: ChartState;
  changed: boolean;
  mutated: boolean;
  editNodeId?: string;
  /** 新建节点后编辑时全选占位文字，直接打字即可替换（与 XMind 一致）。 */
  editSelectAll?: boolean;
};

type Location = {
  node: NewMindNode;
  parent: NewMindNode | null;
  index: number;
  depth: number;
};

/** 与 XMind 一致的占位文字：一级分支叫「分支主题」，更深层叫「子主题」。 */
export function defaultTextForDepth(depth: number): string {
  return depth <= 1 ? "分支主题" : "子主题";
}

function findLocation(
  root: NewMindNode,
  id: string,
  parent: NewMindNode | null = null,
  depth = 0,
): Location | null {
  if (root.id === id) return { node: root, parent, index: parent ? parent.children.indexOf(root) : 0, depth };
  for (const child of root.children) {
    const result = findLocation(child, id, root, depth + 1);
    if (result) return result;
  }
  return null;
}

function cloneState(state: ChartState): ChartState {
  return { document: cloneDocument(state.document), selectedId: state.selectedId };
}

export class ChartStore {
  private state: ChartState;
  private readonly past: ChartState[] = [];
  private future: ChartState[] = [];
  private readonly listeners = new Set<(state: ChartState) => void>();

  constructor(
    document: NewMindDocument,
    private readonly idGenerator: () => string = createNodeId,
  ) {
    this.state = { document: cloneDocument(document), selectedId: document.root.id };
  }

  getState(): ChartState {
    return this.state;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  subscribe(listener: (state: ChartState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  execute(command: ChartCommand): ChartCommandResult {
    const before = this.state;
    const result = this.reduce(before, command);
    if (!result.changed) return result;

    if (result.mutated) {
      this.past.push(cloneState(before));
      if (this.past.length > 100) this.past.shift();
      this.future = [];
    }
    this.state = result.state;
    for (const listener of this.listeners) listener(this.state);
    return result;
  }

  undo(): boolean {
    const previous = this.past.pop();
    if (!previous) return false;
    this.future.push(cloneState(this.state));
    this.state = previous;
    for (const listener of this.listeners) listener(this.state);
    return true;
  }

  redo(): boolean {
    const next = this.future.pop();
    if (!next) return false;
    this.past.push(cloneState(this.state));
    this.state = next;
    for (const listener of this.listeners) listener(this.state);
    return true;
  }

  private uniqueId(document: NewMindDocument): string {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const id = this.idGenerator();
      if (!findLocation(document.root, id)) return id;
    }
    throw new Error("无法生成唯一节点 ID");
  }

  private reduce(state: ChartState, command: ChartCommand): ChartCommandResult {
    const unchanged = (): ChartCommandResult => ({ state, changed: false, mutated: false });
    const selection = (selectedId: string): ChartCommandResult => ({
      state: { document: state.document, selectedId },
      changed: selectedId !== state.selectedId,
      mutated: false,
    });
    const mutation = (
      document: NewMindDocument,
      selectedId: string,
      editNodeId?: string,
      editSelectAll = false,
    ): ChartCommandResult => {
      const result: ChartCommandResult = {
        state: { document, selectedId },
        changed: true,
        mutated: true,
      };
      if (editNodeId !== undefined) result.editNodeId = editNodeId;
      if (editSelectAll) result.editSelectAll = true;
      return result;
    };

    if (command.type === "select") {
      return findLocation(state.document.root, command.id) ? selection(command.id) : unchanged();
    }

    if (command.type === "navigate") {
      const location = findLocation(state.document.root, state.selectedId);
      if (!location) return selection(state.document.root.id);
      if (command.direction === "left") return location.parent ? selection(location.parent.id) : unchanged();
      if (command.direction === "right") {
        const first = location.node.collapsed ? undefined : location.node.children[0];
        return first ? selection(first.id) : unchanged();
      }
      if (!location.parent) return unchanged();
      const sibling = location.parent.children[location.index + (command.direction === "up" ? -1 : 1)];
      return sibling ? selection(sibling.id) : unchanged();
    }

    const document = cloneDocument(state.document);
    const location = findLocation(document.root, state.selectedId);
    if (!location && command.type !== "set-text" && command.type !== "set-note" && command.type !== "toggle-collapse") {
      return unchanged();
    }

    switch (command.type) {
      case "add-child": {
        if (!location) return unchanged();
        const child = createNode(defaultTextForDepth(location.depth + 1), this.uniqueId(document));
        location.node.children.push(child);
        delete location.node.collapsed;
        return mutation(document, child.id, child.id, true);
      }
      case "add-sibling": {
        if (!location) return unchanged();
        const sibling = createNode(defaultTextForDepth(location.depth || 1), this.uniqueId(document));
        if (!location.parent) {
          location.node.children.push(sibling);
          delete location.node.collapsed;
        } else {
          const offset = command.position === "after" ? 1 : 0;
          location.parent.children.splice(location.index + offset, 0, sibling);
        }
        return mutation(document, sibling.id, sibling.id, true);
      }
      case "delete": {
        if (!location?.parent) return unchanged();
        const siblings = location.parent.children;
        siblings.splice(location.index, 1);
        const next = siblings[location.index] ?? siblings[location.index - 1] ?? location.parent;
        return mutation(document, next.id);
      }
      case "delete-single": {
        if (!location?.parent) return unchanged();
        const promoted = location.node.children;
        location.parent.children.splice(location.index, 1, ...promoted);
        return mutation(document, promoted[0]?.id ?? location.parent.id);
      }
      case "insert-parent": {
        if (!location?.parent) return unchanged();
        const parent = createNode(defaultTextForDepth(location.depth), this.uniqueId(document));
        parent.children.push(location.node);
        location.parent.children[location.index] = parent;
        return mutation(document, parent.id, parent.id, true);
      }
      case "set-text": {
        // 空文本没有意义（节点会变成看不见的空框），直接当作没有修改。
        if (command.text.trim() === "") return unchanged();
        const target = findLocation(document.root, command.id)?.node;
        if (!target) return unchanged();
        const text = normalizeNewlines(command.text);
        if (target.text === text) return unchanged();
        target.text = text;
        return mutation(document, state.selectedId);
      }
      case "set-note": {
        const target = findLocation(document.root, command.id)?.node;
        if (!target) return unchanged();
        const note = normalizeNewlines(command.note);
        if ((target.note ?? "") === note) return unchanged();
        if (note === "") delete target.note;
        else target.note = note;
        return mutation(document, state.selectedId);
      }
      case "toggle-collapse": {
        const target = findLocation(document.root, command.id ?? state.selectedId)?.node;
        if (!target || target.children.length === 0) return unchanged();
        if (target.collapsed) delete target.collapsed;
        else target.collapsed = true;
        return mutation(document, state.selectedId);
      }
      case "toggle-all-collapse": {
        const nodes: NewMindNode[] = [];
        const visit = (node: NewMindNode): void => {
          if (node.children.length > 0) nodes.push(node);
          node.children.forEach(visit);
        };
        visit(document.root);
        if (nodes.length === 0) return unchanged();
        const collapse = nodes.some((node) => !node.collapsed);
        for (const node of nodes) {
          if (collapse) node.collapsed = true;
          else delete node.collapsed;
        }
        return mutation(document, state.selectedId);
      }
      case "reorder": {
        if (!location?.parent) return unchanged();
        const targetIndex = location.index + command.direction;
        if (targetIndex < 0 || targetIndex >= location.parent.children.length) return unchanged();
        const siblings = location.parent.children;
        [siblings[location.index], siblings[targetIndex]] = [siblings[targetIndex]!, siblings[location.index]!];
        return mutation(document, state.selectedId);
      }
      default:
        return unchanged();
    }
  }
}
