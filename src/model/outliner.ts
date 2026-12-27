import { activeSheet, activeRoot, type NewMindNode } from "./document";
import type { ChartStore } from "./chart-store";

export type OutlineRow = {
  id: string;
  text: string;
  depth: number;
  parentId: string | null;
  index: number;
  hasChildren: boolean;
  /** 主题在画布上的折叠状态（OutlineRow 默认只展开未折叠的分支）。 */
  collapsed: boolean;
};

export type OutlineRowsOptions = {
  /** 为 true（默认）时不展开 collapsed 主题的子主题，与画布折叠状态一致；false 返回完整树（用于查找与拖拽目标计算）。 */
  respectCollapsed?: boolean;
};

export type OutlineSearchResult = {
  /** 命中行 + 它们的所有祖先，保持原深度优先顺序。 */
  rows: OutlineRow[];
  matchIds: string[];
};

export type OutlineDropPosition = "before" | "after" | "child";

export type OutlineDropTarget = {
  parentId: string;
  index: number;
};

export type PitchFrame = {
  id: string;
  text: string;
  note?: string;
  depth: number;
  childCount: number;
  path: string[];
};

function collect(
  node: NewMindNode,
  depth: number,
  parentId: string | null,
  index: number,
  rows: OutlineRow[],
  respectCollapsed: boolean,
): void {
  rows.push({
    id: node.id,
    text: node.text,
    depth,
    parentId,
    index,
    hasChildren: node.children.length > 0,
    collapsed: node.collapsed === true,
  });
  if (respectCollapsed && node.collapsed) return;
  node.children.forEach((child, childIndex) =>
    collect(child, depth + 1, node.id, childIndex, rows, respectCollapsed),
  );
}

/**
 * 大纲行按深度优先展开主题树。默认尊重主题的 collapsed 折叠状态，与画布一致；
 * 需要完整树（查找、拖拽目标计算）时传 `respectCollapsed: false`。
 */
export function outlineRows(
  document: import("./document").NewMindDocument,
  options: OutlineRowsOptions = {},
): OutlineRow[] {
  const rows: OutlineRow[] = [];
  const respectCollapsed = options.respectCollapsed !== false;
  collect(activeRoot(document), 0, null, 0, rows, respectCollapsed);
  return rows;
}

/** 在大纲行里查找主题；字符串匹配大小写不敏感，保留命中及祖先用于上下文。 */
export function searchOutlineRows(rows: OutlineRow[], query: string): OutlineSearchResult {
  const needle = query.trim().toLowerCase();
  if (needle === "") return { rows: [...rows], matchIds: [] };
  const byId = new Map(rows.map((row) => [row.id, row]));
  const included = new Set<string>();
  const matchIds: string[] = [];
  for (const row of rows) {
    if (!row.text.toLowerCase().includes(needle)) continue;
    matchIds.push(row.id);
    let current: OutlineRow | undefined = row;
    while (current && !included.has(current.id)) {
      included.add(current.id);
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }
  }
  return { rows: rows.filter((row) => included.has(row.id)), matchIds };
}

/**
 * 把“把 draggedId 拖到 targetId 的前/后/内部”翻译成 move-node 的 parentId + index。
 * 传入的 rows 应是完整树（respectCollapsed: false）。根主题不可拖、不可作为前/后目标；
 * 不能把主题拖进自己的子树；落点与当前顺序完全一致时返回 null（避免无意义撤销记录）。
 */
export function outlineDropTarget(
  rows: OutlineRow[],
  draggedId: string,
  targetId: string,
  position: OutlineDropPosition,
): OutlineDropTarget | null {
  if (draggedId === targetId) return null;
  const dragged = rows.find((row) => row.id === draggedId);
  const target = rows.find((row) => row.id === targetId);
  if (!dragged || !target || dragged.parentId === null) return null;
  const byId = new Map(rows.map((row) => [row.id, row]));
  for (let cursor: OutlineRow | undefined = target; cursor; cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined) {
    if (cursor.id === draggedId) return null;
  }
  if (position === "child") {
    const childCount = rows.reduce((count, row) => (row.parentId === target.id ? count + 1 : count), 0);
    if (dragged.parentId === target.id && dragged.index === childCount - 1) return null;
    return { parentId: target.id, index: childCount };
  }
  if (target.parentId === null) return null;
  if (target.parentId === dragged.parentId) {
    if (position === "before" && dragged.index === target.index - 1) return null;
    if (position === "after" && dragged.index === target.index + 1) return null;
  }
  return {
    parentId: target.parentId,
    index: position === "before" ? target.index : target.index + 1,
  };
}

/** 在兄弟间上移/下移一位（Alt+↑/↓）；返回是否发生变化。 */
export function moveOutlineTopic(store: ChartStore, id: string, direction: -1 | 1): boolean {
  const rows = outlineRows(store.getState().document, { respectCollapsed: false });
  const dragged = rows.find((row) => row.id === id);
  if (!dragged || dragged.parentId === null) return false;
  const siblings = rows
    .filter((row) => row.parentId === dragged.parentId)
    .sort((left, right) => left.index - right.index);
  const position = siblings.findIndex((row) => row.id === id);
  const neighbour = siblings[position + direction];
  if (!neighbour) return false;
  const target = outlineDropTarget(rows, id, neighbour.id, direction < 0 ? "before" : "after");
  if (!target) return false;
  return store.execute({
    type: "move-node",
    id,
    parentId: target.parentId,
    index: target.index,
  }).changed;
}

export function findLocation(
  document: import("./document").NewMindDocument,
  id: string,
): { parent: NewMindNode; index: number } | null {
  const walk = (node: NewMindNode): { parent: NewMindNode; index: number } | null => {
    const index = node.children.findIndex((child) => child.id === id);
    if (index >= 0) return { parent: node, index };
    for (const child of node.children) {
      const found = walk(child);
      if (found) return found;
    }
    if (node.callout) {
      const found = walk(node.callout);
      if (found) return found;
    }
    return null;
  };
  return walk(activeRoot(document));
}

/** Tab：把主题缩进到上一个同级主题底下；没有上一个同级时不动。 */
export function indentTopic(store: ChartStore, id: string): boolean {
  const document = store.getState().document;
  const location = findLocation(document, id);
  if (!location || location.index === 0) return false;
  const previous = location.parent.children[location.index - 1]!;
  const result = store.execute({
    type: "move-node",
    id,
    parentId: previous.id,
    index: previous.children.length,
  });
  return result.changed;
}

/** Shift+Tab：把主题提升一级，放到父主题的下一个同级位置。 */
export function outdentTopic(store: ChartStore, id: string): boolean {
  const document = store.getState().document;
  const location = findLocation(document, id);
  if (!location) return false;
  const parentLocation = findLocation(document, location.parent.id);
  if (!parentLocation) return false;
  const result = store.execute({
    type: "move-node",
    id,
    parentId: parentLocation.parent.id,
    index: parentLocation.index + 1,
  });
  return result.changed;
}

/** 演示顺序：深度优先，先中心主题，再逐条分支向下。 */
export function pitchFrames(document: import("./document").NewMindDocument): PitchFrame[] {
  const frames: PitchFrame[] = [];
  const walk = (node: NewMindNode, depth: number, path: string[]): void => {
    const nextPath = [...path, node.text];
    frames.push({
      id: node.id,
      text: node.text,
      ...(node.note === undefined ? {} : { note: node.note }),
      depth,
      childCount: node.children.length,
      path: nextPath,
    });
    node.children.forEach((child) => walk(child, depth + 1, nextPath));
  };
  walk(activeRoot(document), 0, []);
  return frames;
}

export function sheetTitleOf(document: import("./document").NewMindDocument): string {
  return activeSheet(document).title;
}
