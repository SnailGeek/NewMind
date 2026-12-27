import type { TextSpan } from "./document";
import { normalizeOpaqueHexColor } from "./topic-style";
import {
  normalizeFontFamily,
  normalizeFontSize,
  normalizeFontWeight,
} from "./typography";

export type XMindNoteIssue = {
  reason: string;
  preserved: string;
};

export type ExportedXMindNotes = {
  notes?: {
    plain?: { content: string };
    realHTML?: { content: string };
  };
  issues: XMindNoteIssue[];
};

export type ImportedXMindNotes = {
  note?: string;
  noteSpans?: TextSpan[];
  issues: XMindNoteIssue[];
};

type Json = Record<string, unknown>;

function asRecord(value: unknown): Json | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : null;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body: string) => {
    if (body.startsWith("#")) {
      const code = body[1]?.toLowerCase() === "x" ? Number.parseInt(body.slice(2), 16) : Number.parseInt(body.slice(1), 10);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        try {
          return String.fromCodePoint(code);
        } catch {
          return match;
        }
      }
      return match;
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? match;
  });
}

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

type HtmlToken =
  | { type: "text"; value: string }
  | { type: "start"; name: string; attrs: Record<string, string>; selfClosing: boolean }
  | { type: "end"; name: string };

const VOID_TAGS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);

function parseAttributes(source: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const pattern = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source)) !== null) {
    const name = match[1]!.toLowerCase();
    const raw = match[2] ?? match[3] ?? match[4] ?? "";
    attrs[name] = decodeEntities(raw);
  }
  return attrs;
}

function tokenizeHtml(html: string): HtmlToken[] {
  const tokens: HtmlToken[] = [];
  let cursor = 0;
  while (cursor < html.length) {
    const lt = html.indexOf("<", cursor);
    if (lt < 0) {
      tokens.push({ type: "text", value: decodeEntities(html.slice(cursor)) });
      break;
    }
    if (lt > cursor) tokens.push({ type: "text", value: decodeEntities(html.slice(cursor, lt)) });
    if (html.startsWith("<!--", lt)) {
      const end = html.indexOf("-->", lt + 4);
      cursor = end < 0 ? html.length : end + 3;
      continue;
    }
    let quote: string | null = null;
    let end = -1;
    for (let index = lt + 1; index < html.length; index += 1) {
      const char = html[index]!;
      if (quote !== null) {
        if (char === quote) quote = null;
      } else if (char === '"' || char === "'") {
        quote = char;
      } else if (char === ">") {
        end = index;
        break;
      }
    }
    if (end < 0) {
      tokens.push({ type: "text", value: decodeEntities(html.slice(lt)) });
      break;
    }
    const inner = html.slice(lt + 1, end).trim();
    cursor = end + 1;
    if (inner === "" || inner.startsWith("!") || inner.startsWith("?")) continue;
    if (inner.startsWith("/")) {
      const name = /^\/\s*([a-zA-Z0-9-]+)/.exec(inner)?.[1]?.toLowerCase();
      if (name) tokens.push({ type: "end", name });
      continue;
    }
    const nameMatch = /^([a-zA-Z][a-zA-Z0-9-]*)/.exec(inner);
    if (!nameMatch) continue;
    const name = nameMatch[1]!.toLowerCase();
    const selfClosingSource = /\/\s*$/.test(inner);
    const attrSource = inner.slice(nameMatch[0].length).replace(/\/\s*$/, "");
    tokens.push({
      type: "start",
      name,
      attrs: parseAttributes(attrSource),
      selfClosing: selfClosingSource || VOID_TAGS.has(name),
    });
  }
  return tokens;
}

function parseCssColor(value: string): string | null {
  const normalized = value.trim().toLowerCase();
  const rgba = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*([0-9.]+%?))?\s*\)$/.exec(normalized);
  if (rgba) {
    const channels = rgba.slice(1, 4).map((part) => Math.max(0, Math.min(255, Number(part))));
    const alpha = rgba[4];
    if (alpha !== undefined) {
      const numeric = alpha.endsWith("%") ? Number(alpha.slice(0, -1)) / 100 : Number(alpha);
      if (!Number.isFinite(numeric) || numeric < 1) return null;
    }
    return `#${channels.map((part) => part.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
  }
  if (/^#[0-9a-f]{6}ff$/.test(normalized)) return normalized.slice(0, 7).toUpperCase();
  if (/^#[0-9a-f]{6}$/.test(normalized)) return normalized.toUpperCase();
  if (/^#[0-9a-f]{3}$/.test(normalized)) {
    return `#${normalized.slice(1).split("").map((char) => char + char).join("").toUpperCase()}`;
  }
  return normalizeOpaqueHexColor(normalized);
}

function parseCssLength(value: string): number | undefined {
  const match = /^(\d+(?:\.\d+)?)\s*(pt|px)?$/i.exec(value.trim());
  if (!match) return undefined;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount)) return undefined;
  return normalizeFontSize(match[2]?.toLowerCase() === "pt" ? amount * (96 / 72) : amount);
}

type InlineStyle = Pick<
  TextSpan,
  "bold" | "italic" | "underline" | "strike" | "color" | "highlight" | "fontSize" | "fontFamily" | "fontWeight"
>;

type InlineStyleResult = {
  style: InlineStyle;
  issues: string[];
};

function parseInlineCss(css: string): InlineStyleResult {
  const style: InlineStyle = {};
  const issues: string[] = [];
  for (const declaration of css.split(";")) {
    const colon = declaration.indexOf(":");
    if (colon < 0) continue;
    const property = declaration.slice(0, colon).trim().toLowerCase();
    const value = declaration.slice(colon + 1).trim();
    if (property === "" || value === "") continue;
    switch (property) {
      case "color":
      case "background-color": {
        const color = parseCssColor(value);
        if (!color) issues.push("行内颜色格式不受支持，已降级");
        else if (property === "color") style.color = color;
        else style.highlight = color;
        break;
      }
      case "font-size": {
        const size = parseCssLength(value);
        if (size === undefined) issues.push("行内字号格式不受支持，已降级");
        else style.fontSize = size;
        break;
      }
      case "font-family": {
        const family = normalizeFontFamily(value.replace(/^['"]|['"]$/g, "").split(",")[0]?.trim() ?? "");
        if (family === undefined) issues.push("行内字体格式不受支持，已降级");
        else style.fontFamily = family;
        break;
      }
      case "font-weight": {
        const weight = normalizeFontWeight(value);
        if (weight === undefined) issues.push("行内字重格式不受支持，已降级");
        else style.fontWeight = weight;
        break;
      }
      case "font-style": {
        const normalized = value.toLowerCase();
        if (normalized === "italic" || normalized === "oblique") style.italic = true;
        else if (normalized !== "normal") issues.push("行内字体样式不受支持，已降级");
        break;
      }
      case "text-decoration":
      case "text-decoration-line": {
        for (const token of value.toLowerCase().split(/\s+/)) {
          if (token === "underline") style.underline = true;
          else if (token === "line-through") style.strike = true;
          else if (token !== "" && token !== "none") issues.push("行内文字装饰不受支持，已降级");
        }
        break;
      }
      case "background": {
        const color = parseCssColor(value);
        if (color) style.highlight = color;
        else issues.push("行内背景样式不受支持，已降级");
        break;
      }
      case "font": {
        issues.push("行内 font 简写样式不受支持，已降级");
        break;
      }
      default:
        issues.push("部分行内样式属性不受支持，已降级");
    }
  }
  return { style, issues };
}

function mergeInlineStyles(styles: InlineStyle[]): InlineStyle {
  const merged: InlineStyle = {};
  for (const style of styles) {
    for (const key of Object.keys(style) as Array<keyof InlineStyle>) {
      const value = style[key];
      if (value !== undefined) (merged as Record<string, unknown>)[key] = value;
    }
  }
  return merged;
}

function sameInlineStyle(a: InlineStyle, b: InlineStyle): boolean {
  const keys: Array<keyof InlineStyle> = [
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
  return keys.every((key) => a[key] === b[key]);
}

function inlineStyleToSpanStyle(style: InlineStyle): InlineStyle {
  const result: InlineStyle = {};
  for (const key of Object.keys(style) as Array<keyof InlineStyle>) {
    const value = style[key];
    if (value !== undefined) (result as Record<string, unknown>)[key] = value;
  }
  return result;
}

const INLINE_TAGS = new Set([
  "p",
  "div",
  "br",
  "span",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "strike",
  "del",
  "font",
]);

function isInlineOnly(tokens: HtmlToken[]): boolean {
  return tokens.every((token) => token.type !== "start" || INLINE_TAGS.has(token.name));
}

function tagInlineStyle(token: Extract<HtmlToken, { type: "start" }>): InlineStyleResult {
  const style: InlineStyle = {};
  const issues: string[] = [];
  switch (token.name) {
    case "strong":
    case "b":
      style.bold = true;
      break;
    case "em":
    case "i":
      style.italic = true;
      break;
    case "u":
      style.underline = true;
      break;
    case "s":
    case "strike":
    case "del":
      style.strike = true;
      break;
    case "font": {
      if (token.attrs.color) {
        const color = parseCssColor(token.attrs.color);
        if (color) style.color = color;
        else issues.push("行内颜色格式不受支持，已降级");
      }
      if (token.attrs.face) {
        const family = normalizeFontFamily(token.attrs.face);
        if (family) style.fontFamily = family;
        else issues.push("行内字体格式不受支持，已降级");
      }
      if (token.attrs.size) issues.push("旧式字号属性不受支持，已降级");
      break;
    }
    default:
      break;
  }
  if (token.attrs.style) {
    const parsed = parseInlineCss(token.attrs.style);
    Object.assign(style, parsed.style);
    issues.push(...parsed.issues);
  }
  return { style, issues };
}

function normalizePlain(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .trim();
}

type InlineResult = {
  plain: string;
  spans?: TextSpan[];
  issues: string[];
};

function convertInlineHtml(tokens: HtmlToken[]): InlineResult {
  const plainParts: string[] = [];
  const segments: Array<{ text: string; style: InlineStyle }> = [];
  const styleStack: InlineStyle[] = [];
  const issues = new Set<string>();
  let atLineStart = true;
  let lastWasBreak = false;

  const activeStyle = (): InlineStyle => mergeInlineStyles(styleStack);
  const append = (text: string): void => {
    if (text === "") return;
    plainParts.push(text);
    segments.push({ text, style: activeStyle() });
  };
  const appendLineBreak = (): void => {
    if (lastWasBreak) return;
    append("\n");
    atLineStart = true;
    lastWasBreak = true;
  };
  const appendText = (raw: string): void => {
    const collapsed = raw.replace(/\s+/g, " ");
    if (collapsed === "") return;
    let text = collapsed;
    if (atLineStart) text = text.replace(/^ +/, "");
    if (text === "") return;
    append(text);
    atLineStart = false;
    lastWasBreak = false;
  };

  for (const token of tokens) {
    if (token.type === "text") {
      appendText(token.value);
      continue;
    }
    if (token.type === "start") {
      if (token.name === "br") {
        appendLineBreak();
        continue;
      }
      if (token.name === "p" || token.name === "div") {
        if (plainParts.length > 0 && !lastWasBreak) appendLineBreak();
      }
      const parsed = tagInlineStyle(token);
      parsed.issues.forEach((issue) => issues.add(issue));
      if (!token.selfClosing) styleStack.push(parsed.style);
      continue;
    }
    if (token.name === "p" || token.name === "div") {
      if (plainParts.length > 0 && !lastWasBreak) appendLineBreak();
    }
    if (styleStack.length > 0) styleStack.pop();
  }

  const plain = normalizePlain(plainParts.join(""));
  // 重新剪裁两端空白，保证 spans 与最终 plain 字符级一致。
  const trimmedSegments: Array<{ text: string; style: InlineStyle }> = [];
  let started = false;
  for (const segment of segments) {
    let text = segment.text;
    if (!started) {
      text = text.replace(/^\s+/, "");
      if (text !== "") started = true;
    }
    if (text !== "") trimmedSegments.push({ text, style: segment.style });
  }
  while (trimmedSegments.length > 0) {
    const last = trimmedSegments[trimmedSegments.length - 1]!;
    const trimmed = last.text.replace(/\s+$/, "");
    if (trimmed === "") trimmedSegments.pop();
    else {
      last.text = trimmed;
      break;
    }
  }
  // 去掉行尾空格，与 normalizePlain 的清理保持一致。
  for (const segment of trimmedSegments) {
    segment.text = segment.text.replace(/[ \t]+\n/g, "\n");
  }
  const joinedSpans: Array<{ text: string; style: InlineStyle }> = [];
  for (const segment of trimmedSegments) {
    const previous = joinedSpans[joinedSpans.length - 1];
    if (previous && sameInlineStyle(previous.style, segment.style)) previous.text += segment.text;
    else joinedSpans.push({ text: segment.text, style: segment.style });
  }
  const joined = joinedSpans.map((segment) => segment.text).join("");
  if (normalizePlain(joined) !== plain) {
    return { plain, issues: [...issues] };
  }
  const styled = joinedSpans.some((segment) => Object.keys(inlineStyleToSpanStyle(segment.style)).length > 0);
  const spans = styled
    ? joinedSpans.map((segment) => ({ text: segment.text, ...inlineStyleToSpanStyle(segment.style) }))
    : undefined;
  return { plain, ...(spans === undefined ? {} : { spans }), issues: [...issues] };
}

function htmlToMarkdown(tokens: HtmlToken[]): { markdown: string; issues: string[] } {
  const out: string[] = [];
  const issues = new Set<string>();
  const listStack: Array<{ ordered: boolean; counter: number }> = [];
  const linkStack: string[] = [];
  let preDepth = 0;
  let inCode = false;
  const raw = (): string => out.join("");
  const endsWith = (suffix: string): boolean => raw().endsWith(suffix);
  const pushBlockBreak = (): void => {
    const text = raw();
    if (text === "" || endsWith("\n\n")) return;
    out.push(endsWith("\n") ? "\n" : "\n\n");
  };
  const push = (text: string): void => {
    out.push(text);
  };
  const styledTags = ["span", "font"];
  for (const token of tokens) {
    if (token.type === "text") {
      const text = preDepth > 0 ? token.value : token.value.replace(/\s+/g, " ");
      push(text);
      continue;
    }
    if (token.type === "start") {
      const name = token.name;
      if (name === "br") {
        push("\n");
      } else if (name === "p" || name === "div") {
        pushBlockBreak();
      } else if (/^h[1-6]$/.test(name)) {
        pushBlockBreak();
        push(`${"#".repeat(Number(name[1]))} `);
      } else if (name === "strong" || name === "b") {
        push("**");
      } else if (name === "em" || name === "i") {
        push("*");
      } else if (name === "u") {
        push("<u>");
      } else if (name === "s" || name === "strike" || name === "del") {
        push("~~");
      } else if (name === "code") {
        if (preDepth === 0) {
          inCode = true;
          push("`");
        }
      } else if (name === "pre") {
        pushBlockBreak();
        push("```\n");
        preDepth += 1;
      } else if (name === "blockquote") {
        pushBlockBreak();
        push("> ");
      } else if (name === "ul" || name === "ol") {
        pushBlockBreak();
        listStack.push({ ordered: name === "ol", counter: 1 });
      } else if (name === "li") {
        const list = listStack[listStack.length - 1];
        listStack.push(list ?? { ordered: false, counter: 1 });
        const parent = listStack[listStack.length - 2] ?? list ?? { ordered: false, counter: 1 };
        if (!endsWith("\n")) push("\n");
        const indent = "  ".repeat(Math.max(0, listStack.length - 2));
        if (parent.ordered) {
          push(`${indent}${parent.counter}. `);
          parent.counter += 1;
        } else {
          push(`${indent}- `);
        }
        listStack.pop();
      } else if (name === "a") {
        linkStack.push(token.attrs.href ?? "");
        push("[");
      } else if (name === "img") {
        const alt = token.attrs.alt ?? "";
        push(alt || "[图片]");
        issues.add("图片已省略（保留替代文字）");
      } else if (name === "table") {
        pushBlockBreak();
        issues.add("表格已降级为纯文本");
      } else if (name === "tr") {
        push("\n");
      } else if (name === "td" || name === "th") {
        push(" ");
      } else if (["video", "audio", "iframe", "object", "embed"].includes(name)) {
        issues.add("嵌入内容已省略");
      } else if (styledTags.includes(name)) {
        if (token.attrs.style && token.attrs.style.trim() !== "") {
          issues.add("行内颜色/字体样式已降级为 Markdown");
          parseInlineCss(token.attrs.style).issues.forEach((issue) => issues.add(issue));
        }
        if (token.attrs.color) issues.add("行内颜色/字体样式已降级为 Markdown");
      } else if (name === "hr") {
        pushBlockBreak();
        push("---\n");
      } else if (name !== "html" && name !== "body") {
        issues.add("部分富文本标签已降级为纯文本");
      }
      continue;
    }
    const name = token.name;
    if (name === "p" || name === "div" || /^h[1-6]$/.test(name) || name === "blockquote") {
      push("\n");
    } else if (name === "strong" || name === "b") {
      push("**");
    } else if (name === "em" || name === "i") {
      push("*");
    } else if (name === "u") {
      push("</u>");
    } else if (name === "s" || name === "strike" || name === "del") {
      push("~~");
    } else if (name === "code") {
      if (preDepth === 0 && inCode) {
        push("`");
        inCode = false;
      }
    } else if (name === "pre") {
      preDepth = Math.max(0, preDepth - 1);
      if (!endsWith("\n")) push("\n");
      push("```\n");
    } else if (name === "ul" || name === "ol") {
      listStack.pop();
      push("\n");
    } else if (name === "li") {
      if (!endsWith("\n")) push("\n");
    } else if (name === "a") {
      const link = linkStack.pop();
      if (link !== undefined) {
        if (link.trim() !== "") push(`](${link.trim()})`);
        else push("]");
      }
    } else if (name === "tr") {
      push("\n");
    } else if (name === "td" || name === "th") {
      push(" |");
    } else if (name === "table") {
      pushBlockBreak();
    }
  }
  let markdown = raw().replace(/\r\n?/g, "\n");
  markdown = markdown
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { markdown, issues: [...issues] };
}

function contentOf(value: unknown): string | undefined {
  const record = asRecord(value);
  return typeof record?.content === "string" && record.content.length > 0 ? record.content : undefined;
}

function uniqueIssues(issues: Array<{ reason: string; preserved: string }>): XMindNoteIssue[] {
  const seen = new Set<string>();
  const result: XMindNoteIssue[] = [];
  for (const issue of issues) {
    const key = `${issue.reason}\u0000${issue.preserved}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(issue);
  }
  return result;
}

const MARKDOWN_PATTERN =
  /(^|\n)\s*(#{1,6}\s|[-*+]\s|\d+\.\s|>\s|```)|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\([^)\n]+\)/;

export function exportXMindNotes(note: string | undefined, noteSpans: TextSpan[] | undefined): ExportedXMindNotes {
  if (!note) return { issues: [] };
  const plain = { content: note };
  if (!noteSpans || noteSpans.length === 0) {
    return {
      notes: { plain },
      issues: MARKDOWN_PATTERN.test(note)
        ? [
            {
              reason: "Markdown 备注未转换为 XMind 富文本，已按纯文本写入",
              preserved: "完整 Markdown 原文与换行",
            },
          ]
        : [],
    };
  }
  if (noteSpans.map((span) => span.text).join("") !== note) {
    return {
      notes: { plain },
      issues: [
        {
          reason: "备注富文本分段与纯文本不一致，已只写入纯文本",
          preserved: "备注纯文本",
        },
      ],
    };
  }
  const issues: Array<{ reason: string; preserved: string }> = [];
  let styled = false;
  const htmlParts: string[] = [];
  for (const span of noteSpans) {
    let content = escapeHtml(span.text).replace(/\n/g, "<br>");
    if (content === "") continue;
    const styleBits: string[] = [];
    if (span.bold === true) {
      content = `<strong>${content}</strong>`;
      styled = true;
    }
    if (span.italic === true) {
      content = `<em>${content}</em>`;
      styled = true;
    }
    if (span.underline === true) {
      content = `<u>${content}</u>`;
      styled = true;
    }
    if (span.strike === true) {
      content = `<s>${content}</s>`;
      styled = true;
    }
    if (span.color !== undefined) {
      const color = normalizeOpaqueHexColor(span.color);
      if (color) {
        styleBits.push(`color:${color}`);
        styled = true;
      } else {
        issues.push({ reason: "备注文字颜色格式不受支持，已忽略该颜色", preserved: "备注文字与其他有效样式" });
      }
    }
    if (span.highlight !== undefined) {
      const highlight = normalizeOpaqueHexColor(span.highlight);
      if (highlight) {
        styleBits.push(`background-color:${highlight}`);
        styled = true;
      } else {
        issues.push({ reason: "备注高亮颜色格式不受支持，已忽略该高亮", preserved: "备注文字与其他有效样式" });
      }
    }
    if (span.fontSize !== undefined) {
      const size = normalizeFontSize(span.fontSize);
      if (size !== undefined) {
        styleBits.push(`font-size:${size}px`);
        styled = true;
      } else {
        issues.push({ reason: "备注字号格式不受支持，已忽略该字号", preserved: "备注文字与其他有效样式" });
      }
    }
    if (span.fontFamily !== undefined) {
      const family = normalizeFontFamily(span.fontFamily);
      if (family !== undefined) {
        styleBits.push(`font-family:${escapeAttribute(family)}`);
        styled = true;
      } else {
        issues.push({ reason: "备注字体格式不受支持，已忽略该字体", preserved: "备注文字与其他有效样式" });
      }
    }
    if (span.fontWeight !== undefined) {
      const weight = normalizeFontWeight(span.fontWeight);
      if (weight !== undefined) {
        styleBits.push(`font-weight:${weight}`);
        styled = true;
      } else {
        issues.push({ reason: "备注字重格式不受支持，已忽略该字重", preserved: "备注文字与其他有效样式" });
      }
    }
    if (styleBits.length > 0) content = `<span style="${styleBits.join(";")}">${content}</span>`;
    htmlParts.push(content);
  }
  if (!styled) return { notes: { plain }, issues: uniqueIssues(issues) };
  return {
    notes: { plain, realHTML: { content: `<p>${htmlParts.join("")}</p>` } },
    issues: uniqueIssues(issues),
  };
}

export function importXMindNotes(value: unknown): ImportedXMindNotes {
  const notes = asRecord(value);
  if (!notes) return { issues: [] };
  const plain = contentOf(notes.plain);
  const html = contentOf(notes.realHTML);
  if (!html) return plain ? { note: plain, issues: [] } : { issues: [] };
  const tokens = tokenizeHtml(html);
  const preserved = "备注文字与可识别结构";
  if (isInlineOnly(tokens)) {
    const inline = convertInlineHtml(tokens);
    const issues = inline.issues.map((reason) => ({ reason, preserved }));
    if (inline.plain !== "") {
      if (!plain) {
        return {
          note: inline.plain,
          ...(inline.spans === undefined ? {} : { noteSpans: inline.spans }),
          issues,
        };
      }
      if (normalizePlain(plain) === normalizePlain(inline.plain)) {
        return {
          note: plain,
          ...(inline.spans === undefined ? {} : { noteSpans: inline.spans }),
          issues,
        };
      }
      return {
        note: plain,
        issues: [
          ...issues,
          { reason: "富文本备注结构与纯文本不一致，已保留纯文本", preserved: "备注纯文本" },
        ],
      };
    }
  }
  const markdown = htmlToMarkdown(tokens);
  const issues = markdown.issues.map((reason) => ({ reason, preserved }));
  if (plain) {
    if (markdown.markdown !== "" && normalizePlain(markdown.markdown) !== normalizePlain(plain)) {
      return { note: markdown.markdown, issues };
    }
    return { note: plain, issues };
  }
  return markdown.markdown === "" ? { issues } : { note: markdown.markdown, issues };
}
