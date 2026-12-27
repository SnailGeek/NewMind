// @vitest-environment jsdom
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { layoutChart, type MeasureText } from "../src/layout/layout-chart";
import { ChartStore } from "../src/model/chart-store";
import {
  createNode,
  validateDocument,
  type NewMindDocument,
  type NewMindNode,
} from "../src/model/document";
import { parseNewMindMarkdown, serializeNewMindMarkdown } from "../src/model/file-format";
import { applyMark } from "../src/model/rich-text";
import {
  normalizeFontFamily,
  normalizeFontSize,
  normalizeFontWeight,
  resolveRunStyle,
  resolveTopicTypography,
} from "../src/model/typography";
import { exportXMind, importXMind } from "../src/model/xmind";
import { buildScene } from "../src/render/scene";
import { chartToSvg } from "../src/render/svg-export";
import { xmindArchive } from "./support/xmind-fixtures";

const measure: MeasureText = (text, style) => {
  let width = 0;
  for (const char of text) width += /[\u2E80-\uFFFF]/.test(char) ? style.fontSize : style.fontSize * 0.5;
  return width;
};

const DEFAULT_FAMILY = "system-ui, sans-serif";

function baseDocument(style?: NewMindNode["style"]): NewMindDocument {
  const root = createNode("中心主题", "root");
  if (style) root.style = style;
  const branch = createNode("分支主题", "branch");
  const leaf = createNode("叶子主题", "leaf");
  branch.children.push(leaf);
  root.children.push(branch);
  return { version: 2, root };
}

function contentXMind(rootTopic: Record<string, unknown>): Uint8Array {
  return xmindArchive([
    { id: "sheet-1", class: "sheet", title: "Sheet", rootTopic },
  ]);
}

function contentOf(bytes: Uint8Array): any {
  return JSON.parse(strFromU8(unzipSync(bytes)["content.json"]!));
}

describe("字体与字号解析规则", () => {
  it("字重接受 100–900 整百数值与常见名称，其他输入回退为 undefined", () => {
    expect(normalizeFontWeight(400)).toBe(400);
    expect(normalizeFontWeight("800")).toBe(800);
    expect(normalizeFontWeight(" bold ")).toBe(700);
    expect(normalizeFontWeight("SemiBold")).toBe(600);
    expect(normalizeFontWeight("regular")).toBe(400);
    expect(normalizeFontWeight("heavy")).toBe(900);
    expect(normalizeFontWeight(450)).toBeUndefined();
    expect(normalizeFontWeight(1000)).toBeUndefined();
    expect(normalizeFontWeight("fat")).toBeUndefined();
    expect(normalizeFontWeight("")).toBeUndefined();
    expect(normalizeFontWeight(null)).toBeUndefined();
  });

  it("字号限定在 6–240 px 并保留两位小数", () => {
    expect(normalizeFontSize(6)).toBe(6);
    expect(normalizeFontSize(240)).toBe(240);
    expect(normalizeFontSize(18.666)).toBe(18.67);
    expect(normalizeFontSize(5.99)).toBeUndefined();
    expect(normalizeFontSize(240.01)).toBeUndefined();
    expect(normalizeFontSize(Number.NaN)).toBeUndefined();
    expect(normalizeFontSize("28")).toBeUndefined();
  });

  it("字体族去空白、拒绝空串和控制字符", () => {
    expect(normalizeFontFamily("  Georgia  ")).toBe("Georgia");
    expect(normalizeFontFamily('"PingFang SC", serif')).toBe('"PingFang SC", serif');
    expect(normalizeFontFamily("   ")).toBeUndefined();
    expect(normalizeFontFamily("bad\nfont")).toBeUndefined();
    expect(normalizeFontFamily("x".repeat(161))).toBeUndefined();
    expect(normalizeFontFamily(42)).toBeUndefined();
  });

  it("主题级显式覆盖优先于默认，非法值回退且不改默认行高", () => {
    const defaults = { fontFamily: DEFAULT_FAMILY, fontSize: 36, fontWeight: 600, lineHeight: 50 };
    expect(resolveTopicTypography(undefined, defaults)).toEqual({
      fontFamily: DEFAULT_FAMILY,
      fontSize: 36,
      fontWeight: 600,
      lineHeight: 50,
      explicit: {},
    });
    const overridden = resolveTopicTypography(
      { fontFamily: "Georgia", fontSize: 72, fontWeight: "800" },
      defaults,
    );
    expect(overridden).toEqual({
      fontFamily: "Georgia",
      fontSize: 72,
      fontWeight: 800,
      lineHeight: 100,
      explicit: { fontFamily: "Georgia", fontSize: 72, fontWeight: 800 },
    });
    expect(
      resolveTopicTypography({ fontFamily: " ", fontSize: 999, fontWeight: "variable" }, defaults),
    ).toEqual({
      fontFamily: DEFAULT_FAMILY,
      fontSize: 36,
      fontWeight: 600,
      lineHeight: 50,
      explicit: {},
    });
  });

  it("片段样式覆盖主题值，粗体至少提升到 700，非法值回退", () => {
    const base = { fontFamily: DEFAULT_FAMILY, fontSize: 28, fontWeight: 400, color: "#FFFFFF" };
    expect(
      resolveRunStyle(
        { text: "大字", bold: false, italic: false, underline: false, strike: false, fontSize: 44, fontFamily: "serif", color: "#12ab34", highlight: "#ffe27a" },
        base,
      ),
    ).toEqual({
      fontFamily: "serif",
      fontSize: 44,
      fontWeight: 400,
      color: "#12AB34",
      highlight: "#FFE27A",
    });
    expect(
      resolveRunStyle(
        { text: "粗", bold: true, italic: false, underline: false, strike: false, fontWeight: 600 },
        { ...base, fontWeight: 800 },
      ),
    ).toMatchObject({ fontWeight: 800 });
    expect(
      resolveRunStyle(
        { text: "粗", bold: true, italic: false, underline: false, strike: false },
        { ...base, fontWeight: 400 },
      ),
    ).toMatchObject({ fontWeight: 700 });
    expect(
      resolveRunStyle(
        { text: "坏", bold: false, italic: false, underline: false, strike: false, fontSize: 500, fontFamily: "  ", fontWeight: "super", color: "red", highlight: "yellow" },
        base,
      ),
    ).toEqual({ fontFamily: DEFAULT_FAMILY, fontSize: 28, fontWeight: 400, color: "#FFFFFF" });
  });
});

describe("布局消费主题级与片段级字体", () => {
  it("显式主题字体覆盖深度默认；无覆盖的主题保持层级默认", () => {
    const layout = layoutChart(baseDocument({ fontFamily: "Georgia", fontSize: 40, fontWeight: 800 }), measure);
    expect(layout.nodeById.get("root")).toMatchObject({
      fontFamily: "Georgia",
      fontSize: 40,
      fontWeight: 800,
      lineHeight: 50,
      textScale: 1,
    });
    expect(layout.nodeById.get("branch")).toMatchObject({
      fontFamily: DEFAULT_FAMILY,
      fontSize: 36,
      fontWeight: 600,
      lineHeight: 50,
      textScale: 1,
    });
    expect(layout.nodeById.get("leaf")).toMatchObject({
      fontFamily: DEFAULT_FAMILY,
      fontSize: 28,
      fontWeight: 400,
      lineHeight: 40,
      textScale: 1,
    });
  });

  it("全局主题字号缩放不改变显式主题字号，只缩放未覆盖的层级默认", () => {
    const document = baseDocument({ fontFamily: "Georgia", fontSize: 40, fontWeight: 700 });
    document.root.children[0]!.children.push(createNode("另一个叶子", "leaf-2"));
    const sheetDocument: NewMindDocument = {
      ...document,
      sheets: [
        {
          id: "s1",
          title: "Sheet",
          root: document.root,
          theme: { fontSize: 112 },
        },
      ],
      activeSheetId: "s1",
    };
    const layout = layoutChart(sheetDocument, measure);
    expect(layout.nodeById.get("root")).toMatchObject({ fontSize: 40, lineHeight: 50, fontWeight: 700 });
    expect(layout.nodeById.get("branch")).toMatchObject({ fontSize: 72, lineHeight: 100, fontWeight: 600 });
    expect(layout.nodeById.get("leaf")).toMatchObject({ fontSize: 56, lineHeight: 80, fontWeight: 400 });
  });

  it("显式字号参与乘积宽度与行高，片段字号按各自字符宽度测量", () => {
    const plain = baseDocument();
    const plainLeaf = plain.root.children[0]!.children[0]!;
    plainLeaf.text = "ABCDEFGHIJ";
    const plainLayout = layoutChart(plain, measure);
    expect(plainLayout.nodeById.get("leaf")).toMatchObject({ fontSize: 28, lineHeight: 40, width: 160, height: 64 });

    const styled = baseDocument();
    const styledLeaf = styled.root.children[0]!.children[0]!;
    styledLeaf.text = "ABCDEFGHIJ";
    styledLeaf.style = { fontSize: 40 };
    const styledLayout = layoutChart(styled, measure);
    expect(styledLayout.nodeById.get("leaf")).toMatchObject({
      fontSize: 40,
      lineHeight: 40 * (40 / 28),
      width: 220,
      height: 40 * (40 / 28) + 24,
    });

    const mixed = baseDocument();
    const mixedLeaf = mixed.root.children[0]!.children[0]!;
    mixedLeaf.text = "AAAABBBB";
    mixedLeaf.spans = [
      { text: "AAAA", fontSize: 56 },
      { text: "BBBB", bold: true },
    ];
    const mixedLayout = layoutChart(mixed, measure);
    const leaf = mixedLayout.nodeById.get("leaf")!;
    expect(leaf.fontSize).toBe(28);
    expect(leaf.lineHeight).toBe(80);
    expect(leaf.width).toBe(188);
    expect(leaf.height).toBe(104);
  });

  it("椭圆拟合同步缩放片段字号，场景中的片段字号与布局一致", () => {
    const document = baseDocument();
    const branch = document.root.children[0]!;
    branch.text = "这是一段比较长的椭圆主题文字";
    branch.style = { shape: "ellipse" };
    branch.spans = [
      { text: "这是一段比较", fontSize: 72 },
      { text: "长的椭圆主题文字" },
    ];
    const layout = layoutChart(document, measure);
    const node = layout.nodeById.get("branch")!;
    expect(node.textScale).toBeLessThan(1);
    expect(node.fontSize).toBeCloseTo(36 * node.textScale, 6);
    // 片段最大字号 72 把基础行高撑到 100，再随拟合因子一起缩放。
    expect(node.lineHeight).toBeCloseTo(100 * node.textScale, 6);
    const scene = buildScene(layout, { selectedId: "branch" });
    const line = scene.texts.find((text) => text.id === "branch:line:0")!;
    expect(line.runs?.[0]).toMatchObject({ text: "这是一段比较", fontSize: 72 * node.textScale });
    expect(line.runs?.[1]).toMatchObject({ text: "长的椭圆主题文字", fontSize: 36 * node.textScale });
  });

  it("片段样式进入场景运行段，高亮生成底框并随 SVG 导出", () => {
    const document = baseDocument();
    const leaf = document.root.children[0]!.children[0]!;
    leaf.text = "AB";
    leaf.spans = [
      { text: "A", bold: true, color: "#12ab34", highlight: "#ffe27a" },
      { text: "B", color: "not-a-color", highlight: "bad" },
    ];
    const layout = layoutChart(document, measure);
    const node = layout.nodeById.get("leaf")!;
    const scene = buildScene(layout, { selectedId: "leaf" });
    const line = scene.texts.find((text) => text.id === "leaf:line:0")!;
    expect(line.runs).toEqual([
      {
        text: "A",
        bold: true,
        italic: false,
        underline: false,
        strike: false,
        color: "#12AB34",
        fontSize: 28,
        fontFamily: DEFAULT_FAMILY,
        fontWeight: 700,
        highlight: "#FFE27A",
      },
      {
        text: "B",
        bold: false,
        italic: false,
        underline: false,
        strike: false,
        color: expect.any(String),
        fontSize: 28,
        fontFamily: DEFAULT_FAMILY,
        fontWeight: 400,
      },
    ]);
    expect(scene.highlights).toHaveLength(1);
    expect(scene.highlights[0]).toMatchObject({
      id: "leaf:highlight:0:0",
      fill: "#FFE27A",
      width: 14,
      height: 34,
      y: line.y - 17,
      x: node.centerX - 14,
    });

    const svg = chartToSvg(layout, scene).markup;
    expect(svg).toContain('class="newmind-text-highlight"');
    expect(svg).toMatch(/<rect[^>]*fill="#FFE27A"[^>]*class="newmind-text-highlight"/);
    expect(svg).toMatch(/<tspan[^>]*font-weight="700"[^>]*font-size="28"[^>]*>A<\/tspan>/);
    expect(svg).toContain(">B</tspan>");
  });

  it("被编辑的主题不绘制文本与高亮底框，其他主题照常", () => {
    const document = baseDocument();
    const leaf = document.root.children[0]!.children[0]!;
    leaf.text = "AB";
    leaf.spans = [{ text: "AB", highlight: "#FFE27A" }];
    const layout = layoutChart(document, measure);
    const scene = buildScene(layout, { selectedId: "leaf", editingId: "leaf" });
    expect(scene.texts.some((text) => text.id.startsWith("leaf:line"))).toBe(false);
    expect(scene.highlights).toHaveLength(0);
  });
});

describe("字体数据持久化与撤销", () => {
  it("主题字体与片段字重/字体/高亮经 v2 Markdown 往返，非法类型被严格校验拒绝", () => {
    const document = baseDocument({ fontFamily: "Georgia", fontSize: 44, fontWeight: 800 });
    const leaf = document.root.children[0]!.children[0]!;
    leaf.spans = [
      { text: "叶", bold: true, italic: false, fontFamily: "Courier New", fontSize: 18, fontWeight: 800, color: "#12AB34", highlight: "#FFE27A" },
      { text: "子主题", fontWeight: "600" },
    ];
    const parsed = parseNewMindMarkdown(serializeNewMindMarkdown(document));
    expect(parsed.root.style).toEqual({ fontFamily: "Georgia", fontSize: 44, fontWeight: 800 });
    expect(parsed.root.children[0]!.children[0]!.spans).toEqual(leaf.spans);
    expect(() =>
      validateDocument({
        version: 2,
        root: {
          id: "root",
          text: "根",
          children: [],
          spans: [{ text: "根", fontWeight: true }],
        },
      }),
    ).toThrow(/span\.fontWeight 必须是数字或字符串/);
  });

  it("ChartStore 逐项设置与恢复字体，每次一条撤销记录", () => {
    const store = new ChartStore(baseDocument(), () => "id");
    store.execute({ type: "patch-topic", id: "root", patch: { style: { fontFamily: "serif" } } });
    store.execute({ type: "patch-topic", id: "root", patch: { style: { fontSize: 44 } } });
    store.execute({ type: "patch-topic", id: "root", patch: { style: { fontWeight: 800 } } });
    expect(store.getState().document.root.style).toEqual({ fontFamily: "serif", fontSize: 44, fontWeight: 800 });
    store.execute({
      type: "patch-topic",
      id: "root",
      patch: { style: { fontSize: undefined } as never },
    });
    expect(store.getState().document.root.style).toEqual({ fontFamily: "serif", fontWeight: 800 });
    store.undo();
    expect(store.getState().document.root.style).toEqual({ fontFamily: "serif", fontSize: 44, fontWeight: 800 });
    store.undo();
    store.undo();
    store.undo();
    expect(store.getState().document.root.style).toBeUndefined();
  });

  it("富文本标记可应用与清除片段字体、字号和字重", () => {
    const text = "abcdef";
    let spans = applyMark(undefined, text, 1, 4, { fontFamily: "serif" });
    spans = applyMark(spans, text, 1, 4, { fontSize: 32 });
    spans = applyMark(spans, text, 1, 4, { fontWeight: 700 });
    expect(spans).toEqual([
      { text: "a" },
      { text: "bcd", fontFamily: "serif", fontSize: 32, fontWeight: 700 },
      { text: "ef" },
    ]);
    expect(applyMark(spans, text, 0, 6, { fontWeight: undefined })).toEqual([
      { text: "a" },
      { text: "bcd", fontFamily: "serif", fontSize: 32 },
      { text: "ef" },
    ]);
  });
});

describe("XMind 字体与 attributedTitle 互导", () => {
  it("主题级字体与片段级富文本导出为 XMind 属性并能无损导入", async () => {
    const document = baseDocument({ fontFamily: "Georgia", fontSize: 36, fontWeight: 600 });
    const branch = document.root.children[0]!;
    branch.spans = [
      { text: "粗", bold: true },
      { text: "斜下删色", italic: true, underline: true, strike: true, color: "#12AB34", highlight: "#FFE27A" },
      { text: "大字", fontSize: 18, fontFamily: "Courier New", fontWeight: 800 },
      { text: "普通" },
    ];
    branch.text = branch.spans.map((span) => span.text).join("");
    const plain = branch.children[0]!;
    plain.spans = [{ text: plain.text }];

    let warnings: string[] = [];
    const bytes = await exportXMind(document, { onWarnings: (list) => (warnings = list) });
    expect(warnings).toEqual([]);
    const content = contentOf(bytes);
    const exportedRoot = content[0].rootTopic;
    expect(exportedRoot.style).toEqual({
      properties: { "fo:font-family": "Georgia", "fo:font-size": "27pt", "fo:font-weight": "600" },
    });
    const exportedBranch = exportedRoot.children.attached[0];
    expect(exportedBranch.attributedTitle).toEqual([
      { text: "粗", "fo:font-weight": "700" },
      {
        text: "斜下删色",
        "fo:font-style": "italic",
        "fo:text-decoration": "line-through underline",
        "fo:color": "#12AB34",
        "fo:background-color": "#FFE27A",
      },
      { text: "大字", "fo:font-size": "13.5pt", "fo:font-family": "Courier New", "fo:font-weight": "800" },
      { text: "普通" },
    ]);
    expect(exportedBranch.children.attached[0].attributedTitle).toBeUndefined();

    const imported = importXMind(bytes);
    expect(imported.warnings).toEqual([]);
    const importedRoot = imported.document.root;
    expect(importedRoot.style).toEqual({ fontFamily: "Georgia", fontSize: 36, fontWeight: 600 });
    const importedBranch = importedRoot.children[0]!;
    expect(importedBranch.text).toBe("粗斜下删色大字普通");
    expect(importedBranch.spans).toEqual(branch.spans);
    expect(importedRoot.children[0]!.children[0]!.spans).toBeUndefined();
    // 导入后的文档能直接严格重解析。
    expect(() => parseNewMindMarkdown(serializeNewMindMarkdown(imported.document))).not.toThrow();
  });

  it("导入识别主题级字体属性，忽略 inherited/NeverMind，非法值降级并给可读警告", () => {
    const bytes = contentXMind({
      id: "root",
      class: "topic",
      title: "根",
      children: {
        attached: [
          {
            id: "styled",
            title: "显式字体",
            style: { properties: { "fo:font-family": "Georgia", "fo:font-size": "21pt", "fo:font-weight": "600" } },
          },
          {
            id: "defaults",
            title: "默认字体",
            style: {
              properties: {
                "fo:font-family": "NeverMind",
                "fo:font-size": "inherited",
                "fo:font-weight": "inherited",
              },
            },
          },
          {
            id: "bad",
            title: "非法字体",
            style: {
              properties: {
                "fo:font-family": "   ",
                "fo:font-size": "999pt",
                "fo:font-weight": "heavyish",
                "fo:font-style": "italic",
              },
            },
          },
        ],
      },
    });
    const result = importXMind(bytes);
    expect(result.document.root.children[0]!.style).toEqual({ fontFamily: "Georgia", fontSize: 28, fontWeight: 600 });
    expect(result.document.root.children[1]!.style).toBeUndefined();
    expect(result.document.root.children[2]!.style).toBeUndefined();
    const warnings = result.warnings.join("\n");
    expect(warnings).toContain("非法字体");
    expect(warnings).toContain("字体、字号或字重格式不受支持");
    expect(warnings).toContain("斜体、文字装饰或其他字体效果暂不支持");
    expect(warnings).not.toContain("显式字体");
  });

  it("导入 attributedTitle 映射片段样式、规范化颜色并采纳段落对齐", () => {
    const bytes = contentXMind({
      id: "root",
      title: "标题",
      attributedTitle: [
        {
          text: "标题",
          "fo:font-weight": "bold",
          "fo:font-style": "italic",
          "fo:text-decoration": "underline",
          "fo:font-size": "18pt",
          "fo:font-family": "Arial",
          "fo:color": "#FF0000FF",
          "fo:background-color": "#FFFF00FF",
          "fo:text-align": "center",
        },
      ],
    });
    const result = importXMind(bytes);
    expect(result.warnings).toEqual([]);
    const root = result.document.root;
    expect(root.style).toEqual({ align: "center" });
    expect(root.spans).toEqual([
      {
        text: "标题",
        bold: true,
        italic: true,
        underline: true,
        fontSize: 24,
        fontFamily: "Arial",
        color: "#FF0000",
        highlight: "#FFFF00",
      },
    ]);
  });

  it("attributedTitle 不匹配、未知属性与非法片段颜色只降级对应问题并保留标题", () => {
    const bytes = contentXMind({
      id: "root",
      title: "根",
      children: {
        attached: [
          {
            id: "mismatch",
            title: "标题甲",
            attributedTitle: [{ text: "别的", "fo:font-weight": "700" }],
          },
          {
            id: "unknown",
            title: "标题乙",
            attributedTitle: [{ text: "标题乙", "fo:text-transform": "uppercase" }],
          },
          {
            id: "bad-color",
            title: "标题丙",
            attributedTitle: [{ text: "标题丙", "fo:color": "red" }],
          },
          {
            id: "valid-part",
            title: "标题丁",
            attributedTitle: [
              { text: "标题", "fo:font-size": "bad", "fo:font-weight": "800" },
              { text: "丁", "fo:color": "#00AA00FF" },
            ],
          },
        ],
      },
    });
    const result = importXMind(bytes);
    const [mismatch, unknown, badColor, validPart] = result.document.root.children;
    expect(mismatch!.text).toBe("标题甲");
    expect(mismatch!.spans).toBeUndefined();
    expect(unknown!.text).toBe("标题乙");
    expect(unknown!.spans).toBeUndefined();
    expect(badColor!.text).toBe("标题丙");
    expect(badColor!.spans).toBeUndefined();
    expect(validPart!.spans).toEqual([
      { text: "标题", fontWeight: 800 },
      { text: "丁", color: "#00AA00" },
    ]);
    const warnings = result.warnings.join("\n");
    expect(warnings).toContain("富文本含无法识别或不支持的样式");
    expect(warnings).toContain("文字颜色不是不透明纯色");
    expect(warnings).toContain("字体、字号或字重格式不受支持");
    expect(warnings).toContain("「标题丙」");
  });

  it("导出非法字体与片段样式按字段降级并给可读警告，不写出坏属性", async () => {
    const document = baseDocument({
      fontFamily: "   ",
      fontSize: 999,
      fontWeight: "variable",
    });
    const branch = document.root.children[0]!;
    branch.text = "AB";
    branch.spans = [
      { text: "A", fontSize: 2, fontFamily: "bad\nfamily", color: "red", highlight: "yellow", fontWeight: "super" },
      { text: "B" },
    ];
    let warnings: string[] = [];
    const bytes = await exportXMind(document, { onWarnings: (list) => (warnings = list) });
    const content = contentOf(bytes);
    expect(content[0].rootTopic.style).toBeUndefined();
    expect(content[0].rootTopic.children.attached[0].attributedTitle).toBeUndefined();
    const text = warnings.join("\n");
    expect(text).toContain("主题样式提示");
    expect(text).toContain("字体、字号或字重格式不受支持");
    expect(text).toContain("文字颜色不是不透明纯色");
    expect(text).toContain("富文本含无法识别或不支持的样式");
  });
});
