import {createPublicClient, http, type Chain, createWalletClient, custom} from "viem"
import { defaultChain } from "./chains"

// Alchemy API Key - should be set from environment or storage
// For development, this will need to be configured
// When set, the key stays in the proxy (see infra/rpc-proxy) and never ships.
export const RPC_PROXY_URL = import.meta.env.WXT_RPC_PROXY_URL || ""
// Deliberately empty when the proxy is configured: the bundler can then drop
// the direct-Alchemy branch (and the key literal) entirely.
export const ALCHEMY_API_KEY = RPC_PROXY_URL
  ? ""
  : import.meta.env.WXT_ALCHEMY_API_KEY || ""

// Get Alchemy RPC URL for a chain
export const getAlchemyRpcUrl = (chain: Chain): string => {
  const baseUrl = "https://"

  const networkMap: Record<number, string> = {
    1: "eth-mainnet.g.alchemy.com/v2/",
    11155111: "eth-sepolia.g.alchemy.com/v2/",
    137: "polygon-mainnet.g.alchemy.com/v2/",
    10: "opt-mainnet.g.alchemy.com/v2/",
    42161: "arb-mainnet.g.alchemy.com/v2/",
    8453: "base-mainnet.g.alchemy.com/v2/",
    84532: "base-sepolia.g.alchemy.com/v2/" // Add Base Sepolia support
  }

  const network = networkMap[chain.id]
  if (!network) {
    throw new Error(`Unsupported chain: ${chain.name}`)
  }

  if (RPC_PROXY_URL) {
    return `${RPC_PROXY_URL.replace(/\/$/, "")}/alchemy/${chain.id}`
  }

  return `${baseUrl}${network}${ALCHEMY_API_KEY}`
}

// Get RPC URL with custom network support (fallback to direct RPC for unsupported networks)
export const getRpcUrlWithCustomSupport = (chain: Chain): string => {
  try {
    // Try Alchemy first
    return getAlchemyRpcUrl(chain)
  } catch (error) {
    // Fallback to custom network RPC if available
    if (chain.rpcUrls?.default?.http?.[0]) {
      return chain.rpcUrls.default.http[0]
    }
    throw new Error(`No RPC URL available for chain: ${chain.name}`)
  }
}

// Create a public client for a specific chain
export const createAlchemyClient = (chain: Chain = defaultChain) => {
  return createPublicClient({
    chain,
    // transport: http(getAlchemyRpcUrl(chain))
    transport: http(getRpcUrlWithCustomSupport(chain))
  })
}

// Create a wallet client for a specific chain
export const createAlchemyWalletClient = (chain: Chain = defaultChain) => {
  const client = createWalletClient({
    chain,
    transport: custom(window.walletPro),
  })
  return client
}
