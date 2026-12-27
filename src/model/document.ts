export const NEW_MIND_VERSION = 2 as const;
export const LEGACY_NEW_MIND_VERSION = 1 as const;

export type TextSpan = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  color?: string;
  highlight?: string;
  fontSize?: number;
  fontFamily?: string;
  fontWeight?: number | string;
};

export type TopicStyle = {
  fill?: string;
  textColor?: string;
  borderColor?: string;
  borderWidth?: number;
  shape?: "rounded" | "rect" | "ellipse";
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: number | string;
  align?: "left" | "center" | "right";
};

export type LinePattern = "solid" | "dashed" | "dotted" | "dash-dot";

export type ObjectTextStyle = {
  textColor?: string;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: number | string;
};

export type LineStyle = ObjectTextStyle & {
  color?: string;
  width?: number;
  dashed?: boolean;
  linePattern?: LinePattern;
  arrowStart?: boolean;
  arrowEnd?: boolean;
};

export type BoundaryStyle = ObjectTextStyle & {
  color?: string;
  fill?: string;
  width?: number;
  dashed?: boolean;
  linePattern?: LinePattern;
};

export type SummaryStyle = ObjectTextStyle & {
  color?: string;
  fill?: string;
  width?: number;
  dashed?: boolean;
  linePattern?: LinePattern;
};

export type NumberingPattern = "arabic" | "alpha" | "roman" | "none";

export type Numbering = {
  pattern: NumberingPattern;
  tiered?: boolean;
  startAt?: number;
};

export type TopicImage = {
  src: string;
  width?: number;
  height?: number;
};

export type TopicAttachment = {
  path: string;
  name?: string;
};

export type TopicAudio = {
  path: string;
};

export type TopicPosition = {
  x: number;
  y: number;
};

export type TopicSummary = {
  id: string;
  text: string;
  /** 覆盖本主题 children 的闭区间下标。 */
  startIndex: number;
  endIndex: number;
  style?: SummaryStyle;
};

export type NewMindNode = {
  id: string;
  text: string;
  children: NewMindNode[];
  note?: string;
  collapsed?: boolean;
  spans?: TextSpan[];
  noteSpans?: TextSpan[];
  markers?: string[];
  labels?: string[];
  link?: string;
  image?: TopicImage;
  attachment?: TopicAttachment;
  audio?: TopicAudio;
  equation?: string;
  todo?: boolean;
  numbering?: Numbering;
  style?: TopicStyle;
  /** 仅浮动主题的根节点使用；树内节点由布局决定位置。 */
  position?: TopicPosition;
  /** 概要：挂在父主题上，覆盖 children 的一段连续区间。 */
  summaries?: TopicSummary[];
  /** 标注：挂在主题旁的小卡片，不参与 children 布局。 */
  callout?: NewMindNode;
};

export type Relationship = {
  id: string;
  fromId: string;
  toId: string;
  text?: string;
  style?: LineStyle;
  /** 两个贝塞尔控制点的画布坐标；缺省时按两端自动弯曲。 */
  controlPoints?: Array<{ x: number; y: number }>;
};

export type Boundary = {
  id: string;
  topicIds: string[];
  text?: string;
  style?: BoundaryStyle;
};

export type ThemeSettings = {
  /** 内置骨架 id；文件只存引用，布局时再展开。 */
  skeleton?: string;
  background?: string;
  branchPalette?: string[];
  fontFamily?: string;
  /** 中心主题字号；其余层级按同一比例缩放。 */
  fontSize?: number;
  lineWidth?: number;
  lineTaper?: boolean;
};

export type StructureType = "logic-right" | "logic-left" | "mindmap" | "org-down";

export type NewMindSheet = {
  id: string;
  title: string;
  root: NewMindNode;
  structure?: StructureType;
  compact?: boolean;
  relationships?: Relationship[];
  boundaries?: Boundary[];
  floating?: NewMindNode[];
  theme?: ThemeSettings;
};

export type NewMindDocument = {
  version: typeof NEW_MIND_VERSION;
  /** 当前活动画布的根；有 sheets 时与活动 sheet 的 root 是同一份数据。 */
  root: NewMindNode;
  structure?: StructureType;
  compact?: boolean;
  sheets?: NewMindSheet[];
  activeSheetId?: string;
};

export type FormatErrorCode =
  | "INVALID_MARKDOWN"
  | "INVALID_JSON"
  | "INVALID_SCHEMA"
  | "UNSUPPORTED_VERSION";

export class NewMindFormatError extends Error {
  constructor(
    message: string,
    readonly code: FormatErrorCode,
    readonly path?: string,
  ) {
    super(path ? `${message}（${path}）` : message);
    this.name = "NewMindFormatError";
  }
}

export function normalizeNewlines(value: string): string {
  return value.replace(/\r\n?/g, "\n");
}

export function createNodeId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return `n_${globalThis.crypto.randomUUID()}`;
  }
  return `n_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

export function createSheetId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return `s_${globalThis.crypto.randomUUID()}`;
  }
  return `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

export function createNode(text = "", id = createNodeId()): NewMindNode {
  return { id, text, children: [] };
}

export function createDocument(rootText = "中心主题", id = createNodeId()): NewMindDocument {
  return { version: NEW_MIND_VERSION, root: createNode(rootText, id) };
}

export function activeSheet(document: NewMindDocument): NewMindSheet {
  if (document.sheets && document.sheets.length > 0) {
    return document.sheets.find((sheet) => sheet.id === document.activeSheetId) ?? document.sheets[0]!;
  }
  return {
    id: "sheet_default",
    title: "Sheet 1",
    root: document.root,
    ...(document.structure === undefined ? {} : { structure: document.structure }),
    ...(document.compact === undefined ? {} : { compact: document.compact }),
  };
}

export function activeStructure(document: NewMindDocument): StructureType {
  return activeSheet(document).structure ?? "logic-right";
}

export function activeCompact(document: NewMindDocument): boolean {
  return activeSheet(document).compact === true;
}

export function activeRoot(document: NewMindDocument): NewMindNode {
  return activeSheet(document).root;
}

/**
 * 把单 sheet 简写升级为显式 sheets 数组；已有 sheets 时原样返回。
 * 返回的 document.root 始终指向活动 sheet 的 root。
 */
export function ensureSheets(document: NewMindDocument): NewMindDocument {
  if (document.sheets) return document;
  const sheet: NewMindSheet = {
    id: "sheet_default",
    title: "Sheet 1",
    root: document.root,
    ...(document.structure === undefined ? {} : { structure: document.structure }),
    ...(document.compact === undefined ? {} : { compact: document.compact }),
  };
  return { ...document, sheets: [sheet], activeSheetId: sheet.id };
}

export function cloneDocument(document: NewMindDocument): NewMindDocument {
  const cloneNode = (node: NewMindNode): NewMindNode => {
    const clone: NewMindNode = {
      id: node.id,
      text: node.text,
      children: node.children.map(cloneNode),
    };
    if (node.note !== undefined) clone.note = node.note;
    if (node.collapsed !== undefined) clone.collapsed = node.collapsed;
    if (node.spans !== undefined) clone.spans = node.spans.map((span) => ({ ...span }));
    if (node.noteSpans !== undefined) clone.noteSpans = node.noteSpans.map((span) => ({ ...span }));
    if (node.markers !== undefined) clone.markers = [...node.markers];
    if (node.labels !== undefined) clone.labels = [...node.labels];
    if (node.link !== undefined) clone.link = node.link;
    if (node.image !== undefined) clone.image = { ...node.image };
    if (node.attachment !== undefined) clone.attachment = { ...node.attachment };
    if (node.audio !== undefined) clone.audio = { ...node.audio };
    if (node.equation !== undefined) clone.equation = node.equation;
    if (node.todo !== undefined) clone.todo = node.todo;
    if (node.numbering !== undefined) clone.numbering = { ...node.numbering };
    if (node.style !== undefined) clone.style = { ...node.style };
    if (node.position !== undefined) clone.position = { ...node.position };
    if (node.summaries !== undefined) {
      clone.summaries = node.summaries.map((summary) => ({
        ...summary,
        ...(summary.style ? { style: { ...summary.style } } : {}),
      }));
    }
    if (node.callout !== undefined) clone.callout = cloneNode(node.callout);
    return clone;
  };

  const cloneSheet = (sheet: NewMindSheet): NewMindSheet => {
    const clone: NewMindSheet = {
      id: sheet.id,
      title: sheet.title,
      root: cloneNode(sheet.root),
    };
    if (sheet.structure !== undefined) clone.structure = sheet.structure;
    if (sheet.compact !== undefined) clone.compact = sheet.compact;
    if (sheet.relationships !== undefined) {
      clone.relationships = sheet.relationships.map((relationship) => ({
        ...relationship,
        ...(relationship.style ? { style: { ...relationship.style } } : {}),
        ...(relationship.controlPoints
          ? { controlPoints: relationship.controlPoints.map((point) => ({ ...point })) }
          : {}),
      }));
    }
    if (sheet.boundaries !== undefined) {
      clone.boundaries = sheet.boundaries.map((boundary) => ({
        ...boundary,
        topicIds: [...boundary.topicIds],
        ...(boundary.style ? { style: { ...boundary.style } } : {}),
      }));
    }
    if (sheet.floating !== undefined) clone.floating = sheet.floating.map(cloneNode);
    if (sheet.theme !== undefined) {
      clone.theme = {
        ...sheet.theme,
        ...(sheet.theme.branchPalette ? { branchPalette: [...sheet.theme.branchPalette] } : {}),
      };
    }
    return clone;
  };

  if (document.sheets) {
    const sheets = document.sheets.map(cloneSheet);
    const active = sheets.find((sheet) => sheet.id === document.activeSheetId) ?? sheets[0]!;
    return {
      version: NEW_MIND_VERSION,
      root: active.root,
      sheets,
      activeSheetId: active.id,
    };
  }
  const single: NewMindDocument = { version: NEW_MIND_VERSION, root: cloneNode(document.root) };
  if (document.structure !== undefined) single.structure = document.structure;
  if (document.compact !== undefined) single.compact = document.compact;
  return single;
}

/**
 * 复制一棵子树并重新分配所有节点/概要 ID，供粘贴使用。
 * 调用方负责在插入前校验来源结构，并在插入后保证 ID 不与目标文档冲突。
 */
export function cloneSubtreeWithFreshIds(
  node: NewMindNode,
  nextId: () => string = createNodeId,
): NewMindNode {
  const clone: NewMindNode = {
    id: nextId(),
    text: node.text,
    children: node.children.map((child) => cloneSubtreeWithFreshIds(child, nextId)),
  };
  if (node.note !== undefined) clone.note = node.note;
  if (node.collapsed !== undefined) clone.collapsed = node.collapsed;
  if (node.spans !== undefined) clone.spans = node.spans.map((span) => ({ ...span }));
  if (node.noteSpans !== undefined) clone.noteSpans = node.noteSpans.map((span) => ({ ...span }));
  if (node.markers !== undefined) clone.markers = [...node.markers];
  if (node.labels !== undefined) clone.labels = [...node.labels];
  if (node.link !== undefined) clone.link = node.link;
  if (node.image !== undefined) clone.image = { ...node.image };
  if (node.attachment !== undefined) clone.attachment = { ...node.attachment };
  if (node.audio !== undefined) clone.audio = { ...node.audio };
  if (node.equation !== undefined) clone.equation = node.equation;
  if (node.todo !== undefined) clone.todo = node.todo;
  if (node.numbering !== undefined) clone.numbering = { ...node.numbering };
  if (node.style !== undefined) clone.style = { ...node.style };
  if (node.summaries !== undefined) {
    clone.summaries = node.summaries.map((summary) => ({
      ...summary,
      id: nextId(),
      ...(summary.style ? { style: { ...summary.style } } : {}),
    }));
  }
  if (node.callout !== undefined) clone.callout = cloneSubtreeWithFreshIds(node.callout, nextId);
  return clone;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assertRecord(value: unknown, path: string, label: string): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new NewMindFormatError(`${label}必须是对象`, "INVALID_SCHEMA", path);
  }
  return value;
}

function assertAllowedKeys(
  record: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  path: string,
  label: string,
): void {
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) {
      throw new NewMindFormatError(`未知${label}字段 ${key}`, "INVALID_SCHEMA", `${path}.${key}`);
    }
  }
}

function readString(
  record: Record<string, unknown>,
  key: string,
  path: string,
  label: string,
  options: { allowEmpty?: boolean } = {},
): string {
  const value = record[key];
  if (typeof value !== "string") {
    throw new NewMindFormatError(`${label}必须是字符串`, "INVALID_SCHEMA", `${path}.${key}`);
  }
  if (!options.allowEmpty && value.trim() === "") {
    throw new NewMindFormatError(`${label}不能为空`, "INVALID_SCHEMA", `${path}.${key}`);
  }
  return value;
}

function readOptionalString(
  record: Record<string, unknown>,
  key: string,
  path: string,
  label: string,
): string | undefined {
  if (!(key in record)) return undefined;
  return readString(record, key, path, label);
}

function readOptionalBoolean(
  record: Record<string, unknown>,
  key: string,
  path: string,
  label: string,
): boolean | undefined {
  if (!(key in record)) return undefined;
  if (typeof record[key] !== "boolean") {
    throw new NewMindFormatError(`${label}必须是布尔值`, "INVALID_SCHEMA", `${path}.${key}`);
  }
  return record[key];
}

function readPositiveNumber(
  record: Record<string, unknown>,
  key: string,
  path: string,
  label: string,
): number | undefined {
  if (!(key in record)) return undefined;
  const value = record[key];
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new NewMindFormatError(`${label}必须是正数`, "INVALID_SCHEMA", `${path}.${key}`);
  }
  return value;
}

function readFiniteNumber(
  record: Record<string, unknown>,
  key: string,
  path: string,
  label: string,
): number | undefined {
  if (!(key in record)) return undefined;
  const value = record[key];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new NewMindFormatError(`${label}必须是有限数字`, "INVALID_SCHEMA", `${path}.${key}`);
  }
  return value;
}

function readStringArray(
  record: Record<string, unknown>,
  key: string,
  path: string,
  label: string,
): string[] | undefined {
  if (!(key in record)) return undefined;
  const value = record[key];
  if (!Array.isArray(value)) {
    throw new NewMindFormatError(`${label}必须是数组`, "INVALID_SCHEMA", `${path}.${key}`);
  }
  const result: string[] = [];
  const seen = new Set<string>();
  value.forEach((item, index) => {
    if (typeof item !== "string" || item.trim() === "") {
      throw new NewMindFormatError(`${label}必须是非空字符串数组`, "INVALID_SCHEMA", `${path}.${key}[${index}]`);
    }
    if (seen.has(item)) {
      throw new NewMindFormatError(`${label}不能包含重复值：${item}`, "INVALID_SCHEMA", `${path}.${key}[${index}]`);
    }
    seen.add(item);
    result.push(item);
  });
  return result;
}

const SPAN_KEYS = new Set([
  "text",
  "bold",
  "italic",
  "underline",
  "strike",
  "color",
  "highlight",
  "fontSize",
  "fontFamily",
  "fontWeight",
]);

function readSpans(value: unknown, path: string, expectedText: string): TextSpan[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new NewMindFormatError("spans 必须是非空数组", "INVALID_SCHEMA", path);
  }
  let joined = "";
  return value.map((candidate, index) => {
    const itemPath = `${path}[${index}]`;
    const record = assertRecord(candidate, itemPath, "span ");
    assertAllowedKeys(record, SPAN_KEYS, itemPath, " span ");
    const text = readString(record, "text", itemPath, "span.text");
    joined += text;
    const span: TextSpan = { text };
    const bold = readOptionalBoolean(record, "bold", itemPath, "span.bold");
    if (bold !== undefined) span.bold = bold;
    const italic = readOptionalBoolean(record, "italic", itemPath, "span.italic");
    if (italic !== undefined) span.italic = italic;
    const underline = readOptionalBoolean(record, "underline", itemPath, "span.underline");
    if (underline !== undefined) span.underline = underline;
    const strike = readOptionalBoolean(record, "strike", itemPath, "span.strike");
    if (strike !== undefined) span.strike = strike;
    const color = readOptionalString(record, "color", itemPath, "span.color");
    if (color !== undefined) span.color = color;
    const highlight = readOptionalString(record, "highlight", itemPath, "span.highlight");
    if (highlight !== undefined) span.highlight = highlight;
    const fontSize = readPositiveNumber(record, "fontSize", itemPath, "span.fontSize");
    if (fontSize !== undefined) span.fontSize = fontSize;
    const fontFamily = readOptionalString(record, "fontFamily", itemPath, "span.fontFamily");
    if (fontFamily !== undefined) span.fontFamily = fontFamily;
    if ("fontWeight" in record) {
      const weight = record.fontWeight;
      if (typeof weight !== "number" && typeof weight !== "string") {
        throw new NewMindFormatError("span.fontWeight 必须是数字或字符串", "INVALID_SCHEMA", `${itemPath}.fontWeight`);
      }
      span.fontWeight = weight;
    }
    return span;
  }).map((span, index, spans) => {
    if (index === spans.length - 1 && joined !== expectedText) {
      throw new NewMindFormatError("spans 拼接结果必须与 text 完全一致", "INVALID_SCHEMA", path);
    }
    return span;
  });
}

const TOPIC_STYLE_KEYS = new Set([
  "fill",
  "textColor",
  "borderColor",
  "borderWidth",
  "shape",
  "fontFamily",
  "fontSize",
  "fontWeight",
  "align",
]);

function readTopicStyle(value: unknown, path: string): TopicStyle {
  const record = assertRecord(value, path, "style ");
  assertAllowedKeys(record, TOPIC_STYLE_KEYS, path, " style ");
  const style: TopicStyle = {};
  const fill = readOptionalString(record, "fill", path, "style.fill");
  if (fill !== undefined) style.fill = fill;
  const textColor = readOptionalString(record, "textColor", path, "style.textColor");
  if (textColor !== undefined) style.textColor = textColor;
  const borderColor = readOptionalString(record, "borderColor", path, "style.borderColor");
  if (borderColor !== undefined) style.borderColor = borderColor;
  const borderWidth = readPositiveNumber(record, "borderWidth", path, "style.borderWidth");
  if (borderWidth !== undefined) style.borderWidth = borderWidth;
  if ("shape" in record) {
    const shape = record.shape;
    if (shape !== "rounded" && shape !== "rect" && shape !== "ellipse") {
      throw new NewMindFormatError("style.shape 必须是 rounded、rect 或 ellipse", "INVALID_SCHEMA", `${path}.shape`);
    }
    style.shape = shape;
  }
  const fontFamily = readOptionalString(record, "fontFamily", path, "style.fontFamily");
  if (fontFamily !== undefined) style.fontFamily = fontFamily;
  const fontSize = readPositiveNumber(record, "fontSize", path, "style.fontSize");
  if (fontSize !== undefined) style.fontSize = fontSize;
  if ("fontWeight" in record) {
    const weight = record.fontWeight;
    if (typeof weight !== "number" && typeof weight !== "string") {
      throw new NewMindFormatError("style.fontWeight 必须是数字或字符串", "INVALID_SCHEMA", `${path}.fontWeight`);
    }
    style.fontWeight = weight;
  }
  if ("align" in record) {
    const align = record.align;
    if (align !== "left" && align !== "center" && align !== "right") {
      throw new NewMindFormatError("style.align 必须是 left、center 或 right", "INVALID_SCHEMA", `${path}.align`);
    }
    style.align = align;
  }
  return style;
}

const LINE_PATTERNS: ReadonlySet<string> = new Set(["solid", "dashed", "dotted", "dash-dot"]);

function readObjectTextStyle(
  record: Record<string, unknown>,
  style: ObjectTextStyle,
  path: string,
  label: string,
): void {
  const textColor = readOptionalString(record, "textColor", path, `${label}文字颜色`);
  if (textColor !== undefined) style.textColor = textColor;
  const fontFamily = readOptionalString(record, "fontFamily", path, `${label}字体`);
  if (fontFamily !== undefined) style.fontFamily = fontFamily;
  const fontSize = readPositiveNumber(record, "fontSize", path, `${label}字号`);
  if (fontSize !== undefined) style.fontSize = fontSize;
  if ("fontWeight" in record) {
    const weight = record.fontWeight;
    if (typeof weight !== "number" && typeof weight !== "string") {
      throw new NewMindFormatError(`${label}字重必须是数字或字符串`, "INVALID_SCHEMA", `${path}.fontWeight`);
    }
    style.fontWeight = weight;
  }
}

function readLinePattern(
  record: Record<string, unknown>,
  path: string,
  label: string,
): LinePattern | undefined {
  if (!("linePattern" in record)) return undefined;
  const value = record.linePattern;
  if (typeof value !== "string" || !LINE_PATTERNS.has(value)) {
    throw new NewMindFormatError(
      `${label} linePattern 必须是 solid、dashed、dotted 或 dash-dot`,
      "INVALID_SCHEMA",
      `${path}.linePattern`,
    );
  }
  return value as LinePattern;
}

function readLineStyle(value: unknown, path: string): LineStyle {
  const record = assertRecord(value, path, "关系线样式");
  const allowed = new Set([
    "color",
    "width",
    "dashed",
    "linePattern",
    "arrowStart",
    "arrowEnd",
    "textColor",
    "fontFamily",
    "fontSize",
    "fontWeight",
  ]);
  assertAllowedKeys(record, allowed, path, "关系线样式");
  const style: LineStyle = {};
  const color = readOptionalString(record, "color", path, "关系线颜色");
  if (color !== undefined) style.color = color;
  const width = readPositiveNumber(record, "width", path, "关系线宽度");
  if (width !== undefined) style.width = width;
  const dashed = readOptionalBoolean(record, "dashed", path, "关系线 dashed");
  if (dashed !== undefined) style.dashed = dashed;
  const linePattern = readLinePattern(record, path, "关系线");
  if (linePattern !== undefined) style.linePattern = linePattern;
  const arrowStart = readOptionalBoolean(record, "arrowStart", path, "关系线 arrowStart");
  if (arrowStart !== undefined) style.arrowStart = arrowStart;
  const arrowEnd = readOptionalBoolean(record, "arrowEnd", path, "关系线 arrowEnd");
  if (arrowEnd !== undefined) style.arrowEnd = arrowEnd;
  readObjectTextStyle(record, style, path, "关系线");
  return style;
}

function readBoundaryStyle(value: unknown, path: string): BoundaryStyle {
  const record = assertRecord(value, path, "外框样式");
  const allowed = new Set([
    "color",
    "fill",
    "width",
    "dashed",
    "linePattern",
    "textColor",
    "fontFamily",
    "fontSize",
    "fontWeight",
  ]);
  assertAllowedKeys(record, allowed, path, "外框样式");
  const style: BoundaryStyle = {};
  const color = readOptionalString(record, "color", path, "外框颜色");
  if (color !== undefined) style.color = color;
  const fill = readOptionalString(record, "fill", path, "外框填充");
  if (fill !== undefined) style.fill = fill;
  const width = readPositiveNumber(record, "width", path, "外框宽度");
  if (width !== undefined) style.width = width;
  const dashed = readOptionalBoolean(record, "dashed", path, "外框 dashed");
  if (dashed !== undefined) style.dashed = dashed;
  const linePattern = readLinePattern(record, path, "外框");
  if (linePattern !== undefined) style.linePattern = linePattern;
  readObjectTextStyle(record, style, path, "外框");
  return style;
}

function readSummaryStyle(value: unknown, path: string): SummaryStyle {
  const record = assertRecord(value, path, "概要样式");
  const allowed = new Set([
    "color",
    "fill",
    "width",
    "dashed",
    "linePattern",
    "textColor",
    "fontFamily",
    "fontSize",
    "fontWeight",
  ]);
  assertAllowedKeys(record, allowed, path, "概要样式");
  const style: SummaryStyle = {};
  const color = readOptionalString(record, "color", path, "概要线条颜色");
  if (color !== undefined) style.color = color;
  const fill = readOptionalString(record, "fill", path, "概要填充");
  if (fill !== undefined) style.fill = fill;
  const width = readPositiveNumber(record, "width", path, "概要宽度");
  if (width !== undefined) style.width = width;
  const dashed = readOptionalBoolean(record, "dashed", path, "概要 dashed");
  if (dashed !== undefined) style.dashed = dashed;
  const linePattern = readLinePattern(record, path, "概要");
  if (linePattern !== undefined) style.linePattern = linePattern;
  readObjectTextStyle(record, style, path, "概要");
  return style;
}

const NUMBERING_PATTERNS: ReadonlySet<string> = new Set(["arabic", "alpha", "roman", "none"]);

function readNumbering(value: unknown, path: string): Numbering {
  const record = assertRecord(value, path, "编号");
  assertAllowedKeys(record, new Set(["pattern", "tiered", "startAt"]), path, "编号");
  const pattern = readString(record, "pattern", path, "编号 pattern");
  if (!NUMBERING_PATTERNS.has(pattern)) {
    throw new NewMindFormatError("编号 pattern 必须是 arabic、alpha、roman 或 none", "INVALID_SCHEMA", `${path}.pattern`);
  }
  const numbering: Numbering = { pattern: pattern as NumberingPattern };
  const tiered = readOptionalBoolean(record, "tiered", path, "编号 tiered");
  if (tiered !== undefined) numbering.tiered = tiered;
  if ("startAt" in record) {
    const startAt = record.startAt;
    if (typeof startAt !== "number" || !Number.isInteger(startAt) || startAt < 1) {
      throw new NewMindFormatError("编号 startAt 必须是正整数", "INVALID_SCHEMA", `${path}.startAt`);
    }
    numbering.startAt = startAt;
  }
  return numbering;
}

function readImage(value: unknown, path: string): TopicImage {
  const record = assertRecord(value, path, "图片");
  assertAllowedKeys(record, new Set(["src", "width", "height"]), path, "图片");
  const image: TopicImage = { src: readString(record, "src", path, "图片 src") };
  const width = readPositiveNumber(record, "width", path, "图片宽度");
  if (width !== undefined) image.width = width;
  const height = readPositiveNumber(record, "height", path, "图片高度");
  if (height !== undefined) image.height = height;
  return image;
}

function readAttachment(value: unknown, path: string): TopicAttachment {
  const record = assertRecord(value, path, "附件");
  assertAllowedKeys(record, new Set(["path", "name"]), path, "附件");
  const attachment: TopicAttachment = { path: readString(record, "path", path, "附件 path") };
  const name = readOptionalString(record, "name", path, "附件 name");
  if (name !== undefined) attachment.name = name;
  return attachment;
}

function readAudio(value: unknown, path: string): TopicAudio {
  const record = assertRecord(value, path, "音频");
  assertAllowedKeys(record, new Set(["path"]), path, "音频");
  return { path: readString(record, "path", path, "音频 path") };
}

function readPosition(value: unknown, path: string): TopicPosition {
  const record = assertRecord(value, path, "position ");
  assertAllowedKeys(record, new Set(["x", "y"]), path, " position ");
  const x = readFiniteNumber(record, "x", path, "position.x");
  const y = readFiniteNumber(record, "y", path, "position.y");
  if (x === undefined || y === undefined) {
    throw new NewMindFormatError("position 必须同时包含 x 与 y", "INVALID_SCHEMA", path);
  }
  return { x, y };
}

function readSummary(candidate: unknown, path: string, ids: Set<string>, childCount: number): TopicSummary {
  const record = assertRecord(candidate, path, "概要");
  assertAllowedKeys(record, new Set(["id", "text", "startIndex", "endIndex", "style"]), path, "概要");
  const id = readString(record, "id", path, "概要 ID");
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) {
    throw new NewMindFormatError("概要 ID 缺失或格式非法", "INVALID_SCHEMA", `${path}.id`);
  }
  if (ids.has(id)) {
    throw new NewMindFormatError(`重复概要 ID：${id}`, "INVALID_SCHEMA", `${path}.id`);
  }
  ids.add(id);
  const text = readString(record, "text", path, "概要 text");
  const startIndex = readFiniteNumber(record, "startIndex", path, "概要 startIndex");
  const endIndex = readFiniteNumber(record, "endIndex", path, "概要 endIndex");
  if (
    startIndex === undefined ||
    endIndex === undefined ||
    !Number.isInteger(startIndex) ||
    !Number.isInteger(endIndex)
  ) {
    throw new NewMindFormatError("概要范围必须是整数", "INVALID_SCHEMA", path);
  }
  if (startIndex < 0 || endIndex < startIndex || endIndex >= childCount) {
    throw new NewMindFormatError("概要范围超出子主题下标", "INVALID_SCHEMA", path);
  }
  const summary: TopicSummary = { id, text, startIndex, endIndex };
  if ("style" in record) {
    const style = readSummaryStyle(record.style, `${path}.style`);
    if (Object.keys(style).length > 0) summary.style = style;
  }
  return summary;
}

const NODE_KEYS = new Set([
  "id",
  "text",
  "children",
  "note",
  "collapsed",
  "spans",
  "noteSpans",
  "markers",
  "labels",
  "link",
  "image",
  "attachment",
  "audio",
  "equation",
  "todo",
  "numbering",
  "style",
  "position",
  "summaries",
  "callout",
]);

type NodeContext = {
  ids: Set<string>;
  localIds: Set<string>;
  summaryIds: Set<string>;
  floatingRoot: boolean;
};

function readNode(candidate: unknown, path: string, context: NodeContext): NewMindNode {
  const record = assertRecord(candidate, path, "节点");
  assertAllowedKeys(record, NODE_KEYS, path, "节点");
  const id = readString(record, "id", path, "节点 ID");
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) {
    throw new NewMindFormatError("节点 ID 缺失或格式非法", "INVALID_SCHEMA", `${path}.id`);
  }
  if (context.ids.has(id)) {
    throw new NewMindFormatError(`重复节点 ID：${id}`, "INVALID_SCHEMA", `${path}.id`);
  }
  context.ids.add(id);
  context.localIds.add(id);

  const text = normalizeNewlines(readString(record, "text", path, "节点 text", { allowEmpty: true }));
  if (!Array.isArray(record.children)) {
    throw new NewMindFormatError("节点 children 必须是数组", "INVALID_SCHEMA", `${path}.children`);
  }

  const node: NewMindNode = { id, text, children: [] };
  // position 只允许出现在浮动子树的根节点上，后代按普通主题解析。
  const childContext = { ...context, floatingRoot: false };
  node.children = record.children.map((child, index) =>
    readNode(child, `${path}.children[${index}]`, childContext),
  );

  if ("summaries" in record) {
    if (!Array.isArray(record.summaries)) {
      throw new NewMindFormatError("summaries 必须是数组", "INVALID_SCHEMA", `${path}.summaries`);
    }
    const summaries = record.summaries.map((summary, index) =>
      readSummary(summary, `${path}.summaries[${index}]`, context.summaryIds, node.children.length),
    );
    if (summaries.length > 0) node.summaries = summaries;
  }
  if ("callout" in record) {
    const callout = readNode(record.callout, `${path}.callout`, childContext);
    if (callout.children.length > 0) {
      throw new NewMindFormatError("标注不能包含子主题", "INVALID_SCHEMA", `${path}.callout.children`);
    }
    if (callout.callout !== undefined) {
      throw new NewMindFormatError("标注不能再嵌套标注", "INVALID_SCHEMA", `${path}.callout.callout`);
    }
    node.callout = callout;
  }

  if ("note" in record) {
    const note = readString(record, "note", path, "节点 note", { allowEmpty: true });
    if (note !== "") node.note = normalizeNewlines(note);
  }
  const collapsed = readOptionalBoolean(record, "collapsed", path, "节点 collapsed");
  if (collapsed === true) node.collapsed = true;

  if ("spans" in record) node.spans = readSpans(record.spans, `${path}.spans`, text);
  if ("noteSpans" in record) {
    if (node.note === undefined || node.note === "") {
      throw new NewMindFormatError("noteSpans 必须与 note 同时存在", "INVALID_SCHEMA", `${path}.noteSpans`);
    }
    node.noteSpans = readSpans(record.noteSpans, `${path}.noteSpans`, node.note);
  }

  const markers = readStringArray(record, "markers", path, "节点 markers");
  if (markers !== undefined && markers.length > 0) node.markers = markers;
  const labels = readStringArray(record, "labels", path, "节点 labels");
  if (labels !== undefined && labels.length > 0) node.labels = labels;

  const link = readOptionalString(record, "link", path, "节点 link");
  if (link !== undefined) node.link = link;
  if ("image" in record) node.image = readImage(record.image, `${path}.image`);
  if ("attachment" in record) node.attachment = readAttachment(record.attachment, `${path}.attachment`);
  if ("audio" in record) node.audio = readAudio(record.audio, `${path}.audio`);
  const equation = readOptionalString(record, "equation", path, "节点 equation");
  if (equation !== undefined) node.equation = equation;

  const todo = readOptionalBoolean(record, "todo", path, "节点 todo");
  if (todo !== undefined) node.todo = todo;
  if ("numbering" in record) node.numbering = readNumbering(record.numbering, `${path}.numbering`);

  if ("style" in record) {
    const style = readTopicStyle(record.style, `${path}.style`);
    if (Object.keys(style).length > 0) node.style = style;
  }

  if ("position" in record) {
    if (!context.floatingRoot) {
      throw new NewMindFormatError("只有浮动主题的根节点允许 position", "INVALID_SCHEMA", `${path}.position`);
    }
    node.position = readPosition(record.position, `${path}.position`);
  } else if (context.floatingRoot) {
    throw new NewMindFormatError("浮动主题必须有 position", "INVALID_SCHEMA", `${path}.position`);
  }

  return node;
}

const RELATIONSHIP_KEYS = new Set(["id", "fromId", "toId", "text", "style", "controlPoints"]);
const BOUNDARY_KEYS = new Set(["id", "topicIds", "text", "style"]);
const SHEET_KEYS = new Set(["id", "title", "root", "structure", "compact", "relationships", "boundaries", "floating", "theme"]);
const THEME_KEYS = new Set([
  "skeleton",
  "background",
  "branchPalette",
  "fontFamily",
  "fontSize",
  "lineWidth",
  "lineTaper",
]);

function readRelationship(
  candidate: unknown,
  path: string,
  nodeIds: ReadonlySet<string>,
  relationIds: Set<string>,
): Relationship {
  const record = assertRecord(candidate, path, "关系线");
  assertAllowedKeys(record, RELATIONSHIP_KEYS, path, "关系线");
  const id = readString(record, "id", path, "关系线 ID");
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) {
    throw new NewMindFormatError("关系线 ID 格式非法", "INVALID_SCHEMA", `${path}.id`);
  }
  if (relationIds.has(id)) {
    throw new NewMindFormatError(`重复关系线/外框 ID：${id}`, "INVALID_SCHEMA", `${path}.id`);
  }
  relationIds.add(id);
  const fromId = readString(record, "fromId", path, "关系线 fromId");
  const toId = readString(record, "toId", path, "关系线 toId");
  if (fromId === toId) {
    throw new NewMindFormatError("关系线两端不能是同一个主题", "INVALID_SCHEMA", path);
  }
  if (!nodeIds.has(fromId) || !nodeIds.has(toId)) {
    throw new NewMindFormatError("关系线引用了不存在的主题", "INVALID_SCHEMA", path);
  }
  const relationship: Relationship = { id, fromId, toId };
  const text = readOptionalString(record, "text", path, "关系线文字");
  if (text !== undefined) relationship.text = text;
  if ("style" in record) {
    const style = readLineStyle(record.style, `${path}.style`);
    if (Object.keys(style).length > 0) relationship.style = style;
  }
  if ("controlPoints" in record) {
    if (!Array.isArray(record.controlPoints) || record.controlPoints.length !== 2) {
      throw new NewMindFormatError("关系线控制点必须是两个点", "INVALID_SCHEMA", `${path}.controlPoints`);
    }
    relationship.controlPoints = record.controlPoints.map((candidatePoint, index) => {
      const pointPath = `${path}.controlPoints[${index}]`;
      const point = assertRecord(candidatePoint, pointPath, "关系线控制点");
      assertAllowedKeys(point, new Set(["x", "y"]), pointPath, "关系线控制点");
      const x = readFiniteNumber(point, "x", pointPath, "控制点 x");
      const y = readFiniteNumber(point, "y", pointPath, "控制点 y");
      if (x === undefined || y === undefined) {
        throw new NewMindFormatError("关系线控制点必须有 x/y", "INVALID_SCHEMA", pointPath);
      }
      return { x, y };
    });
  }
  return relationship;
}

function readBoundary(
  candidate: unknown,
  path: string,
  nodeIds: ReadonlySet<string>,
  relationIds: Set<string>,
): Boundary {
  const record = assertRecord(candidate, path, "外框");
  assertAllowedKeys(record, BOUNDARY_KEYS, path, "外框");
  const id = readString(record, "id", path, "外框 ID");
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) {
    throw new NewMindFormatError("外框 ID 格式非法", "INVALID_SCHEMA", `${path}.id`);
  }
  if (relationIds.has(id)) {
    throw new NewMindFormatError(`重复关系线/外框 ID：${id}`, "INVALID_SCHEMA", `${path}.id`);
  }
  relationIds.add(id);
  if (!Array.isArray(record.topicIds) || record.topicIds.length === 0) {
    throw new NewMindFormatError("外框 topicIds 必须是非空数组", "INVALID_SCHEMA", `${path}.topicIds`);
  }
  const topicIds: string[] = [];
  const seen = new Set<string>();
  record.topicIds.forEach((item, index) => {
    if (typeof item !== "string" || !nodeIds.has(item)) {
      throw new NewMindFormatError("外框引用了不存在的主题", "INVALID_SCHEMA", `${path}.topicIds[${index}]`);
    }
    if (seen.has(item)) {
      throw new NewMindFormatError("外框 topicIds 不能重复", "INVALID_SCHEMA", `${path}.topicIds[${index}]`);
    }
    seen.add(item);
    topicIds.push(item);
  });
  const boundary: Boundary = { id, topicIds };
  const text = readOptionalString(record, "text", path, "外框文字");
  if (text !== undefined) boundary.text = text;
  if ("style" in record) {
    const style = readBoundaryStyle(record.style, `${path}.style`);
    if (Object.keys(style).length > 0) boundary.style = style;
  }
  return boundary;
}

function readTheme(value: unknown, path: string): ThemeSettings {
  const record = assertRecord(value, path, "主题设置");
  assertAllowedKeys(record, THEME_KEYS, path, "主题设置");
  const theme: ThemeSettings = {};
  const skeleton = readOptionalString(record, "skeleton", path, "骨架");
  if (skeleton !== undefined) theme.skeleton = skeleton;
  const background = readOptionalString(record, "background", path, "背景");
  if (background !== undefined) theme.background = background;
  const branchPalette = readStringArray(record, "branchPalette", path, "分支配色");
  if (branchPalette !== undefined && branchPalette.length > 0) theme.branchPalette = branchPalette;
  const fontFamily = readOptionalString(record, "fontFamily", path, "全局字体");
  if (fontFamily !== undefined) theme.fontFamily = fontFamily;
  const fontSize = readPositiveNumber(record, "fontSize", path, "全局字号");
  if (fontSize !== undefined) theme.fontSize = fontSize;
  const lineWidth = readPositiveNumber(record, "lineWidth", path, "线宽");
  if (lineWidth !== undefined) theme.lineWidth = lineWidth;
  const lineTaper = readOptionalBoolean(record, "lineTaper", path, "lineTaper");
  if (lineTaper !== undefined) theme.lineTaper = lineTaper;
  return theme;
}

function readStructure(candidate: unknown, path: string): StructureType {
  if (candidate === "logic-right" || candidate === "logic-left" || candidate === "mindmap" || candidate === "org-down") {
    return candidate;
  }
  throw new NewMindFormatError("结构类型非法", "INVALID_SCHEMA", path);
}

function readSheet(
  candidate: unknown,
  path: string,
  sheetIds: Set<string>,
  nodeIds: Set<string>,
  relationIds: Set<string>,
): NewMindSheet {
  const record = assertRecord(candidate, path, "sheet ");
  assertAllowedKeys(record, SHEET_KEYS, path, " sheet ");
  const id = readString(record, "id", path, "sheet ID");
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) {
    throw new NewMindFormatError("sheet ID 格式非法", "INVALID_SCHEMA", `${path}.id`);
  }
  if (sheetIds.has(id)) {
    throw new NewMindFormatError(`重复 sheet ID：${id}`, "INVALID_SCHEMA", `${path}.id`);
  }
  sheetIds.add(id);
  const title = readString(record, "title", path, "sheet 标题");
  if (!("root" in record)) {
    throw new NewMindFormatError("sheet 缺少 root", "INVALID_SCHEMA", `${path}.root`);
  }
  const localIds = new Set<string>();
  const summaryIds = new Set<string>();
  const sheet: NewMindSheet = {
    id,
    title,
    root: readNode(record.root, `${path}.root`, { ids: nodeIds, localIds, summaryIds, floatingRoot: false }),
  };
  if ("structure" in record) sheet.structure = readStructure(record.structure, `${path}.structure`);
  if ("compact" in record) {
    if (typeof record.compact !== "boolean") {
      throw new NewMindFormatError("compact 必须是布尔值", "INVALID_SCHEMA", `${path}.compact`);
    }
    sheet.compact = record.compact;
  }

  if ("floating" in record) {
    if (!Array.isArray(record.floating)) {
      throw new NewMindFormatError("floating 必须是数组", "INVALID_SCHEMA", `${path}.floating`);
    }
    const floating = record.floating.map((node, index) =>
      readNode(node, `${path}.floating[${index}]`, { ids: nodeIds, localIds, summaryIds, floatingRoot: true }),
    );
    if (floating.length > 0) sheet.floating = floating;
  }

  if ("relationships" in record) {
    if (!Array.isArray(record.relationships)) {
      throw new NewMindFormatError("relationships 必须是数组", "INVALID_SCHEMA", `${path}.relationships`);
    }
    const relationships = record.relationships.map((relationship, index) =>
      readRelationship(relationship, `${path}.relationships[${index}]`, localIds, relationIds),
    );
    if (relationships.length > 0) sheet.relationships = relationships;
  }

  if ("boundaries" in record) {
    if (!Array.isArray(record.boundaries)) {
      throw new NewMindFormatError("boundaries 必须是数组", "INVALID_SCHEMA", `${path}.boundaries`);
    }
    const boundaries = record.boundaries.map((boundary, index) =>
      readBoundary(boundary, `${path}.boundaries[${index}]`, localIds, relationIds),
    );
    if (boundaries.length > 0) sheet.boundaries = boundaries;
  }

  if ("theme" in record) {
    const theme = readTheme(record.theme, `${path}.theme`);
    if (Object.keys(theme).length > 0) sheet.theme = theme;
  }
  return sheet;
}

const DOCUMENT_KEYS = new Set(["version", "root", "structure", "compact", "sheets", "activeSheetId"]);
const LEGACY_NODE_KEYS = new Set(["id", "text", "children", "note", "collapsed"]);

function readLegacyNode(candidate: unknown, path: string, ids: Set<string>): NewMindNode {
  const record = assertRecord(candidate, path, "节点");
  assertAllowedKeys(record, LEGACY_NODE_KEYS, path, "节点");
  const id = readString(record, "id", path, "节点 ID");
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) {
    throw new NewMindFormatError("节点 ID 缺失或格式非法", "INVALID_SCHEMA", `${path}.id`);
  }
  if (ids.has(id)) {
    throw new NewMindFormatError(`重复节点 ID：${id}`, "INVALID_SCHEMA", `${path}.id`);
  }
  ids.add(id);
  if (!Array.isArray(record.children)) {
    throw new NewMindFormatError("节点 children 必须是数组", "INVALID_SCHEMA", `${path}.children`);
  }
  const node: NewMindNode = {
    id,
    text: normalizeNewlines(readString(record, "text", path, "节点 text", { allowEmpty: true })),
    children: record.children.map((child, index) => readLegacyNode(child, `${path}.children[${index}]`, ids)),
  };
  if ("note" in record) {
    const note = readString(record, "note", path, "节点 note", { allowEmpty: true });
    if (note !== "") node.note = normalizeNewlines(note);
  }
  const collapsed = readOptionalBoolean(record, "collapsed", path, "节点 collapsed");
  if (collapsed === true) node.collapsed = true;
  return node;
}

function migrateLegacyDocument(record: Record<string, unknown>): NewMindDocument {
  assertAllowedKeys(record, new Set(["version", "root"]), "$", "文档");
  if (!("root" in record)) {
    throw new NewMindFormatError("缺少 root", "INVALID_SCHEMA", "$.root");
  }
  const ids = new Set<string>();
  return { version: NEW_MIND_VERSION, root: readLegacyNode(record.root, "$.root", ids) };
}

function validateV2(record: Record<string, unknown>): NewMindDocument {
  assertAllowedKeys(record, DOCUMENT_KEYS, "$", "文档");
  if ("sheets" in record) {
    if ("root" in record) {
      throw new NewMindFormatError("多 Sheet 文档不能同时包含 root", "INVALID_SCHEMA", "$.root");
    }
    if ("structure" in record || "compact" in record) {
      throw new NewMindFormatError("多 Sheet 文档的结构设置必须写在各个 sheet 上", "INVALID_SCHEMA", "$");
    }
    if (!Array.isArray(record.sheets) || record.sheets.length === 0) {
      throw new NewMindFormatError("sheets 必须是非空数组", "INVALID_SCHEMA", "$.sheets");
    }
    const sheetIds = new Set<string>();
    const nodeIds = new Set<string>();
    const relationIds = new Set<string>();
    const sheets = record.sheets.map((sheet, index) =>
      readSheet(sheet, `$.sheets[${index}]`, sheetIds, nodeIds, relationIds),
    );
    const activeSheetId = readString(record, "activeSheetId", "$", "activeSheetId");
    const active = sheets.find((sheet) => sheet.id === activeSheetId);
    if (!active) {
      throw new NewMindFormatError("activeSheetId 没有命中任何 sheet", "INVALID_SCHEMA", "$.activeSheetId");
    }
    return { version: NEW_MIND_VERSION, root: active.root, sheets, activeSheetId };
  }

  if ("activeSheetId" in record) {
    throw new NewMindFormatError("没有 sheets 时不能包含 activeSheetId", "INVALID_SCHEMA", "$.activeSheetId");
  }
  if (!("root" in record)) {
    throw new NewMindFormatError("缺少 root", "INVALID_SCHEMA", "$.root");
  }
  const ids = new Set<string>();
  const document: NewMindDocument = {
    version: NEW_MIND_VERSION,
    root: readNode(record.root, "$.root", { ids, localIds: ids, summaryIds: new Set<string>(), floatingRoot: false }),
  };
  if ("structure" in record) document.structure = readStructure(record.structure, "$.structure");
  if ("compact" in record) {
    if (typeof record.compact !== "boolean") {
      throw new NewMindFormatError("compact 必须是布尔值", "INVALID_SCHEMA", "$.compact");
    }
    document.compact = record.compact;
  }
  return document;
}

export function documentVersion(value: unknown): 1 | 2 {
  if (!isRecord(value)) {
    throw new NewMindFormatError("图文档必须是一个 JSON 对象", "INVALID_SCHEMA", "$");
  }
  if (!("version" in value) || typeof value.version !== "number" || !Number.isInteger(value.version)) {
    throw new NewMindFormatError("version 必须是整数", "INVALID_SCHEMA", "$.version");
  }
  if (value.version === LEGACY_NEW_MIND_VERSION) return LEGACY_NEW_MIND_VERSION;
  if (value.version === NEW_MIND_VERSION) return NEW_MIND_VERSION;
  throw new NewMindFormatError(
    `不支持图文档版本 ${String(value.version)}；当前插件支持版本 ${LEGACY_NEW_MIND_VERSION} 与 ${NEW_MIND_VERSION}`,
    "UNSUPPORTED_VERSION",
    "$.version",
  );
}

export function validateDocument(value: unknown): NewMindDocument {
  const version = documentVersion(value);
  const record = value as Record<string, unknown>;
  if (version === LEGACY_NEW_MIND_VERSION) return migrateLegacyDocument(record);
  return validateV2(record);
}
