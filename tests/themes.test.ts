import { describe, expect, it } from "vitest";
import {
  DEFAULT_ROOT_FONT_SIZE,
  THEME_SKELETONS,
  paletteForTheme,
  resolveTheme,
  skeletonById,
} from "../src/model/themes";

describe("theme skeletons", () => {
  it("resolves the classic dark skeleton by default", () => {
    const theme = resolveTheme(undefined);
    expect(theme.background).toBe("#0D0D0D");
    expect(theme.lineWidth).toBe(4);
    expect(theme.fontSize).toBe(DEFAULT_ROOT_FONT_SIZE);
    expect(theme.branchPalette).toHaveLength(4);
  });

  it("expands a skeleton reference and lets explicit fields override it", () => {
    const theme = resolveTheme({ skeleton: "ocean", fontSize: 72, lineWidth: 6 });
    expect(theme.background).toBe("#081A24");
    expect(theme.branchPalette[0]).toBe("#2EC4B6");
    expect(theme.fontSize).toBe(72);
    expect(theme.lineWidth).toBe(6);
  });

  it("falls back to the default skeleton for an unknown id", () => {
    expect(skeletonById("missing")).toBeUndefined();
    expect(resolveTheme({ skeleton: "missing" }).background).toBe("#0D0D0D");
  });

  it("ships every skeleton with a unique id and a background", () => {
    const ids = new Set(THEME_SKELETONS.map((skeleton) => skeleton.id));
    expect(ids.size).toBe(THEME_SKELETONS.length);
    for (const skeleton of THEME_SKELETONS) {
      expect(skeleton.theme.background).toBeTruthy();
      expect(skeleton.theme.branchPalette?.length).toBeGreaterThan(0);
    }
  });

  it("derives readable text colors and child fills from the branch palette", () => {
    const palette = paletteForTheme({ skeleton: "classic-dark" });
    expect(palette[0]).toMatchObject({ branch: "#F2F2F2", branchText: "#000000" });
    expect(palette[1]).toMatchObject({ branch: "#F22916", branchText: "#FFFFFF" });
    expect(palette[0]!.child).not.toBe(palette[0]!.branch);
  });
});
