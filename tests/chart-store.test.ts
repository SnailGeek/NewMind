import { describe, expect, it } from "vitest";
import { ChartStore } from "../src/model/chart-store";
import { createDocument, createNode, type NewMindDocument } from "../src/model/document";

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
  return { version: 1, root };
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

  it("does not create history entries for no-op mutations or selection", () => {
    const store = new ChartStore(fixture(), idSequence());
    store.execute({ type: "select", id: "first" });
    store.execute({ type: "set-text", id: "first", text: "一" });
    store.execute({ type: "reorder", direction: -1 });
    expect(store.canUndo).toBe(false);
  });
});
