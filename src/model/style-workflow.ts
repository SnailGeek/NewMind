import { activeSheet, type NewMindDocument, type NewMindNode, type TopicStyle } from "./document";
import { TOPIC_STYLE_FIELDS } from "./topic-style";

/**
 * 样式工作流的纯规则：快速样式预设、显式样式快照、以及「更新到同层/子树」的范围解析。
 * 这些规则不读写 UI，也不在调用之间共享可变引用；ChartStore 与视图都消费同一份定义。
 */

export type QuickStyleId = "classic" | "ocean" | "mint" | "amber" | "rose" | "ink";

export type QuickStylePreset = {
  id: QuickStyleId;
  label: string;
  description: string;
  /** 只包含外观字段；排版字段（字体族/字号/字重）保持主题的显式覆盖不变。 */
  style: TopicStyle;
};

export const QUICK_STYLE_PRESETS: readonly QuickStylePreset[] = [
  {
    id: "classic",
    label: "经典白",
    description: "白底深字、灰边圆角",
    style: { fill: "#FFFFFF", textColor: "#1F2937", borderColor: "#9CA3AF", borderWidth: 2, shape: "rounded" },
  },
  {
    id: "ocean",
    label: "深海蓝",
    description: "深蓝底白字、亮蓝边圆角",
    style: { fill: "#1E3A8A", textColor: "#FFFFFF", borderColor: "#60A5FA", borderWidth: 2, shape: "rounded" },
  },
  {
    id: "mint",
    label: "薄荷绿",
    description: "浅绿底深绿字、绿色边框",
    style: { fill: "#D1FAE5", textColor: "#065F46", borderColor: "#10B981", borderWidth: 2, shape: "rounded" },
  },
  {
    id: "amber",
    label: "琥珀黄",
    description: "浅黄底深棕字、琥珀边框直角",
    style: { fill: "#FEF3C7", textColor: "#92400E", borderColor: "#F59E0B", borderWidth: 2, shape: "rect" },
  },
  {
    id: "rose",
    label: "玫瑰红",
    description: "玫红底白字、浅红边圆角",
    style: { fill: "#BE123C", textColor: "#FFFFFF", borderColor: "#FDA4AF", borderWidth: 2, shape: "rounded" },
  },
  {
    id: "ink",
    label: "极简黑",
    description: "近黑底白字、灰色细边直角",
    style: { fill: "#111827", textColor: "#F9FAFB", borderColor: "#6B7280", borderWidth: 1, shape: "rect" },
  },
];

export function findQuickStylePreset(id: string): QuickStylePreset | undefined {
  return QUICK_STYLE_PRESETS.find((preset) => preset.id === id);
}

/**
 * 把任意样式对象收敛为只含已知字段、按固定顺序排列的独立快照。
 * TopicStyle 的字段值都是原始类型，逐字段复制即与来源对象完全脱钩。
 */
export function canonicalTopicStyle(style?: TopicStyle | null): TopicStyle {
  const result: Record<string, unknown> = {};
  if (!style) return result as TopicStyle;
  for (const field of TOPIC_STYLE_FIELDS) {
    const value = style[field];
    if (value !== undefined && value !== null) result[field] = value;
  }
  return result as TopicStyle;
}

/** 忽略字段插入顺序与空值后的样式相等判断。 */
export function topicStylesEqual(left?: TopicStyle | null, right?: TopicStyle | null): boolean {
  const a = canonicalTopicStyle(left);
  const b = canonicalTopicStyle(right);
  return TOPIC_STYLE_FIELDS.every((field) => a[field] === b[field]);
}

/** 将局部补丁合并到样式上；undefined/null 删除对应字段。总是返回新对象。 */
export function mergeTopicStyle(base: TopicStyle | undefined, patch: TopicStylePatch): TopicStyle {
  const merged = canonicalTopicStyle(base) as Record<string, unknown>;
  for (const field of TOPIC_STYLE_FIELDS) {
    if (!(field in patch)) continue;
    const value = patch[field];
    if (value === undefined || value === null) delete merged[field];
    else merged[field] = value;
  }
  return merged as TopicStyle;
}

export type StyleScope = "same-level" | "subtree";

/** 局部样式补丁：null 表示删除该字段（与 undefined 等价，便于调用方显式清除）。 */
export type TopicStylePatch = {
  [K in keyof TopicStyle]?: TopicStyle[K] | null;
};

type TopicLocation = {
  node: NewMindNode;
  parent: NewMindNode | null;
  fromFloating: boolean;
};

function locateInTree(
  node: NewMindNode,
  id: string,
  parent: NewMindNode | null,
  fromFloating: boolean,
): TopicLocation | null {
  if (node.id === id) return { node, parent, fromFloating };
  for (const child of node.children) {
    const found = locateInTree(child, id, node, fromFloating);
    if (found) return found;
  }
  return null;
}

function locateTopic(document: NewMindDocument, id: string): TopicLocation | null {
  const inTree = locateInTree(document.root, id, null, false);
  if (inTree) return inTree;
  for (const floating of activeSheet(document).floating ?? []) {
    const found = locateInTree(floating, id, null, true);
    if (found) return found;
  }
  return null;
}

/**
 * 「更新到同层/子树」的目标范围（按稳定顺序返回 id，包含来源自身）：
 * - same-level：有父主题时是同一父主题的全部子主题；中心主题只有自己；
 *   浮动层顶部的浮动主题互为同层；浮动主题的后代仍按各自父主题取同层兄弟。
 * - subtree：来源及其全部后代，不含标注（标注不参与主题样式编辑）。
 */
export function resolveStyleScopeIds(
  document: NewMindDocument,
  sourceId: string,
  scope: StyleScope,
): string[] {
  const location = locateTopic(document, sourceId);
  if (!location) return [];
  if (scope === "same-level") {
    if (location.parent) return location.parent.children.map((child) => child.id);
    if (location.fromFloating) return (activeSheet(document).floating ?? []).map((node) => node.id);
    return [location.node.id];
  }
  const ids: string[] = [];
  const collect = (node: NewMindNode): void => {
    ids.push(node.id);
    for (const child of node.children) collect(child);
  };
  collect(location.node);
  return ids;
}
