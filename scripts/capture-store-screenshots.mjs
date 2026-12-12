/**
 * Captures Chrome Web Store screenshots (1280x800) from the real extension UI.
 *
 * Each shot is the actual popup-sized UI (375x600) captured from the built
 * extension, then composed onto a branded 1280x800 canvas. The UI itself is
 * never modified.
 *
 * Run: node scripts/capture-store-screenshots.mjs
 */
import { pbkdf2Sync, randomBytes } from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

import { chromium } from "@playwright/test"
import { privateKeyToAccount } from "viem/accounts"

const EXTENSION_PATH = path.resolve(process.env.EXTENSION_PATH ?? ".output/chrome-mv3")
const OUT_DIR = path.resolve("assets/store")
const PASSWORD = "Str0ng!Passw0rd"
const PRIVATE_KEY =
  "0x4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f362318"

const SHOTS = [
  { file: "popup-home", route: "/", caption: "Your accounts at a glance", kicker: "Wallet Pro", sub: "Balances, tokens and activity in one popup." },
  { file: "send", route: "/send", caption: "Send with confidence", kicker: "Transactions", sub: "Clear confirmations before anything is signed." },
  { file: "networks", route: "/networks", caption: "Any network", kicker: "Networks", sub: "Built-in chains, custom RPCs and Chainlist." },
  { file: "settings", route: "/settings", caption: "Fine-grained control", kicker: "Settings", sub: "Security, recovery and preferences." },
  { file: "unlock", standalone: "unlock", caption: "Locked when you are away", kicker: "Security", sub: "Encrypted vault with automatic idle lock." }
]

function legacyPasswordHash(password) {
  const salt = new Uint8Array(randomBytes(16))
  const derived = new Uint8Array(pbkdf2Sync(password, salt, 100_000, 32, "sha256"))
  const combined = new Uint8Array(salt.length + derived.length)
  combined.set(salt)
  combined.set(derived, salt.length)
  return Buffer.from(combined).toString("base64")
}

async function getExtensionId(context) {
  const deadline = Date.now() + 15_000
  while (Date.now() < deadline) {
    const worker = context.serviceWorkers()[0]
    if (worker) return new URL(worker.url()).host
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error("Extension service worker did not start")
}

function composeHtml({ caption, kicker, sub }, dataUrl) {
  return `<!doctype html>
<html><head><meta charset="utf-8" />
<style>
  @import url("https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap");
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 1280px; height: 800px; overflow: hidden; }
  body {
    font-family: Inter, system-ui, -apple-system, sans-serif;
    color: #f5f5f5;
    background:
      radial-gradient(45% 55% at 78% 30%, rgba(70,167,88,0.20), transparent 70%),
      radial-gradient(40% 50% at 12% 92%, rgba(70,167,88,0.08), transparent 70%),
      #0d0d0d;
    display: flex; align-items: center; gap: 72px; padding: 0 88px;
  }
  .copy { flex: 1; max-width: 500px; }
  .kicker {
    display:inline-flex; align-items:center; gap:8px; padding:6px 12px;
    border:1px solid #2e2e2e; border-radius:999px; font-size:13px; color:#a3a3a3; margin-bottom:24px;
  }
  .kicker .dot { width:7px;height:7px;border-radius:999px;background:#46a758;box-shadow:0 0 10px rgba(70,167,88,.9); }
  h1 { font-size: 52px; line-height: 1.05; letter-spacing: -0.035em; font-weight: 700; margin-bottom: 16px; }
  p { font-size: 19px; line-height: 1.5; color: #a3a3a3; }
  .frame {
    width: 419px; height: 644px; padding: 22px; border-radius: 28px;
    background: linear-gradient(180deg, #1a1a1a, #121212);
    border: 1px solid #2a2a2a;
    box-shadow: 0 40px 90px rgba(0,0,0,.6), 0 0 0 1px rgba(255,255,255,.03) inset;
    transform: rotate(-1.2deg);
  }
  .frame img { width: 375px; height: 600px; border-radius: 14px; display:block; border: 1px solid #262626; }
</style></head>
<body>
  <div class="copy">
    <div class="kicker"><span class="dot"></span>${kicker}</div>
    <h1>${caption}</h1>
    <p>${sub}</p>
  </div>
  <div class="frame"><img src="${dataUrl}" /></div>
</body></html>`
}

const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "wallet-pro-shots-"))
const context = await chromium.launchPersistentContext(userDataDir, {
  headless: true,
  channel: "chromium",
  viewport: { width: 375, height: 600 },
  args: [
    `--disable-extensions-except=${EXTENSION_PATH}`,
    `--load-extension=${EXTENSION_PATH}`
  ]
})

try {
  const extensionId = await getExtensionId(context)
  const base = `chrome-extension://${extensionId}`
  fs.mkdirSync(OUT_DIR, { recursive: true })

  // Seed a locked wallet with one account (plaintext is migrated on unlock).
  const seedPage = await context.newPage()
  await seedPage.goto(`${base}/setup-password.html`)
  await seedPage.evaluate(
    async ({ hash, account }) => {
      await chrome.storage.local.clear()
      await chrome.storage.sync.clear()
      await chrome.storage.local.set({
        security_password_hash: hash,
        security_is_initialized: true,
        security_is_locked: true,
        security_last_activity: Date.now()
      })
      await chrome.storage.sync.set({
        wallet_accounts: JSON.stringify({ accounts: [account], activeAccountId: account.id })
      })
    },
    {
      hash: legacyPasswordHash(PASSWORD),
      account: {
        id: "account_shot",
        name: "Main Account",
        address: privateKeyToAccount(PRIVATE_KEY).address,
        privateKey: PRIVATE_KEY,
        createdAt: Date.now(),
        lastUsed: Date.now()
      }
    }
  )
  await seedPage.close()

  const captured = new Map()

  // Unlock first: this is also what migrates the key.
  const unlockPage = await context.newPage()
  await unlockPage.goto(`${base}/unlock.html`)
  await unlockPage.waitForLoadState("load")
  await new Promise((r) => setTimeout(r, 1200))
  captured.set("unlock", await unlockPage.screenshot())
  await unlockPage.getByPlaceholder("Enter your wallet password").fill(PASSWORD)
  await unlockPage.getByRole("button", { name: /Unlock Wallet/ }).click()
  await new Promise((r) => setTimeout(r, 2500))

  // Popup UI at popup dimensions.
  const app = await context.newPage()
  for (const shot of SHOTS.filter((s) => !s.standalone)) {
    await app.goto(`${base}/popup.html#${shot.route}`)
    await app.waitForLoadState("load")
    await new Promise((r) => setTimeout(r, 2500))
    captured.set(shot.file, await app.screenshot())
  }
  await app.close()

  // Compose each capture onto the 1280x800 canvas.
  const canvas = await context.newPage()
  await canvas.setViewportSize({ width: 1280, height: 800 })
  for (const [index, shot] of SHOTS.entries()) {
    const png = captured.get(shot.standalone ?? shot.file)
    if (!png) continue
    await canvas.setContent(composeHtml(shot, `data:image/png;base64,${png.toString("base64")}`))
    await canvas.evaluate(async () => {
      const ready = document.fonts?.ready
      if (ready) await Promise.race([ready, new Promise((r) => setTimeout(r, 3000))])
    })
    await canvas.waitForTimeout(300)
    const out = path.join(OUT_DIR, `${String(index + 1).padStart(2, "0")}-${shot.file}.png`)
    await canvas.screenshot({ path: out })
    console.log("wrote", out)
  }
} finally {
  await context.close()
  fs.rmSync(userDataDir, { recursive: true, force: true })
}
