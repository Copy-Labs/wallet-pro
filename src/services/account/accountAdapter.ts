/**
 * Account Adapter
 *
 * The only boundary between Wallet Pro and a smart-account implementation
 * (ZeroDev Kernel v3 for the MVP, Safe later). Nothing above this interface
 * imports account-specific code, so the account can outlive the wallet.
 *
 * Invariants every implementation must uphold:
 * 1. It never exposes a private key or seed. Signing happens inside.
 * 2. Address prediction is deterministic for a given init config.
 * 3. Every state-changing call is separately approvable by the UI.
 * 4. Session-key actions are bounded by the on-chain policy, not the UI.
 * 5. Recovery follows the 48h timelock + commitment model mirrored by
 *    `src/services/recoveryPolicy.ts`.
 */

import type { Address, Chain, Hex } from "viem"

export type AdapterKind = "kernel-v3" | "safe-7579" | "mock"

export type ValidatorKind = "passkey" | "ecdsa" | "session-key"

export type Capability =
  | "passkeyAdmin"
  | "sessionKeys"
  | "sessionPolicies"
  | "guardianRecovery"
  | "timelockedUpgrade"
  | "paymaster"
  | "eip7702"
  | "multiChain"

/** A WebAuthn assertion produced by the UI's passkey ceremony. */
export interface PasskeyAssertion {
  credentialId: string
  authenticatorData: Hex
  clientDataJSON: Hex
  signature: Hex
}

/** A guardian's signed approval, relayed by anyone. */
export interface GuardianApproval {
  guardian: Address
  nonce: bigint
  newConfigHash: Hex
  signature: Hex
}

export type SignOptions =
  | { mode: "owner" }
  | { mode: "session" }
  | { mode: "passkey"; assertion: PasskeyAssertion }
  | { mode: "guardian"; approval: GuardianApproval }

export interface AccountInitConfig {
  /** Admin passkey(s) for the account. */
  admins: PasskeyAssertion["credentialId"][]
  /** Optional deployment salt for a deterministic address. */
  salt?: bigint
  /** Optional session-key policy installed at deployment. */
  initialSessionPolicy?: SessionPolicy
}

export interface AccountDescriptor {
  address: Address
  chainId: number
  deployed: boolean
  kind: AdapterKind
  version: string
}

export interface ValidatorInfo {
  id: Hex
  kind: ValidatorKind
  signer: Address
  installedAt: number
}

export interface SessionPolicy {
  validAfter: number
  validUntil: number
  spendingLimit: bigint
  spendingLimitPeriodSeconds: number
  allowedTargets: Address[]
  allowedSelectors: Hex[]
  allowedChainIds: number[]
  /** Above this value the admin passkey is required. */
  requirePasskeyAbove?: bigint
}

export interface SessionKeyInfo {
  id: Hex
  signer: Address
  policy: SessionPolicy
  installedAt: number
  revokedAt?: number
}

export interface GuardianConfig {
  guardians: Address[]
  threshold: number
  timelockSeconds: number
  pauseSeconds: number
}

/** On-chain mirror of the off-chain `RecoveryProposal` state machine. */
export interface RecoveryState {
  nonce: bigint
  newConfigHash: Hex
  proposedAt: number
  executeAfter: number
  expiresAt: number
  approvals: Address[]
  pausedUntil?: number
  cancelled: boolean
  executed: boolean
}

export interface Call {
  to: Address
  value?: bigint
  data?: Hex
}

export interface UserOperationRequest {
  calls: Call[]
  /** Leave unset to let the adapter estimate. */
  callGasLimit?: bigint
  verificationGasLimit?: bigint
  preVerificationGas?: bigint
  maxFeePerGas?: bigint
  maxPriorityFeePerGas?: bigint
  nonce?: bigint
  paymaster?: { policyId?: string; sponsored?: boolean }
}

export interface UserOperationReceipt {
  userOpHash: Hex
  success: boolean
  transactionHash?: Hex
  gasUsed?: bigint
  paymaster?: Address
}

export interface AccountCapabilities {
  kind: AdapterKind
  version: string
  capabilities: Capability[]
}

export type AccountAdapterErrorCode =
  | "not-deployed"
  | "unsupported"
  | "admin-required"
  | "session-policy-violation"
  | "recovery-not-executable"
  | "recovery-cancelled"
  | "recovery-executed"
  | "invalid-passkey"
  | "invalid-approval"
  | "chain-mismatch"
  | "invalid-config"
  | "bundler-error"
  | "unknown"

export class AccountAdapterError extends Error {
  constructor(
    readonly code: AccountAdapterErrorCode,
    message: string,
    readonly cause?: unknown
  ) {
    super(message)
    this.name = "AccountAdapterError"
  }
}

/**
 * One instance per account + chain set. Implementations are stateless apart
 * from cached on-chain reads; all authority lives on-chain.
 */
export interface AccountAdapter {
  readonly kind: AdapterKind

  capabilities(): AccountCapabilities
  supports(capability: Capability): boolean

  // ---- lifecycle ---------------------------------------------------------
  describe(chain: Chain): Promise<AccountDescriptor>
  predictAddress(chain: Chain, init: AccountInitConfig): Promise<Address>
  deploy(chain: Chain, init: AccountInitConfig): Promise<AccountDescriptor>

  // ---- admin / validators ------------------------------------------------
  getValidators(chain: Chain): Promise<ValidatorInfo[]>
  addPasskey(chain: Chain, credentialId: string, options: SignOptions): Promise<ValidatorInfo>
  removeValidator(chain: Chain, id: Hex, options: SignOptions): Promise<void>

  // ---- session keys ------------------------------------------------------
  getSessionKeys(chain: Chain): Promise<SessionKeyInfo[]>
  addSessionKey(chain: Chain, signer: Address, policy: SessionPolicy, options: SignOptions): Promise<SessionKeyInfo>
  revokeSessionKey(chain: Chain, id: Hex, options: SignOptions): Promise<void>

  // ---- guardians / recovery ---------------------------------------------
  getGuardianConfig(chain: Chain): Promise<GuardianConfig>
  /** Admin + timelock on-chain. */
  setGuardianConfig(chain: Chain, config: GuardianConfig, options: SignOptions): Promise<void>
  getRecovery(chain: Chain, nonce: bigint): Promise<RecoveryState>
  proposeRecovery(chain: Chain, newConfigHash: Hex, options: SignOptions): Promise<bigint>
  approveRecovery(chain: Chain, nonce: bigint, approval: GuardianApproval): Promise<void>
  pauseRecovery(chain: Chain, nonce: bigint, approval: GuardianApproval): Promise<void>
  cancelRecovery(chain: Chain, nonce: bigint, options: SignOptions): Promise<void>
  executeRecovery(chain: Chain, nonce: bigint, newConfig: Hex): Promise<void>

  // ---- signing / sending ------------------------------------------------
  signMessage(chain: Chain, message: string | Hex, options: SignOptions): Promise<Hex>
  signTypedData(chain: Chain, typedData: Record<string, unknown>, options: SignOptions): Promise<Hex>
  sendUserOperation(chain: Chain, request: UserOperationRequest, options: SignOptions): Promise<Hex>
  waitForUserOperation(chain: Chain, userOpHash: Hex): Promise<UserOperationReceipt>
}
