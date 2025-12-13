import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import globals from "globals";

export default tseslint.config(
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    ignores: ["dist/**", "node_modules/**", ".wrangler/**"],
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      // React hooks rules
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": [
        "warn",
        { allowConstantExport: true },
      ],

      // TypeScript rules
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/no-explicit-any": "warn",

      // PRD-00: Ban process.env usage in Worker environment
      // process.env is not available in Cloudflare Workers runtime
      // Use c.env (Hono context) for server-side, import.meta.env for client-side
      "no-restricted-properties": [
        "error",
        {
          object: "process",
          property: "env",
          message:
            "process.env is not available in Cloudflare Workers. Use c.env for server-side or import.meta.env for client-side.",
        },
      ],
    },
  },
  // Legacy AI services - temporarily allow process.env until PRD-05 rewrite
  {
    files: [
      "src/services/ai/**/*.ts",
      "src/shared/constants/image-source.ts",
    ],
    rules: {
      "no-restricted-properties": "off",
    },
  }
);

