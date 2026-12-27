import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { ChartStore } from "../src/model/chart-store";
import {
  ensureSheets,
  validateDocument,
  type NewMindDocument,
  type NewMindNode,
  type TopicStyle,
} from "../src/model/document";
import { parseNewMindMarkdown, serializeNewMindMarkdown } from "../src/model/file-format";
import { exportXMind, importXMind } from "../src/model/xmind";
import { exportXMindNotes, importXMindNotes } from "../src/model/xmind-notes";
import { buildScene } from "../src/render/scene";
import { layoutChart, type MeasureText } from "../src/layout/layout-chart";
import { xmindArchive } from "./support/xmind-fixtures";

const measure: MeasureText = (text, style) => text.length * style.fontSize * 0.6;

function objectDocument(): NewMindDocument {
  const root: NewMindNode = {
    id: "root",
    text: "中心",
    children: [
      {
        id: "a",
        text: "分支 A",
        children: [],
        style: { fill: "#112233" } satisfies TopicStyle,
      },
      { id: "b", text: "分支 B", children: [] },
    ],
    summaries: [
      {
        id: "sum-1",
        text: "合计",
        startIndex: 0,
        endIndex: 1,
        style: {
          color: "#22AA88",
          fill: "#113322",
          width: 3,
          linePattern: "dotted" as const,
          textColor: "#EEFFEE",
          fontSize: 18,
          fontWeight: 600,
        },
      },
    ],
  };
  root.children[0]!.callout = {
    id: "call-1",
    text: "补充",
    children: [],
    style: {
      fill: "#1E3A8A",
      borderColor: "#60A5FA",
      borderWidth: 3,
      textColor: "#FFFFFF",
      fontFamily: "serif",
      fontSize: 20,
      fontWeight: 700,
    },
    spans: [{ text: "补充", bold: true, color: "#FFEEAA" }],
  };
  return {
    version: 2,
    root,
    sheets: [
      {
        id: "sheet-1",
        title: "对象保真",
        root,
        relationships: [
          {
            id: "rel-1",
            fromId: "a",
            toId: "b",
            text: "依赖",
            style: {
              color: "#3366CC",
              width: 4,
              linePattern: "dashed",
              arrowStart: true,
              arrowEnd: true,
              textColor: "#FFEEDD",
              fontFamily: "serif",
              fontSize: 18,
              fontWeight: 700,
            },
          },
        ],
        boundaries: [
          {
            id: "frame-1",
            topicIds: ["a", "b"],
            text: "阶段",
            style: {
              color: "#00AA55",
              fill: "#003322",
              width: 3,
              linePattern: "dash-dot",
              textColor: "#CCFFDD",
              fontSize: 20,
              fontWeight: 500,
            },
          },
        ],
      },
    ],
    activeSheetId: "sheet-1",
  };
}

function contentOf(bytes: Uint8Array): Array<Record<string, unknown>> {
  const entries = unzipSync(bytes);
  return JSON.parse(strFromU8(entries["content.json"]!)) as Array<Record<string, unknown>>;
}

describe("P1-3 对象样式模型与命令", () => {
  it("校验并往返关系线、外框、概要与标注的新样式字段", () => {
    const document = objectDocument();
    const parsed = parseNewMindMarkdown(serializeNewMindMarkdown(document));
    const sheet = parsed.sheets![0]!;
    expect(sheet.relationships![0]!.style).toMatchObject({
      color: "#3366CC",
      width: 4,
      linePattern: "dashed",
      arrowStart: true,
      arrowEnd: true,
      textColor: "#FFEEDD",
      fontSize: 18,
      fontWeight: 700,
    });
    expect(sheet.boundaries![0]!.style).toMatchObject({
      color: "#00AA55",
      fill: "#003322",
      width: 3,
      linePattern: "dash-dot",
    });
    expect(sheet.root.summaries![0]!.style).toMatchObject({
      color: "#22AA88",
      fill: "#113322",
      width: 3,
      linePattern: "dotted",
      fontSize: 18,
    });
    expect(sheet.root.children[0]!.callout!.style).toMatchObject({
      fill: "#1E3A8A",
      borderColor: "#60A5FA",
      borderWidth: 3,
      fontSize: 20,
      fontWeight: 700,
    });
    const invalid = parseNewMindMarkdown(serializeNewMindMarkdown(document));
    (invalid.sheets![0]!.relationships![0]!.style as Record<string, unknown>).linePattern = "zigzag";
    expect(() =>
      validateDocument({
        version: 2,
        sheets: invalid.sheets,
        activeSheetId: invalid.activeSheetId,
      }),
    ).toThrowError(/linePattern/);
  });

  it("每次更新文字与样式只记一条撤销记录，并可清除旧 dashed 字段", () => {
    const store = new ChartStore(objectDocument(), () => "generated");
    store.execute({
      type: "update-relationship",
      id: "rel-1",
      text: "新依赖",
      style: { color: "#ABCDEF", width: 2.5, linePattern: "dotted", dashed: null },
    });
    const relationship = store.getState().document.sheets![0]!.relationships![0]!;
    expect(relationship).toMatchObject({
      text: "新依赖",
      style: { color: "#ABCDEF", width: 2.5, linePattern: "dotted" },
    });
    expect(relationship.style?.dashed).toBeUndefined();
    expect(store.undo()).toBe(true);
    expect(store.getState().document.sheets![0]!.relationships![0]!.text).toBe("依赖");

    store.execute({
      type: "update-boundary",
      id: "frame-1",
      text: "新阶段",
      style: { fill: "#102030", width: 5, linePattern: "dashed" },
    });
    expect(store.getState().document.sheets![0]!.boundaries![0]).toMatchObject({
      text: "新阶段",
      style: { fill: "#102030", width: 5, linePattern: "dashed" },
    });

    store.execute({
      type: "update-summary",
      parentId: "root",
      id: "sum-1",
      text: "新概要",
      style: { fill: "#010203", linePattern: "solid" },
    });
    expect(store.getState().document.root.summaries![0]).toMatchObject({
      text: "新概要",
      style: { fill: "#010203", linePattern: "solid" },
    });

    store.execute({
      type: "update-callout",
      parentId: "a",
      text: "新标注",
      style: { fill: "#445566", borderColor: "#778899", borderWidth: 4 },
    });
    expect(store.getState().document.root.children[0]!.callout).toMatchObject({
      text: "新标注",
      style: { fill: "#445566", borderColor: "#778899", borderWidth: 4 },
    });
    expect(store.getState().document.root.children[0]!.callout!.spans).toBeUndefined();
    expect(() => parseNewMindMarkdown(serializeNewMindMarkdown(store.getState().document))).not.toThrow();
  });
});

describe("P1-3 场景渲染", () => {
  it("将对象颜色、线宽、线型、文字样式、箭头与选中命中元数据送入场景", () => {
    const document = ensureSheets(objectDocument());
    const layout = layoutChart(document, measure);
    const scene = buildScene(layout, {
      selectedId: null,
      selectedAux: { kind: "summary", id: "sum-1", parentId: "root" },
    });
    const line = scene.paths.find((path) => path.id === "relationship:rel-1")!;
    expect(line).toMatchObject({
      stroke: "#3366CC",
      strokeWidth: 4,
      dash: [7, 5],
      data: { "data-relationship-id": "rel-1" },
    });
    expect(scene.paths.some((path) => path.id === "relationship:rel-1:arrow-start")).toBe(true);
    expect(scene.paths.some((path) => path.id === "relationship:rel-1:arrow-end")).toBe(true);
    expect(scene.texts.find((text) => text.id === "relationship:rel-1:text")).toMatchObject({
      fill: "#FFEEDD",
      fontSize: 18,
      fontFamily: "serif",
      fontWeight: 700,
    });

    const boundary = scene.outlines.find((outline) => outline.id === "boundary:frame-1")!;
    expect(boundary).toMatchObject({
      stroke: "#00AA55",
      strokeWidth: 3,
      dash: [8, 4, 2, 4],
      data: { "data-boundary-id": "frame-1" },
    });
    expect(scene.underlays.find((box) => box.id === "boundary:frame-1:fill")).toMatchObject({
      fill: "#003322",
      data: { "data-boundary-id": "frame-1" },
    });
    expect(scene.texts.find((text) => text.id === "boundary:frame-1:text")).toMatchObject({
      text: "阶段",
      fill: "#CCFFDD",
      fontSize: 20,
      fontWeight: 500,
    });

    const summaryBox = scene.boxes.find((box) => box.id === "summary:sum-1:box")!;
    expect(summaryBox).toMatchObject({
      fill: "#113322",
      stroke: "#2F80ED",
      data: { "data-summary-id": "sum-1", "data-summary-parent-id": "root" },
    });
    expect(scene.texts.find((text) => text.id === "summary:sum-1:text")).toMatchObject({
      fill: "#EEFFEE",
      fontSize: 18,
      fontWeight: 600,
    });

    const calloutBox = scene.boxes.find((box) => box.id === "callout:call-1:box")!;
    expect(calloutBox).toMatchObject({
      fill: "#1E3A8A",
      stroke: "#60A5FA",
      strokeWidth: 3,
      data: { "data-callout-id": "call-1", "data-callout-parent-id": "a" },
    });
    const calloutText = scene.texts.find((text) => text.id === "callout:call-1:text")!;
    expect(calloutText).toMatchObject({
      fill: "#FFFFFF",
      fontSize: 20,
      fontFamily: "serif",
      fontWeight: 700,
    });
    expect(calloutText.runs?.[0]).toMatchObject({ text: "补充", bold: true, color: "#FFEEAA" });
  });
});

describe("P1-3 XMind 对象外观互导", () => {
  it("关系线/外框/概要/标注的常用样式与文字可无损往返，概要范围写为闭开区间", async () => {
    let warnings: string[] = [];
    const bytes = await exportXMind(objectDocument(), { onWarnings: (list) => (warnings = list) });
    expect(warnings).toEqual([]);
    const sheet = contentOf(bytes)[0]!;
    const relationships = sheet.relationships as Array<Record<string, unknown>>;
    expect(relationships[0]).toMatchObject({
      title: "依赖",
      style: {
        properties: {
          "line-color": "#3366CC",
          "line-width": "4",
          "line-pattern": "dash",
          "arrow-begin-class": "org.xmind.arrowShape.square",
          "arrow-end-class": "org.xmind.arrowShape.square",
          "fo:color": "#FFEEDD",
          "fo:font-family": "serif",
          "fo:font-size": "13.5pt",
          "fo:font-weight": "700",
        },
      },
    });
    const rootTopic = sheet.rootTopic as Record<string, unknown>;
    expect(rootTopic.summaries).toEqual([
      { id: expect.any(String), range: "(0,2)", topicId: expect.any(String) },
    ]);
    const summaryTopics = (rootTopic.children as Record<string, unknown>).summary as Array<Record<string, unknown>>;
    expect(summaryTopics[0]).toMatchObject({
      title: "合计",
      style: {
        properties: {
          "line-color": "#22AA88",
          "svg:fill": "#113322",
          "line-width": "3",
          "line-pattern": "dot",
          "fo:color": "#EEFFEE",
          "fo:font-size": "13.5pt",
          "fo:font-weight": "600",
        },
      },
    });
    const rootChildren = (rootTopic.children as Record<string, unknown>).attached as Array<Record<string, unknown>>;
    expect((rootTopic.boundaries as Array<Record<string, unknown>>)[0]).toMatchObject({
      title: "阶段",
      range: "(0,2)",
      style: {
        properties: {
          "line-color": "#00AA55",
          "svg:fill": "#003322",
          "line-width": "3",
          "line-pattern": "dash-dot",
          "fo:color": "#CCFFDD",
          "fo:font-size": "15pt",
          "fo:font-weight": "500",
        },
      },
    });
    const branches = rootChildren[0] as Record<string, unknown>;
    const callout = ((branches.children as Record<string, unknown>).callout as Array<Record<string, unknown>>)[0] as Record<
      string,
      unknown
    >;
    expect(callout).toMatchObject({
      title: "补充",
      style: {
        properties: {
          "svg:fill": "#1E3A8A",
          "border-line-color": "#60A5FA",
          "border-line-width": "3pt",
          "fo:color": "#FFFFFF",
          "fo:font-family": "serif",
          "fo:font-size": "15pt",
          "fo:font-weight": "700",
        },
      },
      attributedTitle: [{ text: "补充", "fo:font-weight": "700", "fo:color": "#FFEEAA" }],
    });

    const imported = importXMind(bytes);
    expect(imported.warnings).toEqual([]);
    const roundTrip = parseNewMindMarkdown(serializeNewMindMarkdown(imported.document));
    const importedSheet = roundTrip.sheets![0]!;
    expect(importedSheet.relationships![0]).toMatchObject({
      text: "依赖",
      style: {
        color: "#3366CC",
        width: 4,
        linePattern: "dashed",
        arrowStart: true,
        arrowEnd: true,
        textColor: "#FFEEDD",
        fontFamily: "serif",
        fontSize: 18,
        fontWeight: 700,
      },
    });
    expect(importedSheet.boundaries![0]).toMatchObject({
      text: "阶段",
      topicIds: [importedSheet.root.children[0]!.id, importedSheet.root.children[1]!.id],
      style: {
        color: "#00AA55",
        fill: "#003322",
        width: 3,
        linePattern: "dash-dot",
        textColor: "#CCFFDD",
        fontSize: 20,
        fontWeight: 500,
      },
    });
    expect(importedSheet.root.summaries![0]).toMatchObject({
      text: "合计",
      startIndex: 0,
      endIndex: 1,
      style: {
        color: "#22AA88",
        fill: "#113322",
        width: 3,
        linePattern: "dotted",
        textColor: "#EEFFEE",
        fontSize: 18,
        fontWeight: 600,
      },
    });
    expect(importedSheet.root.children[0]!.callout).toMatchObject({
      text: "补充",
      style: {
        fill: "#1E3A8A",
        borderColor: "#60A5FA",
        borderWidth: 3,
        textColor: "#FFFFFF",
        fontFamily: "serif",
        fontSize: 20,
        fontWeight: 700,
      },
      spans: [{ text: "补充", bold: true, color: "#FFEEAA" }],
    });
  });

  it("导入不支持或非法对象属性时按对象/原因/保留内容告警，同时保留其余可映射内容", () => {
    const bytes = xmindArchive([
      {
        id: "sheet-warn",
        title: "对象告警",
        rootTopic: {
          id: "root",
          title: "中心",
          children: {
            attached: [
              {
                id: "a",
                title: "甲",
                children: {
                  callout: [
                    {
                      id: "call",
                      title: "标注",
                      style: {
                        properties: {
                          "svg:fill": "#112233",
                          "fo:font-size": "huge",
                          "border-line-color": "red",
                        },
                      },
                    },
                  ],
                },
              },
              { id: "b", title: "乙" },
            ],
            summary: [
              {
                id: "sum-topic",
                title: "汇总",
                style: {
                  properties: {
                    "line-color": "#AA5500",
                    "line-pattern": "wave",
                    "fo:font-weight": "heavyish",
                  },
                },
              },
            ],
          },
          summaries: [{ id: "sum", range: "(0,2)", topicId: "sum-topic" }],
          boundaries: [
            {
              id: "frame",
              range: "master",
              title: "分组",
                style: {
                  properties: {
                    "svg:fill": "#22AA88",
                    "color-gradient": "red",
                    "line-color": "#00AA55",
                    "line-width": "999",
                    "shape-class": "org.xmind.topicShape.diamond",
                },
              },
            },
          ],
        },
        relationships: [
          {
            id: "rel",
            end1Id: "a",
            end2Id: "b",
            title: "依赖",
            controlPoints: { "0": { angle: 1, amount: 0.2 } },
            style: {
              properties: {
                "line-color": "not-a-color",
                "line-width": "wide",
                "line-pattern": "handdrawn-solid",
                "arrow-end-class": "org.xmind.arrowShape.triangle",
                "shape-class": "org.xmind.relationshipShape.curved",
              },
            },
          },
        ],
      },
    ]);
    const result = importXMind(bytes);
    const sheet = result.document.sheets![0]!;
    expect(sheet.relationships![0]).toMatchObject({
      text: "依赖",
      style: { arrowEnd: true },
    });
    expect(sheet.boundaries![0]).toMatchObject({
      text: "分组",
      style: { color: "#00AA55" },
    });
    expect(sheet.root.summaries![0]).toMatchObject({
      text: "汇总",
      style: { color: "#AA5500" },
    });
    expect(sheet.root.children[0]!.callout!.style).toEqual({ fill: "#112233" });
    const warnings = result.warnings.join("\n");
    expect(warnings).toContain("导入对象降级｜关系线「依赖」");
    expect(warnings).toContain("线条颜色不是不透明纯色");
    expect(warnings).toContain("线宽不是 0.5–12 的数字");
    expect(warnings).toContain("线型 handdrawn-solid 暂不支持");
    expect(warnings).toContain("箭头形状非方形");
    expect(warnings).toContain("自定义曲线控制点暂不支持导入");
    expect(warnings).toContain("导入对象降级｜外框「分组」");
    expect(warnings).toContain("填充含渐变、纹理或半透明效果");
    expect(warnings).toContain("导入对象降级｜概要「汇总」");
    expect(warnings).toContain("字重格式不受支持");
    expect(warnings).toContain("标注样式降级：「标注」");
    expect(warnings).toContain("对象及其可映射字段已保留");
    expect(warnings).toContain("已保留：对象、文字与其他有效样式");
    expect(warnings).toContain("已保留：对象、文字、线条与其他有效样式");
  });

  it("导出非法对象样式时按对象告警且不写出坏属性", async () => {
    const document = objectDocument();
    const sheet = document.sheets![0]!;
    sheet.relationships![0]!.style = {
      ...sheet.relationships![0]!.style,
      color: "blue",
      width: 99,
    };
    sheet.boundaries![0]!.style = {
      ...sheet.boundaries![0]!.style,
      fill: "transparent",
      linePattern: "zigzag" as never,
    };
    sheet.root.summaries![0]!.style = {
      ...sheet.root.summaries![0]!.style,
      textColor: "white",
    };
    let warnings: string[] = [];
    const bytes = await exportXMind(document, { onWarnings: (list) => (warnings = list) });
    const exported = contentOf(bytes)[0]!;
    const relationship = (exported.relationships as Array<Record<string, unknown>>)[0]!;
    const relationshipProps = (relationship.style as { properties: Record<string, string> }).properties;
    expect(relationshipProps["line-color"]).toBeUndefined();
    expect(relationshipProps["line-width"]).toBeUndefined();
    expect(relationshipProps["line-pattern"]).toBe("dash");
    const text = warnings.join("\n");
    expect(text).toContain("导出对象降级｜关系线「依赖」");
    expect(text).toContain("导出对象降级｜外框「阶段」");
    expect(text).toContain("导出对象降级｜概要「合计」");
    expect(text).toContain("未写入 .xmind");
    expect(text).toContain("已保留：对象、文字与其他有效样式");
  });
});

describe("P1-3 富文本备注策略", () => {
  it("备注 noteSpans 导出为 plain + realHTML，并可还原为同一组 spans", () => {
    const spans = [
      { text: "普通", bold: true, italic: true, underline: true, strike: true },
      {
        text: "彩色",
        color: "#12AB34",
        highlight: "#FFE27A",
        fontSize: 18,
        fontFamily: "Courier New",
        fontWeight: 800,
      },
      { text: "换行\n结束" },
    ];
    const note = spans.map((span) => span.text).join("");
    const exported = exportXMindNotes(note, spans);
    expect(exported.issues).toEqual([]);
    expect(exported.notes?.plain).toEqual({ content: note });
    expect(exported.notes?.realHTML?.content).toContain("<strong>");
    expect(exported.notes?.realHTML?.content).toContain("color:#12AB34");
    expect(exported.notes?.realHTML?.content).toContain("<br>");
    const imported = importXMindNotes(exported.notes);
    expect(imported.issues).toEqual([]);
    expect(imported.note).toBe(note);
    expect(imported.noteSpans).toEqual(spans);
  });

  it("导入列表/链接等结构时按 Markdown 保留，图片与行内样式降级给出原因", () => {
    const markdown = importXMindNotes({
      plain: { content: "第一项 加粗\n甲\n乙\n链接" },
      realHTML: {
        content:
          '<p>第一项 <strong>加粗</strong></p><ul><li>甲</li><li>乙</li></ul><p><a href="https://example.com">链接</a></p>',
      },
    });
    expect(markdown.issues).toEqual([]);
    expect(markdown.noteSpans).toBeUndefined();
    expect(markdown.note).toBe("第一项 **加粗**\n\n- 甲\n- 乙\n\n[链接](https://example.com)");

    const degraded = importXMindNotes({
      plain: { content: "文字" },
      realHTML: {
        content:
          '<p><span style="color:#FF0000">文字</span><img src="x.png" alt="配图"></p>',
      },
    });
    expect(degraded.note).toContain("文字");
    expect(degraded.note).toContain("配图");
    expect(degraded.issues.map((issue) => issue.reason).join("\n")).toContain("图片已省略");
    expect(degraded.issues.map((issue) => issue.reason).join("\n")).toContain("行内颜色/字体样式已降级");

    const inline = importXMindNotes({
      plain: { content: "红色加粗" },
      realHTML: {
        content: '<p><span style="color:#ff0000">红色</span><strong>加粗</strong></p>',
      },
    });
    expect(inline.issues).toEqual([]);
    expect(inline.note).toBe("红色加粗");
    expect(inline.noteSpans).toEqual([
      { text: "红色", color: "#FF0000" },
      { text: "加粗", bold: true },
    ]);
  });

  it("导出 Markdown 纯文本备注时保留原文并给出按对象告警", () => {
    const exported = exportXMindNotes("- 条目\n**加粗**", undefined);
    expect(exported.notes).toEqual({ plain: { content: "- 条目\n**加粗**" } });
    expect(exported.issues[0]?.reason).toContain("Markdown 备注未转换为 XMind 富文本");
  });

  it("主题备注经 .xmind 往返保留 noteSpans，结构富文本降级进入按对象警告", async () => {
    const document: NewMindDocument = {
      version: 2,
      root: {
        id: "root",
        text: "中心",
        children: [],
        note: "普通加粗",
        noteSpans: [{ text: "普通" }, { text: "加粗", bold: true, color: "#FF0000" }],
      },
    };
    const bytes = await exportXMind(document);
    const exportedTopic = contentOf(bytes)[0]!.rootTopic as Record<string, unknown>;
    expect(exportedTopic.notes).toMatchObject({
      plain: { content: "普通加粗" },
      realHTML: { content: expect.stringContaining("<strong>") },
    });
    const imported = importXMind(bytes);
    expect(imported.warnings).toEqual([]);
    expect(imported.document.root).toMatchObject({
      note: "普通加粗",
      noteSpans: [{ text: "普通" }, { text: "加粗", bold: true, color: "#FF0000" }],
    });

    const rich = xmindArchive([
      {
        id: "sheet-rich-note",
        title: "富文本备注",
        rootTopic: {
          id: "root",
          title: "中心",
          notes: {
            plain: { content: "第一项\n甲" },
            realHTML: {
              content:
                '<p><span style="color:#FF0000">第一项</span></p><ul><li>甲</li></ul><p><img src="x" alt="配图"></p>',
            },
          },
        },
      },
    ]);
    const richResult = importXMind(rich);
    expect(richResult.document.root.note).toContain("第一项");
    expect(richResult.document.root.note).toContain("- 甲");
    expect(richResult.document.root.noteSpans).toBeUndefined();
    const warnings = richResult.warnings.join("\n");
    expect(warnings).toContain("导入对象降级｜备注「中心」");
    expect(warnings).toContain("行内颜色/字体样式已降级为 Markdown");
    expect(warnings).toContain("图片已省略（保留替代文字）");
    expect(warnings).toContain("已保留：备注文字与可识别结构");
  });
});
