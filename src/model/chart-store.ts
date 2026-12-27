import {
  activeSheet,
  cloneDocument,
  cloneSubtreeWithFreshIds,
  createNode,
  createNodeId,
  ensureSheets,
  normalizeNewlines,
  validateDocument,
  type Boundary,
  type BoundaryStyle,
  type LineStyle,
  type NewMindDocument,
  type NewMindNode,
  type Numbering,
  type Relationship,
  type StructureType,
  type SummaryStyle,
  type TextSpan,
  type ThemeSettings,
  type TopicAttachment,
  type TopicAudio,
  type TopicImage,
  type TopicStyle,
} from "./document";
import {
  BOUNDARY_STYLE_FIELDS,
  LINE_STYLE_FIELDS,
  SUMMARY_STYLE_FIELDS,
  mergeObjectStyle,
  objectStylesEqual,
  type ObjectStylePatch,
} from "./object-style";
import {
  canonicalTopicStyle,
  findQuickStylePreset,
  mergeTopicStyle,
  resolveStyleScopeIds,
  topicStylesEqual,
  type StyleScope,
  type TopicStylePatch,
} from "./style-workflow";
import { replaceInText, type SearchScope } from "./search-filter";
export type NavigationDirection = "up" | "down" | "left" | "right";

export type TopicPatch = {
  markers?: string[] | null;
  labels?: string[] | null;
  todo?: boolean | null;
  numbering?: Numbering | null;
  link?: string | null;
  image?: TopicImage | null;
  attachment?: TopicAttachment | null;
  audio?: TopicAudio | null;
  equation?: string | null;
  /** 仅合并给出的样式字段；null 删除字段（对象）或整份样式（null）。 */
  style?: Partial<TopicStyle> | null;
};

export type ChartCommand =
  | { type: "select"; id: string }
  | { type: "navigate"; direction: NavigationDirection }
  | { type: "add-child" }
  | { type: "add-sibling"; position: "before" | "after" }
  | { type: "delete" }
  | { type: "delete-single" }
  | { type: "add-sheet"; title?: string }
  | { type: "remove-sheet"; id: string }
  | { type: "rename-sheet"; id: string; title: string }
  | { type: "select-sheet"; id: string }
  | { type: "apply-skeleton"; id: string | null }
  | { type: "set-theme"; theme?: ThemeSettings | null }
  | { type: "set-structure"; structure: StructureType }
  | { type: "set-compact"; compact: boolean }
  | { type: "delete-many"; ids: string[] }
  | { type: "toggle-collapse-many"; ids: string[]; collapsed?: boolean }
  | { type: "set-style-many"; ids: string[]; style?: TopicStyle }
  | { type: "patch-styles"; ids: string[]; patch: TopicStylePatch | null }
  | { type: "quick-style"; ids: string[]; presetId: string }
  | { type: "paste-style"; ids: string[]; style: TopicStyle }
  | { type: "update-style"; id: string; scope: StyleScope }
  | { type: "move-node"; id: string; parentId: string; index: number }
  | { type: "move-nodes"; ids: string[]; parentId: string; index: number }
  | { type: "move-node-to-floating"; id: string; x: number; y: number }
  | { type: "move-nodes-to-floating"; ids: string[]; x: number; y: number }
  | { type: "paste-subtrees"; parentId: string; nodes: NewMindNode[] }
  | {
      type: "replace-text";
      query: string;
      replacement: string;
      caseSensitive?: boolean;
      wholeWord?: boolean;
      scope?: SearchScope;
      /** 只替换这些主题（当前查找/筛选匹配）；缺省替换全图。 */
      ids?: string[];
    }
  | { type: "insert-parent" }
  | { type: "set-text"; id: string; text: string }
  | { type: "set-spans"; id: string; spans?: TextSpan[] }
  | { type: "set-style"; id: string; style?: TopicStyle }
  | { type: "patch-topic"; id: string; patch: TopicPatch }
  | { type: "set-note"; id: string; note: string }
  | { type: "toggle-collapse"; id?: string }
  | { type: "toggle-all-collapse" }
  | { type: "reorder"; direction: -1 | 1 }
  | { type: "add-relationship"; fromId: string; toId: string; text?: string }
  | { type: "remove-relationship"; id: string }
  | { type: "set-relationship-controls"; id: string; controlPoints?: Array<{ x: number; y: number }> }
  | {
      type: "update-relationship";
      id: string;
      text?: string | null;
      style?: ObjectStylePatch<LineStyle> | null;
    }
  | { type: "add-boundary"; topicIds: string[]; text?: string }
  | { type: "remove-boundary"; id: string }
  | {
      type: "update-boundary";
      id: string;
      text?: string | null;
      style?: ObjectStylePatch<BoundaryStyle> | null;
    }
  | { type: "add-summary"; parentId: string; text?: string }
  | { type: "remove-summary"; parentId: string; id: string }
  | {
      type: "update-summary";
      parentId: string;
      id: string;
      text?: string | null;
      style?: ObjectStylePatch<SummaryStyle> | null;
    }
  | { type: "add-callout"; parentId: string; text?: string }
  | { type: "remove-callout"; parentId: string }
  | {
      type: "update-callout";
      parentId: string;
      text?: string | null;
      style?: TopicStylePatch | null;
    }
  | { type: "add-floating"; x: number; y: number; text?: string }
  | { type: "remove-floating"; id: string };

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

/** 单主题命令也接受当前工作表的浮动主题。 */
function findTopic(document: NewMindDocument, id: string): NewMindNode | undefined {
  const tree = findLocation(document.root, id)?.node;
  if (tree) return tree;
  for (const floating of activeSheet(document).floating ?? []) {
    const found = findLocation(floating, id)?.node;
    if (found) return found;
  }
  return undefined;
}

/**
 * 子主题是概要范围的坐标系。移走子主题后，让仍留在原父主题下的概要跟着原范围收缩或左移；
 * 覆盖的子主题全部被移走时，概要本身也一并移除，避免文档留下越界的 endIndex。
 */
function adjustSummariesForRemoval(parent: NewMindNode, index: number, count = 1): void {
  if (!parent.summaries || count <= 0) return;
  const next = parent.summaries.flatMap((summary) => {
    let startIndex = -1;
    let endIndex = -1;
    for (let position = summary.startIndex; position <= summary.endIndex; position += 1) {
      if (position >= index && position < index + count) continue;
      const mapped = position < index ? position : position - count;
      if (startIndex < 0) startIndex = mapped;
      endIndex = mapped;
    }
    return startIndex < 0 ? [] : [{ ...summary, startIndex, endIndex }];
  });
  if (next.length > 0) parent.summaries = next;
  else delete parent.summaries;
}

/**
 * 新子主题落在概要范围内部时扩展范围；落在范围之前则把整个范围右移。
 * 插在范围末尾之后不会自动纳入概要。
 */
function adjustSummariesForInsertion(parent: NewMindNode, index: number, count = 1): void {
  if (!parent.summaries || count <= 0) return;
  for (const summary of parent.summaries) {
    if (index <= summary.startIndex) {
      summary.startIndex += count;
      summary.endIndex += count;
    } else if (index <= summary.endIndex) {
      summary.endIndex += count;
    }
  }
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
    const used = new Set<string>();
    const visit = (node: NewMindNode): void => {
      used.add(node.id);
      if (node.callout) visit(node.callout);
      node.children.forEach(visit);
    };
    visit(document.root);
    for (const floating of activeSheet(document).floating ?? []) visit(floating);
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const id = this.idGenerator();
      if (!used.has(id)) return id;
    }
    throw new Error("无法生成唯一节点 ID");
  }

  private nextAuxId(document: NewMindDocument): string {
    const used = new Set<string>();
    for (const sheet of document.sheets ?? []) {
      for (const relationship of sheet.relationships ?? []) used.add(relationship.id);
      for (const boundary of sheet.boundaries ?? []) used.add(boundary.id);
    }
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const id = this.idGenerator();
      if (!used.has(id)) return id;
    }
    throw new Error("无法生成唯一关系 ID");
  }

  private hasNode(document: NewMindDocument, id: string): boolean {
    const visit = (node: NewMindNode): boolean =>
      node.id === id || (node.callout ? visit(node.callout) : false) || node.children.some(visit);
    if (visit(document.root)) return true;
    return (activeSheet(document).floating ?? []).some(visit);
  }

  private nodeContains(node: NewMindNode, id: string): boolean {
    return node.id === id || (node.callout ? this.nodeContains(node.callout, id) : false) || node.children.some((child) => this.nodeContains(child, id));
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
          const insertIndex = location.index + offset;
          location.parent.children.splice(insertIndex, 0, sibling);
          adjustSummariesForInsertion(location.parent, insertIndex);
        }
        return mutation(document, sibling.id, sibling.id, true);
      }
      case "delete": {
        if (!location?.parent) return unchanged();
        const siblings = location.parent.children;
        siblings.splice(location.index, 1);
        adjustSummariesForRemoval(location.parent, location.index);
        const next = siblings[location.index] ?? siblings[location.index - 1] ?? location.parent;
        return mutation(document, next.id);
      }
      case "delete-single": {
        if (!location?.parent) return unchanged();
        const promoted = location.node.children;
        location.parent.children.splice(location.index, 1, ...promoted);
        adjustSummariesForRemoval(location.parent, location.index);
        adjustSummariesForInsertion(location.parent, location.index, promoted.length);
        return mutation(document, promoted[0]?.id ?? location.parent.id);
      }
      case "add-sheet": {
        const withSheets = ensureSheets(document);
        const sheets = withSheets.sheets!;
        const id = `sheet_${this.uniqueId(document)}`;
        const root = createNode("中心主题", this.uniqueId(document));
        const title = command.title?.trim() || `Sheet ${sheets.length + 1}`;
        sheets.push({ id, title, root });
        withSheets.activeSheetId = id;
        withSheets.root = root;
        return mutation(withSheets, root.id);
      }
      case "remove-sheet": {
        if (!document.sheets || document.sheets.length <= 1) return unchanged();
        const index = document.sheets.findIndex((sheet) => sheet.id === command.id);
        if (index < 0) return unchanged();
        document.sheets.splice(index, 1);
        const active = document.sheets[Math.min(index, document.sheets.length - 1)]!;
        document.activeSheetId = active.id;
        document.root = active.root;
        return mutation(document, active.root.id);
      }
      case "rename-sheet": {
        if (!document.sheets) return unchanged();
        const sheet = document.sheets.find((entry) => entry.id === command.id);
        const title = command.title.trim();
        if (!sheet || title.length === 0 || sheet.title === title) return unchanged();
        sheet.title = title;
        return mutation(document, state.selectedId);
      }
      case "select-sheet": {
        if (!document.sheets) return unchanged();
        const sheet = document.sheets.find((entry) => entry.id === command.id);
        if (!sheet || document.activeSheetId === sheet.id) return unchanged();
        document.activeSheetId = sheet.id;
        document.root = sheet.root;
        return {
          state: { document, selectedId: sheet.root.id },
          changed: true,
          mutated: false,
        };
      }
      case "apply-skeleton": {
        const withSheets = ensureSheets(document);
        const sheet = activeSheet(withSheets);
        if (command.id === null) {
          if (sheet.theme === undefined) return unchanged();
          delete sheet.theme;
        } else {
          if (sheet.theme?.skeleton === command.id && Object.keys(sheet.theme).length === 1) return unchanged();
          sheet.theme = { skeleton: command.id };
        }
        return mutation(withSheets, state.selectedId);
      }
      case "set-theme": {
        const withSheets = ensureSheets(document);
        const sheet = activeSheet(withSheets);
        if (command.theme === null || command.theme === undefined) {
          if (sheet.theme === undefined) return unchanged();
          delete sheet.theme;
          return mutation(withSheets, state.selectedId);
        }
        const next: ThemeSettings = { ...sheet.theme, ...command.theme };
        if (next.branchPalette) next.branchPalette = [...next.branchPalette];
        if (JSON.stringify(next) === JSON.stringify(sheet.theme ?? {})) return unchanged();
        sheet.theme = next;
        return mutation(withSheets, state.selectedId);
      }
      case "set-structure": {
        if (document.sheets) {
          const sheet = activeSheet(document);
          if ((sheet.structure ?? "logic-right") === command.structure) return unchanged();
          if (command.structure === "logic-right") delete sheet.structure;
          else sheet.structure = command.structure;
        } else {
          if ((document.structure ?? "logic-right") === command.structure) return unchanged();
          if (command.structure === "logic-right") delete document.structure;
          else document.structure = command.structure;
        }
        return mutation(document, state.selectedId);
      }
      case "set-compact": {
        if (document.sheets) {
          const sheet = activeSheet(document);
          if ((sheet.compact === true) === command.compact) return unchanged();
          if (command.compact) sheet.compact = true;
          else delete sheet.compact;
        } else {
          if ((document.compact === true) === command.compact) return unchanged();
          if (command.compact) document.compact = true;
          else delete document.compact;
        }
        return mutation(document, state.selectedId);
      }
      case "delete-many": {
        const ids = new Set(command.ids);
        ids.delete(document.root.id);
        if (ids.size === 0) return unchanged();
        let removed = 0;
        const prune = (parent: NewMindNode): void => {
          // 从后往前摘除，前面子主题的下标与概要范围不会因后面的删除而提前变化。
          for (let index = parent.children.length - 1; index >= 0; index -= 1) {
            const child = parent.children[index]!;
            if (ids.has(child.id)) {
              parent.children.splice(index, 1);
              adjustSummariesForRemoval(parent, index);
              removed += 1;
            } else {
              prune(child);
            }
          }
        };
        prune(document.root);
        if (removed === 0) return unchanged();
        const selectedId = ids.has(state.selectedId) ? document.root.id : state.selectedId;
        return mutation(document, selectedId);
      }
      case "toggle-collapse-many": {
        const targets = command.ids
          .map((id) => findLocation(document.root, id)?.node)
          .filter((node): node is NewMindNode => node !== undefined && node.children.length > 0);
        if (targets.length === 0) return unchanged();
        const collapse = command.collapsed ?? targets.some((node) => !node.collapsed);
        let dirty = false;
        for (const target of targets) {
          if (collapse && !target.collapsed) {
            target.collapsed = true;
            dirty = true;
          } else if (!collapse && target.collapsed) {
            delete target.collapsed;
            dirty = true;
          }
        }
        return dirty ? mutation(document, state.selectedId) : unchanged();
      }
      case "set-style-many": {
        const style = command.style && Object.keys(command.style).length > 0 ? { ...command.style } : undefined;
        let dirty = false;
        for (const id of command.ids) {
          const target = findLocation(document.root, id)?.node;
          if (!target) continue;
          if (JSON.stringify(target.style ?? null) === JSON.stringify(style ?? null)) continue;
          if (style) target.style = { ...style };
          else delete target.style;
          dirty = true;
        }
        return dirty ? mutation(document, state.selectedId) : unchanged();
      }
      case "patch-styles": {
        // 多选批量局部补丁：每个主题只合并给出的字段（undefined/null 删除字段），
        // 未提及的私有字段原样保留；整批只记一条撤销记录，也支持浮动主题。
        const ids = [...new Set(command.ids)];
        if (ids.length === 0) return unchanged();
        let dirty = false;
        if (command.patch === null) {
          for (const id of ids) {
            const target = findTopic(document, id);
            if (!target || target.style === undefined) continue;
            delete target.style;
            dirty = true;
          }
          return dirty ? mutation(document, state.selectedId) : unchanged();
        }
        const patch = command.patch;
        for (const id of ids) {
          const target = findTopic(document, id);
          if (!target) continue;
          const merged = mergeTopicStyle(target.style, patch);
          if (topicStylesEqual(target.style, merged)) continue;
          if (Object.keys(merged).length === 0) delete target.style;
          else target.style = merged;
          dirty = true;
        }
        return dirty ? mutation(document, state.selectedId) : unchanged();
      }
      case "quick-style": {
        // 快速样式是外观预设的字段级合并：不写未覆盖字段，也不动字体族/字号/字重等排版覆盖。
        const preset = findQuickStylePreset(command.presetId);
        if (!preset) return unchanged();
        const ids = [...new Set(command.ids)];
        let dirty = false;
        for (const id of ids) {
          const target = findTopic(document, id);
          if (!target) continue;
          const merged = mergeTopicStyle(target.style, preset.style);
          if (topicStylesEqual(target.style, merged)) continue;
          target.style = merged;
          dirty = true;
        }
        return dirty ? mutation(document, state.selectedId) : unchanged();
      }
      case "paste-style": {
        // 粘贴整份显式样式快照：每个目标各拿一份独立副本；空快照表示来源是默认外观，粘贴后清除目标覆盖。
        const ids = [...new Set(command.ids)];
        const snapshot = canonicalTopicStyle(command.style);
        if (ids.length === 0) return unchanged();
        let dirty = false;
        for (const id of ids) {
          const target = findTopic(document, id);
          if (!target) continue;
          if (topicStylesEqual(target.style, snapshot)) continue;
          if (Object.keys(snapshot).length === 0) delete target.style;
          else target.style = canonicalTopicStyle(snapshot);
          dirty = true;
        }
        return dirty ? mutation(document, state.selectedId) : unchanged();
      }
      case "update-style": {
        // 先取来源的显式快照，再把同一份外观（各自独立副本）写到同层兄弟或整棵子树。
        // 不向范围外继承/扩散，范围内未选中的主题也会被显式写入，因此后续改来源不会级联。
        const source = findTopic(document, command.id);
        if (!source) return unchanged();
        const snapshot = canonicalTopicStyle(source.style);
        const targetIds = resolveStyleScopeIds(document, command.id, command.scope);
        let dirty = false;
        for (const id of targetIds) {
          const target = findTopic(document, id);
          if (!target) continue;
          if (topicStylesEqual(target.style, snapshot)) continue;
          if (Object.keys(snapshot).length === 0) delete target.style;
          else target.style = canonicalTopicStyle(snapshot);
          dirty = true;
        }
        return dirty ? mutation(document, state.selectedId) : unchanged();
      }
      case "move-node": {
        // 源可以是树里的主题，也可以是浮动主题（拖回树里）；目标父级必须是树里的主题。
        const withSheets = ensureSheets(document);
        const sheet = activeSheet(withSheets);
        const treeSource = findLocation(withSheets.root, command.id);
        const floatingIndex = treeSource
          ? -1
          : (sheet.floating ?? []).findIndex((node) => node.id === command.id);
        const targetParent = findLocation(withSheets.root, command.parentId)?.node;
        if (!targetParent) return unchanged();
        if (treeSource && this.nodeContains(treeSource.node, command.parentId)) return unchanged();

        let moved: NewMindNode | undefined;
        let oldParent: NewMindNode | null = null;
        let oldIndex = -1;
        if (treeSource?.parent) {
          oldParent = treeSource.parent;
          oldIndex = treeSource.index;
          [moved] = oldParent.children.splice(oldIndex, 1);
          adjustSummariesForRemoval(oldParent, oldIndex);
        } else if (floatingIndex >= 0 && sheet.floating) {
          [moved] = sheet.floating.splice(floatingIndex, 1);
          if (sheet.floating.length === 0) delete sheet.floating;
        }
        if (!moved) return unchanged();

        delete moved.position;
        // command.index 是移除前的目标槽位（与 move-nodes 一致）：同父下移时，
        // 被拖主题本身占据的 1 个槽位要先从插入点扣掉，否则落到末尾/下一位会偏一格。
        const removedBefore = oldParent === targetParent && oldIndex < command.index ? 1 : 0;
        const index = Math.max(0, Math.min(command.index - removedBefore, targetParent.children.length));
        targetParent.children.splice(index, 0, moved);
        adjustSummariesForInsertion(targetParent, index);
        delete targetParent.collapsed;
        return mutation(withSheets, moved.id);
      }
      case "move-nodes": {
        // 整组拖动：一次命令、一条撤销记录；组内相对顺序原样保留，落在 index 指向的槽位。
        const withSheets = ensureSheets(document);
        const sheet = activeSheet(withSheets);
        const targetParent = findLocation(withSheets.root, command.parentId)?.node;
        if (!targetParent) return unchanged();
        const ids = [...new Set(command.ids)];
        if (ids.length === 0) return unchanged();
        for (const id of ids) {
          if (id === withSheets.root.id) return unchanged();
          const origin = findLocation(withSheets.root, id)?.node;
          if (origin && this.nodeContains(origin, command.parentId)) return unchanged();
        }

        const detached: NewMindNode[] = [];
        let removedBefore = 0;
        for (const id of ids) {
          const located = findLocation(withSheets.root, id);
          if (located?.parent) {
            const [node] = located.parent.children.splice(located.index, 1);
            if (!node) continue;
            adjustSummariesForRemoval(located.parent, located.index);
            // 目标父级里排在插入点之前的组员被摘走后，插入点要相应前移。
            if (located.parent === targetParent && located.index < command.index) removedBefore += 1;
            delete node.position;
            detached.push(node);
            continue;
          }
          const list = sheet.floating ?? [];
          const floatingIndex = list.findIndex((node) => node.id === id);
          if (floatingIndex < 0) continue;
          const [node] = list.splice(floatingIndex, 1);
          if (node) {
            delete node.position;
            detached.push(node);
          }
          if (sheet.floating && sheet.floating.length === 0) delete sheet.floating;
        }
        if (detached.length === 0) return unchanged();

        const index = Math.max(0, Math.min(command.index - removedBefore, targetParent.children.length));
        targetParent.children.splice(index, 0, ...detached);
        adjustSummariesForInsertion(targetParent, index, detached.length);
        delete targetParent.collapsed;
        return mutation(withSheets, detached[0]!.id);
      }
      case "move-node-to-floating": {
        const withSheets = ensureSheets(document);
        const sheet = activeSheet(withSheets);
        const treeSource = findLocation(withSheets.root, command.id);
        if (treeSource && treeSource.parent === null) return unchanged();

        let moved: NewMindNode | undefined;
        if (treeSource?.parent) {
          [moved] = treeSource.parent.children.splice(treeSource.index, 1);
          adjustSummariesForRemoval(treeSource.parent, treeSource.index);
        } else {
          const list = sheet.floating ?? [];
          const index = list.findIndex((node) => node.id === command.id);
          if (index < 0) return unchanged();
          moved = list.splice(index, 1)[0];
        }
        if (!moved) return unchanged();
        moved.position = { x: command.x, y: command.y };
        sheet.floating = [...(sheet.floating ?? []), moved];
        return mutation(withSheets, moved.id);
      }
      case "move-nodes-to-floating": {
        const withSheets = ensureSheets(document);
        const sheet = activeSheet(withSheets);
        const ids = [...new Set(command.ids)];
        const moved: NewMindNode[] = [];
        for (const id of ids) {
          const located = findLocation(withSheets.root, id);
          if (located) {
            if (located.parent === null) return unchanged();
            const [node] = located.parent.children.splice(located.index, 1);
            adjustSummariesForRemoval(located.parent, located.index);
            if (node) {
              delete node.position;
              moved.push(node);
            }
            continue;
          }
          const list = sheet.floating ?? [];
          const floatingIndex = list.findIndex((node) => node.id === id);
          if (floatingIndex < 0) continue;
          const [node] = list.splice(floatingIndex, 1);
          if (node) moved.push(node);
          if (sheet.floating && sheet.floating.length === 0) delete sheet.floating;
        }
        if (moved.length === 0) return unchanged();
        sheet.floating = [
          ...(sheet.floating ?? []),
          ...moved.map((node, offset) => ({
            ...node,
            position: { x: command.x + offset * 26, y: command.y + offset * 26 },
          })),
        ];
        return mutation(withSheets, moved[0]!.id);
      }
      case "paste-subtrees": {
        const parent = findLocation(document.root, command.parentId)?.node;
        if (!parent || command.nodes.length === 0) return unchanged();
        const inserted: NewMindNode[] = [];
        for (const source of command.nodes) {
          try {
            // 先用 v2 校验器验证剪贴板内容，再重新分配 ID；position 只属于浮动主题，粘贴进树时剥掉。
            const raw = JSON.parse(JSON.stringify(source)) as Record<string, unknown>;
            delete raw.position;
            const validated = validateDocument({ version: 2, root: raw as unknown as NewMindNode }).root;
            const copy = cloneSubtreeWithFreshIds(validated, () => this.uniqueId(document));
            inserted.push(copy);
          } catch {
            // 单条剪贴板内容不合法就跳过，不影响其它合法子树。
          }
        }
        if (inserted.length === 0) return unchanged();
        const index = parent.children.length;
        parent.children.splice(index, 0, ...inserted);
        delete parent.collapsed;
        return mutation(document, inserted[0]!.id);
      }
      case "insert-parent": {
        if (!location?.parent) return unchanged();
        const parent = createNode(defaultTextForDepth(location.depth), this.uniqueId(document));
        parent.children.push(location.node);
        location.parent.children[location.index] = parent;
        return mutation(document, parent.id, parent.id, true);
      }
      case "replace-text": {
        const query = command.query;
        if (query.trim().length === 0) return unchanged();
        const scope = command.scope ?? "all";
        const options = {
          // 兼容旧的 replace-text 调用：不传选项时保持区分大小写；视图层会显式传入查找栏的开关。
          caseSensitive: command.caseSensitive ?? true,
          ...(command.wholeWord === undefined ? {} : { wholeWord: command.wholeWord }),
        };
        const only = command.ids === undefined ? null : new Set(command.ids);
        let dirty = false;
        const replaceIn = (node: NewMindNode): void => {
          if (only === null || only.has(node.id)) {
            if (scope !== "note" && node.text.trim() !== "") {
              const replaced = replaceInText(node.text, query, command.replacement, options);
              if (replaced.count > 0) {
                node.text = replaced.text;
                delete node.spans;
                dirty = true;
              }
            }
            if (scope !== "topic" && node.note !== undefined) {
              const replaced = replaceInText(node.note, query, command.replacement, options);
              if (replaced.count > 0) {
                node.note = replaced.text;
                delete node.noteSpans;
                dirty = true;
              }
            }
          }
          if (node.callout) {
            // 标注与普通主题一起参与替换（是否受 ids 限制由上面的 only 决定）。
            replaceIn(node.callout);
          }
          for (const child of node.children) {
            replaceIn(child);
          }
        };
        replaceIn(document.root);
        for (const floating of activeSheet(document).floating ?? []) {
          replaceIn(floating);
        }
        return dirty ? mutation(document, state.selectedId) : unchanged();
      }
      case "set-text": {
        // 空文本没有意义（节点会变成看不见的空框），直接当作没有修改。
        if (command.text.trim() === "") return unchanged();
        const target = findLocation(document.root, command.id)?.node;
        if (!target) return unchanged();
        const text = normalizeNewlines(command.text);
        if (target.text === text) return unchanged();
        target.text = text;
        // 纯文本编辑会重写文字；旧的富文本分段已经对不上，必须一并清掉，
        // 否则保存时 spans 拼接校验会失败。
        delete target.spans;
        return mutation(document, state.selectedId);
      }
      case "set-spans": {
        const target = findLocation(document.root, command.id)?.node;
        if (!target) return unchanged();
        const spans = command.spans?.map((span) => ({ ...span }));
        if (spans && spans.map((span) => span.text).join("") !== target.text) {
          throw new Error("spans 拼接结果必须与 text 完全一致");
        }
        if (JSON.stringify(target.spans ?? null) === JSON.stringify(spans ?? null)) return unchanged();
        if (spans && spans.length > 0) target.spans = spans;
        else delete target.spans;
        return mutation(document, state.selectedId);
      }
      case "set-style": {
        const target = findTopic(document, command.id);
        if (!target) return unchanged();
        const style = command.style ? { ...command.style } : undefined;
        if (JSON.stringify(target.style ?? null) === JSON.stringify(style ?? null)) return unchanged();
        if (style && Object.keys(style).length > 0) target.style = style;
        else delete target.style;
        return mutation(document, state.selectedId);
      }
      case "patch-topic": {
        const target = findTopic(document, command.id);
        if (!target) return unchanged();
        const patch = command.patch;
        let dirty = false;
        if ("markers" in patch) {
          const markers = patch.markers && patch.markers.length > 0 ? [...patch.markers] : undefined;
          if (JSON.stringify(target.markers ?? null) !== JSON.stringify(markers ?? null)) {
            if (markers) target.markers = markers;
            else delete target.markers;
            dirty = true;
          }
        }
        if ("labels" in patch) {
          const labels = patch.labels && patch.labels.length > 0 ? [...patch.labels] : undefined;
          if (JSON.stringify(target.labels ?? null) !== JSON.stringify(labels ?? null)) {
            if (labels) target.labels = labels;
            else delete target.labels;
            dirty = true;
          }
        }
        if ("todo" in patch) {
          const todo = patch.todo ?? undefined;
          if (target.todo !== todo) {
            if (todo === undefined) delete target.todo;
            else target.todo = todo;
            dirty = true;
          }
        }
        if ("numbering" in patch) {
          const numbering = patch.numbering ?? undefined;
          if (JSON.stringify(target.numbering ?? null) !== JSON.stringify(numbering ?? null)) {
            if (numbering === undefined) delete target.numbering;
            else target.numbering = { ...numbering };
            dirty = true;
          }
        }
        if ("link" in patch) {
          const link = patch.link ?? undefined;
          if ((target.link ?? null) !== (link ?? null)) {
            if (link === undefined) delete target.link;
            else target.link = link;
            dirty = true;
          }
        }
        if ("image" in patch) {
          const image = patch.image ?? undefined;
          if (JSON.stringify(target.image ?? null) !== JSON.stringify(image ?? null)) {
            if (image === undefined) delete target.image;
            else target.image = { ...image };
            dirty = true;
          }
        }
        if ("attachment" in patch) {
          const attachment = patch.attachment ?? undefined;
          if (JSON.stringify(target.attachment ?? null) !== JSON.stringify(attachment ?? null)) {
            if (attachment === undefined) delete target.attachment;
            else target.attachment = { ...attachment };
            dirty = true;
          }
        }
        if ("audio" in patch) {
          const audio = patch.audio ?? undefined;
          if (JSON.stringify(target.audio ?? null) !== JSON.stringify(audio ?? null)) {
            if (audio === undefined) delete target.audio;
            else target.audio = { ...audio };
            dirty = true;
          }
        }
        if ("equation" in patch) {
          const equation = patch.equation ?? undefined;
          if ((target.equation ?? null) !== (equation ?? null)) {
            if (equation === undefined) delete target.equation;
            else target.equation = equation;
            dirty = true;
          }
        }
        if ("style" in patch) {
          const incoming = patch.style;
          if (incoming === null || incoming === undefined) {
            if (target.style !== undefined) {
              delete target.style;
              dirty = true;
            }
          } else {
            const merged: Partial<TopicStyle> = { ...(target.style ?? {}) };
            let styleChanged = false;
            for (const key of Object.keys(incoming) as Array<keyof TopicStyle>) {
              const value = incoming[key];
              if (value === undefined || value === null) {
                if (key in merged) {
                  delete merged[key];
                  styleChanged = true;
                }
              } else if (merged[key] !== value) {
                (merged as Record<string, unknown>)[key] = value;
                styleChanged = true;
              }
            }
            if (styleChanged) {
              if (Object.keys(merged).length === 0) delete target.style;
              else target.style = merged as TopicStyle;
              dirty = true;
            }
          }
        }
        return dirty ? mutation(document, state.selectedId) : unchanged();
      }
      case "set-note": {
        const target = findLocation(document.root, command.id)?.node;
        if (!target) return unchanged();
        const note = normalizeNewlines(command.note);
        if ((target.note ?? "") === note) return unchanged();
        if (note === "") {
          delete target.note;
          delete target.noteSpans;
        } else {
          target.note = note;
          delete target.noteSpans;
        }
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
      case "add-relationship": {
        if (command.fromId === command.toId) return unchanged();
        if (!this.hasNode(document, command.fromId) || !this.hasNode(document, command.toId)) return unchanged();
        const withSheets = ensureSheets(document);
        const sheet = activeSheet(withSheets);
        const relationship: Relationship = {
          id: this.nextAuxId(withSheets),
          fromId: command.fromId,
          toId: command.toId,
        };
        if (command.text) relationship.text = normalizeNewlines(command.text);
        sheet.relationships = [...(sheet.relationships ?? []), relationship];
        return mutation(withSheets, state.selectedId);
      }
      case "remove-relationship": {
        const withSheets = ensureSheets(document);
        const sheet = activeSheet(withSheets);
        const next = (sheet.relationships ?? []).filter((item) => item.id !== command.id);
        if (next.length === (sheet.relationships ?? []).length) return unchanged();
        if (next.length > 0) sheet.relationships = next;
        else delete sheet.relationships;
        return mutation(withSheets, state.selectedId);
      }
      case "set-relationship-controls": {
        const withSheets = ensureSheets(document);
        const sheet = activeSheet(withSheets);
        const relationship = (sheet.relationships ?? []).find((item) => item.id === command.id);
        if (!relationship) return unchanged();
        const next = command.controlPoints?.map((point) => ({ x: point.x, y: point.y }));
        if (next && (!next.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y)) || next.length !== 2)) {
          return unchanged();
        }
        const current = JSON.stringify(relationship.controlPoints ?? null);
        const desired = JSON.stringify(next && next.length === 2 ? next : null);
        if (current === desired) return unchanged();
        if (next && next.length === 2) relationship.controlPoints = next;
        else delete relationship.controlPoints;
        return mutation(withSheets, state.selectedId);
      }
      case "update-relationship": {
        const withSheets = ensureSheets(document);
        const sheet = activeSheet(withSheets);
        const relationship = (sheet.relationships ?? []).find((item) => item.id === command.id);
        if (!relationship) return unchanged();
        let dirty = false;
        if (command.text !== undefined) {
          const nextText = command.text === null ? "" : normalizeNewlines(command.text);
          if (nextText === "") {
            if (relationship.text !== undefined) {
              delete relationship.text;
              dirty = true;
            }
          } else if (relationship.text !== nextText) {
            relationship.text = nextText;
            dirty = true;
          }
        }
        if (command.style !== undefined) {
          const nextStyle =
            command.style === null
              ? undefined
              : mergeObjectStyle(relationship.style, command.style, LINE_STYLE_FIELDS);
          const normalized =
            nextStyle !== undefined && Object.keys(nextStyle).length > 0 ? nextStyle : undefined;
          if (!objectStylesEqual(relationship.style, normalized, LINE_STYLE_FIELDS)) {
            if (normalized) relationship.style = normalized;
            else delete relationship.style;
            dirty = true;
          }
        }
        return dirty ? mutation(withSheets, state.selectedId) : unchanged();
      }
      case "add-boundary": {
        const topicIds = Array.from(new Set(command.topicIds)).filter((id) => this.hasNode(document, id));
        if (topicIds.length === 0) return unchanged();
        const withSheets = ensureSheets(document);
        const sheet = activeSheet(withSheets);
        const boundary: Boundary = { id: this.nextAuxId(withSheets), topicIds };
        if (command.text) boundary.text = normalizeNewlines(command.text);
        sheet.boundaries = [...(sheet.boundaries ?? []), boundary];
        return mutation(withSheets, state.selectedId);
      }
      case "remove-boundary": {
        const withSheets = ensureSheets(document);
        const sheet = activeSheet(withSheets);
        const next = (sheet.boundaries ?? []).filter((item) => item.id !== command.id);
        if (next.length === (sheet.boundaries ?? []).length) return unchanged();
        if (next.length > 0) sheet.boundaries = next;
        else delete sheet.boundaries;
        return mutation(withSheets, state.selectedId);
      }
      case "update-boundary": {
        const withSheets = ensureSheets(document);
        const sheet = activeSheet(withSheets);
        const boundary = (sheet.boundaries ?? []).find((item) => item.id === command.id);
        if (!boundary) return unchanged();
        let dirty = false;
        if (command.text !== undefined) {
          const nextText = command.text === null ? "" : normalizeNewlines(command.text);
          if (nextText === "") {
            if (boundary.text !== undefined) {
              delete boundary.text;
              dirty = true;
            }
          } else if (boundary.text !== nextText) {
            boundary.text = nextText;
            dirty = true;
          }
        }
        if (command.style !== undefined) {
          const nextStyle =
            command.style === null
              ? undefined
              : mergeObjectStyle(boundary.style, command.style, BOUNDARY_STYLE_FIELDS);
          const normalized =
            nextStyle !== undefined && Object.keys(nextStyle).length > 0 ? nextStyle : undefined;
          if (!objectStylesEqual(boundary.style, normalized, BOUNDARY_STYLE_FIELDS)) {
            if (normalized) boundary.style = normalized;
            else delete boundary.style;
            dirty = true;
          }
        }
        return dirty ? mutation(withSheets, state.selectedId) : unchanged();
      }
      case "add-summary": {
        const withSheets = ensureSheets(document);
        const parent = findTopic(withSheets, command.parentId);
        if (!parent || parent.children.length === 0) return unchanged();
        const summary = {
          id: this.nextAuxId(withSheets),
          text: command.text ? normalizeNewlines(command.text) : "概要",
          startIndex: 0,
          endIndex: parent.children.length - 1,
        };
        parent.summaries = [...(parent.summaries ?? []), summary];
        return mutation(withSheets, state.selectedId);
      }
      case "remove-summary": {
        const withSheets = ensureSheets(document);
        const parent = findTopic(withSheets, command.parentId);
        if (!parent) return unchanged();
        const next = (parent.summaries ?? []).filter((item) => item.id !== command.id);
        if (next.length === (parent.summaries ?? []).length) return unchanged();
        if (next.length > 0) parent.summaries = next;
        else delete parent.summaries;
        return mutation(withSheets, state.selectedId);
      }
      case "update-summary": {
        const parent = findTopic(document, command.parentId);
        const summary = parent?.summaries?.find((item) => item.id === command.id);
        if (!summary) return unchanged();
        let dirty = false;
        if (command.text !== undefined) {
          const normalized = command.text === null ? "" : normalizeNewlines(command.text);
          const nextText = normalized.trim() === "" ? "概要" : normalized;
          if (summary.text !== nextText) {
            summary.text = nextText;
            dirty = true;
          }
        }
        if (command.style !== undefined) {
          const nextStyle =
            command.style === null
              ? undefined
              : mergeObjectStyle(summary.style, command.style, SUMMARY_STYLE_FIELDS);
          const normalized =
            nextStyle !== undefined && Object.keys(nextStyle).length > 0 ? nextStyle : undefined;
          if (!objectStylesEqual(summary.style, normalized, SUMMARY_STYLE_FIELDS)) {
            if (normalized) summary.style = normalized;
            else delete summary.style;
            dirty = true;
          }
        }
        return dirty ? mutation(document, state.selectedId) : unchanged();
      }
      case "add-callout": {
        const withSheets = ensureSheets(document);
        const parent = findTopic(withSheets, command.parentId);
        if (!parent || parent.callout !== undefined) return unchanged();
        parent.callout = createNode(command.text ?? "标注", this.uniqueId(withSheets));
        return mutation(withSheets, state.selectedId);
      }
      case "remove-callout": {
        const withSheets = ensureSheets(document);
        const parent = findTopic(withSheets, command.parentId);
        if (!parent || parent.callout === undefined) return unchanged();
        delete parent.callout;
        return mutation(withSheets, state.selectedId);
      }
      case "update-callout": {
        const parent = findTopic(document, command.parentId);
        const callout = parent?.callout;
        if (!callout) return unchanged();
        let dirty = false;
        if (command.text !== undefined) {
          const normalized = command.text === null ? "" : normalizeNewlines(command.text);
          const nextText = normalized.trim() === "" ? "标注" : normalized;
          if (callout.text !== nextText) {
            callout.text = nextText;
            if (callout.spans !== undefined && callout.spans.map((span) => span.text).join("") !== nextText) {
              delete callout.spans;
            }
            dirty = true;
          }
        }
        if (command.style !== undefined) {
          const nextStyle = command.style === null ? {} : mergeTopicStyle(callout.style, command.style);
          const normalized = Object.keys(nextStyle).length > 0 ? nextStyle : undefined;
          if (!topicStylesEqual(callout.style, normalized)) {
            if (normalized) callout.style = normalized;
            else delete callout.style;
            dirty = true;
          }
        }
        return dirty ? mutation(document, state.selectedId) : unchanged();
      }
      case "add-floating": {
        const withSheets = ensureSheets(document);
        const sheet = activeSheet(withSheets);
        const node = createNode(command.text ?? "浮动主题", this.uniqueId(withSheets));
        node.position = { x: command.x, y: command.y };
        sheet.floating = [...(sheet.floating ?? []), node];
        return mutation(withSheets, node.id, node.id, true);
      }
      case "remove-floating": {
        const withSheets = ensureSheets(document);
        const sheet = activeSheet(withSheets);
        const next = (sheet.floating ?? []).filter((item) => item.id !== command.id);
        if (next.length === (sheet.floating ?? []).length) return unchanged();
        if (next.length > 0) sheet.floating = next;
        else delete sheet.floating;
        return mutation(withSheets, activeSheet(withSheets).root.id);
      }
      default:
        return unchanged();
    }
  }
}
