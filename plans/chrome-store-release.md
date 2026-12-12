# Chrome Web Store Release Flow

Grounded in the current state: testnet-first wallet, MV3, WXT output, 92 dependency advisories (0 critical), 80 type errors. Treat this as a staged pipeline with hard gates between stages.

---

## Stage 0 — Decide the release scope (1 hour)

**Recommendation:** ship v0.1.0 as a *testnet-only developer wallet*. Mainnet stays environment-gated and off in the store build.

- [ ] Confirm: testnet-only, no fiat on-ramp, no custody claims.
- [ ] Confirm the extension name/description and version (`0.0.1` → `0.1.0`).
- [ ] Create a GitHub milestone `v0.1.0` and a release checklist issue.

**Gate:** written scope in the README.

---

## Stage 1 — Release blockers (engineering, ~1–2 weeks)

These come straight from the audit and are non-negotiable before submission.

### Security / dependencies
- [x] Upgraded `next` to 15.5.29, then removed Next.js entirely in favour of a Vite web app (`web/`). Re-ran `pnpm audit`.
- [x] Force-patch `@hpke/core` (critical nonce reuse via turnkey → hpke-js) to 1.10.1 with a pnpm override.
- [x] Remove unused Account Kit packages (`@account-kit/core`, `@account-kit/smart-contracts`, `@alchemy/aa-accounts`), which dropped the React Native peer chain.
- [x] Override `@posthog/core>cross-spawn` to 7.1.2.
- [x] Triage the remaining advisories. **Result: 92 -> 5 (0 critical, 0 high, 4 moderate, 1 low).**
  - React Router 6 -> **7.18.7** (fixes the XSS open-redirect and the ReDoS high).
  - Upgraded direct deps: `axios` 1.22.0, `postcss` 8.5.34, `zod` 4.6.7.
  - Scoped pnpm overrides: `ws` (8.23.0 / 7.5.14), `nanoid` 3.3.18, `browserslist` 4.28.7, `preact` 10.27.3, `js-cookie` 3.0.7, `form-data` 4.0.6, `source-map-js` 1.2.2, `@account-kit/logging>uuid` 11.1.1, `posthog-js>fflate` 0.8.3, `bn.js` 5.2.3.
  - **Accepted (documented):**
    - `elliptic` 6.6.1 (low) - no patched release exists.
    - `uuid` 8.3.2 (moderate) - transitive in the Solana/Jayson stack; the fix is a major jump not used by the signing path.
    - `stream-json` 1.9.1 x3 (moderate) - patch requires a 1.x -> 3.x major in Jayson; not in the signing path.
- [ ] Rotate any keys that have ever lived in a dev `.env`.

### Secrets in the shipped bundle
- [x] The Alchemy key is no longer shipped. The RPC proxy is deployed in the `walletpro` account at `https://walletpro-rpc-proxy.walletpro.workers.dev` (Cloudflare Worker, allowlisted JSON-RPC methods, CORS for extension origins, key stored as a Worker secret). `WXT_RPC_PROXY_URL` is set in `.env`, and the built extension contains **no** copy of the Alchemy key (verified by searching the production build).
  - Rate limiting: 120 req/min per IP plus server-side origin rejection (deployed).
  - Follow-up: **rotate the Alchemy key** (it existed in earlier dev builds) - requires the Alchemy dashboard and updating the Worker secret.
- [x] PostHog is opt-in and gated; its key is only used after consent.

### Correctness
- [x] Burn down the TypeScript errors: `pnpm typecheck` is now at **0 errors** (from 86) and `pnpm build:web` succeeds.
- [x] Make typecheck blocking in CI.
- [x] Move accounts off the 8 KB `chrome.storage.sync` item limit (migrated to `storage.local` with a verified one-time sync migration).
- [ ] Finish the background split or at least add router tests.

### Privacy / consent
- [x] Add an analytics opt-in (default off, toggle in Settings > Preferences) and gate `posthog.capture` behind it (`src/services/analytics.ts`, 5 unit tests).
- [x] Update the privacy policy to match exactly what is collected (opt-in analytics, off by default).

### Hardening
- [x] Removed the unconditional 30s storage keepalive. The worker is now only kept alive while an approval is pending (`startApprovalKeepAlive`), since that in-memory resolver is the only state suspension would lose.
- [ ] Confirm auto-lock with the service worker forced idle.
- [ ] Re-evaluate the `rdns` change (it breaks existing installs).

**Gate:** `pnpm typecheck && pnpm lint && pnpm test && pnpm test:e2e && pnpm audit --prod` all clean or explicitly accepted with reasons.

---

## Stage 2 — QA and release candidate (~1 week)

- [ ] Full manual test matrix against the production build (`.output/chrome-mv3`): onboarding, create/import account, backup + verify seed, unlock/lock, send on testnet, swap, network switch, add custom network, connect dApp, approve/reject connect, sign, send transaction, disconnect, auto-lock.
- [ ] Test on Chrome stable and one Chromium-based browser (Edge/Brave).
- [ ] Test a **fresh profile** and an **upgrade** from the previous build (the upgrade e2e already covers key migration).
- [ ] Test with a locked wallet, wrong password, no network, and a slow RPC.
- [ ] Run a Lighthouse pass on the popup and the web app.
- [ ] Tag `v0.1.0-rc1`.

**Gate:** every matrix row passes or has a filed issue classified as non-blocking.

---

## Stage 3 — Store assets and listing (~2–3 days)

- [ ] **Developer account:** register at the Chrome Web Store Developer Dashboard ($5 one-time), enable 2FA.
- [x] **Icon:** 128×128 PNG (`assets/icon128.png`).
- [ ] **Store icon / tile:** 128×128 (`assets/icon128.png`) done; promo tile 440×280 rendered at `assets/promo-tile-440x280.png` (source `assets/promo/promo-tile.html`, `node scripts/render-promo.mjs`).
- [ ] **Screenshots:** at least 1, ideally 4–5, 1280×800 (or 640×400): home, send, networks, approval, settings.
- [x] **Description:** short (≤ 132 chars) and full - drafted in `docs/store-listing.md`.
  - Short: "An open-source Ethereum wallet for developers and testers."
  - Full: what it does, testnet focus, open source, no account required.
- [x] **Category:** Developer Tools.
- [ ] **Privacy policy:** the page is generated from `PRIVACY_POLICY.md` into `site/` and deployed to GitHub Pages by `.github/workflows/pages.yml`. Remaining: enable Pages (Source: GitHub Actions) and confirm `https://copy-labs.github.io/wallet-pro/privacy.html`.
- [x] **Permission justifications** (required by the dashboard) - drafted in `docs/store-listing.md` §3:
  - `storage` / `unlimitedStorage`: accounts, settings, encrypted keys.
  - `alarms`: idle auto-lock.
  - `scripting`: inject the MAIN-world provider.
  - `activeTab`: connect to the current dApp tab.
  - host permissions: the wallet must inject into any dApp page and reach user-selected RPC endpoints.
- [x] **Data usage disclosure:** drafted in `docs/store-listing.md` §4 (analytics opt-in, no sale of data, single purpose).
- [x] **Remote code:** declare none (all code ships in the bundle).

**Gate:** listing preview looks complete; no placeholder screenshots.

---

## Stage 4 — Package and submit

```bash
pnpm build:extension     # wxt build -> .output/chrome-mv3
pnpm zip                 # wxt zip   -> .output/*-chrome.zip
```

- [ ] Verify `.output/chrome-mv3/manifest.json`: name, version, description, permissions, no dev host.
- [ ] Load the unzipped build one last time in a clean profile.
- [ ] Upload the zip in the dashboard.
- [ ] Fill in the listing + privacy questionnaire.
- [ ] Submit for review.

**Review:** expect a few days to a few weeks. New developer accounts and wallets (sensitive category) get extra scrutiny. Respond to review feedback with concrete changes.

---

## Stage 5 — Post-release

- [ ] Smoke-test the published build.
- [ ] Monitor issues and the dashboard for policy notices.
- [ ] Keep a rollback plan (the previous zip) and a versioned changelog.
- [ ] Automate future releases with the existing `submit.yml` workflow (secrets, `pnpm build:extension`, `pnpm zip`, `PlasmoHQ/bpp`).
- [ ] Schedule dependency auditing (weekly `pnpm audit` in CI).

---

## Release definition of done

| Requirement | Status today |
| --- | --- |
| No critical dependency advisories | ✅ 0 critical/high (4 moderate, 1 low accepted) |
| Typecheck + build pass | ✅ 0 errors |
| Security audit | ❌ none |
| Consent-based analytics | ❌ none |
| Account storage within limits | ✅ local storage |
| Store assets | ❌ none |
| Privacy policy URL | ⚠️ exists as a file |
| Testnet-only scope | ✅ environment-gated |

Realistic estimate: **3–5 weeks of engineering plus store review** for a testnet-only v0.1.0, assuming no new features.
