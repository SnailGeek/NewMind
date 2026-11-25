import esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["tools/preview.ts"],
  bundle: true,
  format: "iife",
  target: "es2022",
  loader: { ".md": "text" },
  outfile: "docs/preview/preview.js",
  logLevel: "info",
});
