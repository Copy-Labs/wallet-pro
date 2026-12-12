/**
 * WalletConnect (wallet side)
 *
 * Bridges WalletConnect v2 sessions into the same request pipeline as the
 * injected provider, so approvals, signing and policy stay in one place.
 *
 * Requires WXT_WALLETCONNECT_PROJECT_ID. Without it the feature is disabled.
 */

import { Core } from "@walletconnect/core"
import { WalletKit, type WalletKitTypes } from "@reown/walletkit"
import { getSdkError } from "@walletconnect/utils"
import {
  buildEip155Namespaces,
  isWalletConnectUri,
  parseChainId,
  summarizeSessions,
  type WalletConnectSessionSummary
} from "~services/walletConnectUtils"

export interface WalletConnectDeps {
  /** Address of the active account, used to build session namespaces. */
  getActiveAddress: () => Promise<string | null>
  /** Ask the user to approve a connection (reuses the approval window). */
  requestApproval: (input: { origin: string; url: string }) => Promise<boolean>
  /** Route a session request through the normal RPC pipeline. */
  handleRequest: (input: {
    origin: string
    url: string
    chainId: number
    method: string
    params: unknown
  }) => Promise<unknown>
}

// ---------------------------------------------------------------------------
// WalletKit lifecycle
// ---------------------------------------------------------------------------

let walletKit: InstanceType<typeof WalletKit> | null = null

export function isWalletConnectConfigured(): boolean {
  return Boolean(import.meta.env.WXT_WALLETCONNECT_PROJECT_ID)
}

export async function initWalletConnect(deps: WalletConnectDeps): Promise<boolean> {
  const projectId = import.meta.env.WXT_WALLETCONNECT_PROJECT_ID
  if (!projectId) return false
  if (walletKit) return true

  const core = new Core({ projectId })
  walletKit = await WalletKit.init({
    core,
    metadata: {
      name: "Wallet Pro",
      description: "An open Ethereum wallet for developers and testers.",
      url: "https://copy-labs.github.io/wallet-pro/",
      icons: ["https://copy-labs.github.io/wallet-pro/icon.png"]
    }
  })

  walletKit.on("session_proposal", async (proposal: WalletKitTypes.SessionProposal) => {
    const origin = proposal.params.proposer.metadata.url ?? "WalletConnect"
    try {
      const approved = await deps.requestApproval({ origin, url: origin })
      if (!approved) {
        await walletKit!.rejectSession({
          id: proposal.id,
          reason: getSdkError("USER_REJECTED")
        })
        return
      }

      const address = await deps.getActiveAddress()
      if (!address) throw new Error("No active account")

      await walletKit!.approveSession({
        id: proposal.id,
        namespaces: buildEip155Namespaces(proposal.params.requiredNamespaces as any, address)
      })
    } catch (error) {
      await walletKit!
        .rejectSession({ id: proposal.id, reason: getSdkError("USER_REJECTED") })
        .catch(() => {})
    }
  })

  walletKit.on("session_request", async (event: WalletKitTypes.SessionRequest) => {
    const { topic, params, id } = event
    const session = walletKit!.getActiveSessions()[topic]
    const origin = session?.peer?.metadata?.url ?? "WalletConnect"

    try {
      const chainId = parseChainId(params.chainId)
      const result = await deps.handleRequest({
        origin,
        url: origin,
        chainId,
        method: params.request.method,
        params: params.request.params
      })
      await walletKit!.respondSessionRequest({
        topic,
        response: { id, jsonrpc: "2.0", result }
      })
    } catch (error: any) {
      await walletKit!.respondSessionRequest({
        topic,
        response: {
          id,
          jsonrpc: "2.0",
          error: { code: error?.code ?? 4001, message: error?.message ?? "Request failed" }
        }
      })
    }
  })

  walletKit.on("session_delete", ({ topic }) => {
    void topic
  })

  return true
}

export async function pairWalletConnect(uri: string): Promise<void> {
  if (!walletKit) throw new Error("WalletConnect is not configured")
  const trimmed = uri.trim()
  if (!isWalletConnectUri(trimmed)) throw new Error("Invalid WalletConnect URI")
  await walletKit.pair({ uri: trimmed })
}

export function getWalletConnectSessions(): WalletConnectSessionSummary[] {
  if (!walletKit) return []
  return summarizeSessions(walletKit.getActiveSessions() as any)
}

export async function disconnectWalletConnectSession(topic: string): Promise<void> {
  if (!walletKit) return
  await walletKit.disconnectSession({
    topic,
    reason: getSdkError("USER_DISCONNECTED")
  })
}
