import type { ChartScene, SceneBadge, SceneBox } from "./scene";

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

function setDataAttributes(target: Element, data: Record<string, string> | undefined): void {
  if (!data) return;
  for (const [name, value] of Object.entries(data)) target.setAttribute(name, value);
}

function appendBox(group: SVGGElement, box: SceneBox): void {
  let shape: SVGElement;
  if (box.shape === "ellipse") {
    const ellipse = element("ellipse");
    setAttributes(ellipse, {
      cx: box.x + box.width / 2,
      cy: box.y + box.height / 2,
      rx: box.width / 2,
      ry: box.height / 2,
      fill: box.fill,
      ...(box.opacity === undefined ? {} : { opacity: box.opacity }),
      ...(box.stroke !== undefined ? { stroke: box.stroke, "stroke-width": box.strokeWidth ?? 2 } : {}),
    });
    shape = ellipse;
  } else {
    const rect = element("rect");
    setAttributes(rect, {
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
      rx: box.rx,
      fill: box.fill,
      ...(box.opacity === undefined ? {} : { opacity: box.opacity }),
      ...(box.stroke !== undefined ? { stroke: box.stroke, "stroke-width": box.strokeWidth ?? 2 } : {}),
    });
    shape = rect;
  }
  if (box.dash) shape.setAttribute("stroke-dasharray", box.dash.join(" "));
  setDataAttributes(shape, box.data);
  if (box.data?.["data-boundary-id"]) shape.setAttribute("pointer-events", "all");
  if (box.isNode) {
    shape.setAttribute("data-node-id", box.id.slice(0, -":box".length));
    shape.setAttribute("class", "newmind-node");
  } else if (box.id === "drop-bar") {
    shape.setAttribute("class", "newmind-drop-pill");
  } else if (box.id.startsWith("callout:")) {
    shape.setAttribute("class", "newmind-callout");
  } else if (box.id.startsWith("summary:")) {
    shape.setAttribute("class", "newmind-summary-box");
  } else if (box.id.startsWith("boundary:")) {
    shape.setAttribute("class", "newmind-boundary-fill");
  }
  group.appendChild(shape);
}

function appendBadge(group: SVGGElement, badge: SceneBadge): void {
  const start = group.childElementCount;
  const isNote = badge.kind === "note";
  const isPlus = badge.kind === "plus";
  const isCollapse = badge.kind === "collapse";
  const hit = element("circle");
  setAttributes(hit, { cx: badge.cx, cy: badge.cy, r: badge.r + 6, fill: "transparent" });
  if (isNote) hit.setAttribute("data-note-id", badge.id.split(":")[0] ?? "");
  if (isCollapse) hit.setAttribute("data-collapse-id", badge.id.split(":")[0] ?? "");
  if (isPlus) {
    hit.setAttribute("data-plus-id", badge.id.split(":")[0] ?? "");
    hit.setAttribute("data-plus-kind", badge.id.endsWith(":plus-child") ? "child" : "sibling");
  }
  if (badge.kind === "link" && badge.href) hit.setAttribute("data-link-url", badge.href);
  if (badge.kind === "attachment") hit.setAttribute("data-attachment-id", badge.id.split(":")[0] ?? "");
  if (badge.kind === "audio") hit.setAttribute("data-audio-id", badge.id.split(":")[0] ?? "");
  hit.setAttribute(
    "class",
    isNote || isCollapse || isPlus || badge.kind === "link" || badge.kind === "attachment" || badge.kind === "audio"
      ? "newmind-badge-hit"
      : "newmind-marker",
  );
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
    applyBadgeOpacity(group, start, badge);
    return;
  }

  if (badge.label) {
    const label = element("text");
    setAttributes(label, {
      x: badge.cx,
      y: badge.cy + 0.5,
      "text-anchor": "middle",
      "dominant-baseline": "central",
      "font-size": badge.kind === "marker" ? 10 : isPlus ? 15 : 12,
      "font-weight": 700,
      fill: badge.stroke ?? "#FFFFFF",
      "pointer-events": "none",
    });
    label.textContent = badge.label;
    group.appendChild(label);
  }
  applyBadgeOpacity(group, start, badge);
}

function applyBadgeOpacity(group: SVGGElement, start: number, badge: SceneBadge): void {
  if (badge.opacity === undefined) return;
  for (let index = start; index < group.childElementCount; index += 1) {
    group.children[index]?.setAttribute("opacity", String(badge.opacity));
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

  for (const underlay of scene.underlays ?? []) appendBox(group, underlay);

  for (const path of scene.paths) {
    const element_ = element("path");
    setAttributes(element_, {
      d: path.d,
      fill: "none",
      stroke: path.stroke,
      "stroke-width": path.strokeWidth,
      "stroke-linecap": "butt",
      ...(path.opacity === undefined ? {} : { opacity: path.opacity }),
    });
    if (path.dash) element_.setAttribute("stroke-dasharray", path.dash.join(" "));
    setDataAttributes(element_, path.data);
    if (path.id.endsWith(":drop-line") || path.id === "drop-stub") {
      element_.setAttribute("class", "newmind-drop-line");
      element_.setAttribute("stroke-linecap", "round");
    }
    if (path.id.startsWith("relationship:") && !path.id.endsWith(":halo")) {
      const relationshipId = path.id.slice("relationship:".length).split(":")[0] ?? "";
      element_.setAttribute("data-relationship-id", relationshipId);
      element_.setAttribute("class", path.id.endsWith(":hit") ? "newmind-relationship-hit" : "newmind-relationship");
      element_.setAttribute("pointer-events", "stroke");
      if (!path.id.endsWith(":hit")) element_.setAttribute("stroke-linecap", "round");
    }
    if (path.id.endsWith(":halo")) element_.setAttribute("pointer-events", "none");
    group.appendChild(element_);
  }

  for (const box of scene.boxes) {
    appendBox(group, box);
  }

  for (const highlight of scene.highlights) {
    const rect = element("rect");
    setAttributes(rect, {
      x: highlight.x,
      y: highlight.y,
      width: highlight.width,
      height: highlight.height,
      rx: highlight.rx,
      fill: highlight.fill,
      "pointer-events": "none",
      class: "newmind-text-highlight",
      ...(highlight.opacity === undefined ? {} : { opacity: highlight.opacity }),
    });
    group.appendChild(rect);
  }

  for (const image of scene.images) {
    const node = element("image");
    setAttributes(node, {
      x: image.x,
      y: image.y,
      width: image.width,
      height: image.height,
      href: image.href,
      preserveAspectRatio: "xMidYMid slice",
      "pointer-events": "none",
      ...(image.opacity === undefined ? {} : { opacity: image.opacity }),
    });
    group.appendChild(node);
  }

  for (const outline of scene.outlines) {
    let shape: SVGElement;
    if (outline.shape === "ellipse") {
      const ellipse = element("ellipse");
      setAttributes(ellipse, {
        cx: outline.x + outline.width / 2,
        cy: outline.y + outline.height / 2,
        rx: outline.width / 2,
        ry: outline.height / 2,
        fill: outline.fill ?? "none",
        stroke: outline.stroke,
        "stroke-width": outline.strokeWidth,
        opacity: outline.opacity,
        "pointer-events": "none",
      });
      shape = ellipse;
    } else {
      const rect = element("rect");
      setAttributes(rect, {
        x: outline.x,
        y: outline.y,
        width: outline.width,
        height: outline.height,
        rx: outline.rx,
        fill: outline.fill ?? "none",
        stroke: outline.stroke,
        "stroke-width": outline.strokeWidth,
        opacity: outline.opacity,
        "pointer-events": "none",
      });
      shape = rect;
    }
    if (outline.dash) shape.setAttribute("stroke-dasharray", outline.dash.join(" "));
    setDataAttributes(shape, outline.data);
    if (outline.data?.["data-boundary-id"]) {
      shape.setAttribute("pointer-events", "stroke");
      shape.setAttribute(
        "class",
        outline.id.endsWith(":halo") ? "newmind-boundary-halo" : "newmind-boundary",
      );
    }
    if (outline.id.endsWith(":drop")) shape.setAttribute("class", "newmind-drop-target");
    if (outline.id.endsWith(":drop-slot")) shape.setAttribute("class", "newmind-drop-slot");
    if (outline.id.startsWith("drop-frame")) {
      shape.setAttribute("class", `newmind-drop-frame newmind-${outline.id}`);
    }
    group.appendChild(shape);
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
      ...(text.opacity === undefined ? {} : { opacity: text.opacity }),
    });
    node.setAttribute("xml:space", "preserve");
    setDataAttributes(node, text.data);
    const runs = text.runs;
    if (runs && runs.length > 0) {
      for (const run of runs) {
        const tspan = element("tspan");
        if (run.fontWeight !== undefined) tspan.setAttribute("font-weight", String(run.fontWeight));
        else if (run.bold) tspan.setAttribute("font-weight", "700");
        if (run.italic) tspan.setAttribute("font-style", "italic");
        const decorations = [run.underline ? "underline" : "", run.strike ? "line-through" : ""].filter(Boolean);
        if (decorations.length > 0) tspan.setAttribute("text-decoration", decorations.join(" "));
        if (run.color) tspan.setAttribute("fill", run.color);
        if (run.fontSize !== undefined) tspan.setAttribute("font-size", String(run.fontSize));
        if (run.fontFamily !== undefined) tspan.setAttribute("font-family", run.fontFamily);
        tspan.textContent = run.text;
        node.appendChild(tspan);
      }
    } else {
      node.textContent = text.text;
    }
    group.appendChild(node);
  }

  for (const badge of scene.badges) appendBadge(group, badge);

  for (const handle of scene.handles) {
    const circle = element("circle");
    setAttributes(circle, {
      cx: handle.x,
      cy: handle.y,
      r: 6,
      fill: "#FFFFFF",
      stroke: "#2F80ED",
      "stroke-width": 2,
      "data-relationship-id": handle.relationshipId,
      "data-relationship-handle": String(handle.index),
      class: "newmind-relationship-handle",
      "pointer-events": "all",
    });
    group.appendChild(circle);
  }

  svg.replaceChildren(group);
}
