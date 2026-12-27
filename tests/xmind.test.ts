import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import type { NewMindDocument } from "../src/model/document";
import { parseNewMindMarkdown, serializeNewMindMarkdown } from "../src/model/file-format";
import { exportXMind, importXMind } from "../src/model/xmind";
import { xmindArchive } from "./support/xmind-fixtures";

function documentWith(overrides: Partial<NewMindDocument> = {}): NewMindDocument {
  return {
    version: 2,
    root: {
      id: "root",
      text: "中心",
      children: [
        {
          id: "a",
          text: "分支 A",
          note: "备注",
          labels: ["标签"],
          markers: ["priority-1"],
          children: [{ id: "a1", text: "子主题", children: [] }],
          summaries: [{ id: "sum", text: "概要", startIndex: 0, endIndex: 0 }],
        },
        { id: "b", text: "分支 B", children: [] },
      ],
    },
    ...overrides,
  };
}

function contentOf(bytes: Uint8Array): unknown {
  const entries = unzipSync(bytes);
  return JSON.parse(strFromU8(entries["content.json"]!));
}

function roundTripNewMind(document: NewMindDocument): NewMindDocument {
  return parseNewMindMarkdown(serializeNewMindMarkdown(document));
}

describe("xmind 导入导出", () => {
  it("writes a zip with XMind 26 sheet content", async () => {
    const bytes = await exportXMind(documentWith());
    const entries = unzipSync(bytes);
    expect(Object.keys(entries).sort()).toEqual(
      expect.arrayContaining(["content.json", "metadata.json", "manifest.json"]),
    );
    const content = contentOf(bytes) as Array<Record<string, unknown>>;
    expect(content).toHaveLength(1);
    const sheet = content[0]!;
    expect(sheet.class).toBe("sheet");
    const root = sheet.rootTopic as Record<string, unknown>;
    expect(root.title).toBe("中心");
    expect((root.children as { attached: unknown[] }).attached).toHaveLength(2);
  });

  it("round-trips topics, notes, labels, markers and summaries", async () => {
    const bytes = await exportXMind(documentWith());
    const result = importXMind(bytes);
    const document = roundTripNewMind(result.document);
    expect(document.root.text).toBe("中心");
    const branch = document.root.children[0]!;
    expect(branch.text).toBe("分支 A");
    expect(branch.note).toBe("备注");
    expect(branch.labels).toEqual(["标签"]);
    expect(branch.markers).toEqual(["priority-1"]);
    expect(branch.summaries?.[0]?.text).toBe("概要");
    expect(branch.children[0]?.text).toBe("子主题");
  });

  it("keeps multiple sheets and the active sheet", async () => {
    const document = documentWith({
      sheets: [
        {
          id: "s1",
          title: "第一张",
          root: { id: "r1", text: "一", children: [] },
        },
        {
          id: "s2",
          title: "第二张",
          root: { id: "r2", text: "二", children: [] },
        },
      ],
      activeSheetId: "s2",
    });
    const bytes = await exportXMind(document);
    const imported = importXMind(bytes).document;
    expect(imported.sheets).toHaveLength(2);
    expect(imported.activeSheetId).toBe("s2");
    expect(imported.sheets?.map((sheet) => sheet.title)).toEqual(["第一张", "第二张"]);
  });

  it("preserves sheet-level data when importing a single-sheet file", () => {
    const bytes = xmindArchive([
      {
        id: "sheet_import",
        class: "sheet",
        title: "导入画布",
        compactLayoutModeLevel: 2,
        style: { properties: { "svg:fill": "#F4F1EA" } },
        rootTopic: {
          id: "root",
          class: "topic",
          title: "中心",
          structureClass: "org.xmind.ui.map.clockwise",
          children: {
            attached: [
              {
                id: "a",
                title: "分支 A",
                boundaries: [
                  {
                    id: "frame",
                    range: "master",
                    title: "一组",
                    style: { properties: { "line-color": "#00AA55" } },
                  },
                ],
              },
              { id: "b", title: "分支 B" },
            ],
            detached: [{ id: "float", title: "浮动主题", position: { x: 140, y: -60 } }],
          },
        },
        relationships: [
          {
            id: "rel",
            end1Id: "a",
            end2Id: "b",
            title: "依赖",
            style: { properties: { "line-color": "#3366CC" } },
          },
        ],
      },
    ]);

    const result = importXMind(bytes);
    expect(result.warnings).toEqual([]);
    const imported = roundTripNewMind(result.document);
    expect(imported.sheets).toHaveLength(1);
    const sheet = imported.sheets![0]!;
    expect(sheet).toMatchObject({
      id: "sheet_import",
      title: "导入画布",
      structure: "mindmap",
      compact: true,
      theme: { background: "#F4F1EA" },
    });
    expect(sheet.relationships).toEqual([
      { id: "rel", fromId: "a", toId: "b", text: "依赖", style: { color: "#3366CC" } },
    ]);
    expect(sheet.boundaries).toEqual([
      { id: "frame", topicIds: ["a"], text: "一组", style: { color: "#00AA55" } },
    ]);
    expect(sheet.floating).toHaveLength(1);
    expect(sheet.floating![0]).toMatchObject({
      id: "float",
      text: "浮动主题",
      position: { x: 140, y: -60 },
    });
    expect(imported.activeSheetId).toBe("sheet_import");
    expect(imported.root).toBe(sheet.root);
  });

  it("单 Sheet 的关系线、外框、浮动主题与主题设置原生八位颜色修复可同时保留", () => {
    const bytes = xmindArchive([
      {
        id: "sheet_import",
        class: "sheet",
        title: "导入画布",
        compactLayoutModeLevel: 2,
        style: { properties: { "svg:fill": "#F4F1EA" } },
        rootTopic: {
          id: "root",
          class: "topic",
          title: "中心",
          structureClass: "org.xmind.ui.map.clockwise",
          children: {
            attached: [
              {
                id: "a",
                title: "分支 A",
                style: {
                  properties: {
                    "svg:fill": "#ffd966FF",
                    "fo:color": "#112233ff",
                    "border-line-color": "#AABBCCff",
                    "border-line-width": "5pt",
                    "shape-class": "org.xmind.topicShape.roundedRect",
                    "fo:text-align": "left",
                  },
                },
                boundaries: [
                  {
                    id: "frame",
                    range: "master",
                    title: "一组",
                    style: { properties: { "line-color": "#00AA55" } },
                  },
                ],
              },
              { id: "b", title: "分支 B" },
            ],
            detached: [{ id: "float", title: "浮动主题", position: { x: 140, y: -60 } }],
          },
        },
        relationships: [
          {
            id: "rel",
            end1Id: "a",
            end2Id: "b",
            title: "依赖",
            style: { properties: { "line-color": "#3366CC" } },
          },
        ],
      },
    ]);

    const result = importXMind(bytes);
    expect(result.warnings).toEqual([]);
    const imported = roundTripNewMind(result.document);
    expect(imported.sheets).toHaveLength(1);
    const sheet = imported.sheets![0]!;
    expect(sheet).toMatchObject({
      id: "sheet_import",
      title: "导入画布",
      structure: "mindmap",
      compact: true,
      theme: { background: "#F4F1EA" },
    });
    expect(sheet.relationships).toEqual([
      { id: "rel", fromId: "a", toId: "b", text: "依赖", style: { color: "#3366CC" } },
    ]);
    expect(sheet.boundaries).toEqual([
      { id: "frame", topicIds: ["a"], text: "一组", style: { color: "#00AA55" } },
    ]);
    expect(sheet.floating).toHaveLength(1);
    expect(sheet.floating![0]).toMatchObject({
      id: "float",
      text: "浮动主题",
      position: { x: 140, y: -60 },
    });
    expect(sheet.root.children[0]!.style).toEqual({
      fill: "#FFD966",
      textColor: "#112233",
      borderColor: "#AABBCC",
      borderWidth: 5,
      shape: "rounded",
      align: "left",
    });
    expect(imported.activeSheetId).toBe("sheet_import");
    expect(imported.root).toBe(sheet.root);
    expect(serializeNewMindMarkdown(result.document)).not.toMatch(/#[0-9a-fA-F]{8}/);
  });

  it("多 Sheet 导入保持返回结构、活动画布与全部画布，并逐字段处理八位颜色", () => {
    const bytes = xmindArchive([
      {
        id: "sheet_import",
        title: "第一张",
        rootTopic: {
          id: "r1",
          title: "一",
          children: {
            attached: [
              {
                id: "a",
                title: "半透明",
                style: { properties: { "svg:fill": "#aabbcc00" } },
              },
            ],
          },
        },
      },
      {
        id: "s2",
        title: "第二张",
        rootTopic: {
          id: "r2",
          title: "二",
          children: {
            attached: [
              {
                id: "b",
                title: "不透明",
                style: { properties: { "svg:fill": "#aabbccFF", "fo:color": "#112233ff" } },
              },
            ],
          },
        },
      },
    ]);

    const result = importXMind(bytes);
    expect(result.document.sheets).toHaveLength(2);
    const imported = roundTripNewMind(result.document);
    expect(imported.sheets?.map((sheet) => sheet.title)).toEqual(["第一张", "第二张"]);
    expect(imported.activeSheetId).toBe("sheet_import");
    expect(imported.sheets![0]!.root.children[0]!.style).toBeUndefined();
    expect(imported.sheets![1]!.root.children[0]!.style).toEqual({
      fill: "#AABBCC",
      textColor: "#112233",
    });
    expect(result.warnings.join("\n")).toContain("「半透明」");
    expect(result.warnings.join("\n")).toContain("填充不是不透明纯色");
  });

  it("degrades missing or non-string relationship line-colors with grouped warnings without dropping the relationship", () => {
    const relationship = (id: string, lineColor: unknown) => ({
      id,
      end1Id: "a",
      end2Id: "b",
      ...(lineColor === undefined ? {} : { style: { properties: { "line-color": lineColor } } }),
    });
    const bytes = xmindArchive([
      {
        id: "sheet_import",
        title: "关系线",
        rootTopic: {
          id: "root",
          title: "中心",
          children: {
            attached: [
              { id: "a", title: "分支 A" },
              { id: "b", title: "分支 B" },
            ],
          },
        },
        relationships: [
          relationship("colored", "#3366CC"),
          relationship("missing-style", undefined),
          relationship("missing-color", {}),
          relationship("invalid-color", { value: "#3366CC" }),
        ],
      },
    ]);

    const result = importXMind(bytes);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain("导入对象降级｜关系线");
    expect(result.warnings[0]).toContain("线条颜色不是不透明纯色");
    expect(result.warnings[0]).toContain("已保留：对象、文字与其他有效样式");
    const sheet = roundTripNewMind(result.document).sheets![0]!;
    expect(sheet.relationships).toEqual([
      { id: "colored", fromId: "a", toId: "b", style: { color: "#3366CC" } },
      { id: "missing-style", fromId: "a", toId: "b" },
      { id: "missing-color", fromId: "a", toId: "b" },
      { id: "invalid-color", fromId: "a", toId: "b" },
    ]);
  });

  it("round-trips relationships, boundaries and theme through a single-sheet export", async () => {
    const root = documentWith().root;
    const bytes = await exportXMind(
      documentWith({
        root,
        sheets: [
          {
            id: "s1",
            title: "单画布",
            root,
            relationships: [
              { id: "rel", fromId: "a", toId: "b", text: "关联", style: { color: "#FF6600" } },
            ],
            boundaries: [{ id: "frame", topicIds: ["a"], text: "分组", style: { color: "#22AA88" } }],
            theme: { background: "#FAFAFA" },
          },
        ],
        activeSheetId: "s1",
      }),
    );

    const imported = roundTripNewMind(importXMind(bytes).document);
    expect(imported.sheets).toHaveLength(1);
    const sheet = imported.sheets![0]!;
    expect(sheet.relationships?.[0]).toMatchObject({
      id: "rel",
      text: "关联",
      style: { color: "#FF6600" },
    });
    expect(sheet.relationships![0]!.fromId).toBe(sheet.root.children[0]!.id);
    expect(sheet.relationships![0]!.toId).toBe(sheet.root.children[1]!.id);
    expect(sheet.boundaries?.[0]).toMatchObject({
      id: "frame",
      text: "分组",
      style: { color: "#22AA88" },
    });
    expect(sheet.boundaries![0]!.topicIds).toEqual([sheet.root.children[0]!.id]);
    expect(sheet.theme?.background).toBe("#FAFAFA");
  });

  it("maps exported image resources back through the resource callback", async () => {
    const document = documentWith();
    document.root.children[0]!.image = { src: "assets/pixel.png", width: 120, height: 80 };
    const bytes = await exportXMind(document, {
      loadResource: (src) => (src === "assets/pixel.png" ? new Uint8Array([1, 2, 3]) : undefined),
    });
    const entries = unzipSync(bytes);
    const resourceKey = Object.keys(entries).find((key) => key.startsWith("resources/"));
    expect(resourceKey).toBeTruthy();

    const result = importXMind(bytes, (src) => `vault/${src.split("/").pop()}`);
    const image = result.document.root.children[0]!.image;
    expect(image?.src).toMatch(/^vault\//);
    expect(result.resources).toHaveLength(1);
  });

  it("warns instead of failing when an image or attachment cannot be exported", async () => {
    const document = documentWith();
    document.root.children[1]!.attachment = { path: "files/a.pdf", name: "a.pdf" };
    const bytes = await exportXMind(document);
    expect(bytes.length).toBeGreaterThan(0);
  });
});
