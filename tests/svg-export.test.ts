// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { layoutChart } from "../src/layout/layout-chart";
import { buildScene } from "../src/render/scene";
import { chartToSvg } from "../src/render/svg-export";
import type { NewMindDocument } from "../src/model/document";

const document: NewMindDocument = {
  version: 2,
  structure: "logic-right",
  root: {
    id: "root",
    text: "导出",
    children: [{ id: "child", text: "SVG", children: [] }],
  },
};

describe("SVG export", () => {
  it("writes a standalone SVG with background and topic text", () => {
    const layout = layoutChart(document, () => 80);
    const scene = buildScene(layout, { selectedId: null });
    const svg = chartToSvg(layout, scene);

    expect(svg.width).toBeGreaterThan(100);
    expect(svg.markup).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svg.markup).toContain(`fill="${layout.background}"`);
    expect(svg.markup).toContain("导出");
    expect(svg.markup).toContain("SVG");
    expect(svg.markup).toContain("viewBox=");
  });
});
