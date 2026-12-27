import type {
  BoundaryStyle,
  LinePattern,
  LineStyle,
  ObjectTextStyle,
  SummaryStyle,
} from "./document";
import { normalizeOpaqueHexColor } from "./topic-style";
import { normalizeFontFamily, normalizeFontSize, normalizeFontWeight } from "./typography";

/** 关系线、外框、概要共享的线型与文字样式字段，供校验、命令、导出和编辑面板复用。 */
export const LINE_STYLE_FIELDS = [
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
] as const satisfies ReadonlyArray<keyof LineStyle>;

export const BOUNDARY_STYLE_FIELDS = [
  "color",
  "fill",
  "width",
  "dashed",
  "linePattern",
  "textColor",
  "fontFamily",
  "fontSize",
  "fontWeight",
] as const satisfies ReadonlyArray<keyof BoundaryStyle>;

export const SUMMARY_STYLE_FIELDS = BOUNDARY_STYLE_FIELDS satisfies ReadonlyArray<keyof SummaryStyle>;

export const LINE_PATTERNS: ReadonlyArray<{ value: LinePattern; label: string; xmind: string }> = [
  { value: "solid", label: "实线", xmind: "solid" },
  { value: "dashed", label: "虚线", xmind: "dash" },
  { value: "dotted", label: "点线", xmind: "dot" },
  { value: "dash-dot", label: "点划线", xmind: "dash-dot" },
];

export const MIN_OBJECT_LINE_WIDTH = 0.5;
export const MAX_OBJECT_LINE_WIDTH = 12;

export function isLinePattern(value: unknown): value is LinePattern {
  return value === "solid" || value === "dashed" || value === "dotted" || value === "dash-dot";
}

export function xmindLinePatternOf(pattern: LinePattern): string {
  return LINE_PATTERNS.find((entry) => entry.value === pattern)?.xmind ?? "solid";
}

export function linePatternFromXMind(value: unknown): LinePattern | undefined {
  if (typeof value !== "string") return undefined;
  const normalized = value.trim().toLowerCase();
  if (normalized === "solid") return "solid";
  if (normalized === "dash") return "dashed";
  if (normalized === "dot") return "dotted";
  if (normalized === "dash-dot") return "dash-dot";
  return undefined;
}

/** 线宽只接受 0.5–12 的有限数字；显示层与导出共用，避免无限缩小或撑破画布。 */
export function normalizeObjectLineWidth(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  if (value < MIN_OBJECT_LINE_WIDTH || value > MAX_OBJECT_LINE_WIDTH) return undefined;
  return Math.round(value * 100) / 100;
}

/**
 * 新字段 linePattern 优先；旧文件的 dashed 布尔值继续解释，
 * 都没有时回到对象自己的默认线型（外框默认虚线，其余默认实线）。
 */
export function resolveLinePattern(
  style: Pick<LineStyle, "dashed" | "linePattern"> | Pick<BoundaryStyle, "dashed" | "linePattern"> | undefined,
  fallback: LinePattern,
): LinePattern {
  if (style && isLinePattern(style.linePattern)) return style.linePattern;
  if (style?.dashed === true) return "dashed";
  if (style?.dashed === false) return "solid";
  return fallback;
}

export function dashArrayForPattern(pattern: LinePattern): number[] | undefined {
  switch (pattern) {
    case "dashed":
      return [7, 5];
    case "dotted":
      return [2, 6];
    case "dash-dot":
      return [8, 4, 2, 4];
    default:
      return undefined;
  }
}

export type ResolvedObjectTextStyle = {
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  color: string;
};

export function resolveObjectTextStyle(
  style: ObjectTextStyle | undefined,
  defaults: ResolvedObjectTextStyle,
): ResolvedObjectTextStyle {
  return {
    fontFamily: normalizeFontFamily(style?.fontFamily) ?? defaults.fontFamily,
    fontSize: normalizeFontSize(style?.fontSize) ?? defaults.fontSize,
    fontWeight: normalizeFontWeight(style?.fontWeight) ?? defaults.fontWeight,
    color: (style?.textColor === undefined ? null : normalizeOpaqueHexColor(style.textColor)) ?? defaults.color,
  };
}

export type ObjectStylePatch<T> = {
  [K in keyof T]?: T[K] | null;
};

export function canonicalObjectStyle<T extends object>(
  style: T | null | undefined,
  fields: readonly (keyof T)[],
): T {
  const result: Record<string, unknown> = {};
  if (!style) return result as T;
  for (const field of fields) {
    const value = style[field];
    if (value !== undefined && value !== null) result[String(field)] = value;
  }
  return result as T;
}

export function mergeObjectStyle<T extends object>(
  base: T | undefined,
  patch: ObjectStylePatch<T>,
  fields: readonly (keyof T)[],
): T {
  const merged = canonicalObjectStyle(base, fields) as Record<string, unknown>;
  for (const field of fields) {
    if (!(field in patch)) continue;
    const value = patch[field];
    if (value === undefined || value === null) delete merged[String(field)];
    else merged[String(field)] = value;
  }
  return merged as T;
}

export function objectStylesEqual<T extends object>(
  left: T | null | undefined,
  right: T | null | undefined,
  fields: readonly (keyof T)[],
): boolean {
  const a = canonicalObjectStyle(left, fields);
  const b = canonicalObjectStyle(right, fields);
  return fields.every((field) => a[field] === b[field]);
}
