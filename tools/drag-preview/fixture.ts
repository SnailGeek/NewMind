import { createTextMeasurer, layoutChart } from "../../src/layout/layout-chart";
import { buildDocumentIndex, type DropTarget } from "../../src/layout/drop-target";
import {
  draggedBounds,
  dropIndicator,
  floatingSlot,
  type DropRect,
} from "../../src/layout/drop-geometry";
import type { NewMindDocument, NewMindNode } from "../../src/model/document";
import { buildDragPreview } from "../../src/model/drag-preview";
import { buildScene } from "../../src/render/scene";
import { paintScene } from "../../src/render/svg-painter";

const rootNode: NewMindNode = {
  id: "root",
  text: "拖拽测试",
  children: [
    { id: "n1", text: "一", children: [] },
    { id: "n2", text: "二", children: [] },
    { id: "n3", text: "三", children: [] },
    { id: "n4", text: "四", children: [] },
  ],
};

const chartDocument: NewMindDocument = {
  version: 2,
  root: rootNode,
  activeSheetId: "sheet",
  sheets: [
    {
      id: "sheet",
      title: "Sheet 1",
      root: rootNode,
      floating: [],
      relationships: [],
      // 与 XMind 参考一致的浅底，才能看清 30% 原位淡影和 70% 跟手卡。
      theme: { skeleton: "classic-light", background: "#F7F7F5" },
    },
  ],
};

const width = 1200;
const height = 700;
const params = new URLSearchParams(location.search);
const mode = params.get("mode") ?? "idle";

const measurer = createTextMeasurer();
const baseLayout = layoutChart(chartDocument, measurer);
const index = buildDocumentIndex(chartDocument);

const draggedIds = mode === "idle" || mode === "hover" ? [] : mode === "group" ? ["n3", "n4"] : ["n3"];
const leader = baseLayout.nodeById.get("n3")!;
const leaderRect: DropRect = { x: leader.x, y: leader.y, width: leader.width, height: leader.height };

const scale = Math.min(1, (width - 160) / baseLayout.bounds.width, (height - 160) / baseLayout.bounds.height);
const viewport = {
  scale,
  x: (width - baseLayout.bounds.width * scale) / 2 - baseLayout.bounds.minX * scale,
  y: (height - baseLayout.bounds.height * scale) / 2 - baseLayout.bounds.minY * scale,
};
const toWorld = (screenX: number, screenY: number): { x: number; y: number } => ({
  x: (screenX - viewport.x) / scale,
  y: (screenY - viewport.y) / scale,
});
const toScreen = (worldX: number, worldY: number): { x: number; y: number } => ({
  x: worldX * scale + viewport.x,
  y: worldY * scale + viewport.y,
});

let dropTarget: DropTarget | null = null;
// 抓取点按 pointerdown 在卡片内的相对位置算；用左上区域抓取，卡片向右下跟手，便于同时看清落点提示。
let grabX = 0.15;
let grabY = 0.2;
let pointer = { x: leader.centerX, y: leader.centerY };
if (mode === "sibling" || mode === "group") {
  // 指针压在 n2 上半部（XMind：上半 = 插到它前面）；group 的 after n1 是同一个插入位。
  const anchor = baseLayout.nodeById.get("n2")!;
  pointer = { x: anchor.x + anchor.width * 0.45, y: anchor.y + anchor.height * 0.3 };
  dropTarget =
    mode === "group"
      ? { kind: "sibling", anchorId: "n1", side: "after" }
      : { kind: "sibling", anchorId: "n2", side: "before" };
} else if (mode === "child") {
  const parent = baseLayout.nodeById.get("n2")!;
  pointer = { x: parent.x + parent.width + 52, y: parent.centerY };
  // 和 XMind 参考图一样按住卡片下沿拖：卡片贴在新子级列与父主题中心线之上，
  // 只压住父主题右上角，半透明卡下仍能看见蓝色胶囊与连接线。
  grabX = 0.5;
  grabY = 1;
  dropTarget = { kind: "child", parentId: "n2", index: 0 };
} else if (mode === "floating") {
  // 画布右下的真实空白（屏幕坐标映射回世界坐标，避免卡片被视口裁掉）。
  pointer = toWorld(930, 560);
  dropTarget = { kind: "floating", x: pointer.x, y: pointer.y };
}

// 子级落点 = 松手后的槽位：跑一次临时布局只取被拖节点矩形，整图仍用静止布局画。
let childSlot: DropRect | null = null;
if (dropTarget?.kind === "child") {
  const preview = buildDragPreview(chartDocument, draggedIds, dropTarget);
  childSlot = draggedBounds(layoutChart(preview, measurer), draggedIds);
}

const indicator = dropTarget
  ? dropIndicator({
      layout: baseLayout,
      index,
      target: dropTarget,
      structure: baseLayout.structure,
      pointer,
      draggedRect: draggedBounds(baseLayout, draggedIds),
      floatingSlot: floatingSlot(leaderRect, pointer, grabX, grabY),
      childSlot,
      draggedIds,
    })
  : null;

const svg = document.querySelector("svg") as SVGSVGElement;
svg.setAttribute("width", String(width));
svg.setAttribute("height", String(height));
svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
paintScene(
  svg,
  buildScene(baseLayout, {
    selectedId: null,
    hoveredId: mode === "hover" ? "n2" : null,
    dropIndicator: indicator,
    draggedIds,
  }),
  viewport,
);

// 跟手卡：与视图层相同的 DOM 元素、原色、70% 不透明度，按抓取点跟随指针。
if (draggedIds.length > 0) {
  const card = document.createElement("div");
  card.className = "newmind-drag-card";
  const label = document.createElement("span");
  label.className = "newmind-drag-card-label";
  label.textContent = leader.text;
  card.appendChild(label);
  card.style.width = `${leader.width * scale}px`;
  card.style.height = `${leader.height * scale}px`;
  card.style.borderRadius = `${16 * scale}px`;
  card.style.fontSize = `${leader.fontSize * scale}px`;
  card.style.lineHeight = `${leader.lineHeight * scale}px`;
  card.style.fontWeight = String(leader.fontWeight);
  card.style.background = leader.fill;
  card.style.color = leader.textColor;
  const pointed = toScreen(pointer.x, pointer.y);
  card.style.left = `${pointed.x - grabX * leader.width * scale}px`;
  card.style.top = `${pointed.y - grabY * leader.height * scale}px`;
  if (mode === "group") {
    const count = document.createElement("span");
    count.className = "newmind-drag-card-count";
    count.textContent = `+${draggedIds.length - 1}`;
    card.appendChild(count);
  }
  document.body.appendChild(card);
}

window.document.body.dataset.ready = "1";
