/**
 * Wallet Pro RPC proxy
 *
 * Keeps the Alchemy API key server-side so it is never shipped in the
 * extension bundle. The extension talks to this Worker instead:
 *
 *   https://<worker>/alchemy/<chainId>   -> node RPC + ERC-4337 + paymaster
 *
 * The Worker is intentionally narrow: only allowlisted JSON-RPC methods,
 * only known chains, CORS limited to extension origins.
 */

interface Env {
  ALCHEMY_API_KEY: string
  ALLOWED_ORIGINS?: string
  ALLOWED_CHAINS?: string
  EXTRA_ALLOWED_METHODS?: string
}

const NETWORKS: Record<string, string> = {
  "1": "eth-mainnet",
  "11155111": "eth-sepolia",
  "137": "polygon-mainnet",
  "10": "opt-mainnet",
  "42161": "arb-mainnet",
  "8453": "base-mainnet",
  "84532": "base-sepolia"
}

const BASE_METHODS = [
  // node / read
  "eth_chainId",
  "eth_blockNumber",
  "eth_gasPrice",
  "eth_maxPriorityFeePerGas",
  "eth_feeHistory",
  "eth_estimateGas",
  "eth_call",
  "eth_getBalance",
  "eth_getCode",
  "eth_getStorageAt",
  "eth_getTransactionCount",
  "eth_getBlockByNumber",
  "eth_getBlockByHash",
  "eth_getTransactionByHash",
  "eth_getTransactionReceipt",
  "eth_getLogs",
  "eth_sendRawTransaction",
  "net_version",
  "web3_clientVersion",
  // ERC-4337 bundler
  "eth_sendUserOperation",
  "eth_estimateUserOperationGas",
  "eth_getUserOperationByHash",
  "eth_getUserOperationReceipt",
  "eth_supportedEntryPoints",
  // paymaster
  "pm_sponsorUserOperation",
  "pm_getPaymasterData",
  "pm_getPaymasterStubData",
  // Alchemy bundler helpers
  "alchemy_requestGasAndPaymasterAndData",
  "alchemy_requestPaymasterAndData"
]

function allowedMethods(env: Env): Set<string> {
  const extra = (env.EXTRA_ALLOWED_METHODS ?? "")
    .split(",")
    .map((method) => method.trim())
    .filter(Boolean)
  return new Set([...BASE_METHODS, ...extra])
}

function isAllowedOrigin(origin: string, env: Env): boolean {
  const patterns = (env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((pattern) => pattern.trim())
    .filter(Boolean)

  return patterns.some((pattern) =>
    pattern.endsWith("*") ? origin.startsWith(pattern.slice(0, -1)) : origin === pattern
  )
}

function corsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get("Origin") ?? ""
  const allowed = origin !== "" && isAllowedOrigin(origin, env)

  return {
    // When not allowed, omit the header so the browser blocks the response.
    ...(allowed ? { "access-control-allow-origin": origin } : {}),
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    vary: "Origin"
  }
}

const RATE_LIMIT_PER_MINUTE = 1200

/**
 * Per-IP fixed-window limiter backed by the Cache API. The cache is shared by
 * isolates within a data center, so this is a real (if per-PoP) limit without
 * needing a Durable Object or KV binding.
 */
async function isRateLimited(request: Request): Promise<boolean> {
  const ip = request.headers.get("CF-Connecting-IP")
  if (!ip) return false

  const minute = Math.floor(Date.now() / 60_000)
  const key = new Request(`https://ratelimit.internal/${encodeURIComponent(ip)}/${minute}`)
  // `caches.default` exists in the Workers runtime but not in the DOM lib.
  const cache = (caches as unknown as { default: Cache }).default

  const hit = await cache.match(key)
  const count = hit ? Number(await hit.text()) || 0 : 0

  if (count >= RATE_LIMIT_PER_MINUTE) return true

  await cache.put(
    key,
    new Response(String(count + 1), { headers: { "cache-control": "max-age=60" } })
  )
  return false
}

function json(body: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...headers,
      "content-type": "application/json",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff"
    }
  })
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const cors = corsHeaders(request, env)

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors })
    }
    if (request.method !== "POST") {
      return json({ error: "method not allowed" }, 405, cors)
    }

    // CORS alone is browser-only; reject disallowed origins outright too.
    const origin = request.headers.get("Origin")
    if (origin && !isAllowedOrigin(origin, env)) {
      return json({ error: "origin not allowed" }, 403, cors)
    }

    if (await isRateLimited(request)) {
      return json({ error: "rate limit exceeded" }, 429, {
        ...cors,
        "retry-after": "60"
      })
    }

    const match = new URL(request.url).pathname.match(/^\/alchemy\/(\d+)$/)
    const chainId = match?.[1]
    const network = chainId ? NETWORKS[chainId] : undefined
    const allowedChains = env.ALLOWED_CHAINS?.split(",").map((id) => id.trim())

    if (!chainId || !network || (allowedChains?.length && !allowedChains.includes(chainId))) {
      return json({ error: "unsupported chain" }, 400, cors)
    }

    let payload: unknown
    try {
      payload = await request.json()
    } catch {
      return json({ error: "invalid JSON body" }, 400, cors)
    }

    const calls = Array.isArray(payload) ? payload : [payload]
    const methods = allowedMethods(env)
    const invalid = calls.some(
      (call) =>
        !call ||
        typeof call !== "object" ||
        typeof (call as { method?: unknown }).method !== "string" ||
        !methods.has((call as { method: string }).method)
    )
    if (invalid) {
      return json({ error: "method not allowed" }, 403, cors)
    }

    const upstream = await fetch(
      `https://${network}.g.alchemy.com/v2/${env.ALCHEMY_API_KEY}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload)
      }
    )

    // Never log request or response bodies: they can contain signed payloads.
    return new Response(await upstream.text(), {
      status: upstream.status,
      headers: { ...cors, "content-type": "application/json", "cache-control": "no-store" }
    })
  }
}
