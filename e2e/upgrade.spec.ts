import fs from "node:fs"
import os from "node:os"
import path from "node:path"

import { expect, test, chromium } from "@playwright/test"
import { privateKeyToAccount } from "viem/accounts"

import { getExtensionId, legacyPasswordHash } from "./utils"

const EXTENSION_PATH = process.env.EXTENSION_PATH
  ? path.resolve(process.env.EXTENSION_PATH)
  : path.resolve(__dirname, "../.output/chrome-mv3")
const PASSWORD = "Str0ng!Passw0rd"
const PRIVATE_KEY =
  "0x4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f362318"

test("legacy plaintext keys are migrated on unlock", async () => {
  test.skip(!fs.existsSync(EXTENSION_PATH), "run `pnpm build:plasmo` first")

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "wallet-pro-upgrade-"))
  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: true,
    channel: "chromium",
    args: [
      `--disable-extensions-except=${EXTENSION_PATH}`,
      `--load-extension=${EXTENSION_PATH}`
    ]
  })

  try {
    const extensionId = await getExtensionId(context)

    // Seed the storage as an older build would have left it.
    const page = await context.newPage()
    await page.goto(`chrome-extension://${extensionId}/setup-password.html`)

    const legacyAccount = {
      id: "account_legacy",
      name: "Legacy",
      address: privateKeyToAccount(PRIVATE_KEY).address,
      privateKey: PRIVATE_KEY,
      createdAt: Date.now(),
      lastUsed: Date.now()
    }

    await page.evaluate(
      async ({ hash, account }) => {
        await chrome.storage.local.clear()
        await chrome.storage.sync.clear()
        // Security state and the vault live in `local`; accounts are written
        // through @plasmohq/storage, which defaults to the `sync` area.
        await chrome.storage.local.set({
          security_password_hash: hash,
          security_is_initialized: true,
          security_is_locked: true,
          security_last_activity: Date.now()
        })
        // @plasmohq/storage serializes values to JSON strings.
        await chrome.storage.sync.set({
          wallet_accounts: JSON.stringify({
            accounts: [account],
            activeAccountId: account.id
          })
        })
      },
      { hash: legacyPasswordHash(PASSWORD), account: legacyAccount }
    )

    // Unlock through the real UI.
    const unlock = await context.newPage()
    await unlock.goto(`chrome-extension://${extensionId}/unlock.html`)
    await unlock.getByPlaceholder("Enter your wallet password").fill(PASSWORD)
    await unlock.getByRole("button", { name: /Unlock Wallet/ }).click()

    // The unlock page may close itself; read storage from a fresh page.
    const storagePage = await context.newPage()
    await storagePage.goto(`chrome-extension://${extensionId}/setup-password.html`)

    // Migration runs during unlock; poll storage until the plaintext is gone.
    await expect
      .poll(
        () =>
          storagePage.evaluate(async () => {
            // Legacy data seeded in sync must be moved to local, then the
            // plaintext key must be replaced by vault ciphertext.
            const stored = await chrome.storage.local.get("wallet_accounts")
            const accounts = JSON.parse(stored.wallet_accounts ?? "{}")
            const account = accounts.accounts?.[0]
            const vault = await chrome.storage.local.get("wallet_vault")
            const sync = await new Promise<Record<string, unknown>>((resolve) =>
              chrome.storage.sync.get(null, resolve)
            )
            return {
              hasPlaintext: Boolean(account?.privateKey),
              hasCiphertext: Boolean(account?.encryptedPrivateKey?.ciphertext),
              hasVault: Boolean(vault.wallet_vault?.wrappedDek),
              syncCleared: Object.keys(sync).length === 0
            }
          }),
        { timeout: 20_000 }
      )
      .toEqual({
        hasPlaintext: false,
        hasCiphertext: true,
        hasVault: true,
        syncCleared: true
      })
  } finally {
    await context.close()
    fs.rmSync(userDataDir, { recursive: true, force: true })
  }
})
