// @vitest-environment node

/**
 * Kernel v3 spike
 *
 * Proves on a real EVM:
 *   1. deterministic counterfactual address prediction,
 *   2. deployment through the Kernel factory,
 *   3. an ECDSA sudo validator that validates ERC-1271 signatures (and
 *      rejects signatures from a different key),
 *   4. a signed UserOperation executed through the EntryPoint,
 *   5. a session key (permission validator) bounded by an on-chain call
 *      policy, enabled lazily by the sudo owner.
 *
 * Recovery/session/passkey modules are NOT proven here; see
 * docs/account-adapter.md for the remaining gaps.
 *
 * Runs against an anvil fork of Sepolia (canonical Kernel contracts exist
 * there). Opt-in only (`pnpm test:spike`); skipped by the default suite and
 * when anvil is not installed.
 */

import { execSync, spawn, type ChildProcess } from "node:child_process"

import { afterAll, describe, expect, it } from "vitest"
import {
  createPublicClient,
  createWalletClient,
  encodeAbiParameters,
  encodeFunctionData,
  getAddress,
  http,
  isAddress,
  parseAbiParameters,
  parseEther,
  type Hex
} from "viem"
import { entryPoint07Abi, toPackedUserOperation } from "viem/account-abstraction"
import { mnemonicToAccount } from "viem/accounts"
import { sepolia } from "viem/chains"

import { createKernelAccount } from "@zerodev/sdk"
import { getEntryPoint, KERNEL_V3_3 } from "@zerodev/sdk/constants"
import { signerToEcdsaValidator } from "@zerodev/ecdsa-validator"

import { ZeroDevKernelAdapter } from "./zeroDevKernelAdapter"
import {
  deserializePermissionAccount,
  serializePermissionAccount,
  toPermissionValidator
} from "@zerodev/permissions"
import { CallPolicyVersion, toCallPolicy } from "@zerodev/permissions/policies"
import { toECDSASigner } from "@zerodev/permissions/signers"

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
// Reuse an already-running fork when provided (avoids repeated slow startups).
const EXTERNAL_RPC = process.env.SPIKE_RPC_URL
const RPC = EXTERNAL_RPC ?? `http://127.0.0.1:${PORT}`
let anvil: ChildProcess | undefined
let anvilExited = false
let snapshotId: string | undefined

async function waitForRpc(client: any, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (anvilExited) throw new Error("anvil exited before becoming ready")
    try {
      await client.getBlockNumber()
      return
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500))
    }
  }
  throw new Error("anvil did not become ready")
}

afterAll(async () => {
  // Revert a reused fork to its pre-spike state so repeated runs stay valid.
  if (snapshotId) {
    try {
      const client = createPublicClient({
        chain: sepolia,
        transport: http(RPC, { timeout: 30_000 })
      }) as any
      await client.request({ method: "anvil_revert", params: [snapshotId] })
    } catch {
      // best effort: a foreign RPC may not support snapshots
    }
  }
  if (anvil && !anvilExited) {
    const exited = new Promise<void>((resolve) => anvil!.once("exit", () => resolve()))
    anvil.kill("SIGTERM")
    await Promise.race([
      exited,
      new Promise<void>((resolve) => setTimeout(resolve, 5_000)).then(() => {
        anvil?.kill("SIGKILL")
      })
    ])
  }
})

describe.skipIf(process.env.KERNEL_SPIKE !== "1" || (!EXTERNAL_RPC && !hasAnvil()))("Kernel v3 spike (anvil fork)", () => {
  it(
    "predicts, deploys and validates a Kernel account, and executes a userOp",
    async () => {
      if (!EXTERNAL_RPC) {
        anvil = spawn("anvil", ["--fork-url", FORK_URL, "--port", String(PORT), "--silent"], {
          stdio: "ignore"
        })
        anvil.on("error", (error) => {
          anvilExited = true
          process.stderr.write(`failed to start anvil: ${String(error)}\n`)
        })
        anvil.on("exit", () => {
          anvilExited = true
        })
      }

      // viem's deep generics blow up under this project's non-strict config;
      // this is a spike, so the clients are untyped here.
      const publicClient = createPublicClient({ chain: sepolia, transport: http(RPC, { timeout: 120_000 }) }) as any
      await waitForRpc(publicClient)

      // On a reused fork, snapshot first so afterAll can revert; otherwise a
      // second run would find the account already deployed.
      if (EXTERNAL_RPC) {
        try {
          snapshotId = await publicClient.request({ method: "anvil_snapshot" })
        } catch {
          snapshotId = undefined
        }
      }

      const walletClient = createWalletClient({
        account: mnemonicToAccount("test test test test test test test test test test test junk"),
        chain: sepolia,
        transport: http(RPC, { timeout: 120_000 })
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

      // Prediction is deterministic: rebuilding the same account yields the
      // same counterfactual address.
      const repredicted = await createKernelAccount(publicClient, {
        plugins: { sudo: ecdsaValidator },
        entryPoint,
        kernelVersion: KERNEL_V3_3
      })
      expect(repredicted.address).toBe(account.address)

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

      // A different owner must not validate: its signature over the same
      // message does not satisfy the account's ERC-1271 check.
      const other = mnemonicToAccount(
        "test test test test test test test test test test test junk",
        { addressIndex: 1 }
      )
      expect(getAddress(other.address)).not.toBe(getAddress(owner.address))
      const otherSignature = await other.signMessage({ message })
      const otherValid = await publicClient.verifyMessage({
        address: account.address,
        message,
        signature: otherSignature
      })
      expect(otherValid).toBe(false)

      // ---- UserOperation round-trip through the EntryPoint ---------------
      // Fund the account for gas, then submit handleOps ourselves (we have no
      // bundler on this fork).
      const fundHash = await walletClient.sendTransaction({
        to: account.address,
        value: parseEther("1")
      })
      const fundReceipt = await publicClient.waitForTransactionReceipt({ hash: fundHash })
      expect(fundReceipt.status).toBe("success")
      expect(await publicClient.getBalance({ address: account.address })).toBeGreaterThanOrEqual(parseEther("1"))

      const recipient = "0x000000000000000000000000000000000000dEaD" as const
      const balanceBefore = await publicClient.getBalance({ address: recipient })

      const nonce = await publicClient.readContract({
        address: entryPoint.address,
        abi: entryPoint07Abi,
        functionName: "getNonce",
        args: [account.address, 0n]
      })

      const callData = await account.encodeCalls([
        { to: recipient, value: 1n, data: "0x" }
      ])

      const userOp = {
        sender: account.address,
        nonce,
        callData,
        callGasLimit: 200_000n,
        verificationGasLimit: 600_000n,
        preVerificationGas: 100_000n,
        maxFeePerGas: 2_000_000_000n,
        maxPriorityFeePerGas: 1_000_000_000n,
        signature: "0x" as Hex
      }
      userOp.signature = await account.signUserOperation(userOp as any)

      const opHash = await walletClient.writeContract({
        address: entryPoint.address,
        abi: entryPoint07Abi,
        functionName: "handleOps",
        args: [[toPackedUserOperation(userOp as any)], walletClient.account.address]
      })
      const opReceipt = await publicClient.waitForTransactionReceipt({ hash: opHash })
      expect(opReceipt.status).toBe("success")

      const balanceAfter = await publicClient.getBalance({ address: recipient })
      expect(balanceAfter - balanceBefore).toBe(1n)

      // ---- Session key bounded by an on-chain call policy ---------------
      // The owner (sudo) enables the permission validator lazily inside the
      // first session UserOp; the agent reconstructs its account from the
      // serialized permission account. Nonce keys must come from the plugin
      // manager (they encode validator mode/type/identifier) - the
      // permission validator's own getNonceKey() returns 0n, which Kernel
      // reads as sudo mode and rejects the session signature.
      const sessionKey = mnemonicToAccount(
        "test test test test test test test test test test test junk",
        { addressIndex: 7 }
      )
      const sessionSigner = await toECDSASigner({ signer: sessionKey })
      const permissionValidator = await toPermissionValidator(publicClient, {
        entryPoint,
        kernelVersion: KERNEL_V3_3,
        signer: sessionSigner,
        policies: [
          toCallPolicy({
            policyVersion: CallPolicyVersion.V0_0_4,
            permissions: [{ target: recipient, valueLimit: 1n }]
          })
        ]
      })

      const sessionAccount = await createKernelAccount(publicClient, {
        plugins: { sudo: ecdsaValidator, regular: permissionValidator },
        address: account.address,
        entryPoint,
        kernelVersion: KERNEL_V3_3
      })
      const serialized = await serializePermissionAccount(sessionAccount)
      const agentAccount = await deserializePermissionAccount(
        publicClient,
        entryPoint,
        KERNEL_V3_3,
        serialized,
        sessionSigner
      )
      expect(agentAccount.address).toBe(account.address)

      const buildSessionOp = async (target: `0x${string}`) => {
        const sessionNonceKey = await agentAccount.kernelPluginManager.getNonceKey(
          account.address
        )
        const op = {
          sender: account.address,
          nonce: await publicClient.readContract({
            address: entryPoint.address,
            abi: entryPoint07Abi,
            functionName: "getNonce",
            args: [account.address, sessionNonceKey]
          }),
          callData: await agentAccount.encodeCalls([{ to: target, value: 1n, data: "0x" }]),
          callGasLimit: 300_000n,
          verificationGasLimit: 1_500_000n,
          preVerificationGas: 150_000n,
          maxFeePerGas: 2_000_000_000n,
          maxPriorityFeePerGas: 1_000_000_000n,
          signature: "0x" as Hex
        }
        op.signature = await agentAccount.signUserOperation(op as any)
        return op
      }

      // Allowed target (and only 1 wei): executes.
      const sessionBalanceBefore = await publicClient.getBalance({ address: recipient })
      const allowed = await buildSessionOp(recipient)
      const allowedHash = await walletClient.writeContract({
        address: entryPoint.address,
        abi: entryPoint07Abi,
        functionName: "handleOps",
        args: [[toPackedUserOperation(allowed as any)], walletClient.account.address]
      })
      expect((await publicClient.waitForTransactionReceipt({ hash: allowedHash })).status).toBe(
        "success"
      )
      expect((await publicClient.getBalance({ address: recipient })) - sessionBalanceBefore).toBe(1n)

      // Disallowed target: the on-chain call policy rejects it.
      const disallowed = await buildSessionOp("0x000000000000000000000000000000000000bEEF")
      await expect(
        walletClient.writeContract({
          address: entryPoint.address,
          abi: entryPoint07Abi,
          functionName: "handleOps",
          args: [[toPackedUserOperation(disallowed as any)], walletClient.account.address]
        })
      ).rejects.toThrow()

      // Revocation: the sudo owner uninstalls the permission validation.
      // After this, session-signed ops must fail at validation.
      const permissionVId = `0x02${permissionValidator.getIdentifier().slice(2)}${"00".repeat(16)}` as Hex
      const uninstallData = encodeAbiParameters(parseAbiParameters("bytes[]"), [["0x", "0x"]])
      const uninstallCall = encodeFunctionData({
        abi: [
          {
            type: "function",
            name: "uninstallValidation",
            stateMutability: "payable",
            inputs: [
              { name: "vId", type: "bytes21" },
              { name: "deinitData", type: "bytes" },
              { name: "hookDeinitData", type: "bytes" }
            ],
            outputs: []
          }
        ] as const,
        functionName: "uninstallValidation",
        args: [permissionVId, uninstallData, "0x"]
      })
      {
        const revokeOp = {
          sender: account.address,
          nonce: await publicClient.readContract({
            address: entryPoint.address,
            abi: entryPoint07Abi,
            functionName: "getNonce",
            args: [account.address, 0n]
          }),
          callData: await account.encodeCalls([{ to: account.address, data: uninstallCall }]),
          callGasLimit: 800_000n,
          verificationGasLimit: 1_500_000n,
          preVerificationGas: 200_000n,
          maxFeePerGas: 2_000_000_000n,
          maxPriorityFeePerGas: 1_000_000_000n,
          signature: "0x" as Hex
        }
        revokeOp.signature = await account.signUserOperation(revokeOp as any)
        const revokeHash = await walletClient.writeContract({
          address: entryPoint.address,
          abi: entryPoint07Abi,
          functionName: "handleOps",
          args: [[toPackedUserOperation(revokeOp as any)], walletClient.account.address]
        })
        expect(
          (await publicClient.waitForTransactionReceipt({ hash: revokeHash })).status
        ).toBe("success")
      }
      const afterRevoke = await buildSessionOp(recipient)
      await expect(
        walletClient.writeContract({
          address: entryPoint.address,
          abi: entryPoint07Abi,
          functionName: "handleOps",
          args: [[toPackedUserOperation(afterRevoke as any)], walletClient.account.address]
        })
      ).rejects.toThrow()

      // ---- ZeroDevKernelAdapter (step 1) ----------------------------------
      const kernelAdapter = new ZeroDevKernelAdapter({
        accountAddress: account.address,
        ownerAddress: owner.address,
        chainId: sepolia.id,
        getSigner: async () => owner as never,
        makePublicClient: () => publicClient,
        getFunderWalletClient: () => walletClient
      })
      expect(await kernelAdapter.predictAddress(sepolia, { admins: [] })).toBe(account.address)
      const adapterValidators = await kernelAdapter.getValidators(sepolia)
      expect(adapterValidators[0]?.kind).toBe("ecdsa")
      expect(adapterValidators[0]?.signer.toLowerCase()).toBe(owner.address.toLowerCase())

      const adapterSig = await kernelAdapter.signMessage(sepolia, "adapter spike", {
        mode: "owner"
      })
      expect(
        await publicClient.verifyMessage({
          address: account.address,
          message: "adapter spike",
          signature: adapterSig
        })
      ).toBe(true)

      const adapterRecipient = "0x000000000000000000000000000000000000cAfE" as const
      const adapterBalanceBefore = await publicClient.getBalance({ address: adapterRecipient })
      const adapterOpHash = await kernelAdapter.sendUserOperation(
        sepolia,
        { calls: [{ to: adapterRecipient, value: 1n, data: "0x" }] },
        { mode: "owner" }
      )
      const adapterReceipt = await kernelAdapter.waitForUserOperation(sepolia, adapterOpHash)
      expect(adapterReceipt.success).toBe(true)
      expect(
        (await publicClient.getBalance({ address: adapterRecipient })) - adapterBalanceBefore
      ).toBe(1n)

    },
    420_000
  )
})
