// @vitest-environment node

import { describe, expect, it } from "vitest"

import {
  decryptWithPassword,
  encryptWithPassword,
  generateSecurePassword,
  hashPassword,
  validatePasswordStrength,
  verifyPassword
} from "~services/encryption"

const SECRET = "0x4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f362318"
const PASSWORD = "Str0ng!Passw0rd"

describe("encryptWithPassword / decryptWithPassword", () => {
  it("round-trips a secret", async () => {
    const encrypted = await encryptWithPassword(SECRET, PASSWORD)
    await expect(decryptWithPassword(encrypted, PASSWORD)).resolves.toBe(SECRET)
  })

  it("never stores the plaintext", async () => {
    const encrypted = await encryptWithPassword(SECRET, PASSWORD)
    expect(encrypted).not.toContain(SECRET.slice(2))
  })

  it("uses a fresh salt and IV per call", async () => {
    const a = await encryptWithPassword(SECRET, PASSWORD)
    const b = await encryptWithPassword(SECRET, PASSWORD)
    expect(a).not.toBe(b)
  })

  it("fails with the wrong password", async () => {
    const encrypted = await encryptWithPassword(SECRET, PASSWORD)
    await expect(decryptWithPassword(encrypted, "wrong")).rejects.toThrow()
  })

  it("detects tampering (AES-GCM authentication)", async () => {
    const encrypted = await encryptWithPassword(SECRET, PASSWORD)
    const bytes = Uint8Array.from(atob(encrypted), (c) => c.charCodeAt(0))
    bytes[bytes.length - 1] ^= 0xff

    const tampered = btoa(String.fromCharCode(...bytes))
    await expect(decryptWithPassword(tampered, PASSWORD)).rejects.toThrow()
  })
})

describe("hashPassword / verifyPassword", () => {
  it("verifies the correct password", async () => {
    const hash = await hashPassword(PASSWORD)
    await expect(verifyPassword(PASSWORD, hash)).resolves.toBe(true)
  })

  it("rejects the wrong password", async () => {
    const hash = await hashPassword(PASSWORD)
    await expect(verifyPassword("nope", hash)).resolves.toBe(false)
  })

  it("salted: same password gives different hashes", async () => {
    expect(await hashPassword(PASSWORD)).not.toBe(await hashPassword(PASSWORD))
  })
})

describe("validatePasswordStrength", () => {
  it("rejects weak passwords", () => {
    const result = validatePasswordStrength("abc")
    expect(result.valid).toBe(false)
    expect(result.errors.length).toBeGreaterThan(0)
  })

  it("rates a long mixed password strong", () => {
    const result = validatePasswordStrength("Str0ng!Passw0rd")
    expect(result).toEqual({ valid: true, errors: [], strength: "strong" })
  })
})

describe("generateSecurePassword", () => {
  it("returns distinct passwords of the requested length", () => {
    const a = generateSecurePassword(20)
    const b = generateSecurePassword(20)
    expect(a).toHaveLength(20)
    expect(a).not.toBe(b)
  })
})
