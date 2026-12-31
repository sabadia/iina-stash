import { copyFile, mkdir, rm } from "node:fs/promises";
import { build } from "esbuild";

const shared = { bundle: true, format: "iife", target: "es2020", logLevel: "warning" };

await rm("dist", { recursive: true, force: true });
// IINA evaluates entry files as classic scripts in JavaScriptCore.
await build({
  ...shared,
  entryPoints: ["src/main.ts", "src/global.ts"],
  outdir: "dist",
  platform: "neutral",
});
await build({
  ...shared,
  entryPoints: ["src/ui/window.tsx", "src/ui/sidebar.tsx"],
  outdir: "dist/ui",
  platform: "browser",
  jsx: "automatic",
  jsxImportSource: "preact",
  minify: true,
});
await mkdir("dist/ui", { recursive: true });
for (const file of ["window.html", "sidebar.html", "style.css"])
  await copyFile(`src/ui/${file}`, `dist/ui/${file}`);
