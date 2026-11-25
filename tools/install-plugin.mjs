/**
 * 把构建产物安装到指定 Obsidian 库的插件目录。
 *
 * 用法：node tools/install-plugin.mjs "/path/to/Vault"
 * 生成位置：<Vault>/.obsidian/plugins/newmind/{main.js,manifest.json,styles.css}
 */
import { copyFile, mkdir, access, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const vault = process.argv[2];
if (!vault) {
  console.error("用法：node tools/install-plugin.mjs \"/path/to/Vault\"");
  process.exit(1);
}

const projectRoot = fileURLToPath(new URL("..", import.meta.url));
const artifacts = ["main.js", "manifest.json", "styles.css"];

for (const name of artifacts) {
  await access(path.join(projectRoot, name)).catch(() => {
    console.error(`缺少构建产物 ${name}，请先运行 npm run build`);
    process.exit(1);
  });
}

const target = path.join(vault, ".obsidian", "plugins", "newmind");
await mkdir(target, { recursive: true });
for (const name of artifacts) {
  await copyFile(path.join(projectRoot, name), path.join(target, name));
}

const manifest = JSON.parse(await readFile(path.join(projectRoot, "manifest.json"), "utf8"));
const version = manifest.version ?? "0.1.0";
console.log(`已安装 NewMind ${version} → ${target}`);
console.log("接着在 Obsidian：设置 → 第三方插件 → 重新加载 → 启用 NewMind。");
