/**
 * Passkey registration (extension side)
 *
 * Extension pages cannot be a WebAuthn relying party, so credential
 * creation runs on the hosted ceremony page (web/passkey.html) opened in a
 * new tab. The extension passes a single-use nonce in the URL and only
 * trusts a postMessage response that echoes it from the ceremony origin.
 * Only public key material is returned; the private key never leaves the
 * authenticator.
 */

import { keccak256, toHex, type Hex } from "viem"

import { WalletStorage } from "~utils/storageArea"

export const PASSKEY_CEREMONY_URL =
  import.meta.env.WXT_PASSKEY_CEREMONY_URL ||
  "https://copy-labs.github.io/wallet-pro/passkey.html"

export const PASSKEY_CEREMONY_ORIGIN = (() => {
  try {
    return new URL(PASSKEY_CEREMONY_URL).origin
  } catch {
    return ""
  }
})()

export const PASSKEY_MESSAGE_TYPE = "walletpro-passkey-registration"

const STORAGE_KEY = "wallet_registered_passkey"

export interface RegisteredPasskey {
  /** base64url credential id issued by the authenticator */
  authenticatorId: string
  /** keccak256 of the raw credential id bytes */
  authenticatorIdHash: Hex
  rpID: string
  pubX: bigint
  pubY: bigint
}

interface StoredPasskey {
  authenticatorId: string
  authenticatorIdHash: Hex
  rpID: string
  pubX: string
  pubY: string
}

export interface PasskeyRegistrationRequest {
  nonce: string
  url: string
  rpID: string
}

export function createPasskeyRegistrationRequest(
  ceremonyUrl: string = PASSKEY_CEREMONY_URL
): PasskeyRegistrationRequest {
  const parsed = new URL(ceremonyUrl)
  const nonce = crypto.randomUUID()
  parsed.searchParams.set("nonce", nonce)
  parsed.searchParams.set("rpId", parsed.hostname)
  return { nonce, url: parsed.toString(), rpID: parsed.hostname }
}

export interface PasskeyCeremonyPayload {
  credentialId: string
  publicKeySpkiBase64: string
}

export function parsePasskeyCeremonyMessage(
  data: unknown,
  expectedNonce: string
): PasskeyCeremonyPayload | null {
  if (!data || typeof data !== "object") return null
  const msg = data as Record<string, unknown>
  if (msg.type !== PASSKEY_MESSAGE_TYPE) return null
  if (msg.nonce !== expectedNonce) return null
  if (typeof msg.error === "string" && msg.error) return null
  if (typeof msg.credentialId !== "string" || !msg.credentialId) return null
  if (typeof msg.publicKeySpkiBase64 !== "string" || !msg.publicKeySpkiBase64) return null
  return {
    credentialId: msg.credentialId,
    publicKeySpkiBase64: msg.publicKeySpkiBase64
  }
}

function base64ToBytes(base64: string): Uint8Array {
  const standard = base64.replace(/-/g, "+").replace(/_/g, "/")
  const padded = standard.padEnd(standard.length + ((4 - (standard.length % 4)) % 4), "=")
  const binary = atob(padded)
  return Uint8Array.from(binary, (c) => c.charCodeAt(0))
}

function base64ToBytesStandard(base64: string): Uint8Array {
  const binary = atob(base64)
  return Uint8Array.from(binary, (c) => c.charCodeAt(0))
}

/** Extract P-256 coordinates from an SPKI DER public key (base64). */
export async function pubCoordinatesFromSpki(
  spkiBase64: string
): Promise<{ pubX: bigint; pubY: bigint }> {
  const key = await crypto.subtle.importKey(
    "spki",
    base64ToBytesStandard(spkiBase64).buffer as ArrayBuffer,
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["verify"]
  )
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", key))
  const toHex = (bytes: Uint8Array) =>
    Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
  return {
    pubX: BigInt(`0x${toHex(raw.subarray(1, 33))}`),
    pubY: BigInt(`0x${toHex(raw.subarray(33, 65))}`)
  }
}

export async function buildRegisteredPasskey(
  payload: PasskeyCeremonyPayload,
  rpID: string
): Promise<RegisteredPasskey> {
  const { pubX, pubY } = await pubCoordinatesFromSpki(payload.publicKeySpkiBase64)
  const credentialIdBytes = base64ToBytes(payload.credentialId)
  return {
    authenticatorId: payload.credentialId,
    authenticatorIdHash: keccak256(toHex(credentialIdBytes)),
    rpID,
    pubX,
    pubY
  }
}

export function serializeRegisteredPasskey(key: RegisteredPasskey): StoredPasskey {
  return {
    authenticatorId: key.authenticatorId,
    authenticatorIdHash: key.authenticatorIdHash,
    rpID: key.rpID,
    pubX: key.pubX.toString(),
    pubY: key.pubY.toString()
  }
}

export function parseRegisteredPasskey(raw: unknown): RegisteredPasskey | null {
  if (!raw || typeof raw !== "object") return null
  const stored = raw as Record<string, unknown>
  if (
    typeof stored.authenticatorId !== "string" ||
    typeof stored.authenticatorIdHash !== "string" ||
    typeof stored.rpID !== "string" ||
    typeof stored.pubX !== "string" ||
    typeof stored.pubY !== "string"
  ) {
    return null
  }
  try {
    return {
      authenticatorId: stored.authenticatorId,
      authenticatorIdHash: stored.authenticatorIdHash as Hex,
      rpID: stored.rpID,
      pubX: BigInt(stored.pubX),
      pubY: BigInt(stored.pubY)
    }
  } catch {
    return null
  }
}

export async function saveRegisteredPasskey(key: RegisteredPasskey): Promise<void> {
  await new WalletStorage("local").set(STORAGE_KEY, serializeRegisteredPasskey(key))
}

export async function loadRegisteredPasskey(): Promise<RegisteredPasskey | null> {
  const raw = await new WalletStorage("local").get<StoredPasskey>(STORAGE_KEY)
  return parseRegisteredPasskey(raw)
}

export async function clearRegisteredPasskey(): Promise<void> {
  await new WalletStorage("local").remove(STORAGE_KEY)
}
