/**
 * Account Inspector
 *
 * Read-only view of an account's on-chain state, including EIP-7702
 * delegation (an EOA whose code is the designator `0xef0100 || address`).
 */

import {
  createPublicClient,
  formatEther,
  http,
  type Address,
  type Chain,
  type Hex
} from "viem"

import { getRpcUrlWithCustomSupport } from "~config/alchemy"
import type { TransactionLog } from "~services/transactionLogger"

export const EIP7702_DESIGNATOR_PREFIX = "0xef0100"

export interface DelegationInfo {
  delegated: boolean
  delegate?: Address
  /** True when the code is exactly the 23-byte designator. */
  isDesignator: boolean
}

/**
 * Parse account code:
 * - `0x` -> plain EOA, no delegation
 * - `0xef0100 || <20-byte address>` -> EIP-7702 delegated EOA
 * - anything else -> regular contract (or malformed designator)
 */
export function parseDelegationCode(code: Hex | undefined | null): DelegationInfo {
  if (!code || code === "0x") return { delegated: false, isDesignator: false }

  const normalized = code.toLowerCase()
  const isDesignator = normalized.startsWith(EIP7702_DESIGNATOR_PREFIX)
  if (!isDesignator) return { delegated: false, isDesignator: false }

  // 0x + 3-byte magic + 20-byte address = 48 hex chars
  if (normalized.length < 48) return { delegated: false, isDesignator: false }

  return {
    delegated: true,
    delegate: `0x${normalized.slice(8, 48)}` as Address,
    isDesignator: normalized.length === 48
  }
}

export interface AccountInspection {
  address: Address
  chainId: number
  chainName: string
  balanceWei: bigint
  balance: string
  nonce: number
  codeSize: number
  code: Hex
  delegation: DelegationInfo
}

export async function inspectAccount(address: Address, chain: Chain): Promise<AccountInspection> {
  const client = createPublicClient({
    chain,
    transport: http(getRpcUrlWithCustomSupport(chain))
  })

  const [balanceWei, nonce, code] = await Promise.all([
    client.getBalance({ address }),
    client.getTransactionCount({ address }),
    client.getCode({ address })
  ])

  const safeCode = (code ?? "0x") as Hex

  return {
    address,
    chainId: chain.id,
    chainName: chain.name,
    balanceWei,
    balance: formatEther(balanceWei),
    nonce,
    codeSize: Math.max(0, (safeCode.length - 2) / 2),
    code: safeCode,
    delegation: parseDelegationCode(safeCode)
  }
}

export interface OperationSummary {
  id: string
  status: "pending" | "success" | "failed"
  userOpHash?: string
  txHash?: string
  from: string
  to?: string
  value: string
  gasUsed?: string
  sponsored: boolean
  isUserOp: boolean
  timestamp: number
  error?: string
}

/**
 * Recent smart-account operations for one chain, newest first.
 * Prepared-call ids stand in for the hash until an on-chain hash exists.
 */
export function summarizeOperations(
  logs: TransactionLog[],
  chainId: number,
  limit = 20
): OperationSummary[] {
  return logs
    .filter((log) => log.chainId === chainId)
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, limit)
    .map((log, index) => ({
      id: String(log.id ?? log.userOpHash ?? log.hash ?? index),
      status: log.status,
      userOpHash: log.userOpHash,
      txHash: log.onChainTxHash ?? log.hash,
      from: log.from,
      to: log.to,
      value: log.value,
      gasUsed: log.gasUsed,
      sponsored: Boolean(log.gasSponsorship),
      isUserOp: Boolean(log.isUserOpExecution || log.userOpHash),
      timestamp: log.timestamp,
      error: log.errorMessage
    }))
}
