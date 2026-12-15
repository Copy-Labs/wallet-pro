# RPC Proxy (Cloudflare Worker)

Keeps the Alchemy API key **out of the extension bundle**. The extension calls
`https://<worker>/alchemy/<chainId>` for node RPC, ERC-4337 bundler and paymaster
traffic; the Worker adds the key server-side.

## Deploy

```bash
cd infra/rpc-proxy
pnpm dlx wrangler login
pnpm dlx wrangler secret put ALCHEMY_API_KEY   # paste the key, never commit it
pnpm dlx wrangler deploy
```

Then set the proxy URL in the project `.env`:

```bash
WXT_RPC_PROXY_URL=https://walletpro-rpc-proxy.<your-subdomain>.workers.dev
```

and rebuild the extension. With `WXT_RPC_PROXY_URL` set, the client uses the
proxy everywhere and no longer references `WXT_ALCHEMY_API_KEY`.

## Deployment record

- Worker: `walletpro-rpc-proxy` in the `walletpro` Cloudflare account
- URL: `https://walletpro-rpc-proxy.walletpro.workers.dev`
- `ALCHEMY_API_KEY` is stored as a Worker **secret** (never in this repo)
- `ALLOWED_ORIGINS` is set for `chrome-extension://*` and local dev origins
- Verified: `eth_chainId` -> `0xaa36a7` (Sepolia), blocked methods return 403,
  unsupported chains return 400

## Configuration

| Variable | Where | Purpose |
| --- | --- | --- |
| `ALCHEMY_API_KEY` | secret | Upstream credential |
| `ALLOWED_ORIGINS` | var | Comma-separated CORS allowlist (`chrome-extension://*` plus dev origins) |
| `ALLOWED_CHAINS` | var | Optional chain-id allowlist |
| `EXTRA_ALLOWED_METHODS` | var | Optional extra JSON-RPC methods |

Supported chains are listed in `NETWORKS` in `src/index.ts`.

## Security notes

- The Worker is a public endpoint; the key is protected, but your Alchemy quota
  is not. Add Cloudflare rate limiting (or a Durable Object limiter) before
  relying on it.
- CORS is enforced for browsers, but non-browser clients can call the Worker
  directly, so rate limiting matters.
- Only allowlisted JSON-RPC methods are forwarded; admin and signing methods
  are rejected.
- Request/response bodies are never logged (they can contain signed payloads).
- Requests from origins outside `ALLOWED_ORIGINS` are rejected with 403 (CORS is
  not the only defense).
- Built-in rate limit: 1200 requests/minute per IP, fixed window backed by the
  Cache API (shared per data center). Tune `RATE_LIMIT_PER_MINUTE` in
  `src/index.ts`; a Durable Object or the Workers Rate Limiting binding would
  give a global limit.
- Rotate the Alchemy key if it was ever shipped in a build or committed.

## Local development

```bash
pnpm dlx wrangler dev
```
