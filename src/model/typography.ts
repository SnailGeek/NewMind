import type { TopicStyle } from "./document";
import type { SpanRun } from "./rich-text";
import { normalizeOpaqueHexColor } from "./topic-style";

/** 显式字号允许的 px 范围（实际画布坐标，不随全局主题缩放）。 */
export const MIN_FONT_SIZE = 6;
export const MAX_FONT_SIZE = 240;

const FONT_WEIGHT_NAMES: Record<string, number> = {
  thin: 100,
  extralight: 200,
  ultralight: 200,
  light: 300,
  normal: 400,
  regular: 400,
  book: 400,
  medium: 500,
  semibold: 600,
  demibold: 600,
  bold: 700,
  extrabold: 800,
  ultrabold: 800,
  black: 900,
  heavy: 900,
};

/** 统一字重为 100–900 的整百数值；无法识别的值返回 undefined。 */
export function normalizeFontWeight(value: unknown): number | undefined {
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 100 && value <= 900 && value % 100 === 0 ? value : undefined;
  }
  if (typeof value !== "string") return undefined;
  const key = value.trim().toLowerCase().replace(/[\s_-]+/g, "");
  if (key === "") return undefined;
  if (key in FONT_WEIGHT_NAMES) return FONT_WEIGHT_NAMES[key];
  if (/^\d+$/.test(key)) {
    const numeric = Number(key);
    return numeric >= 100 && numeric <= 900 && numeric % 100 === 0 ? numeric : undefined;
  }
  return undefined;
}

/** 统一字号为两位小数的有限数值；超出 6–240 范围返回 undefined。 */
export function normalizeFontSize(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  if (value < MIN_FONT_SIZE || value > MAX_FONT_SIZE) return undefined;
  return Math.round(value * 100) / 100;
}

/** 字体族去首尾空白并拒绝空串、控制字符与过长输入。 */
export function normalizeFontFamily(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (trimmed === "" || trimmed.length > 160) return undefined;
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return undefined;
  return trimmed;
}

export const FONT_FAMILY_PRESETS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "system-ui, sans-serif", label: "系统无衬线" },
  { value: "serif", label: "衬线" },
  { value: "monospace", label: "等宽" },
];

export const FONT_WEIGHT_PRESETS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 300, label: "细体 300" },
  { value: 400, label: "常规 400" },
  { value: 500, label: "中等 500" },
  { value: 600, label: "半粗 600" },
  { value: 700, label: "粗体 700" },
  { value: 800, label: "特粗 800" },
  { value: 900, label: "黑体 900" },
];

export const HIGHLIGHT_PRESETS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "#FFE27A", label: "黄色" },
  { value: "#B7F0C2", label: "绿色" },
  { value: "#BBD7FF", label: "蓝色" },
  { value: "#FFC9D4", label: "粉色" },
  { value: "#FFD3A8", label: "橙色" },
];

export type TopicTypographyDefaults = {
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  lineHeight: number;
};

export type ResolvedTopicTypography = {
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  lineHeight: number;
  /** 规范化后的显式覆盖；未覆盖或非法值为 undefined。 */
  explicit: {
    fontFamily?: string;
    fontSize?: number;
    fontWeight?: number;
  };
};

/**
 * 主题级排版解析：显式覆盖 > 深度默认（已含全局主题字号缩放）。
 * 显式字号是绝对 px，不乘全局缩放；非法值静默回退到默认。
 */
export function resolveTopicTypography(
  style: TopicStyle | undefined,
  defaults: TopicTypographyDefaults,
): ResolvedTopicTypography {
  const explicitFamily = normalizeFontFamily(style?.fontFamily);
  const explicitSize = normalizeFontSize(style?.fontSize);
  const explicitWeight = normalizeFontWeight(style?.fontWeight);
  const fontSize = explicitSize ?? defaults.fontSize;
  const ratio = defaults.fontSize > 0 ? fontSize / defaults.fontSize : 1;
  return {
    fontFamily: explicitFamily ?? defaults.fontFamily,
    fontSize,
    fontWeight: explicitWeight ?? defaults.fontWeight,
    lineHeight: explicitSize !== undefined ? defaults.lineHeight * ratio : defaults.lineHeight,
    explicit: {
      ...(explicitFamily === undefined ? {} : { fontFamily: explicitFamily }),
      ...(explicitSize === undefined ? {} : { fontSize: explicitSize }),
      ...(explicitWeight === undefined ? {} : { fontWeight: explicitWeight }),
    },
  };
}

export type RunBaseStyle = {
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  color: string;
};

export type ResolvedRunStyle = {
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  color: string;
  highlight?: string;
};

/**
 * 片段级排版解析：片段显式值 > 主题解析结果。
 * 粗体标记至少提升到 700，但不会把已经更粗的主题字重调细。
 */
export function resolveRunStyle(run: SpanRun, base: RunBaseStyle): ResolvedRunStyle {
  const explicitWeight = normalizeFontWeight(run.fontWeight);
  // 粗体片段不会比所在主题的字重更细，也至少达到 700。
  const weight = run.bold
    ? Math.max(explicitWeight ?? base.fontWeight, base.fontWeight, 700)
    : (explicitWeight ?? base.fontWeight);
  const color = typeof run.color === "string" ? normalizeOpaqueHexColor(run.color) : null;
  const highlight = typeof run.highlight === "string" ? normalizeOpaqueHexColor(run.highlight) : null;
  return {
    fontFamily: normalizeFontFamily(run.fontFamily) ?? base.fontFamily,
    fontSize: normalizeFontSize(run.fontSize) ?? base.fontSize,
    fontWeight: weight,
    color: color ?? base.color,
    ...(highlight === null ? {} : { highlight }),
  };
}
