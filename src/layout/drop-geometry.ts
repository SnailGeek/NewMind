import type { ChartLayout, LayoutNode } from "./layout-chart";
import type { DocumentIndex, DropTarget } from "./drop-target";
import type { StructureType } from "../model/document";

// 拖拽反馈取自 XMind 实际画面：胶囊与轮廓是明亮的天蓝，禁用态单独一支。
export const DROP_BLUE = "#2EBDFF";
export const DROP_RED = "#E5484D";

export type DropRect = { x: number; y: number; width: number; height: number };

/** 父主题 → 胶囊的连线。与 layout-chart 的分支连线同款三次贝塞尔。 */
export type Stub = { d: string };

/**
 * 拖动中要画的东西。语义和 DropTarget 一一对应，但只负责几何：
 * - sibling：蓝色胶囊 + 从父主题连过来的短线
 * - child：落在子级列首端的蓝色胶囊 + 从父主题连过来的曲线
 * - floating：跟着指针走的虚线框
 * - invalid：红色虚线框（松手不提交）
 */
export type DropIndicator =
  | {
      kind: "sibling";
      anchorId: string;
      side: "before" | "after";
      bar: DropRect & { rx: number };
      stub: Stub | null;
    }
  | {
      kind: "child";
      parentId: string;
      /** 松手后的完整槽位，仅作排版依据，不再整框绘制。 */
      slot: DropRect;
      bar: DropRect & { rx: number };
      stub: Stub | null;
    }
  | { kind: "floating"; slot: DropRect }
  | { kind: "invalid"; reason: "floating-sibling" | "missing-anchor" | "missing-parent"; slot: DropRect | null };

export type DropGeometryOptions = {
  layout: ChartLayout;
  index: DocumentIndex;
  target: DropTarget;
  structure: StructureType;
  pointer: { x: number; y: number };
  /** 被拖节点在静止布局里的外接矩形，用作尺寸参考。 */
  draggedRect: DropRect | null;
  /** 浮动落点对齐跟手卡后的矩形（调用方按抓取点算好）。 */
  floatingSlot: DropRect | null;
  /** 子级落点：假设松手后的槽位，由调用方跑一次临时布局得出。 */
  childSlot: DropRect | null;
  /** 正在移动的根节点；计算树缝时跳过它们，避免把胶囊放回自己原来的空位。 */
  draggedIds?: readonly string[];
};

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

export function dropIndicator(options: DropGeometryOptions): DropIndicator {
  const { layout, index, target, structure, pointer, draggedRect, floatingSlot } = options;
  if (target.kind === "floating") {
    return {
      kind: "floating",
      slot: floatingSlot ?? draggedRect ?? { x: pointer.x, y: pointer.y, width: 160, height: 44 },
    };
  }
  if (target.kind === "sibling") {
    const anchor = layout.nodeById.get(target.anchorId);
    const anchorParent = index.parentOf.get(target.anchorId) ?? null;
    if (!anchor) return { kind: "invalid", reason: "missing-anchor", slot: floatingSlot };
    // 浮动主题没有父级，插不了同级；预览和提交都必须拒绝。
    if (anchorParent === null) return { kind: "invalid", reason: "floating-sibling", slot: floatingSlot };
    return siblingIndicator(layout, anchor, anchorParent, target.side, structure, pointer, index, options.draggedIds);
  }
  const parent = layout.nodeById.get(target.parentId);
  if (!parent) return { kind: "invalid", reason: "missing-parent", slot: floatingSlot };
  const fallback: DropRect = {
    x: parent.x + parent.width + 56,
    y: parent.centerY - (draggedRect?.height ?? 44) / 2,
    width: draggedRect?.width ?? 160,
    height: draggedRect?.height ?? 44,
  };
  return childIndicator(layout, parent, options.childSlot ?? fallback, structure, pointer);
}

function rootCenterX(layout: ChartLayout): number {
  const root = layout.nodes.find((node) => node.depth === 0);
  return root?.centerX ?? 0;
}

type HorizontalSide = "left" | "right";

function horizontalSide(
  layout: ChartLayout,
  structure: StructureType,
  pointer: { x: number },
): HorizontalSide | null {
  if (structure === "logic-left") return "left";
  if (structure === "logic-right") return "right";
  if (structure === "mindmap") return pointer.x < rootCenterX(layout) ? "left" : "right";
  return null;
}

function siblingIndicator(
  layout: ChartLayout,
  anchor: LayoutNode,
  parentId: string,
  side: "before" | "after",
  structure: StructureType,
  pointer: { x: number; y: number },
  index: DocumentIndex,
  draggedIds: readonly string[] = [],
): DropIndicator {
  const parent = layout.nodeById.get(parentId);
  const horizontal = horizontalSide(layout, structure, pointer);

  if (!horizontal) {
    // org-down：子级左右排开，插入位是一条竖胶囊，压在相邻子级之间的竖缝上。
    const width = 22;
    const height = clamp(anchor.height * 0.42, 56, 96);
    const gapX = side === "before" ? anchor.x : anchor.x + anchor.width;
    const bar = { x: gapX - width / 2, y: anchor.y + (anchor.height - height) / 2, width, height, rx: width / 2 };
    let stub: Stub | null = null;
    if (parent && parent.id !== anchor.id) {
      const startX = parent.centerX;
      const startY = parent.y + parent.height;
      const endX = bar.x + bar.width / 2;
      const endY = bar.y;
      const control = (endY - startY) / 2;
      stub = { d: `M ${startX} ${startY} C ${startX} ${startY + control}, ${endX} ${endY - control}, ${endX} ${endY}` };
    }
    return { kind: "sibling", anchorId: anchor.id, side, bar, stub };
  }

  // XMind 横向结构的同级提示是一枚 50×18world 的胶囊，放在两颗相邻子树之间的空白正中；
  // 不是贴在 anchor 的边线上，也不随 anchor 的宽度伸缩。
  const width = 50;
  const height = 18;
  const centerY = siblingGapCenterY(layout, index, anchor, parentId, side, new Set(draggedIds));
  const x = horizontal === "right" ? anchor.x : anchor.x + anchor.width - width;
  const y = centerY - height / 2;

  let stub: Stub | null = null;
  if (parent && parent.id !== anchor.id) {
    const startX = horizontal === "right" ? parent.x + parent.width : parent.x;
    const startY = parent.centerY;
    const endX = horizontal === "right" ? x : x + width;
    const endY = centerY;
    const control = (endX - startX) / 2;
    stub = { d: `M ${startX} ${startY} C ${startX + control} ${startY}, ${endX - control} ${endY}, ${endX} ${endY}` };
  }

  return { kind: "sibling", anchorId: anchor.id, side, bar: { x, y, width, height, rx: height / 2 }, stub };
}

/**
 * 子级落点也沿用 XMind 的蓝色胶囊，而不是给整个落点槽描框。
 * 横向结构的胶囊 50×18、整圆端头，中心落在新子级槽位的行中心，
 * 从子级列的首端（slot 的靠父侧边缘）朝生长方向伸入，再由一条同色曲线接回父主题。
 */
function childIndicator(
  layout: ChartLayout,
  parent: LayoutNode,
  slot: DropRect,
  structure: StructureType,
  pointer: { x: number; y: number },
): DropIndicator {
  const horizontal = horizontalSide(layout, structure, pointer);
  if (horizontal) {
    const width = 50;
    const height = 18;
    const centerY = slot.y + slot.height / 2;
    const x = horizontal === "right" ? slot.x : slot.x + slot.width - width;
    const bar = { x, y: centerY - height / 2, width, height, rx: height / 2 };
    const startX = horizontal === "right" ? parent.x + parent.width : parent.x;
    const startY = parent.centerY;
    const endX = horizontal === "right" ? bar.x : bar.x + bar.width;
    const endY = bar.y + bar.height / 2;
    const control = (endX - startX) / 2;
    const stub = {
      d: `M ${startX} ${startY} C ${startX + control} ${startY}, ${endX - control} ${endY}, ${endX} ${endY}`,
    };
    return { kind: "child", parentId: parent.id, slot, bar, stub };
  }

  // org-down 没有横向父→子边可接：胶囊转成竖向，贴在新子级槽位的上端，短线从父主题底部垂下来。
  // 尺寸沿用横向胶囊的比例（只是旋转 90°），不随节点宽度或内容伸缩。
  const width = 18;
  const height = 50;
  const bar = { x: slot.x + slot.width / 2 - width / 2, y: slot.y, width, height, rx: width / 2 };
  const startX = parent.centerX;
  const startY = parent.y + parent.height;
  const endX = bar.x + bar.width / 2;
  const endY = bar.y;
  const control = (endY - startY) / 2;
  const stub = {
    d: `M ${startX} ${startY} C ${startX} ${startY + control}, ${endX} ${endY - control}, ${endX} ${endY}`,
  };
  return { kind: "child", parentId: parent.id, slot, bar, stub };
}

type VerticalBounds = { minY: number; maxY: number };

function subtreeVerticalBounds(layout: ChartLayout, id: string): VerticalBounds | null {
  const node = layout.nodeById.get(id);
  if (!node) return null;
  let bounds: VerticalBounds = { minY: node.y, maxY: node.y + node.height };
  if (node.collapsed) return bounds;
  for (const childId of node.childIds) {
    const child = subtreeVerticalBounds(layout, childId);
    if (!child) continue;
    bounds = { minY: Math.min(bounds.minY, child.minY), maxY: Math.max(bounds.maxY, child.maxY) };
  }
  return bounds;
}

/** 插入位落点前后两颗兄弟子树之间的空隙；首尾没有邻居时用现有兄弟间距的一半预留。 */
function siblingGapCenterY(
  layout: ChartLayout,
  index: DocumentIndex,
  anchor: LayoutNode,
  parentId: string,
  side: "before" | "after",
  dragged: ReadonlySet<string>,
): number {
  const siblings = (index.childrenOf.get(parentId) ?? [])
    .filter((id) => !dragged.has(id))
    .map((id) => ({ id, bounds: subtreeVerticalBounds(layout, id) }))
    .filter((entry): entry is { id: string; bounds: VerticalBounds } => entry.bounds !== null);
  const anchorIndex = siblings.findIndex((entry) => entry.id === anchor.id);
  if (anchorIndex < 0) return side === "before" ? anchor.y : anchor.y + anchor.height;

  const upper = side === "before" ? siblings[anchorIndex - 1] : siblings[anchorIndex];
  const lower = side === "before" ? siblings[anchorIndex] : siblings[anchorIndex + 1];
  if (upper && lower) return (upper.bounds.maxY + lower.bounds.minY) / 2;

  const isRootBranch = layout.nodes.some((node) => node.depth === 0 && node.id === parentId);
  const normalGap = isRootBranch ? layout.siblingGap.root : layout.siblingGap.other;
  return lower ? lower.bounds.minY - normalGap / 2 : upper!.bounds.maxY + normalGap / 2;
}

/** 被拖节点（可能多个）在静止布局里的外接矩形。 */
export function draggedBounds(layout: ChartLayout, ids: readonly string[]): DropRect | null {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const id of ids) {
    const node = layout.nodeById.get(id);
    if (!node) continue;
    minX = Math.min(minX, node.x);
    minY = Math.min(minY, node.y);
    maxX = Math.max(maxX, node.x + node.width);
    maxY = Math.max(maxY, node.y + node.height);
  }
  if (!Number.isFinite(minX)) return null;
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** 浮动落点对齐跟手卡：按抓取点把卡片矩形放在指针下。 */
export function floatingSlot(
  draggedRect: DropRect | null,
  pointer: { x: number; y: number },
  grabX: number,
  grabY: number,
): DropRect | null {
  if (!draggedRect) return null;
  return {
    x: pointer.x - grabX * draggedRect.width,
    y: pointer.y - grabY * draggedRect.height,
    width: draggedRect.width,
    height: draggedRect.height,
  };
}

/** 只用来判断"指示器要不要重画"，不参与实际几何。 */
export function indicatorKey(indicator: DropIndicator): string {
  switch (indicator.kind) {
    case "sibling":
      return `sibling:${indicator.anchorId}:${indicator.side}:${Math.round(indicator.bar.x)}:${Math.round(indicator.bar.y)}`;
    case "child":
      return `child:${indicator.parentId}:${Math.round(indicator.slot.x)}:${Math.round(indicator.slot.y)}`;
    case "floating":
      return `floating:${Math.round(indicator.slot.x / 8)}:${Math.round(indicator.slot.y / 8)}`;
    case "invalid":
      return `invalid:${indicator.reason}`;
  }
}
