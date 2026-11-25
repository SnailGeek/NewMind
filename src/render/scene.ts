import type { ChartLayout, LayoutNode } from "../layout/layout-chart";
import { CANVAS_COLOR } from "../layout/layout-chart";

export type SceneBox = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rx: number;
  fill: string;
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
  anchor: "middle";
};

export type ScenePath = {
  id: string;
  d: string;
  stroke: string;
  strokeWidth: number;
};

export type SceneBadge = {
  id: string;
  kind: "note" | "collapse";
  cx: number;
  cy: number;
  r: number;
  fill: string;
  stroke: string | null;
  label: string | null;
};

export type ChartScene = {
  background: string;
  paths: ScenePath[];
  boxes: SceneBox[];
  outlines: SceneOutline[];
  texts: SceneText[];
  badges: SceneBadge[];
};

export type SceneOptions = {
  selectedId: string | null;
  hoveredId?: string | null;
  editingId?: string | null;
};

const SELECTION_OFFSET = 4;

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

function textLines(node: LayoutNode): SceneText[] {
  if (node.text === "") return [];
  const lines = node.text.split("\n");
  const firstCenter = node.centerY - ((lines.length - 1) * node.lineHeight) / 2;
  return lines.map((text, index) => ({
    id: `${node.id}:line:${index}`,
    x: node.centerX,
    y: firstCenter + index * node.lineHeight,
    text,
    fontSize: node.fontSize,
    fontWeight: node.fontWeight,
    fontFamily: node.fontFamily,
    fill: node.textColor,
    anchor: "middle" as const,
  }));
}

export function buildScene(layout: ChartLayout, options: SceneOptions): ChartScene {
  const scene: ChartScene = {
    background: CANVAS_COLOR,
    paths: layout.edges.map((edge) => ({
      id: edge.id,
      d: edge.path,
      stroke: edge.color,
      strokeWidth: 4,
    })),
    boxes: [],
    outlines: [],
    texts: [],
    badges: [],
  };
  const hoveredId = options.hoveredId ?? null;
  const editingId = options.editingId ?? null;

  for (const node of layout.nodes) {
    scene.boxes.push({
      id: `${node.id}:box`,
      x: node.x,
      y: node.y,
      width: node.width,
      height: node.height,
      rx: 16,
      fill: node.fill,
    });

    if (node.id === options.selectedId) {
      scene.outlines.push({
        id: `${node.id}:selection`,
        x: node.x - SELECTION_OFFSET,
        y: node.y - SELECTION_OFFSET,
        width: node.width + SELECTION_OFFSET * 2,
        height: node.height + SELECTION_OFFSET * 2,
        rx: 16 + SELECTION_OFFSET,
        stroke: "#FFFFFF",
        strokeWidth: 2,
        opacity: 0.9,
      });
    }

    if (node.id !== editingId) scene.texts.push(...textLines(node));
    if (node.hasNote) scene.badges.push(noteBadge(node));
    if (node.hasChildren && (node.collapsed || node.id === hoveredId || node.id === options.selectedId)) {
      scene.badges.push(collapseBadge(node));
    }
  }

  return scene;
}
