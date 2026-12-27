import { describe, expect, it } from "vitest";
import { ChartStore } from "../src/model/chart-store";
import { createDocument, createNode, type NewMindDocument } from "../src/model/document";
import { serializeNewMindMarkdown } from "../src/model/file-format";

function idSequence() {
  let index = 0;
  return () => `new_${++index}`;
}

function fixture(): NewMindDocument {
  const root = createNode("中心", "root");
  const first = createNode("一", "first");
  first.children.push(createNode("一甲", "first-child"));
  const second = createNode("二", "second");
  second.children.push(createNode("二甲", "second-child"));
  root.children.push(first, second);
  return { version: 2, root };
}

describe("ChartStore", () => {
  it("adds and edits a child, then restores document and selection through undo/redo", () => {
    const store = new ChartStore(createDocument("中心", "root"), idSequence());
    const added = store.execute({ type: "add-child" });
    expect(added.editNodeId).toBe("new_1");
    expect(added.state.document.root.children[0]).toMatchObject({ id: "new_1", text: "分支主题" });
    store.execute({ type: "set-text", id: "new_1", text: "第一行\n第二行" });
    expect(store.getState().document.root.children[0]!.text).toBe("第一行\n第二行");

    expect(store.undo()).toBe(true);
    expect(store.getState().document.root.children[0]!.text).toBe("分支主题");
    expect(store.getState().selectedId).toBe("new_1");
    expect(store.undo()).toBe(true);
    expect(store.getState().document.root.children).toHaveLength(0);
    expect(store.getState().selectedId).toBe("root");
    expect(store.redo()).toBe(true);
    expect(store.getState().selectedId).toBe("new_1");
    expect(store.redo()).toBe(true);
    expect(store.getState().document.root.children[0]!.text).toBe("第一行\n第二行");
  });

  it("creates siblings before/after and treats Return on root as a new branch", () => {
    const store = new ChartStore(fixture(), idSequence());
    store.execute({ type: "select", id: "first" });
    store.execute({ type: "add-sibling", position: "before" });
    expect(store.getState().document.root.children.map((node) => node.id)).toEqual(["new_1", "first", "second"]);
    store.execute({ type: "select", id: "root" });
    const rootSibling = store.execute({ type: "add-sibling", position: "after" });
    expect(rootSibling.state.document.root.children.map((node) => node.id)).toEqual([
      "new_1",
      "first",
      "second",
      "new_2",
    ]);
  });

  it("deletes a subtree and selects the nearest surviving sibling", () => {
    const store = new ChartStore(fixture(), idSequence());
    store.execute({ type: "select", id: "first" });
    store.execute({ type: "delete" });
    expect(store.getState().document.root.children.map((node) => node.id)).toEqual(["second"]);
    expect(store.getState().selectedId).toBe("second");
    store.execute({ type: "select", id: "root" });
    expect(store.execute({ type: "delete" }).changed).toBe(false);
  });

  it("deletes a single node while promoting its children in order", () => {
    const store = new ChartStore(fixture(), idSequence());
    store.execute({ type: "select", id: "first" });
    store.execute({ type: "delete-single" });
    expect(store.getState().document.root.children.map((node) => node.id)).toEqual([
      "first-child",
      "second",
    ]);
    expect(store.getState().selectedId).toBe("first-child");
  });

  it("inserts a parent without changing the original node identity", () => {
    const store = new ChartStore(fixture(), idSequence());
    store.execute({ type: "select", id: "first" });
    const result = store.execute({ type: "insert-parent" });
    expect(result.editNodeId).toBe("new_1");
    expect(result.state.document.root.children[0]).toMatchObject({ id: "new_1" });
    expect(result.state.document.root.children[0]!.children[0]!.id).toBe("first");
  });

  it("reorders siblings and derives the new order from children", () => {
    const store = new ChartStore(fixture(), idSequence());
    store.execute({ type: "select", id: "second" });
    store.execute({ type: "reorder", direction: -1 });
    expect(store.getState().document.root.children.map((node) => node.id)).toEqual(["second", "first"]);
    expect(store.getState().selectedId).toBe("second");
  });

  it("collapses without deleting descendants and toggles all branches", () => {
    const store = new ChartStore(fixture(), idSequence());
    store.execute({ type: "select", id: "first" });
    store.execute({ type: "toggle-collapse" });
    expect(store.getState().document.root.children[0]).toMatchObject({ collapsed: true });
    expect(store.getState().document.root.children[0]!.children[0]!.id).toBe("first-child");
    store.execute({ type: "toggle-all-collapse" });
    expect(store.getState().document.root.collapsed).toBe(true);
    store.execute({ type: "toggle-all-collapse" });
    expect(store.getState().document.root.collapsed).toBeUndefined();
    expect(store.getState().document.root.children.every((node) => !node.collapsed)).toBe(true);
  });

  it("normalizes notes and treats empty notes as absent while preserving whitespace", () => {
    const store = new ChartStore(fixture(), idSequence());
    store.execute({ type: "set-note", id: "first", note: "备注\r\n下一行" });
    expect(store.getState().document.root.children[0]!.note).toBe("备注\n下一行");
    store.execute({ type: "set-note", id: "first", note: "   " });
    expect(store.getState().document.root.children[0]!.note).toBe("   ");
    store.execute({ type: "set-note", id: "first", note: "" });
    expect(store.getState().document.root.children[0]!.note).toBeUndefined();
  });

  it("navigates by parent, visible child and siblings without adding history", () => {
    const store = new ChartStore(fixture(), idSequence());
    store.execute({ type: "navigate", direction: "right" });
    expect(store.getState().selectedId).toBe("first");
    store.execute({ type: "navigate", direction: "right" });
    expect(store.getState().selectedId).toBe("first-child");
    store.execute({ type: "navigate", direction: "left" });
    expect(store.getState().selectedId).toBe("first");
    store.execute({ type: "navigate", direction: "down" });
    expect(store.getState().selectedId).toBe("second");
    store.execute({ type: "navigate", direction: "up" });
    expect(store.getState().selectedId).toBe("first");
    expect(store.canUndo).toBe(false);
  });

  it("drops stale rich-text spans when plain text or note is rewritten", () => {
    const root = createNode("中心", "root");
    const rich = createNode("加粗", "rich");
    rich.spans = [
      { text: "加", bold: true },
      { text: "粗", italic: true },
    ];
    rich.note = "备注";
    rich.noteSpans = [{ text: "备注", underline: true }];
    root.children.push(rich);
    const store = new ChartStore({ version: 2, root }, idSequence());

    store.execute({ type: "set-text", id: "rich", text: "改过的文字" });
    expect(store.getState().document.root.children[0]!.spans).toBeUndefined();

    store.execute({ type: "set-note", id: "rich", note: "新备注" });
    expect(store.getState().document.root.children[0]!.noteSpans).toBeUndefined();
  });

  it("sets and clears rich-text spans and topic style with undo support", () => {
    const store = new ChartStore(fixture(), idSequence());
    const text = store.getState().document.root.children[0]!.text;
    const spans = [
      { text: text.slice(0, 1), bold: true },
      { text: text.slice(1) },
    ];
    store.execute({ type: "set-spans", id: "first", spans });
    expect(store.getState().document.root.children[0]!.spans).toEqual(spans);
    store.execute({ type: "set-style", id: "first", style: { align: "left", fill: "#123456" } });
    expect(store.getState().document.root.children[0]!.style).toEqual({ align: "left", fill: "#123456" });

    store.undo();
    expect(store.getState().document.root.children[0]!.style).toBeUndefined();
    store.undo();
    expect(store.getState().document.root.children[0]!.spans).toBeUndefined();
  });

  it("rejects spans that do not join back to the topic text", () => {
    const store = new ChartStore(fixture(), idSequence());
    expect(() => store.execute({ type: "set-spans", id: "first", spans: [{ text: "错" }] })).toThrow(
      /spans 拼接结果必须与 text 完全一致/,
    );
  });

  it("patches markers, labels, todo and numbering with undo support", () => {
    const store = new ChartStore(fixture(), idSequence());
    store.execute({
      type: "patch-topic",
      id: "first",
      patch: { markers: ["priority-1", "task-done"], labels: ["风险", "本周"], todo: true, numbering: { pattern: "alpha" } },
    });
    const node = store.getState().document.root.children[0]!;
    expect(node.markers).toEqual(["priority-1", "task-done"]);
    expect(node.labels).toEqual(["风险", "本周"]);
    expect(node.todo).toBe(true);
    expect(node.numbering).toEqual({ pattern: "alpha" });

    store.execute({ type: "patch-topic", id: "first", patch: { markers: null, todo: null, numbering: null } });
    expect(store.getState().document.root.children[0]!.markers).toBeUndefined();
    expect(store.getState().document.root.children[0]!.todo).toBeUndefined();

    store.undo();
    expect(store.getState().document.root.children[0]!.markers).toEqual(["priority-1", "task-done"]);
  });

  it("adds and removes relationships, boundaries, summaries and callouts", () => {
    const store = new ChartStore(fixture(), idSequence());
    store.execute({ type: "add-relationship", fromId: "first", toId: "second", text: "依赖" });
    let sheet = store.getState().document.sheets![0]!;
    expect(sheet.relationships).toHaveLength(1);
    expect(sheet.relationships![0]).toMatchObject({ fromId: "first", toId: "second", text: "依赖" });

    store.execute({ type: "add-boundary", topicIds: ["first", "second"], text: "阶段一" });
    sheet = store.getState().document.sheets![0]!;
    expect(sheet.boundaries![0]!.topicIds).toEqual(["first", "second"]);

    store.execute({ type: "add-summary", parentId: "root", text: "全部" });
    const parent = store.getState().document.sheets![0]!.root;
    expect(parent.summaries).toHaveLength(1);
    expect(parent.summaries![0]).toMatchObject({ text: "全部", startIndex: 0, endIndex: 1 });

    store.execute({ type: "add-callout", parentId: "first", text: "备注卡片" });
    const first = store.getState().document.sheets![0]!.root.children[0]!;
    expect(first.callout?.text).toBe("备注卡片");

    store.execute({ type: "remove-relationship", id: sheet.relationships![0]!.id });
    store.execute({ type: "remove-boundary", id: sheet.boundaries![0]!.id });
    store.execute({ type: "remove-summary", parentId: "root", id: parent.summaries![0]!.id });
    store.execute({ type: "remove-callout", parentId: "first" });
    sheet = store.getState().document.sheets![0]!;
    expect(sheet.relationships).toBeUndefined();
    expect(sheet.boundaries).toBeUndefined();
    expect(sheet.root.summaries).toBeUndefined();
    expect(sheet.root.children[0]!.callout).toBeUndefined();
  });

  it("reshapes a relationship with two control points and resets with undo", () => {
    const store = new ChartStore(fixture(), idSequence());
    store.execute({ type: "add-relationship", fromId: "first", toId: "second" });
    const id = store.getState().document.sheets![0]!.relationships![0]!.id;
    store.execute({
      type: "set-relationship-controls",
      id,
      controlPoints: [{ x: 100, y: 40 }, { x: 260, y: 90 }],
    });
    expect(store.getState().document.sheets![0]!.relationships![0]!.controlPoints).toEqual([
      { x: 100, y: 40 },
      { x: 260, y: 90 },
    ]);
    store.undo();
    expect(store.getState().document.sheets![0]!.relationships![0]!.controlPoints).toBeUndefined();
    store.execute({ type: "set-relationship-controls", id, controlPoints: [{ x: 1, y: 2 }] });
    expect(store.getState().document.sheets![0]!.relationships![0]!.controlPoints).toBeUndefined();
  });

  it("adds a floating topic with a canvas position and selects it", () => {
    const store = new ChartStore(fixture(), idSequence());
    const added = store.execute({ type: "add-floating", x: 420, y: 180 });
    const sheet = store.getState().document.sheets![0]!;
    expect(sheet.floating).toHaveLength(1);
    expect(sheet.floating![0]!.position).toEqual({ x: 420, y: 180 });
    expect(added.state.selectedId).toBe(sheet.floating![0]!.id);
    expect(store.undo()).toBe(true);
    expect(store.getState().document.sheets).toBeUndefined();
  });

  it("patches media, link and equation fields with undo support", () => {
    const store = new ChartStore(fixture(), idSequence());
    store.execute({
      type: "patch-topic",
      id: "first",
      patch: {
        link: "https://example.com",
        image: { src: "assets/a.png", width: 200, height: 120 },
        attachment: { path: "files/a.pdf", name: "资料" },
        audio: { path: "audio/a.mp3" },
        equation: "E=mc^2",
      },
    });
    const node = store.getState().document.root.children[0]!;
    expect(node.link).toBe("https://example.com");
    expect(node.image).toEqual({ src: "assets/a.png", width: 200, height: 120 });
    expect(node.attachment).toEqual({ path: "files/a.pdf", name: "资料" });
    expect(node.audio).toEqual({ path: "audio/a.mp3" });
    expect(node.equation).toBe("E=mc^2");

    store.execute({ type: "patch-topic", id: "first", patch: { image: null, equation: null } });
    expect(store.getState().document.root.children[0]!.image).toBeUndefined();
    expect(store.getState().document.root.children[0]!.equation).toBeUndefined();
    store.undo();
    expect(store.getState().document.root.children[0]!.image).toEqual({
      src: "assets/a.png",
      width: 200,
      height: 120,
    });
  });

  it("deletes several subtrees at once and ignores the root", () => {
    const store = new ChartStore(fixture(), idSequence());
    const result = store.execute({ type: "delete-many", ids: ["first", "second", "root"] });
    expect(result.changed).toBe(true);
    expect(store.getState().document.root.children).toHaveLength(0);
    expect(store.getState().selectedId).toBe("root");
    expect(store.undo()).toBe(true);
    expect(store.getState().document.root.children.map((node) => node.id)).toEqual(["first", "second"]);
  });

  it("moves a subtree to another parent and refuses to move it into itself", () => {
    const store = new ChartStore(fixture(), idSequence());
    store.execute({ type: "move-node", id: "first-child", parentId: "second", index: 0 });
    expect(store.getState().document.root.children[0]!.children).toHaveLength(0);
    expect(store.getState().document.root.children[1]!.children.map((node) => node.id)).toEqual([
      "first-child",
      "second-child",
    ]);
    expect(store.getState().selectedId).toBe("first-child");

    const unchanged = store.execute({ type: "move-node", id: "second", parentId: "second-child", index: 0 });
    expect(unchanged.changed).toBe(false);
  });

  it("moves topics down within the same parent using pre-removal slot indexes", () => {
    const root = createNode("中心", "root");
    root.children.push(createNode("A", "a"), createNode("B", "b"), createNode("C", "c"));
    const store = new ChartStore({ version: 2, root });
    // 下移一位：B 放到 C 后面。
    store.execute({ type: "move-node", id: "b", parentId: "root", index: 3 });
    expect(store.getState().document.root.children.map((node) => node.id)).toEqual(["a", "c", "b"]);
    // 直接移动到同父末尾：A 放到最后（原 index = 3）。
    store.execute({ type: "move-node", id: "a", parentId: "root", index: 3 });
    expect(store.getState().document.root.children.map((node) => node.id)).toEqual(["c", "b", "a"]);
    // 上移：B 放到最前面（index = 0）。
    store.execute({ type: "move-node", id: "b", parentId: "root", index: 0 });
    expect(store.getState().document.root.children.map((node) => node.id)).toEqual(["b", "c", "a"]);
    expect(store.undo()).toBe(true);
    expect(store.getState().document.root.children.map((node) => node.id)).toEqual(["c", "b", "a"]);
    expect(store.undo()).toBe(true);
    expect(store.getState().document.root.children.map((node) => node.id)).toEqual(["a", "c", "b"]);
    expect(store.undo()).toBe(true);
    expect(store.getState().document.root.children.map((node) => node.id)).toEqual(["a", "b", "c"]);
  });

  it("moves a group of topics as one undoable step and keeps their order", () => {
    const store = new ChartStore(fixture(), idSequence());
    const result = store.execute({
      type: "move-nodes",
      ids: ["first", "first-child"],
      parentId: "second",
      index: 0,
    });
    expect(result.changed).toBe(true);
    expect(store.getState().document.root.children.map((node) => node.id)).toEqual(["second"]);
    // 祖先已入组时整棵带走，后代不会再被单独移动一次。
    expect(store.getState().document.root.children[0]!.children.map((node) => node.id)).toEqual([
      "first",
      "second-child",
    ]);
    expect(store.getState().selectedId).toBe("first");
    expect(store.undo()).toBe(true);
    expect(store.getState().document.root.children.map((node) => node.id)).toEqual(["first", "second"]);

    // 同父内整组前移：插入点要扣掉排在它前面的组员。
    const reorder = new ChartStore(
      {
        version: 2,
        root: Object.assign(createNode("中心", "root"), {
          children: [createNode("一", "a"), createNode("二", "b"), createNode("三", "c")],
        }),
      },
      idSequence(),
    );
    reorder.execute({ type: "move-nodes", ids: ["a", "b"], parentId: "root", index: 3 });
    expect(reorder.getState().document.root.children.map((node) => node.id)).toEqual(["c", "a", "b"]);
  });

  it("refuses to move a group into one of its own members", () => {
    const store = new ChartStore(fixture(), idSequence());
    const result = store.execute({
      type: "move-nodes",
      ids: ["second", "second-child"],
      parentId: "second-child",
      index: 0,
    });
    expect(result.changed).toBe(false);
  });

  it("moves a group out to floating topics with staggered positions", () => {
    const store = new ChartStore(fixture(), idSequence());
    store.execute({ type: "move-nodes-to-floating", ids: ["first", "second"], x: 300, y: 200 });
    const root = store.getState().document.root;
    expect(root.children).toHaveLength(0);
    const floating = store.getState().document.sheets?.[0]?.floating ?? [];
    expect(floating.map((node) => node.id)).toEqual(["first", "second"]);
    expect(floating[0]!.position).toEqual({ x: 300, y: 200 });
    expect(floating[1]!.position).toEqual({ x: 326, y: 226 });
    expect(store.undo()).toBe(true);
    expect(store.getState().document.root.children.map((node) => node.id)).toEqual(["first", "second"]);
  });

  it("pastes copied subtrees with fresh ids and keeps the structure", () => {
    const store = new ChartStore(fixture(), idSequence());
    const source = store.getState().document.root.children[0]!;
    const copy = JSON.parse(JSON.stringify(source)) as typeof source;
    store.execute({ type: "select", id: "second" });
    store.execute({ type: "paste-subtrees", parentId: "second", nodes: [copy] });

    const pastedChildren = store.getState().document.root.children[1]!.children;
    const pasted = pastedChildren[pastedChildren.length - 1]!;
    expect(pasted.id).not.toBe(source.id);
    expect(pasted.text).toBe("一");
    expect(pasted.children[0]!.id).not.toBe(source.children[0]!.id);
    expect(pasted.children[0]!.text).toBe("一甲");
    expect(store.getState().selectedId).toBe(pasted.id);
  });

  it("changes the active sheet structure and compact mode with undo", () => {
    const store = new ChartStore(fixture(), idSequence());
    store.execute({ type: "set-structure", structure: "org-down" });
    expect(store.getState().document.structure).toBe("org-down");
    store.execute({ type: "set-compact", compact: true });
    expect(store.getState().document.compact).toBe(true);
    expect(store.undo()).toBe(true);
    expect(store.getState().document.compact).toBeUndefined();
    expect(store.undo()).toBe(true);
    expect(store.getState().document.structure).toBeUndefined();
  });

  it("replaces text and notes across the tree without touching spans", () => {
    const store = new ChartStore(fixture(), idSequence());
    store.execute({ type: "set-note", id: "first", note: "旧备注" });
    const result = store.execute({ type: "replace-text", query: "一", replacement: "壹" });
    expect(result.changed).toBe(true);
    expect(store.getState().document.root.children[0]!.text).toBe("壹");
    expect(store.getState().document.root.children[0]!.children[0]!.text).toBe("壹甲");
    store.execute({ type: "replace-text", query: "旧", replacement: "新" });
    expect(store.getState().document.root.children[0]!.note).toBe("新备注");
    expect(store.undo()).toBe(true);
    expect(store.getState().document.root.children[0]!.note).toBe("旧备注");
  });

  it("respects case, whole-word, scope and ids when replacing", () => {
    const root = createNode("中心", "root");
    const first = createNode("Alpha alpha", "first");
    first.note = "alpha 备注";
    first.spans = [{ text: "Alpha alpha", bold: true }];
    const second = createNode("alphabet alpha", "second");
    second.note = "ALPHA";
    root.children.push(first, second);
    const store = new ChartStore({ version: 2, root }, idSequence());

    const result = store.execute({
      type: "replace-text",
      query: "alpha",
      replacement: "X",
      caseSensitive: true,
      wholeWord: true,
      scope: "topic",
      ids: ["second"],
    });
    expect(result.changed).toBe(true);
    expect(store.getState().document.root.children[0]!.text).toBe("Alpha alpha");
    expect(store.getState().document.root.children[1]!.text).toBe("alphabet X");
    expect(store.getState().document.root.children[1]!.note).toBe("ALPHA");

    store.execute({
      type: "replace-text",
      query: "alpha",
      replacement: "Y",
      scope: "note",
      ids: ["first"],
    });
    expect(store.getState().document.root.children[0]!.note).toBe("Y 备注");
    expect(store.getState().document.root.children[0]!.text).toBe("Alpha alpha");
    expect(store.getState().document.root.children[1]!.note).toBe("ALPHA");

    // 不传可选参数时保持旧语义：区分大小写、全图、主题+备注。
    store.execute({ type: "replace-text", query: "alpha", replacement: "Z" });
    expect(store.getState().document.root.children[0]!.text).toBe("Alpha Z");
    expect(store.getState().document.root.children[0]!.spans).toBeUndefined();
    expect(store.getState().document.root.children[1]!.text).toBe("Zbet X");
    expect(store.getState().document.root.children[1]!.note).toBe("ALPHA");
  });

  it("adds, switches, renames and removes sheets while keeping root mirrored", () => {
    const store = new ChartStore(fixture(), idSequence());
    store.execute({ type: "add-sheet", title: "想法" });
    const added = store.getState().document;
    expect(added.sheets).toHaveLength(2);
    expect(added.sheets!.map((sheet) => sheet.title)).toEqual(["Sheet 1", "想法"]);
    expect(added.activeSheetId).toBe(added.sheets![1]!.id);
    expect(added.root).toBe(added.sheets![1]!.root);
    expect(added.root.text).toBe("中心主题");

    store.execute({ type: "set-text", id: added.root.id, text: "第二张画布" });
    expect(store.getState().document.sheets![1]!.root.text).toBe("第二张画布");

    const firstId = added.sheets![0]!.id;
    store.execute({ type: "select-sheet", id: firstId });
    expect(store.getState().document.root.text).toBe("中心");
    expect(store.getState().selectedId).toBe("root");
    store.execute({ type: "rename-sheet", id: firstId, title: "主线" });
    expect(store.getState().document.sheets![0]!.title).toBe("主线");
    store.execute({ type: "remove-sheet", id: firstId });
    expect(store.getState().document.sheets).toHaveLength(1);
    expect(store.getState().document.root.text).toBe("第二张画布");
  });

  it("refuses to remove the last sheet and selection does not add undo history", () => {
    const store = new ChartStore(fixture(), idSequence());
    expect(store.execute({ type: "remove-sheet", id: "sheet_default" }).changed).toBe(false);
    store.execute({ type: "add-sheet" });
    const sheets = store.getState().document.sheets!;
    store.execute({ type: "select-sheet", id: sheets[0]!.id });
    expect(store.undo()).toBe(true);
    expect(store.getState().document.sheets).toBeUndefined();
  });

  it("applies a theme skeleton and explicit overrides with undo", () => {
    const store = new ChartStore(fixture(), idSequence());
    store.execute({ type: "apply-skeleton", id: "ocean" });
    const sheet = store.getState().document.sheets![0]!;
    expect(sheet.theme).toEqual({ skeleton: "ocean" });

    store.execute({ type: "set-theme", theme: { fontSize: 72, lineWidth: 6, fontFamily: "serif" } });
    expect(store.getState().document.sheets![0]!.theme).toEqual({
      skeleton: "ocean",
      fontSize: 72,
      lineWidth: 6,
      fontFamily: "serif",
    });

    store.undo();
    expect(store.getState().document.sheets![0]!.theme).toEqual({ skeleton: "ocean" });
    store.undo();
    expect(store.getState().document.sheets).toBeUndefined();
  });

  it("does not create history entries for no-op mutations or selection", () => {
    const store = new ChartStore(fixture(), idSequence());
    store.execute({ type: "select", id: "first" });
    store.execute({ type: "set-text", id: "first", text: "一" });
    store.execute({ type: "reorder", direction: -1 });
    expect(store.canUndo).toBe(false);
  });

  it("drops a summary when its last covered child moves out and restores it on undo", () => {
    const root = createNode("中心", "root");
    const source = createNode("源", "source");
    source.children.push(createNode("唯一子主题", "only-child"));
    source.summaries = [{ id: "sum-only", text: "唯一子主题概要", startIndex: 0, endIndex: 0 }];
    const target = createNode("目标", "target");
    root.children.push(source, target);
    const store = new ChartStore({ version: 2, root }, idSequence());

    store.execute({ type: "move-node", id: "only-child", parentId: "target", index: 0 });
    const moved = store.getState().document;
    expect(moved.root.children[0]!.summaries).toBeUndefined();
    expect(moved.root.children[1]!.children.map((child) => child.id)).toEqual(["only-child"]);
    expect(() => serializeNewMindMarkdown(moved)).not.toThrow();

    expect(store.undo()).toBe(true);
    expect(store.getState().document.root.children[0]!.summaries).toEqual([
      { id: "sum-only", text: "唯一子主题概要", startIndex: 0, endIndex: 0 },
    ]);
  });

  it("shifts a summary left after an earlier child is deleted, then drops it when emptied", () => {
    const store = new ChartStore(fixture(), idSequence());
    store.execute({ type: "add-summary", parentId: "root", text: "全部" });
    const added = store.execute({ type: "add-sibling", position: "after" });
    expect(added.changed).toBe(true);
    const addedId = added.editNodeId!;
    expect(store.getState().document.root.children.map((child) => child.text)).toEqual(["一", "二", "分支主题"]);
    // 加在已有子主题末尾的新分支不自动纳入已有概要。
    expect(store.getState().document.root.summaries![0]).toMatchObject({ startIndex: 0, endIndex: 1 });

    store.execute({ type: "delete-many", ids: ["first"] });
    expect(store.getState().document.root.children.map((child) => child.id)).toEqual(["second", addedId]);
    expect(store.getState().document.root.summaries![0]).toMatchObject({ startIndex: 0, endIndex: 0 });
    expect(() => serializeNewMindMarkdown(store.getState().document)).not.toThrow();

    store.execute({ type: "delete-many", ids: ["second", addedId] });
    const root = store.getState().document.root;
    expect(root.children).toHaveLength(0);
    expect(root.summaries).toBeUndefined();
    expect(() => serializeNewMindMarkdown(store.getState().document)).not.toThrow();
  });

  it("adjusts a range for insertion inside it but not before or after it", () => {
    const root = createNode("中心", "root");
    for (const [id, text] of [["a", "A"], ["b", "B"], ["c", "C"]]) root.children.push(createNode(text!, id!));
    root.summaries = [{ id: "sum-bc", text: "B、C 概要", startIndex: 1, endIndex: 2 }];
    const store = new ChartStore({ version: 2, root }, idSequence());

    store.execute({ type: "select", id: "b" });
    store.execute({ type: "add-sibling", position: "after" });
    expect(store.getState().document.root.summaries).toEqual([
      { id: "sum-bc", text: "B、C 概要", startIndex: 1, endIndex: 3 },
    ]);

    store.execute({ type: "select", id: "a" });
    store.execute({ type: "add-sibling", position: "before" });
    expect(store.getState().document.root.summaries).toEqual([
      { id: "sum-bc", text: "B、C 概要", startIndex: 2, endIndex: 4 },
    ]);
    expect(() => serializeNewMindMarkdown(store.getState().document)).not.toThrow();
  });

  it("updates both sides when a group moves or a covered topic becomes floating", () => {
    const root = createNode("中心", "root");
    const first = createNode("分支甲", "first-group");
    first.children.push(createNode("甲一", "a1"), createNode("甲二", "a2"));
    first.summaries = [{ id: "sum-a", text: "甲组概要", startIndex: 0, endIndex: 1 }];
    const second = createNode("分支乙", "second-group");
    const third = createNode("分支丙", "third-group");
    root.children.push(first, second, third);
    root.summaries = [{ id: "sum-root", text: "乙丙概要", startIndex: 1, endIndex: 2 }];
    const store = new ChartStore({ version: 2, root }, idSequence());

    store.execute({ type: "move-nodes", ids: ["second-group", "third-group"], parentId: "first-group", index: 0 });
    let moved = store.getState().document.root;
    expect(moved.children[0]!.children.map((child) => child.id)).toEqual(["second-group", "third-group", "a1", "a2"]);
    expect(moved.children[0]!.summaries).toEqual([
      { id: "sum-a", text: "甲组概要", startIndex: 2, endIndex: 3 },
    ]);
    expect(moved.summaries).toBeUndefined();
    expect(() => serializeNewMindMarkdown(store.getState().document)).not.toThrow();

    store.undo();
    store.execute({ type: "move-node-to-floating", id: "second-group", x: 20, y: 30 });
    moved = store.getState().document.sheets![0]!.root;
    expect(moved.summaries).toEqual([{ id: "sum-root", text: "乙丙概要", startIndex: 1, endIndex: 1 }]);
    expect(moved.children.map((child) => child.id)).toEqual(["first-group", "third-group"]);
    expect(store.getState().document.sheets![0]!.floating![0]!.id).toBe("second-group");
    expect(() => serializeNewMindMarkdown(store.getState().document)).not.toThrow();

    store.undo();
    store.execute({ type: "move-nodes-to-floating", ids: ["second-group", "third-group"], x: 40, y: 50 });
    const floatingSheet = store.getState().document.sheets![0]!;
    expect(floatingSheet.root.children.map((child) => child.id)).toEqual(["first-group"]);
    expect(floatingSheet.root.summaries).toBeUndefined();
    expect(floatingSheet.floating!.map((child) => child.id)).toEqual(["second-group", "third-group"]);
    expect(() => serializeNewMindMarkdown(store.getState().document)).not.toThrow();
  });

  it("keeps a summary valid when Backspace promotes a deleted topic's children", () => {
    const root = createNode("中心", "root");
    const group = createNode("分支", "group");
    const removed = createNode("被提升的父主题", "promoted-parent");
    removed.children.push(createNode("提升的子主题", "promoted-child"));
    group.children.push(removed, createNode("留下的甲", "keep-a"), createNode("留下的乙", "keep-b"));
    group.summaries = [{ id: "sum-group", text: "整组概要", startIndex: 0, endIndex: 2 }];
    root.children.push(group);
    const store = new ChartStore({ version: 2, root }, idSequence());

    store.execute({ type: "select", id: "promoted-parent" });
    store.execute({ type: "delete-single" });
    const after = store.getState().document.root.children[0]!;
    expect(after.children.map((child) => child.id)).toEqual(["promoted-child", "keep-a", "keep-b"]);
    expect(after.summaries).toEqual([{ id: "sum-group", text: "整组概要", startIndex: 1, endIndex: 2 }]);
    expect(() => serializeNewMindMarkdown(store.getState().document)).not.toThrow();
  });
});
