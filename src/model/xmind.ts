import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import {
  activeSheet,
  createNodeId,
  type Boundary,
  type NewMindDocument,
  type NewMindNode,
  type NewMindSheet,
  type Relationship,
  type StructureType,
  type TopicSummary,
} from "./document";

export type XMindResource = { src: string; bytes: Uint8Array };
export type XMindImportResult = {
  document: NewMindDocument;
  warnings: string[];
  resources: XMindResource[];
};
export type XMindExportOptions = {
  loadResource?: (src: string) => Uint8Array | undefined | Promise<Uint8Array | undefined>;
  appVersion?: string;
};

type Json = Record<string, unknown>;

const STRUCTURE_TO_XMIND: Record<StructureType, string> = {
  "logic-right": "org.xmind.ui.logic.right",
  "logic-left": "org.xmind.ui.logic.left",
  mindmap: "org.xmind.ui.map.clockwise",
  "org-down": "org.xmind.ui.org.down",
};

function asRecord(value: unknown): Json | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function textOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function stripHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function hashName(bytes: Uint8Array, extension: string): string {
  let hash = 2166136261;
  for (const byte of bytes) {
    hash ^= byte;
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return `${hash.toString(16).padStart(8, "0")}${bytes.length.toString(16)}${extension}`;
}

function extensionOf(src: string): string {
  const match = /\.([a-z0-9]+)(?:[?#].*)?$/i.exec(src);
  return match ? `.${match[1]!.toLowerCase()}` : "";
}

function summaryRange(summary: TopicSummary): string {
  return `(${summary.startIndex},${summary.endIndex})`;
}

async function exportTopic(
  node: NewMindNode,
  ids: Map<string, string>,
  resources: Map<string, Uint8Array>,
  warnings: string[],
  exported: Map<string, Json>,
  loadResource?: XMindExportOptions["loadResource"],
  isRoot = false,
): Promise<Json> {
  const id = ids.get(node.id) ?? crypto.randomUUID();
  ids.set(node.id, id);
  const topic: Json = { id, ...(isRoot ? { class: "topic" } : {}), title: node.text };
  exported.set(node.id, topic);
  if (node.note) topic.notes = { plain: { content: node.note } };
  if (node.labels && node.labels.length > 0) topic.labels = [...node.labels];
  if (node.markers && node.markers.length > 0) {
    topic.markers = node.markers.map((markerId) => ({ markerId }));
  }
  if (node.link) topic.href = node.link;
  if (node.collapsed) topic.branch = "folded";
  if (node.image) {
    const bytes = resources.get(node.image.src) ?? (loadResource ? await loadResource(node.image.src) : undefined);
    if (bytes) {
      const extension = extensionOf(node.image.src) || ".png";
      const key = `resources/${hashName(bytes, extension)}`;
      resources.set(`xap:${key}`, bytes);
      topic.image = {
        src: `xap:${key}`,
        ...(node.image.width === undefined ? {} : { width: node.image.width }),
        ...(node.image.height === undefined ? {} : { height: node.image.height }),
      };
    } else {
      warnings.push(`图片 ${node.image.src} 未找到本地文件，导出时省略。`);
    }
  }
  if (node.attachment) warnings.push(`附件 ${node.attachment.path} 暂不支持导出到 .xmind。`);
  if (node.audio) warnings.push("音频备注暂不支持导出到 .xmind。");
  if (node.equation) warnings.push("公式暂不支持导出到 .xmind。");
  if (node.spans && node.spans.some((span) => Object.keys(span).length > 1)) {
    warnings.push(`主题「${node.text}」的富文本样式导出后变为纯文本。`);
  }
  if (node.numbering && node.numbering.pattern !== "none") {
    topic.numberingPattern = node.numbering.pattern === "alpha" ? "alphanumeric" : node.numbering.pattern;
  }

  const attached: Json[] = [];
  for (const child of node.children) {
    attached.push(await exportTopic(child, ids, resources, warnings, exported, loadResource));
  }
  const children: Json = { attached };
  if (node.callout) {
    children.callout = [await exportTopic(node.callout, ids, resources, warnings, exported, loadResource)];
  }
  if (node.summaries && node.summaries.length > 0) {
    const summaryEntries: Json[] = [];
    const summaryTopics: Json[] = [];
    for (const summary of node.summaries) {
      const entryId = crypto.randomUUID();
      const summaryId = crypto.randomUUID();
      summaryEntries.push({ id: entryId, range: summaryRange(summary), topicId: summaryId });
      summaryTopics.push({ id: summaryId, title: summary.text || "概要" });
    }
    topic.summaries = summaryEntries;
    children.summary = summaryTopics;
  }
  if (node.children.length > 0 || node.callout || node.summaries?.length) topic.children = children;
  return topic;
}

function exportRelationships(relationships: Relationship[] | undefined, ids: Map<string, string>): Json[] {
  const output: Json[] = [];
  for (const relationship of relationships ?? []) {
    const from = ids.get(relationship.fromId);
    const to = ids.get(relationship.toId);
    if (!from || !to) continue;
    output.push({
      id: relationship.id,
      end1Id: from,
      end2Id: to,
      ...(relationship.text ? { title: relationship.text } : {}),
      ...(relationship.style?.color
        ? { style: { properties: { "line-color": relationship.style.color } } }
        : {}),
    });
  }
  return output;
}

function attachBoundaries(
  sheet: NewMindSheet,
  exported: Map<string, Json>,
  warnings: string[],
): void {
  if (!sheet.boundaries || sheet.boundaries.length === 0) return;
  const parents = new Map<string, { parentId: string; index: number }>();
  const walk = (node: NewMindNode): void => {
    for (const [index, child] of node.children.entries()) {
      parents.set(child.id, { parentId: node.id, index });
      walk(child);
    }
    if (node.callout) walk(node.callout);
  };
  walk(sheet.root);
  for (const floating of sheet.floating ?? []) {
    parents.set(floating.id, { parentId: floating.id, index: 0 });
    walk(floating);
  }

  for (const boundary of sheet.boundaries) {
    const first = boundary.topicIds[0];
    if (!first) continue;
    const targets = boundary.topicIds.map((id) => parents.get(id)).filter((entry) => entry !== undefined);
    const single = boundary.topicIds.length === 1;
    const sharedParent = targets.length === boundary.topicIds.length && new Set(targets.map((entry) => entry.parentId)).size === 1;
    const attachment: Json = {
      id: boundary.id,
      range: "master",
      ...(boundary.text ? { title: boundary.text } : {}),
      ...(boundary.style?.color ? { style: { properties: { "line-color": boundary.style.color } } } : {}),
    };
    if (single) {
      const topic = exported.get(first);
      if (topic) topic.boundaries = [...(asArray(topic.boundaries) as Json[]), attachment];
      continue;
    }
    if (sharedParent) {
      const parentId = targets[0]!.parentId;
      const indices = targets.map((entry) => entry.index);
      const low = Math.min(...indices);
      const high = Math.max(...indices);
      const parent = exported.get(parentId);
      if (parent) {
        parent.boundaries = [
          ...(asArray(parent.boundaries) as Json[]),
          { ...attachment, range: `(${low},${high + 1})` },
        ];
        continue;
      }
    }
    warnings.push("外框跨越了不同父主题，导出时收窄为第一个主题。");
    const topic = exported.get(first);
    if (topic) topic.boundaries = [...(asArray(topic.boundaries) as Json[]), attachment];
  }
}

/** 把 NewMind 文档写成 XMind 26 可读的 zip。 */
export async function exportXMind(document: NewMindDocument, options: XMindExportOptions = {}): Promise<Uint8Array> {
  const warnings: string[] = [];
  const resources = new Map<string, Uint8Array>();
  const sheets: NewMindSheet[] = document.sheets ?? [
    { id: document.activeSheetId ?? "sheet_default", title: "Sheet 1", root: document.root },
  ];
  const content: Json[] = [];
  for (const sheet of sheets) {
    const ids = new Map<string, string>();
    const exported = new Map<string, Json>();
    const rootTopic = await exportTopic(
      sheet.root,
      ids,
      resources,
      warnings,
      exported,
      options.loadResource,
      true,
    );
    attachBoundaries(sheet, exported, warnings);
    const structure = sheet.structure ?? document.structure ?? "logic-right";
    const output: Json = {
      id: sheet.id,
      class: "sheet",
      title: sheet.title,
      rootTopic,
      relationships: exportRelationships(sheet.relationships, ids),
      topicPositioning: "fixed",
      topicOverlapping: "overlap",
      ...(structure !== "logic-right" || sheet.compact
        ? {
            extensions: [
              {
                provider: "org.xmind.ui.map",
                content: JSON.stringify({
                  structure: STRUCTURE_TO_XMIND[structure],
                  compact: sheet.compact === true,
                }),
              },
            ],
          }
        : {}),
    };
    if (sheet.theme?.background) output.style = { properties: { "svg:fill": sheet.theme.background } };
    content.push(output);
  }

  const activeIndex = document.activeSheetId
    ? Math.max(0, sheets.findIndex((sheet) => sheet.id === document.activeSheetId))
    : 0;
  const files: Record<string, Uint8Array> = {
    "content.json": strToU8(JSON.stringify(content)),
    "metadata.json": strToU8(
      JSON.stringify({
        creator: { name: "NewMind", version: options.appVersion ?? "0.1.0" },
        activeSheetId: sheets[activeIndex]?.id,
      }),
    ),
  };
  for (const [path, bytes] of resources) {
    if (path.startsWith("xap:")) files[path.slice(4)] = bytes;
  }
  files["manifest.json"] = strToU8(
    JSON.stringify({ "file-entries": Object.fromEntries(Object.keys(files).map((key) => [key, {}])) }),
  );
  return zipSync(files, { level: 0 });
}

function importNotes(value: unknown): { note?: string; warning?: string } {
  const notes = asRecord(value);
  if (!notes) return {};
  const plain = asRecord(notes.plain);
  if (plain && typeof plain.content === "string" && plain.content.length > 0) return { note: plain.content };
  const html = asRecord(notes.realHTML);
  if (html && typeof html.content === "string" && html.content.length > 0) {
    return { note: stripHtml(html.content), warning: "备注原为富文本，已转为纯文本。" };
  }
  return {};
}

function parseNumbering(value: unknown): NewMindNode["numbering"] {
  const pattern = textOf(value);
  if (pattern === "arabic" || pattern === "roman" || pattern === "alphanumeric") {
    return { pattern: pattern === "alphanumeric" ? "alpha" : pattern };
  }
  return undefined;
}

function importTopic(
  value: unknown,
  resources: Map<string, string>,
  warnings: string[],
  sheetBoundaries: Boundary[],
): NewMindNode | null {
  const topic = asRecord(value);
  if (!topic) return null;
  const id = textOf(topic.id) || createNodeId();
  const title = textOf(topic.title) || "主题";
  const notes = importNotes(topic.notes);
  if (notes.warning) warnings.push(notes.warning);
  const node: NewMindNode = { id, text: title, children: [] };
  if (notes.note) node.note = notes.note;
  if (Array.isArray(topic.labels)) {
    const labels = topic.labels.filter((label): label is string => typeof label === "string");
    if (labels.length > 0) node.labels = labels;
  }
  if (Array.isArray(topic.markers)) {
    const markers = topic.markers
      .map((marker) => textOf(asRecord(marker)?.markerId))
      .filter((marker) => marker.length > 0);
    if (markers.length > 0) node.markers = markers;
  }
  if (topic.branch === "folded") node.collapsed = true;
  const numbering = parseNumbering(topic.numberingPattern);
  if (numbering) node.numbering = numbering;
  if (typeof topic.href === "string" && topic.href.length > 0) {
    if (topic.href.startsWith("xap:attachments/")) {
      const mapped = resources.get(topic.href);
      const name = topic.href.split("/").pop();
      node.attachment = {
        path: mapped ?? topic.href,
        ...(name ? { name } : {}),
      };
    } else if (topic.href.startsWith("xap:")) {
      warnings.push(`链接 ${topic.href} 指向未识别的 XMind 资源，已跳过。`);
    } else {
      node.link = topic.href;
    }
  }
  const image = asRecord(topic.image);
  if (image && typeof image.src === "string") {
    const mapped = resources.get(image.src);
    if (mapped) {
      node.image = {
        src: mapped,
        ...(typeof image.width === "number" ? { width: image.width } : {}),
        ...(typeof image.height === "number" ? { height: image.height } : {}),
      };
    } else {
      warnings.push(`图片 ${image.src} 在 .xmind 中缺少资源，已跳过。`);
    }
  }

  const children = asRecord(topic.children);
  const attached = asArray(children?.attached);
  for (const child of attached) {
    const imported = importTopic(child, resources, warnings, sheetBoundaries);
    if (imported) node.children.push(imported);
  }

  const summaries = asArray(topic.summaries);
  const summaryTopics = asArray(children?.summary);
  if (summaries.length > 0 && summaryTopics.length > 0) {
    const importedSummaries: TopicSummary[] = [];
    for (const entry of summaries) {
      const record = asRecord(entry);
      if (!record) continue;
      const range = /^\((\d+),(\d+)\)$/.exec(textOf(record.range));
      if (!range) {
        warnings.push(`概要范围 ${textOf(record.range)} 无法识别，已跳过。`);
        continue;
      }
      const start = Number(range[1]);
      const end = Number(range[2]);
      const summaryTopic = summaryTopics
        .map((candidate) => asRecord(candidate))
        .find((candidate) => candidate && candidate.id === record.topicId);
      importedSummaries.push({
        id: textOf(record.id) || createNodeId(),
        text: summaryTopic ? textOf(summaryTopic.title) || "概要" : "概要",
        startIndex: Math.min(start, Math.max(0, node.children.length - 1)),
        endIndex: Math.min(end, Math.max(0, node.children.length - 1)),
      });
    }
    if (importedSummaries.length > 0) node.summaries = importedSummaries;
  }

  const callout = asArray(children?.callout)[0];
  if (callout) {
    const imported = importTopic(callout, resources, warnings, sheetBoundaries);
    if (imported) {
      const copy = { ...imported, children: [] };
      node.callout = copy;
    }
  }

  for (const boundary of asArray(topic.boundaries)) {
    const record = asRecord(boundary);
    if (!record) continue;
    const topicIds: string[] = [];
    if (record.range === "master") {
      topicIds.push(id);
    } else {
      const range = /^\((\d+),(\d+)\)$/.exec(textOf(record.range));
      if (!range) continue;
      const start = Number(range[1]);
      const end = Number(range[2]);
      for (let index = start; index <= end && index < node.children.length; index += 1) {
        topicIds.push(node.children[index]!.id);
      }
    }
    if (topicIds.length === 0) continue;
    sheetBoundaries.push({
      id: textOf(record.id) || createNodeId(),
      topicIds,
      ...(textOf(record.title) ? { text: textOf(record.title) } : {}),
      ...(typeof asRecord(record.style)?.properties === "object"
        ? { style: { color: textOf((asRecord(record.style)?.properties as Json)?.["line-color"]) || "#F2B804" } }
        : {}),
    });
  }
  return node;
}

function importTheme(sheet: Json): NewMindSheet["theme"] {
  const style = asRecord(sheet.style);
  const properties = asRecord(style?.properties);
  const background = textOf(properties?.["svg:fill"]);
  if (background) return { background };
  return undefined;
}

/** 解析 .xmind zip；resources 由调用方落盘后通过 mapResource 映射为 vault 路径。 */
export function importXMind(
  bytes: Uint8Array,
  mapResource?: (src: string, bytes: Uint8Array) => string,
): XMindImportResult {
  const warnings: string[] = [];
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes);
  } catch {
    throw new Error("不是有效的 .xmind 文件（zip 解析失败）。");
  }
  const contentBytes = entries["content.json"];
  if (!contentBytes) throw new Error("缺少 content.json，可能不是 XMind 26 文件。");
  let parsed: unknown;
  try {
    parsed = JSON.parse(strFromU8(contentBytes));
  } catch {
    throw new Error("content.json 不是有效 JSON。");
  }
  const rawSheets = Array.isArray(parsed) ? parsed : asArray(asRecord(parsed)?.sheets);
  if (rawSheets.length === 0) throw new Error("content.json 中没有画布。");

  const resources = new Map<string, string>();
  const saved: XMindResource[] = [];
  for (const [path, data] of Object.entries(entries)) {
    if (!path.startsWith("resources/") && !path.startsWith("attachments/")) continue;
    const src = `xap:${path}`;
    const mapped = mapResource ? mapResource(src, data) : src;
    resources.set(src, mapped);
    if (mapResource) saved.push({ src: mapped, bytes: data });
  }

  const sheets: NewMindSheet[] = [];
  for (const [index, rawSheet] of rawSheets.entries()) {
    const sheet = asRecord(rawSheet);
    if (!sheet) continue;
    const boundaries: Boundary[] = [];
    const root = importTopic(sheet.rootTopic, resources, warnings, boundaries);
    if (!root) continue;
    const relationships: Relationship[] = [];
    for (const raw of asArray(sheet.relationships)) {
      const record = asRecord(raw);
      if (!record) continue;
      const fromId = textOf(record.end1Id);
      const toId = textOf(record.end2Id);
      if (!fromId || !toId) continue;
      const properties = asRecord(asRecord(record.style)?.properties);
      relationships.push({
        id: textOf(record.id) || createNodeId(),
        fromId,
        toId,
        ...(textOf(record.title) ? { text: textOf(record.title) } : {}),
        ...(textOf(properties?.["line-color"])
          ? { style: { color: textOf(asRecord(record.style)?.properties) } }
          : {}),
      });
    }
    const floating: NewMindNode[] = [];
    const detached = asArray(asRecord(asRecord(sheet.rootTopic)?.children)?.detached);
    for (const raw of detached) {
      const node = importTopic(raw, resources, warnings, boundaries);
      if (!node) continue;
      const position = asRecord(asRecord(raw)?.position);
      node.position = { x: numberOr(position?.x, 0), y: numberOr(position?.y, 0) };
      floating.push(node);
    }
    const structureClass = textOf(asRecord(sheet.rootTopic)?.structureClass);
    const structure =
      structureClass === "org.xmind.ui.logic.left"
        ? "logic-left"
        : structureClass === "org.xmind.ui.map.clockwise"
          ? "mindmap"
          : structureClass === "org.xmind.ui.org.down"
            ? "org-down"
            : undefined;
    const theme = importTheme(sheet);
    sheets.push({
      id: textOf(sheet.id) || `sheet_${index + 1}`,
      title: textOf(sheet.title) || `Sheet ${index + 1}`,
      root,
      ...(relationships.length > 0 ? { relationships } : {}),
      ...(boundaries.length > 0 ? { boundaries } : {}),
      ...(floating.length > 0 ? { floating } : {}),
      ...(theme ? { theme } : {}),
      ...(structure ? { structure } : {}),
      ...(sheet.compactLayoutModeLevel ? { compact: true } : {}),
    });
  }
  if (sheets.length === 0) throw new Error("没有可导入的画布。");

  let activeSheetId = sheets[0]!.id;
  const metadataBytes = entries["metadata.json"];
  if (metadataBytes) {
    try {
      const metadata = asRecord(JSON.parse(strFromU8(metadataBytes)));
      const candidate = textOf(metadata?.activeSheetId);
      if (candidate && sheets.some((sheet) => sheet.id === candidate)) activeSheetId = candidate;
    } catch {
      warnings.push("metadata.json 无法解析，已忽略活动画布信息。");
    }
  }

  if (sheets.length === 1) {
    const sheet = sheets[0]!;
    return {
      document: {
        version: 2,
        root: sheet.root,
        ...(sheet.structure ? { structure: sheet.structure } : {}),
        ...(sheet.compact ? { compact: true } : {}),
      },
      warnings,
      resources: saved,
    };
  }
  return {
    document: {
      version: 2,
      root: sheets.find((sheet) => sheet.id === activeSheetId)!.root,
      sheets,
      activeSheetId,
    },
    warnings,
    resources: saved,
  };
}

export function xmindSheetCount(document: NewMindDocument): number {
  return document.sheets?.length ?? 1;
}

export function xmindActiveSheet(document: NewMindDocument): NewMindSheet {
  return activeSheet(document);
}
