import { activeSheet, activeRoot, type NewMindNode } from "./document";
import type { ChartStore } from "./chart-store";

export type OutlineRow = {
  id: string;
  text: string;
  depth: number;
  parentId: string | null;
  index: number;
  hasChildren: boolean;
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
): void {
  rows.push({
    id: node.id,
    text: node.text,
    depth,
    parentId,
    index,
    hasChildren: node.children.length > 0,
  });
  node.children.forEach((child, childIndex) => collect(child, depth + 1, node.id, childIndex, rows));
}

/** 大纲行按深度优先展开整棵主题树，与画布的展开/折叠状态无关。 */
export function outlineRows(document: import("./document").NewMindDocument): OutlineRow[] {
  const rows: OutlineRow[] = [];
  collect(activeRoot(document), 0, null, 0, rows);
  return rows;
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
