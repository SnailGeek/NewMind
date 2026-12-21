import type { ChartLayout, LayoutNode } from "./layout-chart";
import type { NewMindDocument, NewMindNode, StructureType } from "../model/document";
import { activeSheet, activeStructure } from "../model/document";

/**
 * 拖拽落点，语义与 XMind 26 实测一致：
 * - `sibling`：拖到主题块上，插到它前面/后面（同级）
 * - `child`：拖到主题块外侧的通道里，成为它的子级
 * - `floating`：拖到空白处，生成自由主题
 */
export type DropTarget =
  | { kind: "sibling"; anchorId: string; side: "before" | "after" }
  | { kind: "child"; parentId: string; index: number }
  | { kind: "floating"; x: number; y: number };

type Rect = { x: number; y: number; width: number; height: number };

type Best = { bucket: number; distance: number; target: DropTarget };

export type DocumentIndex = {
  parentOf: Map<string, string | null>;
  childrenOf: Map<string, string[]>;
};

const NEAR_X = 8;
const NEAR_Y = 36;
const CORRIDOR_PAD = 40;
const EMPTY_CORRIDOR = 120;

/** 一次拖拽里只建一次；落点解析和预览构建共用，避免每次指针移动都重算父子关系。 */
export function buildDocumentIndex(document: NewMindDocument): DocumentIndex {
  const parentOf = new Map<string, string | null>();
  const childrenOf = new Map<string, string[]>();
  const walk = (node: NewMindNode, parentId: string | null): void => {
    parentOf.set(node.id, parentId);
    childrenOf.set(
      node.id,
      node.children.map((child) => child.id),
    );
    for (const child of node.children) walk(child, node.id);
    if (node.callout) {
      parentOf.set(node.callout.id, node.id);
      childrenOf.set(node.callout.id, []);
      walk(node.callout, node.id);
    }
  };
  walk(document.root, null);
  for (const floating of activeSheet(document).floating ?? []) {
    walk(floating, null);
  }
  return { parentOf, childrenOf };
}

export function dropTargetKey(target: DropTarget): string {
  switch (target.kind) {
    case "sibling":
      return `sibling:${target.anchorId}:${target.side}`;
    case "child":
      return `child:${target.parentId}:${target.index}`;
    case "floating":
      // 空白落点按 8px 取整，避免指针每动一像素就触发一次整图重排。
      return `floating:${Math.round(target.x / 8)}:${Math.round(target.y / 8)}`;
  }
}

export type ResolveDropOptions = {
  layout: ChartLayout;
  document: NewMindDocument;
  point: { x: number; y: number };
  /** 被拖拽的子树（含自己），不能作为落点。 */
  excludedIds?: ReadonlySet<string>;
  structure?: StructureType;
  /** 当前缩放；阈值按屏幕像素折算，缩到 30% 时手感不变。 */
  scale?: number;
};

/**
 * 落点优先级：块内（0）> 块旁缝隙（1）> 通道（2）> 空白（floating）。
 * 同一优先级里取离指针最近的主题。
 */
export function resolveDropTarget(options: ResolveDropOptions): DropTarget {
  const { layout, document, point } = options;
  const excluded = options.excludedIds ?? new Set<string>();
  const structure = options.structure ?? activeStructure(document);
  const index = buildDocumentIndex(document);
  const scale = options.scale && options.scale > 0 ? options.scale : 1;
  const nearX = NEAR_X / scale;
  const nearY = NEAR_Y / scale;
  const rootX = layout.nodes.find((node) => node.depth === 0)?.centerX ?? 0;

  const candidates: Best[] = [];
  const offer = (bucket: number, distance: number, target: DropTarget): void => {
    candidates.push({ bucket, distance, target });
  };

  for (const node of layout.nodes) {
    if (excluded.has(node.id)) continue;
    const kids = childrenOfLayout(index, layout, node.id, excluded);
    const parentId = index.parentOf.get(node.id) ?? null;
    const inside =
      point.x >= node.x &&
      point.x <= node.x + node.width &&
      point.y >= node.y &&
      point.y <= node.y + node.height;

    if (inside) {
      if (parentId === null) {
        // 根主题没有兄弟，上半/下半分别插到第一个/最后一个子级。
        offer(0, 0, {
          kind: "child",
          parentId: node.id,
          index: point.y <= node.centerY ? 0 : kids.length,
        });
      } else {
        // 正好压在中线上时按"前面"处理，与 XMind 实测一致。
        offer(0, 0, {
          kind: "sibling",
          anchorId: node.id,
          side: point.y <= node.centerY ? "before" : "after",
        });
      }
      continue;
    }

    if (corridorRects(node, kids, structure, rootX, scale).some((rect) => contains(rect, point))) {
      offer(2, distanceToRect(node, point), {
        kind: "child",
        parentId: node.id,
        index: childIndexAt(kids, point, structure),
      });
      continue;
    }

    const near =
      point.x >= node.x - nearX &&
      point.x <= node.x + node.width + nearX &&
      point.y >= node.y - nearY &&
      point.y <= node.y + node.height + nearY;
    if (near) {
      offer(
        1,
        distanceToRect(node, point),
        parentId === null
          ? {
              kind: "child",
              parentId: node.id,
              index: point.y <= node.centerY ? 0 : kids.length,
            }
          : {
              kind: "sibling",
              anchorId: node.id,
              side: point.y <= node.centerY ? "before" : "after",
            },
      );
    }
  }

  let best: Best | null = null;
  for (const candidate of candidates) {
    if (
      !best ||
      candidate.bucket < best.bucket ||
      (candidate.bucket === best.bucket && candidate.distance < best.distance)
    ) {
      best = candidate;
    }
  }
  return best ? best.target : { kind: "floating", x: point.x, y: point.y };
}

/** 预览与提交共用：返回不含被拖子树的子级布局节点。 */
export function childrenOfLayout(
  index: DocumentIndex,
  layout: ChartLayout,
  id: string,
  excluded: ReadonlySet<string>,
): LayoutNode[] {
  const ids = index.childrenOf.get(id) ?? [];
  const result: LayoutNode[] = [];
  for (const childId of ids) {
    if (excluded.has(childId)) continue;
    const node = layout.nodeById.get(childId);
    if (node !== undefined) result.push(node);
  }
  return result;
}

function childIndexAt(kids: LayoutNode[], point: { x: number; y: number }, structure: StructureType): number {
  if (kids.length === 0) return 0;
  if (structure === "org-down") {
    const index = kids.findIndex((kid) => point.x < kid.centerX);
    return index < 0 ? kids.length : index;
  }
  const index = kids.findIndex((kid) => point.y < kid.centerY);
  return index < 0 ? kids.length : index;
}

function corridorRects(
  node: LayoutNode,
  kids: LayoutNode[],
  structure: StructureType,
  rootX: number,
  scale: number,
): Rect[] {
  const pad = CORRIDOR_PAD / scale;
  const empty = EMPTY_CORRIDOR / scale;
  if (structure === "org-down") {
    const bottom = kids.length ? Math.max(...kids.map((kid) => kid.y + kid.height)) + 8 : node.y + node.height + empty;
    return [
      {
        x: node.x - 24,
        y: node.y + node.height,
        width: node.width + 48,
        height: Math.max(0, bottom - (node.y + node.height)),
      },
    ];
  }

  const top = Math.min(node.y, ...kids.map((kid) => kid.y)) - pad;
  const bottom = Math.max(node.y + node.height, ...kids.map((kid) => kid.y + kid.height)) + pad;
  const rects: Rect[] = [];

  const right: Rect | null =
    structure === "logic-right" || structure === "mindmap"
      ? {
          x: node.x + node.width,
          y: top,
          width: Math.max(0, (kids.length ? Math.max(...kids.map((kid) => kid.x + kid.width)) + 8 : node.x + node.width + empty) - (node.x + node.width)),
          height: bottom - top,
        }
      : null;
  const left: Rect | null =
    structure === "logic-left" || structure === "mindmap"
      ? {
          x: kids.length ? Math.min(...kids.map((kid) => kid.x)) - 8 : node.x - empty,
          y: top,
          width: Math.max(0, node.x - (kids.length ? Math.min(...kids.map((kid) => kid.x)) - 8 : node.x - empty)),
          height: bottom - top,
        }
      : null;

  // 树形图按节点在中心主题哪一侧决定"子级朝向"：左分支只开左侧通道，右分支只开右侧。
  // 中心主题自身两侧都有子级，两边都开。
  if (structure === "mindmap" && node.depth > 0) {
    return [node.centerX < rootX ? left : right].filter((rect): rect is Rect => rect !== null);
  }
  if (right) rects.push(right);
  if (left) rects.push(left);
  return rects;
}

function contains(rect: Rect, point: { x: number; y: number }): boolean {
  return (
    point.x >= rect.x &&
    point.x <= rect.x + rect.width &&
    point.y >= rect.y &&
    point.y <= rect.y + rect.height
  );
}

function distanceToRect(node: LayoutNode, point: { x: number; y: number }): number {
  const dx = Math.max(node.x - point.x, 0, point.x - (node.x + node.width));
  const dy = Math.max(node.y - point.y, 0, point.y - (node.y + node.height));
  return Math.hypot(dx, dy) + Math.hypot(point.x - node.centerX, point.y - node.centerY) * 0.001;
}
