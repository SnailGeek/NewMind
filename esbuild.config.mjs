import esbuild from "esbuild";
import process from "node:process";

const production = process.argv[2] === "production";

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
};

const context = await esbuild.context(options);

if (production) {
  await context.rebuild();
  await context.dispose();
} else {
  await context.watch();
}
