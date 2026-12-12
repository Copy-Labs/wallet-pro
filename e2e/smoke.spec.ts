import fs from "node:fs"
import os from "node:os"
import path from "node:path"

import { expect, test, chromium } from "@playwright/test"

import { getExtensionId } from "./utils"

const EXTENSION_PATH = process.env.EXTENSION_PATH
  ? path.resolve(process.env.EXTENSION_PATH)
  : path.resolve(__dirname, "../.output/chrome-mv3")

/**
 * Phase 0 smoke test: the built extension loads, its UI pages render, and the
 * injected provider is visible to a dApp.
 *
 * Extensions need a persistent context. Headless runs use the full Chromium
 * build (`channel: "chromium"`), which supports extensions; set HEADED=1 to
 * watch it run.
 */
test("extension loads, UI renders, dApp sees the provider", async () => {
  test.skip(!fs.existsSync(EXTENSION_PATH), "run `pnpm build:plasmo` first")

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "wallet-pro-e2e-"))
  const headed = process.env.HEADED === "1"

  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: !headed,
    channel: headed ? undefined : "chromium",
    args: [
      `--disable-extensions-except=${EXTENSION_PATH}`,
      `--load-extension=${EXTENSION_PATH}`
    ]
  })

  try {
    const extensionId = await getExtensionId(context)
    expect(extensionId).toBeTruthy()

    // The setup-password page is the first-run UI; if it renders, the popup
    // bundle, router and Radix theme all loaded.
    const setup = await context.newPage()
    await setup.goto(`chrome-extension://${extensionId}/setup-password.html`)
    await expect(setup.getByPlaceholder("Enter your wallet password")).toBeVisible()

    // The approval page only trusts ids from the background: an unknown id
    // renders the empty state instead of echoing URL data.
    const approval = await context.newPage()
    await approval.goto(
      `chrome-extension://${extensionId}/approval.html?id=does-not-exist`
    )
    await expect(approval.getByText("No approval request found")).toBeVisible()

    // The dApp must see window.ethereum injected by the MAIN-world script.
    const dapp = await context.newPage()
    await dapp.goto("/test-dapp.html")
    await expect
      .poll(() => dapp.evaluate(() => Boolean((window as any).ethereum)))
      .toBe(true)

    const providerInfo = await dapp.evaluate(() => {
      const eth = (window as any).ethereum
      return {
        injected: Boolean(eth),
        marked: Boolean(eth?.__isWalletPro),
        hasRequest: typeof eth?.request === "function"
      }
    })
    expect(providerInfo.marked).toBe(true)
    expect(providerInfo.hasRequest).toBe(true)

    // EIP-6963 discovery should announce this wallet to the page.
    await dapp.getByText(/Found wallet: .*Wallet Pro/).first().waitFor()
  } finally {
    await context.close()
    fs.rmSync(userDataDir, { recursive: true, force: true })
  }
})
