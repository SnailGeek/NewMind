import {
  activeRoot,
  activeSheet,
  cloneDocument,
  type NewMindDocument,
  type NewMindNode,
} from "./document";

export type SearchScope = "all" | "topic" | "note";
export type TodoFilter = "any" | "done" | "open" | "has" | "none";

export type SearchOptions = {
  query: string;
  caseSensitive?: boolean;
  wholeWord?: boolean;
  scope?: SearchScope;
};

export type TopicFilter = {
  /** 空 / undefined 不限；"__any__" 表示有任何标记；其他值是 MARKERS 的 id。 */
  markerId?: string | null;
  /** 全部都要命中的标签（AND，大小写不敏感）。 */
  labels?: string[];
  todo?: TodoFilter;
};

export type TopicRecord = {
  id: string;
  node: NewMindNode;
  parentId: string | null;
};

/** 与画布/大纲同一顺序（深度优先，先子主题后标注；再活动 Sheet 的浮动主题）。 */
export function collectTopics(document: NewMindDocument): TopicRecord[] {
  const records: TopicRecord[] = [];
  const visit = (node: NewMindNode, parentId: string | null): void => {
    records.push({ id: node.id, node, parentId });
    for (const child of node.children) visit(child, node.id);
    if (node.callout) visit(node.callout, node.id);
  };
  visit(activeRoot(document), null);
  for (const floating of activeSheet(document).floating ?? []) visit(floating, null);
  return records;
}

export function parseLabelList(text: string): string[] {
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const part of text.split(/[,，]/)) {
    const label = part.trim();
    if (label === "") continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    labels.push(label);
  }
  return labels;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildRegex(options: SearchOptions, global: boolean): RegExp | null {
  const needle = options.query.trim();
  if (needle === "") return null;
  let source = escapeRegExp(needle);
  if (options.wholeWord) {
    // 用 Unicode 字母/数字/下划线定义“词”，中文连续汉字因此视为一个词。
    source = `(?<![\\p{L}\\p{N}_])${source}(?![\\p{L}\\p{N}_])`;
  }
  const flags = `${global ? "g" : ""}${options.caseSensitive ? "" : "i"}u`;
  try {
    return new RegExp(source, flags);
  } catch {
    // 极端运行环境不支持 Unicode 属性转义时退回普通子串匹配。
    return new RegExp(escapeRegExp(needle), `${global ? "g" : ""}${options.caseSensitive ? "" : "i"}`);
  }
}

export function textMatchesSearch(text: string, options: SearchOptions): boolean {
  const regex = buildRegex(options, false);
  return regex !== null && regex.test(text);
}

export function hasTopicFilter(filter: TopicFilter): boolean {
  const markerId = filter.markerId?.trim() ?? "";
  const labels = filter.labels ?? [];
  return markerId !== "" || labels.length > 0 || (filter.todo !== undefined && filter.todo !== "any");
}

export function hasSearchCriteria(search: SearchOptions, filter: TopicFilter): boolean {
  return search.query.trim() !== "" || hasTopicFilter(filter);
}

export function nodeMatchesFilter(node: NewMindNode, filter: TopicFilter): boolean {
  const markerId = filter.markerId?.trim() ?? "";
  if (markerId === "__any__") {
    if ((node.markers ?? []).length === 0) return false;
  } else if (markerId !== "") {
    if (!(node.markers ?? []).includes(markerId)) return false;
  }
  const labels = (filter.labels ?? []).map((label) => label.trim().toLowerCase()).filter((label) => label !== "");
  if (labels.length > 0) {
    const nodeLabels = (node.labels ?? []).map((label) => label.trim().toLowerCase());
    if (!labels.every((label) => nodeLabels.includes(label))) return false;
  }
  const todo = filter.todo ?? "any";
  if (todo === "done" && node.todo !== true) return false;
  if (todo === "open" && node.todo !== false) return false;
  if (todo === "has" && node.todo === undefined) return false;
  if (todo === "none" && node.todo !== undefined) return false;
  return true;
}

export function nodeMatchesCriteria(
  node: NewMindNode,
  search: SearchOptions,
  filter: TopicFilter,
): boolean {
  const hasQuery = search.query.trim() !== "";
  if (hasQuery) {
    const scope = search.scope ?? "all";
    const textHit = scope !== "note" && textMatchesSearch(node.text, search);
    const noteHit =
      scope !== "topic" && node.note !== undefined && textMatchesSearch(node.note, search);
    if (!textHit && !noteHit) return false;
  }
  return nodeMatchesFilter(node, filter);
}

/** 纯函数筛选底座：查询为空时只看结构筛选；查询与结构筛选都没有时返回空（没有筛选）。 */
export function matchTopicRecords(
  records: TopicRecord[],
  search: SearchOptions,
  filter: TopicFilter,
): string[] {
  if (!hasSearchCriteria(search, filter)) return [];
  return records
    .filter((record) => nodeMatchesCriteria(record.node, search, filter))
    .map((record) => record.id);
}

/** 命中主题 + 它们的祖先（保留树结构上下文），按 records 顺序返回。 */
export function visibleIdsForMatches(records: TopicRecord[], matchIds: string[]): string[] {
  const byId = new Map(records.map((record) => [record.id, record]));
  const visible = new Set<string>(matchIds);
  for (const id of matchIds) {
    let parentId = byId.get(id)?.parentId ?? null;
    while (parentId && !visible.has(parentId)) {
      visible.add(parentId);
      parentId = byId.get(parentId)?.parentId ?? null;
    }
  }
  return records.filter((record) => visible.has(record.id)).map((record) => record.id);
}

export type ReplaceResult = {
  text: string;
  count: number;
};

/** 替换时用函数替换避免 `$&` 等特殊 replacement 语法；大小写/全词与查找一致。 */
export function replaceInText(
  text: string,
  query: string,
  replacement: string,
  options: Pick<SearchOptions, "caseSensitive" | "wholeWord"> = {},
): ReplaceResult {
  const regex = buildRegex(
    {
      query,
      ...(options.caseSensitive === undefined ? {} : { caseSensitive: options.caseSensitive }),
      ...(options.wholeWord === undefined ? {} : { wholeWord: options.wholeWord }),
    },
    true,
  );
  if (regex === null) return { text, count: 0 };
  let count = 0;
  const next = text.replace(regex, () => {
    count += 1;
    return replacement;
  });
  return { text: next, count };
}

export function allDocumentLabels(records: TopicRecord[]): string[] {
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const record of records) {
    for (const label of record.node.labels ?? []) {
      const trimmed = label.trim();
      if (trimmed === "") continue;
      const key = trimmed.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      labels.push(trimmed);
    }
  }
  return labels;
}

/**
 * 为“仅显示匹配分支”生成只含可见主题（命中+祖先+根）的布局文档。
 * 概要范围与裁剪后的子主题索引不再对应，筛选视图里省略概要；关系线/外框/嵌入只保留可见端点。
 */
export function isolateDocument(document: NewMindDocument, visibleIds: Iterable<string>): NewMindDocument {
  const visible = new Set(visibleIds);
  const clone = cloneDocument(document);
  const root = activeRoot(clone);
  visible.add(root.id);
  const prune = (node: NewMindNode): void => {
    node.children = node.children.filter((child) => visible.has(child.id));
    for (const child of node.children) prune(child);
    if (node.summaries !== undefined) delete node.summaries;
    if (node.callout !== undefined) {
      if (visible.has(node.callout.id)) prune(node.callout);
      else delete node.callout;
    }
  };
  prune(root);
  const sheet = activeSheet(clone);
  if (sheet.floating !== undefined) {
    sheet.floating = sheet.floating.filter((node) => visible.has(node.id));
    for (const floating of sheet.floating) prune(floating);
    if (sheet.floating.length === 0) delete sheet.floating;
  }
  if (sheet.relationships !== undefined) {
    const relationships = sheet.relationships.filter(
      (relationship) => visible.has(relationship.fromId) && visible.has(relationship.toId),
    );
    if (relationships.length > 0) sheet.relationships = relationships;
    else delete sheet.relationships;
  }
  if (sheet.boundaries !== undefined) {
    const boundaries = sheet.boundaries
      .map((boundary) => ({
        ...boundary,
        topicIds: boundary.topicIds.filter((id) => visible.has(id)),
      }))
      .filter((boundary) => boundary.topicIds.length > 0);
    if (boundaries.length > 0) sheet.boundaries = boundaries;
    else delete sheet.boundaries;
  }
  return clone;
}
