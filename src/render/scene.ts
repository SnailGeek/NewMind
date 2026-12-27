import type { ChartLayout, LayoutNode } from "../layout/layout-chart";
import { CANVAS_COLOR, FONT_FAMILY } from "../layout/layout-chart";
import type { DropTarget } from "../layout/drop-target";
import { DROP_BLUE, DROP_RED, type DropIndicator } from "../layout/drop-geometry";
import { markerById } from "../model/markers";
import type { Relationship } from "../model/document";
import {
  normalizeOpaqueHexColor,
  resolveTopicStyle,
  type TopicShape,
} from "../model/topic-style";
import { spansForLine, type SpanRun } from "../model/rich-text";
import {
  normalizeObjectLineWidth,
  dashArrayForPattern,
  resolveLinePattern,
  resolveObjectTextStyle,
} from "../model/object-style";
import {
  resolveRunStyle,
  resolveTopicTypography,
  type RunBaseStyle,
} from "../model/typography";

export type SceneBox = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rx: number;
  fill: string;
  isNode?: boolean;
  opacity?: number;
  shape?: TopicShape;
  stroke?: string;
  strokeWidth?: number;
  dash?: number[];
  data?: Record<string, string>;
};

export type SceneOutline = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rx: number;
  stroke: string;
  strokeWidth: number;
  opacity: number;
  dash?: number[];
  fill?: string;
  shape?: TopicShape;
  data?: Record<string, string>;
};

export type SceneText = {
  id: string;
  x: number;
  y: number;
  text: string;
  fontSize: number;
  fontWeight: number;
  fontFamily: string;
  fill: string;
  anchor: "start" | "middle" | "end";
  runs?: SpanRun[];
  opacity?: number;
  data?: Record<string, string>;
};

export type ScenePath = {
  id: string;
  d: string;
  stroke: string;
  strokeWidth: number;
  dash?: number[];
  opacity?: number;
  data?: Record<string, string>;
};

export type SceneHighlight = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rx: number;
  fill: string;
  opacity?: number;
};

export type SceneImage = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  href: string;
  opacity?: number;
};

export type SceneHandle = {
  id: string;
  relationshipId: string;
  index: number;
  x: number;
  y: number;
};

export type SceneBadge = {
  id: string;
  kind: "note" | "collapse" | "marker" | "todo" | "link" | "attachment" | "audio" | "drop" | "plus";
  cx: number;
  cy: number;
  r: number;
  fill: string;
  stroke: string | null;
  label: string | null;
  href?: string;
  opacity?: number;
};

export type ChartScene = {
  background: string;
  /** 外框填充等位于节点与连线之下的底板。 */
  underlays: SceneBox[];
  paths: ScenePath[];
  boxes: SceneBox[];
  outlines: SceneOutline[];
  highlights: SceneHighlight[];
  texts: SceneText[];
  badges: SceneBadge[];
  images: SceneImage[];
  handles: SceneHandle[];
};

export type SceneDropHint = {
  nodeId: string;
  mode: "child" | "before" | "after";
  index?: number;
  /** 指针在图坐标中的位置；让占位框跟随拖拽位置而不是固定在插入槽位。 */
  pointer?: { x: number; y: number };
};

export type SceneMarquee = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type SceneOptions = {
  selectedId: string | null;
  selectedIds?: string[];
  hoveredId?: string | null;
  editingId?: string | null;
  dropIndicator?: DropIndicator | null;
  marquee?: SceneMarquee | null;
  dimmedIds?: string[] | undefined;
  selectedRelationshipId?: string | null;
  selectedAux?: { kind: "boundary" | "summary" | "callout"; id: string; parentId?: string } | null;
  /** 跟手卡的根节点：保留蓝色原位轮廓与加号。 */
  draggedIds?: string[];
  /** 原位整个拖动子树的淡影；不传时退回 draggedIds，兼容只画根节点的调用方。 */
  ghostIds?: string[];
};

const SELECTION_OFFSET = 4;
/** XMind 拖中把原件整层降到 30%：底板、文字和连线都保留原色，一起透出画布。 */
const GHOST_OPACITY = 0.3;
/** 实测 XMind 加号直径约 20world、中心距主题边 14world，纯色不带白圈。 */
const PLUS_BLUE = "#479EED";
const PLUS_OFFSET = 14;

function noteBadge(node: LayoutNode): SceneBadge {
  return {
    id: `${node.id}:note`,
    kind: "note",
    cx: node.x + node.width - 6,
    cy: node.y + 6,
    r: 9,
    fill: "#FFFFFF",
    stroke: null,
    label: null,
  };
}

function collapseBadge(node: LayoutNode): SceneBadge {
  return {
    id: `${node.id}:collapse`,
    kind: "collapse",
    cx: node.x + node.width,
    cy: node.centerY,
    r: 9,
    fill: CANVAS_COLOR,
    stroke: node.depth === 0 ? "#FFFFFF" : node.fill,
    label: node.collapsed ? "+" : "−",
  };
}

function markerBadges(node: LayoutNode): SceneBadge[] {
  return node.markers.flatMap((id, index) => {
    const marker = markerById(id);
    if (!marker) return [];
    return [
      {
        id: `${node.id}:marker:${id}`,
        kind: "marker" as const,
        cx: node.x + 14 + index * 19,
        cy: node.y + (node.depth === 0 ? 18 : 14),
        r: node.depth === 0 ? 9 : 8,
        fill: marker.color,
        stroke: null,
        label: marker.label,
      },
    ];
  });
}

function todoBadge(node: LayoutNode): SceneBadge | null {
  if (node.todo === undefined) return null;
  return {
    id: `${node.id}:todo`,
    kind: "todo",
    cx: node.x + node.width - 28,
    cy: node.y + 13,
    r: 9,
    fill: node.todo ? "#2E9E5B" : CANVAS_COLOR,
    stroke: node.todo ? null : "#9A9A9A",
    label: node.todo ? "✓" : "",
  };
}

function textLines(node: LayoutNode, layout: ChartLayout): { texts: SceneText[]; highlights: SceneHighlight[] } {
  const texts: SceneText[] = [];
  const highlights: SceneHighlight[] = [];
  if (node.text === "") return { texts, highlights };
  const lines = node.text.split("\n");
  const firstCenter = node.contentCenterY - ((lines.length - 1) * node.lineHeight) / 2;
  const textScale = node.textScale > 0 ? node.textScale : 1;
  const base: RunBaseStyle = {
    fontFamily: node.fontFamily,
    fontSize: node.fontSize / textScale,
    fontWeight: node.fontWeight,
    color: node.textColor,
  };
  const anchor =
    node.align === "left" ? ("start" as const) : node.align === "right" ? ("end" as const) : ("middle" as const);
  const lineX =
    node.align === "left"
      ? node.x + node.paddingLeft
      : node.align === "right"
        ? node.x + node.width - node.paddingRight
        : node.centerX;

  lines.forEach((text, index) => {
    const prefix = index === 0 ? (node.numberingPrefix ?? "") : "";
    const runs: SpanRun[] = [];
    if (prefix !== "") {
      runs.push({
        text: prefix,
        bold: false,
        italic: false,
        underline: false,
        strike: false,
        color: node.textColor,
        fontSize: node.fontSize,
        fontFamily: node.fontFamily,
        fontWeight: node.fontWeight,
      });
    }
    for (const run of spansForLine(node.spans, node.text, index)) {
      const style = resolveRunStyle(run, base);
      runs.push({
        text: run.text,
        bold: run.bold,
        italic: run.italic,
        underline: run.underline,
        strike: run.strike,
        color: style.color,
        fontSize: style.fontSize * textScale,
        fontFamily: style.fontFamily,
        fontWeight: style.fontWeight,
        ...(style.highlight === undefined ? {} : { highlight: style.highlight }),
      });
    }
    const y = firstCenter + index * node.lineHeight;
    texts.push({
      id: `${node.id}:line:${index}`,
      x: lineX,
      y,
      text: `${prefix}${text}`,
      fontSize: node.fontSize,
      fontWeight: node.fontWeight,
      fontFamily: node.fontFamily,
      fill: node.textColor,
      anchor,
      runs,
    });

    const widths = runs.map((run) =>
      run.text === ""
        ? 0
        : layout.measureText(run.text, {
            fontFamily: run.fontFamily ?? node.fontFamily,
            fontSize: run.fontSize ?? node.fontSize,
            fontWeight: typeof run.fontWeight === "number" ? run.fontWeight : node.fontWeight,
          }),
    );
    const total = widths.reduce((sum, width) => sum + width, 0);
    let cursor = anchor === "start" ? lineX : anchor === "end" ? lineX - total : lineX - total / 2;
    const highlightHeight = Math.max(1, node.lineHeight - 6);
    runs.forEach((run, runIndex) => {
      const width = widths[runIndex] ?? 0;
      if (run.highlight) {
        highlights.push({
          id: `${node.id}:highlight:${index}:${runIndex}`,
          x: cursor,
          y: y - highlightHeight / 2,
          width,
          height: highlightHeight,
          rx: 3,
          fill: run.highlight,
        });
      }
      cursor += width;
    });
  });
  return { texts, highlights };
}

function labelText(node: LayoutNode): SceneText | null {
  if (node.labels.length === 0) return null;
  return {
    id: `${node.id}:labels`,
    x: node.centerX,
    y: node.y + node.height + 12,
    text: node.labels.map((label) => `#${label}`).join("  "),
    fontSize: 13,
    fontWeight: 400,
    fontFamily: "system-ui, sans-serif",
    fill: "#A8A8A8",
    anchor: "middle",
  };
}

function mediaBadges(node: LayoutNode): SceneBadge[] {
  const badges: SceneBadge[] = [];
  const baseX = node.x + node.width - 20;
  const cy = node.y + node.height - 13;
  if (node.link !== undefined) {
    badges.push({
      id: `${node.id}:link`,
      kind: "link",
      cx: baseX - badges.length * 20,
      cy,
      r: 8,
      fill: "#1E5AA8",
      stroke: null,
      label: "↗",
      href: node.link,
    });
  }
  if (node.hasAttachment) {
    badges.push({
      id: `${node.id}:attachment`,
      kind: "attachment",
      cx: baseX - badges.length * 20,
      cy,
      r: 8,
      fill: "#5A5A5A",
      stroke: null,
      label: "📎",
    });
  }
  if (node.hasAudio) {
    badges.push({
      id: `${node.id}:audio`,
      kind: "audio",
      cx: baseX - badges.length * 20,
      cy,
      r: 8,
      fill: "#2E7D6E",
      stroke: null,
      label: "♪",
    });
  }
  return badges;
}

export type RelationshipCurve = {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  controlPoints: Array<{ x: number; y: number }>;
  d: string;
};

export function relationshipCurve(from: LayoutNode, to: LayoutNode, relationship: Relationship): RelationshipCurve {
  const startX = from.x + from.width;
  const startY = from.centerY;
  const endX = to.x;
  const endY = to.centerY;
  const control = Math.max(60, Math.abs(endX - startX) / 2);
  const controlPoints = relationship.controlPoints?.length === 2
    ? relationship.controlPoints
    : [
        { x: startX + control, y: startY },
        { x: endX - control, y: endY },
      ];
  const [first, second] = controlPoints;
  const d = `M ${startX} ${startY} C ${first!.x} ${first!.y}, ${second!.x} ${second!.y}, ${endX} ${endY}`;
  return { startX, startY, endX, endY, controlPoints, d };
}

function relationshipScene(
  layout: ChartLayout,
  selectedRelationshipId: string | null | undefined,
): { paths: ScenePath[]; texts: SceneText[]; handles: SceneHandle[] } {
  const paths: ScenePath[] = [];
  const texts: SceneText[] = [];
  const handles: SceneHandle[] = [];
  for (const relationship of layout.relationships) {
    const from = layout.nodeById.get(relationship.fromId);
    const to = layout.nodeById.get(relationship.toId);
    if (!from || !to || from.id === to.id) continue;
    const curve = relationshipCurve(from, to, relationship);
    const selected = relationship.id === selectedRelationshipId;
    const relationshipData = { "data-relationship-id": relationship.id };
    const lineColor =
      (relationship.style?.color ? normalizeOpaqueHexColor(relationship.style.color) : null) ?? "#E8A33D";
    const lineWidth = normalizeObjectLineWidth(relationship.style?.width) ?? 2;
    const pattern = resolveLinePattern(relationship.style, "solid");
    const dash = dashArrayForPattern(pattern);
    paths.push({
      id: `relationship:${relationship.id}:hit`,
      d: curve.d,
      stroke: "transparent",
      strokeWidth: 16,
      data: relationshipData,
    });
    if (selected) {
      paths.push({
        id: `relationship:${relationship.id}:halo`,
        d: curve.d,
        stroke: "rgba(47,128,237,0.28)",
        strokeWidth: 12,
      });
    }
    paths.push({
      id: `relationship:${relationship.id}`,
      d: curve.d,
      stroke: selected ? "#2F80ED" : lineColor,
      strokeWidth: selected ? Math.max(3, lineWidth) : lineWidth,
      ...(dash ? { dash } : {}),
      data: relationshipData,
    });
    const arrowColor = selected ? "#2F80ED" : lineColor;
    const [firstControl, secondControl] = curve.controlPoints;
    if (relationship.style?.arrowStart === true) {
      paths.push({
        ...arrowHead(
          `relationship:${relationship.id}:arrow-start`,
          curve.startX,
          curve.startY,
          firstControl!.x,
          firstControl!.y,
          arrowColor,
          lineWidth,
        ),
        data: relationshipData,
      });
    }
    if (relationship.style?.arrowEnd === true) {
      paths.push({
        ...arrowHead(
          `relationship:${relationship.id}:arrow-end`,
          curve.endX,
          curve.endY,
          secondControl!.x,
          secondControl!.y,
          arrowColor,
          lineWidth,
        ),
        data: relationshipData,
      });
    }
    if (selected) {
      curve.controlPoints.forEach((point, index) => {
        handles.push({
          id: `relationship:${relationship.id}:handle:${index}`,
          relationshipId: relationship.id,
          index,
          x: point.x,
          y: point.y,
        });
      });
    }
    if (relationship.text) {
      const [first, second] = curve.controlPoints;
      const midX = (curve.startX + 3 * first!.x + 3 * second!.x + curve.endX) / 8;
      const midY = (curve.startY + 3 * first!.y + 3 * second!.y + curve.endY) / 8;
      const textStyle = resolveObjectTextStyle(relationship.style, {
        fontFamily: FONT_FAMILY,
        fontSize: 14,
        fontWeight: 400,
        color: "#E8C27A",
      });
      texts.push({
        id: `relationship:${relationship.id}:text`,
        x: midX,
        y: midY - 10,
        text: relationship.text,
        fontSize: textStyle.fontSize,
        fontWeight: textStyle.fontWeight,
        fontFamily: textStyle.fontFamily,
        fill: textStyle.color,
        anchor: "middle",
        data: relationshipData,
      });
    }
  }
  return { paths, texts, handles };
}

function arrowHead(
  id: string,
  tipX: number,
  tipY: number,
  fromX: number,
  fromY: number,
  color: string,
  width: number,
): ScenePath {
  const angle = Math.atan2(tipY - fromY, tipX - fromX);
  const size = 8 + width * 1.4;
  const spread = Math.PI / 6;
  const leftX = tipX - size * Math.cos(angle - spread);
  const leftY = tipY - size * Math.sin(angle - spread);
  const rightX = tipX - size * Math.cos(angle + spread);
  const rightY = tipY - size * Math.sin(angle + spread);
  return {
    id,
    d: `M ${leftX} ${leftY} L ${tipX} ${tipY} L ${rightX} ${rightY}`,
    stroke: color,
    strokeWidth: Math.max(1, width),
    opacity: 0.95,
  };
}

function boundaryScene(
  layout: ChartLayout,
  selectedBoundaryId: string | undefined,
): { outlines: SceneOutline[]; texts: SceneText[]; underlays: SceneBox[] } {
  const outlines: SceneOutline[] = [];
  const texts: SceneText[] = [];
  const underlays: SceneBox[] = [];
  for (const boundary of layout.boundaries) {
    const nodes = boundary.topicIds
      .map((id) => layout.nodeById.get(id))
      .filter((node): node is LayoutNode => node !== undefined);
    if (nodes.length === 0) continue;
    const minX = Math.min(...nodes.map((node) => node.x)) - 18;
    const minY = Math.min(...nodes.map((node) => node.y)) - 18;
    const maxX = Math.max(...nodes.map((node) => node.x + node.width)) + 18;
    const maxY = Math.max(...nodes.map((node) => node.y + node.height)) + 18;
    const data = { "data-boundary-id": boundary.id };
    const lineColor =
      (boundary.style?.color ? normalizeOpaqueHexColor(boundary.style.color) : null) ?? "#F2B804";
    const lineWidth = normalizeObjectLineWidth(boundary.style?.width) ?? 2;
    const pattern = resolveLinePattern(boundary.style, "dashed");
    const dash = dashArrayForPattern(pattern);
    const fill = boundary.style?.fill ? normalizeOpaqueHexColor(boundary.style.fill) ?? undefined : undefined;
    if (fill) {
      underlays.push({
        id: `boundary:${boundary.id}:fill`,
        x: minX,
        y: minY,
        width: maxX - minX,
        height: maxY - minY,
        rx: 18,
        fill,
        opacity: 0.9,
        data,
      });
    }
    if (boundary.id === selectedBoundaryId) {
      outlines.push({
        id: `boundary:${boundary.id}:halo`,
        x: minX,
        y: minY,
        width: maxX - minX,
        height: maxY - minY,
        rx: 18,
        stroke: "rgba(47,128,237,0.28)",
        strokeWidth: lineWidth + 8,
        opacity: 1,
        data,
      });
    }
    outlines.push({
      id: `boundary:${boundary.id}`,
      x: minX,
      y: minY,
      width: maxX - minX,
      height: maxY - minY,
      rx: 18,
      stroke: lineColor,
      strokeWidth: lineWidth,
      opacity: 0.95,
      ...(dash ? { dash } : {}),
      data,
    });
    if (boundary.text) {
      const textStyle = resolveObjectTextStyle(boundary.style, {
        fontFamily: FONT_FAMILY,
        fontSize: 14,
        fontWeight: 500,
        color: lineColor,
      });
      texts.push({
        id: `boundary:${boundary.id}:text`,
        x: minX + 12,
        y: minY + 16,
        text: boundary.text,
        fontSize: textStyle.fontSize,
        fontWeight: textStyle.fontWeight,
        fontFamily: textStyle.fontFamily,
        fill: textStyle.color,
        anchor: "start",
        data,
      });
    }
  }
  return { outlines, texts, underlays };
}

function summaryScene(
  layout: ChartLayout,
  node: LayoutNode,
  selectedAux: SceneOptions["selectedAux"],
): { paths: ScenePath[]; boxes: SceneBox[]; texts: SceneText[] } {
  const paths: ScenePath[] = [];
  const boxes: SceneBox[] = [];
  const texts: SceneText[] = [];
  if (!node.summaries) return { paths, boxes, texts };
  const children = node.childIds
    .map((id) => layout.nodeById.get(id))
    .filter((child): child is LayoutNode => child !== undefined);
  for (const summary of node.summaries) {
    const first = children[summary.startIndex];
    const last = children[summary.endIndex];
    if (!first || !last) continue;
    const data = { "data-summary-id": summary.id, "data-summary-parent-id": node.id };
    const selected =
      selectedAux?.kind === "summary" &&
      selectedAux.id === summary.id &&
      (selectedAux.parentId === undefined || selectedAux.parentId === node.id);
    const textStyle = resolveObjectTextStyle(summary.style, {
      fontFamily: FONT_FAMILY,
      fontSize: 16,
      fontWeight: 500,
      color: "#FFFFFF",
    });
    const lineColor =
      (summary.style?.color ? normalizeOpaqueHexColor(summary.style.color) : null) ?? "#9A9A9A";
    const lineWidth = normalizeObjectLineWidth(summary.style?.width) ?? 2;
    const pattern = resolveLinePattern(summary.style, "solid");
    const dash = dashArrayForPattern(pattern);
    const hasExplicitLineStyle =
      summary.style?.color !== undefined ||
      summary.style?.width !== undefined ||
      summary.style?.dashed !== undefined ||
      summary.style?.linePattern !== undefined;
    const fill = (summary.style?.fill === undefined ? null : normalizeOpaqueHexColor(summary.style.fill)) ?? "#2A2A2A";
    const bracketX = Math.max(first.x + first.width, last.x + last.width) + 14;
    const top = first.centerY;
    const bottom = last.centerY;
    paths.push({
      id: `summary:${summary.id}:bracket`,
      d: `M ${bracketX - 10} ${top} H ${bracketX} V ${bottom} H ${bracketX - 10}`,
      stroke: selected ? "#2F80ED" : lineColor,
      strokeWidth: selected ? Math.max(3, lineWidth) : lineWidth,
      ...(dash ? { dash } : {}),
      data,
    });
    const boxX = bracketX + 10;
    const measured = layout.measureText(summary.text, {
      fontFamily: textStyle.fontFamily,
      fontSize: textStyle.fontSize,
      fontWeight: textStyle.fontWeight,
    });
    const boxWidth = Math.max(156, measured + 32);
    const boxHeight = Math.max(40, textStyle.fontSize * 2.4);
    const boxY = (top + bottom) / 2 - boxHeight / 2;
    const boxStroke = selected ? "#2F80ED" : hasExplicitLineStyle ? lineColor : undefined;
    const boxStrokeWidth = selected ? Math.max(3, lineWidth) : hasExplicitLineStyle ? lineWidth : undefined;
    boxes.push({
      id: `summary:${summary.id}:box`,
      x: boxX,
      y: boxY,
      width: boxWidth,
      height: boxHeight,
      rx: 10,
      fill,
      ...(boxStroke === undefined || boxStrokeWidth === undefined
        ? {}
        : { stroke: boxStroke, strokeWidth: boxStrokeWidth }),
      ...(dash && hasExplicitLineStyle ? { dash } : {}),
      data,
    });
    texts.push({
      id: `summary:${summary.id}:text`,
      x: boxX + boxWidth / 2,
      y: boxY + boxHeight / 2,
      text: summary.text,
      fontSize: textStyle.fontSize,
      fontWeight: textStyle.fontWeight,
      fontFamily: textStyle.fontFamily,
      fill: textStyle.color,
      anchor: "middle",
      data,
    });
  }
  return { paths, boxes, texts };
}

function calloutScene(
  layout: ChartLayout,
  node: LayoutNode,
  selectedAux: SceneOptions["selectedAux"],
): { paths: ScenePath[]; boxes: SceneBox[]; texts: SceneText[] } {
  if (!node.callout) return { paths: [], boxes: [], texts: [] };
  const callout = node.callout;
  const data = { "data-callout-id": callout.id, "data-callout-parent-id": node.id };
  const selected = selectedAux?.kind === "callout" && selectedAux.id === callout.id;
  const resolved = resolveTopicStyle(
    callout.style ? { style: callout.style } : {},
    { fill: "#2F2F2F", textColor: "#FFFFFF" },
  );
  const typography = resolveTopicTypography(callout.style, {
    fontFamily: FONT_FAMILY,
    fontSize: 16,
    fontWeight: 400,
    lineHeight: 20,
  });
  const x = node.x + node.width + 28;
  const y = node.y - 14;
  const measured = layout.measureText(callout.text, {
    fontFamily: typography.fontFamily,
    fontSize: typography.fontSize,
    fontWeight: typography.fontWeight,
  });
  const width = Math.max(176, measured + 32);
  const height = Math.max(44, typography.lineHeight * 2.2);
  let runs: SpanRun[] | undefined;
  if (callout.spans && callout.spans.length > 0 && !callout.text.includes("\n")) {
    const base: RunBaseStyle = {
      fontFamily: typography.fontFamily,
      fontSize: typography.fontSize,
      fontWeight: typography.fontWeight,
      color: resolved.textColor,
    };
    runs = spansForLine(callout.spans, callout.text, 0).map((run) => {
      const style = resolveRunStyle(run, base);
      return {
        text: run.text,
        bold: run.bold,
        italic: run.italic,
        underline: run.underline,
        strike: run.strike,
        color: style.color,
        fontSize: style.fontSize,
        fontFamily: style.fontFamily,
        fontWeight: style.fontWeight,
        ...(style.highlight === undefined ? {} : { highlight: style.highlight }),
      };
    });
  }
  const boxStroke = selected ? "#2F80ED" : resolved.borderEnabled ? resolved.borderColor : undefined;
  const boxStrokeWidth = selected ? Math.max(2, resolved.borderWidth) : resolved.borderEnabled ? resolved.borderWidth : undefined;
  return {
    paths: [
      {
        id: `callout:${callout.id}:leader`,
        d: `M ${node.x + node.width} ${node.y + 12} C ${node.x + node.width + 14} ${node.y + 12}, ${x - 10} ${y + 8}, ${x} ${y + 14}`,
        stroke:
          (callout.style?.borderColor ? normalizeOpaqueHexColor(callout.style.borderColor) : null) ??
          "#8C8C8C",
        strokeWidth: 1.5,
        dash: [4, 4],
        data,
      },
    ],
    boxes: [
      {
        id: `callout:${callout.id}:box`,
        x,
        y,
        width,
        height,
        rx: 10,
        fill: resolved.fill,
        shape: resolved.shape,
        ...(boxStroke === undefined || boxStrokeWidth === undefined
          ? {}
          : { stroke: boxStroke, strokeWidth: boxStrokeWidth }),
        data,
      },
    ],
    texts: [
      {
        id: `callout:${callout.id}:text`,
        x: x + width / 2,
        y: y + height / 2,
        text: callout.text,
        fontSize: typography.fontSize,
        fontWeight: typography.fontWeight,
        fontFamily: typography.fontFamily,
        fill: resolved.textColor,
        anchor: "middle",
        ...(runs === undefined ? {} : { runs }),
        data,
      },
    ],
  };
}

export function buildScene(layout: ChartLayout, options: SceneOptions): ChartScene {
  const draggedRoots = new Set(options.draggedIds ?? []);
  const ghostIds = new Set(options.ghostIds ?? options.draggedIds ?? []);
  const scene: ChartScene = {
    background: layout.background,
    underlays: [],
    paths: layout.edges.map((edge) => ({
      id: edge.id,
      d: edge.path,
      stroke: edge.color,
      strokeWidth: layout.lineWidth,
      ...(ghostIds.has(edge.parentId) || (edge.childId !== null && ghostIds.has(edge.childId))
        ? { opacity: GHOST_OPACITY }
        : {}),
    })),
    boxes: [],
    outlines: [],
    highlights: [],
    texts: [],
    badges: [],
    images: [],
    handles: [],
  };
  const hoveredId = options.hoveredId ?? null;
  const editingId = options.editingId ?? null;
  const relationships = relationshipScene(layout, options.selectedRelationshipId);
  scene.paths.push(...relationships.paths);
  scene.texts.push(...relationships.texts);
  scene.handles.push(...relationships.handles);
  const boundaries = boundaryScene(
    layout,
    options.selectedAux?.kind === "boundary" ? options.selectedAux.id : undefined,
  );
  scene.outlines.push(...boundaries.outlines);
  scene.texts.push(...boundaries.texts);
  scene.underlays.push(...boundaries.underlays);

  for (const node of layout.nodes) {
    const dragged = draggedRoots.has(node.id);
    scene.boxes.push({
      id: `${node.id}:box`,
      x: node.x,
      y: node.y,
      width: node.width,
      height: node.height,
      rx: node.shape === "rounded" ? 16 : 0,
      fill: node.fill,
      isNode: true,
      shape: node.shape,
      ...(node.borderEnabled ? { stroke: node.borderColor, strokeWidth: node.borderWidth } : {}),
    });

    if (dragged) {
      scene.outlines.push({
        id: `${node.id}:drop-slot`,
        x: node.x - 2,
        y: node.y - 2,
        width: node.width + 4,
        height: node.height + 4,
        rx: node.shape === "rounded" ? 18 : 0,
        shape: node.shape,
        stroke: DROP_BLUE,
        strokeWidth: 2,
        opacity: 1,
      });
    }

    // 原位置换成了整棵子树的淡影，不能再叠着普通选择白框；蓝框只标记被抓住的根。
    if (!ghostIds.has(node.id) && (node.id === options.selectedId || options.selectedIds?.includes(node.id))) {
      scene.outlines.push({
        id: `${node.id}:selection`,
        x: node.x - SELECTION_OFFSET,
        y: node.y - SELECTION_OFFSET,
        width: node.width + SELECTION_OFFSET * 2,
        height: node.height + SELECTION_OFFSET * 2,
        rx: node.shape === "rounded" ? 16 + SELECTION_OFFSET : 0,
        shape: node.shape,
        stroke: "#FFFFFF",
        strokeWidth: 2,
        opacity: 0.9,
      });
    }

    if (node.id !== editingId) {
      const lines = textLines(node, layout);
      scene.texts.push(...lines.texts);
      scene.highlights.push(...lines.highlights);
    }
    if (node.equation !== undefined && node.equationY !== undefined) {
      scene.texts.push({
        id: `${node.id}:equation`,
        x: node.centerX,
        y: node.equationY,
        text: node.equation,
        fontSize: 16,
        fontWeight: 400,
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
        fill: node.textColor,
        anchor: "middle",
      });
    }
    if (node.image) {
      scene.images.push({
        id: `${node.id}:image`,
        x: node.image.x,
        y: node.image.y,
        width: node.image.width,
        height: node.image.height,
        href: node.image.src,
      });
    }
    const labels = labelText(node);
    if (labels) scene.texts.push(labels);
    scene.badges.push(...markerBadges(node));
    scene.badges.push(...mediaBadges(node));
    const todo = todoBadge(node);
    if (todo) scene.badges.push(todo);
    if (node.hasNote) scene.badges.push(noteBadge(node));
    if (node.hasChildren && (node.collapsed || node.id === hoveredId || node.id === options.selectedId)) {
      scene.badges.push(collapseBadge(node));
    }
    const summary = summaryScene(layout, node, options.selectedAux);
    scene.paths.push(...summary.paths);
    scene.boxes.push(...summary.boxes);
    scene.texts.push(...summary.texts);
    const callout = calloutScene(layout, node, options.selectedAux);
    scene.paths.push(...callout.paths);
    scene.boxes.push(...callout.boxes);
    scene.texts.push(...callout.texts);
  }

  applyGhostOpacity(scene, ghostIds);
  // 拖中源主题仍在原位亮着蓝色轮廓，并保留右边的"加子级"和下方的"加同级"两个按钮。
  for (const id of draggedRoots) {
    const node = layout.nodeById.get(id);
    if (node) {
      scene.badges.push(plusBadge(node, "child"));
      scene.badges.push(plusBadge(node, "sibling"));
    }
  }

  const indicator = options.dropIndicator;
  if (indicator) applyDropIndicator(scene, indicator);

  // 悬停主题时给出加子级/加同级的青色加号，和 XMind 的悬停反馈一致。
  if (hoveredId && !editingId && !indicator && !options.draggedIds?.length) {
    const hovered = layout.nodeById.get(hoveredId);
    if (hovered) {
      scene.badges.push(plusBadge(hovered, "child"));
      scene.badges.push(plusBadge(hovered, "sibling"));
    }
  }
  if (options.marquee) {
    scene.outlines.push({
      id: "marquee",
      x: options.marquee.x,
      y: options.marquee.y,
      width: options.marquee.width,
      height: options.marquee.height,
      rx: 4,
      stroke: "#FFFFFF",
      strokeWidth: 1,
      opacity: 0.8,
      dash: [5, 4],
      fill: "rgba(242, 184, 4, 0.08)",
    });
  }

  if (options.dimmedIds && options.dimmedIds.length > 0) {
    const dimmed = new Set(options.dimmedIds);
    const faded = (id: string): boolean => {
      const separator = id.indexOf(":");
      return dimmed.has(separator >= 0 ? id.slice(0, separator) : id);
    };
    for (const box of scene.boxes) if (box.isNode && faded(box.id)) box.opacity = 0.16;
    for (const highlight of scene.highlights) if (faded(highlight.id)) highlight.opacity = 0.16;
    for (const text of scene.texts) if (faded(text.id)) text.opacity = 0.16;
    for (const badge of scene.badges) if (faded(badge.id)) badge.opacity = 0.16;
    for (const image of scene.images) if (faded(image.id)) image.opacity = 0.16;
  }

  return scene;
}
/** 原位淡影覆盖整棵子树（底板、文字、标记、图片、连线和附加件），新画的落点提示不在其中。 */
function applyGhostOpacity(scene: ChartScene, ghostIds: ReadonlySet<string>): void {
  if (ghostIds.size === 0) return;
  const belongsToGhost = (id: string): boolean => {
    const separator = id.indexOf(":");
    return ghostIds.has(separator >= 0 ? id.slice(0, separator) : id);
  };
  for (const box of scene.boxes) if (belongsToGhost(box.id)) box.opacity = GHOST_OPACITY;
  for (const highlight of scene.highlights) if (belongsToGhost(highlight.id)) highlight.opacity = GHOST_OPACITY;
  for (const text of scene.texts) if (belongsToGhost(text.id)) text.opacity = GHOST_OPACITY;
  for (const badge of scene.badges) if (belongsToGhost(badge.id)) badge.opacity = GHOST_OPACITY;
  for (const image of scene.images) if (belongsToGhost(image.id)) image.opacity = GHOST_OPACITY;
  for (const path of scene.paths) {
    if (belongsToGhost(path.id) && !path.id.startsWith("relationship:")) path.opacity = GHOST_OPACITY;
  }
}

function applyDropIndicator(scene: ChartScene, indicator: DropIndicator): void {
  switch (indicator.kind) {
    case "sibling": {
      scene.boxes.push({ id: "drop-bar", ...indicator.bar, fill: DROP_BLUE });
      if (indicator.stub) {
        scene.paths.push({
          id: "drop-stub",
          d: indicator.stub.d,
          stroke: DROP_BLUE,
          strokeWidth: 2,
        });
      }
      return;
    }
    case "child": {
      // 与 XMind 一样只落下一枚明亮蓝色胶囊和父主题接过来的短连线；目标主题本体只做原位淡影。
      scene.boxes.push({ id: "drop-bar", ...indicator.bar, fill: DROP_BLUE });
      if (indicator.stub) {
        scene.paths.push({
          id: "drop-stub",
          d: indicator.stub.d,
          stroke: DROP_BLUE,
          strokeWidth: 2,
        });
      }
      return;
    }
    case "floating": {
      // XMind 的空白落点没有虚线框或文字提示：跟手卡本身即是反馈，松手后才在原位布置主题。
      return;
    }
    case "invalid": {
      const slot = indicator.slot;
      if (!slot) return;
      scene.outlines.push({
        id: "drop-frame-invalid",
        x: slot.x,
        y: slot.y,
        width: slot.width,
        height: slot.height,
        rx: 16,
        stroke: DROP_RED,
        strokeWidth: 2,
        opacity: 0.95,
        dash: [8, 6],
        fill: "rgba(229, 72, 77, 0.06)",
      });
      return;
    }
  }
}

function plusBadge(node: LayoutNode, kind: "child" | "sibling"): SceneBadge {
  const cx = kind === "child" ? node.x + node.width + PLUS_OFFSET : node.centerX;
  const cy = kind === "child" ? node.centerY : node.y + node.height + PLUS_OFFSET;
  return {
    id: `${node.id}:plus-${kind}`,
    kind: "plus",
    cx,
    cy,
    r: 10,
    fill: PLUS_BLUE,
    stroke: null,
    label: "+",
  };
}
