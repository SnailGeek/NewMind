import type { TextSpan } from "./document";

export type RichTextMark = {
  [K in "bold" | "italic" | "underline" | "strike" | "color" | "highlight" | "fontSize" | "fontFamily" | "fontWeight"]?:
    | TextSpan[K]
    | undefined;
};

type Segment = TextSpan;

const MARK_KEYS: (keyof RichTextMark)[] = [
  "bold",
  "italic",
  "underline",
  "strike",
  "color",
  "highlight",
  "fontSize",
  "fontFamily",
  "fontWeight",
];

function styleOf(span: TextSpan): RichTextMark {
  const style: RichTextMark = {};
  for (const key of MARK_KEYS) {
    const value = span[key];
    if (value !== undefined) (style as Record<string, unknown>)[key] = value;
  }
  return style;
}

function sameStyle(a: RichTextMark, b: RichTextMark): boolean {
  return MARK_KEYS.every((key) => a[key] === b[key]);
}

function hasAnyStyle(style: RichTextMark): boolean {
  return MARK_KEYS.some((key) => style[key] !== undefined);
}

function styleWithMark(style: RichTextMark, mark: RichTextMark): RichTextMark {
  const next: RichTextMark = { ...style };
  for (const key of MARK_KEYS) {
    if (!(key in mark)) continue;
    const value = mark[key];
    if (value === undefined || value === false) delete next[key];
    else (next as Record<string, unknown>)[key] = value;
  }
  return next;
}

function spanOf(text: string, style: RichTextMark): TextSpan {
  const span: TextSpan = { text };
  for (const key of MARK_KEYS) {
    const value = style[key];
    if (value !== undefined) (span as Record<string, unknown>)[key] = value;
  }
  return span;
}

/**
 * 把节点现有的 spans 切成覆盖 [0, text.length) 的连续段；没有 spans 时整段无样式。
 * 不在 spans 里的字符按无样式处理，保证任何文字都归属到某个段。
 */
function toSegments(spans: TextSpan[] | undefined, text: string): Segment[] {
  const segments: Segment[] = [];
  let cursor = 0;
  for (const span of spans ?? []) {
    if (cursor < 0 || cursor > text.length) break;
    const end = Math.min(text.length, cursor + span.text.length);
    if (end > cursor) segments.push(spanOf(text.slice(cursor, end), styleOf(span)));
    cursor = end;
    if (cursor >= text.length) break;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor) });
  return segments;
}

function merge(segments: Segment[]): Segment[] {
  const merged: Segment[] = [];
  for (const segment of segments) {
    if (segment.text === "") continue;
    const previous = merged[merged.length - 1];
    if (previous && sameStyle(styleOf(previous), styleOf(segment))) {
      previous.text += segment.text;
    } else {
      merged.push({ ...segment });
    }
  }
  return merged;
}

export function spansToPlainText(spans: TextSpan[]): string {
  return spans.map((span) => span.text).join("");
}

/** 把一段文字按 marks 覆盖，返回新的 spans；全部无样式时返回 undefined。 */
export function applyMark(
  spans: TextSpan[] | undefined,
  text: string,
  start: number,
  end: number,
  mark: RichTextMark,
): TextSpan[] | undefined {
  if (start === end) {
    start = 0;
    end = text.length;
  }
  const from = Math.max(0, Math.min(start, end, text.length));
  const to = Math.min(text.length, Math.max(start, end));
  const segments = toSegments(spans, text);
  const result: Segment[] = [];
  let cursor = 0;
  for (const segment of segments) {
    const segmentEnd = cursor + segment.text.length;
    if (segmentEnd <= from || cursor >= to) {
      result.push(segment);
    } else {
      if (cursor < from) result.push({ ...segment, text: text.slice(cursor, from) });
      const overlapStart = Math.max(cursor, from);
      const overlapEnd = Math.min(segmentEnd, to);
      result.push(spanOf(text.slice(overlapStart, overlapEnd), styleWithMark(styleOf(segment), mark)));
      if (segmentEnd > to) result.push({ ...segment, text: text.slice(to, segmentEnd) });
    }
    cursor = segmentEnd;
  }
  const cleaned = merge(result.filter((segment) => segment.text.length > 0));
  if (!cleaned.some((segment) => hasAnyStyle(styleOf(segment)))) return undefined;
  return cleaned;
}

const TRUTHY_MARK_KEYS: (keyof RichTextMark)[] = ["bold", "italic", "underline", "strike"];

/**
 * 选中范围内该标记是否已经全部打开；是则关闭，否则打开。
 * 空选区按整段处理，方便先选主题再点工具栏。
 */
export function toggleMark(
  spans: TextSpan[] | undefined,
  text: string,
  start: number,
  end: number,
  mark: RichTextMark,
): TextSpan[] | undefined {
  const key = TRUTHY_MARK_KEYS.find((candidate) => candidate in mark);
  if (!key) return applyMark(spans, text, start, end, mark);
  const from = Math.max(0, Math.min(start, end, text.length));
  const to = Math.min(text.length, Math.max(start, end));
  const selected: Segment[] = [];
  let cursor = 0;
  for (const segment of toSegments(spans, text)) {
    const segmentStart = cursor;
    const segmentEnd = cursor + segment.text.length;
    cursor = segmentEnd;
    if (segmentEnd > from && segmentStart < to) selected.push(segment);
  }
  const allOn = selected.length > 0 && selected.every((segment) => segment[key] === true);
  return applyMark(spans, text, from, to, { ...mark, [key]: !allOn } as RichTextMark);
}

export type SpanRun = {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  color?: string;
  highlight?: string;
  fontSize?: number;
  fontFamily?: string;
  fontWeight?: number | string;
};

/** 取某一行的富文本分段；没有 spans 时返回单个默认分段。 */
export function spansForLine(
  spans: TextSpan[] | undefined,
  text: string,
  lineIndex: number,
): SpanRun[] {
  const lines = text.split("\n");
  const line = lines[lineIndex] ?? "";
  let offset = 0;
  for (let index = 0; index < lineIndex; index += 1) offset += (lines[index]?.length ?? 0) + 1;
  if (!spans || spans.length === 0) {
    return [{ text: line, bold: false, italic: false, underline: false, strike: false }];
  }
  const runs: SpanRun[] = [];
  let cursor = 0;
  const end = offset + line.length;
  for (const span of spans) {
    const spanStart = cursor;
    const spanEnd = cursor + span.text.length;
    cursor = spanEnd;
    const from = Math.max(spanStart, offset);
    const to = Math.min(spanEnd, end);
    if (to <= from) continue;
    runs.push({
      text: text.slice(from, to),
      bold: span.bold === true,
      italic: span.italic === true,
      underline: span.underline === true,
      strike: span.strike === true,
      ...(span.color === undefined ? {} : { color: span.color }),
      ...(span.highlight === undefined ? {} : { highlight: span.highlight }),
      ...(span.fontSize === undefined ? {} : { fontSize: span.fontSize }),
      ...(span.fontFamily === undefined ? {} : { fontFamily: span.fontFamily }),
      ...(span.fontWeight === undefined ? {} : { fontWeight: span.fontWeight }),
    });
  }
  return runs.length > 0 ? runs : [{ text: line, bold: false, italic: false, underline: false, strike: false }];
}
