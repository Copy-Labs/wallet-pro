/* global console, process, URL */
// Deploy GuardianRecoveryValidator + the rotation ECDSAValidator to Sepolia.
//
// Usage:
//   GUARDIAN_DEPLOYER_PRIVATE_KEY=0x... SEPOLIA_RPC_URL=<url> node scripts/deploy-guardian.mjs
// SEPOLIA_RPC_URL defaults to WXT_RPC_PROXY_URL from .env + /alchemy/11155111.
//
// The deployer needs a small amount of Sepolia ETH (the well-known Hardhat
// account #0 works if you faucet it - never use a funded mainnet key here).
// Artifacts come from contracts/out (run `node scripts/compile-guardian.mjs`
// or `forge build` in contracts/ first). Prints the address to set as
// WXT_GUARDIAN_VALIDATOR_ADDRESS.
import { readFileSync, existsSync } from "node:fs"

import { createPublicClient, createWalletClient, http } from "viem"
import { privateKeyToAccount } from "viem/accounts"
import { sepolia } from "viem/chains"

const privateKey = process.env.GUARDIAN_DEPLOYER_PRIVATE_KEY
if (!privateKey) {
  console.error("Set GUARDIAN_DEPLOYER_PRIVATE_KEY (a funded Sepolia test account)")
  process.exit(1)
}

function rpcUrl() {
  if (process.env.SEPOLIA_RPC_URL) return process.env.SEPOLIA_RPC_URL
  try {
    const env = readFileSync(new URL("../.env", import.meta.url), "utf8")
    const proxy = env.match(/^WXT_RPC_PROXY_URL=(.+)$/m)?.[1]?.trim().replace(/\r$/, "")
    if (proxy) return `${proxy.replace(/\/$/, "")}/alchemy/11155111`
  } catch {
    // fall through to public RPC
  }
  return "https://ethereum-sepolia-rpc.publicnode.com"
}

function loadArtifact(path) {
  if (!existsSync(path)) {
    console.error(`Missing artifact ${path} - run: node scripts/compile-guardian.mjs`)
    process.exit(1)
  }
  const json = JSON.parse(readFileSync(path, "utf8"))
  const object = String(json.bytecode.object)
  return {
    abi: json.abi,
    bytecode: (object.startsWith("0x") ? object : `0x${object}`)
  }
}

const guardian = loadArtifact("contracts/out/GuardianRecoveryValidator.sol/GuardianRecoveryValidator.json")
const rotation = loadArtifact("contracts/out/ECDSAValidator.sol/ECDSAValidator.json")

const account = privateKeyToAccount(privateKey)
const transport = http(rpcUrl(), { timeout: 120_000 })
const publicClient = createPublicClient({ chain: sepolia, transport })
const walletClient = createWalletClient({ account, chain: sepolia, transport })

console.log(`Deployer: ${account.address}`)
console.log(`Balance: ${await publicClient.getBalance({ address: account.address })} wei`)

async function deploy(name, artifact) {
  const hash = await walletClient.deployContract(artifact)
  const receipt = await publicClient.waitForTransactionReceipt({ hash })
  if (receipt.status !== "success" || !receipt.contractAddress) {
    console.error(`${name} deployment failed: ${hash}`)
    process.exit(1)
  }
  console.log(`${name}: ${receipt.contractAddress}`)
  return receipt.contractAddress
}

const guardianValidator = await deploy("GuardianRecoveryValidator", guardian)
const rotationValidator = await deploy("ECDSAValidator (rotation target)", rotation)

console.log("\nSet in .env (and rebuild the extension):")
console.log(`WXT_GUARDIAN_VALIDATOR_ADDRESS=${guardianValidator}`)
console.log(`# rotation validator (stored in guardian config at install time): ${rotationValidator}`)
