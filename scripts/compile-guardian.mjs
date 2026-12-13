/* global console, process */
// Compiles the guardian contracts with solc-js and writes artifacts in the
// forge-style layout the spike test reads (contracts/out/<File>.sol/<Name>.json
// with {abi, bytecode:{object}}). Forge itself remains the canonical builder
// (`forge build` in contracts/); this exists because native solc downloads
// are unreliable on some networks, while npm is not.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"
import { fileURLToPath } from "node:url"
import solc from "solc"

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const sources = {
  "GuardianRecoveryValidator.sol": readFileSync(
    `${root}/contracts/src/GuardianRecoveryValidator.sol`,
    "utf8"
  ),
  "ECDSAValidator.sol": readFileSync(`${root}/contracts/src/ECDSAValidator.sol`, "utf8")
}

const input = {
  language: "Solidity",
  sources: Object.fromEntries(
    Object.entries(sources).map(([name, content]) => [name, { content }])
  ),
  settings: {
    viaIR: true,
    optimizer: { enabled: true, runs: 200 },
    evmVersion: "cancun",
    outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } }
  }
}

const output = JSON.parse(solc.compile(JSON.stringify(input)))
const errors = (output.errors ?? []).filter((e) => e.severity === "error")
if (errors.length) {
  for (const e of errors) console.error(e.formattedMessage)
  process.exit(1)
}
for (const w of output.errors ?? []) {
  if (w.severity === "warning") console.error(w.formattedMessage)
}

for (const [file, contracts] of Object.entries(output.contracts)) {
  for (const [name, artifact] of Object.entries(contracts)) {
    if (!artifact.evm.bytecode.object) continue
    const dir = `${root}/contracts/out/${file}`
    mkdirSync(dir, { recursive: true })
    const outPath = `${dir}/${name}.json`
    writeFileSync(
      outPath,
      JSON.stringify(
        { abi: artifact.abi, bytecode: { object: artifact.evm.bytecode.object } },
        null,
        2
      )
    )
    console.log(`wrote ${outPath} (${artifact.evm.bytecode.object.length / 2} bytes)`)
  }
}
