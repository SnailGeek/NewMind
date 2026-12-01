// @vitest-environment jsdom
/**
 * keymap 的单元测试：按键命中、显示文本、以及「显示的就是真实能按出来的」这条不变量。
 */
import { describe, expect, it } from "vitest";
import {
  detectPlatform,
  matchShortcut,
  shortcutLabel,
  shortcutLabels,
  type PlatformId,
  type ShortcutId,
} from "../src/view/keymap";

function key(init: KeyboardEventInit): KeyboardEvent {
  return new KeyboardEvent("keydown", init);
}

const ALL_IDS: ShortcutId[] = [
  "undo",
  "redo",
  "toggle-collapse",
  "toggle-all-collapse",
  "open-note",
  "insert-parent",
  "center-root",
  "zoom-in",
  "zoom-out",
  "actual-size",
  "fit",
  "reorder-up",
  "reorder-down",
];

/** 把 tooltip 上的写法还原成一次按键，用来验证「显示 = 实际」。 */
function eventFromLabel(label: string, platform: PlatformId): KeyboardEvent {
  const init: KeyboardEventInit = {};
  let rest = label;

  if (platform === "mac") {
    // 修饰符顺序按 Apple 写法是 ⌥ ⇧ ⌘；这里允许任意顺序，免得测试变成对格式的断言。
    let changed = true;
    while (changed) {
      changed = false;
      for (const [symbol, flag] of [
        ["⌘", "metaKey"],
        ["⌥", "altKey"],
        ["⇧", "shiftKey"],
      ] as const) {
        if (rest.startsWith(symbol)) {
          init[flag] = true;
          rest = rest.slice(symbol.length);
          changed = true;
        }
      }
    }
  } else {
    const parts = label.split("+");
    const tail = parts.pop()!;
    for (const modifier of parts) {
      if (modifier === "Ctrl") init.ctrlKey = true;
      if (modifier === "Alt") init.altKey = true;
      if (modifier === "Shift") init.shiftKey = true;
    }
    rest = tail;
  }

  const keyName: Record<string, string> = { "−": "-", "↑": "ArrowUp", "↓": "ArrowDown", "Enter": "Enter" };
  const resolved = keyName[rest] ?? rest;
  init.key = resolved.length === 1 ? resolved.toLowerCase() : resolved;
  return key(init);
}

describe("detectPlatform", () => {
  it("按 Obsidian Platform 的字段判断", () => {
    expect(detectPlatform({ isMacOS: true })).toBe("mac");
    expect(detectPlatform({ isWin: true })).toBe("windows");
    expect(detectPlatform({ isLinux: true })).toBe("linux");
  });

  it("没有可用字段时退回 mac（jsdom 的 UA 既不是 Windows 也不是 Linux）", () => {
    expect(detectPlatform({})).toBe("mac");
  });
});

describe("macOS 快捷键命中", () => {
  it("⌘Z / ⇧⌘Z", () => {
    expect(matchShortcut(key({ key: "z", metaKey: true }), "mac")).toBe("undo");
    expect(matchShortcut(key({ key: "z", metaKey: true, shiftKey: true }), "mac")).toBe("redo");
  });

  it("⌘/ 与 ⇧⌘/（⇧/ 上报 key=?）", () => {
    expect(matchShortcut(key({ key: "/", code: "Slash", metaKey: true }), "mac")).toBe("toggle-collapse");
    expect(matchShortcut(key({ key: "?", code: "Slash", metaKey: true, shiftKey: true }), "mac")).toBe(
      "toggle-all-collapse",
    );
  });

  it("⌥⌘N 按 code 判定，兼容 ⌥N 的死键 ˜", () => {
    expect(matchShortcut(key({ key: "˜", code: "KeyN", metaKey: true, altKey: true }), "mac")).toBe("open-note");
    expect(matchShortcut(key({ key: "n", code: "KeyN", metaKey: true, altKey: true }), "mac")).toBe("open-note");
  });

  it("⌘Enter 插父、⌘R 回中心", () => {
    expect(matchShortcut(key({ key: "Enter", metaKey: true }), "mac")).toBe("insert-parent");
    expect(matchShortcut(key({ key: "r", metaKey: true }), "mac")).toBe("center-root");
  });

  it("⌘= / ⌘+ / ⌘- / ⌘0 / ⇧⌘0", () => {
    expect(matchShortcut(key({ key: "=", metaKey: true }), "mac")).toBe("zoom-in");
    expect(matchShortcut(key({ key: "+", metaKey: true }), "mac")).toBe("zoom-in");
    expect(matchShortcut(key({ key: "-", metaKey: true }), "mac")).toBe("zoom-out");
    expect(matchShortcut(key({ key: "0", code: "Digit0", metaKey: true }), "mac")).toBe("actual-size");
    expect(matchShortcut(key({ key: ")", code: "Digit0", metaKey: true, shiftKey: true }), "mac")).toBe("fit");
  });

  it("⌥↑ / ⌥↓ 调整顺序", () => {
    expect(matchShortcut(key({ key: "ArrowUp", altKey: true }), "mac")).toBe("reorder-up");
    expect(matchShortcut(key({ key: "ArrowDown", altKey: true }), "mac")).toBe("reorder-down");
  });

  it("不抢 ⇧⌘N（留给 Obsidian 的新建笔记）", () => {
    expect(matchShortcut(key({ key: "n", metaKey: true, shiftKey: true }), "mac")).toBeNull();
  });
});

describe("Windows / Linux 快捷键命中", () => {
  it("Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y", () => {
    expect(matchShortcut(key({ key: "z", ctrlKey: true }), "windows")).toBe("undo");
    expect(matchShortcut(key({ key: "z", ctrlKey: true, shiftKey: true }), "windows")).toBe("redo");
    expect(matchShortcut(key({ key: "y", ctrlKey: true }), "windows")).toBe("redo");
  });

  it("Ctrl+/ 与 Ctrl+Shift+/", () => {
    expect(matchShortcut(key({ key: "/", code: "Slash", ctrlKey: true }), "windows")).toBe("toggle-collapse");
    expect(matchShortcut(key({ key: "?", code: "Slash", ctrlKey: true, shiftKey: true }), "windows")).toBe(
      "toggle-all-collapse",
    );
  });

  it("Ctrl+Alt+N 与 F2 打开备注", () => {
    expect(matchShortcut(key({ key: "n", code: "KeyN", ctrlKey: true, altKey: true }), "windows")).toBe("open-note");
    expect(matchShortcut(key({ key: "F2" }), "windows")).toBe("open-note");
  });

  it("Ctrl+Enter 插父、Ctrl+R 回中心", () => {
    expect(matchShortcut(key({ key: "Enter", ctrlKey: true }), "windows")).toBe("insert-parent");
    expect(matchShortcut(key({ key: "r", ctrlKey: true }), "windows")).toBe("center-root");
  });

  it("Ctrl+= / Ctrl+Shift+= / Ctrl+- / Ctrl+0 / Ctrl+Shift+0", () => {
    expect(matchShortcut(key({ key: "=", ctrlKey: true }), "windows")).toBe("zoom-in");
    expect(matchShortcut(key({ key: "+", ctrlKey: true, shiftKey: true }), "windows")).toBe("zoom-in");
    expect(matchShortcut(key({ key: "-", ctrlKey: true }), "windows")).toBe("zoom-out");
    expect(matchShortcut(key({ key: "0", code: "Digit0", ctrlKey: true }), "windows")).toBe("actual-size");
    expect(matchShortcut(key({ key: ")", code: "Digit0", ctrlKey: true, shiftKey: true }), "windows")).toBe("fit");
  });

  it("Alt+↑ / Alt+↓ 调整顺序", () => {
    expect(matchShortcut(key({ key: "ArrowUp", altKey: true }), "windows")).toBe("reorder-up");
    expect(matchShortcut(key({ key: "ArrowDown", altKey: true }), "windows")).toBe("reorder-down");
  });

  it("Win 键（metaKey）组合交给系统，不抢", () => {
    expect(matchShortcut(key({ key: "/", metaKey: true }), "windows")).toBeNull();
    expect(matchShortcut(key({ key: "z", metaKey: true }), "windows")).toBeNull();
  });

  it("修饰键必须精确匹配", () => {
    expect(matchShortcut(key({ key: "z" }), "windows")).toBeNull();
    expect(matchShortcut(key({ key: "z", ctrlKey: true, altKey: true }), "windows")).toBeNull();
    expect(matchShortcut(key({ key: "Tab", ctrlKey: true }), "windows")).toBeNull();
  });

  it("组字中的按键不响应", () => {
    expect(matchShortcut(key({ key: "z", ctrlKey: true, isComposing: true }), "windows")).toBeNull();
  });
});

describe("快捷键显示文本", () => {
  it("macOS 用符号", () => {
    expect(shortcutLabel("undo", "mac")).toBe("⌘Z");
    expect(shortcutLabel("redo", "mac")).toBe("⇧⌘Z");
    expect(shortcutLabel("toggle-collapse", "mac")).toBe("⌘/");
    expect(shortcutLabel("open-note", "mac")).toBe("⌥⌘N");
    expect(shortcutLabel("zoom-out", "mac")).toBe("⌘−");
    expect(shortcutLabel("fit", "mac")).toBe("⇧⌘0");
    expect(shortcutLabel("insert-parent", "mac")).toBe("⌘Enter");
  });

  it("Windows 用 Ctrl 组合，重做与备注给出备选键", () => {
    expect(shortcutLabel("undo", "windows")).toBe("Ctrl+Z");
    expect(shortcutLabel("redo", "windows")).toBe("Ctrl+Shift+Z / Ctrl+Y");
    expect(shortcutLabel("open-note", "windows")).toBe("Ctrl+Alt+N / F2");
    expect(shortcutLabel("zoom-out", "windows")).toBe("Ctrl+−");
    expect(shortcutLabel("fit", "windows")).toBe("Ctrl+Shift+0");
  });

  it("Linux 与 Windows 同一套按键", () => {
    for (const id of ALL_IDS) {
      expect(shortcutLabels(id, "linux")).toEqual(shortcutLabels(id, "windows"));
    }
  });

  it("显示出来的每个写法都真的能命中对应动作（防止 tooltip 再次写错）", () => {
    for (const platform of ["mac", "windows", "linux"] as PlatformId[]) {
      for (const id of ALL_IDS) {
        for (const label of shortcutLabels(id, platform)) {
          expect(matchShortcut(eventFromLabel(label, platform), platform), `${platform} ${id} ${label}`).toBe(id);
        }
      }
    }
  });

  it("mac 与 Windows 的写法不会互相串台", () => {
    expect(shortcutLabel("toggle-collapse", "mac")).not.toContain("Ctrl");
    expect(shortcutLabel("toggle-collapse", "windows")).not.toContain("⌘");
  });
});
