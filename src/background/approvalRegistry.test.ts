// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  APPROVAL_TTL_MS,
  ApprovalRegistry,
  createApprovalId,
  hashRequest,
  isExtensionPageSender,
  isTrustedApprovalSender
} from "~background/approvalRegistry"

const PAGE = "chrome-extension://abc/approval.html"

function makeRequest(extra: Record<string, unknown> = {}) {
  return { id: createApprovalId(), type: "connect", origin: "https://dapp.example", timestamp: Date.now(), ...extra }
}

describe("hashRequest", () => {
  it("is deterministic and order-sensitive", async () => {
    expect(await hashRequest({ a: 1, b: 2 })).toBe(await hashRequest({ a: 1, b: 2 }))
    expect(await hashRequest({ a: 1, b: 2 })).not.toBe(await hashRequest({ b: 2, a: 1 }))
  })
})

describe("isTrustedApprovalSender", () => {
  it("accepts only the approval page", () => {
    expect(isTrustedApprovalSender(`${PAGE}?id=x`, PAGE)).toBe(true)
    expect(isTrustedApprovalSender(PAGE, PAGE)).toBe(true)
    expect(isTrustedApprovalSender("https://evil.example/approval.html", PAGE)).toBe(false)
    expect(isTrustedApprovalSender(undefined, PAGE)).toBe(false)
  })
})

describe("isExtensionPageSender", () => {
  const ROOT = "chrome-extension://abc/"

  it("accepts extension pages but not web pages or other extensions", () => {
    expect(isExtensionPageSender("chrome-extension://abc/popup.html", ROOT)).toBe(true)
    expect(isExtensionPageSender("chrome-extension://abc/settings/connected.html", ROOT)).toBe(true)
    expect(isExtensionPageSender("https://dapp.example/", ROOT)).toBe(false)
    expect(isExtensionPageSender("chrome-extension://evil/popup.html", ROOT)).toBe(false)
    expect(isExtensionPageSender(undefined, ROOT)).toBe(false)
  })
})

describe("ApprovalRegistry", () => {
  let registry: ApprovalRegistry

  beforeEach(() => {
    vi.useFakeTimers()
    registry = new ApprovalRegistry()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("consumes a matching response exactly once", async () => {
    const request = makeRequest()
    const entry = await registry.add(request)

    expect(registry.consume(request.id, entry.requestHash)?.request).toEqual(request)
    expect(registry.consume(request.id, entry.requestHash)).toBeNull()
  })

  it("rejects a mismatched request hash", async () => {
    const request = makeRequest()
    await registry.add(request)

    expect(registry.consume(request.id, "0".repeat(64))).toBeNull()
    expect(registry.consume(request.id, undefined)).toBeNull()
    expect(registry.has(request.id)).toBe(true)
  })

  it("expires entries after the TTL", async () => {
    const request = makeRequest()
    const entry = await registry.add(request)
    const onExpire = vi.fn()
    registry.startTimeout(request.id, onExpire)

    vi.advanceTimersByTime(APPROVAL_TTL_MS + 1)

    expect(onExpire).toHaveBeenCalledOnce()
    expect(registry.consume(request.id, entry.requestHash)).toBeNull()
  })

  it("refuses to consume an entry past its TTL even without a timer", async () => {
    const request = makeRequest()
    const entry = await registry.add(request)

    vi.advanceTimersByTime(APPROVAL_TTL_MS + 1)

    expect(registry.consume(request.id, entry.requestHash)).toBeNull()
  })

  it("keeps extra metadata on the entry", async () => {
    const request = makeRequest()
    const entry = await registry.add(request, { targetChain: { id: 1 } })

    expect(entry.targetChain).toEqual({ id: 1 })
  })
})
