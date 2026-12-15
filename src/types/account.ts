import type { Address, Chain } from "viem"

/**
 * Public account shape. Safe to hand to the UI: it never contains key
 * material, only the derived address.
 */
export interface WalletAccount {
  id: string
  name: string
  address: Address
  createdAt: number
  lastUsed: number
  accountType?: 'smart' | 'imported' | 'kernel'
  /** Kernel accounts only: EOA owner (sudo signer) address. The vault key
   *  for `id` is the owner's key; `address` is the Kernel account. */
  kernelOwnerAddress?: Address
  /** Kernel accounts only: chain the Kernel account is bound to. */
  kernelChainId?: number
}

/** AES-GCM payload produced by the key vault. */
export interface EncryptedKey {
  version: 2
  /** base64(iv + ciphertext) */
  ciphertext: string
}

/**
 * Background-only account record as persisted. `privateKey` is the legacy
 * plaintext field kept solely for one-time migration; new records only carry
 * `encryptedPrivateKey`.
 */
export interface StoredWalletAccount extends WalletAccount {
  encryptedPrivateKey?: EncryptedKey
  /** @deprecated legacy plaintext key, migrated on unlock */
  privateKey?: string
}

export interface AccountBalance {
  eth: string
  tokens: TokenBalance[]
}

export interface TokenBalance {
  address: Address
  symbol: string
  name: string
  balance: string
  decimals: number
  usdPrice?: number
  usdValue?: number
  priceChange24h?: number
  coinGeckoId?: string
}

export interface StoredAccounts {
  schemaVersion?: number
  accounts: StoredWalletAccount[]
  activeAccountId: string | null
}

/** Strip key material before an account crosses into UI state. */
export function toPublicAccount(account: StoredWalletAccount): WalletAccount {
  const { encryptedPrivateKey: _encrypted, privateKey: _legacy, ...publicAccount } = account
  return publicAccount
}

export interface NetworkSettings {
  selectedChainId: number
}

// Transaction types
export interface Transaction {
  hash: string
  from: Address
  to: Address
  value: string
  gasUsed?: string
  gasPrice?: string
  blockNumber: number
  timestamp: number
  status: 'success' | 'failed' | 'pending'
  chainId: number
  type: 'send' | 'receive'
}

export interface TransactionHistory {
  transactions: Transaction[]
  totalCount: number
}

export interface GasEstimate {
  gasLimit: string
  gasPrice: string
  estimatedCost: string
  estimatedCostUSD: string
}

export interface SponsorshipCheck {
  canSponsor: boolean
  reason?: string
  estimatedCostUSD: string
  sponsoringCostUSD: string
}

// NFT types
export interface NFTBalance {
  contractAddress: Address
  tokenId: string
  name?: string
  description?: string
  image?: string
  attributes?: Array<{
    trait_type: string
    value: string | number
  }>
  collection?: {
    name?: string
    floorPrice?: number
  }
  tokenType?: 'ERC721' | 'ERC1155'
  balance?: string // For ERC1155 tokens
}
