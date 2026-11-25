/**
 * Renders docs/preview/index.html with the local Chromium build and writes a PNG,
 * so layout and styling can be inspected without Obsidian.
 *
 * Usage: node tools/screenshot-preview.mjs [输出路径]
 */
import { createRequire } from "node:module";
import path from "node:path";
import os from "node:os";

const requireFromHere = createRequire(import.meta.url);
const playwrightCore = requireFromHere(
  path.join(
    os.homedir(),
    ".nvm/versions/node/v24.18.0/lib/node_modules/@playwright/cli/node_modules/playwright-core",
  ),
);

const executablePath = path.join(
  os.homedir(),
  "Library/Caches/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-mac-x64/chrome-headless-shell",
);

const output = process.argv[2] ?? "docs/preview/preview.png";
const query = process.argv[3] ?? "";
const pageUrl = new URL("../docs/preview/index.html", import.meta.url).href + query;

const browser = await playwrightCore.chromium.launch({ executablePath });
const page = await browser.newPage({ viewport: { width: 1198, height: 654 }, deviceScaleFactor: 2 });
await page.goto(pageUrl);
await page.waitForTimeout(400);
await page.screenshot({ path: output });
await browser.close();
console.log(`已生成 ${output}`);
