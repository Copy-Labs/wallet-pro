/**
 * Storage
 *
 * Thin, explicit wrapper over the extension storage areas. Values are
 * JSON-encoded, matching what `@plasmohq/storage` used to write, so existing
 * data can be migrated without a format change.
 *
 * Wallet data lives in `local` (not `sync`): the sync area has an 8 KB per-item
 * quota and silently spreads wallet data across devices.
 */

import browser from "webextension-polyfill"

export type WalletStorageName = "local" | "sync" | "session"

export interface StorageChange<T = unknown> {
  newValue?: T
  oldValue?: T
}

const MIGRATION_FLAG = "wallet_storage_area_migrated_v1"

function parseValue<T>(raw: unknown): T | undefined {
  if (raw === undefined) return undefined
  if (typeof raw !== "string") return raw as T
  try {
    return JSON.parse(raw) as T
  } catch {
    return raw as T
  }
}

function getArea(area: WalletStorageName) {
  return (browser.storage as unknown as Record<string, typeof browser.storage.local>)[area]
}

export class WalletStorage {
  constructor(private readonly areaName: WalletStorageName = "local") {}

  private get area() {
    return getArea(this.areaName)
  }

  async get<T>(key: string): Promise<T | undefined> {
    const result = await this.area.get(key)
    return parseValue<T>(result[key])
  }

  async getAll<T>(): Promise<Record<string, T>> {
    const result = await this.area.get(null)
    return Object.fromEntries(
      Object.entries(result).map(([key, value]) => [key, parseValue<T>(value)])
    ) as Record<string, T>
  }

  async set(key: string, value: unknown): Promise<void> {
    await this.area.set({ [key]: JSON.stringify(value) })
  }

  async remove(key: string): Promise<void> {
    await this.area.remove(key)
  }

  async clear(): Promise<void> {
    await this.area.clear()
  }

  /**
   * Subscribe to changes for specific keys. Returns an unsubscribe function.
   */
  watch(handlers: Record<string, (change: StorageChange) => void>): () => void {
    const listener = (
      changes: Record<string, { newValue?: unknown; oldValue?: unknown }>,
      areaName: string
    ) => {
      if (areaName !== this.areaName) return
      for (const [key, handler] of Object.entries(handlers)) {
        const change = changes[key]
        if (!change) continue
        handler({
          newValue: parseValue(change.newValue),
          oldValue: parseValue(change.oldValue)
        })
      }
    }

    browser.storage.onChanged.addListener(listener)
    return () => browser.storage.onChanged.removeListener(listener)
  }
}

/**
 * One-time move of legacy `sync` data into `local`. Verifies the copy before
 * deleting anything from `sync`; idempotent.
 */
export async function migrateSyncToLocal(): Promise<void> {
  const flag = await browser.storage.local.get(MIGRATION_FLAG)
  if (flag[MIGRATION_FLAG] === true) return

  const syncData = await browser.storage.sync.get(null)
  const keys = Object.keys(syncData)

  // Nothing to migrate: leave the flag unset so a later legacy write is
  // still picked up (e.g. restoring an old profile).
  if (keys.length === 0) return

  const existing = await browser.storage.local.get(keys)
  const toCopy: Record<string, unknown> = {}
  for (const key of keys) {
    if (existing[key] === undefined) toCopy[key] = syncData[key]
  }

  if (Object.keys(toCopy).length > 0) {
    await browser.storage.local.set(toCopy)
  }

  const verified = await browser.storage.local.get(keys)
  const missing = keys.filter((key) => verified[key] === undefined)
  if (missing.length > 0) {
    throw new Error("Storage migration incomplete; keeping sync data")
  }

  await browser.storage.sync.remove(keys)
  await browser.storage.local.set({ [MIGRATION_FLAG]: true })
}
