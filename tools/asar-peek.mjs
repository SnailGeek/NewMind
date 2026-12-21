// 解析 XMind 的 app.asar：列出条目、按需提取文件（不依赖 @electron/asar）
import { openSync, readSync, fstatSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

const asarPath = process.argv[2];
const mode = process.argv[3] ?? "list";
const pattern = new RegExp(process.argv[4] ?? ".", "i");
const outDir = process.argv[5] ?? "tmp/xmind-asar";

const fd = openSync(asarPath, "r");
const header = Buffer.alloc(16);
readSync(fd, header, 0, 16, 0);
if (header.readUInt32LE(0) !== 4) throw new Error("不是 asar 文件");
const headerSize = header.readUInt32LE(12);
const jsonBuf = Buffer.alloc(headerSize);
readSync(fd, jsonBuf, 0, headerSize, 16);
const index = JSON.parse(jsonBuf.toString("utf8").replace(/\0+$/, ""));
const base = 16 + headerSize;

const files = [];
function walk(node, prefix) {
  for (const [name, entry] of Object.entries(node.files ?? {})) {
    const p = prefix ? `${prefix}/${name}` : name;
    if (entry.files) walk(entry, p);
    else if (entry.size !== undefined) files.push({ path: p, size: entry.size, offset: base + Number(entry.offset) });
  }
}
walk(index, "");

if (mode === "list") {
  const hits = files.filter((f) => pattern.test(f.path));
  for (const f of (process.argv[6] === "all" ? hits : hits.slice(0, 80))) console.log(`${(f.size / 1024).toFixed(1).padStart(8)}K  ${f.path}`);
  console.log(`--- ${hits.length} matched / ${files.length} total`);
} else if (mode === "extract") {
  for (const f of files.filter((x) => pattern.test(x.path))) {
    const target = path.join(outDir, f.path.replace(/[:*?"<>|]/g, "_"));
    mkdirSync(path.dirname(target), { recursive: true });
    const buf = Buffer.alloc(f.size);
    readSync(fd, buf, 0, f.size, f.offset);
    writeFileSync(target, buf);
    console.log(`extracted ${target} (${f.size}B)`);
  }
}
