/**
 * Pure WalletConnect helpers (no SDK imports) so they can be unit-tested.
 */

export interface Eip155Namespace {
  chains: string[]
  methods: string[]
  events: string[]
  accounts: string[]
}

export function isWalletConnectConfigured(
  projectId: string | undefined = import.meta.env.WXT_WALLETCONNECT_PROJECT_ID
): boolean {
  return Boolean(projectId)
}

export function isWalletConnectUri(uri: string): boolean {
  return typeof uri === "string" && /^wc:[0-9a-f]{64}@[12]\?/.test(uri.trim())
}

function parseDecimalChainId(id: string): number | null {
  if (!/^(0|[1-9]\d*)$/.test(id)) return null
  const chainId = Number(id)
  return Number.isSafeInteger(chainId) && chainId > 0 ? chainId : null
}

/** "eip155:11155111" -> 11155111 */
export function parseChainId(caip2: string): number {
  const match = typeof caip2 === "string" ? /^eip155:(\d+)$/.exec(caip2) : null
  const chainId = match ? parseDecimalChainId(match[1]) : null
  if (chainId === null) {
    throw new Error(`Unsupported chain: ${caip2}`)
  }
  return chainId
}

/** "eip155:11155111:0xabc..." -> { chainId, address } */
export function parseCaip10(account: string): { chainId: number; address: string } {
  const parts = typeof account === "string" ? account.split(":") : []
  const [namespace, chain, address] = parts
  const chainId = chain ? parseDecimalChainId(chain) : null
  if (
    parts.length !== 3 ||
    namespace !== "eip155" ||
    chainId === null ||
    !/^0x[0-9a-fA-F]{40}$/.test(address ?? "")
  ) {
    throw new Error(`Unsupported account: ${account}`)
  }
  return { chainId, address }
}

/** Methods Wallet Pro's RPC pipeline actually supports over WalletConnect. */
export const WALLET_CONNECT_SUPPORTED_METHODS = new Set([
  "eth_accounts",
  "eth_chainId",
  "eth_requestAccounts",
  "eth_sign",
  "personal_sign",
  "eth_signTypedData",
  "eth_signTypedData_v3",
  "eth_signTypedData_v4",
  "eth_signTransaction",
  "eth_sendTransaction",
  "wallet_switchEthereumChain",
  "wallet_addEthereumChain",
  "wallet_requestPermissions",
  "wallet_revokePermissions",
  "wallet_getPermissions",
  "wallet_disconnectDapp",
  "wallet_watchAsset",
  "wallet_getInitialState",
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

const WALLET_CONNECT_SUPPORTED_EVENTS = new Set(["chainChanged", "accountsChanged"])

const DEFAULT_METHODS = ["eth_accounts", "eth_chainId", "wallet_switchEthereumChain"]
const DEFAULT_EVENTS = ["chainChanged", "accountsChanged"]

interface Eip155ProposalNamespace {
  chains?: string[]
  methods?: string[]
  events?: string[]
  accounts?: string[]
}

function isValidEip155Chain(chain: string): boolean {
  return /^eip155:\d+$/.test(chain)
}

/**
 * Build the exact eip155 namespace to approve: required ∪ optional proposal
 * entries, filtered to supported chains/methods/events. Chains fall back to
 * those named by requested accounts when `chains` is omitted.
 */
export function buildEip155Namespaces(
  requiredNamespaces: Record<string, Eip155ProposalNamespace> | undefined,
  address: string,
  optionalNamespaces?: Record<string, Eip155ProposalNamespace>
): Record<string, Eip155Namespace> {
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) {
    throw new Error("No active account to connect")
  }

  const required = requiredNamespaces?.eip155
  const optional = optionalNamespaces?.eip155
  const chainSet = new Set<string>()
  for (const chain of [...(required?.chains ?? []), ...(optional?.chains ?? [])]) {
    if (isValidEip155Chain(chain)) chainSet.add(chain)
  }
  for (const account of [...(required?.accounts ?? []), ...(optional?.accounts ?? [])]) {
    const prefix = account.split(":").slice(0, 2).join(":")
    if (isValidEip155Chain(prefix)) chainSet.add(prefix)
  }
  const chains = [...chainSet]
  if (chains.length === 0) {
    throw new Error("WalletConnect proposal does not request an EVM chain")
  }

  const methods = [
    ...new Set([
      ...[...(required?.methods ?? []), ...(optional?.methods ?? [])].filter((method) =>
        WALLET_CONNECT_SUPPORTED_METHODS.has(method)
      ),
      ...DEFAULT_METHODS
    ])
  ]
  const events = [
    ...new Set([
      ...[...(required?.events ?? []), ...(optional?.events ?? [])].filter((event) =>
        WALLET_CONNECT_SUPPORTED_EVENTS.has(event)
      ),
      ...DEFAULT_EVENTS
    ])
  ]

  return {
    eip155: {
      chains,
      methods,
      events,
      accounts: chains.map((chain) => `${chain}:${address}`)
    }
  }
}

export interface WalletConnectSessionLike {
  namespaces?: Record<
    string,
    { chains?: string[]; methods?: string[]; accounts?: string[] }
  >
}

/**
 * Returns an error message if a session request is not covered by the
 * approved session, or null when it may proceed to the RPC pipeline.
 */
export function getSessionRequestError(
  session: WalletConnectSessionLike | undefined,
  chainId: number,
  method: string
): string | null {
  if (!session) return "WalletConnect session not found"
  const eip155 = session.namespaces?.eip155
  if (!eip155) return "WalletConnect session has no eip155 namespace"

  const allowedChains = new Set<number>()
  for (const chain of eip155.chains ?? []) {
    try {
      allowedChains.add(parseChainId(chain))
    } catch {
      // ignore malformed chain entries
    }
  }
  for (const account of eip155.accounts ?? []) {
    try {
      allowedChains.add(parseCaip10(account).chainId)
    } catch {
      // ignore malformed account entries
    }
  }
  if (!allowedChains.has(chainId)) {
    return `Chain ${chainId} is not part of this WalletConnect session`
  }
  if (!(eip155.methods ?? []).includes(method)) {
    return `Method ${method} is not part of this WalletConnect session`
  }
  return null
}

export interface WalletConnectSessionSummary {
  topic: string
  name: string
  url: string
  icon?: string
  chains: number[]
  accounts: string[]
}

export function summarizeSessions(
  sessions: Record<
    string,
    {
      peer?: { metadata?: { name?: string; url?: string; icons?: string[] } }
      namespaces?: Record<string, { chains?: string[]; accounts?: string[] }>
    }
  >
): WalletConnectSessionSummary[] {
  return Object.entries(sessions).map(([topic, session]) => {
    const eip155 = session.namespaces?.eip155
    return {
      topic,
      name: session.peer?.metadata?.name ?? "Unknown dApp",
      url: session.peer?.metadata?.url ?? "",
      icon: session.peer?.metadata?.icons?.[0],
      chains: (eip155?.chains ?? [])
        .map((chain) => {
          try {
            return parseChainId(chain)
          } catch {
            return 0
          }
        })
        .filter(Boolean),
      accounts: (eip155?.accounts ?? []).map((account) => {
        try {
          return parseCaip10(account).address
        } catch {
          return account
        }
      })
    }
  })
}
