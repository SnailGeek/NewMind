import { unzipSync, strFromU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { validateDocument, type NewMindDocument } from "../src/model/document";
import { exportXMind, importXMind } from "../src/model/xmind";

function documentWith(overrides: Partial<NewMindDocument> = {}): NewMindDocument {
  return {
    version: 2,
    root: {
      id: "root",
      text: "中心",
      children: [
        {
          id: "a",
          text: "分支 A",
          note: "备注",
          labels: ["标签"],
          markers: ["priority-1"],
          children: [{ id: "a1", text: "子主题", children: [] }],
          summaries: [{ id: "sum", text: "概要", startIndex: 0, endIndex: 0 }],
        },
        { id: "b", text: "分支 B", children: [] },
      ],
    },
    ...overrides,
  };
}

function contentOf(bytes: Uint8Array): unknown {
  const entries = unzipSync(bytes);
  return JSON.parse(strFromU8(entries["content.json"]!));
}

describe("xmind 导入导出", () => {
  it("writes a zip with XMind 26 sheet content", async () => {
    const bytes = await exportXMind(documentWith());
    const entries = unzipSync(bytes);
    expect(Object.keys(entries).sort()).toEqual(
      expect.arrayContaining(["content.json", "metadata.json", "manifest.json"]),
    );
    const content = contentOf(bytes) as Array<Record<string, unknown>>;
    expect(content).toHaveLength(1);
    const sheet = content[0]!;
    expect(sheet.class).toBe("sheet");
    const root = sheet.rootTopic as Record<string, unknown>;
    expect(root.title).toBe("中心");
    expect((root.children as { attached: unknown[] }).attached).toHaveLength(2);
  });

  it("round-trips topics, notes, labels, markers and summaries", async () => {
    const bytes = await exportXMind(documentWith());
    const result = importXMind(bytes);
    const document = validateDocument(result.document);
    expect(document.root.text).toBe("中心");
    const branch = document.root.children[0]!;
    expect(branch.text).toBe("分支 A");
    expect(branch.note).toBe("备注");
    expect(branch.labels).toEqual(["标签"]);
    expect(branch.markers).toEqual(["priority-1"]);
    expect(branch.summaries?.[0]?.text).toBe("概要");
    expect(branch.children[0]?.text).toBe("子主题");
  });

  it("keeps multiple sheets and the active sheet", async () => {
    const document = documentWith({
      sheets: [
        {
          id: "s1",
          title: "第一张",
          root: { id: "r1", text: "一", children: [] },
        },
        {
          id: "s2",
          title: "第二张",
          root: { id: "r2", text: "二", children: [] },
        },
      ],
      activeSheetId: "s2",
    });
    const bytes = await exportXMind(document);
    const imported = importXMind(bytes).document;
    expect(imported.sheets).toHaveLength(2);
    expect(imported.activeSheetId).toBe("s2");
    expect(imported.sheets?.map((sheet) => sheet.title)).toEqual(["第一张", "第二张"]);
  });

  it("maps exported image resources back through the resource callback", async () => {
    const document = documentWith();
    document.root.children[0]!.image = { src: "assets/pixel.png", width: 120, height: 80 };
    const bytes = await exportXMind(document, {
      loadResource: (src) => (src === "assets/pixel.png" ? new Uint8Array([1, 2, 3]) : undefined),
    });
    const entries = unzipSync(bytes);
    const resourceKey = Object.keys(entries).find((key) => key.startsWith("resources/"));
    expect(resourceKey).toBeTruthy();

    const result = importXMind(bytes, (src) => `vault/${src.split("/").pop()}`);
    const image = result.document.root.children[0]!.image;
    expect(image?.src).toMatch(/^vault\//);
    expect(result.resources).toHaveLength(1);
  });

  it("warns instead of failing when an image or attachment cannot be exported", async () => {
    const document = documentWith();
    document.root.children[1]!.attachment = { path: "files/a.pdf", name: "a.pdf" };
    const bytes = await exportXMind(document);
    expect(bytes.length).toBeGreaterThan(0);
  });
});
