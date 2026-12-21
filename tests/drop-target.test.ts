import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseNewMindMarkdown } from "../src/model/file-format";
import type { NewMindDocument } from "../src/model/document";
import { layoutChart, type ChartLayout, type MeasureText } from "../src/layout/layout-chart";
import { dropTargetKey, resolveDropTarget, type DropTarget } from "../src/layout/drop-target";

const measure: MeasureText = (text, style) => {
  let width = 0;
  for (const char of text) width += /[\u2E80-\uFFFF]/.test(char) ? style.fontSize : style.fontSize * 0.6;
  return width;
};

function referenceDocument(): NewMindDocument {
  const markdown = readFileSync(new URL("../docs/examples/classic-dark.newmind.md", import.meta.url), "utf8");
  return parseNewMindMarkdown(markdown);
}

function mindmapDocument(): NewMindDocument {
  const root = {
    id: "root",
    text: "中心主题",
    children: [
      { id: "right", text: "右分支", children: [] },
      { id: "left", text: "左分支", children: [] },
    ],
  };
  return {
    version: 2,
    structure: "mindmap",
    root,
    activeSheetId: "sheet",
    sheets: [{ id: "sheet", title: "Sheet 1", root, structure: "mindmap", floating: [], relationships: [] }],
  } as NewMindDocument;
}

describe("resolveDropTarget", () => {
  const document = referenceDocument();
  const layout: ChartLayout = layoutChart(document, measure);
  const resolve = (x: number, y: number, excludedIds?: Set<string>): DropTarget =>
    resolveDropTarget({
      layout,
      document,
      point: { x, y },
      ...(excludedIds ? { excludedIds } : {}),
    });

  it("拖到主题块上半插到它前面，下半插到它后面", () => {
    const topic = layout.nodeById.get("topic-2")!;
    expect(resolve(topic.centerX, topic.y + 8)).toEqual({
      kind: "sibling",
      anchorId: "topic-2",
      side: "before",
    });
    expect(resolve(topic.centerX, topic.y + topic.height - 8)).toEqual({
      kind: "sibling",
      anchorId: "topic-2",
      side: "after",
    });
  });

  it("正好落在垂直中线上时按「前面」处理", () => {
    const topic = layout.nodeById.get("topic-2")!;
    expect(resolve(topic.centerX, topic.centerY)).toMatchObject({ side: "before" });
  });

  it("拖到主题右侧通道里成为它的子级，按纵向位置决定插入序号", () => {
    const parent = layout.nodeById.get("topic-1")!;
    const child = layout.nodeById.get("topic-1-1")!;
    const between = (parent.x + parent.width + child.x) / 2;
    expect(resolve(between, child.y + 4)).toEqual({ kind: "child", parentId: "topic-1", index: 0 });
    expect(resolve(between, child.y + child.height - 4)).toEqual({
      kind: "child",
      parentId: "topic-1",
      index: 1,
    });
  });

  it("拖到根主题上半是首个子级，下半是最后一个子级", () => {
    const root = layout.nodeById.get("root")!;
    expect(resolve(root.centerX, root.y + 10)).toEqual({ kind: "child", parentId: "root", index: 0 });
    expect(resolve(root.centerX, root.y + root.height - 10)).toEqual({
      kind: "child",
      parentId: "root",
      index: 4,
    });
  });

  it("拖到远处空白处生成浮动主题", () => {
    expect(resolve(2400, 900)).toEqual({ kind: "floating", x: 2400, y: 900 });
  });

  it("被拖拽的子树不参与落点判定", () => {
    // 拖走 topic-1 后，它的孩子 topic-1-1 不该再被当成落点。
    const child = layout.nodeById.get("topic-1-1")!;
    const excluded = new Set(["topic-1", "topic-1-1"]);
    const target = resolve(child.centerX, child.centerY, excluded);
    expect(JSON.stringify(target)).not.toContain("topic-1");
  });

  it("落点 key 只在语义变化时改变，避免每像素重排", () => {
    const topic = layout.nodeById.get("topic-2")!;
    expect(dropTargetKey(resolve(topic.centerX, topic.y + 4))).toBe(
      dropTargetKey(resolve(topic.centerX, topic.y + 6)),
    );
    expect(dropTargetKey(resolve(topic.centerX, topic.y + 4))).not.toBe(
      dropTargetKey(resolve(topic.centerX, topic.y + topic.height - 4)),
    );
  });

  it("思维导图的左分支右侧不开口：只能往中心主题方向落子级", () => {
    const mindmap = mindmapDocument();
    const mindmapLayout = layoutChart(mindmap, measure);
    const left = mindmapLayout.nodeById.get("left")!;
    const right = mindmapLayout.nodeById.get("right")!;
    const toTarget = (x: number, y: number): DropTarget =>
      resolveDropTarget({
        layout: mindmapLayout,
        document: mindmap,
        point: { x, y },
        structure: mindmapLayout.structure,
      });
    // 左分支的右侧（背向中心主题）应当落空，而不是变成左分支的子级。
    const backSide = toTarget(left.x + left.width + 20, left.centerY);
    expect(backSide.kind === "child" && backSide.parentId === "left").toBe(false);
    // 右分支左侧（同样背向中心主题）也不该开口。
    const rightBack = toTarget(right.x - 20, right.centerY);
    expect(rightBack.kind === "child" && rightBack.parentId === "right").toBe(false);
    // 朝向中心主题的一侧仍然可以落子级。
    const towardRoot = toTarget(right.x + right.width + 20, right.centerY);
    expect(towardRoot).toMatchObject({ kind: "child", parentId: "right" });
  });
});
