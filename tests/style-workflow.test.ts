import { describe, expect, it } from "vitest";
import { ChartStore } from "../src/model/chart-store";
import type { NewMindDocument, NewMindNode, TopicStyle } from "../src/model/document";
import { parseNewMindMarkdown, serializeNewMindMarkdown } from "../src/model/file-format";
import {
  QUICK_STYLE_PRESETS,
  canonicalTopicStyle,
  findQuickStylePreset,
  mergeTopicStyle,
  resolveStyleScopeIds,
  topicStylesEqual,
} from "../src/model/style-workflow";

function node(id: string, text = id, children: NewMindNode[] = [], style?: TopicStyle): NewMindNode {
  return { id, text, children, ...(style ? { style } : {}) };
}

function baseDocument(): NewMindDocument {
  const root = node("root", "中心", [
    node("a", "分支A", [
      node("a1", "A1"),
      node("a2", "A2", [node("a2x", "A2x")]),
    ]),
    node("b", "分支B", [node("b1", "B1")]),
    node("c", "分支C"),
  ]);
  const f1 = node("f1", "浮动1");
  f1.position = { x: 0, y: 0 };
  const f2 = node("f2", "浮动2", [node("f2a", "F2a")]);
  f2.position = { x: 200, y: 0 };
  const floating = [f1, f2];
  return {
    version: 2,
    root,
    sheets: [{ id: "sheet-1", title: "Sheet 1", root, floating }],
    activeSheetId: "sheet-1",
  };
}

function createStore(): ChartStore {
  let index = 0;
  return new ChartStore(baseDocument(), () => `new_${++index}`);
}

function styleOf(store: ChartStore, id: string): TopicStyle | undefined {
  const visit = (current: NewMindNode): NewMindNode | undefined => {
    if (current.id === id) return current;
    for (const child of current.children) {
      const found = visit(child);
      if (found) return found;
    }
    return undefined;
  };
  const tree = visit(store.getState().document.root);
  if (tree) return tree.style;
  for (const floating of store.getState().document.sheets?.[0]?.floating ?? []) {
    const found = visit(floating);
    if (found) return found.style;
  }
  return undefined;
}

describe("样式工作流纯规则", () => {
  it("快速样式预设 id 唯一、都只定义外观字段且可查找", () => {
    const ids = QUICK_STYLE_PRESETS.map((preset) => preset.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(["classic", "ocean", "mint", "amber", "rose", "ink"]);
    for (const preset of QUICK_STYLE_PRESETS) {
      expect(findQuickStylePreset(preset.id)).toBe(preset);
      expect(preset.style.fill).toMatch(/^#[0-9A-F]{6}$/);
      expect(preset.style.textColor).toMatch(/^#[0-9A-F]{6}$/);
      expect(preset.style.borderColor).toMatch(/^#[0-9A-F]{6}$/);
      expect(preset.style.borderWidth).toBeGreaterThanOrEqual(1);
      expect(["rounded", "rect", "ellipse"]).toContain(preset.style.shape);
      expect(preset.style.fontFamily).toBeUndefined();
      expect(preset.style.fontSize).toBeUndefined();
      expect(preset.style.fontWeight).toBeUndefined();
    }
    expect(findQuickStylePreset("nope")).toBeUndefined();
  });

  it("样式快照与来源脱钩，合并不丢私有字段，比较忽略字段顺序", () => {
    const source: TopicStyle = { fill: "#112233", fontSize: 22, fontWeight: 700, shape: "ellipse" };
    const snapshot = canonicalTopicStyle(source);
    expect(snapshot).toEqual({ fill: "#112233", fontSize: 22, fontWeight: 700, shape: "ellipse" });
    expect(snapshot).not.toBe(source);
    source.fill = "#FFFFFF";
    source.fontSize = 60;
    expect(snapshot).toEqual({ fill: "#112233", fontSize: 22, fontWeight: 700, shape: "ellipse" });

    expect(canonicalTopicStyle(undefined)).toEqual({});
    expect(canonicalTopicStyle(null)).toEqual({});
    expect(canonicalTopicStyle({ fill: undefined, textColor: null } as unknown as TopicStyle)).toEqual({});
    expect(
      canonicalTopicStyle({ extra: "ignored", fill: "#AA1122", textColor: undefined } as unknown as TopicStyle),
    ).toEqual({ fill: "#AA1122" });

    const merged = mergeTopicStyle({ fontSize: 22, shape: "ellipse", fill: "#000000" }, { shape: "rect", fill: null });
    expect(merged).toEqual({ fontSize: 22, shape: "rect" });
    expect(topicStylesEqual({ fill: "#112233", fontSize: 22 }, { fontSize: 22, fill: "#112233" })).toBe(true);
    expect(topicStylesEqual(undefined, {})).toBe(true);
    expect(topicStylesEqual({ fill: "#112233" }, { fill: "#112234" })).toBe(false);
  });

  it("更新范围：同层只取同一父主题的兄弟，子树取来源及全部后代，浮动层独立成层", () => {
    const document = baseDocument();
    expect(resolveStyleScopeIds(document, "a", "same-level")).toEqual(["a", "b", "c"]);
    expect(resolveStyleScopeIds(document, "a1", "same-level")).toEqual(["a1", "a2"]);
    expect(resolveStyleScopeIds(document, "root", "same-level")).toEqual(["root"]);
    expect(resolveStyleScopeIds(document, "f1", "same-level")).toEqual(["f1", "f2"]);
    expect(resolveStyleScopeIds(document, "f2a", "same-level")).toEqual(["f2a"]);
    expect(resolveStyleScopeIds(document, "a", "subtree")).toEqual(["a", "a1", "a2", "a2x"]);
    expect(resolveStyleScopeIds(document, "a2", "subtree")).toEqual(["a2", "a2x"]);
    expect(resolveStyleScopeIds(document, "f2", "subtree")).toEqual(["f2", "f2a"]);
    expect(resolveStyleScopeIds(document, "missing", "subtree")).toEqual([]);
  });
});

describe("ChartStore 样式工作流命令", () => {
  it("patch-styles 按字段批量合并且整批只占一步撤销，不向子主题级联", () => {
    const store = createStore();
    store.execute({ type: "patch-topic", id: "a", patch: { style: { fontFamily: "serif", fontSize: 22 } } });
    store.execute({ type: "patch-styles", ids: ["a", "b"], patch: { fill: "#112233", shape: "ellipse" } });
    expect(styleOf(store, "a")).toEqual({ fontFamily: "serif", fontSize: 22, fill: "#112233", shape: "ellipse" });
    expect(styleOf(store, "b")).toEqual({ fill: "#112233", shape: "ellipse" });
    expect(styleOf(store, "c")).toBeUndefined();
    expect(styleOf(store, "a1")).toBeUndefined();
    expect(styleOf(store, "b1")).toBeUndefined();

    store.execute({ type: "patch-styles", ids: ["a", "b"], patch: { fill: null, borderWidth: 4 } });
    expect(styleOf(store, "a")).toEqual({ fontFamily: "serif", fontSize: 22, shape: "ellipse", borderWidth: 4 });
    expect(styleOf(store, "b")).toEqual({ shape: "ellipse", borderWidth: 4 });

    // 一次撤销同时回退两个主题的整批补丁。
    store.undo();
    expect(styleOf(store, "a")).toEqual({ fontFamily: "serif", fontSize: 22, fill: "#112233", shape: "ellipse" });
    expect(styleOf(store, "b")).toEqual({ fill: "#112233", shape: "ellipse" });
    store.redo();

    // null 清除整份样式，仍只占一步；未知 id 忽略。
    store.execute({ type: "patch-styles", ids: ["a", "b", "missing"], patch: null });
    expect(styleOf(store, "a")).toBeUndefined();
    expect(styleOf(store, "b")).toBeUndefined();
    store.undo();
    expect(styleOf(store, "a")).toEqual({ fontFamily: "serif", fontSize: 22, shape: "ellipse", borderWidth: 4 });
    expect(styleOf(store, "b")).toEqual({ shape: "ellipse", borderWidth: 4 });

    // 重复补丁或空补丁不产生新历史。
    const before = store.getState().document;
    store.execute({ type: "patch-styles", ids: ["a"], patch: { borderWidth: 4 } });
    store.execute({ type: "patch-styles", ids: ["a", "b"], patch: { shape: "ellipse" } });
    store.execute({ type: "patch-styles", ids: [], patch: { fill: "#000000" } });
    expect(store.getState().document).toBe(before);
    store.undo();
    expect(styleOf(store, "a")).toEqual({ fontFamily: "serif", fontSize: 22, fill: "#112233", shape: "ellipse" });
    store.undo();
    expect(styleOf(store, "a")).toEqual({ fontFamily: "serif", fontSize: 22 });
    expect(styleOf(store, "b")).toBeUndefined();
    store.undo();
    expect(styleOf(store, "a")).toBeUndefined();
    expect(store.canUndo).toBe(false);

    // 浮动主题同样可批量补丁。
    store.execute({ type: "patch-styles", ids: ["f1", "f2a"], patch: { fill: "#445566" } });
    expect(styleOf(store, "f1")).toEqual({ fill: "#445566" });
    expect(styleOf(store, "f2a")).toEqual({ fill: "#445566" });
    store.undo();
    expect(styleOf(store, "f1")).toBeUndefined();
  });

  it("quick-style 合并外观预设、保留排版覆盖、不级联且一步撤销", () => {
    const store = createStore();
    store.execute({
      type: "patch-topic",
      id: "a",
      patch: { style: { fontFamily: "serif", fontSize: 22, align: "left", fill: "#000000" } },
    });
    store.execute({ type: "patch-topic", id: "b", patch: { style: { fontWeight: 700 } } });
    const preset = findQuickStylePreset("ocean")!;

    store.execute({ type: "quick-style", ids: ["a", "b"], presetId: "ocean" });
    expect(styleOf(store, "a")).toEqual({
      ...preset.style,
      fontFamily: "serif",
      fontSize: 22,
      align: "left",
    });
    expect(styleOf(store, "b")).toEqual({ ...preset.style, fontWeight: 700 });
    expect(styleOf(store, "c")).toBeUndefined();
    expect(styleOf(store, "a1")).toBeUndefined();

    store.undo();
    expect(styleOf(store, "a")).toEqual({ fontFamily: "serif", fontSize: 22, align: "left", fill: "#000000" });
    expect(styleOf(store, "b")).toEqual({ fontWeight: 700 });
    store.redo();

    const beforeInvalid = store.getState().document;
    store.execute({ type: "quick-style", ids: ["a"], presetId: "does-not-exist" });
    expect(store.getState().document).toBe(beforeInvalid);
  });

  it("paste-style 写入独立副本、空快照清除覆盖、不级联且一步撤销", () => {
    const store = createStore();
    store.execute({
      type: "patch-topic",
      id: "a",
      patch: { style: { fill: "#112233", textColor: "#FFFFFF", fontWeight: 600, shape: "ellipse" } },
    });
    store.execute({ type: "patch-topic", id: "b", patch: { style: { fontFamily: "monospace" } } });
    store.execute({ type: "patch-topic", id: "c", patch: { style: { fill: "#000000", align: "left" } } });
    const snapshot = canonicalTopicStyle(styleOf(store, "a"));

    store.execute({ type: "paste-style", ids: ["b", "c"], style: snapshot });
    expect(styleOf(store, "b")).toEqual(snapshot);
    expect(styleOf(store, "c")).toEqual(snapshot);

    // 每个目标与剪贴板快照都不是同一个对象；改一个不会串到另一个。
    const b = store.getState().document.root.children[1]!;
    const c = store.getState().document.root.children[2]!;
    expect(b.style).not.toBe(c.style);
    expect(b.style).not.toBe(snapshot);
    b.style!.fill = "#ABCDEF";
    expect(c.style!.fill).toBe("#112233");
    expect(snapshot.fill).toBe("#112233");
    expect(styleOf(store, "a1")).toBeUndefined();
    b.style!.fill = "#112233";

    store.undo();
    expect(styleOf(store, "b")).toEqual({ fontFamily: "monospace" });
    expect(styleOf(store, "c")).toEqual({ fill: "#000000", align: "left" });
    store.redo();

    // 来源是默认外观（空快照）时，粘贴会清除目标的显式覆盖。
    store.execute({ type: "paste-style", ids: ["b", "c"], style: {} });
    expect(styleOf(store, "b")).toBeUndefined();
    expect(styleOf(store, "c")).toBeUndefined();
    expect(styleOf(store, "a")).toEqual({ fill: "#112233", textColor: "#FFFFFF", fontWeight: 600, shape: "ellipse" });
    store.undo();
    expect(styleOf(store, "b")).toEqual(snapshot);
    expect(styleOf(store, "c")).toEqual(snapshot);

    store.execute({ type: "paste-style", ids: ["b", "c"], style: snapshot });
    // 已与快照一致，不产生新历史；撤销直接回到上一次粘贴前的状态。
    store.undo();
    expect(styleOf(store, "b")).toEqual({ fontFamily: "monospace" });
    expect(styleOf(store, "c")).toEqual({ fill: "#000000", align: "left" });
  });

  it("update-style 更新到同层只覆盖兄弟，更新到子树覆盖来源与全部后代，各一步撤销", () => {
    const store = createStore();
    store.execute({ type: "patch-topic", id: "a", patch: { style: { fill: "#112233", shape: "ellipse", fontWeight: 700 } } });
    store.execute({ type: "patch-topic", id: "a1", patch: { style: { fill: "#AAAAAA" } } });
    store.execute({ type: "patch-topic", id: "a2", patch: { style: { fontSize: 30 } } });
    store.execute({ type: "patch-topic", id: "b", patch: { style: { fill: "#BBBBBB" } } });
    store.execute({ type: "patch-topic", id: "b1", patch: { style: { fill: "#CCCCCC" } } });
    const sourceStyle = { fill: "#112233", shape: "ellipse" as const, fontWeight: 700 };

    store.execute({ type: "update-style", id: "a", scope: "same-level" });
    expect(styleOf(store, "a")).toEqual(sourceStyle);
    expect(styleOf(store, "b")).toEqual(sourceStyle);
    expect(styleOf(store, "c")).toEqual(sourceStyle);
    expect(styleOf(store, "root")).toBeUndefined();
    // 同层更新不触碰任何子主题。
    expect(styleOf(store, "a1")).toEqual({ fill: "#AAAAAA" });
    expect(styleOf(store, "a2")).toEqual({ fontSize: 30 });
    expect(styleOf(store, "b1")).toEqual({ fill: "#CCCCCC" });

    store.undo();
    expect(styleOf(store, "b")).toEqual({ fill: "#BBBBBB" });
    expect(styleOf(store, "c")).toBeUndefined();
    store.redo();

    store.execute({ type: "update-style", id: "a", scope: "subtree" });
    expect(styleOf(store, "a")).toEqual(sourceStyle);
    expect(styleOf(store, "a1")).toEqual(sourceStyle);
    expect(styleOf(store, "a2")).toEqual(sourceStyle);
    expect(styleOf(store, "a2x")).toEqual(sourceStyle);
    expect(styleOf(store, "b")).toEqual(sourceStyle);
    expect(styleOf(store, "b1")).toEqual({ fill: "#CCCCCC" });
    store.undo();
    expect(styleOf(store, "a1")).toEqual({ fill: "#AAAAAA" });
    expect(styleOf(store, "a2")).toEqual({ fontSize: 30 });
    expect(styleOf(store, "a2x")).toBeUndefined();

    // 来源没有显式覆盖时，更新到子树会清除后代覆盖（各自跟随来源的默认外观）。
    const fresh = createStore();
    fresh.execute({ type: "patch-topic", id: "b1", patch: { style: { fill: "#CCCCCC", fontSize: 30 } } });
    fresh.execute({ type: "update-style", id: "b", scope: "subtree" });
    expect(styleOf(fresh, "b")).toBeUndefined();
    expect(styleOf(fresh, "b1")).toBeUndefined();
    fresh.undo();
    expect(styleOf(fresh, "b1")).toEqual({ fill: "#CCCCCC", fontSize: 30 });

    // 浮动层顶部主题互为同层；子树包括其后代。
    const floating = createStore();
    floating.execute({ type: "patch-topic", id: "f2", patch: { style: { fill: "#445566", shape: "rect" } } });
    floating.execute({ type: "update-style", id: "f2", scope: "same-level" });
    expect(styleOf(floating, "f1")).toEqual({ fill: "#445566", shape: "rect" });
    expect(styleOf(floating, "f2")).toEqual({ fill: "#445566", shape: "rect" });
    expect(styleOf(floating, "f2a")).toBeUndefined();
    floating.undo();
    floating.execute({ type: "update-style", id: "f2", scope: "subtree" });
    expect(styleOf(floating, "f2a")).toEqual({ fill: "#445566", shape: "rect" });
    expect(styleOf(floating, "f1")).toBeUndefined();
  });

  it("批量结果写入 v2 文档后可严格重解析，样式不丢失", () => {
    const store = createStore();
    store.execute({ type: "quick-style", ids: ["a", "b"], presetId: "amber" });
    store.execute({ type: "patch-styles", ids: ["a", "b"], patch: { fontFamily: "serif", fontSize: 18 } });
    store.execute({ type: "paste-style", ids: ["c"], style: canonicalTopicStyle(styleOf(store, "a")) });
    store.execute({ type: "update-style", id: "a", scope: "subtree" });

    const serialized = serializeNewMindMarkdown(store.getState().document);
    const parsed = parseNewMindMarkdown(serialized);
    expect(parsed.root.children[0]!.style).toEqual({
      fill: "#FEF3C7",
      textColor: "#92400E",
      borderColor: "#F59E0B",
      borderWidth: 2,
      shape: "rect",
      fontFamily: "serif",
      fontSize: 18,
    });
    expect(parsed.root.children[0]!.children[0]!.style).toEqual(parsed.root.children[0]!.style);
    expect(parsed.root.children[1]!.children[0]!.style).toBeUndefined();
    expect(parsed.root.children[2]!.style).toEqual(parsed.root.children[0]!.style);
    expect(parsed.root.children[2]!.children).toEqual([]);
    expect(() => parseNewMindMarkdown(serializeNewMindMarkdown(parsed))).not.toThrow();
  });
});
