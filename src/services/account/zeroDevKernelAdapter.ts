/**
 * ZeroDev Kernel v3 implementation of AccountAdapter (step 1).
 *
 * Covers lifecycle (predict/deploy), validator reads, and
 * signing/sending via the ECDSA sudo owner. Session-key, passkey-admin
 * and guardian-recovery *management* methods throw a typed `unsupported`
 * error for now — those flows are spike-proven (see
 * docs/account-adapter.md) and land in follow-up steps behind this same
 * interface. Guardian config *reads* are supported when a validator
 * address is configured.
 *
 * UserOperation submission is injected (`getFunderWalletClient`): the
 * default testnet path submits `handleOps` directly via a funded EOA
 * (the spike pattern). A bundler/paymaster submitter can be injected
 * later without changing callers.
 */

import {
  createPublicClient,
  getAddress,
  http,
  isAddress,
  type Address,
  type Chain,
  type Hex,
  type LocalAccount,
  type PublicClient,
  type WalletClient
} from "viem"
import { entryPoint07Abi, getUserOperationHash, toPackedUserOperation } from "viem/account-abstraction"
import { toAccount } from "viem/accounts"

import { signerToEcdsaValidator } from "@zerodev/ecdsa-validator"
import { createKernelAccount } from "@zerodev/sdk"
import { getEntryPoint, KERNEL_V3_3 } from "@zerodev/sdk/constants"

import {
  AccountAdapterError,
  type AccountAdapter,
  type AccountCapabilities,
  type AccountDescriptor,
  type AccountInitConfig,
  type Call,
  type Capability,
  type GuardianConfig,
  type GuardianApproval,
  type SessionKeyInfo,
  type SessionPolicy,
  type SignOptions,
  type UserOperationReceipt,
  type UserOperationRequest,
  type ValidatorInfo
} from "./accountAdapter"
import { fetchGuardianState } from "~services/guardianRecovery"

export const KERNEL_ADAPTER_VERSION = "0.3.3"
const ENTRY_POINT = getEntryPoint("0.7")

const ROOT_VALIDATOR_ABI = [
  {
    type: "function",
    name: "rootValidator",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "bytes21" }]
  }
] as const

const ECDSA_OWNER_ABI = [
  {
    type: "function",
    name: "ecdsaValidatorStorage",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [
      {
        name: "",
        type: "tuple",
        components: [{ name: "owner", type: "address" }]
      }
    ]
  }
] as const

export interface KernelAdapterDeps {
  /** The Kernel account address this instance manages. */
  accountAddress: Address
  /** EOA owner (ECDSA sudo signer address). */
  ownerAddress: Address
  /** Chain this instance is bound to. */
  chainId: number
  /** Resolves a signing account for the owner (vault-backed in the wallet). */
  getSigner: (ownerAddress: Address) => Promise<LocalAccount>
  /** Public client factory (defaults to an HTTP transport). */
  makePublicClient?: (chain: Chain) => PublicClient
  /** Funder wallet used for direct EntryPoint submission (spike pattern). */
  getFunderWalletClient?: (chain: Chain) => WalletClient | Promise<WalletClient>
  /** Test seam: kernel account factory (defaults to the ZeroDev SDK). */
  createKernelAccountFn?: (client: any, opts: any) => Promise<any>
  /** Optional deployed GuardianRecoveryValidator for config reads. */
  guardianValidatorAddress?: Address
}

function unsupported(what: string): AccountAdapterError {
  return new AccountAdapterError(
    "unsupported",
    `${what} is not implemented in the ZeroDev Kernel adapter yet (spike-proven, wiring pending)`
  )
}

function assertOwnerMode(options: SignOptions): void {
  if (options.mode !== "owner") {
    throw unsupported(`Signing mode "${options.mode}"`)
  }
}

export class ZeroDevKernelAdapter implements AccountAdapter {
  readonly kind = "kernel-v3" as const
  private readonly submitted = new Map<string, { txHash: Hex; chainId: number }>()

  constructor(private readonly deps: KernelAdapterDeps) {}

  capabilities(): AccountCapabilities {
    return {
      kind: this.kind,
      version: KERNEL_ADAPTER_VERSION,
      capabilities: ["multiChain"]
    }
  }

  supports(capability: Capability): boolean {
    return this.capabilities().capabilities.includes(capability)
  }

  // ---- internals ----------------------------------------------------------

  private assertChain(chain: Chain): void {
    if (chain.id !== this.deps.chainId) {
      throw new AccountAdapterError(
        "chain-mismatch",
        `Adapter instance is bound to chain ${this.deps.chainId}, got ${chain.id}`
      )
    }
  }

  private publicClient(chain: Chain): PublicClient {
    this.assertChain(chain)
    return (
      this.deps.makePublicClient?.(chain) ??
      (createPublicClient({ chain, transport: http() }) as unknown as PublicClient)
    )
  }

  private createKernelAccountFn(): (client: any, opts: any) => Promise<any> {
    return this.deps.createKernelAccountFn ?? createKernelAccount
  }

  /** Kernel account with an ECDSA sudo validator for the given signer. */
  private async kernelAccount(chain: Chain, signer: LocalAccount, index?: bigint) {
    const client = this.publicClient(chain)
    const validator = await signerToEcdsaValidator(client as any, {
      signer,
      entryPoint: ENTRY_POINT,
      kernelVersion: KERNEL_V3_3
    })
    return this.createKernelAccountFn()(client, {
      plugins: { sudo: validator },
      entryPoint: ENTRY_POINT,
      kernelVersion: KERNEL_V3_3,
      ...(index !== undefined ? { index } : {}),
      address: this.deps.accountAddress
    })
  }

  /** Address-only signer: prediction never needs to sign. */
  private predictionAccount(chain: Chain, index?: bigint) {
    const client = this.publicClient(chain)
    const emptySigner = toAccount({
      address: this.deps.ownerAddress,
      async signMessage() {
        throw new Error("signing unavailable during address prediction")
      },
      async signTransaction() {
        throw new Error("signing unavailable during address prediction")
      },
      async signTypedData() {
        throw new Error("signing unavailable during address prediction")
      }
    })
    return (async () => {
      const validator = await signerToEcdsaValidator(client as any, {
        signer: emptySigner as any,
        entryPoint: ENTRY_POINT,
        kernelVersion: KERNEL_V3_3
      })
      return this.createKernelAccountFn()(client, {
        plugins: { sudo: validator },
        entryPoint: ENTRY_POINT,
        kernelVersion: KERNEL_V3_3,
        ...(index !== undefined ? { index } : {})
      })
    })()
  }

  // ---- lifecycle ----------------------------------------------------------

  async describe(chain: Chain): Promise<AccountDescriptor> {
    const client = this.publicClient(chain)
    const code = await client.getCode({ address: this.deps.accountAddress })
    return {
      address: this.deps.accountAddress,
      chainId: chain.id,
      deployed: Boolean(code && code !== "0x"),
      kind: this.kind,
      version: KERNEL_ADAPTER_VERSION
    }
  }

  async predictAddress(chain: Chain, init: AccountInitConfig): Promise<Address> {
    this.assertChain(chain)
    if (init.admins.length > 0) {
      throw unsupported("Passkey admins in AccountInitConfig")
    }
    try {
      const account = await this.predictionAccount(chain, init.salt)
      return getAddress(account.address)
    } catch (error) {
      if (error instanceof AccountAdapterError) throw error
      throw new AccountAdapterError("unknown", "Failed to predict Kernel address", error)
    }
  }

  async deploy(chain: Chain, init: AccountInitConfig): Promise<AccountDescriptor> {
    const descriptor = await this.describe(chain)
    if (descriptor.deployed) return descriptor

    const funder = await this.deps.getFunderWalletClient?.(chain)
    if (!funder) {
      throw new AccountAdapterError(
        "bundler-error",
        "No UserOperation submitter configured for deployment"
      )
    }
    const client = this.publicClient(chain)
    const account = await this.predictionAccount(chain, init.salt)
    const { factory, factoryData } = await account.getFactoryArgs()
    if (!factory) {
      throw new AccountAdapterError("unknown", "Kernel account has no factory args (already deployed?)")
    }
    const hash = await (funder as any).sendTransaction({ to: factory, data: factoryData })
    const receipt = await client.waitForTransactionReceipt({ hash })
    if (receipt.status !== "success") {
      throw new AccountAdapterError("bundler-error", `Deployment transaction reverted: ${hash}`, receipt)
    }
    return this.describe(chain)
  }

  // ---- admin / validators ---------------------------------------------------

  async getValidators(chain: Chain): Promise<ValidatorInfo[]> {
    this.assertChain(chain)
    const client = this.publicClient(chain) as any
    let rootId: Hex
    try {
      rootId = await client.readContract({
        address: this.deps.accountAddress,
        abi: ROOT_VALIDATOR_ABI,
        functionName: "rootValidator"
      })
    } catch (error) {
      throw new AccountAdapterError("not-deployed", "Account has no root validator (not deployed?)", error)
    }
    if (rootId === `0x${"00".repeat(21)}`) {
      throw new AccountAdapterError("not-deployed", "Account root validator is unset")
    }
    const validatorAddress = getAddress(`0x${rootId.slice(4)}` as Hex)
    let signer: Address = validatorAddress
    try {
      const storage = await client.readContract({
        address: validatorAddress,
        abi: ECDSA_OWNER_ABI,
        functionName: "ecdsaValidatorStorage",
        args: [this.deps.accountAddress]
      })
      const rawOwner = Array.isArray(storage) ? storage[0] : storage?.owner
      const owner =
        rawOwner && typeof rawOwner === "object"
          ? (rawOwner as { owner?: unknown }).owner
          : rawOwner
      if (owner && isAddress(owner)) signer = getAddress(owner)
    } catch {
      // Non-ECDSA root validator (e.g. passkey): signer stays the validator
      // contract address until passkey support lands in this adapter.
    }
    return [{ id: rootId as Hex, kind: "ecdsa", signer, installedAt: 0 }]
  }

  async addPasskey(_chain: Chain, _credentialId: string, _options: SignOptions): Promise<ValidatorInfo> {
    throw unsupported("addPasskey")
  }

  async removeValidator(_chain: Chain, _id: Hex, _options: SignOptions): Promise<void> {
    throw unsupported("removeValidator")
  }

  // ---- session keys ---------------------------------------------------------

  async getSessionKeys(_chain: Chain): Promise<SessionKeyInfo[]> {
    throw unsupported("getSessionKeys")
  }

  async addSessionKey(_chain: Chain, _signer: Address, _policy: SessionPolicy, _options: SignOptions): Promise<SessionKeyInfo> {
    throw unsupported("addSessionKey")
  }

  async revokeSessionKey(_chain: Chain, _id: Hex, _options: SignOptions): Promise<void> {
    throw unsupported("revokeSessionKey")
  }

  // ---- guardians / recovery ---------------------------------------------------

  async getGuardianConfig(chain: Chain): Promise<GuardianConfig> {
    this.assertChain(chain)
    if (!this.deps.guardianValidatorAddress) {
      throw unsupported("getGuardianConfig (no guardian validator configured)")
    }
    const state = await fetchGuardianState(
      this.deps.guardianValidatorAddress,
      this.deps.accountAddress,
      chain
    )
    if (!state.installed) {
      throw new AccountAdapterError("not-deployed", "Guardian recovery is not installed for this account")
    }
    return {
      guardians: state.guardians,
      threshold: Number(state.threshold ?? 0n),
      timelockSeconds: Number(state.timelockDelay ?? 0n),
      // Contract pause is a one-shot permanent pause of a proposal; there is
      // no timed pause window to report.
      pauseSeconds: 0
    }
  }

  async setGuardianConfig(_chain: Chain, _config: GuardianConfig, _options: SignOptions): Promise<void> {
    throw unsupported("setGuardianConfig")
  }

  async getRecovery(_chain: Chain, _nonce: bigint): Promise<never> {
    throw unsupported("getRecovery")
  }

  async proposeRecovery(_chain: Chain, _newConfigHash: Hex, _options: SignOptions): Promise<bigint> {
    throw unsupported("proposeRecovery")
  }

  async approveRecovery(_chain: Chain, _nonce: bigint, _approval: GuardianApproval): Promise<void> {
    throw unsupported("approveRecovery")
  }

  async pauseRecovery(_chain: Chain, _nonce: bigint, _approval: GuardianApproval): Promise<void> {
    throw unsupported("pauseRecovery")
  }

  async cancelRecovery(_chain: Chain, _nonce: bigint, _options: SignOptions): Promise<void> {
    throw unsupported("cancelRecovery")
  }

  async executeRecovery(_chain: Chain, _nonce: bigint, _newConfig: Hex): Promise<void> {
    throw unsupported("executeRecovery")
  }

  // ---- signing / sending -------------------------------------------------------

  async signMessage(chain: Chain, message: string | Hex, options: SignOptions): Promise<Hex> {
    assertOwnerMode(options)
    try {
      const signer = await this.deps.getSigner(this.deps.ownerAddress)
      const account = await this.kernelAccount(chain, signer)
      return (await account.signMessage({ message })) as Hex
    } catch (error) {
      if (error instanceof AccountAdapterError) throw error
      throw new AccountAdapterError("unknown", "Kernel signMessage failed", error)
    }
  }

  async signTypedData(
    chain: Chain,
    typedData: Record<string, unknown>,
    options: SignOptions
  ): Promise<Hex> {
    assertOwnerMode(options)
    try {
      const signer = await this.deps.getSigner(this.deps.ownerAddress)
      const account = await this.kernelAccount(chain, signer)
      return (await account.signTypedData(typedData as any)) as Hex
    } catch (error) {
      if (error instanceof AccountAdapterError) throw error
      throw new AccountAdapterError("unknown", "Kernel signTypedData failed", error)
    }
  }

  async sendUserOperation(
    chain: Chain,
    request: UserOperationRequest,
    options: SignOptions
  ): Promise<Hex> {
    assertOwnerMode(options)
    const funder = await this.deps.getFunderWalletClient?.(chain)
    if (!funder) {
      throw new AccountAdapterError(
        "bundler-error",
        "No UserOperation submitter configured (bundler/funder missing)"
      )
    }
    try {
      const signer = await this.deps.getSigner(this.deps.ownerAddress)
      const account = await this.kernelAccount(chain, signer)
      const client = this.publicClient(chain) as any
      const nonceKey = request.nonce ?? 0n
      const nonce = await client.readContract({
        address: ENTRY_POINT.address,
        abi: entryPoint07Abi,
        functionName: "getNonce",
        args: [this.deps.accountAddress, nonceKey]
      })
      const calls: Call[] = request.calls
      const callData = await account.encodeCalls(
        calls.map((c) => ({ to: c.to, value: c.value ?? 0n, data: c.data ?? "0x" }))
      )
      const userOp = {
        sender: this.deps.accountAddress,
        nonce,
        callData,
        callGasLimit: request.callGasLimit ?? 500_000n,
        verificationGasLimit: request.verificationGasLimit ?? 1_500_000n,
        preVerificationGas: request.preVerificationGas ?? 200_000n,
        maxFeePerGas: request.maxFeePerGas ?? 2_000_000_000n,
        maxPriorityFeePerGas: request.maxPriorityFeePerGas ?? 1_000_000_000n,
        signature: "0x" as Hex
      }
      userOp.signature = await account.signUserOperation(userOp as any)
      const userOpHash = getUserOperationHash({
        userOperation: userOp as any,
        entryPointAddress: ENTRY_POINT.address,
        entryPointVersion: "0.7",
        chainId: chain.id
      })
      const txHash = await (funder as any).writeContract({
        gas: 5_000_000n,
        address: ENTRY_POINT.address,
        abi: entryPoint07Abi,
        functionName: "handleOps",
        args: [[toPackedUserOperation(userOp as any)], (funder as any).account?.address]
      })
      this.submitted.set(userOpHash, { txHash: txHash as Hex, chainId: chain.id })
      return userOpHash
    } catch (error) {
      if (error instanceof AccountAdapterError) throw error
      throw new AccountAdapterError("bundler-error", "Kernel sendUserOperation failed", error)
    }
  }

  async waitForUserOperation(
    chain: Chain,
    userOpHash: Hex
  ): Promise<UserOperationReceipt> {
    this.assertChain(chain)
    const cached = this.submitted.get(userOpHash)
    const client = this.publicClient(chain) as any
    if (cached) {
      // Poll via waitForTransactionReceipt: a just-submitted tx may not be
      // mined yet when queried (notably on forked chains under load).
      const waitFn = client.waitForTransactionReceipt ?? client.getTransactionReceipt
      const receipt = await waitFn.call(client, { hash: cached.txHash })
      return {
        userOpHash,
        success: receipt.status === "success",
        transactionHash: cached.txHash,
        gasUsed: receipt.gasUsed
      }
    }
    try {
      const byHash = await client.readContract({
        address: ENTRY_POINT.address,
        abi: [
          {
            type: "function",
            name: "getUserOperationByHash",
            stateMutability: "view",
            inputs: [{ name: "userOpHash", type: "bytes32" }],
            outputs: [
              { name: "transactionHash", type: "bytes32" },
              { name: "sender", type: "address" },
              { name: "paymaster", type: "address" },
              { name: "nonce", type: "uint256" },
              { name: "success", type: "bool" },
              { name: "actualGasUsed", type: "uint256" },
              { name: "actualGasCost", type: "uint256" }
            ]
          }
        ] as const,
        functionName: "getUserOperationByHash",
        args: [userOpHash]
      })
      if (!byHash || byHash[0] === `0x${"00".repeat(32)}`) {
        throw new AccountAdapterError("bundler-error", "UserOperation not found on-chain")
      }
      return {
        userOpHash,
        success: byHash[4],
        transactionHash: byHash[0] as Hex,
        gasUsed: byHash[5]
      }
    } catch (error) {
      if (error instanceof AccountAdapterError) throw error
      throw new AccountAdapterError("bundler-error", "Failed to fetch UserOperation receipt", error)
    }
  }
}

export { AccountAdapterError }
