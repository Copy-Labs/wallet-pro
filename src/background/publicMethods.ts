/**
 * Which provider methods may run without an unlocked wallet.
 *
 * Keep this in one place: it is security-relevant (see `checkWalletLocked`).
 */

/** Read-only methods forwarded straight to the selected chain's RPC. */
export const READ_ONLY_FORWARD_METHODS = new Set([
  "eth_blockNumber",
  "eth_call",
  "eth_estimateGas",
  "eth_gasPrice",
  "eth_getBalance",
  "eth_getCode",
  "eth_getTransactionByHash",
  "eth_getTransactionReceipt",
  "eth_getTransactionCount",
  "eth_getBlockByNumber",
  "eth_getBlockByHash",
  "net_version"
])

/**
 * Methods that do not require the wallet to be unlocked:
 * - read-only RPC and chain metadata (dApps need initial state),
 * - disconnecting (revoking access must never require the password),
 * - `wallet_watchAsset` (adding a token display entry, no key access).
 */
export const PUBLIC_METHODS = new Set([
  ...READ_ONLY_FORWARD_METHODS,
  "eth_chainId",
  "web3_clientVersion",
  "wallet_getInitialState",
  "wallet_revokePermissions",
  "wallet_disconnectDapp",
  "wallet_watchAsset"
])

/** Methods that, while locked, open the unlock popup instead of failing. */
export const UNLOCK_PROMPT_METHODS = new Set([
  "eth_requestAccounts",
  "wallet_requestPermissions",
  "wallet_getPermissions"
])

export function isPublicMethod(method: string): boolean {
  return PUBLIC_METHODS.has(method)
}
