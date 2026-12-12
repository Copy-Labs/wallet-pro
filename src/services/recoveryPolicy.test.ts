// @vitest-environment node

import { describe, expect, it } from "vitest"

import {
  RECOVERY_PAUSE_MS,
  RECOVERY_TIMELOCK_MS,
  approveRecovery,
  canExecuteRecovery,
  cancelRecovery,
  createRecoveryProposal,
  effectiveExecuteAfter,
  markRecoveryExecuted,
  pauseRecovery,
  type RecoveryProposal,
  type RecoveryResult
} from "~services/recoveryPolicy"

const ACCOUNT = "0x1111111111111111111111111111111111111111" as const
const ADMIN = "0x2222222222222222222222222222222222222222" as const
const PROPOSER = "0x3333333333333333333333333333333333333333" as const
const GUARDIANS = [
  "0x4444444444444444444444444444444444444444",
  "0x5555555555555555555555555555555555555555",
  "0x6666666666666666666666666666666666666666"
] as const
const HASH = `0x${"a".repeat(64)}` as const
const OTHER_HASH = `0x${"b".repeat(64)}` as const

const NOW = 1_800_000_000_000

function assertOk(
  result: RecoveryResult
): asserts result is { ok: true; proposal: RecoveryProposal } {
  if ("reason" in result) throw new Error(result.reason)
}

function proposal(overrides: Partial<RecoveryProposal> = {}): RecoveryProposal {
  const result = createRecoveryProposal({
    nonce: 1,
    account: ACCOUNT,
    newConfigHash: HASH,
    now: NOW
  })
  assertOk(result)
  return { ...result.proposal, ...overrides }
}

function approved(
  count = 2,
  base: RecoveryProposal = proposal()
): RecoveryProposal {
  let current = base
  for (const guardian of GUARDIANS.slice(0, count)) {
    const result = approveRecovery(current, guardian, [...GUARDIANS], NOW)
    assertOk(result)
    current = result.proposal
  }
  return current
}

describe("createRecoveryProposal", () => {
  it("rejects an invalid account or hash", () => {
    expect(
      createRecoveryProposal({ nonce: 1, account: "0x1234" as any, newConfigHash: HASH, now: NOW })
    ).toEqual({ ok: false, reason: "invalid-account" })

    expect(
      createRecoveryProposal({ nonce: 1, account: ACCOUNT, newConfigHash: "0x12" as any, now: NOW })
    ).toEqual({ ok: false, reason: "invalid-hash" })
  })

  it("starts with no approvals and a 48h timelock", () => {
    const p = proposal()
    expect(p.approvals).toEqual([])
    expect(p.executeAfter).toBe(NOW + RECOVERY_TIMELOCK_MS)
    expect(p.pausedUntil).toBeNull()
  })
})

describe("approveRecovery", () => {
  it("only accepts guardians", () => {
    expect(approveRecovery(proposal(), ADMIN, [...GUARDIANS], NOW)).toEqual({
      ok: false,
      reason: "not-a-guardian"
    })
  })

  it("rejects duplicate approvals", () => {
    const first = approveRecovery(proposal(), GUARDIANS[0], [...GUARDIANS], NOW)
    assertOk(first)

    expect(approveRecovery(first.proposal, GUARDIANS[0], [...GUARDIANS], NOW)).toEqual({
      ok: false,
      reason: "already-approved"
    })
  })

  it("does not mutate the input", () => {
    const original = proposal()
    approveRecovery(original, GUARDIANS[0], [...GUARDIANS], NOW)
    expect(original.approvals).toEqual([])
  })

  it("rejects approvals after expiry", () => {
    expect(
      approveRecovery(proposal(), GUARDIANS[0], [...GUARDIANS], NOW + 8 * 24 * 60 * 60 * 1000)
    ).toEqual({ ok: false, reason: "proposal-expired" })
  })
})

describe("pauseRecovery", () => {
  it("extends the effective execution time and can only be used once", () => {
    const paused = pauseRecovery(proposal(), GUARDIANS[0], [...GUARDIANS], NOW + 1000)
    assertOk(paused)

    expect(paused.proposal.pausedUntil).toBe(NOW + 1000 + RECOVERY_PAUSE_MS)
    expect(effectiveExecuteAfter(paused.proposal)).toBe(NOW + 1000 + RECOVERY_PAUSE_MS)

    expect(
      pauseRecovery(paused.proposal, GUARDIANS[1], [...GUARDIANS], NOW + 2000)
    ).toEqual({ ok: false, reason: "pause-already-used" })
  })
})

describe("cancelRecovery", () => {
  it("allows the admin or proposer only", () => {
    expect(cancelRecovery(proposal(), GUARDIANS[0], [ADMIN, PROPOSER], NOW)).toEqual({
      ok: false,
      reason: "not-authorized"
    })

    const byAdmin = cancelRecovery(proposal(), ADMIN, [ADMIN, PROPOSER], NOW)
    expect(byAdmin.ok).toBe(true)

    const byProposer = cancelRecovery(proposal(), PROPOSER, [ADMIN, PROPOSER], NOW)
    expect(byProposer.ok).toBe(true)
  })
})

describe("canExecuteRecovery", () => {
  const input = (now: number) => ({
    guardians: [...GUARDIANS],
    threshold: 2,
    newConfigHash: HASH,
    now
  })

  it("requires the threshold", () => {
    expect(canExecuteRecovery(approved(1), input(NOW + RECOVERY_TIMELOCK_MS + 1))).toEqual({
      ok: false,
      reason: "threshold-not-met"
    })
  })

  it("requires the timelock to elapse", () => {
    expect(canExecuteRecovery(approved(2), input(NOW + 1000))).toEqual({
      ok: false,
      reason: "timelock-active"
    })
  })

  it("is executable after the timelock", () => {
    expect(canExecuteRecovery(approved(2), input(NOW + RECOVERY_TIMELOCK_MS + 1))).toEqual({
      ok: true
    })
  })

  it("requites the committed config hash", () => {
    expect(
      canExecuteRecovery(approved(2), {
        ...input(NOW + RECOVERY_TIMELOCK_MS + 1),
        newConfigHash: OTHER_HASH
      })
    ).toEqual({ ok: false, reason: "config-mismatch" })
  })

  it("does not count approvals from removed guardians", () => {
    const p = approved(2)
    expect(
      canExecuteRecovery(p, {
        guardians: [GUARDIANS[2]],
        threshold: 2,
        newConfigHash: HASH,
        now: NOW + RECOVERY_TIMELOCK_MS + 1
      })
    ).toEqual({ ok: false, reason: "threshold-not-met" })
  })

  it("respects a pause", () => {
    const paused = pauseRecovery(approved(2), GUARDIANS[0], [...GUARDIANS], NOW + 1000)
    assertOk(paused)

    expect(
      canExecuteRecovery(paused.proposal, input(NOW + RECOVERY_TIMELOCK_MS + 1))
    ).toEqual({ ok: false, reason: "timelock-active" })
  })

  it("refuses cancelled or executed proposals", () => {
    const cancelled = cancelRecovery(approved(2), ADMIN, [ADMIN], NOW)
    assertOk(cancelled)
    expect(canExecuteRecovery(cancelled.proposal, input(NOW + RECOVERY_TIMELOCK_MS + 1))).toEqual({
      ok: false,
      reason: "proposal-cancelled"
    })

    const executed = markRecoveryExecuted(approved(2), NOW)
    assertOk(executed)
    expect(canExecuteRecovery(executed.proposal, input(NOW + RECOVERY_TIMELOCK_MS + 1))).toEqual({
      ok: false,
      reason: "proposal-executed"
    })
  })
})
