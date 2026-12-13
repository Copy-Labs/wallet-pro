// @vitest-environment node

/**
 * Guardian recovery spike (Kernel v3)
 *
 * Proves the recovery lifecycle end-to-end on an anvil fork of Sepolia:
 *   1. A Kernel account (ECDSA sudo) installs GuardianRecoveryValidator
 *      (3 guardians, 2-of-3 threshold, 48h timelock) via a sudo UserOp.
 *   2. Guardians propose/approve a new owner with EIP-712 signatures;
 *      a guardian pause (once) and an admin cancel are exercised on
 *      side proposals and block execution.
 *   3. After the 48h timelock, an approving guardian submits a UserOp
 *      through the recovery validator whose only permitted execution
 *      rotates the root validator (changeRootValidator) to a fresh
 *      ECDSA validator instance owned by the new owner.
 *   4. The new owner drives the account; the old owner is rejected.
 *
 * Contracts live in contracts/ (Foundry). Artifacts are read from
 * contracts/out after `forge build` in contracts/.
 *
 * Opt-in: `GUARDIAN_SPIKE=1 pnpm test:spike:guardian` with SPIKE_RPC_URL set
 * to a running anvil fork of Sepolia. Skipped otherwise.
 */

import { readFileSync } from "node:fs"

import { afterAll, describe, expect, it } from "vitest"
import {
  createPublicClient,
  createWalletClient,
  encodeAbiParameters,
  encodeFunctionData,
  http,
  keccak256,
  parseAbiParameters,
  parseEther,
  toFunctionSelector,
  toHex,
  type Hex
} from "viem"
import { entryPoint07Abi, getUserOperationHash, toPackedUserOperation } from "viem/account-abstraction"
import { mnemonicToAccount } from "viem/accounts"
import { sepolia } from "viem/chains"

import { createKernelAccount } from "@zerodev/sdk"
import { getEntryPoint, KERNEL_V3_3 } from "@zerodev/sdk/constants"
import { signerToEcdsaValidator } from "@zerodev/ecdsa-validator"

const RPC = process.env.SPIKE_RPC_URL ?? ""
const MNEMONIC = "test test test test test test test test test test test junk"
const NO_HOOK = "0x0000000000000000000000000000000000000001" as const
const TIMELock = 48 * 60 * 60

const kernelViewAbi = [
  {
    type: "function",
    name: "rootValidator",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "bytes21" }]
  },
  {
    type: "function",
    name: "currentNonce",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint32" }]
  },
  {
    type: "function",
    name: "installValidations",
    stateMutability: "payable",
    inputs: [
      { name: "vIds", type: "bytes21[]" },
      {
        name: "configs",
        type: "tuple[]",
        components: [
          { name: "nonce", type: "uint32" },
          { name: "hook", type: "address" }
        ]
      },
      { name: "validationData", type: "bytes[]" },
      { name: "hookData", type: "bytes[]" }
    ],
    outputs: []
  },
  {
    type: "function",
    name: "grantAccess",
    stateMutability: "payable",
    inputs: [
      { name: "vId", type: "bytes21" },
      { name: "selector", type: "bytes4" },
      { name: "allow", type: "bool" }
    ],
    outputs: []
  },
  {
    type: "function",
    name: "changeRootValidator",
    stateMutability: "payable",
    inputs: [
      { name: "_rootValidator", type: "bytes21" },
      { name: "hook", type: "address" },
      { name: "validatorData", type: "bytes" },
      { name: "hookData", type: "bytes" }
    ],
    outputs: []
  }
] as const

const guardianAbi = [
  {
    type: "function",
    name: "propose",
    stateMutability: "nonpayable",
    inputs: [
      { name: "account", type: "address" },
      { name: "newOwner", type: "address" },
      { name: "salt", type: "bytes32" },
      { name: "signature", type: "bytes" }
    ],
    outputs: [{ name: "proposalId", type: "bytes32" }]
  },
  {
    type: "function",
    name: "approve",
    stateMutability: "nonpayable",
    inputs: [
      { name: "account", type: "address" },
      { name: "proposalId", type: "bytes32" },
      { name: "signature", type: "bytes" }
    ],
    outputs: []
  },
  {
    type: "function",
    name: "pause",
    stateMutability: "nonpayable",
    inputs: [
      { name: "account", type: "address" },
      { name: "proposalId", type: "bytes32" },
      { name: "signature", type: "bytes" }
    ],
    outputs: []
  },
  {
    type: "function",
    name: "cancel",
    stateMutability: "nonpayable",
    inputs: [
      { name: "account", type: "address" },
      { name: "proposalId", type: "bytes32" },
      { name: "signature", type: "bytes" }
    ],
    outputs: []
  },
  {
    type: "function",
    name: "isEnabled",
    stateMutability: "view",
    inputs: [
      { name: "account", type: "address" },
      { name: "selector", type: "bytes4" }
    ],
    outputs: [{ name: "", type: "bool" }]
  },
  {
    type: "function",
    name: "proposals",
    stateMutability: "view",
    inputs: [
      { name: "account", type: "address" },
      { name: "proposalId", type: "bytes32" }
    ],
    outputs: [
      { name: "newOwner", type: "address" },
      { name: "proposer", type: "address" },
      { name: "proposedAt", type: "uint64" },
      { name: "approvals", type: "uint32" },
      { name: "paused", type: "bool" },
      { name: "pauseUsed", type: "bool" },
      { name: "cancelled", type: "bool" },
      { name: "executed", type: "bool" }
    ]
  }
] as const

const cloneAbi = [
  {
    type: "function",
    name: "ecdsaValidatorStorageOwner",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "address" }]
  }
] as const

function loadArtifact(path: string): { abi: any; bytecode: Hex } {
  const json = JSON.parse(readFileSync(path, "utf8"))
  const object = String(json.bytecode.object)
  return { abi: json.abi, bytecode: (object.startsWith("0x") ? object : `0x${object}`) as Hex }
}

let snapshotId: string | undefined

afterAll(async () => {
  if (snapshotId) {
    try {
      const client = createPublicClient({
        chain: sepolia,
        transport: http(RPC, { timeout: 30_000 })
      }) as any
      await client.request({ method: "anvil_revert", params: [snapshotId] })
    } catch {
      // best effort
    }
  }
})

describe.skipIf(process.env.GUARDIAN_SPIKE !== "1" || !RPC)("guardian recovery spike", () => {
  it(
    "propose/approve/pause/cancel/timelock/execute rotates the root validator",
    async () => {
      const publicClient = createPublicClient({
        chain: sepolia,
        transport: http(RPC, { timeout: 120_000 })
      }) as any
      try {
        snapshotId = await publicClient.request({ method: "anvil_snapshot" })
      } catch {
        snapshotId = undefined
      }
      const walletClient = createWalletClient({
        account: mnemonicToAccount(MNEMONIC),
        chain: sepolia,
        transport: http(RPC, { timeout: 120_000 })
      }) as any

      const entryPoint = getEntryPoint("0.7")
      const oldOwner = mnemonicToAccount(MNEMONIC, { addressIndex: 5 })
      const newOwner = mnemonicToAccount(MNEMONIC, { addressIndex: 11 })
      const otherOwner = mnemonicToAccount(MNEMONIC, { addressIndex: 12 })
      const guardians = [7, 8, 9].map((i) => mnemonicToAccount(MNEMONIC, { addressIndex: i }))

      const ecdsaValidator = await signerToEcdsaValidator(publicClient, {
        signer: oldOwner,
        entryPoint,
        kernelVersion: KERNEL_V3_3
      })
      const account = await createKernelAccount(publicClient, {
        plugins: { sudo: ecdsaValidator },
        entryPoint,
        kernelVersion: KERNEL_V3_3
      })

      const { factory, factoryData } = await account.getFactoryArgs()
      const deployHash = await walletClient.sendTransaction({ to: factory!, data: factoryData })
      const deployReceipt = await publicClient.waitForTransactionReceipt({ hash: deployHash })
      expect(deployReceipt.status).toBe("success")
      expect((await publicClient.getCode({ address: account.address }))?.length).toBeGreaterThan(2)
      const fundHash = await walletClient.sendTransaction({
        to: account.address,
        value: parseEther("2")
      })
      const fundReceipt = await publicClient.waitForTransactionReceipt({ hash: fundHash })
      expect(fundReceipt.status).toBe("success")

      // ---- Deploy recovery contracts -------------------------------------
      const guardianArtifact = loadArtifact(
        "contracts/out/GuardianRecoveryValidator.sol/GuardianRecoveryValidator.json"
      )
      const cloneArtifact = loadArtifact("contracts/out/ECDSAValidator.sol/ECDSAValidator.json")
      const guardianDeployHash = await walletClient.deployContract({
        abi: guardianArtifact.abi,
        bytecode: guardianArtifact.bytecode
      })
      const guardianReceipt = await publicClient.waitForTransactionReceipt({
        hash: guardianDeployHash
      })
      expect(guardianReceipt.status).toBe("success")
      const guardianAddress = guardianReceipt.contractAddress as `0x${string}`
      const rotationDeployHash = await walletClient.deployContract({
        abi: cloneArtifact.abi,
        bytecode: cloneArtifact.bytecode
      })
      const rotationReceipt = await publicClient.waitForTransactionReceipt({
        hash: rotationDeployHash
      })
      expect(rotationReceipt.status).toBe("success")
      const rotationValidatorAddress = rotationReceipt.contractAddress as `0x${string}`
      const guardianVId = `0x01${guardianAddress.slice(2)}` as Hex
      const newRootVId = `0x01${rotationValidatorAddress.slice(2)}` as Hex // VALIDATION_TYPE_VALIDATOR

      const guardianDomain = {
        name: "GuardianRecovery",
        version: "1",
        chainId: 11155111,
        verifyingContract: guardianAddress
      } as const

      // ---- Install recovery validator via sudo UserOp ----------------------
      const enableData = encodeAbiParameters(
        parseAbiParameters("address admin,address rotationValidator,uint64 delay,uint256 threshold,address[] guardians"),
        [oldOwner.address, rotationValidatorAddress, BigInt(TIMELock), 2n, guardians.map((g) => g.address)]
      )
      const installNonce = await publicClient.readContract({
        address: account.address,
        abi: kernelViewAbi,
        functionName: "currentNonce"
      })
      const installCall = encodeFunctionData({
        abi: kernelViewAbi,
        functionName: "installValidations",
        args: [[guardianVId], [{ nonce: installNonce, hook: NO_HOOK }], [enableData], ["0x"]]
      })
      const grantCalls = [
        toFunctionSelector("executeUserOp((address,uint256,bytes,bytes,bytes,uint256,bytes,bytes,bytes),bytes32)"),
        toFunctionSelector("execute(bytes32,bytes)"),
        toFunctionSelector("changeRootValidator(bytes21,address,bytes,bytes)")
      ].map((selector) =>
        encodeFunctionData({
          abi: kernelViewAbi,
          functionName: "grantAccess",
          args: [guardianVId, selector, true]
        })
      )

      let lastReceipt: any
      const submitOp = async (op: any) => {
        op.signature = await op.signer(op)
        const packed = toPackedUserOperation(op)
        const hash = await walletClient.writeContract({
          gas: 5_000_000n,
          address: entryPoint.address,
          abi: entryPoint07Abi,
          functionName: "handleOps",
          args: [[packed], walletClient.account.address]
        })
        const receipt = await publicClient.waitForTransactionReceipt({ hash })
        lastReceipt = receipt
        expect(receipt.status).toBe("success")
      }
      const baseOp = async (callData: Hex, nonceKey: bigint) => ({
        sender: account.address,
        nonce: await publicClient.readContract({
          address: entryPoint.address,
          abi: entryPoint07Abi,
          functionName: "getNonce",
          args: [account.address, nonceKey]
        }),
        callData,
        callGasLimit: 2_000_000n,
        verificationGasLimit: 1_500_000n,
        preVerificationGas: 200_000n,
        maxFeePerGas: 2_000_000_000n,
        maxPriorityFeePerGas: 1_000_000_000n,
        signature: "0x" as Hex
      })

      const readEnabled = () =>
        publicClient.readContract({
          address: guardianAddress,
          abi: guardianAbi,
          functionName: "isEnabled",
          args: [account.address, "0x00000000"]
        })
      // Retry install/grants a few times: on rate-limited fork RPCs an op
      // execution can fail on transient state-fetch errors while the
      // surrounding transaction still succeeds (EntryPoint catches op
      // execution failures). Each attempt reads fresh nonces and stops as
      // soon as the validator is installed and the selector is granted.
      const readGranted = () =>
        publicClient.readContract({
          address: account.address,
          abi: [
            {
              type: "function",
              name: "isAllowedSelector",
              stateMutability: "view",
              inputs: [
                { name: "vId", type: "bytes21" },
                { name: "selector", type: "bytes4" }
              ],
              outputs: [{ name: "", type: "bool" }]
            }
          ] as const,
          functionName: "isAllowedSelector",
          args: [guardianVId, toFunctionSelector("changeRootValidator(bytes21,address,bytes,bytes)")]
        })
      const submitSingle = async (data: Hex) => {
        const op: any = await baseOp(
          await account.encodeCalls([{ to: account.address, data }]),
          0n
        )
        op.signer = (o: any) => account.signUserOperation(o)
        await submitOp(op)
      }
      let enabled = await readEnabled()
      let granted = false
      for (let attempt = 0; attempt < 3 && !(enabled && granted); attempt++) {
        if (!enabled) {
          const freshNonce = await publicClient.readContract({
            address: account.address,
            abi: kernelViewAbi,
            functionName: "currentNonce"
          })
          const freshInstallCall =
            freshNonce === installNonce
              ? installCall
              : encodeFunctionData({
                  abi: kernelViewAbi,
                  functionName: "installValidations",
                  args: [[guardianVId], [{ nonce: freshNonce, hook: NO_HOOK }], [enableData], ["0x"]]
                })
          await submitSingle(freshInstallCall)
          enabled = await readEnabled()
        }
        if (enabled && !granted) {
          for (const data of grantCalls) {
            await submitSingle(data)
          }
          granted = await readGranted()
        }
      }
      if (!enabled) {
        // Diagnostics for CI-only failures: dump Kernel validation config for
        // the guardian ValidationId and the validator's stored config.
        try {
          const vc = await publicClient.readContract({
            address: account.address,
            abi: [
              {
                type: "function",
                name: "validationConfig",
                stateMutability: "view",
                inputs: [{ name: "vId", type: "bytes21" }],
                outputs: [
                  { name: "nonce", type: "uint32" },
                  { name: "hook", type: "address" }
                ]
              }
            ] as const,
            functionName: "validationConfig",
            args: [guardianVId]
          })
          process.stderr.write(
            `[guardian-diag] validationConfig=${JSON.stringify(vc)} guardianVId=${guardianVId} guardian=${guardianAddress} rotation=${rotationValidatorAddress} lastGasUsed=${String(lastReceipt?.gasUsed)} lastStatus=${String(lastReceipt?.status)}\n`
          )
          try {
            const logs = await publicClient.getLogs({
              address: entryPoint.address,
              fromBlock: lastReceipt.blockNumber,
              toBlock: lastReceipt.blockNumber
            })
            for (const log of logs) {
              process.stderr.write(
                `[guardian-diag] log topics=${JSON.stringify(log.topics)} data=${String(log.data).slice(0, 200)}\n`
              )
            }
          } catch (e) {
            process.stderr.write(`[guardian-diag] getLogs failed ${String(e).slice(0, 200)}\n`)
          }
        } catch (e) {
          process.stderr.write(`[guardian-diag] validationConfig read failed ${String(e).slice(0, 200)}\n`)
        }
      }
      expect(enabled).toBe(true)

      // ---- Guardian wrappers ------------------------------------------------
      const makeGuardianWrapper = (proposalId: Hex) => ({
        address: guardianAddress,
        validatorType: "SECONDARY",
        supportedKernelVersions: KERNEL_V3_3,
        getIdentifier: () => guardianAddress,
        getEnableData: async () => enableData,
        getNonceKey: async () => 0n,
        isEnabled: async (acct: string) =>
          publicClient.readContract({
            address: guardianAddress,
            abi: guardianAbi,
            functionName: "isEnabled",
            args: [acct, "0x00000000"]
          }),
        getStubSignature: async () => ("0x" + "00".repeat(65)) as Hex,
        signUserOperation: async (userOp: any) => {
          const hash = getUserOperationHash({
            userOperation: { ...userOp, signature: "0x" },
            entryPointAddress: entryPoint.address,
            entryPointVersion: "0.7",
            chainId: 11155111
          })
          const sig = await guardians[0].signMessage({ message: { raw: hash } })
          return encodeAbiParameters(parseAbiParameters("address signer,uint256 proposalId,bytes sig"), [
            guardians[0].address,
            BigInt(proposalId),
            sig
          ])
        }
      })

      const buildGuardianOp = async (proposalId: Hex, targetOwner: `0x${string}`) => {
        const wrapper = makeGuardianWrapper(proposalId)
        const agent = await createKernelAccount(publicClient, {
          plugins: { sudo: ecdsaValidator, regular: wrapper as any },
          address: account.address,
          entryPoint,
          kernelVersion: KERNEL_V3_3
        })
        const rotationCall = encodeFunctionData({
          abi: kernelViewAbi,
          functionName: "changeRootValidator",
          args: [newRootVId, NO_HOOK, `0x${targetOwner.slice(2)}` as Hex, "0x"]
        })
        const callData = await agent.encodeCalls([
          { to: account.address, value: 0n, data: rotationCall }
        ])
        const nonceKey = await agent.kernelPluginManager.getNonceKey(account.address)
        const op: any = await baseOp(callData, nonceKey)
        op.signer = (o: any) => agent.signUserOperation(o)
        return op
      }
      const tryGuardianOp = async (op: any) => {
        op.signature = await op.signer(op)
        return walletClient.writeContract({
          address: entryPoint.address,
          abi: entryPoint07Abi,
          functionName: "handleOps",
          args: [[toPackedUserOperation(op)], walletClient.account.address]
        })
      }

      const proposalIdFor = (owner: `0x${string}`, salt: Hex) =>
        keccak256(
          encodeAbiParameters(parseAbiParameters("address account,address newOwner,bytes32 salt"), [
            account.address,
            owner,
            salt
          ])
        )

      const propose = async (signer: any, owner: `0x${string}`, salt: Hex) => {
        const sig = await signer.signTypedData({
          domain: guardianDomain,
          types: { Proposal: [{ name: "account", type: "address" }, { name: "newOwner", type: "address" }, { name: "salt", type: "bytes32" }] },
          primaryType: "Proposal",
          message: { account: account.address, newOwner: owner, salt }
        })
        const hash = await walletClient.writeContract({
          address: guardianAddress,
          abi: guardianAbi,
          functionName: "propose",
          args: [account.address, owner, salt, sig]
        })
        await publicClient.waitForTransactionReceipt({ hash })
        return proposalIdFor(owner, salt)
      }
      const approve = async (signer: any, proposalId: Hex) => {
        const sig = await signer.signTypedData({
          domain: guardianDomain,
          types: { Approve: [{ name: "account", type: "address" }, { name: "proposalId", type: "bytes32" }] },
          primaryType: "Approve",
          message: { account: account.address, proposalId }
        })
        const hash = await walletClient.writeContract({
          address: guardianAddress,
          abi: guardianAbi,
          functionName: "approve",
          args: [account.address, proposalId, sig]
        })
        await publicClient.waitForTransactionReceipt({ hash })
      }

      // Main proposal: g1+g2 approve newOwner
      const salt1 = keccak256(toHex("guardian-spike-main")) as Hex
      const mainId = await propose(guardians[0], newOwner.address, salt1)
      await approve(guardians[1], mainId)
      // Side proposal A: paused by g3
      const salt2 = keccak256(toHex("guardian-spike-paused")) as Hex
      const pausedId = await propose(guardians[0], otherOwner.address, salt2)
      await approve(guardians[1], pausedId)
      {
        const sig = await guardians[2].signTypedData({
          domain: guardianDomain,
          types: { Pause: [{ name: "account", type: "address" }, { name: "proposalId", type: "bytes32" }] },
          primaryType: "Pause",
          message: { account: account.address, proposalId: pausedId }
        })
        const hash = await walletClient.writeContract({
          address: guardianAddress,
          abi: guardianAbi,
          functionName: "pause",
          args: [account.address, pausedId, sig]
        })
        await publicClient.waitForTransactionReceipt({ hash })
      }
      // Side proposal B: cancelled by admin
      const salt3 = keccak256(toHex("guardian-spike-cancelled")) as Hex
      const cancelledId = await propose(guardians[0], otherOwner.address, salt3)
      {
        const sig = await oldOwner.signTypedData({
          domain: guardianDomain,
          types: { Cancel: [{ name: "account", type: "address" }, { name: "proposalId", type: "bytes32" }] },
          primaryType: "Cancel",
          message: { account: account.address, proposalId: cancelledId }
        })
        const hash = await walletClient.writeContract({
          address: guardianAddress,
          abi: guardianAbi,
          functionName: "cancel",
          args: [account.address, cancelledId, sig]
        })
        await publicClient.waitForTransactionReceipt({ hash })
      }

      // Before timelock: main proposal execution must fail
      await expect(tryGuardianOp(await buildGuardianOp(mainId, newOwner.address))).rejects.toThrow()

      // Warp past 48h
      await publicClient.request({ method: "evm_increaseTime", params: [TIMELock + 1] })
      await publicClient.request({ method: "evm_mine" })

      // Paused/cancelled proposals still fail after timelock
      await expect(tryGuardianOp(await buildGuardianOp(pausedId, otherOwner.address))).rejects.toThrow()
      await expect(tryGuardianOp(await buildGuardianOp(cancelledId, otherOwner.address))).rejects.toThrow()

      // Execute main proposal
      const execOp: any = await buildGuardianOp(mainId, newOwner.address)
      execOp.signature = await execOp.signer(execOp)
      const execHash = await walletClient.writeContract({
        address: entryPoint.address,
        abi: entryPoint07Abi,
        functionName: "handleOps",
        args: [[toPackedUserOperation(execOp)], walletClient.account.address]
      })
      expect((await publicClient.waitForTransactionReceipt({ hash: execHash })).status).toBe("success")

      const rotatedRoot = await publicClient.readContract({
        address: account.address,
        abi: kernelViewAbi,
        functionName: "rootValidator"
      })
      expect(rotatedRoot.toLowerCase()).toBe(newRootVId.toLowerCase())
      expect(
        await publicClient.readContract({
          address: rotationValidatorAddress,
          abi: cloneAbi,
          functionName: "ecdsaValidatorStorageOwner",
          args: [account.address]
        })
      ).toBe(newOwner.address)

      // New owner drives the account (sudo = rotation validator instance)
      const makeCloneSudoWrapper = (signer: any) => ({
        address: rotationValidatorAddress,
        validatorType: "SUDO",
        supportedKernelVersions: KERNEL_V3_3,
        getIdentifier: () => rotationValidatorAddress,
        getEnableData: async () => `0x${signer.address.slice(2)}` as Hex,
        getNonceKey: async () => 0n,
        isEnabled: async () => true,
        getStubSignature: async () => signer.signMessage({ message: { raw: keccak256(toHex("stub")) } }),
        signUserOperation: async (userOp: any) => {
          const hash = getUserOperationHash({
            userOperation: { ...userOp, signature: "0x" },
            entryPointAddress: entryPoint.address,
            entryPointVersion: "0.7",
            chainId: 11155111
          })
          return signer.signMessage({ message: { raw: hash } })
        }
      })
      const recipient = "0x000000000000000000000000000000000000dEaD" as const
      const buildSudoOp = async (signer: any) => {
        const wrapper = makeCloneSudoWrapper(signer)
        const acct = await createKernelAccount(publicClient, {
          plugins: { sudo: wrapper as any },
          address: account.address,
          entryPoint,
          kernelVersion: KERNEL_V3_3
        })
        const nonceKey = await acct.kernelPluginManager.getNonceKey(account.address)
        const op: any = await baseOp(
          await acct.encodeCalls([{ to: recipient, value: 1n, data: "0x" }]),
          nonceKey
        )
        op.signer = (o: any) => acct.signUserOperation(o)
        return op
      }

      const balanceBefore = await publicClient.getBalance({ address: recipient })
      await submitOp(await buildSudoOp(newOwner))
      expect((await publicClient.getBalance({ address: recipient })) - balanceBefore).toBe(1n)

      // Old owner is revoked
      await expect(tryGuardianOp(await buildSudoOp(oldOwner))).rejects.toThrow()

      // Guardian-set rotation by the new owner (account-context call):
      // replace guardians with a single new guardian (threshold 1).
      const newGuardian = mnemonicToAccount(MNEMONIC, { addressIndex: 13 })
      {
        const wrapper = makeCloneSudoWrapper(newOwner)
        const acct = await createKernelAccount(publicClient, {
          plugins: { sudo: wrapper as any },
          address: account.address,
          entryPoint,
          kernelVersion: KERNEL_V3_3
        })
        const updateCall = encodeFunctionData({
          abi: [
            {
              type: "function",
              name: "updateGuardians",
              stateMutability: "nonpayable",
              inputs: [
                { name: "newGuardians", type: "address[]" },
                { name: "newThreshold", type: "uint256" }
              ],
              outputs: []
            }
          ] as const,
          functionName: "updateGuardians",
          args: [[newGuardian.address], 1n]
        })
        const nonceKey = await acct.kernelPluginManager.getNonceKey(account.address)
        const op: any = await baseOp(
          await acct.encodeCalls([{ to: guardianAddress, data: updateCall }]),
          nonceKey
        )
        op.signer = (o: any) => acct.signUserOperation(o)
        await submitOp(op)
      }
      // Removed guardian can no longer propose; the new guardian can.
      const saltAfter = keccak256(toHex("guardian-after-rotation")) as Hex
      await expect(
        propose(guardians[0], otherOwner.address, saltAfter)
      ).rejects.toThrow()
      const rotatedId = await propose(newGuardian, otherOwner.address, saltAfter)
      const rotatedProposal: any = await publicClient.readContract({
        address: guardianAddress,
        abi: guardianAbi,
        functionName: "proposals",
        args: [account.address, rotatedId]
      })
      expect(rotatedProposal[3]).toBe(1)
    },
    900_000
  )
})
