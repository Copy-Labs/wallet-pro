/**
 * Key Vault
 *
 * Private keys are encrypted at rest with a per-install data encryption key
 * (DEK). The DEK is wrapped by a key derived from the wallet password (KEK,
 * PBKDF2-SHA256) and is only kept in memory / `storage.session` while the
 * wallet is unlocked.
 *
 * This module is background-only: it must never be imported by UI code.
 */

import type { Hex } from "viem"
import browser from "webextension-polyfill"

import type { EncryptedKey } from "~types/account"
import { getStoredAccounts, saveAccounts } from "~utils/storage"

const VAULT_KEY = "wallet_vault"
const SESSION_DEK_KEY = "wallet_session_dek"

const PBKDF2_ITERATIONS = 100_000
const SALT_LENGTH = 16
const IV_LENGTH = 12
const KEY_LENGTH = 256

interface VaultRecord {
  version: 1
  /** base64, PBKDF2 salt for the KEK */
  kdfSalt: string
  iterations: number
  /** base64(iv + AES-GCM ciphertext) of the raw DEK */
  wrappedDek: string
}

let cachedDek: CryptoKey | null = null

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function toBase64(bytes: Uint8Array): string {
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function fromBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0))
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

function randomBytes(length: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(length))
}

// Newer TypeScript lib types distinguish ArrayBuffer from SharedArrayBuffer;
// WebCrypto accepts any BufferSource at runtime.
function asBufferSource(bytes: Uint8Array): BufferSource {
  return bytes as unknown as BufferSource
}

async function deriveKek(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveKey"]
  )

  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: asBufferSource(salt),
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256"
    },
    material,
    { name: "AES-GCM", length: KEY_LENGTH },
    false,
    ["encrypt", "decrypt"]
  )
}

async function importDek(raw: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", asBufferSource(raw), "AES-GCM", true, [
    "encrypt",
    "decrypt"
  ])
}

async function wrapDek(dek: CryptoKey, kek: CryptoKey): Promise<string> {
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", dek))
  const iv = randomBytes(IV_LENGTH)
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: asBufferSource(iv) }, kek, raw)
  )
  return toBase64(concat(iv, ciphertext))
}

async function unwrapDek(wrapped: string, kek: CryptoKey): Promise<CryptoKey> {
  const data = fromBase64(wrapped)
  const iv = data.slice(0, IV_LENGTH)
  const ciphertext = data.slice(IV_LENGTH)
  const raw = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    kek,
    ciphertext
  )
  return importDek(new Uint8Array(raw))
}

async function readVault(): Promise<VaultRecord | null> {
  const result = await browser.storage.local.get(VAULT_KEY)
  return (result[VAULT_KEY] as VaultRecord) ?? null
}

async function writeVault(record: VaultRecord): Promise<void> {
  await browser.storage.local.set({ [VAULT_KEY]: record })
}

function getSessionStorage(): {
  get: (keys: string) => Promise<Record<string, unknown>>
  set: (items: Record<string, unknown>) => Promise<void>
  remove: (keys: string) => Promise<void>
} | null {
  const session = (browser.storage as unknown as { session?: unknown }).session
  return (session as ReturnType<typeof getSessionStorage>) ?? null
}

async function persistSessionDek(raw: Uint8Array): Promise<void> {
  const session = getSessionStorage()
  if (session) await session.set({ [SESSION_DEK_KEY]: toBase64(raw) })
}

async function clearSessionDek(): Promise<void> {
  const session = getSessionStorage()
  if (session) await session.remove(SESSION_DEK_KEY)
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

/** Create the vault for a new wallet, unlocked with the given password. */
export async function initializeVault(password: string): Promise<void> {
  const salt = randomBytes(SALT_LENGTH)
  const kek = await deriveKek(password, salt)
  const dek = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: KEY_LENGTH },
    true,
    ["encrypt", "decrypt"]
  )
  const wrappedDek = await wrapDek(dek, kek)

  await writeVault({
    version: 1,
    kdfSalt: toBase64(salt),
    iterations: PBKDF2_ITERATIONS,
    wrappedDek
  })

  cachedDek = dek
  await persistSessionDek(new Uint8Array(await crypto.subtle.exportKey("raw", dek)))
}

/** Unwrap the DEK with the password. Throws on an incorrect password. */
export async function unlockVault(password: string): Promise<void> {
  const vault = await readVault()
  if (!vault) {
    throw new Error("Wallet vault not initialized")
  }

  const kek = await deriveKek(password, fromBase64(vault.kdfSalt))
  const dek = await unwrapDek(vault.wrappedDek, kek)

  cachedDek = dek
  await persistSessionDek(new Uint8Array(await crypto.subtle.exportKey("raw", dek)))
}

/** Drop the DEK from memory and session storage. */
export async function lockVault(): Promise<void> {
  cachedDek = null
  await clearSessionDek()
}

/** Re-wrap the DEK under a new password. */
export async function changeVaultPassword(
  oldPassword: string,
  newPassword: string
): Promise<void> {
  const vault = await readVault()
  if (!vault) {
    throw new Error("Wallet vault not initialized")
  }

  const oldKek = await deriveKek(oldPassword, fromBase64(vault.kdfSalt))
  const dek = await unwrapDek(vault.wrappedDek, oldKek)

  const salt = randomBytes(SALT_LENGTH)
  const newKek = await deriveKek(newPassword, salt)

  await writeVault({
    version: 1,
    kdfSalt: toBase64(salt),
    iterations: PBKDF2_ITERATIONS,
    wrappedDek: await wrapDek(dek, newKek)
  })
}

/** Remove all vault state (development reset only). */
export async function resetVault(): Promise<void> {
  cachedDek = null
  await clearSessionDek()
  await browser.storage.local.remove(VAULT_KEY)
}

export async function vaultExists(): Promise<boolean> {
  return (await readVault()) != null
}

export async function isVaultUnlocked(): Promise<boolean> {
  try {
    await getDek()
    return true
  } catch {
    return false
  }
}

async function getDek(): Promise<CryptoKey> {
  if (cachedDek) return cachedDek

  const session = getSessionStorage()
  if (session) {
    const stored = await session.get(SESSION_DEK_KEY)
    const raw = stored[SESSION_DEK_KEY]
    if (typeof raw === "string") {
      cachedDek = await importDek(fromBase64(raw))
      return cachedDek
    }
  }

  throw new Error("Wallet is locked")
}

// ---------------------------------------------------------------------------
// Key encryption
// ---------------------------------------------------------------------------

/** Encrypt an arbitrary secret string with the vault key. */
export async function encryptString(value: string): Promise<EncryptedKey> {
  const dek = await getDek()
  const iv = randomBytes(IV_LENGTH)
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: asBufferSource(iv) },
      dek,
      new TextEncoder().encode(value)
    )
  )

  return { version: 2, ciphertext: toBase64(concat(iv, ciphertext)) }
}

/** Decrypt a payload produced by {@link encryptString}. */
export async function decryptString(payload: EncryptedKey): Promise<string> {
  const dek = await getDek()
  const data = fromBase64(payload.ciphertext)
  const iv = data.slice(0, IV_LENGTH)
  const ciphertext = data.slice(IV_LENGTH)
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: asBufferSource(iv) },
    dek,
    ciphertext
  )
  return new TextDecoder().decode(plaintext)
}

export async function encryptPrivateKey(privateKey: string): Promise<EncryptedKey> {
  return encryptString(privateKey)
}

export async function decryptPrivateKey(payload: EncryptedKey): Promise<Hex> {
  return (await decryptString(payload)) as Hex
}

/**
 * Decrypt the private key for a stored account. Supports legacy plaintext
 * records so a wallet unlocked before migration still signs correctly.
 */
export async function getDecryptedPrivateKey(accountId: string): Promise<Hex> {
  const stored = await getStoredAccounts()
  const account = stored.accounts.find((candidate) => candidate.id === accountId)

  if (!account) {
    throw new Error("Account not found")
  }

  if (account.encryptedPrivateKey) {
    return decryptPrivateKey(account.encryptedPrivateKey)
  }

  if (account.privateKey) {
    return account.privateKey as Hex
  }

  throw new Error("Account has no key material")
}

/**
 * Encrypt every legacy plaintext key in storage. Idempotent; run on unlock.
 */
export async function migrateLegacyAccounts(): Promise<number> {
  const stored = await getStoredAccounts()
  let migrated = 0

  for (const account of stored.accounts) {
    if (account.privateKey && !account.encryptedPrivateKey) {
      account.encryptedPrivateKey = await encryptPrivateKey(account.privateKey)
      delete account.privateKey
      migrated += 1
    }
  }

  if (migrated > 0) {
    stored.schemaVersion = 2
    await saveAccounts(stored)
  }

  return migrated
}
