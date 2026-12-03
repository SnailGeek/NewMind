export type MarkerGroup = "priority" | "task" | "flag" | "star" | "smiley" | "symbol";

export type Marker = {
  id: string;
  group: MarkerGroup;
  label: string;
  title: string;
  color: string;
};

const priority = (level: number, color: string): Marker => ({
  id: `priority-${level}`,
  group: "priority",
  label: String(level),
  title: `优先级 ${level}`,
  color,
});

const flag = (name: string, color: string): Marker => ({
  id: `flag-${name}`,
  group: "flag",
  label: "⚑",
  title: `旗帜：${name}`,
  color,
});

const star = (name: string, color: string): Marker => ({
  id: `star-${name}`,
  group: "star",
  label: "★",
  title: `星标：${name}`,
  color,
});

/** XMind 本地可离线复刻的标记集合；id 直接写进节点的 markers 字段。 */
export const MARKERS: Marker[] = [
  priority(1, "#E5484D"),
  priority(2, "#E8772E"),
  priority(3, "#E8A33D"),
  priority(4, "#D9C22B"),
  priority(5, "#4FA85B"),
  priority(6, "#3A8FD9"),
  priority(7, "#7A5BD9"),
  { id: "task-done", group: "task", label: "✓", title: "已完成", color: "#2E9E5B" },
  { id: "task-start", group: "task", label: "▶", title: "进行中", color: "#3A8FD9" },
  { id: "task-half", group: "task", label: "◐", title: "完成一半", color: "#E8A33D" },
  { id: "task-pause", group: "task", label: "Ⅱ", title: "暂停", color: "#8C8C8C" },
  flag("red", "#E5484D"),
  flag("orange", "#E8772E"),
  flag("yellow", "#D9C22B"),
  flag("green", "#4FA85B"),
  flag("blue", "#3A8FD9"),
  flag("purple", "#7A5BD9"),
  star("red", "#E5484D"),
  star("orange", "#E8772E"),
  star("yellow", "#D9C22B"),
  star("green", "#4FA85B"),
  star("blue", "#3A8FD9"),
  star("purple", "#7A5BD9"),
  { id: "smiley-smile", group: "smiley", label: "☺", title: "微笑", color: "#F2B804" },
  { id: "smiley-laugh", group: "smiley", label: "☻", title: "大笑", color: "#F2B804" },
  { id: "smiley-sad", group: "smiley", label: "☹", title: "难过", color: "#8C8C8C" },
  { id: "smiley-angry", group: "smiley", label: "☹", title: "生气", color: "#E5484D" },
  { id: "symbol-plus", group: "symbol", label: "+", title: "加号", color: "#4FA85B" },
  { id: "symbol-minus", group: "symbol", label: "−", title: "减号", color: "#E5484D" },
  { id: "symbol-question", group: "symbol", label: "?", title: "疑问", color: "#3A8FD9" },
  { id: "symbol-exclamation", group: "symbol", label: "!", title: "重点", color: "#E5484D" },
  { id: "symbol-like", group: "symbol", label: "♡", title: "喜欢", color: "#E5484D" },
  { id: "symbol-dislike", group: "symbol", label: "✕", title: "反对", color: "#8C8C8C" },
];

export const MARKER_GROUPS: { group: MarkerGroup; title: string }[] = [
  { group: "priority", title: "优先级" },
  { group: "task", title: "任务" },
  { group: "flag", title: "旗帜" },
  { group: "star", title: "星标" },
  { group: "smiley", title: "表情" },
  { group: "symbol", title: "符号" },
];

const BY_ID = new Map(MARKERS.map((marker) => [marker.id, marker]));

export function markerById(id: string): Marker | undefined {
  return BY_ID.get(id);
}
