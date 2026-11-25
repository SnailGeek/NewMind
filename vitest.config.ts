import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      // 视图层只依赖 obsidian 的少数 API；测试用替身替代整个模块，
      // 这样 NewMindView 可以在 jsdom 里真实跑起来。
      obsidian: new URL("./tests/support/obsidian-stub.ts", import.meta.url).pathname,
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
