import type { ChartScene, SceneBadge } from "./scene";

export type Viewport = {
  scale: number;
  x: number;
  y: number;
};

const SVG_NS = "http://www.w3.org/2000/svg";

function element<K extends keyof SVGElementTagNameMap>(tag: K): SVGElementTagNameMap[K] {
  return document.createElementNS(SVG_NS, tag);
}

function setAttributes(target: Element, attributes: Record<string, string | number>): void {
  for (const [name, value] of Object.entries(attributes)) {
    target.setAttribute(name, String(value));
  }
}

function appendBadge(group: SVGGElement, badge: SceneBadge): void {
  const isNote = badge.kind === "note";
  const hit = element("circle");
  setAttributes(hit, { cx: badge.cx, cy: badge.cy, r: badge.r + 6, fill: "transparent" });
  hit.setAttribute(isNote ? "data-note-id" : "data-collapse-id", badge.id.split(":")[0] ?? "");
  hit.setAttribute("class", "newmind-badge-hit");
  group.appendChild(hit);

  const circle = element("circle");
  setAttributes(circle, {
    cx: badge.cx,
    cy: badge.cy,
    r: badge.r,
    fill: badge.fill,
    "pointer-events": "none",
  });
  if (badge.stroke) {
    circle.setAttribute("stroke", badge.stroke);
    circle.setAttribute("stroke-width", "2");
  }
  group.appendChild(circle);

  if (isNote) {
    const glyph = element("path");
    setAttributes(glyph, {
      d: `M ${badge.cx - 4} ${badge.cy - 2.5} H ${badge.cx + 4} M ${badge.cx - 4} ${badge.cy + 1.5} H ${badge.cx + 1}`,
      stroke: "#1A1A1A",
      "stroke-width": 1.6,
      "stroke-linecap": "round",
      fill: "none",
      "pointer-events": "none",
    });
    group.appendChild(glyph);
    return;
  }

  if (badge.label) {
    const label = element("text");
    setAttributes(label, {
      x: badge.cx,
      y: badge.cy + 0.5,
      "text-anchor": "middle",
      "dominant-baseline": "central",
      "font-size": 12,
      "font-weight": 700,
      fill: badge.stroke ?? "#FFFFFF",
      "pointer-events": "none",
    });
    label.textContent = badge.label;
    group.appendChild(label);
  }
}

/**
 * Paints a scene into an SVG element. Deliberately free of Obsidian imports so
 * the same code can run in tests and browser previews.
 */
export function paintScene(svg: SVGSVGElement, scene: ChartScene, viewport: Viewport): void {
  const group = element("g");
  group.setAttribute(
    "transform",
    `translate(${viewport.x} ${viewport.y}) scale(${viewport.scale})`,
  );

  for (const path of scene.paths) {
    const element_ = element("path");
    setAttributes(element_, {
      d: path.d,
      fill: "none",
      stroke: path.stroke,
      "stroke-width": path.strokeWidth,
      "stroke-linecap": "butt",
    });
    group.appendChild(element_);
  }

  for (const box of scene.boxes) {
    const rect = element("rect");
    setAttributes(rect, {
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
      rx: box.rx,
      fill: box.fill,
    });
    rect.setAttribute("data-node-id", box.id.slice(0, -":box".length));
    rect.setAttribute("class", "newmind-node");
    group.appendChild(rect);
  }

  for (const outline of scene.outlines) {
    const rect = element("rect");
    setAttributes(rect, {
      x: outline.x,
      y: outline.y,
      width: outline.width,
      height: outline.height,
      rx: outline.rx,
      fill: "none",
      stroke: outline.stroke,
      "stroke-width": outline.strokeWidth,
      opacity: outline.opacity,
      "pointer-events": "none",
    });
    group.appendChild(rect);
  }

  for (const text of scene.texts) {
    const node = element("text");
    setAttributes(node, {
      x: text.x,
      y: text.y,
      "text-anchor": text.anchor,
      "dominant-baseline": "central",
      "font-family": text.fontFamily,
      "font-size": text.fontSize,
      "font-weight": text.fontWeight,
      fill: text.fill,
      "pointer-events": "none",
    });
    node.setAttribute("xml:space", "preserve");
    node.textContent = text.text;
    group.appendChild(node);
  }

  for (const badge of scene.badges) appendBadge(group, badge);

  svg.replaceChildren(group);
}
