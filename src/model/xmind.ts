import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import {
  activeSheet,
  createNodeId,
  type Boundary,
  type BoundaryStyle,
  type LinePattern,
  type LineStyle,
  type NewMindDocument,
  type NewMindNode,
  type NewMindSheet,
  type ObjectTextStyle,
  type Relationship,
  type StructureType,
  type SummaryStyle,
  type TextSpan,
  type TopicSummary,
  type TopicStyle,
} from "./document";
import {
  LINE_STYLE_FIELDS,
  BOUNDARY_STYLE_FIELDS,
  SUMMARY_STYLE_FIELDS,
  isLinePattern,
  linePatternFromXMind,
  normalizeObjectLineWidth,
  xmindLinePatternOf,
} from "./object-style";
import { normalizeFontFamily, normalizeFontSize, normalizeFontWeight } from "./typography";
import { exportXMindNotes, importXMindNotes } from "./xmind-notes";

export type XMindResource = { src: string; bytes: Uint8Array };
export type XMindImportResult = {
  document: NewMindDocument;
  warnings: string[];
  resources: XMindResource[];
};
export type XMindExportOptions = {
  loadResource?: (src: string) => Uint8Array | undefined | Promise<Uint8Array | undefined>;
  appVersion?: string;
  /** 导出完成前接收可读提示；未提供时仍正常写出文件。 */
  onWarnings?: (warnings: string[]) => void;
};

type Json = Record<string, unknown>;

type StyleIssueKind =
  | "font"
  | "font-invalid"
  | "rich-text"
  | "fill-effect"
  | "fill-invalid"
  | "text-invalid"
  | "border-effect"
  | "border-color-invalid"
  | "border-width-invalid"
  | "shape-invalid"
  | "align-invalid"
  | "other-style";

const SIX_DIGIT_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
const XMIND_IMPORT_COLOR_PATTERN = /^#([0-9a-fA-F]{6})([0-9a-fA-F]{2})?$/;
const SHAPE_CLASS_BY_STYLE: Record<string, string | undefined> = {
  rounded: "org.xmind.topicShape.roundedRect",
  rect: "org.xmind.topicShape.rect",
  ellipse: "org.xmind.topicShape.ellipse",
};
const STYLE_BY_SHAPE_CLASS: Record<string, TopicStyle["shape"] | undefined> = {
  "org.xmind.topicShape.roundedRect": "rounded",
  "org.xmind.topicShape.rect": "rect",
  "org.xmind.topicShape.ellipse": "ellipse",
};
const ALIGN_VALUES = new Set<string>(["left", "center", "right"]);
const TEXT_STYLE_KEYS = new Set<string>([
  "fo:text-transform",
  "fo:text-decoration",
  "fo:text-bullet",
  "fo:background-color",
  "cjk-font-family",
  "fo:margin-left",
  "fo:margin-right",
  "fo:margin-top",
  "fo:margin-bottom",
]);
const SUPPORTED_STYLE_KEYS = new Set<string>([
  "fill",
  "textColor",
  "borderColor",
  "borderWidth",
  "shape",
  "align",
  "fontFamily",
  "fontSize",
  "fontWeight",
]);
const STYLE_ISSUE_TEXT: Record<"import" | "export", Record<StyleIssueKind, string>> = {
  import: {
    font: "的斜体、文字装饰或其他字体效果暂不支持，已忽略",
    "font-invalid": "的字体、字号或字重格式不受支持，已忽略",
    "rich-text": "的富文本含无法识别或不支持的样式，已忽略",
    "fill-effect": "的填充含渐变、纹理或半透明效果，暂不支持，已忽略",
    "fill-invalid": "的填充不是不透明纯色 #RRGGBB，已忽略",
    "text-invalid": "的文字颜色不是不透明纯色 #RRGGBB，已忽略",
    "border-effect": "的边框含渐变效果，暂不支持，已忽略",
    "border-color-invalid": "的边框颜色不是不透明纯色 #RRGGBB，已忽略",
    "border-width-invalid": "的边框宽度不是 1–12 的整数，已忽略",
    "shape-invalid": "使用了暂不支持的形状，已忽略",
    "align-invalid": "的文字对齐不是 left、center 或 right，已忽略",
    "other-style": "含渐变、纹理、透明度、线型等其他显式样式，暂不支持，已忽略",
  },
  export: {
    font: "的斜体、文字装饰或其他字体效果暂不支持写入 .xmind，已忽略",
    "font-invalid": "的字体、字号或字重格式不受支持，未写入 .xmind",
    "rich-text": "的富文本含无法识别或不支持的样式，未写入 .xmind",
    "fill-effect": "的渐变、纹理或半透明填充暂不支持写入 .xmind，已忽略",
    "fill-invalid": "的填充不是不透明纯色 #RRGGBB，未写入 .xmind",
    "text-invalid": "的文字颜色不是不透明纯色 #RRGGBB，未写入 .xmind",
    "border-effect": "的渐变边框暂不支持写入 .xmind，已忽略",
    "border-color-invalid": "的边框颜色不是不透明纯色 #RRGGBB，未写入 .xmind",
    "border-width-invalid": "的边框宽度不是 1–12 的整数，未写入 .xmind",
    "shape-invalid": "使用了暂不支持的形状，未写入 .xmind",
    "align-invalid": "的文字对齐不是 left、center 或 right，未写入 .xmind",
    "other-style": "含暂不支持的显式样式，未写入 .xmind",
  },
};

class TopicStyleIssueCollector {
  private readonly phase: "import" | "export";
  private readonly groups = new Map<
    string,
    { objectKind: string; kind: StyleIssueKind; count: number; examples: string[] }
  >();

  constructor(phase: "import" | "export") {
    this.phase = phase;
  }

  add(kind: StyleIssueKind, topicTitle: string, objectKind = "主题"): void {
    const groupKey = `${objectKind}\u0000${kind}`;
    let group = this.groups.get(groupKey);
    if (!group) {
      group = { objectKind, kind, count: 0, examples: [] };
      this.groups.set(groupKey, group);
    }
    group.count += 1;
    const title = topicTitle.trim() || "未命名主题";
    if (group.examples.length < 3 && !group.examples.includes(title)) group.examples.push(title);
  }

  messages(): string[] {
    return Array.from(this.groups.values()).map((group) => {
      const examples = group.examples.map((title) => `「${title}」`).join("、");
      const noun = group.objectKind === "主题" ? "主题" : group.objectKind;
      const subjects =
        group.count > group.examples.length
          ? `${examples} 等 ${group.count} 个${noun}`
          : `${examples}（${group.count} 个${noun}）`;
      return `${group.objectKind}样式${this.phase === "import" ? "降级" : "提示"}：${subjects}${STYLE_ISSUE_TEXT[this.phase][group.kind]}；对象及其可映射字段已保留。`;
    });
  }
}

type ObjectIssueKind = "关系线" | "外框" | "概要" | "标注" | "备注";

/** 按对象类型、原因与保留内容归并互导降级，警告正文仍逐组完整展示。 */
class ObjectIssueCollector {
  private readonly phase: "import" | "export";
  private readonly groups = new Map<
    string,
    { kind: ObjectIssueKind; reason: string; preserved: string; count: number; examples: string[] }
  >();

  constructor(phase: "import" | "export") {
    this.phase = phase;
  }

  add(kind: ObjectIssueKind, label: string, reason: string, preserved: string): void {
    const key = `${kind}\u0000${reason}\u0000${preserved}`;
    let group = this.groups.get(key);
    if (!group) {
      group = { kind, reason, preserved, count: 0, examples: [] };
      this.groups.set(key, group);
    }
    group.count += 1;
    const subject = label.trim();
    if (subject !== "" && group.examples.length < 3 && !group.examples.includes(subject)) {
      group.examples.push(subject);
    }
  }

  messages(): string[] {
    return Array.from(this.groups.values()).map((group) => {
      const examples = group.examples.map((label) => `「${label}」`).join("、");
      const subjects =
        examples === ""
          ? `${group.count} 个对象`
          : group.count > group.examples.length
            ? `${examples} 等 ${group.count} 个`
            : `${examples}（${group.count} 个）`;
      return `${this.phase === "import" ? "导入对象降级" : "导出对象降级"}｜${group.kind}${subjects}：${group.reason}；已保留：${group.preserved}。`;
    });
  }
}

function isOpaqueHexColor(value: unknown): value is string {
  return typeof value === "string" && value.length === 7 && SIX_DIGIT_COLOR_PATTERN.test(value);
}

/** XMind 会给完全不透明的颜色写出 #RRGGBBAA；只有 alpha 为 FF 时可无损降为模型使用的六位颜色。 */
function parseXMindImportColor(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const match = XMIND_IMPORT_COLOR_PATTERN.exec(value);
  if (!match || match[0].length !== value.length) return undefined;
  const alpha = match[2];
  if (alpha !== undefined && alpha.toLowerCase() !== "ff") return undefined;
  return `#${match[1]!.toUpperCase()}`;
}

/** XMind 新格式的幻灯片/主题默认字体别名，语义等同“继承”，不应当作显式覆盖。 */
function isXMindDefaultFont(value: unknown): boolean {
  return typeof value === "string" && value.trim().toLowerCase() === "nevermind";
}

/** XMind 以 pt 保存字号（也容忍 px 与无单位）；NewMind 画布使用 px。 */
function parseXMindFontSize(value: unknown): number | undefined {
  if (typeof value === "number") return normalizeFontSize(value);
  if (typeof value !== "string") return undefined;
  const match = /^(\d+(?:\.\d+)?)\s*(pt|px)?$/i.exec(value.trim());
  if (!match) return undefined;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount)) return undefined;
  const px = match[2]?.toLowerCase() === "pt" ? amount * (96 / 72) : amount;
  return normalizeFontSize(Math.round(px * 100) / 100);
}

function formatXMindFontSize(px: number): string {
  const pt = Math.round((px * 72 / 96) * 100) / 100;
  return `${pt}pt`;
}

type ImportColorField = "fill" | "textColor" | "borderColor";
const IMPORT_COLOR_ISSUE: Record<ImportColorField, StyleIssueKind> = {
  fill: "fill-invalid",
  textColor: "text-invalid",
  borderColor: "border-color-invalid",
};

/** 三个主题颜色字段共用同一边界规则：解析成功写规范化六位值，否则记该字段的降级原因。 */
function importTopicColor(
  style: TopicStyle,
  field: ImportColorField,
  value: unknown,
  issueKinds: Set<StyleIssueKind>,
): void {
  const color = parseXMindImportColor(value);
  if (color) style[field] = color;
  else issueKinds.add(IMPORT_COLOR_ISSUE[field]);
}

function isInheritedStyleValue(value: unknown): boolean {
  return typeof value === "string" && value.trim().toLowerCase() === "inherited";
}

function isNonOpaqueOpacity(value: unknown): boolean {
  if (value === undefined || isInheritedStyleValue(value)) return false;
  if (typeof value === "number") return value < 1;
  if (typeof value !== "string") return true;
  const text = value.trim();
  if (text === "100%") return false;
  const number = Number(text.endsWith("%") ? text.slice(0, -1) : text);
  if (!Number.isFinite(number)) return true;
  return text.endsWith("%") ? number < 100 : number < 1;
}

function parseXMindBorderWidth(value: unknown): number | undefined {
  if (typeof value === "number") {
    return Number.isInteger(value) && value >= 1 && value <= 12 ? value : undefined;
  }
  if (typeof value !== "string") return undefined;
  const match = /^(\d+)(?:\.0+)?\s*(?:pt|px)?$/i.exec(value.trim());
  if (!match) return undefined;
  const width = Number(match[1]);
  return Number.isInteger(width) && width >= 1 && width <= 12 ? width : undefined;
}

function isValidExportBorderWidth(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 12;
}

function exportTopicStyle(
  style: TopicStyle,
  issues: TopicStyleIssueCollector,
  topicTitle: string,
  objectKind = "主题",
): Record<string, string> {
  const properties: Record<string, string> = {};
  const issueKinds = new Set<StyleIssueKind>();

  if (style.fill !== undefined) {
    if (isOpaqueHexColor(style.fill)) properties["svg:fill"] = style.fill.toUpperCase();
    else issueKinds.add("fill-invalid");
  }
  if (style.textColor !== undefined) {
    if (isOpaqueHexColor(style.textColor)) properties["fo:color"] = style.textColor.toUpperCase();
    else issueKinds.add("text-invalid");
  }
  if (style.borderColor !== undefined) {
    if (isOpaqueHexColor(style.borderColor)) properties["border-line-color"] = style.borderColor.toUpperCase();
    else issueKinds.add("border-color-invalid");
  }
  if (style.borderWidth !== undefined) {
    if (isValidExportBorderWidth(style.borderWidth)) properties["border-line-width"] = `${style.borderWidth}pt`;
    else issueKinds.add("border-width-invalid");
  }
  if (style.shape !== undefined) {
    const shapeClass = SHAPE_CLASS_BY_STYLE[style.shape];
    if (shapeClass) properties["shape-class"] = shapeClass;
    else issueKinds.add("shape-invalid");
  }
  if (style.align !== undefined) {
    if (ALIGN_VALUES.has(style.align)) properties["fo:text-align"] = style.align;
    else issueKinds.add("align-invalid");
  }
  if (style.fontFamily !== undefined) {
    const family = normalizeFontFamily(style.fontFamily);
    if (family !== undefined) properties["fo:font-family"] = family;
    else issueKinds.add("font-invalid");
  }
  if (style.fontSize !== undefined) {
    const size = normalizeFontSize(style.fontSize);
    if (size !== undefined) properties["fo:font-size"] = formatXMindFontSize(size);
    else issueKinds.add("font-invalid");
  }
  if (style.fontWeight !== undefined) {
    const weight = normalizeFontWeight(style.fontWeight);
    if (weight !== undefined) properties["fo:font-weight"] = String(weight);
    else issueKinds.add("font-invalid");
  }

  for (const [key, value] of Object.entries(style)) {
    if (value === undefined || SUPPORTED_STYLE_KEYS.has(key)) continue;
    issueKinds.add("other-style");
  }
  for (const kind of issueKinds) issues.add(kind, topicTitle, objectKind);
  return properties;
}

function importTopicStyle(
  topic: Json,
  issues: TopicStyleIssueCollector,
  topicTitle: string,
  objectKind = "主题",
): TopicStyle | undefined {
  const properties = asRecord(asRecord(topic.style)?.properties);
  if (!properties) return undefined;

  const style: TopicStyle = {};
  const issueKinds = new Set<StyleIssueKind>();
  const handled = new Set<string>();
  const fillHasEffect =
    isNonOpaqueOpacity(properties["svg:opacity"]) ||
    ["color-gradient", "fill-gradient"].some(
      (key) => key in properties && !isInheritedStyleValue(properties[key]),
    ) ||
    ("fill-pattern" in properties &&
      !isInheritedStyleValue(properties["fill-pattern"]) &&
      properties["fill-pattern"] !== "solid");

  for (const key of ["svg:opacity", "color-gradient", "fill-gradient", "fill-pattern"]) {
    if (key in properties) handled.add(key);
  }
  if (fillHasEffect) issueKinds.add("fill-effect");
  if ("svg:fill" in properties) {
    handled.add("svg:fill");
    const value = properties["svg:fill"];
    if (!fillHasEffect && !isInheritedStyleValue(value)) {
      importTopicColor(style, "fill", value, issueKinds);
    }
  }

  if ("fo:color" in properties) {
    handled.add("fo:color");
    const value = properties["fo:color"];
    if (!isInheritedStyleValue(value)) {
      importTopicColor(style, "textColor", value, issueKinds);
    }
  }

  const borderHasEffect =
    "border-gradient" in properties && !isInheritedStyleValue(properties["border-gradient"]);
  if ("border-gradient" in properties) handled.add("border-gradient");
  if (borderHasEffect) issueKinds.add("border-effect");
  if ("border-line-color" in properties) {
    handled.add("border-line-color");
    const value = properties["border-line-color"];
    if (!borderHasEffect && !isInheritedStyleValue(value)) {
      importTopicColor(style, "borderColor", value, issueKinds);
    }
  }
  if ("border-line-width" in properties) {
    handled.add("border-line-width");
    const value = properties["border-line-width"];
    if (!isInheritedStyleValue(value)) {
      const width = parseXMindBorderWidth(value);
      if (width !== undefined) style.borderWidth = width;
      else issueKinds.add("border-width-invalid");
    }
  }
  if ("shape-class" in properties) {
    handled.add("shape-class");
    const value = properties["shape-class"];
    if (!isInheritedStyleValue(value)) {
      const shape = typeof value === "string" ? STYLE_BY_SHAPE_CLASS[value] : undefined;
      if (shape) style.shape = shape;
      else issueKinds.add("shape-invalid");
    }
  }
  if ("fo:text-align" in properties) {
    handled.add("fo:text-align");
    const value = properties["fo:text-align"];
    if (!isInheritedStyleValue(value)) {
      if (typeof value === "string" && ALIGN_VALUES.has(value)) {
        style.align = value as NonNullable<TopicStyle["align"]>;
      }
      else issueKinds.add("align-invalid");
    }
  }
  if ("fo:font-family" in properties) {
    handled.add("fo:font-family");
    const value = properties["fo:font-family"];
    if (!isInheritedStyleValue(value) && !isXMindDefaultFont(value)) {
      const family = normalizeFontFamily(value);
      if (family !== undefined) style.fontFamily = family;
      else issueKinds.add("font-invalid");
    }
  }
  if ("fo:font-size" in properties) {
    handled.add("fo:font-size");
    const value = properties["fo:font-size"];
    if (!isInheritedStyleValue(value)) {
      const size = parseXMindFontSize(value);
      if (size !== undefined) style.fontSize = size;
      else issueKinds.add("font-invalid");
    }
  }
  if ("fo:font-weight" in properties) {
    handled.add("fo:font-weight");
    const value = properties["fo:font-weight"];
    if (!isInheritedStyleValue(value)) {
      const weight = normalizeFontWeight(value);
      if (weight !== undefined) style.fontWeight = weight;
      else issueKinds.add("font-invalid");
    }
  }
  if (
    "border-line-pattern" in properties &&
    (isInheritedStyleValue(properties["border-line-pattern"]) ||
      properties["border-line-pattern"] === "solid")
  ) {
    handled.add("border-line-pattern");
  }

  for (const [key, value] of Object.entries(properties)) {
    if (handled.has(key) || isInheritedStyleValue(value)) continue;
    const isFont =
      key.startsWith("fo:font") ||
      key === "cjk-font-family" ||
      key === "font-family" ||
      TEXT_STYLE_KEYS.has(key);
    issueKinds.add(isFont ? "font" : "other-style");
  }
  for (const kind of issueKinds) issues.add(kind, topicTitle, objectKind);
  return Object.keys(style).length > 0 ? style : undefined;
}

type AnyObjectStyle = LineStyle & BoundaryStyle & SummaryStyle;

function parseXMindLineWidth(value: unknown): number | undefined {
  if (typeof value === "number") return normalizeObjectLineWidth(value);
  if (typeof value !== "string") return undefined;
  const match = /^(\d+(?:\.\d+)?|\.\d+)(?:\s*(?:pt|px))?$/i.exec(value.trim());
  if (!match) return undefined;
  return normalizeObjectLineWidth(Number(match[1]));
}

function exportObjectTextStyle(
  style: ObjectTextStyle,
  properties: Record<string, string>,
  kind: ObjectIssueKind,
  label: string,
  issues: ObjectIssueCollector,
): void {
  if (style.textColor !== undefined) {
    if (isOpaqueHexColor(style.textColor)) properties["fo:color"] = style.textColor.toUpperCase();
    else issues.add(kind, label, "文字颜色不是不透明纯色，未写入 .xmind", "对象、文字与其他有效样式");
  }
  if (style.fontFamily !== undefined) {
    const family = normalizeFontFamily(style.fontFamily);
    if (family !== undefined) properties["fo:font-family"] = family;
    else issues.add(kind, label, "字体格式不受支持，未写入 .xmind", "对象、文字与其他有效样式");
  }
  if (style.fontSize !== undefined) {
    const size = normalizeFontSize(style.fontSize);
    if (size !== undefined) properties["fo:font-size"] = formatXMindFontSize(size);
    else issues.add(kind, label, "字号格式不受支持，未写入 .xmind", "对象、文字与其他有效样式");
  }
  if (style.fontWeight !== undefined) {
    const weight = normalizeFontWeight(style.fontWeight);
    if (weight !== undefined) properties["fo:font-weight"] = String(weight);
    else issues.add(kind, label, "字重格式不受支持，未写入 .xmind", "对象、文字与其他有效样式");
  }
}

function exportObjectStyleProperties(
  style: AnyObjectStyle | undefined,
  kind: "关系线" | "外框" | "概要",
  label: string,
  issues: ObjectIssueCollector,
  options: { allowFill: boolean; allowArrows: boolean },
): Record<string, string> {
  if (!style) return {};
  const properties: Record<string, string> = {};
  if (style.color !== undefined) {
    if (isOpaqueHexColor(style.color)) properties["line-color"] = style.color.toUpperCase();
    else issues.add(kind, label, "线条颜色不是不透明纯色，未写入 .xmind", "对象、文字与其他有效样式");
  }
  if (options.allowFill && style.fill !== undefined) {
    if (isOpaqueHexColor(style.fill)) properties["svg:fill"] = style.fill.toUpperCase();
    else issues.add(kind, label, "填充颜色不是不透明纯色，未写入 .xmind", "对象、文字与其他有效样式");
  }
  if (style.width !== undefined) {
    const width = normalizeObjectLineWidth(style.width);
    if (width !== undefined) properties["line-width"] = String(width);
    else issues.add(kind, label, "线宽不是 0.5–12 的数字，未写入 .xmind", "对象、文字与其他有效样式");
  }
  let pattern: LinePattern | undefined;
  if (style.linePattern !== undefined) {
    if (isLinePattern(style.linePattern)) pattern = style.linePattern;
    else issues.add(kind, label, "线型不是 solid、dashed、dotted 或 dash-dot，未写入 .xmind", "对象、文字与其他有效样式");
  } else if (style.dashed === true) pattern = "dashed";
  else if (style.dashed === false) pattern = "solid";
  if (pattern) properties["line-pattern"] = xmindLinePatternOf(pattern);

  if (options.allowArrows) {
    const lineStyle = style as LineStyle;
    if (lineStyle.arrowStart === true) properties["arrow-begin-class"] = "org.xmind.arrowShape.square";
    if (lineStyle.arrowEnd === true) properties["arrow-end-class"] = "org.xmind.arrowShape.square";
  }
  exportObjectTextStyle(style, properties, kind, label, issues);

  const allowed = new Set<string>(
    kind === "关系线"
      ? LINE_STYLE_FIELDS
      : kind === "外框"
        ? BOUNDARY_STYLE_FIELDS
        : SUMMARY_STYLE_FIELDS,
  );
  const unsupported = Object.entries(style)
    .filter(([key, value]) => value !== undefined && !allowed.has(key))
    .map(([key]) => key);
  if (unsupported.length > 0) {
    issues.add(
      kind,
      label,
      `包含暂不支持的样式字段（${unsupported.join("、")}），未写入 .xmind`,
      "对象、文字与已识别样式",
    );
  }
  return properties;
}

function importObjectStyleProperties(
  properties: Json | null,
  kind: "关系线" | "外框" | "概要",
  label: string,
  issues: ObjectIssueCollector,
  options: { allowFill: boolean; allowArrows: boolean },
): AnyObjectStyle | undefined {
  if (!properties) return undefined;
  const style: AnyObjectStyle = {};
  const handled = new Set<string>();

  if (options.allowFill) {
    const fillHasEffect =
      isNonOpaqueOpacity(properties["svg:opacity"]) ||
      ["color-gradient", "fill-gradient"].some(
        (key) => key in properties && !isInheritedStyleValue(properties[key]),
      ) ||
      ("fill-pattern" in properties &&
        !isInheritedStyleValue(properties["fill-pattern"]) &&
        properties["fill-pattern"] !== "solid");
    for (const key of ["svg:opacity", "color-gradient", "fill-gradient", "fill-pattern"]) {
      if (key in properties) handled.add(key);
    }
    if (fillHasEffect) {
      issues.add(kind, label, "填充含渐变、纹理或半透明效果，暂不支持", "对象、文字、线条与其他有效样式");
    }
    if ("svg:fill" in properties) {
      handled.add("svg:fill");
      const value = properties["svg:fill"];
      if (!fillHasEffect && !isInheritedStyleValue(value)) {
        const color = parseXMindImportColor(value);
        if (color) style.fill = color;
        else issues.add(kind, label, "填充颜色不是不透明纯色，已忽略", "对象、文字、线条与其他有效样式");
      }
    }
  }

  if ("line-color" in properties) {
    handled.add("line-color");
    const value = properties["line-color"];
    if (!isInheritedStyleValue(value)) {
      const color = parseXMindImportColor(value);
      if (color) style.color = color;
      else issues.add(kind, label, "线条颜色不是不透明纯色，已忽略", "对象、文字与其他有效样式");
    }
  }
  if ("line-width" in properties) {
    handled.add("line-width");
    const value = properties["line-width"];
    if (!isInheritedStyleValue(value)) {
      const width = parseXMindLineWidth(value);
      if (width !== undefined) style.width = width;
      else issues.add(kind, label, "线宽不是 0.5–12 的数字，已忽略", "对象、文字与其他有效样式");
    }
  }
  if ("line-pattern" in properties) {
    handled.add("line-pattern");
    const value = properties["line-pattern"];
    if (!isInheritedStyleValue(value)) {
      const pattern = linePatternFromXMind(value);
      if (pattern) style.linePattern = pattern;
      else {
        issues.add(
          kind,
          label,
          `线型 ${typeof value === "string" ? value : JSON.stringify(value)} 暂不支持，已降级为默认线型`,
          "对象、文字与其他有效样式",
        );
      }
    }
  }
  if (options.allowArrows) {
    for (const [key, field] of [
      ["arrow-begin-class", "arrowStart"],
      ["arrow-end-class", "arrowEnd"],
    ] as const) {
      if (!(key in properties)) continue;
      handled.add(key);
      const value = properties[key];
      if (isInheritedStyleValue(value)) continue;
      if (typeof value !== "string" || value.trim() === "" || /(^|\.)none$/i.test(value.trim())) continue;
      style[field] = true;
      if (!/arrowShape\.square$/i.test(value.trim())) {
        issues.add(kind, label, "箭头形状非方形，已降级为默认箭头", "对象、连线、文字与其他有效样式");
      }
    }
  }
  if ("fo:color" in properties) {
    handled.add("fo:color");
    const value = properties["fo:color"];
    if (!isInheritedStyleValue(value)) {
      const color = parseXMindImportColor(value);
      if (color) style.textColor = color;
      else issues.add(kind, label, "文字颜色不是不透明纯色，已忽略", "对象、文字与其他有效样式");
    }
  }
  if ("fo:font-family" in properties) {
    handled.add("fo:font-family");
    const value = properties["fo:font-family"];
    if (!isInheritedStyleValue(value) && !isXMindDefaultFont(value)) {
      const family = normalizeFontFamily(value);
      if (family !== undefined) style.fontFamily = family;
      else issues.add(kind, label, "字体格式不受支持，已忽略", "对象、文字与其他有效样式");
    }
  }
  if ("fo:font-size" in properties) {
    handled.add("fo:font-size");
    const value = properties["fo:font-size"];
    if (!isInheritedStyleValue(value)) {
      const size = parseXMindFontSize(value);
      if (size !== undefined) style.fontSize = size;
      else issues.add(kind, label, "字号格式不受支持，已忽略", "对象、文字与其他有效样式");
    }
  }
  if ("fo:font-weight" in properties) {
    handled.add("fo:font-weight");
    const value = properties["fo:font-weight"];
    if (!isInheritedStyleValue(value)) {
      const weight = normalizeFontWeight(value);
      if (weight !== undefined) style.fontWeight = weight;
      else issues.add(kind, label, "字重格式不受支持，已忽略", "对象、文字与其他有效样式");
    }
  }

  const unsupported = Object.entries(properties)
    .filter(([key, value]) => !handled.has(key) && !isInheritedStyleValue(value))
    .map(([key]) => key);
  if (unsupported.length > 0) {
    issues.add(
      kind,
      label,
      `包含暂不支持的样式属性（${unsupported.join("、")}），已忽略`,
      "对象、文字与已识别样式",
    );
  }
  return Object.keys(style).length > 0 ? style : undefined;
}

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
  // XMind 的 range 是闭开区间：覆盖 startIndex…endIndex 需要写到 endIndex + 1。
  return `(${summary.startIndex},${summary.endIndex + 1})`;
}

async function exportTopic(
  node: NewMindNode,
  ids: Map<string, string>,
  resources: Map<string, Uint8Array>,
  warnings: string[],
  exported: Map<string, Json>,
  styleIssues: TopicStyleIssueCollector,
  objectIssues: ObjectIssueCollector,
  loadResource?: XMindExportOptions["loadResource"],
  isRoot = false,
  role: "topic" | "callout" = "topic",
): Promise<Json> {
  const id = ids.get(node.id) ?? crypto.randomUUID();
  ids.set(node.id, id);
  const topic: Json = { id, ...(isRoot ? { class: "topic" } : {}), title: node.text };
  exported.set(node.id, topic);
  const objectKind = role === "callout" ? "标注" : "主题";
  if (node.style) {
    const styleProperties = exportTopicStyle(node.style, styleIssues, node.text, objectKind);
    if (Object.keys(styleProperties).length > 0) topic.style = { properties: styleProperties };
  }
  const attributedTitle = exportAttributedTitle(node, styleIssues, objectKind);
  if (attributedTitle) topic.attributedTitle = attributedTitle;
  const exportedNotes = exportXMindNotes(node.note, node.noteSpans);
  if (exportedNotes.notes) topic.notes = exportedNotes.notes;
  for (const issue of exportedNotes.issues) {
    objectIssues.add("备注", node.text || "未命名主题", issue.reason, issue.preserved);
  }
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
  if (node.numbering && node.numbering.pattern !== "none") {
    topic.numberingPattern = node.numbering.pattern === "alpha" ? "alphanumeric" : node.numbering.pattern;
  }

  const attached: Json[] = [];
  for (const child of node.children) {
    attached.push(
      await exportTopic(child, ids, resources, warnings, exported, styleIssues, objectIssues, loadResource),
    );
  }
  const children: Json = { attached };
  if (node.callout) {
    children.callout = [
      await exportTopic(
        node.callout,
        ids,
        resources,
        warnings,
        exported,
        styleIssues,
        objectIssues,
        loadResource,
        false,
        "callout",
      ),
    ];
  }
  if (node.summaries && node.summaries.length > 0) {
    const summaryEntries: Json[] = [];
    const summaryTopics: Json[] = [];
    for (const summary of node.summaries) {
      const entryId = crypto.randomUUID();
      const summaryId = crypto.randomUUID();
      summaryEntries.push({ id: entryId, range: summaryRange(summary), topicId: summaryId });
      const properties = exportObjectStyleProperties(
        summary.style,
        "概要",
        summary.text || summary.id,
        objectIssues,
        { allowFill: true, allowArrows: false },
      );
      summaryTopics.push({
        id: summaryId,
        title: summary.text || "概要",
        ...(Object.keys(properties).length > 0 ? { style: { properties } } : {}),
      });
    }
    topic.summaries = summaryEntries;
    children.summary = summaryTopics;
  }
  if (node.children.length > 0 || node.callout || node.summaries?.length) topic.children = children;
  return topic;
}

function exportRelationships(
  relationships: Relationship[] | undefined,
  ids: Map<string, string>,
  objectIssues: ObjectIssueCollector,
): Json[] {
  const output: Json[] = [];
  for (const relationship of relationships ?? []) {
    const label = relationship.text || relationship.id;
    const from = ids.get(relationship.fromId);
    const to = ids.get(relationship.toId);
    if (!from || !to) {
      objectIssues.add("关系线", label, "端点主题缺失，未写入 .xmind", "其余对象");
      continue;
    }
    const properties = exportObjectStyleProperties(
      relationship.style,
      "关系线",
      label,
      objectIssues,
      { allowFill: false, allowArrows: true },
    );
    if (relationship.controlPoints && relationship.controlPoints.length === 2) {
      objectIssues.add(
        "关系线",
        label,
        "自定义控制点暂不支持写入 .xmind，连线改用自动弯曲",
        "两端连接、文字与样式",
      );
    }
    output.push({
      id: relationship.id,
      end1Id: from,
      end2Id: to,
      ...(relationship.text ? { title: relationship.text } : {}),
      ...(Object.keys(properties).length > 0 ? { style: { properties } } : {}),
    });
  }
  return output;
}

function attachBoundaries(
  sheet: NewMindSheet,
  exported: Map<string, Json>,
  objectIssues: ObjectIssueCollector,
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
    const label = boundary.text || boundary.id;
    const targets = boundary.topicIds.map((id) => parents.get(id)).filter((entry) => entry !== undefined);
    const single = boundary.topicIds.length === 1;
    const sharedParent = targets.length === boundary.topicIds.length && new Set(targets.map((entry) => entry.parentId)).size === 1;
    const properties = exportObjectStyleProperties(
      boundary.style,
      "外框",
      label,
      objectIssues,
      { allowFill: true, allowArrows: false },
    );
    const attachment: Json = {
      id: boundary.id,
      range: "master",
      ...(boundary.text ? { title: boundary.text } : {}),
      ...(Object.keys(properties).length > 0 ? { style: { properties } } : {}),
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
    objectIssues.add(
      "外框",
      label,
      "跨越了不同父主题，导出时收窄为第一个主题",
      "外框文字、样式与第一个主题",
    );
    const topic = exported.get(first);
    if (topic) topic.boundaries = [...(asArray(topic.boundaries) as Json[]), attachment];
  }
}

/** 把 NewMind 文档写成 XMind 26 可读的 zip。 */
export async function exportXMind(document: NewMindDocument, options: XMindExportOptions = {}): Promise<Uint8Array> {
  const warnings: string[] = [];
  const styleIssues = new TopicStyleIssueCollector("export");
  const objectIssues = new ObjectIssueCollector("export");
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
      styleIssues,
      objectIssues,
      options.loadResource,
      true,
    );
    attachBoundaries(sheet, exported, objectIssues);
    const structure = sheet.structure ?? document.structure ?? "logic-right";
    const output: Json = {
      id: sheet.id,
      class: "sheet",
      title: sheet.title,
      rootTopic,
      relationships: exportRelationships(sheet.relationships, ids, objectIssues),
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
  warnings.push(...styleIssues.messages(), ...objectIssues.messages());
  options.onWarnings?.([...warnings]);
  return zipSync(files, { level: 0 });
}

function parseNumbering(value: unknown): NewMindNode["numbering"] {
  const pattern = textOf(value);
  if (pattern === "arabic" || pattern === "roman" || pattern === "alphanumeric") {
    return { pattern: pattern === "alphanumeric" ? "alpha" : pattern };
  }
  return undefined;
}

type ImportedAttributedTitle = {
  spans?: TextSpan[];
  align?: NonNullable<TopicStyle["align"]>;
};

/**
 * XMind 的 attributedTitle 是带 `fo:` 属性的分段数组；缺失属性表示继承主题样式。
 * 只有真正出现可映射的片段级样式时才生成 spans；拼接结果必须等于标题文本。
 */
function importAttributedTitle(
  topic: Json,
  title: string,
  issues: TopicStyleIssueCollector,
  objectKind = "主题",
): ImportedAttributedTitle | undefined {
  if (!Array.isArray(topic.attributedTitle) || topic.attributedTitle.length === 0) return undefined;
  const issueKinds = new Set<StyleIssueKind>();
  const spans: TextSpan[] = [];
  const aligns = new Set<NonNullable<TopicStyle["align"]>>();
  let styled = false;
  for (const candidate of topic.attributedTitle) {
    const record = asRecord(candidate);
    if (!record || typeof record.text !== "string") {
      issueKinds.add("rich-text");
      continue;
    }
    if (record.text === "") continue;
    const span: TextSpan = { text: record.text };
    for (const [key, value] of Object.entries(record)) {
      if (key === "text" || isInheritedStyleValue(value)) continue;
      switch (key) {
        case "fo:font-weight": {
          const weight = normalizeFontWeight(value);
          if (weight === undefined) {
            issueKinds.add("font-invalid");
          } else if (weight === 700) {
            span.bold = true;
            styled = true;
          } else {
            span.fontWeight = weight;
            styled = true;
          }
          break;
        }
        case "fo:font-style": {
          const style = typeof value === "string" ? value.trim().toLowerCase() : "";
          if (style === "italic" || style === "oblique") {
            span.italic = true;
            styled = true;
          } else if (style !== "normal") {
            issueKinds.add("rich-text");
          }
          break;
        }
        case "fo:text-decoration": {
          const tokens = typeof value === "string" ? value.trim().toLowerCase().split(/\s+/).filter(Boolean) : [];
          if (tokens.length === 0) {
            issueKinds.add("rich-text");
            break;
          }
          for (const token of tokens) {
            if (token === "underline") {
              span.underline = true;
              styled = true;
            } else if (token === "line-through") {
              span.strike = true;
              styled = true;
            } else if (token !== "none") {
              issueKinds.add("rich-text");
            }
          }
          break;
        }
        case "fo:color": {
          const color = parseXMindImportColor(value);
          if (color !== undefined) {
            span.color = color;
            styled = true;
          } else {
            issueKinds.add("text-invalid");
          }
          break;
        }
        case "fo:background-color": {
          const color = parseXMindImportColor(value);
          if (color !== undefined) {
            span.highlight = color;
            styled = true;
          } else {
            issueKinds.add("rich-text");
          }
          break;
        }
        case "fo:font-size": {
          const size = parseXMindFontSize(value);
          if (size !== undefined) {
            span.fontSize = size;
            styled = true;
          } else {
            issueKinds.add("font-invalid");
          }
          break;
        }
        case "fo:font-family": {
          if (isXMindDefaultFont(value)) break;
          const family = normalizeFontFamily(value);
          if (family !== undefined) {
            span.fontFamily = family;
            styled = true;
          } else {
            issueKinds.add("font-invalid");
          }
          break;
        }
        case "fo:text-align": {
          if (typeof value === "string" && ALIGN_VALUES.has(value)) {
            aligns.add(value as NonNullable<TopicStyle["align"]>);
          } else {
            issueKinds.add("rich-text");
          }
          break;
        }
        default:
          issueKinds.add("rich-text");
      }
    }
    spans.push(span);
  }
  for (const kind of issueKinds) issues.add(kind, title, objectKind);
  if (spans.length === 0) return undefined;
  const singleAlign = aligns.size === 1 ? [...aligns][0] : undefined;
  if (!styled) return singleAlign === undefined ? undefined : { align: singleAlign };
  if (spans.map((span) => span.text).join("") !== title) {
    issues.add("rich-text", title, objectKind);
    return undefined;
  }
  return {
    spans,
    ...(singleAlign === undefined ? {} : { align: singleAlign }),
  };
}

/** 把片段级样式写成 XMind 的 attributedTitle；无实际样式时返回 undefined。 */
function exportAttributedTitle(
  node: NewMindNode,
  issues: TopicStyleIssueCollector,
  objectKind = "主题",
): Json[] | undefined {
  if (!node.spans || node.spans.length === 0) return undefined;
  const issueKinds = new Set<StyleIssueKind>();
  let styled = false;
  const entries: Json[] = node.spans.map((span) => {
    const entry: Json = { text: span.text };
    const weight = normalizeFontWeight(span.fontWeight);
    if (span.fontWeight !== undefined && weight === undefined) issueKinds.add("font-invalid");
    if (span.bold === true) {
      const boldWeight = weight === undefined ? 700 : Math.max(weight, 700);
      entry["fo:font-weight"] = String(boldWeight);
      styled = true;
    } else if (span.fontWeight !== undefined) {
      if (weight !== undefined) {
        entry["fo:font-weight"] = String(weight);
        styled = true;
      }
    }
    if (span.italic === true) {
      entry["fo:font-style"] = "italic";
      styled = true;
    }
    const decorations: string[] = [];
    if (span.strike === true) decorations.push("line-through");
    if (span.underline === true) decorations.push("underline");
    if (decorations.length > 0) {
      entry["fo:text-decoration"] = decorations.join(" ");
      styled = true;
    }
    if (span.color !== undefined) {
      if (isOpaqueHexColor(span.color)) {
        entry["fo:color"] = span.color.toUpperCase();
        styled = true;
      } else {
        issueKinds.add("text-invalid");
      }
    }
    if (span.highlight !== undefined) {
      if (isOpaqueHexColor(span.highlight)) {
        entry["fo:background-color"] = span.highlight.toUpperCase();
        styled = true;
      } else {
        issueKinds.add("rich-text");
      }
    }
    if (span.fontSize !== undefined) {
      const size = normalizeFontSize(span.fontSize);
      if (size !== undefined) {
        entry["fo:font-size"] = formatXMindFontSize(size);
        styled = true;
      } else {
        issueKinds.add("font-invalid");
      }
    }
    if (span.fontFamily !== undefined) {
      const family = normalizeFontFamily(span.fontFamily);
      if (family !== undefined) {
        entry["fo:font-family"] = family;
        styled = true;
      } else {
        issueKinds.add("font-invalid");
      }
    }
    return entry;
  });
  for (const kind of issueKinds) issues.add(kind, node.text, objectKind);
  return styled ? entries : undefined;
}

function importTopic(
  value: unknown,
  resources: Map<string, string>,
  warnings: string[],
  sheetBoundaries: Boundary[],
  styleIssues: TopicStyleIssueCollector,
  objectIssues: ObjectIssueCollector,
  role: "topic" | "callout" = "topic",
): NewMindNode | null {
  const topic = asRecord(value);
  if (!topic) return null;
  const id = textOf(topic.id) || createNodeId();
  const title = textOf(topic.title) || (role === "callout" ? "标注" : "主题");
  const objectKind = role === "callout" ? "标注" : "主题";
  const notes = importXMindNotes(topic.notes);
  for (const issue of notes.issues) objectIssues.add("备注", title, issue.reason, issue.preserved);
  const node: NewMindNode = { id, text: title, children: [] };
  const style = importTopicStyle(topic, styleIssues, title, objectKind);
  const rich = importAttributedTitle(topic, title, styleIssues, objectKind);
  if (rich?.spans) node.spans = rich.spans;
  if (rich?.align) {
    if (style) style.align = style.align ?? rich.align;
    else node.style = { align: rich.align };
  }
  if (style) node.style = style;
  if (notes.note) {
    node.note = notes.note;
    if (notes.noteSpans) node.noteSpans = notes.noteSpans;
  }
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
    const imported = importTopic(child, resources, warnings, sheetBoundaries, styleIssues, objectIssues);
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
        objectIssues.add(
          "概要",
          textOf(record.topicId) || "概要",
          `范围 ${textOf(record.range)} 无法识别，已跳过`,
          "其余对象",
        );
        continue;
      }
      const start = Number(range[1]);
      const end = Number(range[2]);
      const summaryTopic = summaryTopics
        .map((candidate) => asRecord(candidate))
        .find((candidate) => candidate && candidate.id === record.topicId);
      const summaryText = summaryTopic ? textOf(summaryTopic.title) || "概要" : "概要";
      const summary: TopicSummary = {
        id: textOf(record.id) || createNodeId(),
        text: summaryText,
        startIndex: 0,
        endIndex: 0,
      };
      const maxIndex = Math.max(0, node.children.length - 1);
      const lastInclusive = end > start ? end - 1 : end;
      summary.startIndex = Math.min(start, maxIndex);
      summary.endIndex = Math.min(Math.max(lastInclusive, summary.startIndex), maxIndex);
      const summaryStyle = importObjectStyleProperties(
        asRecord(asRecord(summaryTopic?.style)?.properties),
        "概要",
        summaryText,
        objectIssues,
        { allowFill: true, allowArrows: false },
      );
      if (summaryStyle) summary.style = summaryStyle;
      importedSummaries.push(summary);
    }
    if (importedSummaries.length > 0) node.summaries = importedSummaries;
  }

  const callout = asArray(children?.callout)[0];
  if (callout) {
    const imported = importTopic(
      callout,
      resources,
      warnings,
      sheetBoundaries,
      styleIssues,
      objectIssues,
      "callout",
    );
    if (imported) {
      const copy = { ...imported, children: [] };
      node.callout = copy;
    }
  }

  for (const rawBoundary of asArray(topic.boundaries)) {
    const record = asRecord(rawBoundary);
    if (!record) continue;
    const boundaryId = textOf(record.id) || createNodeId();
    const label = textOf(record.title) || boundaryId;
    const topicIds: string[] = [];
    if (record.range === "master") {
      topicIds.push(id);
    } else {
      const range = /^\((\d+),(\d+)\)$/.exec(textOf(record.range));
      if (!range) {
        objectIssues.add("外框", label, `范围 ${textOf(record.range)} 无法识别，已跳过`, "其余对象");
        continue;
      }
      const start = Number(range[1]);
      const end = Number(range[2]);
      const lastInclusive = end > start ? end - 1 : end;
      for (let index = start; index <= lastInclusive && index < node.children.length; index += 1) {
        topicIds.push(node.children[index]!.id);
      }
    }
    if (topicIds.length === 0) continue;
    const boundary: Boundary = {
      id: boundaryId,
      topicIds,
      ...(textOf(record.title) ? { text: textOf(record.title) } : {}),
    };
    const style = importObjectStyleProperties(
      asRecord(asRecord(record.style)?.properties),
      "外框",
      label,
      objectIssues,
      { allowFill: true, allowArrows: false },
    );
    if (style) boundary.style = style;
    sheetBoundaries.push(boundary);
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
  const styleIssues = new TopicStyleIssueCollector("import");
  const objectIssues = new ObjectIssueCollector("import");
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
    const root = importTopic(sheet.rootTopic, resources, warnings, boundaries, styleIssues, objectIssues);
    if (!root) continue;
    const relationships: Relationship[] = [];
    for (const raw of asArray(sheet.relationships)) {
      const record = asRecord(raw);
      if (!record) continue;
      const label = textOf(record.title) || textOf(record.id) || "关系线";
      const fromId = textOf(record.end1Id);
      const toId = textOf(record.end2Id);
      if (!fromId || !toId) {
        objectIssues.add("关系线", label, "端点主题缺失，无法导入该关系线", "其余对象");
        continue;
      }
      const properties = asRecord(asRecord(record.style)?.properties);
      const relationship: Relationship = {
        id: textOf(record.id) || createNodeId(),
        fromId,
        toId,
        ...(textOf(record.title) ? { text: textOf(record.title) } : {}),
      };
      const style = importObjectStyleProperties(properties, "关系线", label, objectIssues, {
        allowFill: false,
        allowArrows: true,
      });
      if (style) relationship.style = style;
      if (
        record.controlPoints !== undefined ||
        record.flexibleControlPoints !== undefined ||
        record.lineEndPoints !== undefined
      ) {
        objectIssues.add(
          "关系线",
          label,
          "自定义曲线控制点暂不支持导入，已按自动弯曲保留连线",
          "两端连接、文字与样式",
        );
      }
      relationships.push(relationship);
    }
    const floating: NewMindNode[] = [];
    const detached = asArray(asRecord(asRecord(sheet.rootTopic)?.children)?.detached);
    for (const raw of detached) {
      const node = importTopic(raw, resources, warnings, boundaries, styleIssues, objectIssues);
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
  warnings.push(...styleIssues.messages(), ...objectIssues.messages());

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

  // 单画布也返回显式 sheets，否则只挂在 sheet 上的关系线、外框、浮动主题和主题设置会被丢弃。
  const active = sheets.find((sheet) => sheet.id === activeSheetId)!;
  return {
    document: {
      version: 2,
      root: active.root,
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
