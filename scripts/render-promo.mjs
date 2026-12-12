/**
 * Renders the Chrome Web Store promo tile (440x280) from HTML.
 * Run with: node scripts/render-promo.mjs
 */
import path from "node:path"
import { pathToFileURL } from "node:url"

import { chromium } from "@playwright/test"

const source = path.resolve("assets/promo/promo-tile.html")
const output = path.resolve("assets/promo-tile-440x280.png")

const browser = await chromium.launch({ channel: "chromium" })
try {
  const page = await browser.newPage({
    viewport: { width: 440, height: 280 },
    deviceScaleFactor: 1
  })
  await page.goto(pathToFileURL(source).href)
  await page.evaluate(async () => {
    const ready = document.fonts?.ready
    if (ready) await Promise.race([ready, new Promise((r) => setTimeout(r, 3000))])
  })
  await page.waitForTimeout(300)
  await page.screenshot({ path: output })
  console.log("wrote", output)
} finally {
  await browser.close()
}
