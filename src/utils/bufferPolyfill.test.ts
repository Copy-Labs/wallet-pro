// @vitest-environment node

import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("webextension-polyfill", () => ({
  default: {
    storage: {
      local: {
        get: async () => ({}),
        set: async () => {},
        remove: async () => {}
      }
    }
  }
}))

const HARDHAT_0_KEY =
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"

afterEach(() => {
  vi.resetModules()
})

describe("buffer polyfill (browser simulation)", () => {
  it("installs global Buffer when missing and bip39 seed derivation works without a native Buffer", async () => {
    const g = globalThis as Record<string, unknown>
    const saved = g.Buffer
    delete g.Buffer
    try {
      vi.resetModules()
      await import("~utils/bufferPolyfill")
      expect(typeof g.Buffer).toBe("function")

      const { derivePrivateKeyFromSeed } = await import("~services/recovery")
      const derived = derivePrivateKeyFromSeed(
        "test test test test test test test test test test test junk",
        0
      )
      expect(derived).toBe(HARDHAT_0_KEY)
    } finally {
      g.Buffer = saved
    }
  })
})
