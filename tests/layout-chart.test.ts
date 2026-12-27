import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseNewMindMarkdown } from "../src/model/file-format";
import { createNode, ensureSheets, type NewMindDocument } from "../src/model/document";
import { layoutChart, type MeasureText } from "../src/layout/layout-chart";
import { paletteForTheme } from "../src/model/themes";
import { buildDocumentIndex } from "../src/layout/drop-target";
import { DROP_BLUE, draggedBounds, dropIndicator, floatingSlot } from "../src/layout/drop-geometry";
import { buildScene } from "../src/render/scene";
import { buildDragPreview } from "../src/model/drag-preview";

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
    expect(second.runs).toMatchObject([
      {
        text: "第二",
        bold: false,
        italic: false,
        underline: false,
        strike: false,
        color: "#FF0000",
        fontSize: 36,
        fontWeight: 600,
      },
      {
        text: "行",
        bold: false,
        italic: true,
        underline: false,
        strike: false,
        color: "#000000",
        fontSize: 36,
        fontWeight: 600,
      },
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

  it("highlights selected nodes while the dragged root becomes a faded ghost with live add buttons", () => {
    const document = referenceDocument();
    const layout = layoutChart(document, measure);
    const parent = layout.nodeById.get("topic-2")!;
    const slot = { x: parent.x + parent.width + 8, y: parent.y, width: 120, height: 40 };
    const draggedRect = draggedBounds(layout, ["topic-1"])!;
    const indicator = dropIndicator({
      layout,
      index: buildDocumentIndex(document),
      target: { kind: "child", parentId: "topic-2", index: 0 },
      structure: layout.structure,
      pointer: { x: parent.x + parent.width + 20, y: parent.centerY },
      draggedRect,
      floatingSlot: null,
      childSlot: slot,
      draggedIds: ["topic-1"],
    });
    const scene = buildScene(layout, {
      selectedId: "root",
      selectedIds: ["topic-1", "topic-2"],
      dropIndicator: indicator,
      marquee: { x: 10, y: 20, width: 120, height: 80 },
      draggedIds: ["topic-1"],
    });
    // 被拖的根不再叠普通选择白框；留下的其它选中项仍保留白框。
    expect(scene.outlines.some((outline) => outline.id === "topic-1:selection")).toBe(false);
    expect(scene.outlines.some((outline) => outline.id === "topic-2:selection")).toBe(true);
    // 子级落点只画胶囊与父主题连线，不再围出整座槽位框或加号。
    expect(scene.outlines.some((outline) => outline.id === "drop-frame-child")).toBe(false);
    expect(scene.badges.some((badge) => badge.id === "topic-2:plus-child")).toBe(false);
    expect(scene.boxes.find((box) => box.id === "drop-bar")).toMatchObject({
      fill: DROP_BLUE,
      x: slot.x,
      y: slot.y + slot.height / 2 - 9,
      width: 50,
      height: 18,
      rx: 9,
    });
    expect(scene.paths.find((path) => path.id === "drop-stub")).toMatchObject({
      stroke: DROP_BLUE,
      strokeWidth: 2,
    });
    expect(scene.outlines.some((outline) => outline.id === "topic-1:drag-source")).toBe(false);
    // 原位是整层降到 30% 的原色淡影，轮廓和两个加号保持全亮；跟手卡由视图层 DOM 负责。
    expect(scene.outlines.find((outline) => outline.id === "topic-1:drop-slot")).toMatchObject({
      stroke: DROP_BLUE,
      opacity: 1,
    });
    for (const kind of ["child", "sibling"] as const) {
      expect(scene.badges).toContainEqual(
        expect.objectContaining({
          id: `topic-1:plus-${kind}`,
          kind: "plus",
          fill: "#479EED",
          stroke: null,
          r: 10,
        }),
      );
    }
    for (const badge of scene.badges.filter((item) => item.kind === "plus")) {
      expect(badge.opacity).toBeUndefined();
    }
    const ghost = scene.boxes.find((box) => box.id === "topic-1:box");
    expect(ghost?.fill).toBe(layout.nodeById.get("topic-1")!.fill);
    expect(ghost?.opacity).toBe(0.3);
    for (const text of scene.texts.filter((entry) => entry.id.startsWith("topic-1:"))) {
      expect(text.opacity).toBe(0.3);
      expect(text.fill).toBe(layout.nodeById.get("topic-1")!.textColor);
    }
    const marquee = scene.outlines.find((outline) => outline.id === "marquee")!;
    expect(marquee).toMatchObject({ x: 10, y: 20, width: 120, height: 80, fill: "rgba(242, 184, 4, 0.08)" });
  });

  it("fades the whole dragged subtree at its source without fading connections or live badges of other nodes", () => {
    const document = referenceDocument();
    const layout = layoutChart(document, measure);
    const ghostIds = ["topic-1", "topic-1-1"];
    const scene = buildScene(layout, { selectedId: null, draggedIds: ["topic-1"], ghostIds });
    const faded = (opacity: number | undefined): number => opacity ?? 1;
    expect(scene.boxes.find((box) => box.id === "topic-1-1:box")?.opacity).toBe(0.3);
    expect(scene.texts.find((text) => text.id === "topic-1-1:line:0")?.opacity).toBe(0.3);
    expect(scene.paths.find((path) => path.id === "root->topic-1")?.opacity).toBe(0.3);
    expect(scene.paths.find((path) => path.id === "topic-1->topic-1-1")?.opacity).toBe(0.3);
    expect(scene.paths.find((path) => path.id === "root->topic-2")?.opacity).toBeUndefined();
    expect(scene.paths.find((path) => path.id === "topic-2->topic-2-1")?.opacity).toBeUndefined();
    expect(scene.outlines.find((outline) => outline.id === "topic-1:drop-slot")?.opacity).toBe(1);
    expect(scene.boxes.find((box) => box.id === "topic-2:box")?.opacity).toBeUndefined();
    expect(scene.texts.find((text) => text.id === "topic-2-1:line:0")?.opacity).toBeUndefined();
    expect(faded(scene.badges.find((badge) => badge.id === "topic-1:plus-child")?.opacity)).toBe(1);
    expect(faded(scene.badges.find((badge) => badge.id === "topic-1:plus-sibling")?.opacity)).toBe(1);
  });

  it("同级插入时在两棵兄弟子树之间的树缝里画 50×18 胶囊条，并从父主题连一条短线", () => {
    const document = referenceDocument();
    const layout = layoutChart(document, measure);
    const target = layout.nodeById.get("topic-3")!;
    const draggedRect = draggedBounds(layout, ["topic-1"])!;
    const pointer = { x: target.x, y: target.y };
    const indicator = dropIndicator({
      layout,
      index: buildDocumentIndex(document),
      target: { kind: "sibling", anchorId: "topic-3", side: "before" },
      structure: layout.structure,
      pointer,
      draggedRect,
      floatingSlot: floatingSlot(draggedRect, pointer, 0.5, 0.5),
      childSlot: null,
      draggedIds: ["topic-1"],
    });
    const scene = buildScene(layout, {
      selectedId: null,
      dropIndicator: indicator,
      draggedIds: ["topic-1"],
    });
    const bar = scene.boxes.find((entry) => entry.id === "drop-bar")!;
    // topic-2 子树占 y=160..250，topic-3 子树占 y=320..410：落点是两颗未移动兄弟之间的正中 285。
    expect(indicator.kind === "sibling" && indicator.bar).toMatchObject({
      x: target.x,
      y: 276,
      width: 50,
      height: 18,
      rx: 9,
    });
    expect(bar).toMatchObject({ fill: DROP_BLUE, x: target.x, y: 276, width: 50, height: 18, rx: 9 });
    const stub = scene.paths.find((path) => path.id === "drop-stub");
    expect(stub?.d).toContain("285");
    expect(scene.outlines.some((outline) => outline.id === "topic-2:drop-parent")).toBe(false);
  });

  it("拖成子主题时在子级列首端画 50×18 蓝色胶囊，并用同色曲线接回父主题", () => {
    const document = referenceDocument();
    const layout = layoutChart(document, measure);
    const parent = layout.nodeById.get("topic-2")!;
    const target = { kind: "child", parentId: "topic-2", index: 0 } as const;
    // 跑真实临时布局取槽位：topic-2 已有 topic-2-1，新插入的 topic-3 在它的上方。
    const slot = draggedBounds(layoutChart(buildDragPreview(document, ["topic-3"], target), measure), ["topic-3"])!;
    expect(slot.x).toBe(parent.x + parent.width + 52);
    const draggedRect = draggedBounds(layout, ["topic-3"])!;
    const indicator = dropIndicator({
      layout,
      index: buildDocumentIndex(document),
      target,
      structure: layout.structure,
      pointer: { x: parent.x + parent.width + 52, y: parent.centerY },
      draggedRect,
      floatingSlot: floatingSlot(draggedRect, { x: parent.x + parent.width + 52, y: parent.centerY }, 0.5, 1),
      childSlot: slot,
      draggedIds: ["topic-3"],
    });
    const startX = parent.x + parent.width;
    const startY = parent.centerY;
    const endY = slot.y + slot.height / 2;
    const control = (slot.x - startX) / 2;
    const stub = `M ${startX} ${startY} C ${startX + control} ${startY}, ${slot.x - control} ${endY}, ${slot.x} ${endY}`;
    // 胶囊贴着槽位（新子级列）的左缘、对准新子级的中心线，而不是居中或在左缘内缩一半。
    expect(indicator).toMatchObject({
      kind: "child",
      parentId: "topic-2",
      bar: { x: slot.x, y: endY - 9, width: 50, height: 18, rx: 9 },
      stub: { d: stub },
    });
    const scene = buildScene(layout, { selectedId: null, dropIndicator: indicator, draggedIds: ["topic-3"] });
    expect(scene.boxes.find((box) => box.id === "drop-bar")).toMatchObject({
      fill: DROP_BLUE,
      x: slot.x,
      y: endY - 9,
      width: 50,
      height: 18,
      rx: 9,
    });
    expect(scene.paths.find((path) => path.id === "drop-stub")).toMatchObject({
      stroke: DROP_BLUE,
      strokeWidth: 2,
      d: stub,
    });
    expect(scene.outlines.some((outline) => outline.id.startsWith("drop-"))).toBe(false);
    expect(scene.badges.some((badge) => badge.kind === "plus" && badge.id.startsWith("topic-2:"))).toBe(false);
  });

  it("左侧和向下生长的子级胶囊贴住新子级列的靠父侧边缘，并分别向左、向下连接父主题", () => {
    const leftDoc = referenceDocument();
    leftDoc.structure = "logic-left";
    const leftLayout = layoutChart(leftDoc, measure);
    const leftParent = leftLayout.nodeById.get("topic-2")!;
    const leftSlot = {
      x: leftParent.x - 52 - 156,
      y: leftParent.centerY - 32,
      width: 156,
      height: 64,
    };
    const left = dropIndicator({
      layout: leftLayout,
      index: buildDocumentIndex(leftDoc),
      target: { kind: "child", parentId: "topic-2", index: 0 },
      structure: leftLayout.structure,
      pointer: { x: leftParent.x - 30, y: leftParent.centerY },
      draggedRect: draggedBounds(leftLayout, ["topic-3"]),
      floatingSlot: null,
      childSlot: leftSlot,
      draggedIds: ["topic-3"],
    });
    // 胶囊的右缘与槽位右缘齐平，紧邻父主题；连线从父主题左边中点水平向左。
    expect(left).toMatchObject({
      kind: "child",
      bar: {
        x: leftSlot.x + leftSlot.width - 50,
        y: leftParent.centerY - 9,
        width: 50,
        height: 18,
        rx: 9,
      },
      stub: {
        d: `M ${leftParent.x} ${leftParent.centerY} C ${leftParent.x - 26} ${leftParent.centerY}, ${leftParent.x - 26} ${leftParent.centerY}, ${leftParent.x - 52} ${leftParent.centerY}`,
      },
    });

    const downDoc = referenceDocument();
    downDoc.structure = "org-down";
    const downLayout = layoutChart(downDoc, measure);
    const downParent = downLayout.nodeById.get("topic-2")!;
    const downSlot = {
      x: downParent.centerX - 78,
      y: downParent.y + downParent.height + 84,
      width: 156,
      height: 64,
    };
    const down = dropIndicator({
      layout: downLayout,
      index: buildDocumentIndex(downDoc),
      target: { kind: "child", parentId: "topic-2", index: 0 },
      structure: downLayout.structure,
      pointer: { x: downParent.centerX, y: downParent.y + downParent.height + 10 },
      draggedRect: draggedBounds(downLayout, ["topic-3"]),
      floatingSlot: null,
      childSlot: downSlot,
      draggedIds: ["topic-3"],
    });
    // 竖向胶囊的顶缘贴住新子级槽位上端；父主题底部中点的连线向下落到胶囊顶缘中点。
    const top = downSlot.y;
    const bottom = downParent.y + downParent.height;
    expect(down).toMatchObject({
      kind: "child",
      bar: { x: downParent.centerX - 9, y: top, width: 18, height: 50, rx: 9 },
      stub: {
        d: `M ${downParent.centerX} ${bottom} C ${downParent.centerX} ${bottom + 42}, ${downParent.centerX} ${top - 42}, ${downParent.centerX} ${top}`,
      },
    });
  });

  it("计算同级树缝时跳过正在拖动的兄弟，首尾按现有间距的一半预留", () => {
    const document = referenceDocument();
    const layout = layoutChart(document, measure);
    const index = buildDocumentIndex(document);
    const draggedRect = draggedBounds(layout, ["topic-3"])!;
    const indicatorFor = (anchorId: string, side: "before" | "after", draggedIds: string[]) => {
      const target = layout.nodeById.get(anchorId)!;
      return dropIndicator({
        layout,
        index,
        target: { kind: "sibling", anchorId, side },
        structure: layout.structure,
        pointer: { x: target.x, y: target.y },
        draggedRect,
        floatingSlot: null,
        childSlot: null,
        draggedIds,
      });
    };
    // 拖动 topic-3 时，它原来的位置不能当作 topic-2 的上一位邻居：上一位是 topic-1。
    const beforeTopic2 = indicatorFor("topic-2", "before", ["topic-3"]);
    expect(beforeTopic2.kind === "sibling" && beforeTopic2.bar.y).toBe(116);
    // topic-3 后面的有效邻居是 topic-4：缝隙在 topic-2 底 250 与 topic-4 顶 480 之间 = 365。
    const afterTopic2 = indicatorFor("topic-2", "after", ["topic-3"]);
    expect(afterTopic2.kind === "sibling" && afterTopic2.bar.y).toBe(356);
    // 没有可参照的邻居时按布局的标准根分支间距 70 预留一半：topic-1 底 90 + 35 = 125。
    const alone = indicatorFor("topic-1", "after", ["topic-2", "topic-3", "topic-4"]);
    expect(alone.kind === "sibling" && alone.bar.y).toBe(116);
  });

  it("空白落点只有跟手卡本身，不再画虚线框或文字提示", () => {
    const document = referenceDocument();
    const layout = layoutChart(document, measure);
    const draggedRect = draggedBounds(layout, ["topic-1"])!;
    const point = { x: 1800, y: 900 };
    const indicator = dropIndicator({
      layout,
      index: buildDocumentIndex(document),
      target: { kind: "floating", x: point.x, y: point.y },
      structure: layout.structure,
      pointer: point,
      draggedRect,
      floatingSlot: floatingSlot(draggedRect, point, 0.5, 0.5),
      childSlot: null,
      draggedIds: ["topic-1"],
    });
    expect(indicator.kind).toBe("floating");
    const scene = buildScene(layout, { selectedId: null, dropIndicator: indicator, draggedIds: ["topic-1"] });
    expect(scene.outlines.some((outline) => outline.id.startsWith("drop-"))).toBe(false);
    expect(scene.texts.some((text) => text.text.includes("浮动主题"))).toBe(false);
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
