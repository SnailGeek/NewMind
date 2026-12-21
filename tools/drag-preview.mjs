/**
 * 生成拖拽视觉对照图：用真实的 layout / scene / svg-painter 代码渲染一个示例图，
 * 分别摆出「同级插入」「成为子级」「拖到空白」「整组拖动」四种落点，再交给无头 Chromium 截图。
 *
 * 用法：node tools/drag-preview.mjs [输出目录]
 * 需要 Edge/Chrome：默认找 Windows 版 Edge，可用 EDGE_PATH 覆盖。
 */
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.resolve(root, process.argv[2] ?? "docs");
const out = path.join(root, "tmp/drag-preview");
mkdirSync(out, { recursive: true });
mkdirSync(outDir, { recursive: true });

const browser =
  process.env.EDGE_PATH ??
  [
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].find((candidate) => existsSync(candidate));
if (browser === undefined) throw new Error("找不到 Chromium 浏览器，请设置 EDGE_PATH");

await build({
  entryPoints: [path.join(root, "tools/drag-preview/fixture.ts")],
  bundle: true,
  format: "iife",
  platform: "browser",
  outfile: path.join(out, "bundle.js"),
  logLevel: "warning",
});
copyFileSync(path.join(root, "tools/drag-preview/index.html"), path.join(out, "index.html"));

const page = pathToFileURL(path.join(out, "index.html")).href;
const modes = ["sibling", "child", "floating", "group", "hover"];
for (const mode of modes) {
  const target = path.join(outDir, `drag-preview-${mode}.png`);
  execFileSync(
    browser,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--virtual-time-budget=1200",
      "--force-device-scale-factor=2",
      "--window-size=1200,700",
      `--screenshot=${target}`,
      `${page}?mode=${mode}`,
    ],
    { stdio: "ignore" },
  );
  console.log(`已生成 ${path.relative(root, target)}`);
}

