// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from "vitest"
import { recoverTypedDataAddress } from "viem"
import { privateKeyToAccount } from "viem/accounts"

const PRIVATE_KEY =
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d" as const
const ADDRESS = privateKeyToAccount(PRIVATE_KEY).address

const state = vi.hoisted(() => ({
  account: null as { id: string; address: string } | null,
  privateKey: "",
  chainId: 1 as number | null,
  signMessage: null as null | ((args: { message: unknown }) => Promise<string>)
}))

vi.mock("./wallet", () => ({
  getActiveAccount: async () => state.account,
  getAccountClient: async () => ({
    account: { address: state.account?.address },
    signMessage: (args: { message: unknown }) => state.signMessage!(args)
  })
}))

vi.mock("./keyVault", () => ({
  getDecryptedPrivateKey: async () => state.privateKey
}))

vi.mock("~utils/storageArea", () => ({
  WalletStorage: class {
    async get() {
      return undefined
    }
    async set() {}
    async remove() {}
  }
}))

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

vi.mock("~/utils/storage", () => ({
  getSelectedNetwork: async () => state.chainId
}))

vi.mock("~/config/chains", () => ({
  getChainById: (id: number) => ({ id, name: `chain-${id}` }),
  defaultChain: { id: 1, name: "mainnet" }
}))

import { signLegacy, signPersonalMessage, signTypedData } from "~services/signing"

beforeEach(() => {
  state.account = { id: "a1", address: ADDRESS }
  state.privateKey = PRIVATE_KEY
  state.chainId = 1
  state.signMessage = vi.fn(async () => "0xsigned")
})

describe("signPersonalMessage", () => {
  it("returns the client signature", async () => {
    await expect(signPersonalMessage("hello", ADDRESS)).resolves.toBe("0xsigned")
  })

  it("rejects when the address does not match the active account", async () => {
    await expect(signPersonalMessage("hello", "0x0000000000000000000000000000000000000000")).rejects.toThrow(
      /failed to sign message/i
    )
  })

  it("rejects when no account is active", async () => {
    state.account = null
    await expect(signPersonalMessage("hello", ADDRESS)).rejects.toThrow(/failed to sign message/i)
  })
})

describe("signLegacy", () => {
  it("rejects on address mismatch without calling the client", async () => {
    await expect(signLegacy("0xdeadbeef", "0x0000000000000000000000000000000000000000")).rejects.toThrow(
      /failed to sign message/i
    )
    expect(state.signMessage).not.toHaveBeenCalled()
  })
})

describe("signTypedData", () => {
  const typedData = {
    domain: { name: "Wallet Pro Test", version: "1", chainId: 1 },
    types: {
      Person: [
        { name: "name", type: "string" },
        { name: "wallet", type: "address" }
      ]
    },
    primaryType: "Person",
    message: { name: "Alice", wallet: ADDRESS }
  }

  it("produces a signature recoverable to the account", async () => {
    const signature = await signTypedData(ADDRESS, typedData)

    const recovered = await recoverTypedDataAddress({
      domain: typedData.domain,
      types: typedData.types,
      primaryType: "Person",
      message: typedData.message,
      signature: signature as `0x${string}`
    })
    expect(recovered).toBe(ADDRESS)
  })

  it("accepts the typed data as a JSON string", async () => {
    const signature = await signTypedData(ADDRESS, JSON.stringify(typedData))
    expect(signature).toMatch(/^0x[0-9a-f]{130}$/)
  })

  it("rejects when the account is not active", async () => {
    state.account = null
    await expect(signTypedData(ADDRESS, typedData)).rejects.toThrow(/failed to sign typed data/i)
  })
})
