import esbuild from "esbuild";
import { renameSync, rmSync, writeFileSync } from "node:fs";
import process from "node:process";

const production = process.argv[2] === "production";

/**
 * Windows 上部分安全软件会拒绝 `esbuild.exe` 直接覆盖已有产物
 * （`Failed to write to output file: open ...main.js: Access is denied.`），
 * 但新建文件、node 写文件、改名都正常。所以先写临时文件再整体替换。
 */
function replaceAtomically(target, contents) {
  const temp = `${target}.tmp`;
  writeFileSync(temp, contents);
  try {
    renameSync(temp, target);
  } catch {
    rmSync(target, { force: true });
    renameSync(temp, target);
  }
}

/** @type {import("esbuild").Plugin} */
const atomicOutput = {
  name: "atomic-output",
  setup(build) {
    build.onEnd((result) => {
      if (result.errors.length > 0) return;
      for (const file of result.outputFiles ?? []) {
        replaceAtomically(file.path, file.contents);
        console.log(`  ${file.path}  ${(file.contents.length / 1024).toFixed(1)}kb`);
      }
    });
  },
};

/** @type {import("esbuild").BuildOptions} */
const options = {
  entryPoints: ["src/main.ts"],
  bundle: true,
  external: ["obsidian", "electron", "@codemirror/*", "@lezer/*"],
  format: "cjs",
  target: "es2022",
  logLevel: "info",
  sourcemap: production ? false : "inline",
  treeShaking: true,
  minify: production,
  outfile: "main.js",
  write: false,
  plugins: [atomicOutput],
};

const context = await esbuild.context(options);

if (production) {
  await context.rebuild();
  await context.dispose();
} else {
  await context.watch();
}
