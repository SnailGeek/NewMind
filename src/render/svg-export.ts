import type { ChartLayout } from "../layout/layout-chart";
import type { ChartScene } from "./scene";
import { paintScene } from "./svg-painter";

const SVG_NS = "http://www.w3.org/2000/svg";
const PADDING = 48;

export type SvgExport = {
  markup: string;
  width: number;
  height: number;
};

export function chartToSvg(layout: ChartLayout, scene: ChartScene): SvgExport {
  const bounds = layout.bounds;
  const width = Math.max(1, Math.ceil(bounds.width + PADDING * 2));
  const height = Math.max(1, Math.ceil(bounds.height + PADDING * 2));
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height));
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);

  const background = document.createElementNS(SVG_NS, "rect");
  background.setAttribute("width", String(width));
  background.setAttribute("height", String(height));
  background.setAttribute("fill", layout.background);
  svg.appendChild(background);

  paintScene(svg, scene, { scale: 1, x: -bounds.minX + PADDING, y: -bounds.minY + PADDING });
  svg.insertBefore(background, svg.firstChild);
  return { markup: new XMLSerializer().serializeToString(svg), width, height };
}

export async function svgToPng(markup: string, width: number, height: number, scale = 2): Promise<Uint8Array> {
  const image = new Image();
  const url = URL.createObjectURL(new Blob([markup], { type: "image/svg+xml;charset=utf-8" }));
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("无法把 SVG 转成图片"));
      image.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(width * scale);
    canvas.height = Math.ceil(height * scale);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("当前环境不支持画布导出");
    context.scale(scale, scale);
    context.drawImage(image, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("无法生成 PNG");
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}
