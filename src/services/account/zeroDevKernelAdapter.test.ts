// @vitest-environment node

import { describe, expect, it, vi } from "vitest"
import { sepolia } from "viem/chains"
import { mnemonicToAccount } from "viem/accounts"

import { AccountAdapterError } from "./accountAdapter"
import { ZeroDevKernelAdapter } from "./zeroDevKernelAdapter"

const OWNER = mnemonicToAccount(
  "test test test test test test test test test test test junk",
  { addressIndex: 5 }
)
const ACCOUNT = "0x347BD2CF2fF1316696EF95bfd2343aD158EA4bEa" as const

function fakeKernelAccount(overrides: Record<string, unknown> = {}) {
  return {
    address: ACCOUNT,
    signMessage: vi.fn(async () => "0xsignature" as const),
    signTypedData: vi.fn(async () => "0xtyped" as const),
    encodeCalls: vi.fn(async () => "0xcalldata" as const),
    signUserOperation: vi.fn(async () => "0xusersig" as const),
    getFactoryArgs: vi.fn(async () => ({
      factory: "0x2577507b78c2008Ff367261CB6285d44ba5eF2E9",
      factoryData: "0xfactorydata"
    })),
    ...overrides
  }
}

interface FakeOverrides {
  readContract?: (args: any) => Promise<unknown>
  getCode?: (args: any) => Promise<unknown>
  waitForTransactionReceipt?: (args: any) => Promise<unknown>
  getTransactionReceipt?: (args: any) => Promise<unknown>
}

function makeAdapter(overrides: Partial<ConstructorParameters<typeof ZeroDevKernelAdapter>[0]> & { fakeAccount?: any; fakeClient?: FakeOverrides } = {}) {
  const fakeAccount = overrides.fakeAccount ?? fakeKernelAccount()
  const fakeClient: FakeOverrides = overrides.fakeClient ?? {}
  const funder = {
    account: { address: OWNER.address },
    sendTransaction: vi.fn(async () => "0xtxhash"),
    writeContract: vi.fn(async () => "0xtxhash")
  }
  const adapter = new ZeroDevKernelAdapter({
    accountAddress: ACCOUNT,
    ownerAddress: OWNER.address,
    chainId: sepolia.id,
    getSigner: async () => OWNER as never,
    makePublicClient: (() => ({
      chain: sepolia,
      request: async ({ method }: { method: string }) => {
        if (method === "eth_chainId") return "0xaa36a7"
        throw new Error(`unexpected rpc ${method}`)
      },
      readContract: fakeClient.readContract ?? vi.fn(async () => 0n),
      getCode: fakeClient.getCode ?? vi.fn(async () => "0xcode"),
      waitForTransactionReceipt:
        fakeClient.waitForTransactionReceipt ??
        vi.fn(async () => ({ status: "success", gasUsed: 21_000n })),
      getTransactionReceipt:
        fakeClient.getTransactionReceipt ??
        vi.fn(async () => ({ status: "success", gasUsed: 21_000n }))
    })) as never,
    getFunderWalletClient: (() => funder) as never,
    createKernelAccountFn: (async () => fakeAccount) as never,
    ...overrides
  })
  return { adapter, fakeAccount, funder }
}

describe("ZeroDevKernelAdapter", () => {
  it("reports kernel-v3 kind and honest step-1 capabilities", () => {
    const { adapter } = makeAdapter()
    expect(adapter.kind).toBe("kernel-v3")
    expect(adapter.capabilities()).toEqual({
      kind: "kernel-v3",
      version: "0.3.3",
      capabilities: ["multiChain"]
    })
    expect(adapter.supports("multiChain")).toBe(true)
    expect(adapter.supports("guardianRecovery")).toBe(false)
  })

  it("rejects chain mismatch", async () => {
    const { adapter } = makeAdapter()
    await expect(adapter.describe({ ...sepolia, id: 1 } as never)).rejects.toMatchObject({
      code: "chain-mismatch"
    })
  })

  it("predicts address via the injected kernel factory", async () => {
    const { adapter, fakeAccount } = makeAdapter()
    await expect(adapter.predictAddress(sepolia, { admins: [] })).resolves.toBe(ACCOUNT)
    expect(fakeAccount).toBeTruthy()
  })

  it("rejects passkey admins in init config (step-1 scope)", async () => {
    const { adapter } = makeAdapter()
    await expect(
      adapter.predictAddress(sepolia, { admins: ["cred-1"] })
    ).rejects.toMatchObject({ code: "unsupported" })
  })

  it("describe reflects deployment via getCode", async () => {
    const { adapter } = makeAdapter({
      fakeClient: { getCode: async () => "0x" }
    })
    const d = await adapter.describe(sepolia)
    expect(d).toMatchObject({ deployed: false, kind: "kernel-v3", version: "0.3.3" })
  })

  it("signs messages and typed data in owner mode only", async () => {
    const { adapter, fakeAccount } = makeAdapter()
    await expect(adapter.signMessage(sepolia, "hello", { mode: "owner" })).resolves.toBe(
      "0xsignature"
    )
    expect(fakeAccount.signMessage).toHaveBeenCalled()
    await expect(
      adapter.signTypedData(
        sepolia,
        { domain: {}, types: {}, primaryType: "X", message: {} },
        { mode: "owner" }
      )
    ).resolves.toBe("0xtyped")
    await expect(adapter.signMessage(sepolia, "hi", { mode: "session" })).rejects.toMatchObject({
      code: "unsupported"
    })
  })

  it("sends a UserOperation through the funder and reports its receipt", async () => {
    const { adapter, funder } = makeAdapter({
      fakeClient: {
        readContract: async (args: any) =>
          args.functionName === "getNonce" ? 7n : 0n
      }
    })
    const hash = await adapter.sendUserOperation(
      sepolia,
      { calls: [{ to: OWNER.address, value: 1n, data: "0x" }] },
      { mode: "owner" }
    )
    expect(hash).toMatch(/^0x[0-9a-f]{64}$/)
    expect(funder.writeContract).toHaveBeenCalled()
    const receipt = await adapter.waitForUserOperation(sepolia, hash)
    expect(receipt.success).toBe(true)
    expect(receipt.transactionHash).toBe("0xtxhash")
  })

  it("throws bundler-error when no submitter is configured", async () => {
    const { adapter } = makeAdapter()
    const bare = new ZeroDevKernelAdapter({
      accountAddress: ACCOUNT,
      ownerAddress: OWNER.address,
      chainId: sepolia.id,
      getSigner: async () => OWNER as never,
      makePublicClient: (() => ({})) as never,
      createKernelAccountFn: (async () => fakeKernelAccount()) as never
    })
    await expect(
      bare.sendUserOperation(sepolia, { calls: [] }, { mode: "owner" })
    ).rejects.toMatchObject({ code: "bundler-error" })
    void adapter
  })

  it("reads root validators (ECDSA owner resolution)", async () => {
    const rootId = `0x00${"845adb2c711129d4f3966735ed98a9f09fc4ce57"}`
    const { adapter } = makeAdapter({
      fakeClient: {
        readContract: async (args: any) => {
          if (args.functionName === "rootValidator") return rootId
          if (args.functionName === "ecdsaValidatorStorage") return [OWNER.address]
          return 0n
        }
      }
    })
    const validators = await adapter.getValidators(sepolia)
    expect(validators).toEqual([
      { id: rootId, kind: "ecdsa", signer: OWNER.address, installedAt: 0 }
    ])
  })

  it("throws typed errors for unimplemented management methods", async () => {
    const { adapter } = makeAdapter()
    await expect(
      adapter.addPasskey(sepolia, "cred", { mode: "owner" })
    ).rejects.toMatchObject({ code: "invalid-passkey" })
    const attempts: Array<() => Promise<unknown>> = [
      () => adapter.removeValidator(sepolia, "0x00", { mode: "owner" }),
      () => adapter.getSessionKeys(sepolia),
      () => adapter.addSessionKey(sepolia, OWNER.address, {} as never, { mode: "owner" }),
      () => adapter.revokeSessionKey(sepolia, "0x00", { mode: "owner" }),
      () => (adapter as any).setGuardianConfig(sepolia, {}, { mode: "owner" }),
      () => adapter.proposeRecovery(sepolia, "0x00", { mode: "owner" })
    ]
    for (const attempt of attempts) {
      await expect(attempt()).rejects.toBeInstanceOf(AccountAdapterError)
      await expect(attempt()).rejects.toMatchObject({ code: "unsupported" })
    }
  })
})


describe("ZeroDevKernelAdapter management flows", () => {
  const GUARDIAN = "0x0563bafed691d729fa2b89b845a152f86626f805" as const
  const ROTATION = "0xac644e39983ff86ea7bdcd9725de7626556a0f75" as const
  const G1 = "0x1111111111111111111111111111111111111111" as const
  const G2 = "0x2222222222222222222222222222222222222222" as const

  function echoAccount() {
    return fakeKernelAccount({
      encodeCalls: vi.fn(async (calls: Array<{ data: string }>) => calls[0].data),
      kernelPluginManager: {
        getAction: () => ({ address: "0x0000000000000000000000000000000000000000", selector: "0x00000000" }),
        getValidityData: () => ({ validAfter: 0, validUntil: 0 }),
        getPluginSerializationParams: () => ({ policies: [], permissionId: "0x12345678" }),
        getPluginEnableSignature: async () => "0xenable"
      },
      generateInitCode: async () => "0xinitcode"
    })
  }

  it("installs guardian recovery via sequential sudo ops", async () => {
    const fakeAccount = echoAccount()
    const { adapter, funder } = makeAdapter({
      fakeAccount,
      fakeClient: {
        readContract: async (args: any) => {
          if (args.functionName === "isEnabled") return false
          if (args.functionName === "currentNonce") return 1
          if (args.functionName === "getNonce") return 0n
          return 0n
        }
      }
    } as never)
    const managed = new ZeroDevKernelAdapter({
      ...(adapter as any).deps,
      guardianValidatorAddress: GUARDIAN,
      rotationValidatorAddress: ROTATION
    })
    await managed.setGuardianConfig(
      sepolia,
      { guardians: [G1, G2], threshold: 2, timelockSeconds: 172800, pauseSeconds: 0 },
      { mode: "owner" }
    )
    // install + 3 grants, submitted sequentially
    expect(funder.writeContract).toHaveBeenCalledTimes(4)
  })

  it("updates guardians via a single op when already installed", async () => {
    const fakeAccount = echoAccount()
    const { adapter, funder } = makeAdapter({
      fakeAccount,
      fakeClient: {
        readContract: async (args: any) => {
          if (args.functionName === "isEnabled") return true
          if (args.functionName === "getNonce") return 0n
          return 0n
        }
      }
    } as never)
    const managed = new ZeroDevKernelAdapter({
      ...(adapter as any).deps,
      guardianValidatorAddress: GUARDIAN,
      rotationValidatorAddress: ROTATION
    })
    await managed.setGuardianConfig(
      sepolia,
      { guardians: [G1], threshold: 1, timelockSeconds: 172800, pauseSeconds: 0 },
      { mode: "owner" }
    )
    expect(funder.writeContract).toHaveBeenCalledTimes(1)
  })

  it("rejects invalid guardian configs", async () => {
    const { adapter } = makeAdapter()
    const managed = new ZeroDevKernelAdapter({
      ...(adapter as any).deps,
      guardianValidatorAddress: GUARDIAN,
      rotationValidatorAddress: ROTATION
    })
    await expect(
      managed.setGuardianConfig(
        sepolia,
        { guardians: [G1, G1], threshold: 2, timelockSeconds: 172800, pauseSeconds: 0 },
        { mode: "owner" }
      )
    ).rejects.toMatchObject({ code: "invalid-config" })
  })

  it("registers and revokes external session keys", async () => {
    const records: any[] = []
    const fakeAccount = echoAccount()
    const { adapter } = makeAdapter({ fakeAccount } as never)
    const managed = new ZeroDevKernelAdapter({
      ...(adapter as any).deps,
      sessionStore: {
        save: async (r: any) => {
          records.push(r)
        },
        list: async () => [...records],
        update: async (_a: any, id: string, patch: any) => {
          const i = records.findIndex((r) => r.id === id)
          if (i >= 0) records[i] = { ...records[i], ...patch }
        }
      }
    })
    const signer = "0x3333333333333333333333333333333333333333" as const
    const info = await managed.addSessionKey(
      sepolia,
      signer,
      {
        validAfter: 0,
        validUntil: 0,
        spendingLimit: 1n,
        spendingLimitPeriodSeconds: 0,
        allowedTargets: [G1],
        allowedSelectors: [],
        allowedChainIds: [sepolia.id]
      },
      { mode: "owner" }
    )
    expect(info.signer).toBe(signer)
    expect(info.id).toMatch(/^0x[0-9a-f]{8}$/i)
    expect(records[0]?.serialized).toBeTypeOf("string")

    await managed.revokeSessionKey(sepolia, info.id, { mode: "owner" })
    expect(records[0]?.revokedAt).toBeTypeOf("number")
    const listed = await managed.getSessionKeys(sepolia)
    expect(listed[0]?.revokedAt).toBeTypeOf("number")
  })

  it("rotates root to the registered passkey", async () => {
    const fakeAccount = echoAccount()
    const { adapter } = makeAdapter({ fakeAccount } as never)
    const managed = new ZeroDevKernelAdapter({
      ...(adapter as any).deps,
      getRegisteredPasskey: async () => ({
        authenticatorId: "cred-1",
        authenticatorIdHash: `0x${"00".repeat(32)}`,
        rpID: "localhost",
        pubX: 1n,
        pubY: 2n
      })
    })
    const info = await managed.addPasskey(sepolia, "cred-1", { mode: "owner" })
    expect(info.kind).toBe("passkey")
    expect(info.id).toMatch(/^0x01[0-9a-f]{40}$/i)
  })
})
