import { fileURLToPath } from "node:url"

import { defineConfig } from "vitest/config"

const srcDir = fileURLToPath(new URL("./src", import.meta.url))

export default defineConfig({
  resolve: {
    // Mirrors the tsconfig `~*` -> `./src/*` path alias.
    alias: [{ find: /^~/, replacement: `${srcDir}/` }]
  },
  test: {
    environment: "happy-dom",
    include: ["src/**/*.test.{ts,tsx}"],
    passWithNoTests: true,
    coverage: {
      provider: "v8",
      include: ["src/services/**/*.ts", "src/background/**/*.ts"],
      exclude: ["**/*.test.ts", "**/*.d.ts"],
      // Security-critical modules must stay well covered. The global floor is
      // a ratchet at today's level: raise it as more services gain tests.
      thresholds: {
        lines: 10,
        statements: 10,
        functions: 14,
        "src/services/encryption.ts": { lines: 60 },
        "src/services/keyVault.ts": { lines: 60 }
      }
    }
  }
})
