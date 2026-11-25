import classicDark from "../docs/examples/classic-dark.newmind.md";
import { layoutChart, createCanvasTextMeasurer } from "../src/layout/layout-chart";
import { parseNewMindMarkdown } from "../src/model/file-format";
import { buildScene } from "../src/render/scene";
import { paintScene } from "../src/render/svg-painter";

const stage = document.getElementById("stage");
if (!(stage instanceof HTMLElement)) throw new Error("缺少 #stage");

const documentModel = parseNewMindMarkdown(classicDark);
const layout = layoutChart(documentModel, createCanvasTextMeasurer());

const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
svg.setAttribute("width", String(stage.clientWidth));
svg.setAttribute("height", String(stage.clientHeight));
svg.style.display = "block";
stage.appendChild(svg);

const padding = 64;
const scale = Math.min(
  (stage.clientWidth - padding * 2) / layout.bounds.width,
  (stage.clientHeight - padding * 2) / layout.bounds.height,
);
const viewport = {
  scale,
  x: stage.clientWidth / 2 - (layout.bounds.minX + layout.bounds.width / 2) * scale,
  y: stage.clientHeight / 2 - (layout.bounds.minY + layout.bounds.height / 2) * scale,
};

paintScene(svg, buildScene(layout, { selectedId: null }), viewport);
