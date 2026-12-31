import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist/", "node_modules/", "spike/"] },
  ...tseslint.configs.recommended,
  {
    // Core is pure logic: no IINA runtime, no adapters, no UI.
    files: ["src/core/**/*.ts"],
    rules: {
      "no-restricted-globals": ["error", "iina", "window", "document", "fetch"],
      "no-restricted-imports": ["error", { patterns: ["**/adapters/*", "**/ui/*"] }],
    },
  },
);
