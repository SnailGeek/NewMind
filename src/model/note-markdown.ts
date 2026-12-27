import type { TextSpan } from "./document";
import { normalizeOpaqueHexColor } from "./topic-style";
import {
  normalizeFontFamily,
  normalizeFontSize,
  normalizeFontWeight,
} from "./typography";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeAttribute(text: string): string {
  return escapeHtml(text).replace(/'/g, "&#39;");
}

/**
 * `noteSpans` 的文字来自 XMind 纯文本，语义是“字面文字”。
 * 折叠进 Markdown 后 Obsidian 仍会解析行内语法，所以除了 HTML 转义，
 * 还要把 Markdown 标点编码成字符实体，避免 `[[x]]`、`*x*` 等被意外解释。
 */
function escapeSpanText(text: string, startOfLine: boolean): string {
  const entities: Record<string, string> = {
    "\\": "&#92;",
    "*": "&#42;",
    "_": "&#95;",
    "`": "&#96;",
    "[": "&#91;",
    "]": "&#93;",
    "#": "&#35;",
    "|": "&#124;",
    "~": "&#126;",
  };
  return text
    .split("\n")
    .map((line, index) => {
      let escaped = escapeHtml(line).replace(/[\\*_`\[\]#|~]/g, (char) => entities[char] ?? char);
      if (index === 0 ? startOfLine : true) {
        escaped = escaped
          .replace(/^([ \t]*)([-+])(?=\s)/, (_match, space: string, marker: string) =>
            `${space}${marker === "-" ? "&#45;" : "&#43;"}`,
          )
          .replace(/^([ \t]*\d+)\.(?=\s)/, "$1&#46;");
      }
      return escaped;
    })
    .join("<br>");
}

/**
 * 备注的 Markdown 视图源。
 *
 * 原生备注以 `note` 里的 Markdown 原文为准；`noteSpans` 只用于 P1-3 的
 * XMind 行内样式往返，渲染/编辑前会折叠成行内 Markdown（HTML）标签，
 * 这样旧的富文本备注在 Obsidian 里仍按同一外观显示，保存后自然落成 Markdown。
 */
export function noteMarkdownSource(note: string | undefined, noteSpans?: TextSpan[]): string {
  const text = note ?? "";
  if (noteSpans === undefined || noteSpans.length === 0) return text;
  if (noteSpans.map((span) => span.text).join("") !== text) return text;
  return spansToInlineMarkdown(noteSpans);
}

/** 把一段富文本分段转成可在 Obsidian Markdown 中渲染的行内 HTML。 */
export function spansToInlineMarkdown(spans: TextSpan[]): string {
  const parts: string[] = [];
  let startOfLine = true;
  for (const span of spans) {
    if (span.text === "") continue;
    let content = escapeSpanText(span.text, startOfLine);
    startOfLine = span.text.endsWith("\n");
    if (span.bold === true) content = `<strong>${content}</strong>`;
    if (span.italic === true) content = `<em>${content}</em>`;
    if (span.underline === true) content = `<u>${content}</u>`;
    if (span.strike === true) content = `<s>${content}</s>`;

    const styles: string[] = [];
    if (span.color !== undefined) {
      const color = normalizeOpaqueHexColor(span.color);
      if (color) styles.push(`color:${color}`);
    }
    if (span.highlight !== undefined) {
      const highlight = normalizeOpaqueHexColor(span.highlight);
      if (highlight) styles.push(`background-color:${highlight}`);
    }
    if (span.fontSize !== undefined) {
      const size = normalizeFontSize(span.fontSize);
      if (size !== undefined) styles.push(`font-size:${size}px`);
    }
    if (span.fontFamily !== undefined) {
      const family = normalizeFontFamily(span.fontFamily);
      if (family !== undefined) styles.push(`font-family:${escapeAttribute(family)}`);
    }
    if (span.fontWeight !== undefined) {
      const weight = normalizeFontWeight(span.fontWeight);
      if (weight !== undefined) styles.push(`font-weight:${weight}`);
    }
    if (styles.length > 0) content = `<span style="${styles.join(";")}">${content}</span>`;
    parts.push(content);
  }
  return parts.join("");
}
