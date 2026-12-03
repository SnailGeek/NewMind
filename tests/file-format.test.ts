import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NewMindFormatError, type NewMindDocument } from "../src/model/document";
import { parseNewMindMarkdown, serializeNewMindMarkdown } from "../src/model/file-format";

function wrap(value: unknown, marker = "newmind: true"): string {
  const json = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  return `---\n${marker}\n---\n\`\`\`json\n${json}\n\`\`\`\n`;
}

const valid: NewMindDocument = {
  version: 2,
  root: {
    id: "root",
    text: "中心主题",
    children: [{ id: "branch", text: "分支", children: [] }],
  },
};

describe("NewMind Markdown format", () => {
  it("round-trips the validated classic example", () => {
    // 仓库里这份示例的换行跟 git 的 autocrlf 走：Windows 检出的是 CRLF，macOS/Linux 是 LF。
    // 序列化的产物固定是 LF，所以比较前先归一化，避免测试结果取决于谁在哪台机器上 checkout。
    const source = readFileSync(new URL("../docs/examples/classic-dark.newmind.md", import.meta.url), "utf8").replace(
      /\r\n/g,
      "\n",
    );
    const document = parseNewMindMarkdown(source);
    expect(document.root.children).toHaveLength(4);
    expect(serializeNewMindMarkdown(document)).toBe(source);
  });

  it("normalizes CRLF/CR in text and notes and preserves literal backslashes", () => {
    const document = structuredClone(valid);
    document.root.text = "第一行\r\n第二行\r第三行\\n";
    document.root.children[0]!.note = "备注\r\n下一行";
    const parsed = parseNewMindMarkdown(wrap(document));
    expect(parsed.root.text).toBe("第一行\n第二行\n第三行\\n");
    expect(parsed.root.children[0]!.note).toBe("备注\n下一行");
    expect(serializeNewMindMarkdown(parsed)).toContain("第一行\\n第二行\\n第三行\\\\n");
  });

  it("omits empty notes and explicit false collapsed values", () => {
    const value = structuredClone(valid);
    value.root.note = "";
    value.root.collapsed = false;
    value.root.children[0]!.note = "   ";
    const output = serializeNewMindMarkdown(parseNewMindMarkdown(wrap(value)));
    const json = JSON.parse(output.split("```json\n")[1]!.split("\n```")[0]!);
    expect(json.root.note).toBeUndefined();
    expect(json.root.collapsed).toBeUndefined();
    expect(json.root.children[0].note).toBe("   ");
  });

  it.each([
    ["missing marker", wrap(valid, 'newmind: "true"')],
    ["missing block", "---\nnewmind: true\n---\nno data\n"],
    ["multiple blocks", `${wrap(valid)}${wrap(valid)}`],
    ["malformed JSON", wrap("{ nope }")],
  ])("rejects %s without returning a document", (_name, source) => {
    expect(() => parseNewMindMarkdown(source)).toThrow(NewMindFormatError);
  });

  it("rejects a future version instead of silently dropping spans", () => {
    const value = structuredClone(valid) as unknown as Record<string, unknown>;
    value.version = 3;
    (value.root as Record<string, unknown>).spans = [];
    expect(() => parseNewMindMarkdown(wrap(value))).toThrowError(/不支持图文档版本 3/);
  });

  it("migrates a v1 document to v2 when parsed and always writes v2", () => {
    const legacy = {
      version: 1,
      root: {
        id: "root",
        text: "旧图",
        children: [{ id: "branch", text: "旧分支", children: [] }],
      },
    };
    const parsed = parseNewMindMarkdown(wrap(legacy));
    expect(parsed.version).toBe(2);
    expect(parsed.root.children[0]!.text).toBe("旧分支");
    const output = serializeNewMindMarkdown(parsed);
    const json = JSON.parse(output.split("```json\n")[1]!.split("\n```")[0]!);
    expect(json.version).toBe(2);
  });

  it("rejects unknown fields at document and node levels", () => {
    expect(() => parseNewMindMarkdown(wrap({ ...valid, viewport: {} }))).toThrow(/未知文档字段/);
    const value = structuredClone(valid);
    (value.root as Record<string, unknown>).x = 10;
    expect(() => parseNewMindMarkdown(wrap(value))).toThrow(/未知节点字段/);
  });

  it("rejects duplicate or illegal IDs without renumbering", () => {
    const duplicate = structuredClone(valid);
    duplicate.root.children[0]!.id = "root";
    expect(() => parseNewMindMarkdown(wrap(duplicate))).toThrow(/重复节点 ID/);
    const illegal = structuredClone(valid);
    illegal.root.children[0]!.id = "bad id";
    expect(() => parseNewMindMarkdown(wrap(illegal))).toThrow(/ID 缺失或格式非法/);
  });

  it("validates runtime data again before serialization", () => {
    const document = structuredClone(valid) as unknown as NewMindDocument;
    (document.root as unknown as Record<string, unknown>).selected = true;
    expect(() => serializeNewMindMarkdown(document)).toThrow(/未知节点字段/);
  });
});
