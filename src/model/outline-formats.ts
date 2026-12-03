import {
  activeSheet,
  createNodeId,
  type NewMindDocument,
  type NewMindNode,
} from "./document";

export type OutlineImport = {
  document: NewMindDocument;
  warnings: string[];
};

function oneLine(text: string): string {
  return text.replace(/\s*\n\s*/g, " ").trim();
}

function emptyNode(text: string): NewMindNode {
  return { id: createNodeId(), text, children: [] };
}

export function documentToMarkdown(document: NewMindDocument): string {
  const sheet = activeSheet(document);
  const lines: string[] = [];
  const walk = (node: NewMindNode, depth: number): void => {
    lines.push(`${"  ".repeat(depth)}- ${oneLine(node.text) || "未命名主题"}`);
    for (const child of node.children) walk(child, depth + 1);
  };
  walk(sheet.root, 0);
  return `${lines.join("\n")}\n`;
}

export function markdownToDocument(markdown: string): OutlineImport {
  const warnings: string[] = [];
  const stack: Array<{ depth: number; node: NewMindNode }> = [];
  let root: NewMindNode | null = null;

  for (const raw of markdown.split(/\r?\n/)) {
    if (raw.trim() === "") continue;
    const match = /^(\s*)[-*+]\s+(.*)$/.exec(raw);
    if (!match) {
      warnings.push(`跳过无法识别的大纲行：${raw.trim().slice(0, 40)}`);
      continue;
    }
    const indent = match[1] ?? "";
    const depth = Math.floor(indent.replace(/\t/g, "  ").length / 2);
    const text = match[2]?.trim() ?? "";
    const node = emptyNode(text);
    while (stack.length > 0 && stack[stack.length - 1]!.depth >= depth) stack.pop();
    const parent = stack[stack.length - 1]?.node;
    if (parent) parent.children.push(node);
    else if (root === null) root = node;
    else root.children.push(node);
    stack.push({ depth, node });
  }

  if (root === null) {
    warnings.push("没有找到任何「- 主题」行，已生成空大纲。");
    root = emptyNode("中心主题");
  }

  return {
    document: { version: 2, root },
    warnings,
  };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function documentToOpml(document: NewMindDocument): string {
  const sheet = activeSheet(document);
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    "  <head>",
    `    <title>${escapeXml(sheet.title || "NewMind")}</title>`,
    "  </head>",
    "  <body>",
  ];
  const walk = (node: NewMindNode, depth: number): void => {
    const pad = "  ".repeat(depth + 2);
    const note = node.note ? ` _note="${escapeXml(oneLine(node.note))}"` : "";
    const link = node.link ? ` url="${escapeXml(node.link)}"` : "";
    if (node.children.length === 0) {
      lines.push(`${pad}<outline text="${escapeXml(oneLine(node.text))}"${note}${link}/>`);
      return;
    }
    lines.push(`${pad}<outline text="${escapeXml(oneLine(node.text))}"${note}${link}>`);
    for (const child of node.children) walk(child, depth + 1);
    lines.push(`${pad}</outline>`);
  };
  walk(sheet.root, 0);
  lines.push("  </body>", "</opml>");
  return `${lines.join("\n")}\n`;
}

function decodeXml(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function readAttribute(tag: string, name: string): string | undefined {
  const match = new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`).exec(tag);
  return match ? decodeXml(match[1] ?? "") : undefined;
}

export function opmlToDocument(xml: string): OutlineImport {
  const warnings: string[] = [];
  const tokenPattern = /<outline\b[^>]*?(\/?)>|<\/outline\s*>/gi;
  const stack: NewMindNode[] = [];
  let root: NewMindNode | null = null;
  let match: RegExpExecArray | null;

  while ((match = tokenPattern.exec(xml)) !== null) {
    if (match[0].startsWith("</")) {
      stack.pop();
      continue;
    }
    const tag = match[0];
    const text = readAttribute(tag, "text") ?? "未命名主题";
    const node = emptyNode(text);
    const note = readAttribute(tag, "_note");
    if (note) node.note = note;
    const link = readAttribute(tag, "url");
    if (link) node.link = link;

    const parent = stack[stack.length - 1];
    if (parent) parent.children.push(node);
    else if (root === null) root = node;
    else root.children.push(node);
    if (match[1] !== "/") stack.push(node);
  }

  if (root === null) {
    warnings.push("没有找到 outline 元素，已生成空大纲。");
    root = emptyNode("中心主题");
  }
  return { document: { version: 2, root }, warnings };
}
