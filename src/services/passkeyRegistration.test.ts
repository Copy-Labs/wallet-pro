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
    async remove(key: string) {
      delete store.data[key]
    }
  }
}))

import {
  buildRegisteredPasskey,
  clearRegisteredPasskey,
  createPasskeyRegistrationRequest,
  loadRegisteredPasskey,
  parsePasskeyCeremonyMessage,
  saveRegisteredPasskey
} from "~services/passkeyRegistration"

beforeEach(() => {
  store.data = {}
})

describe("createPasskeyRegistrationRequest", () => {
  it("builds a ceremony URL with nonce and rpId from the hostname", () => {
    const req = createPasskeyRegistrationRequest("https://example.com/wallet/passkey.html")
    const url = new URL(req.url)
    expect(url.searchParams.get("nonce")).toBe(req.nonce)
    expect(url.searchParams.get("rpId")).toBe("example.com")
    expect(req.rpID).toBe("example.com")
    expect(req.nonce.length).toBeGreaterThan(8)
  })

  it("uses localhost as rpId for local ceremony URLs", () => {
    const req = createPasskeyRegistrationRequest("http://localhost:5173/passkey.html")
    expect(req.rpID).toBe("localhost")
  })
})

describe("parsePasskeyCeremonyMessage", () => {
  const valid = {
    type: "walletpro-passkey-registration",
    nonce: "n-1",
    credentialId: "cred-1",
    publicKeySpkiBase64: "AAAA"
  }

  it("accepts a well-formed response echoing the nonce", () => {
    expect(parsePasskeyCeremonyMessage(valid, "n-1")).toEqual({
      credentialId: "cred-1",
      publicKeySpkiBase64: "AAAA"
    })
  })

  it("rejects wrong nonce, wrong type, errors and malformed payloads", () => {
    expect(parsePasskeyCeremonyMessage({ ...valid, nonce: "other" }, "n-1")).toBeNull()
    expect(parsePasskeyCeremonyMessage({ ...valid, type: "other" }, "n-1")).toBeNull()
    expect(
      parsePasskeyCeremonyMessage({ type: valid.type, nonce: "n-1", error: "cancelled" }, "n-1")
    ).toBeNull()
    expect(parsePasskeyCeremonyMessage(null, "n-1")).toBeNull()
    expect(parsePasskeyCeremonyMessage("string", "n-1")).toBeNull()
    expect(parsePasskeyCeremonyMessage({ ...valid, credentialId: "" }, "n-1")).toBeNull()
  })
})

describe("buildRegisteredPasskey + storage", () => {
  it("extracts coordinates from SPKI and round-trips through storage", async () => {
    const keyPair = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["sign", "verify"]
    )
    const spki = Buffer.from(await crypto.subtle.exportKey("spki", keyPair.publicKey))
    const raw = Buffer.from(await crypto.subtle.exportKey("raw", keyPair.publicKey))
    const credId = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url")

    const registered = await buildRegisteredPasskey(
      { credentialId: credId, publicKeySpkiBase64: spki.toString("base64") },
      "localhost"
    )
    expect(registered.pubX).toBe(BigInt(`0x${raw.subarray(1, 33).toString("hex")}`))
    expect(registered.pubY).toBe(BigInt(`0x${raw.subarray(33, 65).toString("hex")}`))
    expect(registered.authenticatorId).toBe(credId)
    expect(registered.authenticatorIdHash).toMatch(/^0x[0-9a-f]{64}$/)
    expect(registered.rpID).toBe("localhost")

    await saveRegisteredPasskey(registered)
    const loaded = await loadRegisteredPasskey()
    expect(loaded).toEqual(registered)

    await clearRegisteredPasskey()
    expect(await loadRegisteredPasskey()).toBeNull()
  })

  it("returns null for malformed stored data", async () => {
    store.data["wallet_registered_passkey"] = { bogus: true }
    expect(await loadRegisteredPasskey()).toBeNull()
    store.data["wallet_registered_passkey"] = { authenticatorId: "x", authenticatorIdHash: "0x00", rpID: "localhost", pubX: "notanumber", pubY: "1" }
    expect(await loadRegisteredPasskey()).toBeNull()
  })
})
