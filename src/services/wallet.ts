import { logger } from "~utils/logger"
import "~utils/bufferPolyfill"
import { LocalAccountSigner } from "@aa-sdk/core";
import { createSmartWalletClient } from "@account-kit/wallet-client"
import {
  alchemy, defineAlchemyChain,
  arbitrum as akArbitrum,
  arbitrumGoerli as akArbitrumGoerli,
  arbitrumNova as akarbitrumNova,
  arbitrumSepolia as akArbitrumSepolia,
  base as akBase,
  baseSepolia as akBaseSepolia,
  baseGoerli as akBaseGoerli,
  beraChainBartio as akBeraChainBartio,
  bobaMainnet as akBobaMainnet,
  bobaSepolia as akbobaSepolia,
  celoAlfajores as akCeloAlfajores,
  celoMainnet as akCeloMainnet,
  fraxtal as akFraxtal,
  fraxtalSepolia as akFraxtalSepolia,
  goerli as akGoerli,
  gensynTestnet as akGensysTestnet,
  inkMainnet as akInkMainnet,
  inkSepolia as akInkSepolia,
  mainnet as akMainnet,
  mekong as akMekong,
  monadTestnet as akMonadTestnet,
  optimism as akOptimism,
  optimismSepolia as akOptimismSepolia,
  optimismGoerli as akOptimismGoerli,
  opbnbMainnet as akOpbnbMainnet,
  opbnbTestnet as akOpbnbTestnet,
  openlootSepolia as akOpenlootSepolia,
  polygon as akPolygon,
  polygonAmoy as akPolygonAmoy,
  polygonMumbai as akPolygonMumbai,
  riseTestnet as akRiseTestnet,
  sepolia as akSepolia,
  shape as akShape,
  shapeSepolia as akShapeSepolia,
  soneiumMainnet as akSoneiumMainnet,
  soneiumMinato as akSoneiumMinato,
  storyAeneid as akStoryAeneid,
  storyMainnet as akStoryMainnet,
  teaSepolia as akTeaSepolia,
  unichainMainnet as akUnichainMainnet,
  unichainSepolia as akUnichainSepolia,
  worldChain as akWorldChain,
  worldChainSepolia as akWorldChainSepolia,
  zora as akZora,
  zoraSepolia as akZoraSepolia,
} from "@account-kit/infra"
import { createPublicClient, http } from "viem"
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts"
import type { Chain, Address, Hex } from "viem"
import { toPublicAccount, type StoredWalletAccount, type WalletAccount } from "~/types/account"
import { getSelectedNetwork, getStoredAccounts, saveAccounts, setActiveAccountId } from "~/utils/storage"
import {ALCHEMY_API_KEY, RPC_PROXY_URL, getAlchemyRpcUrl, getRpcUrlWithCustomSupport} from "~/config/alchemy"
import { getGasManagerConfig, isGasSponsorshipEnabled } from "~/config/gasManager"
import { encryptPrivateKey, getDecryptedPrivateKey } from "./keyVault"
import { isWalletInitialized, isWalletLocked } from "./security"
import { defaultChain, getChainById } from "~/config/chains"
import { ZeroDevKernelAdapter } from "~/services/account/zeroDevKernelAdapter"

// Map viem chain IDs to Account Kit chains (only chains available in @account-kit/infra)
const ACCOUNT_KIT_CHAIN_MAP: Record<number, any> = {
  [akSepolia.id]: akSepolia,
  [akMainnet.id]: akMainnet,
  [akPolygon.id]: akPolygon,
  [akOptimism.id]: akOptimism,
  [akArbitrum.id]: akArbitrum,
  [akArbitrumSepolia.id]: akArbitrumSepolia,
  [akArbitrumGoerli.id]: akArbitrumGoerli,
  [akarbitrumNova.id]: akarbitrumNova,
  [akBase.id]: akBase,
  [akBaseSepolia.id]: akBaseSepolia,
  [akBaseGoerli.id]: akBaseGoerli,
  [akBeraChainBartio.id]: akBeraChainBartio,
  [akPolygonAmoy.id]: akPolygonAmoy,
  [akOptimismSepolia.id]: akOptimismSepolia,
  [akInkMainnet.id]: akInkMainnet,
  [akInkSepolia.id]: akInkSepolia,
  [akSoneiumMainnet.id]: akSoneiumMainnet,
  [akSoneiumMinato.id]: akSoneiumMinato,
  [akBobaMainnet.id]: akBobaMainnet,
  [akbobaSepolia.id]: akbobaSepolia,
  [akCeloAlfajores.id]: akCeloAlfajores,
  [akCeloMainnet.id]: akCeloMainnet,
  [akFraxtal.id]: akFraxtal,
  [akFraxtalSepolia.id]: akFraxtalSepolia,
  [akGoerli.id]: akGoerli,
  [akGensysTestnet.id]: akGensysTestnet,
  [akMekong.id]: akMekong,
  [akMonadTestnet.id]: akMonadTestnet,
  [akOptimismGoerli.id]: akOptimismGoerli,
  [akOpbnbMainnet.id]: akOpbnbMainnet,
  [akOpbnbTestnet.id]: akOpbnbTestnet,
  [akOpenlootSepolia.id]: akOpenlootSepolia,
  [akPolygonMumbai.id]: akPolygonMumbai,
  [akRiseTestnet.id]: akRiseTestnet,
  [akShape.id]: akShape,
  [akShapeSepolia.id]: akShapeSepolia,
  [akStoryAeneid.id]: akStoryAeneid,
  [akStoryMainnet.id]: akStoryMainnet,
  [akTeaSepolia.id]: akTeaSepolia,
  [akUnichainMainnet.id]: akUnichainMainnet,
  [akUnichainSepolia.id]: akUnichainSepolia,
  [akWorldChain.id]: akWorldChain,
  [akWorldChainSepolia.id]: akWorldChainSepolia,
  [akZora.id]: akZora,
  [akZoraSepolia.id]: akZoraSepolia,
}

/**
 * Get Account Kit compatible chain for chain ID
 * Only returns chains that actually support Alchemy AA
 * Throws error for unsupported chains (they should use regular RPC fallback)
 */
function getAccountKitChain(chainId: number) {
  // Use pre-configured chain if available (guaranteed to work with AA)
  if (ACCOUNT_KIT_CHAIN_MAP[chainId]) {
    return ACCOUNT_KIT_CHAIN_MAP[chainId]
  }

  // For unsupported chains, throw error to trigger fallback to regular RPC
  throw new Error(`Chain ${chainId} is not supported by Account Kit. Use regular RPC transaction fallbacks.`)
}

// Chain compatibility cache to avoid repeated network checks
const _chainCompatibilityCache = new Map<number, boolean>()

/**
 * Check if a chain supports Account Kit (EIP-7702) smart wallet features
 */
export async function isChainAccountKitCompatible(chainId: number): Promise<boolean> {
  // Fast registry check first
  if (ACCOUNT_KIT_CHAIN_MAP[chainId]) {
    logger.debug(`[Chain Compatibility] Chain ${chainId} is in registry - supported`)
    return true
  }

  // Check cache to avoid repeated network calls
  if (_chainCompatibilityCache.has(chainId)) {
    const cached = _chainCompatibilityCache.get(chainId)
    logger.debug(`[Chain Compatibility] Chain ${chainId} cache hit: ${cached}`)
    return cached!
  }

  logger.debug(`[Chain Compatibility] Chain ${chainId} not in cache - testing compatibility...`)

  // Test actual RPC support for wallet methods
  let isCompatible = false

  try {
    const viemChain = getChainById(chainId)
    if (!viemChain) {
      logger.debug(`[Chain Compatibility] Chain ${chainId} not found in viem chains`)
      _chainCompatibilityCache.set(chainId, false)
      return false
    }

    // Create a public client to test capabilities
    const { createPublicClient } = await import('viem')
    const publicClient = createPublicClient({
      chain: viemChain,
      transport: RPC_PROXY_URL
        ? alchemy({ rpcUrl: `${RPC_PROXY_URL.replace(/\/$/, "")}/alchemy/${viemChain.id}` })
        : alchemy({ apiKey: ALCHEMY_API_KEY })
    })

    // Test if the RPC supports the wallet_prepareCalls method
    // This is synchronous and safe - just tests if the method exists
    try {
      await publicClient.request({
        method: "wallet_prepareCalls",
        params: [{
          capabilities: { eip7702Auth: true },
          calls: []
        }]
      })
      isCompatible = true
      logger.debug(`[Chain Compatibility] Chain ${chainId} supports wallet_prepareCalls - compatible`)
    } catch (rpcError: any) {
      // Check if it's a method not supported error vs other issues
      if (rpcError?.message?.includes('Method not found') ||
          rpcError?.message?.includes('not supported') ||
          rpcError?.code === -32601) {
        logger.debug(`[Chain Compatibility] Chain ${chainId} does not support wallet_prepareCalls`)
        isCompatible = false
      } else {
        // Other error (network, auth, etc) - treat as unsupported for safety
        logger.warn(`[Chain Compatibility] Chain ${chainId} RPC error (treating as unsupported):`, rpcError.message)
        isCompatible = false
      }
    }
  } catch (error: any) {
    logger.error(`[Chain Compatibility] Error checking chain ${chainId}:`, error.message)
    isCompatible = false
  }

  // Cache the result
  _chainCompatibilityCache.set(chainId, isCompatible)
  logger.debug(`[Chain Compatibility] Chain ${chainId} compatibility: ${isCompatible}`)

  return isCompatible
}

/**
 * Clear the chain compatibility cache (useful for testing)
 */
export function clearChainCompatibilityCache(): void {
  _chainCompatibilityCache.clear()
  logger.debug('[Chain Compatibility] Cache cleared')
}

/**
 * Create a new Smart Account using EIP-7702 delegation
 * @param name - Account name
 * @returns The created wallet account
 */
export async function createSmartAccount(
  name: string,
  privateKeyHex?: string
): Promise<WalletAccount> {
  try {
    // Use the supplied key (e.g. derived from a seed phrase) or generate one
    const privateKey = (privateKeyHex ?? generatePrivateKey()) as Hex
    const eoaAccount = privateKeyToAccount(privateKey)

    logger.debug('[Wallet] Creating EIP-7702 account with EOA address:', eoaAccount.address)

    // Validate API key
    if (!ALCHEMY_API_KEY && !RPC_PROXY_URL) {
      throw new Error("Alchemy API key not configured. Please set WXT_ALCHEMY_API_KEY or WXT_RPC_PROXY_URL in your environment.")
    }

    // Create the wallet account object
    // With EIP-7702, the smart account address IS the EOA address
    const account: StoredWalletAccount = {
      id: `account_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
      name,
      address: eoaAccount.address, // ← EOA becomes smart account address!
      encryptedPrivateKey: await encryptPrivateKey(privateKey),
      createdAt: Date.now(),
      lastUsed: Date.now()
    }

    logger.debug('[Wallet] EIP-7702 account created:', {
      id: account.id,
      eoaAddress: account.address
    })

    // Store the account
    const stored = await getStoredAccounts()
    stored.accounts.push(account)

    // Set as active if it's the first account
    if (stored.accounts.length === 1) {
      stored.activeAccountId = account.id
    }

    await saveAccounts(stored)

    return toPublicAccount(account)
  } catch (error) {
    logger.error("Error creating EIP-7702 account:", error)
    throw new Error(`Failed to create smart account: ${error.message}`)
  }
}

/**
 * Create a ZeroDev Kernel v3 smart account.
 *
 * Generates (or accepts) an owner EOA key, predicts the counterfactual
 * Kernel address for the currently selected chain, and stores the record
 * with the Kernel address as the public address. The vault key for the
 * account id is the *owner* key; `kernelOwnerAddress` records the owner
 * EOA whose balance funds UserOperations until a bundler is wired. No
 * deployment transaction is sent at creation time (lazy deploy on first
 * use via the adapter).
 */
export async function createKernelAccount(
  name: string,
  privateKeyHex?: string
): Promise<WalletAccount> {
  try {
    if (!ALCHEMY_API_KEY && !RPC_PROXY_URL) {
      throw new Error("RPC not configured. Please set WXT_ALCHEMY_API_KEY or WXT_RPC_PROXY_URL in your environment.")
    }

    const privateKey = (privateKeyHex ?? generatePrivateKey()) as Hex
    const owner = privateKeyToAccount(privateKey)

    const chainId = await getSelectedNetwork()
    const chain = (chainId ? getChainById(chainId) : null) || defaultChain

    const rpcUrl = getRpcUrlWithCustomSupport(chain)
    const predictionAdapter = new ZeroDevKernelAdapter({
      accountAddress: owner.address,
      ownerAddress: owner.address,
      chainId: chain.id,
      getSigner: async () => owner as never,
      makePublicClient: ((c: Chain) =>
        createPublicClient({ chain: c, transport: http(rpcUrl) })) as never
    })
    const kernelAddress = await predictionAdapter.predictAddress(chain, { admins: [] })

    const account: StoredWalletAccount = {
      id: `account_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
      name,
      address: kernelAddress,
      accountType: "kernel",
      kernelOwnerAddress: owner.address,
      kernelChainId: chain.id,
      encryptedPrivateKey: await encryptPrivateKey(privateKey),
      createdAt: Date.now(),
      lastUsed: Date.now()
    }

    const stored = await getStoredAccounts()
    stored.accounts.push(account)
    if (stored.accounts.length === 1) {
      stored.activeAccountId = account.id
    }
    await saveAccounts(stored)

    return toPublicAccount(account)
  } catch (error) {
    logger.error("Error creating Kernel account:", error)
    throw new Error(`Failed to create Kernel account: ${error.message}`)
  }
}

/**
 * Get all accounts from storage
 */
export async function getAllAccounts(): Promise<WalletAccount[]> {
  const stored = await getStoredAccounts()
  return stored.accounts.map(toPublicAccount)
}



/**
 * Get active account
 */
export async function getActiveAccount(): Promise<WalletAccount | null> {
  const stored = await getStoredAccounts()
  if (!stored.activeAccountId) return null

  const account = stored.accounts.find(acc => acc.id === stored.activeAccountId)
  return account ? toPublicAccount(account) : null
}

/**
 * Switch active account
 */
export async function switchAccount(accountId: string): Promise<void> {
  const stored = await getStoredAccounts()
  const account = stored.accounts.find(acc => acc.id === accountId)

  if (!account) {
    throw new Error("Account not found")
  }

  // Update last used timestamp and active account ID in one operation
  account.lastUsed = Date.now()
  stored.activeAccountId = accountId

  // Single storage write to avoid double triggering storage watcher
  await saveAccounts(stored)
}

/**
 * Delete an account
 */
export async function deleteAccount(accountId: string): Promise<void> {
  const stored = await getStoredAccounts()
  const index = stored.accounts.findIndex(acc => acc.id === accountId)

  if (index === -1) {
    throw new Error("Account not found")
  }

  stored.accounts.splice(index, 1)

  // If deleting active account, switch to first available
  if (stored.activeAccountId === accountId) {
    stored.activeAccountId = stored.accounts.length > 0 ? stored.accounts[0].id : null
  }

  await saveAccounts(stored)
}

/**
 * Rename an account
 */
export async function renameAccount(accountId: string, newName: string): Promise<void> {
  const stored = await getStoredAccounts()
  const account = stored.accounts.find(acc => acc.id === accountId)

  if (!account) {
    throw new Error("Account not found")
  }

  account.name = newName
  await saveAccounts(stored)
}

/**
 * Get a Smart Wallet client for a specific account using EIP-7702
 */
export async function getAccountClient(accountId: string, chain: Chain) {
  const stored = await getStoredAccounts()
  const account = stored.accounts.find(acc => acc.id === accountId)

  if (!account) {
    throw new Error("Account not found")
  }

  // Decrypt the key only for the duration of this call
  const eoaAccount = privateKeyToAccount(await getDecryptedPrivateKey(account.id))
  const signer = new LocalAccountSigner(eoaAccount)

  // Validate API key
  if (!ALCHEMY_API_KEY) {
    throw new Error("Alchemy API key not configured. Please set WXT_ALCHEMY_API_KEY or WXT_RPC_PROXY_URL in your environment.")
  }

  logger.debug('[Wallet] Creating EIP-7702 Smart Wallet client:', {
    accountId,
    chainId: chain.id,
    chainName: chain.name,
    eoaAddress: account.address
  })

  // Get gas manager configuration for EIP-7702
  const gasManagerConfig = await getGasManagerConfig()

  logger.debug('[Wallet] Gas sponsorship config:', {
    hasPolicyId: !!gasManagerConfig?.policyId
  })

  // Get the Account Kit compatible chain
  const accountKitChain = getAccountKitChain(chain.id)

  logger.debug('[Wallet] Using Account Kit chain:', {
    chainId: accountKitChain.id,
    chainName: accountKitChain.name
  })

  // Create the EIP-7702 Smart Wallet client
  try {
    const client = createSmartWalletClient({
      transport: RPC_PROXY_URL
        ? alchemy({ rpcUrl: `${RPC_PROXY_URL.replace(/\/$/, "")}/alchemy/${chain.id}` })
        : alchemy({ apiKey: ALCHEMY_API_KEY }),
      chain: accountKitChain, // ← Use Account Kit chain!
      signer,
      // The account is the EOA address (it will be delegated via EIP-7702)
      account: account.address,
      policyId: gasManagerConfig?.policyId,
    })

    logger.debug('[Wallet] EIP-7702 Smart Wallet client created successfully')
    logger.debug('[Wallet] Account address (EOA delegated):', account.address)

    return client
  } catch (error) {
    logger.error('[Wallet] Error creating EIP-7702 client:', error)
    logger.error('[Wallet] Error details:', {
      name: error.name,
      message: error.message,
      stack: error.stack,
      cause: error.cause
    })
    throw error
  }
}


/**
 * Check if wallet requires password
 */
export async function requiresPassword(): Promise<boolean> {
  return isWalletInitialized()
}

/**
 * Check if wallet is currently locked
 */
export async function isLocked(): Promise<boolean> {
  const initialized = await isWalletInitialized()
  if (!initialized) {
    return false // Not locked if not initialized
  }
  return isWalletLocked()
}

/**
 * Import an account from a private key
 * @param name - Account name
 * @param privateKeyHex - Private key as hex string (64 chars, with or without 0x prefix)
 * @returns The imported wallet account
 */
export async function importAccountFromPrivateKey(name: string, privateKeyHex: string): Promise<WalletAccount> {
  try {
    // Validate private key format
    let privateKey = privateKeyHex.startsWith('0x') ? privateKeyHex : `0x${privateKeyHex}`

    // Remove 0x prefix for length check
    const keyWithoutPrefix = privateKey.slice(2)
    if (keyWithoutPrefix.length !== 64 || !/^[0-9a-fA-F]+$/.test(keyWithoutPrefix)) {
      throw new Error("Invalid private key format. Must be 64 hex characters.")
    }

    // Validate private key can create account
    const account = privateKeyToAccount(privateKey as Hex)

    // Create the wallet account object
    const walletAccount: StoredWalletAccount = {
      id: `account_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
      name,
      address: account.address,
      encryptedPrivateKey: await encryptPrivateKey(privateKey),
      createdAt: Date.now(),
      lastUsed: Date.now(),
      accountType: 'imported'
    }

    logger.debug('[Wallet] Imported account from private key:', {
      id: walletAccount.id,
      address: walletAccount.address,
      accountType: walletAccount.accountType
    })

    // Store the account
    const stored = await getStoredAccounts()
    stored.accounts.push(walletAccount)

    // Set as active if it's the first account
    if (stored.accounts.length === 1) {
      stored.activeAccountId = walletAccount.id
    }

    await saveAccounts(stored)

    return toPublicAccount(walletAccount)
  } catch (error) {
    logger.error("Error importing private key:", error)
    throw new Error(`Failed to import private key: ${error.message}`)
  }
}

/**
 * Import accounts from a seed phrase
 * @param namePrefix - Prefix for account names (e.g., "Imported Wallet")
 * @param mnemonic - BIP-39 mnemonic phrase
 * @param count - Number of accounts to derive (default: 1)
 * @returns Array of imported wallet accounts
 */
export async function importAccountsFromSeedPhrase(
  namePrefix: string,
  mnemonic: string,
  count: number = 1
): Promise<WalletAccount[]> {
  try {
    // Import BIP39 functions
    const { validateMnemonic, mnemonicToSeedSync } = await import('bip39')
    const { HDKey } = await import('@scure/bip32')

    // Validate seed phrase
    if (!validateMnemonic(mnemonic)) {
      throw new Error("Invalid BIP-39 seed phrase")
    }

    const accounts: WalletAccount[] = []

    // Derive accounts from seed
    const seed = mnemonicToSeedSync(mnemonic)
    const hdKey = HDKey.fromMasterSeed(new Uint8Array(seed))

    for (let i = 0; i < count; i++) {
      const derivedKey = hdKey.derive(`m/44'/60'/0'/0/${i}`)

      if (!derivedKey.privateKey) {
        throw new Error(`Failed to derive private key for account ${i}`)
      }

      const privateKeyHex = `0x${Array.from(derivedKey.privateKey).map((b) => b.toString(16).padStart(2, '0')).join('')}`
      const account = privateKeyToAccount(privateKeyHex as Hex)

      const walletAccount: StoredWalletAccount = {
        // id: `account_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
        id: `account_${crypto.randomUUID()}`,
        name: count === 1 ? namePrefix : `${namePrefix} ${i + 1}`,
        address: account.address,
        encryptedPrivateKey: await encryptPrivateKey(privateKeyHex),
        createdAt: Date.now(),
        lastUsed: Date.now(),
        accountType: 'imported'
      }

      accounts.push(walletAccount)

      logger.debug(`[Wallet] Derived account ${i + 1} from seed phrase:`, {
        address: walletAccount.address,
        accountType: walletAccount.accountType
      })
    }

    // Store the accounts
    const stored = await getStoredAccounts()
    stored.accounts.push(...accounts)

    // Set as active if it's the first account
    if (stored.accounts.length === count && stored.accounts.length > 0) {
      stored.activeAccountId = accounts[0].id
    }

    await saveAccounts(stored)

    return accounts.map(toPublicAccount)
  } catch (error) {
    logger.error("Error importing from seed phrase:", error)
    throw new Error(`Failed to import from seed phrase: ${error.message}`)
  }
}
