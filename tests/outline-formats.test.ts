import { describe, expect, it } from "vitest";
import type { NewMindDocument } from "../src/model/document";
import {
  documentToMarkdown,
  documentToOpml,
  markdownToDocument,
  opmlToDocument,
} from "../src/model/outline-formats";

function sample(): NewMindDocument {
  return {
    version: 2,
    root: {
      id: "root",
      text: "季度计划",
      children: [
        {
          id: "product",
          text: "产品",
          note: "先做编辑体验",
          children: [
            { id: "rich", text: "富文本", children: [] },
            { id: "multi", text: "多选", children: [] },
          ],
        },
        { id: "release", text: "发布", children: [] },
      ],
    },
  };
}

describe("Markdown 大纲", () => {
  it("exports a nested list and imports it back", () => {
    const markdown = documentToMarkdown(sample());
    expect(markdown).toContain("- 季度计划\n  - 产品\n    - 富文本\n    - 多选\n  - 发布");

    const imported = markdownToDocument(markdown);
    expect(imported.warnings).toEqual([]);
    expect(imported.document.root.text).toBe("季度计划");
    expect(imported.document.root.children[0]?.children.map((node) => node.text)).toEqual([
      "富文本",
      "多选",
    ]);
  });

  it("keeps depth with tabs and warns about unknown lines", () => {
    const imported = markdownToDocument("- 根\n\t- 子\n正文");
    expect(imported.document.root.children[0]?.text).toBe("子");
    expect(imported.warnings).toHaveLength(1);
  });
});

describe("OPML", () => {
  it("round-trips hierarchy, notes and links", () => {
    const source = sample();
    source.root.children[0]!.link = "https://example.com";
    const xml = documentToOpml(source);
    expect(xml).toContain('text="季度计划"');
    expect(xml).toContain('_note="先做编辑体验"');
    expect(xml).toContain('url="https://example.com"');

    const imported = opmlToDocument(xml);
    expect(imported.document.root.children[0]?.note).toBe("先做编辑体验");
    expect(imported.document.root.children[0]?.link).toBe("https://example.com");
    expect(imported.document.root.children[1]?.text).toBe("发布");
  });

  it("handles self-closing outlines and empty input", () => {
    const imported = opmlToDocument('<opml><body><outline text="根"><outline text="叶"/></outline></body></opml>');
    expect(imported.document.root.children[0]?.text).toBe("叶");

    const empty = opmlToDocument("<opml/>");
    expect(empty.warnings).toHaveLength(1);
    expect(empty.document.root.text).toBe("中心主题");
  });
});
