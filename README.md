# Wallet Pro

A modern Ethereum wallet built as a browser extension (Manifest V3) with a companion web app (Vite). It's aimed at developers: a place to learn, experiment and test wallet flows (EIP-1193 injection, EIP-6963 discovery, EIP-7702 smart accounts, gas sponsorship) without risking real funds.

[Website & privacy policy](https://copy-labs.github.io/wallet-pro/) · [Privacy policy](https://copy-labs.github.io/wallet-pro/privacy.html) · [Issues](https://github.com/Copy-Labs/wallet-pro/issues)

> **Status: experimental, testnet-oriented, not audited.** Do not use it to hold significant funds. See [Security](#security) below.

## Features

- **Browser extension** (WXT + Vite, MV3) with popup, approval window and background service worker
- **Injected provider**: `window.ethereum` (EIP-1193) and **EIP-6963** multi-wallet discovery
- **Accounts**: create, import from private key or seed phrase, HD derivation, backup/verify
- **Smart accounts**: EIP-7702 delegation and gas sponsorship via Account Kit / Alchemy
- **Networks**: built-in chains, custom networks (add/edit/remove), chainlist explorer
- **Dapp connections**: per-origin permissions, connect/disconnect, approval prompts
- **Transactions**: send, status monitoring, history, token and NFT display, swap
- **Security**: password-protected key vault (AES-GCM), auto-lock, per-method unlock policy

## Quick start

```bash
nvm use            # Node version from .nvmrc
pnpm install
cp .env.example .env   # then fill in the keys below
pnpm dev           # runs the extension (WXT) + web app (Vite)
```

Required environment variables (`WXT_*` are bundled into the client (see `wxt.config.ts`)):

| Variable | Purpose |
| --- | --- |
| `WXT_ALCHEMY_API_KEY` | RPC + Account Kit (required for smart accounts) |
| `WXT_ALCHEMY_POLICY_ID` | Gas sponsorship policy |
| `WXT_ANKR_API_KEY`, `WXT_INFURA_API_KEY` | Optional alternate RPC providers |
| `WXT_ALLOW_MAINNET` | Opt in to mainnet networks |
| `WXT_POSTHOG_KEY`, `WXT_POSTHOG_HOST` | Optional analytics (opt-in) |
| `WXT_RPC_PROXY_URL` | Optional RPC proxy; keeps the Alchemy key server-side (see `infra/rpc-proxy`) |
| `WXT_WALLETCONNECT_PROJECT_ID` | Optional WalletConnect (Reown) project id; enables WalletConnect dApps |

Load the dev build in Chrome via `chrome://extensions` → "Load unpacked" → `.output/chrome-mv3` (produced by `pnpm dev:extension`).

## Commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | WXT extension + Vite web servers |
| `pnpm build` | Production extension build, fix-ups, then the Next.js build |
| `pnpm build:extension` | Extension only (`wxt build`) |
| `pnpm zip` | Package the extension zip for the store |
| `pnpm typecheck` | `tsc --noEmit` (see the known baseline below) |
| `pnpm lint` | ESLint |
| `pnpm test` | Unit tests (Vitest) |
| `pnpm test:coverage` | Unit tests with coverage thresholds |
| `pnpm test:e2e` | Playwright e2e against the built extension |

## Architecture

Two UI targets share one codebase: the **browser extension** (popup, approval window, tabs, content scripts, background worker) and a **web app** served by Vite (`web/`), reusing the React Router pages in `src/app`. See [docs/architecture.md](docs/architecture.md) for the layer map (page provider → content-script bridge → background RPC controller → UI) and how storage is split between `local`, `session` and `sync`.

Key directories:

```
src/background/   service worker: RPC controller, approvals, chain validation
src/contents/     content scripts (MAIN-world provider + ISOLATED-world bridge)
src/page-provider/ EIP-1193 provider and EIP-6963 discovery
src/services/     wallet, key vault, signing, transactions, recovery, networks
src/components/   shared UI
src/tabs/         extension tab pages (onboarding, unlock, approval, backup...)
src/app/          shared wallet pages + router (popup and web preview)
web/              Vite web app (landing + wallet preview)
site/             GitHub Pages output (privacy policy)
```

## Testing

- Unit tests: `src/**/*.test.ts` (Vitest, `happy-dom` for the DOM, node for crypto).
- E2E: `e2e/` (Playwright) - loads the built extension, checks the UI renders, the dApp sees the injected provider, the approval page rejects unknown ids, and legacy plaintext keys are migrated on unlock. Build first: `pnpm build:extension && pnpm test:e2e`.
- Manual testing guide: [TESTING_GUIDE.md](TESTING_GUIDE.md). Troubleshooting: [TROUBLESHOOTING.md](TROUBLESHOOTING.md).

### Known limitations

- **Typecheck**: the historical error baseline (86 errors) has been burned down to zero; `pnpm typecheck` is blocking in CI. See [plans/typecheck-baseline.md](plans/typecheck-baseline.md) for the record.
- The background controller is still large; only the pure modules have been split out so far.

## Security

- Private keys are encrypted at rest by a key vault: a per-install data-encryption key (AES-GCM) wrapped by a password-derived key (PBKDF2-SHA256, 100k iterations). The unwrapped key is kept only in memory / `storage.session` while unlocked.
- The wallet locks on idle via a `browser.alarms` timer, and protected RPC methods require an unlocked wallet (the public allowlist lives in `src/background/publicMethods.ts`).
- This code has **not** been audited. Treat it as a learning/testnet wallet.
- Privacy: see [PRIVACY_POLICY.md](PRIVACY_POLICY.md).

### Permissions

The extension requests `storage`, `unlimitedStorage`, `activeTab`, `scripting`, `alarms`, and host access to `http(s)://*/*` and `file://*/*`. Host access is needed to inject the provider into any dApp page and to talk to RPC endpoints; `storage` holds accounts and settings; `alarms` drives auto-lock; `scripting` injects the MAIN-world provider.

## Roadmap and plans

- [ROADMAP.md](ROADMAP.md) - product vision and milestones
- [plans/](plans/) - remediation checklist and technical specifications
- [docs/archive/](docs/archive/) - historical implementation notes

## License

MIT - see [LICENSE](LICENSE). The Wallet Pro name and logo are not covered by the code licence.
