/**
 * Pure WalletConnect helpers (no SDK imports) so they can be unit-tested.
 */

export interface Eip155Namespace {
  chains: string[]
  methods: string[]
  events: string[]
  accounts: string[]
}

export function isWalletConnectUri(uri: string): boolean {
  return /^wc:[0-9a-f]{64}@[12]\?/.test(uri.trim())
}

/** "eip155:11155111" -> 11155111 */
export function parseChainId(caip2: string): number {
  const [, id] = caip2.split(":")
  const chainId = Number(id)
  if (!Number.isInteger(chainId) || chainId <= 0) {
    throw new Error(`Unsupported chain: ${caip2}`)
  }
  return chainId
}

/** "eip155:11155111:0xabc..." -> { chainId, address } */
export function parseCaip10(account: string): { chainId: number; address: string } {
  const [namespace, chain, address] = account.split(":")
  if (namespace !== "eip155" || !chain || !address) {
    throw new Error(`Unsupported account: ${account}`)
  }
  return { chainId: Number(chain), address }
}

export function buildEip155Namespaces(
  requiredNamespaces: Record<string, { chains?: string[]; methods?: string[]; events?: string[] }> | undefined,
  address: string
): Record<string, Eip155Namespace> {
  const eip155 = requiredNamespaces?.eip155
  const chains = eip155?.chains ?? []
  if (chains.length === 0) {
    throw new Error("WalletConnect proposal does not request an EVM chain")
  }
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) {
    throw new Error("No active account to connect")
  }

  return {
    eip155: {
      chains,
      methods: [
        ...new Set([
          ...(eip155?.methods ?? []),
          "eth_accounts",
          "eth_chainId",
          "wallet_switchEthereumChain"
        ])
      ],
      events: [...new Set([...(eip155?.events ?? []), "chainChanged", "accountsChanged"])],
      accounts: chains.map((chain) => `${chain}:${address}`)
    }
  }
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
