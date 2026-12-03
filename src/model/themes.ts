import type { ThemeSettings } from "./document";

export type PaletteEntry = {
  branch: string;
  branchText: string;
  child: string;
  childText: string;
};

export type ThemeSkeleton = {
  id: string;
  name: string;
  theme: ThemeSettings;
};

/** 内置骨架只存引用；文件里保存 skeleton id，布局时再展开成具体颜色。 */
export const THEME_SKELETONS: ThemeSkeleton[] = [
  {
    id: "classic-dark",
    name: "经典深色",
    theme: {
      background: "#0D0D0D",
      branchPalette: ["#F2F2F2", "#F22916", "#F2B804", "#233ED9"],
      lineWidth: 4,
    },
  },
  {
    id: "classic-light",
    name: "经典浅色",
    theme: {
      background: "#F7F7F5",
      branchPalette: ["#D9D9D9", "#D64535", "#E0A800", "#3A55D9"],
      lineWidth: 1.5,
    },
  },
  {
    id: "colorful",
    name: "活力",
    theme: {
      background: "#FFF8EE",
      branchPalette: ["#FF8A3D", "#E84A5F", "#3FBF7F", "#5B6CFF", "#B05CFF"],
      lineWidth: 3,
    },
  },
  {
    id: "mono",
    name: "单色",
    theme: {
      background: "#F4F4F4",
      branchPalette: ["#3B3B3B", "#5C5C5C", "#7A7A7A", "#9A9A9A"],
      lineWidth: 2,
    },
  },
  {
    id: "ocean",
    name: "海洋",
    theme: {
      background: "#081A24",
      branchPalette: ["#2EC4B6", "#3A86FF", "#5E60CE", "#00B4D8"],
      lineWidth: 3,
    },
  },
];

export const DEFAULT_SKELETON_ID = "classic-dark";
export const DEFAULT_ROOT_FONT_SIZE = 56;

export function skeletonById(id: string | undefined): ThemeSkeleton | undefined {
  return THEME_SKELETONS.find((skeleton) => skeleton.id === id);
}

/** 把 skeleton 引用展开成实际设置，显式字段覆盖骨架默认值。 */
export function resolveTheme(theme: ThemeSettings | undefined): Required<
  Pick<ThemeSettings, "background" | "branchPalette" | "fontFamily" | "fontSize" | "lineWidth">
> &
  ThemeSettings {
  const skeleton = skeletonById(theme?.skeleton) ?? skeletonById(DEFAULT_SKELETON_ID)!;
  return {
    ...skeleton.theme,
    ...theme,
    background: theme?.background ?? skeleton.theme.background ?? "#0D0D0D",
    branchPalette:
      theme?.branchPalette && theme.branchPalette.length > 0
        ? theme.branchPalette
        : (skeleton.theme.branchPalette ?? ["#F2F2F2", "#F22916", "#F2B804", "#233ED9"]),
    fontFamily: theme?.fontFamily ?? skeleton.theme.fontFamily ?? "system-ui, sans-serif",
    fontSize: theme?.fontSize ?? skeleton.theme.fontSize ?? DEFAULT_ROOT_FONT_SIZE,
    lineWidth: theme?.lineWidth ?? skeleton.theme.lineWidth ?? 4,
  };
}

function parseHex(color: string): [number, number, number] | null {
  const match = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!match) return null;
  const value = Number.parseInt(match[1]!, 16);
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
}

function toHex(rgb: [number, number, number]): string {
  return `#${rgb.map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("")}`;
}

function mix(color: string, toward: string, amount: number): string {
  const source = parseHex(color);
  const target = parseHex(toward);
  if (!source || !target) return color;
  return toHex([
    source[0] + (target[0] - source[0]) * amount,
    source[1] + (target[1] - source[1]) * amount,
    source[2] + (target[2] - source[2]) * amount,
  ]);
}

function readableText(color: string): string {
  const rgb = parseHex(color);
  if (!rgb) return "#FFFFFF";
  const luminance = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
  return luminance > 0.62 ? "#000000" : "#FFFFFF";
}

/** 分支色板：只有分支色是显式输入，文字色与子主题底色按背景派生。 */
export function paletteForTheme(theme: ThemeSettings | undefined): PaletteEntry[] {
  const resolved = resolveTheme(theme);
  return resolved.branchPalette.map((branch) => {
    const child = mix(branch, resolved.background, 0.72);
    return {
      branch,
      branchText: readableText(branch),
      child,
      childText: readableText(child),
    };
  });
}
