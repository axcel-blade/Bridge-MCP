import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist/**", "node_modules/**", "site/**", "release/**", "logs/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "no-console": ["error", { allow: ["error"] }],
    },
  },
  {
    // Bridge runs this as ES3.
    files: ["bridge-scripts/**/*.jsx"],
    languageOptions: {
      ecmaVersion: 3,
      sourceType: "script",
      globals: Object.fromEntries(["$", "app", "File", "Folder", "Thumbnail", "Metadata", "XMPConst", "XMPMeta", "ExternalObject"].map((n) => [n, "readonly"])),
    },
    rules: { "@typescript-eslint/no-unused-vars": ["error", { caughtErrors: "none" }], "no-var": "off", "no-prototype-builtins": "off", "no-useless-escape": "off" },
  },
  {
    files: ["scripts/**/*.{ts,mjs}", "tests/**"],
    languageOptions: { globals: { Buffer: "readonly", console: "readonly", process: "readonly", fetch: "readonly", setTimeout: "readonly", URL: "readonly" } },
    rules: { "no-console": "off", "@typescript-eslint/no-explicit-any": "off" },
  },
);
