// @vitest-environment node

import { describe, expect, it, vi } from "vitest"

// recovery.ts imports the webextension polyfill at module load; these tests
// only exercise the pure derivation helpers.
vi.mock("webextension-polyfill", () => ({
  default: { storage: { local: { get: async () => ({}), set: async () => {}, remove: async () => {} } } }
}))

import {
  deriveAccountsFromSeed,
  derivePrivateKeyFromSeed,
  generateSeedPhrase,
  validateSeedPhrase
} from "~services/recovery"

// Standard BIP-39 test mnemonic (Hardhat/Ganache default).
const MNEMONIC = "test test test test test test test test test test test junk"

// Known m/44'/60'/0'/0/{i} addresses for that mnemonic.
const KNOWN_ADDRESSES = [
  "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
  "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
  "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC"
]

describe("seed phrase helpers", () => {
  it("generates valid 12-word mnemonics", () => {
    const mnemonic = generateSeedPhrase()
    expect(mnemonic.split(" ")).toHaveLength(12)
    expect(validateSeedPhrase(mnemonic)).toBe(true)
  })

  it("rejects invalid mnemonics", () => {
    expect(validateSeedPhrase("not a real seed phrase")).toBe(false)
  })
})

describe("derivePrivateKeyFromSeed", () => {
  it("derives a well-formed key per index", () => {
    for (const index of KNOWN_ADDRESSES.keys()) {
      const key = derivePrivateKeyFromSeed(MNEMONIC, index)
      expect(key).toMatch(/^0x[0-9a-f]{64}$/)
    }
  })

  it("is deterministic", () => {
    expect(derivePrivateKeyFromSeed(MNEMONIC, 0)).toBe(derivePrivateKeyFromSeed(MNEMONIC, 0))
  })

  it("derives different keys per index", () => {
    expect(derivePrivateKeyFromSeed(MNEMONIC, 0)).not.toBe(derivePrivateKeyFromSeed(MNEMONIC, 1))
  })

  it("throws for an invalid mnemonic", () => {
    expect(() => derivePrivateKeyFromSeed("invalid words here", 0)).toThrow(/invalid seed phrase/i)
  })
})

describe("deriveAccountsFromSeed", () => {
  it("returns the known addresses", () => {
    const accounts = deriveAccountsFromSeed(MNEMONIC, KNOWN_ADDRESSES.length)
    expect(accounts.map((a) => a.address)).toEqual(KNOWN_ADDRESSES)
    expect(accounts.map((a) => a.index)).toEqual([0, 1, 2])
  })

  it("honours startIndex", () => {
    const [account] = deriveAccountsFromSeed(MNEMONIC, 1, 1)
    expect(account.address).toBe(KNOWN_ADDRESSES[1])
    expect(account.index).toBe(1)
  })
})
