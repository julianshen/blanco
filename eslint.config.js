import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";
import blanco from "./tools/eslint/boundaries.js";

const BROWSER_GLOBALS = ["window", "document", "navigator", "localStorage", "sessionStorage"];

const restrictedSyntax = [
  {
    selector: "TSEnumDeclaration",
    message: "Use a union of string literals. Wire and file formats are JSON (arch p5, p18).",
  },
  {
    selector: "ExportDefaultDeclaration",
    message: "Use named exports so public entry points stay greppable.",
  },
];

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/dist/**", "coverage/**", "docs/**", "contracts/**"] },
  {
    linterOptions: {
      noInlineConfig: true,
      reportUnusedDisableDirectives: "error",
    },
  },
  js.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    plugins: { blanco },
    rules: {
      "blanco/boundaries": "error",
      "@typescript-eslint/ban-ts-comment": [
        "error",
        {
          "ts-ignore": true,
          "ts-nocheck": true,
          "ts-expect-error": true,
          "ts-check": false,
        },
      ],
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/explicit-module-boundary-types": "error",
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      eqeqeq: ["error", "always"],
      "no-console": "error",
      "no-restricted-syntax": ["error", ...restrictedSyntax],
    },
  },
  {
    files: ["{packages,plugins,apps}/**/*.{js,jsx,mjs,cjs}"],
    plugins: { blanco },
    rules: { "blanco/boundaries": "error" },
  },
  {
    // The editor owns no browser-global singleton; two editors can share a page (arch p4).
    // Plugin domain rules also run on the server (arch p10).
    files: ["packages/editor/src/**/*.{ts,tsx}", "plugins/*/src/rules/**/*.ts"],
    rules: { "no-restricted-globals": ["error", ...BROWSER_GLOBALS] },
  },
  {
    files: ["packages/react/**/*.{ts,tsx}", "plugins/**/*.{ts,tsx}", "apps/demo/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
    },
  },
  {
    files: ["apps/server/**/*.test.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...restrictedSyntax,
        {
          selector: 'NewExpression[callee.name="PgliteStorage"][arguments.0.value="memory://"]',
          message: "Use emptyTestStorage() to avoid running PostgreSQL initdb in the test.",
        },
      ],
    },
  },
  {
    files: ["apps/server/**/*.ts", "apps/worker/**/*.ts"],
    languageOptions: { globals: globals.node },
  },
  {
    files: ["**/*.test.{ts,tsx}"],
    rules: { "@typescript-eslint/no-non-null-assertion": "off" },
  },
  {
    files: ["*.config.{js,ts}", "tools/**/*.js"],
    languageOptions: { globals: globals.node },
    rules: { "no-restricted-syntax": "off" },
  },
);
