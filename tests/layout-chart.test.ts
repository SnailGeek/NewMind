import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseNewMindMarkdown } from "../src/model/file-format";
import { createNode, type NewMindDocument } from "../src/model/document";
import { BRANCH_PALETTE, layoutChart, type MeasureText } from "../src/layout/layout-chart";
import { buildScene } from "../src/render/scene";

const measure: MeasureText = (text, style) => {
  let width = 0;
  for (const char of text) width += /[\u2E80-\uFFFF]/.test(char) ? style.fontSize : style.fontSize * 0.6;
  return width;
};

function referenceDocument(): NewMindDocument {
  const markdown = readFileSync(new URL("../docs/examples/classic-dark.newmind.md", import.meta.url), "utf8");
  return parseNewMindMarkdown(markdown);
}

describe("layoutChart", () => {
  it("reproduces the reference geometry for the documented example", () => {
    const layout = layoutChart(referenceDocument(), measure);
    const root = layout.nodeById.get("root")!;
    expect(root).toMatchObject({ x: 0, y: 216, width: 340, height: 138 });
    expect(root.centerY).toBe(285);

    const branches = ["topic-1", "topic-2", "topic-3", "topic-4"].map((id) => layout.nodeById.get(id)!);
    expect(branches.map((node) => node.x)).toEqual([540, 540, 540, 540]);
    expect(branches.map((node) => node.y)).toEqual([0, 160, 320, 480]);
    expect(branches.every((node) => node.width === 250 && node.height === 90)).toBe(true);
    expect(branches.map((node) => node.centerY)).toEqual([45, 205, 365, 525]);

    const children = ["topic-1-1", "topic-2-1", "topic-3-1", "topic-4-1"].map((id) =>
      layout.nodeById.get(id)!,
    );
    expect(children.map((node) => node.x)).toEqual([842, 842, 842, 842]);
    expect(children.map((node) => node.centerY)).toEqual([45, 205, 365, 525]);
    expect(children.every((node) => node.width === 156 && node.height === 64)).toBe(true);

    expect((branches[0]!.centerY + branches[3]!.centerY) / 2).toBe(root.centerY);
    expect(branches[0]!.x - (root.x + root.width)).toBe(200);
    expect(children[0]!.x - (branches[0]!.x + branches[0]!.width)).toBe(52);
    expect(branches[1]!.centerY - branches[0]!.centerY).toBe(160);
  });

  it("derives branch and child colors from the visible top-level order", () => {
    const layout = layoutChart(referenceDocument(), measure);
    for (let index = 0; index < 4; index += 1) {
      const branch = layout.nodeById.get(`topic-${index + 1}`)!;
      const child = layout.nodeById.get(`topic-${index + 1}-1`)!;
      expect(branch.fill).toBe(BRANCH_PALETTE[index]!.branch);
      expect(branch.textColor).toBe(BRANCH_PALETTE[index]!.branchText);
      expect(child.fill).toBe(BRANCH_PALETTE[index]!.child);
      expect(child.textColor).toBe(BRANCH_PALETTE[index]!.childText);
    }
    const branchEdges = layout.edges.filter((edge) => edge.kind === "branch");
    expect(branchEdges.map((edge) => edge.color)).toEqual(BRANCH_PALETTE.map((entry) => entry.branch));
    expect(layout.edges.filter((edge) => edge.kind === "stem")).toHaveLength(1);
  });

  it("repeats the four documented colors beyond the fourth branch", () => {
    const document = referenceDocument();
    document.root.children.push(createNode("第五分支", "topic-5"));
    const layout = layoutChart(document, measure);
    expect(layout.nodeById.get("topic-5")!.fill).toBe(BRANCH_PALETTE[0]!.branch);
  });

  it("hides collapsed descendants, keeps their data and reflows the tree", () => {
    const document = referenceDocument();
    const branch = document.root.children[0]!;
    branch.children.push(createNode("第二个子主题", "topic-1-2"), createNode("第三个子主题", "topic-1-3"));
    const expanded = layoutChart(document, measure);
    expect(expanded.nodeById.has("topic-1-2")).toBe(true);
    const expandedHeight = expanded.bounds.height;

    branch.collapsed = true;
    const collapsed = layoutChart(document, measure);
    expect(collapsed.nodeById.has("topic-1-1")).toBe(false);
    expect(collapsed.nodeById.has("topic-1-2")).toBe(false);
    expect(collapsed.nodeById.get("topic-1")!.collapsed).toBe(true);
    expect(branch.children).toHaveLength(3);
    expect(collapsed.bounds.height).toBeLessThan(expandedHeight);
    expect(collapsed.edges.some((edge) => edge.parentId === "topic-1")).toBe(false);
  });

  it("grows boxes for long text and manual line breaks, and keeps empty topics at minimum size", () => {
    const document = referenceDocument();
    const branch = document.root.children[0]!;
    branch.text = "一个明显更长的分支主题文本";
    branch.children[0]!.text = "第一行\n第二行";
    const layout = layoutChart(document, measure);
    expect(layout.nodeById.get("topic-1")!.width).toBeGreaterThan(250);
    expect(layout.nodeById.get("topic-1")!.height).toBe(90);
    expect(layout.nodeById.get("topic-1-1")!.height).toBe(104);

    const empty = layoutChart({ version: 1, root: createNode("", "root") }, measure);
    expect(empty.nodeById.get("root")).toMatchObject({ width: 340, height: 138 });
    expect(empty.bounds.width).toBe(340);
  });

  it("centers parents against their whole visible subtree", () => {
    const root = createNode("中心", "root");
    const branch = createNode("分支", "branch");
    branch.children.push(createNode("一", "a"), createNode("二", "b"), createNode("三", "c"));
    root.children.push(branch, createNode("另一分支", "other"));
    const layout = layoutChart({ version: 1, root }, measure);
    const children = ["a", "b", "c"].map((id) => layout.nodeById.get(id)!);
    const parent = layout.nodeById.get("branch")!;
    expect(parent.centerY).toBeCloseTo((children[0]!.centerY + children[2]!.centerY) / 2, 5);

    // Parents center on the full extent of their stacked child blocks, which only
    // equals the midpoint of child centers when every block has the same height.
    const first = children[0]!;
    const last = children[2]!;
    expect(parent.centerY).toBeCloseTo((first.y + last.y + last.height) / 2, 5);
    const other = layout.nodeById.get("other")!;
    expect(layout.nodeById.get("root")!.centerY).toBeCloseTo(
      (children[0]!.y + other.y + other.height) / 2,
      5,
    );
  });
});

describe("buildScene", () => {
  it("draws boxes, selection outline, note badges and split text lines", () => {
    const document = referenceDocument();
    document.root.children[0]!.note = "备注";
    document.root.children[0]!.text = "两行\n分支";
    const layout = layoutChart(document, measure);
    const scene = buildScene(layout, { selectedId: "topic-1" });

    expect(scene.background).toBe("#0D0D0D");
    expect(scene.boxes).toHaveLength(9);
    expect(scene.outlines).toHaveLength(1);
    expect(scene.outlines[0]).toMatchObject({ id: "topic-1:selection", stroke: "#FFFFFF", strokeWidth: 2 });
    expect(scene.badges.some((badge) => badge.id === "topic-1:note")).toBe(true);
    expect(scene.texts.filter((text) => text.id.startsWith("topic-1:line")).map((text) => text.text)).toEqual([
      "两行",
      "分支",
    ]);
  });

  it("only exposes collapse affordances for collapsed, hovered or selected parents", () => {
    const layout = layoutChart(referenceDocument(), measure);
    const resting = buildScene(layout, { selectedId: "root" });
    expect(resting.badges.filter((badge) => badge.kind === "collapse").map((badge) => badge.id)).toEqual([
      "root:collapse",
    ]);

    const document = referenceDocument();
    document.root.children[0]!.collapsed = true;
    const collapsed = buildScene(layoutChart(document, measure), { selectedId: "topic-2" });
    const badge = collapsed.badges.find((entry) => entry.id === "topic-1:collapse")!;
    expect(badge.label).toBe("+");

    const hovered = buildScene(layout, { selectedId: null, hoveredId: "topic-3" });
    expect(hovered.badges.some((entry) => entry.id === "topic-3:collapse")).toBe(true);
    expect(hovered.badges.some((entry) => entry.id === "topic-2:collapse")).toBe(false);
  });

  it("hides node text while the node is being edited", () => {
    const layout = layoutChart(referenceDocument(), measure);
    const scene = buildScene(layout, { selectedId: "topic-1", editingId: "topic-1" });
    expect(scene.texts.some((text) => text.id.startsWith("topic-1:line"))).toBe(false);
    expect(scene.texts.some((text) => text.id.startsWith("topic-2:line"))).toBe(true);
  });
});
