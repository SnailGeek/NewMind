import { describe, expect, it } from "vitest";
import { ChartStore } from "../src/model/chart-store";
import { createNode, type NewMindDocument } from "../src/model/document";
import { indentTopic, outlineRows, outdentTopic, pitchFrames } from "../src/model/outliner";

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
});
