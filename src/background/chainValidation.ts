/**
 * Validation for `wallet_addEthereumChain` payloads (MetaMask-style).
 */

export interface ChainConfig {
  chainId?: string | number
  chainName?: string
  nativeCurrency?: { name?: string; symbol?: string; decimals?: number }
  rpcUrls?: string[]
  blockExplorerUrls?: string[]
}

export function isValidUrl(url: string): boolean {
  try {
    new URL(url)
    return true
  } catch {
    return false
  }
}

export function validateChainConfig(chainConfig: ChainConfig): {
  isValid: boolean
  errors: string[]
} {
  const errors: string[] = []

  // Required: chainId
  if (!chainConfig.chainId) {
    errors.push("chainId is required")
  } else {
    const chainIdNum =
      typeof chainConfig.chainId === "string"
        ? parseInt(chainConfig.chainId, 16)
        : chainConfig.chainId

    if (isNaN(chainIdNum) || chainIdNum <= 0) {
      errors.push("chainId must be a positive number")
    }
  }

  // Required: chainName
  if (
    !chainConfig.chainName ||
    typeof chainConfig.chainName !== "string" ||
    chainConfig.chainName.trim().length === 0
  ) {
    errors.push("chainName is required and must be a non-empty string")
  }

  // Required: nativeCurrency (with name, symbol, decimals)
  if (!chainConfig.nativeCurrency) {
    errors.push("nativeCurrency is required")
  } else {
    const currency = chainConfig.nativeCurrency

    if (!currency.name || typeof currency.name !== "string" || currency.name.trim().length === 0) {
      errors.push("nativeCurrency.name is required and must be a non-empty string")
    }

    if (!currency.symbol || typeof currency.symbol !== "string" || currency.symbol.trim().length === 0) {
      errors.push("nativeCurrency.symbol is required and must be a non-empty string")
    }

    if (
      currency.decimals === undefined ||
      typeof currency.decimals !== "number" ||
      currency.decimals < 0 ||
      currency.decimals > 18
    ) {
      errors.push("nativeCurrency.decimals must be a number between 0 and 18")
    }
  }

  // Required: rpcUrls (array of strings)
  if (!chainConfig.rpcUrls || !Array.isArray(chainConfig.rpcUrls) || chainConfig.rpcUrls.length === 0) {
    errors.push("rpcUrls is required and must be a non-empty array")
  } else {
    const invalidUrls = chainConfig.rpcUrls.filter(
      (url) => !url || typeof url !== "string" || !url.trim() || !isValidUrl(url.trim())
    )
    if (invalidUrls.length > 0) {
      errors.push("rpcUrls must contain valid URLs")
    }
  }

  // Optional: blockExplorerUrls (if provided, must be array of strings)
  if (chainConfig.blockExplorerUrls !== undefined) {
    if (!Array.isArray(chainConfig.blockExplorerUrls)) {
      errors.push("blockExplorerUrls must be an array")
    } else {
      const invalidUrls = chainConfig.blockExplorerUrls.filter(
        (url) => url && (typeof url !== "string" || !isValidUrl(url.trim()))
      )
      if (invalidUrls.length > 0) {
        errors.push("blockExplorerUrls must contain valid URLs")
      }
    }
  }

  return { isValid: errors.length === 0, errors }
}
