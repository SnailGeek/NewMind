// @vitest-environment jsdom
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { layoutChart, hitTestLayoutNode, type MeasureText } from "../src/layout/layout-chart";
import { ChartStore } from "../src/model/chart-store";
import type { NewMindDocument, TopicStyle } from "../src/model/document";
import { parseNewMindMarkdown, serializeNewMindMarkdown } from "../src/model/file-format";
import { resolveTopicStyle } from "../src/model/topic-style";
import { exportXMind, importXMind } from "../src/model/xmind";
import { buildScene } from "../src/render/scene";
import { chartToSvg } from "../src/render/svg-export";

const measure: MeasureText = (text, style) => {
  let width = 0;
  for (const char of text) width += /[\u2E80-\uFFFF]/.test(char) ? style.fontSize : style.fontSize * 0.6;
  return width;
};

function roundTripNewMind(document: NewMindDocument): NewMindDocument {
  return parseNewMindMarkdown(serializeNewMindMarkdown(document));
}

function contentXMind(rootTopic: Record<string, unknown>): Uint8Array {
  return zipSync(
    {
      "content.json": strToU8(
        JSON.stringify([
          {
            id: "sheet-1",
            class: "sheet",
            title: "Sheet",
            rootTopic,
          },
        ]),
      ),
      "manifest.json": strToU8(JSON.stringify({ "file-entries": { "content.json": {} } })),
    },
    { level: 0 },
  );
}

function contentOf(bytes: Uint8Array): any {
  return JSON.parse(strFromU8(unzipSync(bytes)["content.json"]!));
}

describe("主题显式样式模型", () => {
  const defaults = { fill: "#112233", textColor: "#FFFFFF" };

  it("未覆盖的字段使用默认值，边框只有显式颜色或宽度时才绘制", () => {
    expect(resolveTopicStyle({}, defaults)).toEqual({
      fill: "#112233",
      textColor: "#FFFFFF",
      borderColor: "#FFFFFF",
      borderWidth: 2,
      borderEnabled: false,
      shape: "rounded",
      align: "center",
    });
    expect(resolveTopicStyle({ style: { textColor: "#102030" } }, defaults)).toMatchObject({
      borderColor: "#102030",
      borderWidth: 2,
      borderEnabled: false,
    });
    expect(resolveTopicStyle({ style: { borderWidth: 7 } }, defaults)).toMatchObject({
      borderColor: "#FFFFFF",
      borderWidth: 7,
      borderEnabled: true,
    });
    expect(resolveTopicStyle({ style: { borderColor: "#ABCDEF" } }, defaults)).toMatchObject({
      borderColor: "#ABCDEF",
      borderWidth: 2,
      borderEnabled: true,
    });
    expect(
      resolveTopicStyle(
        {
          style: {
            fill: "#AABBCC",
            textColor: "#112233",
            borderColor: "#FF0000",
            borderWidth: 6,
            shape: "ellipse",
            align: "right",
          },
        },
        defaults,
      ),
    ).toEqual({
      fill: "#AABBCC",
      textColor: "#112233",
      borderColor: "#FF0000",
      borderWidth: 6,
      borderEnabled: true,
      shape: "ellipse",
      align: "right",
    });
  });

  it("ChartStore 逐字段合并、逐条撤销，清除整份只占一步历史", () => {
    const store = new ChartStore(
      {
        version: 2,
        root: {
          id: "root",
          text: "根",
          children: [{ id: "child", text: "子", children: [] }],
        },
      },
      (() => {
        let i = 0;
        return () => `new_${++i}`;
      })(),
    );
    store.execute({ type: "patch-topic", id: "root", patch: { style: { fill: "#AA1122" } } });
    store.execute({
      type: "patch-topic",
      id: "root",
      patch: { style: { textColor: "#BBCCDD", borderWidth: 4 } },
    });
    expect(store.getState().document.root.style).toEqual({
      fill: "#AA1122",
      textColor: "#BBCCDD",
      borderWidth: 4,
    });
    // 父主题上的覆盖不会级联到子主题。
    expect(store.getState().document.root.children[0]!.style).toBeUndefined();

    store.undo();
    expect(store.getState().document.root.style).toEqual({ fill: "#AA1122" });
    store.undo();
    expect(store.getState().document.root.style).toBeUndefined();
    store.redo();
    store.redo();
    expect(store.getState().document.root.style).toEqual({
      fill: "#AA1122",
      textColor: "#BBCCDD",
      borderWidth: 4,
    });

    store.execute({ type: "patch-topic", id: "root", patch: { style: { shape: "rect" } } });
    store.execute({
      type: "patch-topic",
      id: "root",
      patch: { style: { fill: undefined } as unknown as TopicStyle },
    });
    expect(store.getState().document.root.style).toEqual({
      textColor: "#BBCCDD",
      borderWidth: 4,
      shape: "rect",
    });
    store.execute({ type: "patch-topic", id: "root", patch: { style: null } });
    expect(store.getState().document.root.style).toBeUndefined();
    store.undo();
    expect(store.getState().document.root.style).toEqual({
      textColor: "#BBCCDD",
      borderWidth: 4,
      shape: "rect",
    });
  });
});

describe("主题显式样式布局、场景与静态导出", () => {
  const root = (style?: TopicStyle): NewMindDocument => ({
    version: 2,
    root: {
      id: "root",
      text: "中心",
      ...(style ? { style } : {}),
      children: [],
    },
  });

  it("切换形状不改变主题占用尺寸；椭圆缩小文字并增加安全内边距", () => {
    const make = (style: TopicStyle) => ({
      version: 2 as const,
      root: {
        id: "root",
        text: "中心",
        children: [
          {
            id: "long",
            text: "一二三四五六七八九十\n一二三四五六七八九十",
            style,
            children: [],
          },
        ],
      },
    });
    const rounded = layoutChart(make({ shape: "rounded" }), measure);
    const rect = layoutChart(make({ shape: "rect" }), measure);
    const ellipse = layoutChart(make({ shape: "ellipse" }), measure);
    for (const id of ["root", "long"]) {
      const a = rounded.nodeById.get(id)!;
      const b = rect.nodeById.get(id)!;
      const c = ellipse.nodeById.get(id)!;
      expect([b.x, b.y, b.width, b.height]).toEqual([a.x, a.y, a.width, a.height]);
      expect([c.x, c.y, c.width, c.height]).toEqual([a.x, a.y, a.width, a.height]);
    }
    const roundedLong = rounded.nodeById.get("long")!;
    const ellipseLong = ellipse.nodeById.get("long")!;
    expect(roundedLong.fontSize).toBe(36);
    expect(ellipseLong.fontSize).toBeLessThan(roundedLong.fontSize);
    expect(ellipseLong.paddingLeft).toBeGreaterThan(38);
    expect(ellipseLong.paddingLeft).toBeCloseTo(ellipseLong.paddingRight, 8);
  });

  it("绘制显式填充、文字色、独立边框（默认宽 2）及对齐", () => {
    const doc = root({
      fill: "#AABBCC",
      borderColor: "#FF0000",
      shape: "ellipse",
      align: "right",
    });
    const layout = layoutChart(doc, measure);
    const node = layout.nodeById.get("root")!;
    expect(node).toMatchObject({
      fill: "#AABBCC",
      textColor: "#000000",
      borderColor: "#FF0000",
      borderWidth: 2,
      borderEnabled: true,
      shape: "ellipse",
      align: "right",
    });
    const scene = buildScene(layout, { selectedId: null });
    expect(scene.boxes.find((box) => box.id === "root:box")).toMatchObject({
      shape: "ellipse",
      fill: "#AABBCC",
      stroke: "#FF0000",
      strokeWidth: 2,
    });
    const text = scene.texts.find((entry) => entry.id === "root:line:0")!;
    expect(text).toMatchObject({ anchor: "end", fill: "#000000" });
    expect(text.x).toBeCloseTo(node.x + node.width - node.paddingRight, 8);

    const svg = chartToSvg(layout, scene);
    const host = document.createElement("div");
    host.innerHTML = svg.markup;
    const shape = host.querySelector('[data-node-id="root"]')!;
    expect(shape.tagName.toLowerCase()).toBe("ellipse");
    expect(shape.getAttribute("fill")).toBe("#AABBCC");
    expect(shape.getAttribute("stroke")).toBe("#FF0000");
    expect(shape.getAttribute("stroke-width")).toBe("2");
    const renderedText = host.querySelector("text")!;
    expect(renderedText.getAttribute("text-anchor")).toBe("end");
  });

  it("没有显式边框时不描边；仅显式宽度时沿用有效文字色", () => {
    const none = layoutChart(root({ fill: "#AABBCC" }), measure);
    expect(none.nodeById.get("root")!.borderEnabled).toBe(false);
    expect(buildScene(none, { selectedId: null }).boxes.find((box) => box.id === "root:box")?.stroke).toBeUndefined();

    const widthOnly = layoutChart(root({ borderWidth: 5, textColor: "#123456", shape: "rect" }), measure);
    const node = widthOnly.nodeById.get("root")!;
    expect(node).toMatchObject({ borderEnabled: true, borderColor: "#123456", borderWidth: 5, shape: "rect" });
    expect(buildScene(widthOnly, { selectedId: null }).boxes.find((box) => box.id === "root:box")).toMatchObject({
      shape: "rect",
      rx: 0,
      stroke: "#123456",
      strokeWidth: 5,
    });
  });

  it("圆角、直角与椭圆的命中区域和绘制形状一致", () => {
    const node = { x: 10, y: 20, width: 100, height: 60 };
    expect(hitTestLayoutNode({ ...node, shape: "rect" }, 10, 20)).toBe(true);
    expect(hitTestLayoutNode({ ...node, shape: "rounded" }, 10, 20)).toBe(false);
    expect(hitTestLayoutNode({ ...node, shape: "rounded" }, 60, 50)).toBe(true);
    expect(hitTestLayoutNode({ ...node, shape: "ellipse" }, 10, 20)).toBe(false);
    expect(hitTestLayoutNode({ ...node, shape: "ellipse" }, 60, 50)).toBe(true);
    expect(hitTestLayoutNode({ ...node, shape: "ellipse" }, 60, 20)).toBe(true);
    expect(hitTestLayoutNode({ ...node, shape: "ellipse" }, 111, 50)).toBe(false);
  });
});

describe("XMind 显式样式导入导出", () => {
  it("导出六个显式字段并保持无覆盖的字段不写入", async () => {
    let warnings: string[] = [];
    const bytes = await exportXMind(
      {
        version: 2,
        root: {
          id: "root",
          text: "根",
          style: {
            fill: "#aabbcc",
            textColor: "#112233",
            borderColor: "#ff0000",
            borderWidth: 6,
            shape: "ellipse",
            align: "right",
          },
          children: [{ id: "plain", text: "无样式", children: [] }],
        },
      },
      { onWarnings: (list) => (warnings = list) },
    );
    const content = contentOf(bytes);
    expect(content[0].rootTopic.style).toEqual({
      properties: {
        "svg:fill": "#AABBCC",
        "fo:color": "#112233",
        "border-line-color": "#FF0000",
        "border-line-width": "6pt",
        "shape-class": "org.xmind.topicShape.ellipse",
        "fo:text-align": "right",
      },
    });
    expect(content[0].rootTopic.children.attached[0].style).toBeUndefined();
    expect(warnings).toEqual([]);

    const imported = importXMind(bytes);
    expect(imported.warnings).toEqual([]);
    expect(() => roundTripNewMind(imported.document)).not.toThrow();
    expect(imported.document.root.style).toEqual({
      fill: "#AABBCC",
      textColor: "#112233",
      borderColor: "#FF0000",
      borderWidth: 6,
      shape: "ellipse",
      align: "right",
    });
    expect(imported.document.root.children[0]!.style).toBeUndefined();
  });

  it("导出跳过不支持的显式字段并报告可读警告", async () => {
    let warnings: string[] = [];
    const bytes = await exportXMind(
      {
        version: 2,
        root: {
          id: "root",
          text: "保留颜色",
          style: {
            fill: "#00FF00",
            textColor: "rgba(0,0,0,0.5)",
            borderColor: "#12345678",
            borderWidth: 18,
            shape: "diamond" as never,
            align: "justify" as never,
            fontSize: 18,
            fontWeight: "700",
          },
          children: [],
        },
      },
      { onWarnings: (list) => (warnings = list) },
    );
    const content = contentOf(bytes);
    expect(content[0].rootTopic.style).toEqual({ properties: { "svg:fill": "#00FF00" } });
    expect(warnings.join("\n")).toContain("「保留颜色」");
    expect(warnings.join("\n")).toContain("未写入 .xmind");
    expect(warnings.join("\n")).toContain("字体、字号、字重");
    expect(warnings.join("\n")).toContain("1–12");
  });

  it("导入仅映射支持的显式覆盖，忽略 inherited 与不支持的效果并聚合警告", async () => {
    const bytes = contentXMind({
      id: "root",
      class: "topic",
      title: "根",
      children: {
        attached: [
          {
            id: "good",
            title: "保留",
            style: {
              properties: {
                "svg:fill": "#aabbcc",
                "fo:color": "#123456",
                "border-line-color": "#FF0000",
                "border-line-width": "4pt",
                "shape-class": "org.xmind.topicShape.rect",
                "fo:text-align": "left",
                "svg:opacity": "100%",
                "svg:font-family": "inherited",
                "line-pattern": "solid",
              },
            },
          },
          {
            id: "degraded",
            title: "渐变主题",
            style: {
              properties: {
                "svg:fill": "#AABBCC",
                "fill-gradient": JSON.stringify({ angle: 90 }),
                "fo:color": "rgba(0,0,0,0.5)",
                "border-gradient": "linear-gradient(#FF0000, #00FF00)",
                "border-line-width": "3",
                "shape-class": "org.xmind.topicShape.diamond",
                "fo:text-align": "justify",
                "fo:font-family": "Arial",
                "line-pattern": "dash",
              },
            },
          },
        ],
      },
    });
    const result = importXMind(bytes);
    const document = roundTripNewMind(result.document);
    expect(document.root.style).toBeUndefined();
    const good = document.root.children[0]!;
    expect(good.style).toEqual({
      fill: "#AABBCC",
      textColor: "#123456",
      borderColor: "#FF0000",
      borderWidth: 4,
      shape: "rect",
      align: "left",
    });
    const degraded = document.root.children[1]!;
    // 边框宽度仍是独立有效字段；带渐变的填充、边框颜色和半透明文字色被忽略。
    expect(degraded.style).toEqual({ borderWidth: 3 });
    const text = result.warnings.join("\n");
    expect(text).toContain("主题样式降级");
    expect(text).toContain("「渐变主题」");
    expect(text).toContain("填充含渐变、纹理或半透明效果");
    expect(text).toContain("文字颜色不是不透明纯色");
    expect(text).toContain("边框含渐变效果");
    expect(text).toContain("暂不支持的形状");
    expect(text).toContain("字体、字号、字重");
    expect(text).toContain("线型等其他显式样式");

    // 再次导出只写保留下来的显式字段，不能再把未知值当默认主题样式写出去。
    const exported = await exportXMind(document);
    const content = contentOf(exported);
    expect(content[0].rootTopic.children.attached[1].style).toEqual({
      properties: { "border-line-width": "3pt" },
    });
  });

  it("导入接受数字或带单位的合理边框宽度，拒绝非整数与越界值", () => {
    const widths = [2, "5pt", "6px", "7", "8.0pt"];
    const bytes = contentXMind({
      id: "root",
      title: "根",
      children: {
        attached: widths.map((width, index) => ({
          id: `w${index}`,
          title: `宽${index}`,
          style: { properties: { "border-line-width": width } },
        })).concat([
          { id: "over", title: "越界", style: { properties: { "border-line-width": "13pt" } } },
          { id: "fraction", title: "小数", style: { properties: { "border-line-width": "2.5pt" } } },
        ]),
      },
    });
    const result = importXMind(bytes);
    expect(result.document.root.children.map((child) => child.style?.borderWidth)).toEqual([
      2,
      5,
      6,
      7,
      8,
      undefined,
      undefined,
    ]);
    expect(result.warnings.join("\n")).toContain("1–12");
    expect(result.warnings.join("\n")).toContain("「越界」");
  });
});
