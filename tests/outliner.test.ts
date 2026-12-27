import { describe, expect, it } from "vitest";
import { ChartStore } from "../src/model/chart-store";
import { createNode, type NewMindDocument } from "../src/model/document";
import {
  indentTopic,
  moveOutlineTopic,
  outlineDropTarget,
  outlineRows,
  outdentTopic,
  pitchFrames,
  searchOutlineRows,
} from "../src/model/outliner";

function fixture(): NewMindDocument {
  const root = createNode("中心", "root");
  const first = createNode("一", "first");
  first.children.push(createNode("一甲", "first-child"));
  root.children.push(first, createNode("二", "second"));
  return { version: 2, root };
}

describe("outliner", () => {
  it("lists topics depth first with parent and index metadata", () => {
    const rows = outlineRows(fixture());
    expect(rows.map((row) => row.id)).toEqual(["root", "first", "first-child", "second"]);
    expect(rows[2]).toMatchObject({ depth: 2, parentId: "first", index: 0 });
    expect(rows[3]).toMatchObject({ depth: 1, parentId: "root", index: 1 });
  });

  it("indents a topic under its previous sibling and outdents it back", () => {
    const store = new ChartStore(fixture(), () => "new");
    expect(indentTopic(store, "second")).toBe(true);
    expect(store.getState().document.root.children.map((node) => node.id)).toEqual(["first"]);
    expect(store.getState().document.root.children[0]!.children.map((node) => node.id)).toEqual([
      "first-child",
      "second",
    ]);

    expect(outdentTopic(store, "second")).toBe(true);
    expect(store.getState().document.root.children.map((node) => node.id)).toEqual(["first", "second"]);
    expect(store.getState().document.root.children[0]!.children.map((node) => node.id)).toEqual(["first-child"]);
  });

  it("does not indent the first sibling or outdent the root", () => {
    const store = new ChartStore(fixture(), () => "new");
    expect(indentTopic(store, "first")).toBe(false);
    expect(outdentTopic(store, "root")).toBe(false);
    expect(store.canUndo).toBe(false);
  });

  it("builds pitch frames in depth-first order with a breadcrumb path", () => {
    const frames = pitchFrames(fixture());
    expect(frames.map((frame) => frame.id)).toEqual(["root", "first", "first-child", "second"]);
    expect(frames[2]).toMatchObject({ depth: 2, childCount: 0, path: ["中心", "一", "一甲"] });
  });

  it("respects collapsed topics by default and can list the full tree for search/drag", () => {
    const document = fixture();
    document.root.children[0]!.collapsed = true;
    expect(outlineRows(document).map((row) => row.id)).toEqual(["root", "first", "second"]);
    expect(outlineRows(document, { respectCollapsed: false }).map((row) => row.id)).toEqual([
      "root",
      "first",
      "first-child",
      "second",
    ]);
  });

  it("searches topics case-insensitively and keeps ancestors for context", () => {
    const document = fixture();
    document.root.children[0]!.children[0]!.text = "Alpha Topic";
    const rows = outlineRows(document, { respectCollapsed: false });
    const result = searchOutlineRows(rows, "alpha");
    expect(result.matchIds).toEqual(["first-child"]);
    expect(result.rows.map((row) => row.id)).toEqual(["root", "first", "first-child"]);
    expect(searchOutlineRows(rows, "   ").rows).toHaveLength(4);
    expect(searchOutlineRows(rows, "不存在").matchIds).toEqual([]);
  });

  it("computes drop targets for before/after/child and rejects invalid drops", () => {
    const rows = outlineRows(fixture(), { respectCollapsed: false });
    expect(outlineDropTarget(rows, "first-child", "second", "before")).toEqual({ parentId: "root", index: 1 });
    expect(outlineDropTarget(rows, "first-child", "second", "after")).toEqual({ parentId: "root", index: 2 });
    expect(outlineDropTarget(rows, "second", "first", "child")).toEqual({ parentId: "first", index: 1 });
    expect(outlineDropTarget(rows, "first", "second", "child")).toEqual({ parentId: "second", index: 0 });
    expect(outlineDropTarget(rows, "root", "first", "before")).toBeNull();
    expect(outlineDropTarget(rows, "second", "root", "before")).toBeNull();
    expect(outlineDropTarget(rows, "first", "first-child", "child")).toBeNull();
    expect(outlineDropTarget(rows, "first-child", "first", "child")).toBeNull();
    expect(outlineDropTarget(rows, "first", "second", "before")).toBeNull();
    expect(outlineDropTarget(rows, "second", "second", "child")).toBeNull();
  });

  it("moves a topic up/down among siblings and stops at the edges", () => {
    const store = new ChartStore(fixture(), () => "new");
    expect(moveOutlineTopic(store, "second", -1)).toBe(true);
    expect(store.getState().document.root.children.map((node) => node.id)).toEqual(["second", "first"]);
    expect(moveOutlineTopic(store, "second", 1)).toBe(true);
    expect(store.getState().document.root.children.map((node) => node.id)).toEqual(["first", "second"]);
    expect(moveOutlineTopic(store, "first", -1)).toBe(false);
    expect(moveOutlineTopic(store, "second", 1)).toBe(false);
    expect(moveOutlineTopic(store, "root", 1)).toBe(false);
    expect(moveOutlineTopic(store, "first-child", 1)).toBe(false);
  });
});
