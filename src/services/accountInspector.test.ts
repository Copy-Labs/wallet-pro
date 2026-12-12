// @vitest-environment node

import { describe, expect, it } from "vitest"

import {
  parseDelegationCode,
  summarizeOperations,
  toOperationTimestampMs
} from "~services/accountInspector"

const DELEGATE = "0x1111111111111111111111111111111111111111"

describe("parseDelegationCode", () => {
  it("treats empty code as an undelegated EOA", () => {
    expect(parseDelegationCode("0x")).toEqual({ delegated: false, isDesignator: false })
    expect(parseDelegationCode(undefined)).toEqual({ delegated: false, isDesignator: false })
    expect(parseDelegationCode(null)).toEqual({ delegated: false, isDesignator: false })
  })

  it("treats regular contract code as not delegated", () => {
    expect(parseDelegationCode("0x608060405234801561001057600080fd5b50")).toEqual({
      delegated: false,
      isDesignator: false
    })
  })

  it("parses a 7702 designator", () => {
    expect(parseDelegationCode(`0xef0100${DELEGATE.slice(2)}` as `0x${string}`)).toEqual({
      delegated: true,
      delegate: DELEGATE,
      isDesignator: true
    })
  })

  it("is case-insensitive", () => {
    expect(parseDelegationCode(`0xEF0100${DELEGATE.slice(2).toUpperCase()}` as `0x${string}`)).toEqual({
      delegated: true,
      delegate: DELEGATE,
      isDesignator: true
    })
  })

  it("treats trailing bytes after the prefix as malformed, not delegated", () => {
    const info = parseDelegationCode(`0xef0100${DELEGATE.slice(2)}deadbeef` as `0x${string}`)
    expect(info).toEqual({ delegated: false, isDesignator: false, malformed: true })
  })

  it("treats a zero-address designator as cleared delegation", () => {
    const info = parseDelegationCode(
      "0xef0100000000000000000000000000000000000000" as `0x${string}`
    )
    expect(info.delegated).toBe(false)
    expect(info.malformed).toBe(true)
  })

  it("rejects a truncated designator", () => {
    expect(parseDelegationCode("0xef01001111")).toEqual({
      delegated: false,
      isDesignator: false,
      malformed: true
    })
  })
})

describe("toOperationTimestampMs", () => {
  it("converts Unix seconds to milliseconds and leaves milliseconds alone", () => {
    expect(toOperationTimestampMs(1_700_000_000)).toBe(1_700_000_000_000)
    expect(toOperationTimestampMs(1_700_000_000_000)).toBe(1_700_000_000_000)
  })
})

describe("summarizeOperations", () => {
  const log = (overrides: Record<string, unknown>) => ({
    accountId: "a1",
    chainId: 11155111,
    hash: "0xhash",
    type: "send",
    from: "0x1111111111111111111111111111111111111111",
    value: "0.1",
    status: "success",
    timestamp: 100,
    ...overrides
  }) as any

  it("filters by chain and sorts newest first", () => {
    const result = summarizeOperations(
      [
        log({ timestamp: 100, hash: "0xold" }),
        log({ timestamp: 300, hash: "0xnew" }),
        log({ timestamp: 200, chainId: 1, hash: "0xother" })
      ],
      11155111
    )
    expect(result.map((op) => op.txHash)).toEqual(["0xnew", "0xold"])
  })

  it("caps the list", () => {
    const logs = Array.from({ length: 30 }, (_, i) => log({ timestamp: i, hash: `0x${i}` }))
    expect(summarizeOperations(logs, 11155111, 5)).toHaveLength(5)
  })

  it("maps sponsorship and userOp fields", () => {
    const [op] = summarizeOperations(
      [
        log({
          gasSponsorship: true,
          userOpHash: "0xuserop",
          onChainTxHash: "0xfinal",
          gasUsed: "21000",
          isUserOpExecution: true,
          status: "pending"
        })
      ],
      11155111
    )
    expect(op).toMatchObject({
      sponsored: true,
      isUserOp: true,
      userOpHash: "0xuserop",
      txHash: "0xfinal",
      gasUsed: "21000",
      status: "pending"
    })
  })

  it("falls back to the prepared-call hash when no on-chain hash exists", () => {
    const [op] = summarizeOperations([log({ hash: "0xprepared" })], 11155111)
    expect(op.txHash).toBe("0xprepared")
    expect(op.isUserOp).toBe(false)
  })
})
