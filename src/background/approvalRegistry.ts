/**
 * Approval Registry
 *
 * Owns the lifecycle of pending approval requests (connect, sign, send,
 * switch network...). Requests are keyed by an opaque id, never passed through
 * a URL, and a response is only accepted if:
 *   - it comes from the extension's own approval page,
 *   - the id is pending and not expired,
 *   - it echoes the hash of the exact request the user was shown.
 */

export const APPROVAL_TTL_MS = 5 * 60 * 1000

export interface ApprovalRequest {
  id: string
  type: string
  origin?: string
  url?: string
  timestamp: number
  [key: string]: unknown
}

export interface ApprovalEntry {
  request: ApprovalRequest
  requestHash: string
  createdAt: number
  resolve: ((value: unknown) => void) | null
  reject: ((reason?: unknown) => void) | null
  timeout: ReturnType<typeof setTimeout> | null
  [key: string]: unknown
}

export function createApprovalId(): string {
  return `approval_${crypto.randomUUID()}`
}

/** SHA-256 (hex) of the canonical JSON of a request. */
export async function hashRequest(request: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(request))
  const digest = await crypto.subtle.digest("SHA-256", bytes)
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
}

/** Only the extension's approval page may respond to approvals. */
export function isTrustedApprovalSender(
  senderUrl: string | undefined,
  approvalPageUrl: string
): boolean {
  if (!senderUrl) return false
  return senderUrl.split(/[?#]/)[0] === approvalPageUrl
}

/**
 * Only the extension's own pages (popup, options, settings tabs...) may use
 * privileged runtime control surfaces such as WalletConnect pairing.
 * `extensionRootUrl` is the extension origin with a trailing slash, e.g.
 * derived from the approval page URL. Content scripts on web pages have the
 * page URL as sender, so they are rejected.
 */
export function isExtensionPageSender(
  senderUrl: string | undefined,
  extensionRootUrl: string
): boolean {
  if (!senderUrl) return false
  return senderUrl.startsWith(extensionRootUrl)
}

export class ApprovalRegistry {
  private entries = new Map<string, ApprovalEntry>()

  async add(
    request: ApprovalRequest,
    extra: Record<string, unknown> = {}
  ): Promise<ApprovalEntry> {
    const entry: ApprovalEntry = {
      request,
      requestHash: await hashRequest(request),
      createdAt: Date.now(),
      resolve: null,
      reject: null,
      timeout: null,
      ...extra
    }
    this.entries.set(request.id, entry)
    return entry
  }

  get(id: string): ApprovalEntry | undefined {
    return this.entries.get(id)
  }

  has(id: string): boolean {
    return this.entries.has(id)
  }

  get size(): number {
    return this.entries.size
  }

  /** Arm the expiry timer; the entry is dropped and rejected when it fires. */
  startTimeout(id: string, onExpire: () => void): void {
    const entry = this.entries.get(id)
    if (!entry) return
    entry.timeout = setTimeout(() => {
      if (this.entries.delete(id)) onExpire()
    }, APPROVAL_TTL_MS)
  }

  /**
   * Validate and remove an entry. Returns null if the id is unknown, expired,
   * or the request hash does not match what the user was shown.
   */
  consume(id: string, requestHash: string | undefined): ApprovalEntry | null {
    const entry = this.entries.get(id)
    if (!entry) return null

    if (Date.now() - entry.createdAt > APPROVAL_TTL_MS) {
      this.entries.delete(id)
      return null
    }

    if (!requestHash || requestHash !== entry.requestHash) return null

    this.entries.delete(id)
    if (entry.timeout) clearTimeout(entry.timeout)
    return entry
  }

  /** Drop every pending entry (e.g. on wallet lock). */
  clear(): void {
    for (const entry of this.entries.values()) {
      if (entry.timeout) clearTimeout(entry.timeout)
    }
    this.entries.clear()
  }
}
