import js from "@eslint/js"
import reactHooks from "eslint-plugin-react-hooks"
import globals from "globals"
import tseslint from "typescript-eslint"

export default tseslint.config(
  {
    ignores: [
      "node_modules",
      "build",
      "dist",
      "out",
      ".plasmo",
      ".next",
      "coverage",
    ]
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.{ts,tsx}"],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.webextensions,
        ...globals.node
      }
    },
    plugins: {
      "react-hooks": reactHooks
    },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",

      // TypeScript already resolves identifiers; the base rule produces false
      // positives for type-only references.
      "no-undef": "off",
      "no-unused-vars": "off",
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }
      ],

      // All console output goes through ~utils/logger (redaction, dev gating).
      "no-console": "error",

      // The codebase uses `any` at RPC/approval boundaries; tightening these is
      // tracked in Phase 4.2/4.3 of the remediation checklist.
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-require-imports": "off",
      "@typescript-eslint/ban-ts-comment": "off",

      "no-empty": ["warn", { allowEmptyCatch: true }],
      "no-useless-escape": "warn",
      "prefer-const": "warn"
    }
  },
  {
    // The logger is the single place allowed to touch the console.
    files: ["src/utils/logger.ts"],
    rules: { "no-console": "off" }
  }
)
