import classicDark from "../docs/examples/classic-dark.newmind.md";
import styleParity from "../docs/examples/style-parity.newmind.md";
import { layoutChart, createCanvasTextMeasurer } from "../src/layout/layout-chart";
import { parseNewMindMarkdown } from "../src/model/file-format";
import { buildScene } from "../src/render/scene";
import { paintScene } from "../src/render/svg-painter";

const stage = document.getElementById("stage");
if (!(stage instanceof HTMLElement)) throw new Error("缺少 #stage");

// ?mode=pixel 与参考图比对时用同文案的样例，避免文字差异掩盖几何差异。
const params = new URLSearchParams(location.search);
const pixelMode = params.get("mode") === "pixel";
const source = pixelMode ? styleParity : classicDark;

const documentModel = parseNewMindMarkdown(source);
const layout = layoutChart(documentModel, createCanvasTextMeasurer());

const width = stage.clientWidth;
const height = stage.clientHeight;

const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
svg.setAttribute("width", String(width));
svg.setAttribute("height", String(height));
svg.style.display = "block";
stage.appendChild(svg);

// ?mode=pixel 时按参考图的 1:1 取景渲染：中心主题左上角落在 (80, 259)，
// 便于和 docs/style-reference.png 做同尺寸像素比对。
const viewport = pixelMode
  ? { scale: 1, x: 80, y: 259 - layout.nodeById.get(documentModel.root.id)!.y }
  : (() => {
      const padding = 64;
      const scale = Math.min((width - padding * 2) / layout.bounds.width, (height - padding * 2) / layout.bounds.height);
      return {
        scale,
        x: width / 2 - (layout.bounds.minX + layout.bounds.width / 2) * scale,
        y: height / 2 - (layout.bounds.minY + layout.bounds.height / 2) * scale,
      };
    })();

paintScene(svg, buildScene(layout, { selectedId: null }), viewport);
