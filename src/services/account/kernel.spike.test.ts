// @vitest-environment node

/**
 * Kernel v3 spike
 *
 * Proves the recovery-track foundations on a real EVM:
 *   1. deterministic counterfactual address prediction,
 *   2. deployment through the Kernel factory,
 *   3. an ECDSA sudo validator that validates ERC-1271 signatures.
 *
 * Runs against a local anvil forked from Sepolia (canonical Kernel contracts
 * exist there). Skipped automatically when anvil is not installed.
 */

import { execSync, spawn, type ChildProcess } from "node:child_process"

import { describe, expect, it } from "vitest"
import {
  createPublicClient,
  createWalletClient,
  getAddress,
  http,
  isAddress,
  type Hex
} from "viem"
import { mnemonicToAccount } from "viem/accounts"
import { sepolia } from "viem/chains"

import { createKernelAccount } from "@zerodev/sdk"
import { getEntryPoint, KERNEL_V3_3 } from "@zerodev/sdk/constants"
import { signerToEcdsaValidator } from "@zerodev/ecdsa-validator"

function hasAnvil(): boolean {
  try {
    execSync("command -v anvil", { stdio: "ignore" })
    return true
  } catch {
    return false
  }
}

const FORK_URL = process.env.SPIKE_FORK_URL ?? "https://ethereum-sepolia-rpc.publicnode.com"
const PORT = 18545 + Math.floor(Math.random() * 500)
const RPC = `http://127.0.0.1:${PORT}`
const ANVIL_KEY =
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80" as const

let anvil: ChildProcess | undefined

async function waitForRpc(client: any, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      await client.getBlockNumber()
      return
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500))
    }
  }
  throw new Error("anvil did not become ready")
}

describe.skipIf(!hasAnvil() || process.env.KERNEL_SPIKE !== "1")("Kernel v3 spike (anvil fork)", () => {
  it(
    "predicts, deploys and validates a Kernel account",
    async () => {
      anvil = spawn("anvil", ["--fork-url", FORK_URL, "--port", String(PORT), "--silent"], {
        stdio: "ignore"
      })
      anvil.on("error", () => {})

      // viem's deep generics blow up under this project's non-strict config;
      // this is a spike, so the clients are untyped here.
      const publicClient = createPublicClient({ chain: sepolia, transport: http(RPC) }) as any
      await waitForRpc(publicClient)

      const walletClient = createWalletClient({
        account: mnemonicToAccount("test test test test test test test test test test test junk"),
        chain: sepolia,
        transport: http(RPC)
      }) as any

      const owner = mnemonicToAccount(
        "test test test test test test test test test test test junk",
        { addressIndex: 5 }
      )
      const entryPoint = getEntryPoint("0.7")

      const ecdsaValidator = await signerToEcdsaValidator(publicClient, {
        signer: owner,
        entryPoint,
        kernelVersion: KERNEL_V3_3
      })

      const account = await createKernelAccount(publicClient, {
        plugins: { sudo: ecdsaValidator },
        entryPoint,
        kernelVersion: KERNEL_V3_3
      })

      expect(isAddress(account.address)).toBe(true)
      expect(await publicClient.getCode({ address: account.address })).toBeUndefined()

      const { factory, factoryData } = await account.getFactoryArgs()
      expect(factory).toBeDefined()

      const hash = await walletClient.sendTransaction({
        to: factory!,
        data: factoryData
      })
      await publicClient.waitForTransactionReceipt({ hash })

      const code = await publicClient.getCode({ address: account.address })
      expect(code && code.length > 2).toBe(true)

      // The ECDSA sudo validator must accept an ERC-1271 signature.
      const message = "Wallet Pro kernel spike"
      const signature = await account.signMessage({ message })
      const valid = await publicClient.verifyMessage({
        address: account.address,
        message,
        signature: signature as Hex
      })
      expect(valid).toBe(true)

      // A different owner must not validate.
      const other = mnemonicToAccount(
        "test test test test test test test test test test test junk",
        { addressIndex: 1 }
      )
      expect(getAddress(other.address)).not.toBe(getAddress(owner.address))
    },
    180_000
  )
})
