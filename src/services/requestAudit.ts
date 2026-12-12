/**
 * Request Audit
 *
 * A local, capped trail of provider requests and approval decisions so a
 * developer can see what the wallet was asked to do and what happened.
 *
 * Deliberately stores no payloads, addresses or signatures: only the origin,
 * the method/kind, the outcome and an optional short reason.
 */

import { WalletStorage } from "~utils/storageArea"

export type RequestAuditOutcome =
  | "requested"
  | "approved"
  | "rejected"
  | "blocked"
  | "expired"

export interface RequestAuditEntry {
  id: string
  timestamp: number
  origin: string
  method: string
  outcome: RequestAuditOutcome
  reason?: string
}

const STORAGE_KEY = "wallet_request_audit"
export const MAX_REQUEST_AUDIT_ENTRIES = 500

function entryText(entry: RequestAuditEntry): string {
  return `${entry.origin} ${entry.method} ${entry.outcome}`
}

// Serialize writes so concurrent requests cannot clobber each other.
let writeQueue: Promise<void> = Promise.resolve()

async function append(entry: RequestAuditEntry): Promise<void> {
  const storage = new WalletStorage("local")
  const existing = (await storage.get<RequestAuditEntry[]>(STORAGE_KEY)) ?? []
  const next = [entry, ...existing].slice(0, MAX_REQUEST_AUDIT_ENTRIES)
  await storage.set(STORAGE_KEY, next)
}

export function recordRequestEvent(
  entry: Omit<RequestAuditEntry, "timestamp"> & { timestamp?: number }
): Promise<void> {
  // Explicit allowlist: never persist anything the caller happens to pass.
  const complete: RequestAuditEntry = {
    id: entry.id,
    timestamp: entry.timestamp ?? Date.now(),
    origin: entry.origin,
    method: entry.method,
    outcome: entry.outcome,
    ...(entry.reason ? { reason: entry.reason } : {})
  }

  const result = writeQueue.then(() => append(complete))
  writeQueue = result.catch(() => {})
  return result
}

export async function getRequestEvents(): Promise<RequestAuditEntry[]> {
  await writeQueue
  return (await new WalletStorage("local").get<RequestAuditEntry[]>(STORAGE_KEY)) ?? []
}

export async function clearRequestEvents(): Promise<void> {
  await writeQueue
  await new WalletStorage("local").set(STORAGE_KEY, [])
}

/** Compact one-line label for the UI. */
export function formatRequestEvent(entry: RequestAuditEntry): string {
  return entryText(entry)
}
