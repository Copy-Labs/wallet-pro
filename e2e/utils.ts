import { pbkdf2Sync, randomBytes } from "node:crypto"

import type { BrowserContext } from "@playwright/test"

/**
 * Mimics the pre-vault password hash: base64(salt || PBKDF2-SHA256(password)).
 * See src/services/encryption.ts (hashPassword).
 */
export function legacyPasswordHash(password: string): string {
  const salt = new Uint8Array(randomBytes(16))
  const derived = new Uint8Array(pbkdf2Sync(password, salt as any, 100_000, 32, "sha256"))
  const combined = new Uint8Array(salt.length + derived.length)
  combined.set(salt)
  combined.set(derived, salt.length)
  return Buffer.from(combined).toString("base64")
}

/**
 * Resolve the extension id without racing the service-worker startup event.
 * `serviceWorkers()[0] ?? waitForEvent(...)` can miss the event if the worker
 * starts between the check and the listener.
 */
export async function getExtensionId(
  context: BrowserContext,
  timeoutMs = 15_000
): Promise<string> {
  const deadline = Date.now() + timeoutMs

  while (Date.now() < deadline) {
    const worker = context.serviceWorkers()[0]
    if (worker) return new URL(worker.url()).host
    await new Promise((resolve) => setTimeout(resolve, 250))
  }

  throw new Error("Extension service worker did not start")
}
