// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from "vitest"

const store = vi.hoisted(() => ({ data: {} as Record<string, unknown> }))

vi.mock("~utils/storageArea", () => ({
  WalletStorage: class {
    async get(key: string) {
      return store.data[key]
    }
    async set(key: string, value: unknown) {
      store.data[key] = value
    }
  }
}))

import {
  MAX_REQUEST_AUDIT_ENTRIES,
  clearRequestEvents,
  formatRequestEvent,
  getRequestEvents,
  recordRequestEvent
} from "~services/requestAudit"

beforeEach(() => {
  store.data = {}
})

describe("requestAudit", () => {
  it("stores entries newest first with timestamps", async () => {
    await recordRequestEvent({ id: "1", origin: "https://a.example", method: "eth_sendTransaction", outcome: "requested", timestamp: 100 })
    await recordRequestEvent({ id: "2", origin: "https://a.example", method: "personal_sign", outcome: "rejected", timestamp: 200 })

    const events = await getRequestEvents()
    expect(events.map((e) => e.id)).toEqual(["2", "1"])
    expect(events[0].timestamp).toBe(200)
  })

  it("caps the trail", async () => {
    for (let i = 0; i < MAX_REQUEST_AUDIT_ENTRIES + 5; i++) {
      await recordRequestEvent({ id: String(i), origin: "https://a.example", method: "eth_call", outcome: "requested" })
    }
    const events = await getRequestEvents()
    expect(events).toHaveLength(MAX_REQUEST_AUDIT_ENTRIES)
    expect(events[0].id).toBe(String(MAX_REQUEST_AUDIT_ENTRIES + 4))
  })

  it("serializes concurrent writes without losing entries", async () => {
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        recordRequestEvent({ id: String(i), origin: "https://a.example", method: "eth_call", outcome: "requested" })
      )
    )
    expect(await getRequestEvents()).toHaveLength(20)
  })

  it("only stores the allowlisted fields", async () => {
    await recordRequestEvent({
      id: "1",
      origin: "https://a.example",
      method: "eth_sendTransaction",
      outcome: "requested",
      // @ts-expect-error payloads must never be stored
      params: [{ to: "0xabc", data: "0xdeadbeef" }]
    })

    const [event] = await getRequestEvents()
    expect(Object.keys(event).sort()).toEqual(["id", "method", "origin", "outcome", "timestamp"])
  })

  it("clears the trail", async () => {
    await recordRequestEvent({ id: "1", origin: "https://a.example", method: "eth_call", outcome: "requested" })
    await clearRequestEvents()
    expect(await getRequestEvents()).toEqual([])
  })

  it("formats a compact label", async () => {
    await recordRequestEvent({ id: "1", origin: "https://a.example", method: "eth_call", outcome: "approved" })
    const [event] = await getRequestEvents()
    expect(formatRequestEvent(event)).toBe("https://a.example eth_call approved")
  })
})
