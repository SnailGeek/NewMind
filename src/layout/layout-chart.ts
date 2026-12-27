import type {
  Boundary,
  NewMindDocument,
  NewMindNode,
  Numbering,
  Relationship,
  StructureType,
  TextSpan,
  TopicImage,
  TopicSummary,
} from "../model/document";
import {
  DEFAULT_ROOT_FONT_SIZE,
  paletteForTheme,
  resolveTheme,
  type PaletteEntry,
} from "../model/themes";
import { activeCompact, activeSheet, activeStructure } from "../model/document";
import { resolveTopicStyle, type TopicAlign, type TopicShape } from "../model/topic-style";
import { spansForLine } from "../model/rich-text";
import {
  normalizeFontSize,
  resolveRunStyle,
  resolveTopicTypography,
  type ResolvedRunStyle,
  type ResolvedTopicTypography,
  type RunBaseStyle,
} from "../model/typography";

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
  spans?: TextSpan[];
  markers: string[];
  labels: string[];
  todo?: boolean;
  numberingPrefix?: string;
  depth: number;
  branchIndex: number | null;
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
  /** 文本块中心；有图片/公式时高于 centerY。 */
  contentCenterY: number;
  image?: { src: string; x: number; y: number; width: number; height: number };
  equation?: string;
  equationY?: number;
  link?: string;
  hasAttachment: boolean;
  hasAudio: boolean;
  lineHeight: number;
  fill: string;
  textColor: string;
  shape: TopicShape;
  align: TopicAlign;
  borderColor: string;
  borderWidth: number;
  borderEnabled: boolean;
  /** 文字对齐的活动区距主题左右缘的间距；椭圆使用内接安全区的边界。 */
  paddingLeft: number;
  paddingRight: number;
  /** 椭圆拟合时对主题与片段字号的整体缩放；其他形状为 1。 */
  textScale: number;
  collapsed: boolean;
  hasChildren: boolean;
  hasNote: boolean;
  childIds: string[];
  summaries?: TopicSummary[];
  callout?: {
    id: string;
    text: string;
    style?: NewMindNode["style"];
    spans?: TextSpan[];
  };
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
  relationships: Relationship[];
  boundaries: Boundary[];
  /** 本图实际使用的结构，拖拽落点判定与插入指示条方向都依赖它。 */
  structure: StructureType;
  /** 同级主题之间的标准间距；没有可参照邻居时，拖拽胶囊按一半预留落点。 */
  siblingGap: { root: number; other: number };
  background: string;
  lineWidth: number;
  bounds: { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number };
  /** 与布局测量一致的文字度量器；场景计算高亮底框时复用。 */
  measureText: MeasureText;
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
const DOWN_GAP = 84;
const ELLIPSE_TEXT_INSET = 2;

function metricsFor(depth: number, fontScale = 1): TopicMetrics {
  const base = depth === 0 ? ROOT_METRICS : depth === 1 ? BRANCH_METRICS : CHILD_METRICS;
  if (fontScale === 1) return base;
  return {
    ...base,
    fontSize: base.fontSize * fontScale,
    lineHeight: base.lineHeight * fontScale,
  };
}

const IMAGE_GAP = 10;
const EQUATION_HEIGHT = 26;

function imageSize(image: TopicImage | undefined): { width: number; height: number } | null {
  if (!image) return null;
  return {
    width: Math.max(120, Math.min(320, image.width ?? 220)),
    height: Math.max(60, Math.min(240, image.height ?? 140)),
  };
}

type ResolvedNodeFonts = {
  metrics: TopicMetrics;
  typography: ResolvedTopicTypography;
  lineHeight: number;
};

/**
 * 主题级排版：显式覆盖 > 深度默认/全局主题。片段里更大的字号会把行高一起撑开，
 * 让场景按统一行距排布时不会上下重叠。
 */
function resolveNodeFonts(
  node: NewMindNode,
  depth: number,
  fontScale: number,
  themeFontFamily: string,
): ResolvedNodeFonts {
  const metrics = metricsFor(depth, fontScale);
  const typography = resolveTopicTypography(node.style, {
    fontFamily: themeFontFamily,
    fontSize: metrics.fontSize,
    fontWeight: metrics.fontWeight,
    lineHeight: metrics.lineHeight,
  });
  let largest = typography.fontSize;
  for (const span of node.spans ?? []) {
    const size = normalizeFontSize(span.fontSize);
    if (size !== undefined && size > largest) largest = size;
  }
  const lineHeight =
    typography.fontSize > 0 ? typography.lineHeight * (largest / typography.fontSize) : typography.lineHeight;
  return { metrics, typography, lineHeight };
}

function runBase(typography: ResolvedTopicTypography, color: string): RunBaseStyle {
  return {
    fontFamily: typography.fontFamily,
    fontSize: typography.fontSize,
    fontWeight: typography.fontWeight,
    color,
  };
}

type ResolvedTextRun = { text: string; style: ResolvedRunStyle };

/** 一行的实际渲染分段（含首行编号前缀），布局测量与场景必须共用这一份解析规则。 */
function resolvedLineRuns(
  node: { text: string; spans?: TextSpan[] | undefined },
  lineIndex: number,
  typography: ResolvedTopicTypography,
  prefix: string | undefined,
): ResolvedTextRun[] {
  const base = runBase(typography, "#000000");
  const runs: ResolvedTextRun[] = spansForLine(node.spans, node.text, lineIndex).map((run) => ({
    text: run.text,
    style: resolveRunStyle(run, base),
  }));
  if (lineIndex === 0 && prefix) {
    runs.unshift({
      text: prefix,
      style: {
        fontFamily: base.fontFamily,
        fontSize: base.fontSize,
        fontWeight: base.fontWeight,
        color: base.color,
      },
    });
  }
  return runs;
}

function measureRuns(runs: readonly ResolvedTextRun[], measureText: MeasureText, factor = 1): number {
  let width = 0;
  for (const run of runs) {
    if (run.text === "") continue;
    width += measureText(run.text, {
      fontFamily: run.style.fontFamily,
      fontSize: run.style.fontSize * factor,
      fontWeight: run.style.fontWeight,
    });
  }
  return width;
}

function measureNode(
  node: NewMindNode,
  depth: number,
  measureText: MeasureText,
  fontScale = 1,
  themeFontFamily = FONT_FAMILY,
  prefix?: string,
) {
  const { metrics, typography, lineHeight } = resolveNodeFonts(node, depth, fontScale, themeFontFamily);
  const lines = node.text.split("\n");
  const textWidth = lines.reduce(
    (width, _line, index) =>
      Math.max(width, measureRuns(resolvedLineRuns(node, index, typography, prefix), measureText)),
    0,
  );
  const image = imageSize(node.image);
  const extra =
    (image === null ? 0 : image.height + IMAGE_GAP) + (node.equation === undefined ? 0 : EQUATION_HEIGHT);
  return {
    metrics,
    typography,
    lineHeight,
    width: Math.max(metrics.minWidth, textWidth + metrics.paddingX * 2, image ? image.width + metrics.paddingX * 2 : 0),
    height: Math.max(metrics.minHeight, lines.length * lineHeight + metrics.paddingY * 2) + extra,
    image,
    extra,
  };
}

type FittedText = {
  fontSize: number;
  lineHeight: number;
  paddingLeft: number;
  paddingRight: number;
  textScale: number;
};

type FitTopicTextInput = {
  metrics: TopicMetrics;
  lines: string[];
  text: string;
  spans?: TextSpan[] | undefined;
  prefix?: string | undefined;
  width: number;
  height: number;
  extra: number;
  shape: TopicShape;
  typography: ResolvedTopicTypography;
  lineHeight: number;
  borderWidth: number;
  measureText: MeasureText;
};

/**
 * 形状切换不改变节点的占用尺寸。椭圆不扩盒，而是在盒内寻找能容纳所有文字行的
 * 最大字号，并返回在这个垂直跨度上仍然位于椭圆内部的对齐边界。
 * 拟合因子同时作用于主题字号与片段字号，保证场景缩放后与测量一致。
 */
function fitTopicText(input: FitTopicTextInput): FittedText {
  const { metrics, lines, width, height, extra, shape, typography, lineHeight, borderWidth, measureText } = input;
  if (shape !== "ellipse") {
    return {
      fontSize: typography.fontSize,
      lineHeight,
      paddingLeft: metrics.paddingX,
      paddingRight: metrics.paddingX,
      textScale: 1,
    };
  }
  const inset = Math.max(borderWidth / 2, 0) + ELLIPSE_TEXT_INSET;
  const rx = width / 2 - inset;
  const ry = height / 2 - inset;
  const runLines = lines.map((_line, index) =>
    resolvedLineRuns({ text: input.text, spans: input.spans }, index, typography, input.prefix),
  );
  const widestAt = (factor: number): number =>
    runLines.reduce((widest, runs) => Math.max(widest, measureRuns(runs, measureText, factor)), 0);
  const fitAt = (factor: number): FittedText | null => {
    const fontSize = typography.fontSize * factor;
    const fittedLineHeight = lineHeight * factor;
    if (rx <= 0 || ry <= 0) return null;
    const blockHalf = (lines.length * fittedLineHeight) / 2;
    const blockCenterOffset = -extra / 2;
    const top = blockCenterOffset - blockHalf;
    const bottom = blockCenterOffset + blockHalf;
    const yExtent = Math.max(Math.abs(top), Math.abs(bottom));
    if (yExtent >= ry) return null;
    const halfWidth = rx * Math.sqrt(1 - (yExtent * yExtent) / (ry * ry));
    if (widestAt(factor) > halfWidth * 2 + 1e-6) return null;
    return {
      fontSize,
      lineHeight: fittedLineHeight,
      paddingLeft: width / 2 - halfWidth,
      paddingRight: width / 2 - halfWidth,
      textScale: factor,
    };
  };
  const full = fitAt(1);
  if (full) return full;
  let low = 0.001;
  let high = 1;
  let best: FittedText = fitAt(low) ?? {
    fontSize: typography.fontSize * low,
    lineHeight: lineHeight * low,
    paddingLeft: width / 2,
    paddingRight: width / 2,
    textScale: low,
  };
  for (let step = 0; step < 28; step += 1) {
    const mid = (low + high) / 2;
    const fitted = fitAt(mid);
    if (fitted) {
      best = fitted;
      low = mid;
    } else {
      high = mid;
    }
  }
  return best;
}

/** 点击命中与绘制共用同一套形状几何：圆角、直角、椭圆。 */
export function hitTestLayoutNode(
  node: Pick<LayoutNode, "x" | "y" | "width" | "height" | "shape">,
  x: number,
  y: number,
): boolean {
  const localX = x - node.x;
  const localY = y - node.y;
  if (localX < 0 || localY < 0 || localX > node.width || localY > node.height) return false;
  if (node.shape === "rect") return true;
  if (node.shape === "ellipse") {
    const rx = node.width / 2;
    const ry = node.height / 2;
    if (rx <= 0 || ry <= 0) return false;
    const dx = (localX - rx) / rx;
    const dy = (localY - ry) / ry;
    return dx * dx + dy * dy <= 1;
  }
  const radius = Math.min(16, node.width / 2, node.height / 2);
  const nearestX = Math.max(radius, Math.min(node.width - radius, localX));
  const nearestY = Math.max(radius, Math.min(node.height - radius, localY));
  const dx = localX - nearestX;
  const dy = localY - nearestY;
  return dx * dx + dy * dy <= radius * radius + 1e-6;
}

function roman(value: number): string {
  const table: [number, string][] = [
    [1000, "M"],
    [900, "CM"],
    [500, "D"],
    [400, "CD"],
    [100, "C"],
    [90, "XC"],
    [50, "L"],
    [40, "XL"],
    [10, "X"],
    [9, "IX"],
    [5, "V"],
    [4, "IV"],
    [1, "I"],
  ];
  let rest = value;
  let result = "";
  for (const [amount, glyph] of table) {
    while (rest >= amount) {
      result += glyph;
      rest -= amount;
    }
  }
  return result;
}

function numberingLabel(numbering: Numbering | undefined, index: number): string | undefined {
  if (!numbering || numbering.pattern === "none") return undefined;
  const start = numbering.startAt ?? 1;
  const value = start + index;
  if (numbering.pattern === "alpha") {
    return `${String.fromCharCode(65 + (value - 1) % 26)}. `;
  }
  if (numbering.pattern === "roman") return `${roman(value)}. `;
  return `${value}. `;
}

function buildLayoutNode(
  node: NewMindNode,
  depth: number,
  branchIndex: number | null,
  x: number,
  y: number,
  prefix: string | undefined,
  measureText: MeasureText,
  palette: PaletteEntry[],
  fontScale: number,
  fontFamily: string,
): LayoutNode {
  const { metrics, typography, lineHeight, width, height, image, extra } = measureNode(
    node,
    depth,
    measureText,
    fontScale,
    fontFamily,
    prefix,
  );
  const paletteEntry = branchIndex === null ? null : palette[branchIndex % palette.length]!;
  const resolved = resolveTopicStyle(node, {
    fill: depth === 0 ? "#FFFFFF" : depth === 1 ? paletteEntry!.branch : paletteEntry!.child,
    textColor: depth === 0 ? "#000000" : depth === 1 ? paletteEntry!.branchText : paletteEntry!.childText,
  });
  const lines = node.text.split("\n");
  const fitted = fitTopicText({
    metrics,
    lines,
    text: node.text,
    spans: node.spans,
    prefix,
    width,
    height,
    extra,
    shape: resolved.shape,
    typography,
    lineHeight,
    borderWidth: resolved.borderWidth,
    measureText,
  });
  const textAreaHeight = height - extra;
  const equationY = y + textAreaHeight + EQUATION_HEIGHT / 2;
  const imageTop = y + textAreaHeight + (node.equation === undefined ? 0 : EQUATION_HEIGHT) + IMAGE_GAP / 2;
  return {
    id: node.id,
    text: node.text,
    ...(node.spans === undefined ? {} : { spans: node.spans }),
    markers: node.markers ? [...node.markers] : [],
    labels: node.labels ? [...node.labels] : [],
    ...(node.todo === undefined ? {} : { todo: node.todo }),
    ...(prefix === undefined ? {} : { numberingPrefix: prefix }),
    depth,
    branchIndex,
    x,
    y,
    width,
    height,
    centerX: x + width / 2,
    centerY: y + height / 2,
    contentCenterY: y + textAreaHeight / 2,
    ...(image === null
      ? {}
      : {
          image: {
            src: node.image!.src,
            x: x + (width - image.width) / 2,
            y: imageTop,
            width: image.width,
            height: image.height,
          },
        }),
    ...(node.equation === undefined ? {} : { equation: node.equation, equationY }),
    ...(node.link === undefined ? {} : { link: node.link }),
    hasAttachment: node.attachment !== undefined,
    hasAudio: node.audio !== undefined,
    fontFamily: typography.fontFamily,
    fontSize: fitted.fontSize,
    fontWeight: typography.fontWeight,
    lineHeight: fitted.lineHeight,
    fill: resolved.fill,
    textColor: resolved.textColor,
    shape: resolved.shape,
    align: resolved.align,
    borderColor: resolved.borderColor,
    borderWidth: resolved.borderWidth,
    borderEnabled: resolved.borderEnabled,
    paddingLeft: fitted.paddingLeft,
    paddingRight: fitted.paddingRight,
    textScale: fitted.textScale,
    collapsed: node.collapsed === true,
    hasChildren: node.children.length > 0,
    hasNote: node.note !== undefined,
    childIds: (node.collapsed ? [] : node.children).map((child) => child.id),
    ...(node.summaries === undefined
      ? {}
      : {
          summaries: node.summaries.map((summary) => ({
            ...summary,
            ...(summary.style ? { style: { ...summary.style } } : {}),
          })),
        }),
    ...(node.callout === undefined
      ? {}
      : {
          callout: {
            id: node.callout.id,
            text: node.callout.text,
            ...(node.callout.style ? { style: { ...node.callout.style } } : {}),
            ...(node.callout.spans ? { spans: node.callout.spans.map((span) => ({ ...span })) } : {}),
          },
        }),
  };
}

export function layoutChart(document: NewMindDocument, measureText: MeasureText): ChartLayout {
  const nodes: LayoutNode[] = [];
  const sheet = activeSheet(document);
  const structure = activeStructure(document);
  const compactScale = activeCompact(document) ? 0.68 : 1;
  const theme = resolveTheme(sheet.theme);
  const palette = paletteForTheme(sheet.theme);
  const fontScale = Math.max(0.4, Math.min(2.5, theme.fontSize / DEFAULT_ROOT_FONT_SIZE));
  const rootGap = ROOT_GAP * compactScale;
  const otherGap = OTHER_GAP * compactScale;
  const rootSiblingGap = ROOT_SIBLING_GAP * compactScale;
  const otherSiblingGap = OTHER_SIBLING_GAP * compactScale;

  const place = (
    node: NewMindNode,
    depth: number,
    branchIndex: number | null,
    x: number,
    top: number,
    prefix?: string,
  ): number => {
    const { height } = measureNode(node, depth, measureText, fontScale, theme.fontFamily, prefix);
    const visibleChildren = node.collapsed ? [] : node.children;
    const siblingGap = depth === 0 ? rootSiblingGap : otherSiblingGap;
    const childHeights = visibleChildren.map(() => 0);
    const childrenBlockHeight = (): number =>
      childHeights.reduce((sum, childHeight) => sum + childHeight, 0) +
      Math.max(0, childHeights.length - 1) * siblingGap;

    // First pass measures each subtree without committing positions.
    const measureSubtree = (candidate: NewMindNode, candidateDepth: number, candidatePrefix?: string): number => {
      const own = measureNode(candidate, candidateDepth, measureText, fontScale, theme.fontFamily, candidatePrefix);
      if (candidate.collapsed || candidate.children.length === 0) return own.height;
      const gap = candidateDepth === 0 ? rootSiblingGap : otherSiblingGap;
      const descendants = candidate.children.map((child, index) =>
        measureSubtree(child, candidateDepth + 1, numberingLabel(candidate.numbering, index)),
      );
      return Math.max(
        own.height,
        descendants.reduce((sum, value) => sum + value, 0) + Math.max(0, descendants.length - 1) * gap,
      );
    };
    visibleChildren.forEach((child, index) => {
      childHeights[index] = measureSubtree(child, depth + 1, numberingLabel(node.numbering, index));
    });

    const subtreeHeight = Math.max(height, childrenBlockHeight());
    const y = top + (subtreeHeight - height) / 2;
    const layoutNode = buildLayoutNode(
      node,
      depth,
      branchIndex,
      x,
      y,
      prefix,
      measureText,
      palette,
      fontScale,
      theme.fontFamily,
    );
    nodes.push(layoutNode);

    let childTop = top + (subtreeHeight - childrenBlockHeight()) / 2;
    visibleChildren.forEach((child, index) => {
      const childX = x + layoutNode.width + (depth === 0 ? rootGap : otherGap);
      place(
        child,
        depth + 1,
        depth === 0 ? index : branchIndex,
        childX,
        childTop,
        numberingLabel(node.numbering, index),
      );
      childTop += childHeights[index]! + siblingGap;
    });
    return subtreeHeight;
  };

  const downGap = DOWN_GAP * compactScale;
  const downDims = new Map<NewMindNode, { width: number; height: number }>();
  const measureDown = (node: NewMindNode, depth: number, prefix?: string): { width: number; height: number } => {
    const cached = downDims.get(node);
    if (cached) return cached;
    const own = measureNode(node, depth, measureText, fontScale, theme.fontFamily, prefix);
    const children = node.collapsed ? [] : node.children;
    if (children.length === 0) {
      const size = { width: own.width, height: own.height };
      downDims.set(node, size);
      return size;
    }
    const sizes = children.map((child, index) => measureDown(child, depth + 1, numberingLabel(node.numbering, index)));
    const rowWidth =
      sizes.reduce((sum, size) => sum + size.width, 0) + Math.max(0, sizes.length - 1) * otherSiblingGap;
    const size = {
      width: Math.max(own.width, rowWidth),
      height: own.height + downGap + Math.max(...sizes.map((entry) => entry.height)),
    };
    downDims.set(node, size);
    return size;
  };

  const placeDown = (
    node: NewMindNode,
    depth: number,
    branchIndex: number | null,
    left: number,
    top: number,
    prefix?: string,
  ): void => {
    const own = measureNode(node, depth, measureText, fontScale, theme.fontFamily, prefix);
    const size = measureDown(node, depth, prefix);
    const x = left + (size.width - own.width) / 2;
    nodes.push(
      buildLayoutNode(node, depth, branchIndex, x, top, prefix, measureText, palette, fontScale, theme.fontFamily),
    );
    const children = node.collapsed ? [] : node.children;
    if (children.length === 0) return;
    const sizes = children.map((child, index) => measureDown(child, depth + 1, numberingLabel(node.numbering, index)));
    const rowWidth =
      sizes.reduce((sum, entry) => sum + entry.width, 0) + Math.max(0, sizes.length - 1) * otherSiblingGap;
    let childLeft = left + (size.width - rowWidth) / 2;
    children.forEach((child, index) => {
      placeDown(
        child,
        depth + 1,
        depth === 0 ? index : branchIndex,
        childLeft,
        top + own.height + downGap,
        numberingLabel(node.numbering, index),
      );
      childLeft += sizes[index]!.width + otherSiblingGap;
    });
  };

  if (structure === "org-down") {
    placeDown(document.root, 0, null, 0, 0);
    for (const floating of sheet.floating ?? []) {
      const position = floating.position;
      if (position === undefined) continue;
      placeDown(floating, 1, 0, position.x, position.y);
    }
  } else {
    place(document.root, 0, null, 0, 0);
    for (const floating of sheet.floating ?? []) {
      const position = floating.position;
      if (position === undefined) continue;
      place(floating, 1, 0, position.x, position.y);
    }
  }

  const mirrorNode = (node: LayoutNode, axis: number): void => {
    const x = 2 * axis - (node.x + node.width);
    node.x = x;
    node.centerX = x + node.width / 2;
    if (node.image) node.image.x = x + (node.width - node.image.width) / 2;
  };
  if (structure === "logic-left") {
    const root = nodes.find((node) => node.depth === 0);
    if (root) {
      const axis = root.centerX;
      const floatingIds = new Set((sheet.floating ?? []).map((node) => node.id));
      // 浮动主题按自身位置摆放，不跟随结构镜像。
      for (const node of nodes) if (node.depth > 0 && !floatingIds.has(node.id)) mirrorNode(node, axis);
    }
  } else if (structure === "mindmap") {
    const root = nodes.find((node) => node.depth === 0);
    if (root) {
      const rootNode = document.root;
      const leftIds = new Set<string>();
      rootNode.children.forEach((child, index) => {
        if (index % 2 === 0) return;
        const collect = (candidate: NewMindNode): void => {
          leftIds.add(candidate.id);
          for (const entry of candidate.children) collect(entry);
        };
        collect(child);
      });
      for (const node of nodes) {
        if (node.id !== rootNode.id && leftIds.has(node.id)) mirrorNode(node, root.centerX);
      }
    }
  }
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const edges: LayoutEdge[] = [];

  const addEdges = (node: NewMindNode, depth: number, branchIndex: number | null): void => {
    const parent = nodeById.get(node.id)!;
    if (node.collapsed || node.children.length === 0) return;

    if (depth === 0 && structure === "logic-right") {
      const stemX = parent.x + parent.width + ROOT_STEM;
      const lastPalette = palette[(node.children.length - 1) % palette.length]!;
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
      const color = palette[childBranchIndex! % palette.length]!.branch;
      let path: string;
      let kind: LayoutEdge["kind"] = "topic";
      if (structure === "org-down") {
        const startY = parent.y + parent.height;
        const endY = childLayout.y;
        const control = Math.max(18, (endY - startY) / 2);
        path = `M ${parent.centerX} ${startY} C ${parent.centerX} ${startY + control}, ${childLayout.centerX} ${endY - control}, ${childLayout.centerX} ${endY}`;
        if (depth === 0) kind = "branch";
      } else if (childLayout.centerX >= parent.centerX) {
        const startX = parent.x + parent.width + (depth === 0 && structure === "logic-right" ? ROOT_STEM : 0);
        const endX = childLayout.x + 2;
        const control = (endX - startX) / 2;
        path = `M ${startX} ${parent.centerY} C ${startX + control} ${parent.centerY}, ${endX - control} ${childLayout.centerY}, ${endX} ${childLayout.centerY}`;
        if (depth === 0) kind = "branch";
      } else {
        const startX = parent.x;
        const endX = childLayout.x + childLayout.width - 2;
        const control = (startX - endX) / 2;
        path = `M ${startX} ${parent.centerY} C ${startX - control} ${parent.centerY}, ${endX + control} ${childLayout.centerY}, ${endX} ${childLayout.centerY}`;
        if (depth === 0) kind = "branch";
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
  for (const floating of sheet.floating ?? []) addEdges(floating, 1, 0);

  let minX = Math.min(...nodes.map((node) => node.x));
  let minY = Math.min(...nodes.map((node) => node.y));
  let maxX = Math.max(...nodes.map((node) => node.x + node.width));
  let maxY = Math.max(...nodes.map((node) => node.y + node.height));
  for (const node of nodes) {
    if (node.summaries && node.summaries.length > 0) {
      const childRight = Math.max(
        node.x + node.width,
        ...node.childIds.map((id) => {
          const child = nodeById.get(id);
          return child ? child.x + child.width : 0;
        }),
      );
      maxX = Math.max(maxX, childRight + 220);
    }
    if (node.callout) {
      maxX = Math.max(maxX, node.x + node.width + 232);
      minY = Math.min(minY, node.y - 70);
    }
  }
  return {
    nodes,
    edges,
    nodeById,
    relationships: sheet.relationships ? sheet.relationships.map((item) => ({ ...item })) : [],
    boundaries: sheet.boundaries
      ? sheet.boundaries.map((item) => ({ ...item, topicIds: [...item.topicIds] }))
      : [],
    structure,
    siblingGap: { root: rootSiblingGap, other: otherSiblingGap },
    background: theme.background,
    lineWidth: theme.lineWidth,
    measureText,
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
