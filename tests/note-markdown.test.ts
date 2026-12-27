import { describe, expect, it } from "vitest";
import { noteMarkdownSource, spansToInlineMarkdown } from "../src/model/note-markdown";
import type { TextSpan } from "../src/model/document";

describe("P1-4 备注 Markdown 源", () => {
  it("没有 noteSpans 时原样返回 Markdown 原文", () => {
    const markdown = "# 标题\n\n- 甲\n- 乙\n\n**粗体** *斜体* `code`\n\n[[目标笔记]] ![[嵌入]]";
    expect(noteMarkdownSource(markdown)).toBe(markdown);
    expect(noteMarkdownSource(markdown, [])).toBe(markdown);
    expect(noteMarkdownSource(undefined)).toBe("");
  });

  it("noteSpans 折叠为行内 HTML Markdown，保留全部样式并转义文字", () => {
    const spans: TextSpan[] = [
      { text: "粗斜", bold: true, italic: true },
      { text: "下划删除", underline: true, strike: true },
      {
        text: "<红&>",
        color: "#12AB34",
        highlight: "#FFE27A",
        fontSize: 18,
        fontFamily: "Courier New",
        fontWeight: 800,
      },
      { text: "换行\n结束" },
    ];
    const plain = spans.map((span) => span.text).join("");
    const markdown = noteMarkdownSource(plain, spans);
    expect(markdown).toContain("<em><strong>粗斜</strong></em>");
    expect(markdown).toContain("<s><u>下划删除</u></s>");
    expect(markdown).toContain("color:#12AB34");
    expect(markdown).toContain("background-color:#FFE27A");
    expect(markdown).toContain("font-size:18px");
    expect(markdown).toContain("font-family:Courier New");
    expect(markdown).toContain("font-weight:800");
    expect(markdown).toContain("&lt;红&amp;&gt;");
    expect(markdown).toContain("换行<br>结束");
    expect(markdown).not.toContain("<红&>");
  });

  it("分段拼接与 note 不一致时回退到 note 原文", () => {
    expect(noteMarkdownSource("原文", [{ text: "别的", bold: true }])).toBe("原文");
  });

  it("XMind 行内文字里的 Markdown 标点按字面保留", () => {
    const spans: TextSpan[] = [{ text: "[[不是链接]] *不是斜体* `不是代码`\n- 不是列表" }];
    const markdown = noteMarkdownSource(spans[0]!.text, spans);
    expect(markdown).toBe(
      "&#91;&#91;不是链接&#93;&#93; &#42;不是斜体&#42; &#96;不是代码&#96;<br>&#45; 不是列表",
    );
  });

  it("非法样式值被忽略，不输出坏属性", () => {
    const markdown = spansToInlineMarkdown([
      { text: "字", color: "red", fontSize: 9999, fontFamily: "", fontWeight: "not-a-weight" },
    ]);
    expect(markdown).toBe("字");
  });
});
