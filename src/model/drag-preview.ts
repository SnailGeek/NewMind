import { activeSheet, cloneDocument, ensureSheets, type NewMindDocument, type NewMindNode } from "./document";
import type { DropTarget } from "../layout/drop-target";

type Located = { node: NewMindNode; parent: NewMindNode | null; index: number };

/**
 * 生成"如果现在松手会怎样"的临时文档。视图用它对真实布局引擎跑一遍，
 * 因此拖拽时的重排、连线、折叠角标全部与松手后的结果一致（XMind 的所见即所得）。
 */
export function buildDragPreview(
  document: NewMindDocument,
  ids: readonly string[],
  target: DropTarget,
): NewMindDocument {
  const preview = ensureSheets(cloneDocument(document));
  const sheet = activeSheet(preview);

  const detached: NewMindNode[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id) || id === preview.root.id) continue;
    seen.add(id);
    const node = detachNode(preview, id);
    if (node) detached.push(node);
  }
  if (detached.length === 0) return preview;

  if (target.kind === "floating") {
    sheet.floating ??= [];
    for (const [offset, node] of detached.entries()) {
      node.position = { x: target.x + offset * 26, y: target.y + offset * 26 };
      sheet.floating.push(node);
    }
    return preview;
  }

  let parent: NewMindNode | null = null;
  let index = 0;
  if (target.kind === "child") {
    parent = findNode(preview, target.parentId);
    index = target.index;
  } else {
    const anchor = locate(preview.root, target.anchorId);
    if (anchor?.parent) {
      parent = anchor.parent;
      index = anchor.index + (target.side === "after" ? 1 : 0);
    }
  }

  // 落点失效时不要把节点弄丢：退回到根的第一个位置。
  if (!parent) {
    parent = preview.root;
    index = 0;
  }

  const clamped = Math.max(0, Math.min(index, parent.children.length));
  for (const [offset, node] of detached.entries()) {
    delete node.position;
    parent.children.splice(clamped + offset, 0, node);
  }
  delete parent.collapsed;
  return preview;
}

function detachNode(document: NewMindDocument, id: string): NewMindNode | null {
  const fromTree = detachFromTree(document.root, id);
  if (fromTree) return fromTree;
  const sheet = activeSheet(document);
  if (!sheet.floating) return null;
  const index = sheet.floating.findIndex((node) => node.id === id);
  if (index < 0) return null;
  return sheet.floating.splice(index, 1)[0] ?? null;
}

function detachFromTree(node: NewMindNode, id: string): NewMindNode | null {
  const index = node.children.findIndex((child) => child.id === id);
  if (index >= 0) return node.children.splice(index, 1)[0] ?? null;
  for (const child of node.children) {
    const found = detachFromTree(child, id);
    if (found) return found;
  }
  return null;
}

function findNode(document: NewMindDocument, id: string): NewMindNode | null {
  const located = locate(document.root, id);
  if (located) return located.node;
  for (const floating of activeSheet(document).floating ?? []) {
    const found = locate(floating, id);
    if (found) return found.node;
  }
  return null;
}

function locate(root: NewMindNode, id: string, parent: NewMindNode | null = null): Located | null {
  if (root.id === id) return { node: root, parent, index: parent ? parent.children.indexOf(root) : -1 };
  const index = root.children.findIndex((child) => child.id === id);
  if (index >= 0) return { node: root.children[index]!, parent: root, index };
  for (const child of root.children) {
    const found = locate(child, id, root);
    if (found) return found;
  }
  return null;
}
