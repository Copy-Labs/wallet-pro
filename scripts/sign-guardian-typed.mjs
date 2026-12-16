// Sign a GuardianRecovery EIP-712 payload with a guardian key.
//
// Usage:
//   GUARDIAN_PRIVATE_KEY=0x... node scripts/sign-guardian-typed.mjs <typed-json-file>
//   # or: node scripts/sign-guardian-typed.mjs < typed.json
//
// Input JSON shape: { domain, types, primaryType, message }
// (exactly what the Guardian card's "Prepare payload" produces).
// Prints the 0x signature to stdout. Never commit a real key; testnet only.
import { readFileSync } from "node:fs"

import { privateKeyToAccount } from "viem/accounts"

const key = process.env.GUARDIAN_PRIVATE_KEY
if (!key) {
  console.error("Set GUARDIAN_PRIVATE_KEY")
  process.exit(1)
}

const input = process.argv[2]
  ? readFileSync(process.argv[2], "utf8")
  : readFileSync(0, "utf8")
const typed = JSON.parse(input)
const account = privateKeyToAccount(key)
const signature = await account.signTypedData({
  domain: typed.domain,
  types: typed.types,
  primaryType: typed.primaryType,
  message: typed.message
})
console.log(signature)
