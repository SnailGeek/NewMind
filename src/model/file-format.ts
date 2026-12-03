import {
  NewMindFormatError,
  NEW_MIND_VERSION,
  documentVersion,
  type NewMindDocument,
  normalizeNewlines,
  validateDocument,
} from "./document";

export type ParsedNewMindFile = {
  document: NewMindDocument;
  sourceVersion: 1 | 2;
};

function extractJson(markdown: string): string {
  const lines = normalizeNewlines(markdown).split("\n");
  if (lines[0] !== "---") {
    throw new NewMindFormatError("NewMind 文件必须以 YAML frontmatter 开始", "INVALID_MARKDOWN");
  }
  const frontmatterEnd = lines.findIndex((line, index) => index > 0 && line === "---");
  if (frontmatterEnd < 0) {
    throw new NewMindFormatError("YAML frontmatter 未闭合", "INVALID_MARKDOWN");
  }
  const frontmatter = lines.slice(1, frontmatterEnd);
  if (!frontmatter.some((line) => /^newmind[ \t]*:[ \t]*true[ \t]*$/.test(line))) {
    throw new NewMindFormatError("frontmatter 必须包含布尔值 newmind: true", "INVALID_MARKDOWN");
  }

  const blocks: string[] = [];
  let collecting = false;
  let current: string[] = [];
  for (const line of lines.slice(frontmatterEnd + 1)) {
    if (!collecting && /^```json[ \t]*$/.test(line)) {
      collecting = true;
      current = [];
      continue;
    }
    if (collecting && /^```[ \t]*$/.test(line)) {
      blocks.push(current.join("\n"));
      collecting = false;
      current = [];
      continue;
    }
    if (collecting) current.push(line);
  }
  if (collecting) {
    throw new NewMindFormatError("JSON 代码块未闭合", "INVALID_MARKDOWN");
  }
  if (blocks.length !== 1) {
    throw new NewMindFormatError(
      `NewMind 文件必须恰好包含一个 json 代码块，实际为 ${blocks.length} 个`,
      "INVALID_MARKDOWN",
    );
  }
  return blocks[0]!;
}

export function parseNewMindMarkdownDetailed(markdown: string): ParsedNewMindFile {
  const json = extractJson(markdown);
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new NewMindFormatError(`JSON 解析失败：${reason}`, "INVALID_JSON");
  }
  const sourceVersion = documentVersion(value);
  return { document: validateDocument(value), sourceVersion };
}

export function parseNewMindMarkdown(markdown: string): NewMindDocument {
  return parseNewMindMarkdownDetailed(markdown).document;
}

export function serializeNewMindMarkdown(document: NewMindDocument): string {
  // 多 sheet 文档在内存里保留 root 镜像，但文件只写 sheets；先去掉 root 再走严格校验。
  const candidate = document.sheets
    ? { version: NEW_MIND_VERSION, sheets: document.sheets, activeSheetId: document.activeSheetId }
    : document;
  const canonical = validateDocument(candidate);
  const payload = canonical.sheets
    ? {
        version: NEW_MIND_VERSION,
        sheets: canonical.sheets,
        activeSheetId: canonical.activeSheetId,
      }
    : {
        version: NEW_MIND_VERSION,
        root: canonical.root,
        ...(canonical.structure === undefined ? {} : { structure: canonical.structure }),
        ...(canonical.compact === undefined ? {} : { compact: canonical.compact }),
      };
  return `---\nnewmind: true\n---\n\`\`\`json\n${JSON.stringify(payload, null, 2)}\n\`\`\`\n`;
}
