import { build } from "esbuild";

// IINA evaluates entry files as classic scripts in JavaScriptCore.
await build({
  entryPoints: ["src/main.ts", "src/global.ts"],
  outdir: "dist",
  bundle: true,
  format: "iife",
  target: "es2020",
  platform: "neutral",
  logLevel: "warning",
});
