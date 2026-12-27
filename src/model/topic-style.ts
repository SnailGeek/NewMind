import type { NewMindNode, TopicStyle } from "./document";

export type TopicShape = NonNullable<TopicStyle["shape"]>;
export type TopicAlign = NonNullable<TopicStyle["align"]>;

/** 主题样式字段的固定顺序：快照、比较与批量补丁共用。 */
export const TOPIC_STYLE_FIELDS = [
  "fill",
  "textColor",
  "borderColor",
  "borderWidth",
  "shape",
  "fontFamily",
  "fontSize",
  "fontWeight",
  "align",
] as const satisfies ReadonlyArray<keyof TopicStyle>;

/** 画布、面板和导出共用的主题样式解析规则。 */
export const TOPIC_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
export const DEFAULT_BORDER_WIDTH = 2;
export const MIN_BORDER_WIDTH = 1;
export const MAX_BORDER_WIDTH = 12;

export type ResolvedTopicStyle = {
  fill: string;
  textColor: string;
  borderColor: string;
  borderWidth: number;
  borderEnabled: boolean;
  shape: TopicShape;
  align: TopicAlign;
};

export function isOpaqueHexColor(value: unknown): value is string {
  return typeof value === "string" && TOPIC_COLOR_PATTERN.test(value);
}

export function normalizeOpaqueHexColor(value: string): string | null {
  return isOpaqueHexColor(value) ? value.toUpperCase() : null;
}

export function isEditableBorderWidth(value: number): boolean {
  return Number.isInteger(value) && value >= MIN_BORDER_WIDTH && value <= MAX_BORDER_WIDTH;
}

export function isSupportedTopicShape(value: unknown): value is TopicShape {
  return value === "rounded" || value === "rect" || value === "ellipse";
}

export function isSupportedTopicAlign(value: unknown): value is TopicAlign {
  return value === "left" || value === "center" || value === "right";
}

export function resolveTopicStyle(
  node: Pick<NewMindNode, "style">,
  defaults: { fill: string; textColor: string },
): ResolvedTopicStyle {
  const style = node.style ?? {};
  const fill = isOpaqueHexColor(style.fill) ? style.fill : defaults.fill;
  const textColor = isOpaqueHexColor(style.textColor) ? style.textColor : defaults.textColor;
  const explicitBorderColor = isOpaqueHexColor(style.borderColor) ? style.borderColor : undefined;
  const explicitBorderWidth =
    typeof style.borderWidth === "number" && Number.isFinite(style.borderWidth) && style.borderWidth > 0
      ? style.borderWidth
      : undefined;
  return {
    fill,
    textColor,
    borderColor: explicitBorderColor ?? textColor,
    borderWidth: explicitBorderWidth ?? DEFAULT_BORDER_WIDTH,
    borderEnabled: explicitBorderColor !== undefined || explicitBorderWidth !== undefined,
    shape: isSupportedTopicShape(style.shape) ? style.shape : "rounded",
    align: isSupportedTopicAlign(style.align) ? style.align : "center",
  };
}
