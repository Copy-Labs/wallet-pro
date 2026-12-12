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
  getSessionRequestError,
  isWalletConnectConfigured as isWalletConnectConfiguredWithId,
  isWalletConnectUri,
  parseChainId,
  summarizeSessions,
  type WalletConnectSessionSummary
} from "~services/walletConnectUtils"

export interface WalletConnectDeps {
  /** Address of the active account, used to build session namespaces. */
  getActiveAddress: () => Promise<string | null>
  /** Ask the user to approve a connection (reuses the approval window). */
  requestApproval: (input: {
    origin: string
    url: string
    name?: string
    chains?: string[]
    methods?: string[]
    events?: string[]
  }) => Promise<boolean>
  /** Route a session request through the normal RPC pipeline. */
  handleRequest: (input: {
    origin: string
    url: string
    chainId: number
    method: string
    params: unknown
  }) => Promise<unknown>
  /** True while the wallet is locked. Proposals are rejected while locked. */
  isWalletLocked?: () => Promise<boolean>
  /** Called after a session is approved so the origin can be registered. */
  onSessionApproved?: (input: {
    origin: string
    url: string
    topic: string
    address: string
  }) => Promise<void>
  /** Called when a session ends so any registered origin can be removed. */
  onSessionDeleted?: (input: { topic: string; origin?: string }) => Promise<void> | void
}

// ---------------------------------------------------------------------------
// WalletKit lifecycle
// ---------------------------------------------------------------------------

let walletKit: InstanceType<typeof WalletKit> | null = null
let activeDeps: WalletConnectDeps | null = null
/** topic -> peer origin, so session teardown can unregister the origin. */
const topicOrigins = new Map<string, string>()

function rememberSessionOrigin(topic: string, origin: string | undefined): void {
  if (origin) topicOrigins.set(topic, origin)
}

function sessionOrigin(topic: string): string | undefined {
  return (
    topicOrigins.get(topic) ??
    walletKit?.getActiveSessions()[topic]?.peer?.metadata?.url ??
    undefined
  )
}

export function getWalletConnectSessionOrigin(topic: string): string | undefined {
  return sessionOrigin(topic)
}

async function notifySessionDeleted(topic: string): Promise<void> {
  const origin = sessionOrigin(topic)
  topicOrigins.delete(topic)
  try {
    await activeDeps?.onSessionDeleted?.({ topic, origin })
  } catch {
    // Registry cleanup is best-effort; the session itself is already gone.
  }
}

export function isWalletConnectConfigured(): boolean {
  return isWalletConnectConfiguredWithId()
}

let initPromise: Promise<boolean> | null = null

export async function initWalletConnect(deps: WalletConnectDeps): Promise<boolean> {
  if (walletKit) {
    activeDeps = deps
    return true
  }
  // Concurrent callers (e.g. a settings pair issued while the service worker
  // is still initializing) share one in-flight initialization.
  if (initPromise) return initPromise
  initPromise = initWalletConnectInner(deps).catch((error) => {
    initPromise = null
    throw error
  })
  return initPromise
}

async function initWalletConnectInner(deps: WalletConnectDeps): Promise<boolean> {
  const projectId = import.meta.env.WXT_WALLETCONNECT_PROJECT_ID
  if (!projectId) return false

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

  activeDeps = deps
  for (const [topic, session] of Object.entries(walletKit.getActiveSessions())) {
    rememberSessionOrigin(topic, session.peer?.metadata?.url)
  }

  walletKit.on("session_proposal", async (proposal: WalletKitTypes.SessionProposal) => {
    const origin = proposal.params.proposer.metadata.url ?? "WalletConnect"
    try {
      // Never grant a session while locked: the injected pipeline prompts for
      // unlock first, and WalletConnect must not bypass that gate.
      if (deps.isWalletLocked && (await deps.isWalletLocked())) {
        await walletKit!.rejectSession({
          id: proposal.id,
          reason: getSdkError("USER_REJECTED")
        })
        return
      }

      const address = await deps.getActiveAddress()
      if (!address) throw new Error("No active account")

      // Build (and filter) the exact namespace up front so the approval popup
      // shows precisely what will be granted.
      const namespaces = buildEip155Namespaces(
        proposal.params.requiredNamespaces as any,
        address,
        proposal.params.optionalNamespaces as any
      )

      const approved = await deps.requestApproval({
        origin,
        url: origin,
        name: proposal.params.proposer.metadata.name,
        chains: namespaces.eip155.chains,
        methods: namespaces.eip155.methods,
        events: namespaces.eip155.events
      })
      if (!approved) {
        await walletKit!.rejectSession({
          id: proposal.id,
          reason: getSdkError("USER_REJECTED")
        })
        return
      }

      const session = await walletKit!.approveSession({
        id: proposal.id,
        namespaces
      })
      rememberSessionOrigin(session.topic, origin)
      // Bridge the WalletConnect origin into the same connection registry the
      // injected pipeline uses, so eth_accounts and friends work for the session.
      try {
        await deps.onSessionApproved?.({ origin, url: origin, topic: session.topic, address })
      } catch {
        // The session is approved; a registry write failure must not undo it.
      }
    } catch {
      await walletKit!
        .rejectSession({ id: proposal.id, reason: getSdkError("USER_REJECTED") })
        .catch(() => {})
    }
  })

  walletKit.on("session_request", async (event: WalletKitTypes.SessionRequest) => {
    const { topic, params, id } = event
    const session = walletKit!.getActiveSessions()[topic]
    const origin = session?.peer?.metadata?.url ?? sessionOrigin(topic) ?? "WalletConnect"

    const respondError = async (code: number, message: string) => {
      await walletKit!.respondSessionRequest({
        topic,
        response: { id, jsonrpc: "2.0", error: { code, message } }
      }).catch(() => {})
    }

    try {
      const chainId = parseChainId(params.chainId)
      // The request must belong to a live session and stay inside the
      // approved namespace (chains + methods) for that session.
      const sessionError = getSessionRequestError(session as any, chainId, params.request.method)
      if (sessionError) {
        await respondError(-32602, sessionError)
        return
      }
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
      const code =
        typeof error?.code === "number" ? error.code : -32603
      await respondError(code, error?.message ?? "Request failed")
    }
  })

  walletKit.on("session_delete", ({ topic }) => {
    void notifySessionDeleted(topic)
  })

  return true
}

export async function pairWalletConnect(uri: string): Promise<void> {
  if (!walletKit && initPromise) {
    await initPromise.catch(() => {})
  }
  if (!walletKit) throw new Error("WalletConnect is not configured")
  const trimmed = typeof uri === "string" ? uri.trim() : ""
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
  await notifySessionDeleted(topic)
}
