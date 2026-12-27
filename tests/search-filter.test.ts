import { describe, expect, it } from "vitest";
import { createNode, type NewMindDocument } from "../src/model/document";
import {
  allDocumentLabels,
  collectTopics,
  hasSearchCriteria,
  hasTopicFilter,
  isolateDocument,
  matchTopicRecords,
  parseLabelList,
  replaceInText,
  visibleIdsForMatches,
} from "../src/model/search-filter";

function fixture(): NewMindDocument {
  const root = createNode("中心主题", "root");
  root.note = "根备注";
  const alpha = createNode("Alpha 项目", "a");
  alpha.note = "Alpha 备注";
  alpha.markers = ["priority-1", "flag-red"];
  alpha.labels = ["工作", "重要"];
  alpha.todo = true;
  const alphabet = createNode("alphabet", "a1");
  alphabet.note = "ALPHA 子备注";
  alphabet.labels = ["工作"];
  alpha.children.push(alphabet);
  const lower = createNode("alpha", "b");
  lower.markers = ["task-start"];
  lower.labels = ["生活"];
  lower.todo = false;
  const beta = createNode("Beta", "c");
  beta.note = "alpha keyword";
  root.children.push(alpha, lower, beta);
  return { version: 2, root };
}

describe("P1-6 查找筛选底座", () => {
  it("collects topics depth-first with parent ids and label options", () => {
    const records = collectTopics(fixture());
    expect(records.map((record) => record.id)).toEqual(["root", "a", "a1", "b", "c"]);
    expect(records.find((record) => record.id === "a1")?.parentId).toBe("a");
    expect(allDocumentLabels(records)).toEqual(["工作", "重要", "生活"]);
    expect(parseLabelList(" 工作, 重要，工作 ")).toEqual(["工作", "重要"]);
  });

  it("matches by case, whole word and scope", () => {
    const records = collectTopics(fixture());
    expect(matchTopicRecords(records, { query: "alpha" }, {})).toEqual(["a", "a1", "b", "c"]);
    expect(matchTopicRecords(records, { query: "alpha", caseSensitive: true }, {})).toEqual([
      "a1",
      "b",
      "c",
    ]);
    expect(matchTopicRecords(records, { query: "alpha", scope: "topic" }, {})).toEqual(["a", "a1", "b"]);
    expect(matchTopicRecords(records, { query: "alpha", scope: "note" }, {})).toEqual(["a", "a1", "c"]);
    expect(
      matchTopicRecords(records, { query: "alpha", scope: "topic", wholeWord: true }, {}),
    ).toEqual(["a", "b"]);
    // 中文连续汉字按一个词处理，带空格的“主题”才算整词。
    expect(replaceInText("中心主题 与 主题", "主题", "X", { wholeWord: true })).toEqual({
      text: "中心主题 与 X",
      count: 1,
    });
  });

  it("filters by marker, labels and todo, and combines with query", () => {
    const records = collectTopics(fixture());
    expect(matchTopicRecords(records, { query: "" }, { markerId: "priority-1" })).toEqual(["a"]);
    expect(matchTopicRecords(records, { query: "" }, { markerId: "__any__" })).toEqual(["a", "b"]);
    expect(matchTopicRecords(records, { query: "" }, { labels: ["工作"] })).toEqual(["a", "a1"]);
    expect(matchTopicRecords(records, { query: "" }, { labels: ["工作", "重要"] })).toEqual(["a"]);
    expect(matchTopicRecords(records, { query: "" }, { todo: "done" })).toEqual(["a"]);
    expect(matchTopicRecords(records, { query: "" }, { todo: "open" })).toEqual(["b"]);
    expect(matchTopicRecords(records, { query: "" }, { todo: "has" })).toEqual(["a", "b"]);
    expect(matchTopicRecords(records, { query: "" }, { todo: "none" })).toEqual(["root", "a1", "c"]);
    expect(matchTopicRecords(records, { query: "alpha" }, { labels: ["工作"], todo: "done" })).toEqual([
      "a",
    ]);
    expect(hasSearchCriteria({ query: "  " }, {})).toBe(false);
    expect(hasSearchCriteria({ query: "" }, { markerId: "priority-1" })).toBe(true);
    expect(hasTopicFilter({})).toBe(false);
    expect(hasTopicFilter({ labels: ["工作"] })).toBe(true);
  });

  it("keeps matches and their ancestor path for isolation", () => {
    const records = collectTopics(fixture());
    expect(visibleIdsForMatches(records, ["a1"])).toEqual(["root", "a", "a1"]);
    expect(visibleIdsForMatches(records, ["a", "c"])).toEqual(["root", "a", "c"]);
  });

  it("isolates a layout document without mutating the source or carrying invalid aux objects", () => {
    const document = fixture();
    const root = document.root;
    const a = root.children[0]!;
    const b = root.children[1]!;
    const c = root.children[2]!;
    a.summaries = [{ id: "sum-a", text: "概要", startIndex: 0, endIndex: 0 }];
    const withSheets: NewMindDocument = {
      version: 2,
      root,
      sheets: [
        {
          id: "s1",
          title: "Sheet 1",
          root,
          relationships: [
            { id: "rel-aa1", fromId: "a", toId: "a1" },
            { id: "rel-ab", fromId: "a", toId: "b" },
          ],
          boundaries: [{ id: "bd-ab", topicIds: ["a", "b"] }],
          floating: [createNode("浮动", "float")],
        },
      ],
      activeSheetId: "s1",
    };
    const isolated = isolateDocument(withSheets, visibleIdsForMatches(collectTopics(withSheets), ["a1"]));
    const isolatedRoot = isolated.root;
    expect(isolatedRoot.children.map((node) => node.id)).toEqual(["a"]);
    expect(isolatedRoot.children[0]!.children.map((node) => node.id)).toEqual(["a1"]);
    expect(isolatedRoot.children[0]!.summaries).toBeUndefined();
    const sheet = isolated.sheets![0]!;
    expect(sheet.relationships).toEqual([{ id: "rel-aa1", fromId: "a", toId: "a1" }]);
    expect(sheet.boundaries).toEqual([{ id: "bd-ab", topicIds: ["a"] }]);
    expect(sheet.floating).toBeUndefined();
    // 源文档保持不变
    expect(root.children).toHaveLength(3);
    expect(a.summaries).toHaveLength(1);
    expect(withSheets.sheets![0]!.relationships).toHaveLength(2);
    expect(withSheets.sheets![0]!.floating).toHaveLength(1);
  });

  it("replaces literally with case, whole-word and count support", () => {
    expect(replaceInText("Alpha alpha ALPHA", "alpha", "X", {})).toEqual({ text: "X X X", count: 3 });
    expect(replaceInText("Alpha alpha ALPHA", "alpha", "X", { caseSensitive: true })).toEqual({
      text: "Alpha X ALPHA",
      count: 1,
    });
    expect(
      replaceInText("alphabet alpha ALPHA", "alpha", "X", { wholeWord: true }),
    ).toEqual({ text: "alphabet X X", count: 2 });
    expect(replaceInText("alpha", "alpha", "$&!", {})).toEqual({ text: "$&!", count: 1 });
    expect(replaceInText("alpha", "  ", "X", {})).toEqual({ text: "alpha", count: 0 });
  });
});
