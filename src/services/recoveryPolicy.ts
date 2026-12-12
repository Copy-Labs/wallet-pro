/**
 * Recovery Policy
 *
 * Pure state machine for guardian-based account recovery. No browser or chain
 * access: the background wires this to on-chain state and the approval UI.
 *
 * Lifecycle:
 *   proposed -> approved (m-of-n guardians) -> timelock -> executable
 *   can be paused once by a guardian, cancelled by the admin/proposer, or expired.
 */

import { isAddress, isHex, type Address, type Hex } from "viem"

export const RECOVERY_TIMELOCK_MS = 48 * 60 * 60 * 1000
export const RECOVERY_PROPOSAL_TTL_MS = 7 * 24 * 60 * 60 * 1000
export const RECOVERY_PAUSE_MS = RECOVERY_TIMELOCK_MS

export interface RecoveryProposal {
  nonce: number
  account: Address
  /** Commitment to the new validator configuration (never the key itself). */
  newConfigHash: Hex
  proposedAt: number
  executeAfter: number
  expiresAt: number
  approvals: Address[]
  pausedUntil: number | null
  cancelledAt: number | null
  executedAt: number | null
}

export type RecoveryFailure =
  | "invalid-account"
  | "invalid-hash"
  | "not-a-guardian"
  | "already-approved"
  | "proposal-expired"
  | "proposal-cancelled"
  | "proposal-executed"
  | "pause-already-used"
  | "not-authorized"
  | "threshold-not-met"
  | "timelock-active"
  | "config-mismatch"

export type RecoveryResult =
  | { ok: true; proposal: RecoveryProposal }
  | { ok: false; reason: RecoveryFailure }

const lower = (address: string) => address.toLowerCase()

function normalizeGuardians(guardians: Address[]): Set<string> {
  return new Set(guardians.map(lower))
}

function isActive(proposal: RecoveryProposal, now: number): RecoveryFailure | null {
  if (proposal.cancelledAt !== null) return "proposal-cancelled"
  if (proposal.executedAt !== null) return "proposal-executed"
  if (now >= proposal.expiresAt) return "proposal-expired"
  return null
}

/** Earliest time the proposal can execute, accounting for a pause. */
export function effectiveExecuteAfter(proposal: RecoveryProposal): number {
  return Math.max(proposal.executeAfter, proposal.pausedUntil ?? 0)
}

export function createRecoveryProposal(input: {
  nonce: number
  account: Address
  newConfigHash: Hex
  now: number
  timelockMs?: number
  ttlMs?: number
}): RecoveryResult {
  if (!isAddress(input.account)) return { ok: false, reason: "invalid-account" }
  if (!isHex(input.newConfigHash) || input.newConfigHash.length !== 66) {
    return { ok: false, reason: "invalid-hash" }
  }

  const timelock = input.timelockMs ?? RECOVERY_TIMELOCK_MS
  const ttl = input.ttlMs ?? RECOVERY_PROPOSAL_TTL_MS

  return {
    ok: true,
    proposal: {
      nonce: input.nonce,
      account: input.account,
      newConfigHash: input.newConfigHash,
      proposedAt: input.now,
      executeAfter: input.now + timelock,
      expiresAt: input.now + ttl,
      approvals: [],
      pausedUntil: null,
      cancelledAt: null,
      executedAt: null
    }
  }
}

export function approveRecovery(
  proposal: RecoveryProposal,
  guardian: Address,
  guardians: Address[],
  now: number
): RecoveryResult {
  const inactive = isActive(proposal, now)
  if (inactive) return { ok: false, reason: inactive }

  const normalized = lower(guardian)
  if (!normalizeGuardians(guardians).has(normalized)) {
    return { ok: false, reason: "not-a-guardian" }
  }
  if (proposal.approvals.some((address) => lower(address) === normalized)) {
    return { ok: false, reason: "already-approved" }
  }

  return {
    ok: true,
    proposal: { ...proposal, approvals: [...proposal.approvals, guardian] }
  }
}

/** A guardian may pause a proposal exactly once. */
export function pauseRecovery(
  proposal: RecoveryProposal,
  guardian: Address,
  guardians: Address[],
  now: number
): RecoveryResult {
  const inactive = isActive(proposal, now)
  if (inactive) return { ok: false, reason: inactive }
  if (!normalizeGuardians(guardians).has(lower(guardian))) {
    return { ok: false, reason: "not-a-guardian" }
  }
  if (proposal.pausedUntil !== null) {
    return { ok: false, reason: "pause-already-used" }
  }

  return {
    ok: true,
    proposal: { ...proposal, pausedUntil: now + RECOVERY_PAUSE_MS }
  }
}

/** The current admin or the proposer can cancel before execution. */
export function cancelRecovery(
  proposal: RecoveryProposal,
  actor: Address,
  authorized: Address[],
  now: number
): RecoveryResult {
  if (proposal.executedAt !== null) return { ok: false, reason: "proposal-executed" }
  if (proposal.cancelledAt !== null) return { ok: false, reason: "proposal-cancelled" }

  const actorKey = lower(actor)
  if (!authorized.map(lower).includes(actorKey)) {
    return { ok: false, reason: "not-authorized" }
  }

  return { ok: true, proposal: { ...proposal, cancelledAt: now } }
}

export function canExecuteRecovery(
  proposal: RecoveryProposal,
  input: {
    guardians: Address[]
    threshold: number
    newConfigHash: Hex
    now: number
  }
): { ok: true } | { ok: false; reason: RecoveryFailure } {
  const inactive = isActive(proposal, input.now)
  if (inactive) return { ok: false, reason: inactive }

  if (proposal.newConfigHash !== input.newConfigHash) {
    return { ok: false, reason: "config-mismatch" }
  }

  const guardianSet = normalizeGuardians(input.guardians)
  const validApprovals = new Set(
    proposal.approvals.map(lower).filter((address) => guardianSet.has(address))
  )
  if (validApprovals.size < input.threshold) {
    return { ok: false, reason: "threshold-not-met" }
  }

  if (input.now < effectiveExecuteAfter(proposal)) {
    return { ok: false, reason: "timelock-active" }
  }

  return { ok: true }
}

export function markRecoveryExecuted(
  proposal: RecoveryProposal,
  now: number
): RecoveryResult {
  if (proposal.executedAt !== null) return { ok: false, reason: "proposal-executed" }
  if (proposal.cancelledAt !== null) return { ok: false, reason: "proposal-cancelled" }
  return { ok: true, proposal: { ...proposal, executedAt: now } }
}
