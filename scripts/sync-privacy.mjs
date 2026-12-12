/**
 * Copies PRIVACY_POLICY.md into the in-app privacy page so the two cannot drift.
 * Run with: pnpm privacy:sync
 */
import fs from "node:fs"

const SOURCE = "PRIVACY_POLICY.md"
const TARGET = "src/app/pages/settings/privacy.tsx"

const policy = fs
  .readFileSync(SOURCE, "utf8")
  .trimEnd()
  // Escape anything that would break the template literal in the TSX file.
  .replace(/\\/g, "\\\\")
  .replace(/`/g, "\\`")
  .replace(/\$\{/g, "\\${")

const tsx = fs.readFileSync(TARGET, "utf8")
const marker = /(const privacyPolicyMarkdown = `)([\s\S]*?)(`\n)/
if (!marker.test(tsx)) {
  throw new Error(`Could not find privacyPolicyMarkdown in ${TARGET}`)
}

fs.writeFileSync(TARGET, tsx.replace(marker, (_m, open, _old, close) => open + policy + "\n" + close))
console.log(`Synced ${SOURCE} -> ${TARGET}`)
