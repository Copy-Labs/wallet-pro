/**
 * Guardian recovery (wallet-side service)
 *
 * Reads the on-chain GuardianRecoveryValidator state for the active account
 * and builds the EIP-712 payloads / calldata for the guardian lifecycle
 * (propose, approve, pause, cancel, updateGuardians). Proposal submission
 * is a plain contract call anyone can broadcast with a guardian's
 * signature; execution (root rotation) is a Kernel UserOp and is proven
 * by the spike harness, pending the AccountAdapter implementation.
 */

import {
  createPublicClient,
  encodeAbiParameters,
  encodeFunctionData,
  http,
  keccak256,
  parseEventLogs,
  type Address,
  type Chain,
  type PublicClient,
  type Hex
} from "viem"

import { getRpcUrlWithCustomSupport } from "~config/alchemy"

export function getRotationValidatorAddress(): Address | null {
  const raw = import.meta.env.WXT_ROTATION_VALIDATOR_ADDRESS as string | undefined
  if (!raw || !/^0x[0-9a-fA-F]{40}$/.test(raw)) return null
  return raw as Address
}

export function getGuardianValidatorAddress(): Address | null {
  const raw = import.meta.env.WXT_GUARDIAN_VALIDATOR_ADDRESS as string | undefined
  if (!raw || !/^0x[0-9a-fA-F]{40}$/.test(raw)) return null
  return raw as Address
}

export const guardianValidatorAbi = [
  {
    type: "function",
    name: "getConfig",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [
      { name: "admin", type: "address" },
      { name: "rotationValidator", type: "address" },
      { name: "timelockDelay", type: "uint64" },
      { name: "threshold", type: "uint256" }
    ]
  },
  {
    type: "function",
    name: "getGuardians",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "address[]" }]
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
  },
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
    name: "updateGuardians",
    stateMutability: "nonpayable",
    inputs: [
      { name: "newGuardians", type: "address[]" },
      { name: "newThreshold", type: "uint256" }
    ],
    outputs: []
  }] as const

export const recoveryProposedEventAbi = {
  type: "event",
  name: "RecoveryProposed",
  inputs: [
    { name: "account", type: "address", indexed: true },
    { name: "proposalId", type: "bytes32", indexed: true },
    { name: "newOwner", type: "address", indexed: false },
    { name: "proposer", type: "address", indexed: false }
  ],
  anonymous: false
} as const

export interface GuardianProposal {
  id: Hex
  newOwner: Address
  proposer: Address
  proposedAt: bigint
  approvals: number
  paused: boolean
  pauseUsed: boolean
  cancelled: boolean
  executed: boolean
}

export interface GuardianState {
  installed: boolean
  admin?: Address
  rotationValidator?: Address
  timelockDelay?: bigint
  threshold?: bigint
  guardians: Address[]
  proposals: GuardianProposal[]
}

export function guardianDomain(validatorAddress: Address, chainId: number) {
  return {
    name: "GuardianRecovery",
    version: "1",
    chainId,
    verifyingContract: validatorAddress
  } as const
}

export function proposalIdFor(account: Address, newOwner: Address, salt: Hex): Hex {
  return keccak256(
    encodeAbiParameters(
      [
        { name: "account", type: "address" },
        { name: "newOwner", type: "address" },
        { name: "salt", type: "bytes32" }
      ],
      [account, newOwner, salt]
    )
  )
}

export function buildProposeTypedData(account: Address, newOwner: Address, salt: Hex) {
  return {
    types: {
      Proposal: [
        { name: "account", type: "address" },
        { name: "newOwner", type: "address" },
        { name: "salt", type: "bytes32" }
      ]
    },
    primaryType: "Proposal" as const,
    message: { account, newOwner, salt }
  }
}

const idTyped = (primaryType: "Approve" | "Pause" | "Cancel", account: Address, proposalId: Hex) => ({
  types: {
    [primaryType]: [
      { name: "account", type: "address" },
      { name: "proposalId", type: "bytes32" }
    ]
  },
  primaryType: primaryType as "Approve" | "Pause" | "Cancel",
  message: { account, proposalId }
})

export const buildApproveTypedData = (account: Address, proposalId: Hex) =>
  idTyped("Approve", account, proposalId)
export const buildPauseTypedData = (account: Address, proposalId: Hex) =>
  idTyped("Pause", account, proposalId)
export const buildCancelTypedData = (account: Address, proposalId: Hex) =>
  idTyped("Cancel", account, proposalId)

export function encodeProposeCall(
  account: Address,
  newOwner: Address,
  salt: Hex,
  signature: Hex
): Hex {
  return encodeFunctionData({
    abi: guardianValidatorAbi,
    functionName: "propose",
    args: [account, newOwner, salt, signature]
  })
}

export function encodeApproveCall(account: Address, proposalId: Hex, signature: Hex): Hex {
  return encodeFunctionData({
    abi: guardianValidatorAbi,
    functionName: "approve",
    args: [account, proposalId, signature]
  })
}

export function encodePauseCall(account: Address, proposalId: Hex, signature: Hex): Hex {
  return encodeFunctionData({
    abi: guardianValidatorAbi,
    functionName: "pause",
    args: [account, proposalId, signature]
  })
}

export function encodeCancelCall(account: Address, proposalId: Hex, signature: Hex): Hex {
  return encodeFunctionData({
    abi: guardianValidatorAbi,
    functionName: "cancel",
    args: [account, proposalId, signature]
  })
}

export function encodeUpdateGuardiansCall(guardians: Address[], threshold: bigint): Hex {
  return encodeFunctionData({
    abi: guardianValidatorAbi,
    functionName: "updateGuardians",
    args: [guardians, threshold]
  })
}

export async function fetchGuardianState(
  validatorAddress: Address,
  account: Address,
  chain: Chain,
  clientOverride?: PublicClient
): Promise<GuardianState> {
  const rawClient: PublicClient =
    clientOverride ??
    (createPublicClient({
      chain,
      transport: http(getRpcUrlWithCustomSupport(chain))
    }) as unknown as PublicClient)
  // Deep viem generics over a multi-function ABI are brittle here; the
  // spike-proven pattern in this repo is to read via an untyped client.
  const client = rawClient as any

  const enabled = await client.readContract({
    address: validatorAddress,
    abi: guardianValidatorAbi,
    functionName: "isEnabled",
    args: [account, "0x00000000"]
  })
  if (!enabled) return { installed: false, guardians: [], proposals: [] }

  const [config, guardians] = await Promise.all([
    client.readContract({
      address: validatorAddress,
      abi: guardianValidatorAbi,
      functionName: "getConfig",
      args: [account]
    }),
    client.readContract({
      address: validatorAddress,
      abi: guardianValidatorAbi,
      functionName: "getGuardians",
      args: [account]
    })
  ])

  const head = await client.getBlockNumber()
  const fromBlock = head > 500_000n ? head - 500_000n : 0n
  const logs = await client.getLogs({
    address: validatorAddress,
    event: recoveryProposedEventAbi,
    args: { account },
    fromBlock,
    toBlock: head
  }).catch(() => [])
  const proposed = parseEventLogs({ abi: [recoveryProposedEventAbi], logs, eventName: "RecoveryProposed" })
  const ids = [...new Set(proposed.map((e) => e.args.proposalId))].slice(-20)

  const proposals = await Promise.all(
    ids.map(async (id) => {
      const p = await client.readContract({
        address: validatorAddress,
        abi: guardianValidatorAbi,
        functionName: "proposals",
        args: [account, id]
      })
      return {
        id,
        newOwner: p[0],
        proposer: p[1],
        proposedAt: p[2],
        approvals: Number(p[3]),
        paused: p[4],
        pauseUsed: p[5],
        cancelled: p[6],
        executed: p[7]
      } satisfies GuardianProposal
    })
  )

  return {
    installed: true,
    admin: config[0],
    rotationValidator: config[1],
    timelockDelay: config[2],
    threshold: config[3],
    guardians: [...guardians],
    proposals: proposals.reverse()
  }
}
