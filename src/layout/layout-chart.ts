import type { NewMindDocument, NewMindNode } from "../model/document";

export const FONT_FAMILY = 'system-ui, "PingFang SC", "Microsoft YaHei", sans-serif';
export const CANVAS_COLOR = "#0D0D0D";
export const CHART_PADDING = 48;

export const BRANCH_PALETTE = [
  { branch: "#F2F2F2", branchText: "#000000", child: "#3A3A3A", childText: "#FFFFFF" },
  { branch: "#F22916", branchText: "#FFFFFF", child: "#3A120E", childText: "#FFFFFF" },
  { branch: "#F2B804", branchText: "#000000", child: "#3A2F0A", childText: "#FFFFFF" },
  { branch: "#233ED9", branchText: "#FFFFFF", child: "#101635", childText: "#FFFFFF" },
] as const;

export type TextStyle = {
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
};

export type MeasureText = (text: string, style: TextStyle) => number;

export type LayoutNode = TextStyle & {
  id: string;
  text: string;
  depth: number;
  branchIndex: number | null;
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
  lineHeight: number;
  fill: string;
  textColor: string;
  collapsed: boolean;
  hasChildren: boolean;
  hasNote: boolean;
};

export type LayoutEdge = {
  id: string;
  parentId: string;
  childId: string | null;
  path: string;
  color: string;
  kind: "stem" | "branch" | "topic";
};

export type ChartLayout = {
  nodes: LayoutNode[];
  edges: LayoutEdge[];
  nodeById: ReadonlyMap<string, LayoutNode>;
  bounds: { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number };
};

type TopicMetrics = TextStyle & {
  minWidth: number;
  minHeight: number;
  paddingX: number;
  paddingY: number;
  lineHeight: number;
};

const ROOT_METRICS: TopicMetrics = {
  minWidth: 340,
  minHeight: 138,
  paddingX: 58,
  paddingY: 34,
  fontFamily: FONT_FAMILY,
  fontSize: 56,
  fontWeight: 600,
  lineHeight: 70,
};
const BRANCH_METRICS: TopicMetrics = {
  minWidth: 250,
  minHeight: 90,
  paddingX: 38,
  paddingY: 20,
  fontFamily: FONT_FAMILY,
  fontSize: 36,
  fontWeight: 600,
  lineHeight: 50,
};
const CHILD_METRICS: TopicMetrics = {
  minWidth: 156,
  minHeight: 64,
  paddingX: 10,
  paddingY: 12,
  fontFamily: FONT_FAMILY,
  fontSize: 28,
  fontWeight: 400,
  lineHeight: 40,
};

const ROOT_GAP = 200;
const OTHER_GAP = 52;
const ROOT_SIBLING_GAP = 70;
const OTHER_SIBLING_GAP = 24;
const ROOT_STEM = 25;

function metricsFor(depth: number): TopicMetrics {
  if (depth === 0) return ROOT_METRICS;
  if (depth === 1) return BRANCH_METRICS;
  return CHILD_METRICS;
}

function measureNode(node: NewMindNode, depth: number, measureText: MeasureText) {
  const metrics = metricsFor(depth);
  const lines = node.text.split("\n");
  const textWidth = lines.reduce((width, line) => Math.max(width, measureText(line, metrics)), 0);
  return {
    metrics,
    width: Math.max(metrics.minWidth, textWidth + metrics.paddingX * 2),
    height: Math.max(metrics.minHeight, lines.length * metrics.lineHeight + metrics.paddingY * 2),
  };
}

export function layoutChart(document: NewMindDocument, measureText: MeasureText): ChartLayout {
  const nodes: LayoutNode[] = [];

  const place = (
    node: NewMindNode,
    depth: number,
    branchIndex: number | null,
    x: number,
    top: number,
  ): number => {
    const { metrics, width, height } = measureNode(node, depth, measureText);
    const visibleChildren = node.collapsed ? [] : node.children;
    const siblingGap = depth === 0 ? ROOT_SIBLING_GAP : OTHER_SIBLING_GAP;
    const childHeights = visibleChildren.map(() => 0);
    const childrenBlockHeight = (): number =>
      childHeights.reduce((sum, childHeight) => sum + childHeight, 0) +
      Math.max(0, childHeights.length - 1) * siblingGap;

    // First pass measures each subtree without committing positions.
    const measureSubtree = (candidate: NewMindNode, candidateDepth: number): number => {
      const own = measureNode(candidate, candidateDepth, measureText);
      if (candidate.collapsed || candidate.children.length === 0) return own.height;
      const gap = candidateDepth === 0 ? ROOT_SIBLING_GAP : OTHER_SIBLING_GAP;
      const descendants = candidate.children.map((child) => measureSubtree(child, candidateDepth + 1));
      return Math.max(
        own.height,
        descendants.reduce((sum, value) => sum + value, 0) + Math.max(0, descendants.length - 1) * gap,
      );
    };
    visibleChildren.forEach((child, index) => {
      childHeights[index] = measureSubtree(child, depth + 1);
    });

    const subtreeHeight = Math.max(height, childrenBlockHeight());
    const y = top + (subtreeHeight - height) / 2;
    const palette = branchIndex === null ? null : BRANCH_PALETTE[branchIndex % BRANCH_PALETTE.length]!;
    const layoutNode: LayoutNode = {
      id: node.id,
      text: node.text,
      depth,
      branchIndex,
      x,
      y,
      width,
      height,
      centerX: x + width / 2,
      centerY: y + height / 2,
      fontFamily: metrics.fontFamily,
      fontSize: metrics.fontSize,
      fontWeight: metrics.fontWeight,
      lineHeight: metrics.lineHeight,
      fill: depth === 0 ? "#FFFFFF" : depth === 1 ? palette!.branch : palette!.child,
      textColor: depth === 0 ? "#000000" : depth === 1 ? palette!.branchText : palette!.childText,
      collapsed: node.collapsed === true,
      hasChildren: node.children.length > 0,
      hasNote: node.note !== undefined,
    };
    nodes.push(layoutNode);

    let childTop = top + (subtreeHeight - childrenBlockHeight()) / 2;
    visibleChildren.forEach((child, index) => {
      const childX = x + width + (depth === 0 ? ROOT_GAP : OTHER_GAP);
      place(child, depth + 1, depth === 0 ? index : branchIndex, childX, childTop);
      childTop += childHeights[index]! + siblingGap;
    });
    return subtreeHeight;
  };

  place(document.root, 0, null, 0, 0);
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const edges: LayoutEdge[] = [];

  const addEdges = (node: NewMindNode, depth: number, branchIndex: number | null): void => {
    const parent = nodeById.get(node.id)!;
    if (node.collapsed || node.children.length === 0) return;

    if (depth === 0) {
      const stemX = parent.x + parent.width + ROOT_STEM;
      const lastPalette = BRANCH_PALETTE[(node.children.length - 1) % BRANCH_PALETTE.length]!;
      edges.push({
        id: `${node.id}:stem`,
        parentId: node.id,
        childId: null,
        path: `M ${parent.x + parent.width} ${parent.centerY} H ${stemX}`,
        color: lastPalette.branch,
        kind: "stem",
      });
    }

    node.children.forEach((child, index) => {
      const childLayout = nodeById.get(child.id)!;
      const childBranchIndex = depth === 0 ? index : branchIndex;
      const color = BRANCH_PALETTE[childBranchIndex! % BRANCH_PALETTE.length]!.branch;
      let path: string;
      let kind: LayoutEdge["kind"] = "topic";
      if (depth === 0) {
        const startX = parent.x + parent.width + ROOT_STEM;
        const endX = childLayout.x;
        const gap = endX - startX;
        path = `M ${startX} ${parent.centerY} C ${startX} ${parent.centerY}, ${startX + gap * 0.45} ${childLayout.centerY}, ${endX - gap * 0.35} ${childLayout.centerY} H ${endX}`;
        kind = "branch";
      } else {
        const startX = parent.x + parent.width;
        const endX = childLayout.x + 2;
        const control = (endX - startX) / 2;
        path = `M ${startX} ${parent.centerY} C ${startX + control} ${parent.centerY}, ${endX - control} ${childLayout.centerY}, ${endX} ${childLayout.centerY}`;
      }
      edges.push({
        id: `${node.id}->${child.id}`,
        parentId: node.id,
        childId: child.id,
        path,
        color,
        kind,
      });
      addEdges(child, depth + 1, childBranchIndex);
    });
  };
  addEdges(document.root, 0, null);

  const minX = Math.min(...nodes.map((node) => node.x));
  const minY = Math.min(...nodes.map((node) => node.y));
  const maxX = Math.max(...nodes.map((node) => node.x + node.width));
  const maxY = Math.max(...nodes.map((node) => node.y + node.height));
  return {
    nodes,
    edges,
    nodeById,
    bounds: { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY },
  };
}

export function createCanvasTextMeasurer(): MeasureText {
  const canvas = window.document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("当前环境无法测量节点文字");
  return (text, style) => {
    context.font = `${style.fontWeight} ${style.fontSize}px ${style.fontFamily}`;
    return context.measureText(text).width;
  };
}

/**
 * 拿不到 canvas 2D 上下文时（无 GPU 的沙箱、部分 Wayland 环境、测试用 jsdom）
 * 退回到按字符宽度估算，保证画布仍然可用，只是换行位置略保守。
 */
export function createFallbackTextMeasurer(): MeasureText {
  return (text, style) => {
    let width = 0;
    for (const char of text) {
      width += /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6]/.test(
        char,
      )
        ? style.fontSize
        : style.fontSize * 0.6;
    }
    return width;
  };
}

export function createTextMeasurer(): MeasureText {
  try {
    return createCanvasTextMeasurer();
  } catch {
    return createFallbackTextMeasurer();
  }
}
