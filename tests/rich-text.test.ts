import { describe, expect, it } from "vitest";
import { applyMark, spansForLine, spansToPlainText, toggleMark } from "../src/model/rich-text";

describe("富文本分段", () => {
  it("把标记应用到选中范围并保留其余分段", () => {
    const text = "一二三四";
    const spans = applyMark(undefined, text, 1, 3, { bold: true });
    expect(spansToPlainText(spans!)).toBe(text);
    expect(spans).toEqual([
      { text: "一" },
      { text: "二三", bold: true },
      { text: "四" },
    ]);
  });

  it("相同样式的相邻分段会合并，全部去掉样式后返回 undefined", () => {
    const spans = applyMark(undefined, "ab", 0, 2, { italic: true });
    expect(spans).toEqual([{ text: "ab", italic: true }]);
    expect(applyMark(spans, "ab", 0, 2, { italic: false })).toBeUndefined();
  });

  it("toggle 对已全选的标记关闭，对部分选中的标记补齐", () => {
    const text = "abcd";
    const bold = applyMark(undefined, text, 0, 2, { bold: true });
    expect(toggleMark(bold, text, 0, 2, { bold: true })).toBeUndefined();

    const partial = toggleMark(bold, text, 0, 4, { bold: true });
    expect(partial).toEqual([{ text: "abcd", bold: true }]);

    const unbold = toggleMark(partial, text, 0, 4, { bold: true });
    expect(unbold).toBeUndefined();
  });

  it("空选区按整段处理", () => {
    expect(applyMark(undefined, "abc", 2, 2, { underline: true })).toEqual([{ text: "abc", underline: true }]);
  });

  it("按行切分 spans，换行不丢样式", () => {
    const text = "第一行\n第二行";
    const spans = [
      { text: "第一行", bold: true },
      { text: "\n" },
      { text: "第二", color: "#FF0000" },
      { text: "行" },
    ];
    expect(spansForLine(spans, text, 0)).toEqual([
      { text: "第一行", bold: true, italic: false, underline: false, strike: false },
    ]);
    expect(spansForLine(spans, text, 1)).toEqual([
      {
        text: "第二",
        bold: false,
        italic: false,
        underline: false,
        strike: false,
        color: "#FF0000",
      },
      { text: "行", bold: false, italic: false, underline: false, strike: false },
    ]);
  });
});
