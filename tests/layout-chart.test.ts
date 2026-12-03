import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseNewMindMarkdown } from "../src/model/file-format";
import { createNode, ensureSheets, type NewMindDocument } from "../src/model/document";
import { layoutChart, type MeasureText } from "../src/layout/layout-chart";
import { paletteForTheme } from "../src/model/themes";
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
    const palette = paletteForTheme({ skeleton: "classic-dark" });
    const layout = layoutChart(referenceDocument(), measure);
    for (let index = 0; index < 4; index += 1) {
      const branch = layout.nodeById.get(`topic-${index + 1}`)!;
      const child = layout.nodeById.get(`topic-${index + 1}-1`)!;
      expect(branch.fill).toBe(palette[index]!.branch);
      expect(branch.textColor).toBe(palette[index]!.branchText);
      expect(child.fill).toBe(palette[index]!.child);
      expect(child.textColor).toBe(palette[index]!.childText);
    }
    const branchEdges = layout.edges.filter((edge) => edge.kind === "branch");
    expect(branchEdges.map((edge) => edge.color)).toEqual(palette.map((entry) => entry.branch));
    expect(layout.edges.filter((edge) => edge.kind === "stem")).toHaveLength(1);
  });

  it("repeats the four documented colors beyond the fourth branch", () => {
    const document = referenceDocument();
    document.root.children.push(createNode("第五分支", "topic-5"));
    const layout = layoutChart(document, measure);
    expect(layout.nodeById.get("topic-5")!.fill).toBe(paletteForTheme({ skeleton: "classic-dark" })[0]!.branch);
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

    const empty = layoutChart({ version: 2, root: createNode("", "root") }, measure);
    expect(empty.nodeById.get("root")).toMatchObject({ width: 340, height: 138 });
    expect(empty.bounds.width).toBe(340);
  });

  it("centers parents against their whole visible subtree", () => {
    const root = createNode("中心", "root");
    const branch = createNode("分支", "branch");
    branch.children.push(createNode("一", "a"), createNode("二", "b"), createNode("三", "c"));
    root.children.push(branch, createNode("另一分支", "other"));
    const layout = layoutChart({ version: 2, root }, measure);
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

  it("lays out left, mind map and org-down structures without overlapping the root", () => {
    const left = referenceDocument();
    left.structure = "logic-left";
    const leftLayout = layoutChart(left, measure);
    const leftRoot = leftLayout.nodeById.get("root")!;
    expect(leftLayout.nodeById.get("topic-1")!.x).toBeLessThan(leftRoot.x);

    const mindmap = referenceDocument();
    mindmap.structure = "mindmap";
    const mindmapLayout = layoutChart(mindmap, measure);
    const mindmapRoot = mindmapLayout.nodeById.get("root")!;
    const rightCount = mindmap.root.children.filter(
      (child) => mindmapLayout.nodeById.get(child.id)!.x > mindmapRoot.x,
    ).length;
    expect(rightCount).toBeGreaterThan(0);
    expect(rightCount).toBeLessThan(4);

    const org = referenceDocument();
    org.structure = "org-down";
    const orgLayout = layoutChart(org, measure);
    const orgRoot = orgLayout.nodeById.get("root")!;
    expect(orgLayout.nodeById.get("topic-1")!.y).toBeGreaterThan(orgRoot.y + orgRoot.height);
    expect(orgLayout.edges.some((edge) => edge.kind === "branch")).toBe(true);
  });

  it("compacts sibling and depth gaps when compact layout is on", () => {
    const normal = referenceDocument();
    const compact = referenceDocument();
    compact.compact = true;
    const a = layoutChart(normal, measure);
    const b = layoutChart(compact, measure);
    expect(b.bounds.width).toBeLessThan(a.bounds.width);
    expect(b.bounds.height).toBeLessThanOrEqual(a.bounds.height);
  });

  it("hides node text while the node is being edited", () => {
    const layout = layoutChart(referenceDocument(), measure);
    const scene = buildScene(layout, { selectedId: "topic-1", editingId: "topic-1" });
    expect(scene.texts.some((text) => text.id.startsWith("topic-1:line"))).toBe(false);
    expect(scene.texts.some((text) => text.id.startsWith("topic-2:line"))).toBe(true);
  });

  it("numbers children according to the parent's numbering pattern", () => {
    const document = referenceDocument();
    document.root.numbering = { pattern: "alpha" };
    const layout = layoutChart(document, measure);
    expect(layout.nodeById.get("topic-1")!.numberingPrefix).toBe("A. ");
    expect(layout.nodeById.get("topic-2")!.numberingPrefix).toBe("B. ");
    expect(layout.nodeById.get("topic-1-1")!.numberingPrefix).toBeUndefined();
    const scene = buildScene(layout, { selectedId: "root" });
    expect(scene.texts.find((text) => text.id === "topic-1:line:0")!.text).toBe("A. 分支主题");
  });

  it("renders markers, labels and todo as scene decorations", () => {
    const document = referenceDocument();
    const topic = document.root.children[0]!;
    topic.markers = ["priority-1", "task-done", "flag-red"];
    topic.labels = ["风险", "本周"];
    topic.todo = false;
    const scene = buildScene(layoutChart(document, measure), { selectedId: "topic-1" });
    const markerBadges = scene.badges.filter((badge) => badge.kind === "marker");
    expect(markerBadges.map((badge) => badge.id)).toEqual([
      "topic-1:marker:priority-1",
      "topic-1:marker:task-done",
      "topic-1:marker:flag-red",
    ]);
    expect(markerBadges[0]).toMatchObject({ fill: "#E5484D", label: "1" });
    const todo = scene.badges.find((badge) => badge.kind === "todo")!;
    expect(todo).toMatchObject({ id: "topic-1:todo", label: "", stroke: "#9A9A9A" });
    expect(scene.texts.find((text) => text.id === "topic-1:labels")!.text).toBe("#风险  #本周");
  });

  it("passes rich-text spans through to scene runs per line", () => {
    const root = createNode("中心", "root");
    const topic = createNode("第一行\n第二行", "topic");
    topic.spans = [
      { text: "第一", bold: true },
      { text: "行\n第二", color: "#FF0000" },
      { text: "行", italic: true },
    ];
    root.children.push(topic);
    const layout = layoutChart({ version: 2, root }, measure);
    const scene = buildScene(layout, { selectedId: "topic" });
    const first = scene.texts.find((text) => text.id === "topic:line:0")!;
    expect(first.runs?.map((run) => run.text)).toEqual(["第一", "行"]);

    const second = scene.texts.find((text) => text.id === "topic:line:1")!;
    expect(second.runs).toEqual([
      { text: "第二", bold: false, italic: false, underline: false, strike: false, color: "#FF0000" },
      { text: "行", bold: false, italic: true, underline: false, strike: false },
    ]);
  });

  it("lays out floating topics and renders relationships, boundaries, summaries and callouts", () => {
    const document = ensureSheets(referenceDocument());
    const sheet = document.sheets![0]!;
    sheet.relationships = [{ id: "rel-1", fromId: "topic-1", toId: "topic-2", text: "依赖" }];
    sheet.boundaries = [{ id: "bound-1", topicIds: ["topic-1", "topic-2"], text: "阶段" }];
    sheet.root.summaries = [{ id: "sum-1", text: "一组", startIndex: 0, endIndex: 1 }];
    sheet.root.children[0]!.callout = createNode("补充", "callout-1");
    const floating = createNode("浮动主题", "float-1");
    floating.position = { x: 700, y: 900 };
    sheet.floating = [floating];

    const layout = layoutChart(document, measure);
    expect(layout.nodeById.get("float-1")).toMatchObject({ x: 700, y: 900 });
    expect(layout.relationships).toEqual(sheet.relationships);
    expect(layout.boundaries).toEqual(sheet.boundaries);

    const scene = buildScene(layout, { selectedId: "root" });
    expect(scene.paths.some((path) => path.id === "relationship:rel-1")).toBe(true);
    expect(scene.texts.some((text) => text.text === "依赖")).toBe(true);
    expect(scene.outlines.some((outline) => outline.id === "boundary:bound-1")).toBe(true);
    expect(scene.boxes.some((box) => box.id === "summary:sum-1:box")).toBe(true);
    expect(scene.boxes.some((box) => box.id === "callout:callout-1:box")).toBe(true);

    sheet.relationships![0]!.controlPoints = [{ x: 10, y: 20 }, { x: 300, y: 260 }];
    const selected = buildScene(layoutChart(document, measure), {
      selectedId: null,
      selectedRelationshipId: "rel-1",
    });
    expect(selected.paths.some((path) => path.id === "relationship:rel-1:halo")).toBe(true);
    expect(selected.paths.find((path) => path.id === "relationship:rel-1")?.stroke).toBe("#2F80ED");
    expect(selected.handles.map((handle) => ({ index: handle.index, x: handle.x, y: handle.y }))).toEqual([
      { index: 0, x: 10, y: 20 },
      { index: 1, x: 300, y: 260 },
    ]);
  });

  it("grows topics for images and equations and exposes media badges", () => {
    const root = createNode("中心", "root");
    const topic = createNode("带图", "media");
    topic.image = { src: "assets/a.png" };
    topic.equation = "E=mc^2";
    topic.link = "https://example.com";
    topic.attachment = { path: "files/a.pdf" };
    topic.audio = { path: "audio/a.mp3" };
    root.children.push(topic);
    const layout = layoutChart({ version: 2, root }, measure);
    const node = layout.nodeById.get("media")!;
    expect(node.height).toBe(266);
    expect(node.contentCenterY).toBeLessThan(node.centerY);
    expect(node.image).toMatchObject({ src: "assets/a.png", width: 220, height: 140 });
    expect(node.link).toBe("https://example.com");
    expect(node.hasAttachment).toBe(true);
    expect(node.hasAudio).toBe(true);

    const scene = buildScene(layout, { selectedId: "media" });
    expect(scene.images).toHaveLength(1);
    expect(scene.images[0]).toMatchObject({ href: "assets/a.png", width: 220, height: 140 });
    expect(scene.texts.find((text) => text.id === "media:equation")!.text).toBe("E=mc^2");
    expect(scene.badges.filter((badge) => ["link", "attachment", "audio"].includes(badge.kind))).toHaveLength(3);
  });

  it("highlights multiple selected nodes and draws drop and marquee hints", () => {
    const layout = layoutChart(referenceDocument(), measure);
    const scene = buildScene(layout, {
      selectedId: "root",
      selectedIds: ["topic-1", "topic-2"],
      dropHint: { nodeId: "topic-2", mode: "child" },
      marquee: { x: 10, y: 20, width: 120, height: 80 },
      draggedId: "topic-1",
    });
    expect(scene.outlines.some((outline) => outline.id === "topic-1:selection")).toBe(true);
    expect(scene.outlines.some((outline) => outline.id === "topic-2:selection")).toBe(true);
    expect(scene.outlines.some((outline) => outline.id === "topic-2:drop")).toBe(true);
    expect(scene.outlines.find((outline) => outline.id === "topic-2:drop")?.strokeWidth).toBe(3);
    expect(scene.outlines.some((outline) => outline.id === "topic-1:drag-source")).toBe(true);
    expect(scene.boxes.find((box) => box.id === "topic-1:box")?.opacity).toBe(0.18);
    expect(scene.badges.some((badge) => badge.id === "topic-2:drop-plus")).toBe(false);
    expect(scene.paths.some((path) => path.id === "topic-2:drop-leader" && path.strokeWidth === 3)).toBe(true);
    expect(scene.boxes.find((box) => box.id === "topic-2:drop-placeholder")?.fill).toBe("#2F80ED");
    expect(scene.texts.find((text) => text.id === "topic-2:drop-placeholder-text")?.text).toBe("分支主题");
    const marquee = scene.outlines.find((outline) => outline.id === "marquee")!;
    expect(marquee).toMatchObject({ x: 10, y: 20, width: 120, height: 80, fill: "rgba(242, 184, 4, 0.08)" });
  });

  it("previews a sibling drop beside the parent instead of on top of the target", () => {
    const layout = layoutChart(referenceDocument(), measure);
    const parent = layout.nodeById.get("root")!;
    const target = layout.nodeById.get("topic-2")!;
    const scene = buildScene(layout, {
      selectedId: null,
      dropHint: { nodeId: "topic-2", mode: "before", index: 1 },
      draggedId: "topic-1",
    });
    const box = scene.boxes.find((entry) => entry.id === "root:drop-placeholder")!;
    expect(box.x).toBeGreaterThan(parent.x + parent.width);
    expect(box.x + box.width).toBeLessThanOrEqual(target.x);
    expect(box.y).toBeLessThan(target.y);
    expect(scene.paths.some((path) => path.id === "root:drop-leader")).toBe(true);
    expect(scene.paths.some((path) => path.id === "topic-2:drop-line")).toBe(false);
  });
  it("applies theme background, line width and scaled font sizes", () => {
    const document = referenceDocument();
    document.sheets = [
      {
        id: "sheet_theme",
        title: "主题画布",
        root: document.root,
        theme: { skeleton: "ocean", fontSize: 72, lineWidth: 6 },
      },
    ];
    document.activeSheetId = "sheet_theme";
    const layout = layoutChart(document, measure);
    expect(layout.background).toBe("#081A24");
    expect(layout.lineWidth).toBe(6);
    expect(layout.nodeById.get("root")!.fontSize).toBe(72);
    expect(layout.nodeById.get("topic-1")!.fill).toBe("#2EC4B6");
    expect(layout.edges.find((edge) => edge.kind === "branch")!.color).toBe("#2EC4B6");
  });

  it("expands bounds to cover summaries and callouts", () => {
    const document = referenceDocument();
    const root = document.root;
    root.summaries = [{ id: "sum", text: "概要", startIndex: 0, endIndex: 1 }];
    root.callout = { id: "call", text: "旁注", children: [] };
    const layout = layoutChart(document, measure);
    const first = layout.nodeById.get(root.children[0]!.id)!;
    const second = layout.nodeById.get(root.children[1]!.id)!;
    const childRight = Math.max(first.x + first.width, second.x + second.width);
    expect(layout.bounds.maxX).toBeGreaterThanOrEqual(childRight + 220);
    expect(layout.bounds.minY).toBeLessThan(layout.nodeById.get("root")!.y);
  });
});
