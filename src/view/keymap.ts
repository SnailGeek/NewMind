/**
 * 平台化快捷键层。
 *
 * 这里是「唯一事实来源」：哪些键触发哪个动作、tooltip/aria 上显示哪个键，都从这张表读，
 * 免得两边各写一份以后再次漂移（旧版 tooltip 写着「编辑备注（⇧⌘N）」，真实绑定却是 ⌥⌘N）。
 *
 * 本模块故意不 import obsidian，方便单测直接把 KeyboardEvent 喂进来。
 */

export type PlatformId = "mac" | "windows" | "linux";

export type ShortcutId =
  | "undo"
  | "redo"
  | "toggle-collapse"
  | "toggle-all-collapse"
  | "open-note"
  | "insert-parent"
  | "center-root"
  | "zoom-in"
  | "zoom-out"
  | "actual-size"
  | "fit"
  | "reorder-up"
  | "reorder-down"
  | "add-relationship"
  | "add-boundary"
  | "add-image"
  | "edit-link";

interface Chord {
  /** 是否要求平台主修饰键（mac 的 ⌘、Windows / Linux 的 Ctrl）。省略为 true。 */
  mod?: boolean;
  shift?: boolean;
  alt?: boolean;
  /** 命中依据之一：event.key（大小写不敏感）。 */
  keys?: readonly string[];
  /** 命中依据之二：event.code，用于与键盘布局无关、或 ⌥ 产生死键的场景。 */
  codes?: readonly string[];
  /** tooltip 上显示的键名，省略时取 keys[0]。 */
  label?: string;
  /** 同一动作的等价写法（例如 Ctrl+Shift+= 与 Ctrl+=），能按但不在 tooltip 里重复列出。 */
  hidden?: boolean;
}

const MAC: Record<ShortcutId, Chord[]> = {
  undo: [{ mod: true, keys: ["z"], label: "Z" }],
  redo: [{ mod: true, shift: true, keys: ["z"], label: "Z" }],
  "toggle-collapse": [{ mod: true, keys: ["/"], codes: ["Slash"], label: "/" }],
  // ⇧/ 上报 key="?"；有的键盘或自动化只给 "/"，两种都认。
  "toggle-all-collapse": [{ mod: true, shift: true, keys: ["?", "/"], codes: ["Slash"], label: "/" }],
  // ⇧⌘N 被 Obsidian 的「新建笔记」独占，所以备注改绑 ⌥⌘N。
  // 用 code 判定：macOS 上 ⌥N 输入的是死键 ˜，event.key 里没有 "n"。
  "open-note": [{ mod: true, alt: true, keys: ["˜", "n"], codes: ["KeyN"], label: "N" }],
  // XMind 官方文档没记录「插入父主题」，这里按 ⌘Enter 自定义。
  "insert-parent": [{ mod: true, keys: ["Enter"], label: "Enter" }],
  "center-root": [{ mod: true, keys: ["r"], label: "R" }],
  "zoom-in": [
    { mod: true, keys: ["=", "+"], label: "=" },
    { mod: true, shift: true, keys: ["+", "="], label: "=", hidden: true },
  ],
  "zoom-out": [
    { mod: true, keys: ["-", "_"], label: "−" },
    { mod: true, shift: true, keys: ["_", "-"], label: "−", hidden: true },
  ],
  // XMind 的 ⌘0 是「实际大小」(100%)；「适应画布」官方没有快捷键，这里给 ⇧⌘0。
  "actual-size": [{ mod: true, keys: ["0"], codes: ["Digit0"], label: "0" }],
  fit: [{ mod: true, shift: true, keys: ["0", ")"], codes: ["Digit0"], label: "0" }],
  "reorder-up": [{ mod: false, alt: true, keys: ["ArrowUp"], label: "↑" }],
  "reorder-down": [{ mod: false, alt: true, keys: ["ArrowDown"], label: "↓" }],
  // XMind 26 安装包：⇧⌘R 关系线、⇧⌘B 外框。
  "add-relationship": [{ mod: true, shift: true, keys: ["r"], label: "R" }],
  "add-boundary": [{ mod: true, shift: true, keys: ["b"], label: "B" }],
  // XMind 26 安装包：⇧⌘I 图片、⌘K 链接。
  "add-image": [{ mod: true, shift: true, keys: ["i"], label: "I" }],
  "edit-link": [{ mod: true, keys: ["k"], label: "K" }],
};

const WINDOWS: Record<ShortcutId, Chord[]> = {
  undo: [{ mod: true, keys: ["z"], label: "Z" }],
  // Windows 上 Ctrl+Y 也是通用的「重做」，与 Ctrl+Shift+Z 并存。
  redo: [
    { mod: true, shift: true, keys: ["z"], label: "Z" },
    { mod: true, keys: ["y"], label: "Y" },
  ],
  "toggle-collapse": [{ mod: true, keys: ["/"], codes: ["Slash"], label: "/" }],
  // ⇧/ 上报 key="?"；有的键盘或自动化只给 "/"，两种都认。
  "toggle-all-collapse": [{ mod: true, shift: true, keys: ["?", "/"], codes: ["Slash"], label: "/" }],
  // Ctrl+Alt+N 与 mac 的 ⌥⌘N 对齐；快捷键被输入法或其它软件占用时用 F2 兜底。
  "open-note": [
    { mod: true, alt: true, keys: ["n"], codes: ["KeyN"], label: "N" },
    { mod: false, keys: ["F2"], label: "F2" },
  ],
  "insert-parent": [{ mod: true, keys: ["Enter"], label: "Enter" }],
  "center-root": [{ mod: true, keys: ["r"], label: "R" }],
  // Ctrl+Shift+= 在很多键盘上等价于 Ctrl++，一并认下。
  "zoom-in": [
    { mod: true, keys: ["=", "+"], label: "=" },
    { mod: true, shift: true, keys: ["+", "="], label: "=", hidden: true },
  ],
  "zoom-out": [
    { mod: true, keys: ["-", "_"], label: "−" },
    { mod: true, shift: true, keys: ["_", "-"], label: "−", hidden: true },
  ],
  "actual-size": [{ mod: true, keys: ["0"], codes: ["Digit0"], label: "0" }],
  fit: [{ mod: true, shift: true, keys: ["0", ")"], codes: ["Digit0"], label: "0" }],
  "reorder-up": [{ mod: false, alt: true, keys: ["ArrowUp"], label: "↑" }],
  "reorder-down": [{ mod: false, alt: true, keys: ["ArrowDown"], label: "↓" }],
  // XMind 26 安装包：⇧⌘R 关系线、⇧⌘B 外框。
  "add-relationship": [{ mod: true, shift: true, keys: ["r"], label: "R" }],
  "add-boundary": [{ mod: true, shift: true, keys: ["b"], label: "B" }],
  // XMind 26 安装包：⇧⌘I 图片、⌘K 链接。
  "add-image": [{ mod: true, shift: true, keys: ["i"], label: "I" }],
  "edit-link": [{ mod: true, keys: ["k"], label: "K" }],
};

/** 匹配优先级：多修饰键的组合先看，避免被更宽松的组合吃掉。 */
const MATCH_ORDER: readonly ShortcutId[] = [
  "open-note",
  "insert-parent",
  "toggle-all-collapse",
  "fit",
  "redo",
  "zoom-in",
  "zoom-out",
  "actual-size",
  "toggle-collapse",
  "undo",
  "center-root",
  "reorder-up",
  "reorder-down",
  "add-relationship",
  "add-boundary",
  "add-image",
  "edit-link",
];

function tableFor(platform: PlatformId): Record<ShortcutId, Chord[]> {
  return platform === "mac" ? MAC : WINDOWS;
}

export interface PlatformSource {
  isMacOS?: boolean;
  isWin?: boolean;
  isLinux?: boolean;
}

/** 从 Obsidian 的 Platform（或任何等价对象）推断平台。 */
export function detectPlatform(source?: PlatformSource): PlatformId {
  if (source?.isMacOS) return "mac";
  if (source?.isWin) return "windows";
  if (source?.isLinux) return "linux";
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent ?? "";
  if (/Windows/i.test(ua)) return "windows";
  if (/Linux|X11/i.test(ua)) return "linux";
  return "mac";
}

function modifierHeld(event: KeyboardEvent, platform: PlatformId): boolean {
  // mac 上同时认 ⌘ 和 Ctrl，老习惯按 Ctrl 的人不至于手足无措；
  // Windows / Linux 只认 Ctrl，Win 键（metaKey）留给系统。
  return platform === "mac" ? event.metaKey || event.ctrlKey : event.ctrlKey;
}

function matches(event: KeyboardEvent, chord: Chord, platform: PlatformId): boolean {
  const wantsMod = chord.mod !== false;
  if (wantsMod !== modifierHeld(event, platform)) return false;
  if (platform !== "mac" && event.metaKey) return false;
  if (Boolean(chord.shift) !== event.shiftKey) return false;
  if (Boolean(chord.alt) !== event.altKey) return false;

  const key = event.key.toLowerCase();
  if (chord.keys?.some((candidate) => candidate.toLowerCase() === key)) return true;
  return chord.codes?.some((candidate) => candidate === event.code) ?? false;
}

/** 命中则返回动作 id，否则 null（调用方随后处理无修饰键的结构键）。 */
export function matchShortcut(event: KeyboardEvent, platform: PlatformId): ShortcutId | null {
  if (event.isComposing) return null;
  const table = tableFor(platform);
  for (const id of MATCH_ORDER) {
    if (table[id].some((chord) => matches(event, chord, platform))) return id;
  }
  return null;
}

function formatChord(chord: Chord, platform: PlatformId): string {
  if (platform === "mac") {
    // Apple 的按键书写顺序：⌥ ⇧ ⌘，命令符号贴在最后、紧挨键名。
    const modifiers = `${chord.alt ? "⌥" : ""}${chord.shift ? "⇧" : ""}${chord.mod === false ? "" : "⌘"}`;
    return `${modifiers}${chord.label ?? chord.keys?.[0] ?? ""}`;
  }
  const parts: string[] = [];
  if (chord.mod !== false) parts.push("Ctrl");
  if (chord.alt) parts.push("Alt");
  if (chord.shift) parts.push("Shift");
  parts.push(chord.label ?? chord.keys?.[0] ?? "");
  return parts.join("+");
}

/** 一个动作在该平台上的全部按键写法（例如 Windows 的 redo 是 Ctrl+Shift+Z / Ctrl+Y）。 */
export function shortcutLabels(id: ShortcutId, platform: PlatformId): string[] {
  const labels = tableFor(platform)[id]
    .filter((chord) => !chord.hidden)
    .map((chord) => formatChord(chord, platform));
  // 同一动作的多个 chord 可能显示成同一个写法，去重后再展示。
  return [...new Set(labels)];
}

/** 用于 tooltip / README 的展示文本，多个写法用 " / " 连接。 */
export function shortcutLabel(id: ShortcutId, platform: PlatformId): string {
  return shortcutLabels(id, platform).join(" / ");
}
