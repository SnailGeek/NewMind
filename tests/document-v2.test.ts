import { describe, expect, it } from "vitest";
import {
  NewMindFormatError,
  activeSheet,
  cloneDocument,
  ensureSheets,
  validateDocument,
  type NewMindDocument,
  type TextSpan,
} from "../src/model/document";
import { parseNewMindMarkdown, serializeNewMindMarkdown } from "../src/model/file-format";

function wrap(value: unknown): string {
  return `---\nnewmind: true\n---\n\`\`\`json\n${JSON.stringify(value, null, 2)}\n\`\`\`\n`;
}

function payload(markdown: string): Record<string, unknown> {
  return JSON.parse(markdown.split(/```json\r?\n/)[1]!.split(/\r?\n```/)[0]!);
}

const richRoot = {
  id: "root",
  text: "中心主题",
  children: [
    {
      id: "rich",
      text: "加粗",
      children: [],
      spans: [
        { text: "加", bold: true },
        { text: "粗", color: "#FF0000" },
      ],
      note: "备注",
      noteSpans: [{ text: "备注", italic: true }],
      markers: ["priority-1"],
      labels: ["重要"],
      link: "https://xmind.com",
      image: { src: "assets/a.png", width: 320 },
      attachment: { path: "assets/a.pdf", name: "说明" },
      audio: { path: "assets/a.m4a" },
      equation: "E=mc^2",
      todo: true,
      numbering: { pattern: "arabic", tiered: true },
      style: { fill: "#FFFFFF", shape: "ellipse", align: "center" },
    },
  ],
};

describe("v2 文档模型", () => {
  it("保留富文本、标记、图片、编号与主题样式", () => {
    const document = validateDocument({ version: 2, root: richRoot });
    const rich = document.root.children[0]!;
    expect(rich.spans).toHaveLength(2);
    expect(rich.noteSpans![0]!.italic).toBe(true);
    expect(rich.markers).toEqual(["priority-1"]);
    expect(rich.image).toEqual({ src: "assets/a.png", width: 320 });
    expect(rich.numbering).toEqual({ pattern: "arabic", tiered: true });
    expect(rich.style).toEqual({ fill: "#FFFFFF", shape: "ellipse", align: "center" });

    const reparsed = parseNewMindMarkdown(serializeNewMindMarkdown(document));
    expect(reparsed.root.children[0]!.spans).toEqual(document.root.children[0]!.spans);
  });

  it("拒绝 spans 拼接与 text 不一致", () => {
    const bad = structuredClone(richRoot);
    (bad.children[0] as { spans?: TextSpan[] }).spans = [{ text: "加" }];
    expect(() => validateDocument({ version: 2, root: bad })).toThrowError(/spans 拼接结果必须与 text 完全一致/);
  });

  it("拒绝没有 note 的 noteSpans", () => {
    const bad = structuredClone(richRoot);
    delete (bad.children[0] as { note?: string }).note;
    expect(() => validateDocument({ version: 2, root: bad })).toThrowError(/noteSpans 必须与 note 同时存在/);
  });

  it("拒绝未知的节点样式字段和非法枚举", () => {
    const unknown = structuredClone(richRoot);
    (unknown.children[0]!.style as Record<string, unknown>).shadow = true;
    expect(() => validateDocument({ version: 2, root: unknown })).toThrowError(/未知 style 字段/);

    const badShape = structuredClone(richRoot);
    (badShape.children[0]!.style as Record<string, unknown>).shape = "cloud";
    expect(() => validateDocument({ version: 2, root: badShape })).toThrowError(/style.shape/);
  });

  it("多 Sheet 文件以 sheets 落盘，root 指向活动 sheet", () => {
    const multi = {
      version: 2,
      sheets: [
        { id: "s1", title: "第一张", root: { id: "r1", text: "一", children: [] } },
        { id: "s2", title: "第二张", root: { id: "r2", text: "二", children: [] } },
      ],
      activeSheetId: "s2",
    };
    const document = parseNewMindMarkdown(wrap(multi));
    expect(document.root.id).toBe("r2");
    expect(document.sheets).toHaveLength(2);
    expect(document.activeSheetId).toBe("s2");

    const json = payload(serializeNewMindMarkdown(document));
    expect(json.version).toBe(2);
    expect(json.root).toBeUndefined();
    expect(json.activeSheetId).toBe("s2");
    expect(json.sheets).toHaveLength(2);
  });

  it("关系线与外框必须引用本 sheet 内存在的主题", () => {
    const good = {
      version: 2,
      sheets: [
        {
          id: "s1",
          title: "Sheet 1",
          root: { id: "r1", text: "一", children: [{ id: "a1", text: "子", children: [] }] },
          relationships: [{ id: "rel1", fromId: "r1", toId: "a1" }],
          boundaries: [{ id: "b1", topicIds: ["a1"], text: "组" }],
        },
      ],
      activeSheetId: "s1",
    };
    expect(validateDocument(good).sheets![0]!.relationships).toHaveLength(1);

    const withControls = structuredClone(good);
    (withControls.sheets[0]!.relationships[0] as { controlPoints?: unknown }).controlPoints = [
      { x: 10, y: 20 },
      { x: 30, y: 40 },
    ];
    expect(validateDocument(withControls).sheets![0]!.relationships![0]!.controlPoints).toEqual([
      { x: 10, y: 20 },
      { x: 30, y: 40 },
    ]);

    const badControls = structuredClone(good);
    (badControls.sheets[0]!.relationships[0] as { controlPoints?: unknown }).controlPoints = [{ x: 1, y: 2 }];
    expect(() => validateDocument(badControls)).toThrowError(/控制点必须是两个点/);

    const broken = structuredClone(good);
    broken.sheets[0]!.relationships[0]!.toId = "missing";
    expect(() => validateDocument(broken)).toThrowError(/关系线引用了不存在的主题/);

    const duplicate = structuredClone(good);
    duplicate.sheets[0]!.boundaries[0]!.id = "rel1";
    expect(() => validateDocument(duplicate)).toThrowError(/重复关系线\/外框 ID/);
  });

  it("浮动主题必须有 position，树内节点不允许 position", () => {
    const withFloating = {
      version: 2,
      sheets: [
        {
          id: "s1",
          title: "Sheet 1",
          root: { id: "r1", text: "一", children: [] },
          floating: [{ id: "f1", text: "浮动", children: [], position: { x: 10, y: 20 } }],
        },
      ],
      activeSheetId: "s1",
    };
    expect(validateDocument(withFloating).sheets![0]!.floating).toHaveLength(1);

    const missing = structuredClone(withFloating);
    delete (missing.sheets[0]!.floating[0] as { position?: unknown }).position;
    expect(() => validateDocument(missing)).toThrowError(/浮动主题必须有 position/);

    const treePosition = structuredClone(withFloating);
    (treePosition.sheets[0]!.root as Record<string, unknown>).position = { x: 0, y: 0 };
    expect(() => validateDocument(treePosition)).toThrowError(/只有浮动主题的根节点允许 position/);
  });

  it("activeSheetId 必须命中，且没有 sheets 时不能出现", () => {
    const base = {
      version: 2,
      sheets: [{ id: "s1", title: "Sheet 1", root: { id: "r1", text: "一", children: [] } }],
      activeSheetId: "s2",
    };
    expect(() => validateDocument(base)).toThrowError(/activeSheetId 没有命中/);

    expect(() =>
      validateDocument({ version: 2, root: { id: "r1", text: "一", children: [] }, activeSheetId: "s1" }),
    ).toThrowError(/没有 sheets 时不能包含 activeSheetId/);
  });

  it("ensureSheets 把单 sheet 简写展开，并保持活动根一致", () => {
    const single = validateDocument({ version: 2, root: { id: "r1", text: "一", children: [] } });
    const expanded = ensureSheets(single);
    expect(expanded.sheets).toHaveLength(1);
    expect(expanded.activeSheetId).toBe("sheet_default");
    expect(activeSheet(expanded).root).toBe(single.root);

    const copy = cloneDocument(expanded);
    expect(copy.sheets![0]!.root).not.toBe(expanded.sheets![0]!.root);
    expect(copy.root).toBe(copy.sheets![0]!.root);
  });

  it("概要覆盖子主题区间，标注不参与 children", () => {
    const withSummary = {
      version: 2,
      root: {
        id: "r1",
        text: "中心",
        children: [
          { id: "a1", text: "一", children: [] },
          { id: "a2", text: "二", children: [] },
        ],
        summaries: [{ id: "s1", text: "第一组", startIndex: 0, endIndex: 1 }],
        callout: { id: "c1", text: "补充说明", children: [] },
      },
    };
    const document = validateDocument(withSummary);
    expect(document.root.summaries).toEqual([{ id: "s1", text: "第一组", startIndex: 0, endIndex: 1 }]);
    expect(document.root.callout?.text).toBe("补充说明");

    const clone = cloneDocument(document);
    expect(clone.root.summaries).not.toBe(document.root.summaries);
    expect(clone.root.callout).not.toBe(document.root.callout);

    const outOfRange = structuredClone(withSummary);
    outOfRange.root.summaries[0]!.endIndex = 2;
    expect(() => validateDocument(outOfRange)).toThrowError(/概要范围超出子主题下标/);

    const calloutWithChild = structuredClone(withSummary);
    (calloutWithChild.root.callout.children as Array<{ id: string; text: string; children: never[] }>).push({
      id: "c2",
      text: "子",
      children: [],
    });
    expect(() => validateDocument(calloutWithChild)).toThrowError(/标注不能包含子主题/);
  });

  it("接受四种画布结构与紧凑布局，并拒绝未知结构", () => {
    for (const structure of ["logic-right", "logic-left", "mindmap", "org-down"] as const) {
      const document = validateDocument({
        version: 2,
        structure,
        compact: true,
        root: { id: "r1", text: "中心", children: [] },
      });
      expect(document.structure).toBe(structure);
      expect(document.compact).toBe(true);
    }
    expect(() =>
      validateDocument({ version: 2, structure: "radial", root: { id: "r1", text: "中心", children: [] } }),
    ).toThrowError(/结构类型非法/);
  });

  it("仍拒绝未知文档字段", () => {
    expect(() =>
      validateDocument({ version: 2, root: { id: "r1", text: "一", children: [] }, viewport: {} }),
    ).toThrow(NewMindFormatError);
  });
});
