import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseNewMindMarkdown } from "../src/model/file-format";
import { activeSheet, type NewMindDocument } from "../src/model/document";
import { buildDragPreview } from "../src/model/drag-preview";

function referenceDocument(): NewMindDocument {
  const markdown = readFileSync(new URL("../docs/examples/classic-dark.newmind.md", import.meta.url), "utf8");
  return parseNewMindMarkdown(markdown);
}

const ids = (document: NewMindDocument): string[] => document.root.children.map((child) => child.id);

describe("buildDragPreview", () => {
  it("同父插入保持顺序，并保留被拖主题的子树", () => {
    const document = referenceDocument();
    const preview = buildDragPreview(document, ["topic-3"], {
      kind: "sibling",
      anchorId: "topic-1",
      side: "before",
    });
    expect(ids(preview)).toEqual(["topic-3", "topic-1", "topic-2", "topic-4"]);
    expect(preview.root.children[0]!.children.map((child) => child.id)).toEqual(["topic-3-1"]);
    // 原文档不受影响
    expect(ids(document)).toEqual(["topic-1", "topic-2", "topic-3", "topic-4"]);
  });

  it("按序插入到父级指定位置", () => {
    const preview = buildDragPreview(referenceDocument(), ["topic-3"], {
      kind: "child",
      parentId: "root",
      index: 1,
    });
    expect(ids(preview)).toEqual(["topic-1", "topic-3", "topic-2", "topic-4"]);
  });

  it("跨父级拖动时从原父级摘除", () => {
    const preview = buildDragPreview(referenceDocument(), ["topic-1-1"], {
      kind: "child",
      parentId: "topic-2",
      index: 0,
    });
    expect(preview.root.children[0]!.children.map((child) => child.id)).toEqual([]);
    expect(preview.root.children[1]!.children.map((child) => child.id)).toEqual(["topic-1-1", "topic-2-1"]);
  });

  it("落到空白处变成浮动主题并带上坐标", () => {
    const preview = buildDragPreview(referenceDocument(), ["topic-3"], {
      kind: "floating",
      x: 400,
      y: 300,
    });
    expect(ids(preview)).toEqual(["topic-1", "topic-2", "topic-4"]);
    const floating = activeSheet(preview).floating ?? [];
    expect(floating.map((node) => node.id)).toEqual(["topic-3"]);
    expect(floating[0]!.position).toEqual({ x: 400, y: 300 });
  });
});
