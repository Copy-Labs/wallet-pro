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
  encodeAbiParameters,
  encodeFunctionData,
  getAddress,
  http,
  isAddress,
  toFunctionSelector,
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
import {
  serializePermissionAccount,
  toPermissionValidator
} from "@zerodev/permissions"
import { CallPolicyVersion, toCallPolicy, toTimestampPolicy } from "@zerodev/permissions/policies"
import { toECDSASigner } from "@zerodev/permissions/signers"
import {
  PasskeyValidatorContractVersion,
  getValidatorAddress,
  toPasskeyValidator
} from "@zerodev/passkey-validator"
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
import {
  fetchGuardianState,
  guardianValidatorAbi
} from "~services/guardianRecovery"
import type { RegisteredPasskey } from "~services/passkeyRegistration"
import type { WebAuthnKey } from "@zerodev/webauthn-key"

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
  /** Optional deployed GuardianRecoveryValidator for config reads/management. */
  guardianValidatorAddress?: Address
  /** Rotation-target ECDSA validator instance for guardian recovery. */
  rotationValidatorAddress?: Address
  /** Persistent store for serialized permission accounts (external session keys). */
  sessionStore?: SessionStore
  /** Registered passkey lookup for addPasskey (wallet storage). */
  getRegisteredPasskey?: () => Promise<RegisteredPasskey | null>
  /** Future: assertion signing callback for passkey-signed operations. */
  passkeySignCallback?: WebAuthnKey["signMessageCallback"]
}

export interface StoredSessionRecord {
  id: Hex
  accountAddress: Address
  signer: Address
  policy: SessionPolicy
  serialized: string
  policiesCount: number
  installedAt: number
  revokedAt?: number
}

export interface SessionStore {
  save(record: StoredSessionRecord): Promise<void>
  list(accountAddress: Address): Promise<StoredSessionRecord[]>
  update(accountAddress: Address, id: Hex, patch: Partial<StoredSessionRecord>): Promise<void>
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
    let kind: ValidatorInfo["kind"] = "ecdsa"
    try {
      const passkeyAddress = getValidatorAddress(
        ENTRY_POINT as never,
        KERNEL_V3_3,
        PasskeyValidatorContractVersion.V0_0_3_PATCHED
      )
      if (validatorAddress.toLowerCase() === passkeyAddress.toLowerCase()) {
        kind = "passkey"
        signer = validatorAddress
      }
    } catch {
      // keep ecdsa kind
    }
    return [{ id: rootId as Hex, kind, signer, installedAt: 0 }]
  }

  /**
   * Rotate the root validator to the registered passkey. WARNING: after
   * rotation the ECDSA owner can no longer sign for this account until
   * passkey assertion signing is wired (ceremony-page get flow), so
   * callers must confirm with the user first.
   */
  async addPasskey(chain: Chain, credentialId: string, options: SignOptions): Promise<ValidatorInfo> {
    assertOwnerMode(options)
    const registered = await this.deps.getRegisteredPasskey?.()
    if (!registered || registered.authenticatorId !== credentialId) {
      throw new AccountAdapterError(
        "invalid-passkey",
        "No registered passkey matches this credentialId"
      )
    }
    const client = this.publicClient(chain)
    const passkeyValidator = await toPasskeyValidator(client as any, {
      webAuthnKey: {
        ...registered,
        signMessageCallback: this.deps.passkeySignCallback
      },
      entryPoint: ENTRY_POINT as never,
      kernelVersion: KERNEL_V3_3,
      validatorContractVersion: PasskeyValidatorContractVersion.V0_0_3_PATCHED
    })
    const rootValidatorId = `0x01${passkeyValidator.address.slice(2)}` as Hex
    const changeRootCall = encodeFunctionData({
      abi: [
        {
          type: "function",
          name: "changeRootValidator",
          stateMutability: "payable",
          inputs: [
            { name: "_rootValidator", type: "bytes21" },
            { name: "hook", type: "address" },
            { name: "validatorData", type: "bytes" },
            { name: "hookData", type: "bytes" }
          ],
          outputs: []
        }
      ] as const,
      functionName: "changeRootValidator",
      args: [
        rootValidatorId,
        "0x0000000000000000000000000000000000000000",
        await passkeyValidator.getEnableData(),
        "0x"
      ]
    })
    await this.submitCalls(chain, [
      { to: this.deps.accountAddress, value: 0n, data: changeRootCall }
    ])
    return {
      id: rootValidatorId,
      kind: "passkey",
      signer: getAddress(passkeyValidator.address),
      installedAt: Date.now()
    }
  }

  async removeValidator(chain: Chain, id: Hex, options: SignOptions): Promise<void> {
    assertOwnerMode(options)
    const store = this.requireSessionStore()
    const records = await store.list(this.deps.accountAddress)
    if (records.some((r) => r.id.toLowerCase() === id.toLowerCase())) {
      return this.revokeSessionKey(chain, id, options)
    }
    throw unsupported(
      "removeValidator for non-session validators (root rotation back requires passkey signing)"
    )
  }

  // ---- session keys ---------------------------------------------------------

  private requireSessionStore(): SessionStore {
    if (!this.deps.sessionStore) {
      throw unsupported("Session keys (no session store configured)")
    }
    return this.deps.sessionStore
  }

  async getSessionKeys(chain: Chain): Promise<SessionKeyInfo[]> {
    this.assertChain(chain)
    const records = await this.requireSessionStore().list(this.deps.accountAddress)
    return records.map((r) => ({
      id: r.id,
      signer: r.signer,
      policy: r.policy,
      installedAt: r.installedAt,
      revokedAt: r.revokedAt
    }))
  }

  /**
   * Register an external session signer: builds the permission validator
   * with a call policy mapped from `policy`, serializes the permission
   * account (owner enable signature embedded), and stores it. Installation
   * is lazy - the first session-signed UserOp enables it on-chain (spike
   * pattern). The session private key stays with the agent.
   */
  async addSessionKey(
    chain: Chain,
    signer: Address,
    policy: SessionPolicy,
    options: SignOptions
  ): Promise<SessionKeyInfo> {
    assertOwnerMode(options)
    this.assertChain(chain)
    const store = this.requireSessionStore()

    if (!isAddress(signer)) {
      throw new AccountAdapterError("invalid-config", `Invalid session signer address: ${signer}`)
    }
    if (policy.requirePasskeyAbove !== undefined || policy.spendingLimitPeriodSeconds > 0) {
      throw unsupported(
        "Session policy fields spendingLimitPeriodSeconds / requirePasskeyAbove"
      )
    }
    if (policy.allowedChainIds.length > 0 && !policy.allowedChainIds.includes(chain.id)) {
      throw new AccountAdapterError(
        "invalid-config",
        `Session policy does not allow chain ${chain.id}`
      )
    }
    if (policy.allowedTargets.length === 0) {
      throw new AccountAdapterError("invalid-config", "Session policy needs at least one allowed target")
    }

    const client = this.publicClient(chain)
    const ownerSigner = await this.deps.getSigner(this.deps.ownerAddress)
    const ecdsaValidator = await signerToEcdsaValidator(client as any, {
      signer: ownerSigner,
      entryPoint: ENTRY_POINT,
      kernelVersion: KERNEL_V3_3
    })
    const sessionSigner = await toECDSASigner({
      signer: toAccount({
        address: signer,
        async signMessage() {
          throw new Error("session signer lives outside the wallet")
        },
        async signTransaction() {
          throw new Error("session signer lives outside the wallet")
        },
        async signTypedData() {
          throw new Error("session signer lives outside the wallet")
        }
      }) as never
    })

    const permissions =
      policy.allowedSelectors.length > 0
        ? policy.allowedTargets.flatMap((target) =>
            policy.allowedSelectors.map((selector) => ({
              target,
              selector: selector.toLowerCase() as Hex,
              valueLimit: policy.spendingLimit
            }))
          )
        : policy.allowedTargets.map((target) => ({
            target,
            valueLimit: policy.spendingLimit
          }))
    const policies: any[] = [
      toCallPolicy({
        policyVersion: CallPolicyVersion.V0_0_4,
        permissions: permissions as never
      })
    ]
    if (policy.validAfter > 0 || policy.validUntil > 0) {
      policies.push(
        toTimestampPolicy({ validAfter: policy.validAfter, validUntil: policy.validUntil })
      )
    }

    const permissionValidator = await toPermissionValidator(client as any, {
      entryPoint: ENTRY_POINT as never,
      kernelVersion: KERNEL_V3_3,
      signer: sessionSigner as never,
      policies
    })

    const sessionAccount = await this.createKernelAccountFn()(client, {
      plugins: { sudo: ecdsaValidator, regular: permissionValidator },
      address: this.deps.accountAddress,
      entryPoint: ENTRY_POINT,
      kernelVersion: KERNEL_V3_3
    })

    const serialized = await serializePermissionAccount(sessionAccount)
    const permissionId = permissionValidator.getIdentifier() as Hex
    const installedAt = Date.now()
    await store.save({
      id: permissionId,
      accountAddress: this.deps.accountAddress,
      signer,
      policy,
      serialized,
      policiesCount: policies.length,
      installedAt
    })
    return { id: permissionId, signer, policy, installedAt }
  }

  async revokeSessionKey(chain: Chain, id: Hex, options: SignOptions): Promise<void> {
    assertOwnerMode(options)
    this.assertChain(chain)
    const store = this.requireSessionStore()
    const records = await store.list(this.deps.accountAddress)
    const record = records.find((r) => r.id.toLowerCase() === id.toLowerCase())
    if (!record) {
      throw new AccountAdapterError("unknown", `Session key not found: ${id}`)
    }
    if (record.revokedAt) return

    const permissionVId = `0x02${record.id.slice(2)}${"00".repeat(16)}` as Hex
    const uninstallData = encodeAbiParameters(
      [{ name: "permissionDisableData", type: "bytes[]" }],
      [Array.from({ length: record.policiesCount + 1 }, () => "0x" as Hex)]
    )
    const uninstallCall = encodeFunctionData({
      abi: [
        {
          type: "function",
          name: "uninstallValidation",
          stateMutability: "payable",
          inputs: [
            { name: "vId", type: "bytes21" },
            { name: "deinitData", type: "bytes" },
            { name: "hookDeinitData", type: "bytes" }
          ],
          outputs: []
        }
      ] as const,
      functionName: "uninstallValidation",
      args: [permissionVId, uninstallData, "0x"]
    })
    await this.submitCalls(chain, [
      { to: this.deps.accountAddress, value: 0n, data: uninstallCall }
    ])
    await store.update(this.deps.accountAddress, record.id, { revokedAt: Date.now() })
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
      chain,
      this.publicClient(chain)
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

  /**
   * Install (first time) or update (account-context updateGuardians) the
   * guardian recovery validator via sudo UserOps. Sequential single-call
   * ops with fresh nonces (batch execution proved fragile on forked RPCs).
   */
  async setGuardianConfig(chain: Chain, config: GuardianConfig, options: SignOptions): Promise<void> {
    assertOwnerMode(options)
    this.assertChain(chain)
    if (!this.deps.guardianValidatorAddress) {
      throw unsupported("setGuardianConfig (no guardian validator configured)")
    }
    if (!this.deps.rotationValidatorAddress) {
      throw unsupported("setGuardianConfig (no rotation validator configured)")
    }
    const guardians = config.guardians
    if (
      guardians.length === 0 ||
      config.threshold < 1 ||
      config.threshold > guardians.length ||
      config.timelockSeconds <= 0 ||
      guardians.some((g) => !isAddress(g)) ||
      new Set(guardians.map((g) => g.toLowerCase())).size !== guardians.length
    ) {
      throw new AccountAdapterError(
        "invalid-config",
        "Invalid guardian config: need unique guardian addresses, 1 <= threshold <= guardians, timelockSeconds > 0"
      )
    }

    const validator = this.deps.guardianValidatorAddress
    const client = this.publicClient(chain) as any
    const installed = await client.readContract({
      address: validator,
      abi: guardianValidatorAbi,
      functionName: "isEnabled",
      args: [this.deps.accountAddress, "0x00000000"]
    })

    if (installed) {
      await this.submitCalls(chain, [
        {
          to: validator,
          value: 0n,
          data: encodeFunctionData({
            abi: guardianValidatorAbi,
            functionName: "updateGuardians",
            args: [guardians, BigInt(config.threshold)]
          })
        }
      ])
      return
    }

    const guardianVId = `0x01${validator.slice(2)}` as Hex
    const enableData = encodeAbiParameters(
      [
        { name: "admin", type: "address" },
        { name: "rotationValidator", type: "address" },
        { name: "timelockDelay", type: "uint64" },
        { name: "threshold", type: "uint256" },
        { name: "guardians", type: "address[]" }
      ],
      [
        this.deps.ownerAddress,
        this.deps.rotationValidatorAddress,
        BigInt(config.timelockSeconds),
        BigInt(config.threshold),
        guardians
      ]
    )
    const currentNonce = await client.readContract({
      address: this.deps.accountAddress,
      abi: [
        {
          type: "function",
          name: "currentNonce",
          stateMutability: "view",
          inputs: [],
          outputs: [{ name: "", type: "uint32" }]
        }
      ] as const,
      functionName: "currentNonce"
    })
    const installCall = encodeFunctionData({
      abi: [
        {
          type: "function",
          name: "installValidations",
          stateMutability: "payable",
          inputs: [
            { name: "vIds", type: "bytes21[]" },
            {
              name: "configs",
              type: "tuple[]",
              components: [
                { name: "nonce", type: "uint32" },
                { name: "hook", type: "address" }
              ]
            },
            { name: "validationData", type: "bytes[]" },
            { name: "hookData", type: "bytes[]" }
          ],
          outputs: []
        }
      ] as const,
      functionName: "installValidations",
      args: [
        [guardianVId],
        [{ nonce: currentNonce, hook: "0x0000000000000000000000000000000000000001" }],
        [enableData],
        ["0x"]
      ]
    })
    const grantCalls = [
      toFunctionSelector(
        "executeUserOp((address,uint256,bytes,bytes,bytes32,uint256,bytes32,bytes,bytes),bytes32)"
      ),
      toFunctionSelector("execute(bytes32,bytes)"),
      toFunctionSelector("changeRootValidator(bytes21,address,bytes,bytes)")
    ].map((selector) =>
      encodeFunctionData({
        abi: [
          {
            type: "function",
            name: "grantAccess",
            stateMutability: "payable",
            inputs: [
              { name: "vId", type: "bytes21" },
              { name: "selector", type: "bytes4" },
              { name: "allow", type: "bool" }
            ],
            outputs: []
          }
        ] as const,
        functionName: "grantAccess",
        args: [guardianVId, selector, true]
      })
    )

    for (const data of [installCall, ...grantCalls]) {
      await this.submitCalls(chain, [{ to: this.deps.accountAddress, value: 0n, data }])
    }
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

  /** Build, sign and submit a sudo UserOp for the given calls; returns userOpHash. */
  private async submitCalls(
    chain: Chain,
    calls: Call[],
    gas?: Pick<UserOperationRequest, "callGasLimit" | "verificationGasLimit" | "preVerificationGas" | "maxFeePerGas" | "maxPriorityFeePerGas" | "nonce">
  ): Promise<Hex> {
    const funder = await this.deps.getFunderWalletClient?.(chain)
    if (!funder) {
      throw new AccountAdapterError(
        "bundler-error",
        "No UserOperation submitter configured (bundler/funder missing)"
      )
    }
    const signer = await this.deps.getSigner(this.deps.ownerAddress)
    const account = await this.kernelAccount(chain, signer)
    const client = this.publicClient(chain) as any
    const nonceKey = gas?.nonce ?? 0n
    const nonce = await client.readContract({
      address: ENTRY_POINT.address,
      abi: entryPoint07Abi,
      functionName: "getNonce",
      args: [this.deps.accountAddress, nonceKey]
    })
    const callData = await account.encodeCalls(
      calls.map((c) => ({ to: c.to, value: c.value ?? 0n, data: c.data ?? "0x" }))
    )
    const userOp = {
      sender: this.deps.accountAddress,
      nonce,
      callData,
      callGasLimit: gas?.callGasLimit ?? 2_000_000n,
      verificationGasLimit: gas?.verificationGasLimit ?? 1_500_000n,
      preVerificationGas: gas?.preVerificationGas ?? 200_000n,
      maxFeePerGas: gas?.maxFeePerGas ?? 2_000_000_000n,
      maxPriorityFeePerGas: gas?.maxPriorityFeePerGas ?? 1_000_000_000n,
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
  }

  async sendUserOperation(
    chain: Chain,
    request: UserOperationRequest,
    options: SignOptions
  ): Promise<Hex> {
    assertOwnerMode(options)
    try {
      return await this.submitCalls(chain, request.calls, request)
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
