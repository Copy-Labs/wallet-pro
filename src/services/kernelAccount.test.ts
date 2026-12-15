// @vitest-environment node

import { describe, expect, it, vi } from "vitest"
import { sepolia } from "viem/chains"

const store = vi.hoisted(() => ({ data: {} as Record<string, unknown> }))

vi.mock("~utils/storageArea", () => ({
  WalletStorage: class {
    async get(key: string) {
      return store.data[key]
    }
    async set(key: string, value: unknown) {
      store.data[key] = value
    }
    async remove(key: string) {
      delete store.data[key]
    }
  }
}))

vi.mock("~services/keyVault", () => ({
  // well-known Hardhat account #0 key (public test key)
  getDecryptedPrivateKey: async () =>
    "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"
}))

import { buildKernelAdapter, isKernelAccount } from "~services/kernelAccount"
import type { WalletAccount } from "~/types/account"

const OWNER = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"
const KERNEL_ADDR = "0x347BD2CF2fF1316696EF95bfd2343aD158EA4bEa"

const kernelAccount = {
  id: "account_kernel_1",
  name: "Kernel 1",
  address: KERNEL_ADDR,
  createdAt: 1,
  lastUsed: 1,
  accountType: "kernel",
  kernelOwnerAddress: OWNER,
  kernelChainId: 11155111
} as unknown as WalletAccount

describe("isKernelAccount", () => {
  it("identifies kernel accounts with an owner", () => {
    expect(isKernelAccount(kernelAccount)).toBe(true)
  })

  it("rejects smart/imported accounts, missing owner, and null", () => {
    expect(isKernelAccount({ ...kernelAccount, accountType: "smart" })).toBe(false)
    expect(isKernelAccount({ ...kernelAccount, accountType: "imported" })).toBe(false)
    expect(isKernelAccount({ ...kernelAccount, kernelOwnerAddress: undefined })).toBe(false)
    expect(isKernelAccount(null)).toBe(false)
    expect(isKernelAccount(undefined)).toBe(false)
  })
})

describe("buildKernelAdapter", () => {
  it("throws for non-kernel accounts", () => {
    expect(() =>
      buildKernelAdapter({ ...kernelAccount, accountType: "smart" } as WalletAccount, sepolia)
    ).toThrow(/not a Kernel account/)
  })

  it("wires signer + funder to the vault owner key", async () => {
    const adapter = buildKernelAdapter(kernelAccount, sepolia)
    expect(adapter.kind).toBe("kernel-v3")

    const deps = (adapter as any).deps
    const signer = await deps.getSigner(OWNER)
    expect(signer.address).toBe(OWNER)

    const funder = await deps.getFunderWalletClient(sepolia)
    expect(funder.account.address).toBe(OWNER)
  })
})
