/**
 * Kernel account wiring for the wallet.
 *
 * A Kernel account record stores the Kernel (counterfactual) address as
 * the public `address`, while the vault key for the same account id is
 * the *owner* EOA key. Signing/sending for such accounts routes through
 * ZeroDevKernelAdapter; everything else in the wallet (approvals,
 * storage, switching) treats them as ordinary accounts.
 */

import {
  createPublicClient,
  createWalletClient,
  http,
  type Address,
  type Chain,
  type LocalAccount
} from "viem"
import { privateKeyToAccount } from "viem/accounts"

import { getRpcUrlWithCustomSupport } from "~/config/alchemy"
import {
  getGuardianValidatorAddress,
  getRotationValidatorAddress
} from "~services/guardianRecovery"
import { getDecryptedPrivateKey } from "~services/keyVault"
import { loadRegisteredPasskey } from "~services/passkeyRegistration"
import type { WalletAccount } from "~/types/account"
import { WalletStorage } from "~utils/storageArea"

import {
  ZeroDevKernelAdapter,
  type SessionStore,
  type StoredSessionRecord
} from "./account/zeroDevKernelAdapter"

export function isKernelAccount(
  account: Pick<WalletAccount, "accountType" | "kernelOwnerAddress"> | null | undefined
): boolean {
  return Boolean(account && account.accountType === "kernel" && account.kernelOwnerAddress)
}

/**
 * Build the adapter for a Kernel wallet account on the given chain.
 * The owner EOA funds UserOps directly (EntryPoint submission) until a
 * bundler/paymaster submitter is injected.
 */
export function buildKernelAdapter(account: WalletAccount, chain: Chain): ZeroDevKernelAdapter {
  if (!isKernelAccount(account) || !account.kernelOwnerAddress) {
    throw new Error("Account is not a Kernel account")
  }
  const ownerAddress = account.kernelOwnerAddress
  const getSigner = async (): Promise<LocalAccount> =>
    privateKeyToAccount(await getDecryptedPrivateKey(account.id))

  return new ZeroDevKernelAdapter({
    accountAddress: account.address,
    ownerAddress,
    chainId: chain.id,
    guardianValidatorAddress: getGuardianValidatorAddress() ?? undefined,
    rotationValidatorAddress: getRotationValidatorAddress() ?? undefined,
    sessionStore: kernelSessionStore(account.address),
    getRegisteredPasskey: loadRegisteredPasskey,
    getSigner,
    makePublicClient: (c) =>
      createPublicClient({
        chain: c,
        transport: http(getRpcUrlWithCustomSupport(c))
      }) as never,
    getFunderWalletClient: async (c) =>
      createWalletClient({
        account: await getSigner(),
        chain: c,
        transport: http(getRpcUrlWithCustomSupport(c))
      }) as never
  })
}

export type { Address }

// ---- session-key store (WalletStorage, per account) ---------------------------

interface StoredSessionJson extends Omit<StoredSessionRecord, "policy"> {
  policy: Omit<StoredSessionRecord["policy"], "spendingLimit"> & { spendingLimit: string }
}

function sessionsKey(accountAddress: Address): string {
  return `kernel_sessions:${accountAddress.toLowerCase()}`
}

async function loadSessionRecords(accountAddress: Address): Promise<StoredSessionRecord[]> {
  const raw = await new WalletStorage("local").get<StoredSessionJson[]>(
    sessionsKey(accountAddress)
  )
  return (raw ?? []).map((r) => ({
    ...r,
    policy: { ...r.policy, spendingLimit: BigInt(r.policy.spendingLimit) }
  }))
}

async function saveSessionRecords(
  accountAddress: Address,
  records: StoredSessionRecord[]
): Promise<void> {
  const json: StoredSessionJson[] = records.map((r) => ({
    ...r,
    policy: { ...r.policy, spendingLimit: r.policy.spendingLimit.toString() }
  }))
  await new WalletStorage("local").set(sessionsKey(accountAddress), json)
}

export function kernelSessionStore(accountAddress: Address): SessionStore {
  return {
    async save(record) {
      const records = await loadSessionRecords(accountAddress)
      records.push(record)
      await saveSessionRecords(accountAddress, records)
    },
    async list() {
      return loadSessionRecords(accountAddress)
    },
    async update(_addr, id, patch) {
      const records = await loadSessionRecords(accountAddress)
      const next = records.map((r) =>
        r.id.toLowerCase() === id.toLowerCase() ? { ...r, ...patch } : r
      )
      await saveSessionRecords(accountAddress, next)
    }
  }
}
