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
import { getDecryptedPrivateKey } from "~services/keyVault"
import type { WalletAccount } from "~/types/account"

import { ZeroDevKernelAdapter } from "./account/zeroDevKernelAdapter"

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
