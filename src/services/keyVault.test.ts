// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from "vitest"

const { localStore, sessionStore, storageState } = vi.hoisted(() => ({
  localStore: {} as Record<string, unknown>,
  sessionStore: {} as Record<string, unknown>,
  storageState: { accounts: [] as any[] }
}))

vi.mock("webextension-polyfill", () => ({
  default: {
    storage: {
      local: {
        get: async (key: string) => ({ [key]: localStore[key] }),
        set: async (items: Record<string, unknown>) => {
          Object.assign(localStore, items)
        },
        remove: async (key: string) => {
          delete localStore[key]
        }
      },
      session: {
        get: async (key: string) => ({ [key]: sessionStore[key] }),
        set: async (items: Record<string, unknown>) => {
          Object.assign(sessionStore, items)
        },
        remove: async (key: string) => {
          delete sessionStore[key]
        }
      }
    }
  }
}))

vi.mock("~utils/storage", () => ({
  getStoredAccounts: async () => ({
    accounts: storageState.accounts,
    activeAccountId: null
  }),
  saveAccounts: async (data: { accounts: any[] }) => {
    storageState.accounts = data.accounts
  }
}))

import {
  decryptPrivateKey,
  encryptPrivateKey,
  initializeVault,
  lockVault,
  migrateLegacyAccounts,
  unlockVault
} from "~services/keyVault"

const PRIVATE_KEY =
  "0x4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f362318"
const PASSWORD = "Str0ng!Passw0rd"

function clearState() {
  for (const key of Object.keys(localStore)) delete localStore[key]
  for (const key of Object.keys(sessionStore)) delete sessionStore[key]
  storageState.accounts = []
}

describe("keyVault", () => {
  beforeEach(async () => {
    await lockVault()
    clearState()
  })

  it("round-trips a private key", async () => {
    await initializeVault(PASSWORD)
    const payload = await encryptPrivateKey(PRIVATE_KEY)

    expect(payload.version).toBe(2)
    expect(payload.ciphertext).not.toContain(PRIVATE_KEY.slice(2))
    await expect(decryptPrivateKey(payload)).resolves.toBe(PRIVATE_KEY)
  })

  it("cannot decrypt while locked", async () => {
    await initializeVault(PASSWORD)
    const payload = await encryptPrivateKey(PRIVATE_KEY)
    await lockVault()

    await expect(decryptPrivateKey(payload)).rejects.toThrow(/locked/i)
  })

  it("rejects the wrong password", async () => {
    await initializeVault(PASSWORD)
    await lockVault()

    await expect(unlockVault("wrong-password")).rejects.toThrow()
  })

  it("unlocks with the correct password", async () => {
    await initializeVault(PASSWORD)
    const payload = await encryptPrivateKey(PRIVATE_KEY)
    await lockVault()

    await unlockVault(PASSWORD)
    await expect(decryptPrivateKey(payload)).resolves.toBe(PRIVATE_KEY)
  })

  it("migrates legacy plaintext keys", async () => {
    await initializeVault(PASSWORD)
    storageState.accounts = [
      { id: "a1", name: "Legacy", address: "0xabc", privateKey: PRIVATE_KEY }
    ]

    const migrated = await migrateLegacyAccounts()

    expect(migrated).toBe(1)
    expect(storageState.accounts[0].privateKey).toBeUndefined()
    expect(storageState.accounts[0].encryptedPrivateKey).toBeDefined()
    await expect(
      decryptPrivateKey(storageState.accounts[0].encryptedPrivateKey)
    ).resolves.toBe(PRIVATE_KEY)
  })

  it("is idempotent when there is nothing to migrate", async () => {
    await initializeVault(PASSWORD)
    storageState.accounts = [
      { id: "a1", name: "Already encrypted", address: "0xabc" }
    ]

    await expect(migrateLegacyAccounts()).resolves.toBe(0)
  })
})
