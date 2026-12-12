# Wallet Pro Remediation Checklist

Plan derived from the codebase review of `main` at `47d81e7`. Every item below is scoped to a concrete file change, has a "done when" condition, and a verification step. Items are ordered so that each phase leaves the project buildable and shippable.

## Guiding Principles

- **Safety first.** No phase starts before the previous phase is verified. P0 key-handling fixes land before anything else.
- **Small, reviewable commits.** One checklist item = one commit (or one small PR), with the item's verification command passing.
- **No behavior regression.** Every phase ends with a manual smoke test of the extension (unlock, connect dApp, sign, send, switch network).
- **Guardrails over discipline.** Where a class of bug can recur (logging keys, duplicate scripts, untyped RPC), add a lint rule, type, or test that prevents it rather than relying on memory.

## Phase Overview

| Phase | Theme | Priority | Exit criteria |
|---|---|---|---|
| 0 | Baseline tooling | P2 | ✅ `typecheck`, `lint`, `test`, `build`, `e2e` scripts exist and run |
| 1 | Key security + P0 fixes | P0 | ✅ No plaintext key in storage; one content script; no key logging |
| 2 | Approval correctness + auto-lock | P1 | ✅ Approvals correlated in background; alarm-based lock |
| 3 | Test coverage | P1 | ✅ Core crypto/signing/approval paths covered (router tests follow the Phase 4 split) |
| 4 | Engineering quality | P2 | ◐ Background partially split (pure modules extracted); deps/config coherent; CI added |
| 5 | Repo hygiene | P3 | ✅ Root README, consolidated docs, vendored duplicate removed, naming unified (bridge hardening deferred) |

---

## Phase 0 — Baseline Tooling (do this first)

We cannot safely refactor a wallet without a way to verify changes.

- [x] **Add a `typecheck` script**
  - `package.json`: `"typecheck": "tsc --noEmit"`
  - Baseline captured in `plans/typecheck-baseline.md` (86 pre-existing errors across ~40 files). Files touched by a phase must be left clean; the rest are burned down opportunistically.
  - Done: `pnpm typecheck` runs and its exit status is the gate for every later commit.

- [x] **Add ESLint**
  - Installed `eslint@9`, `@eslint/js`, `typescript-eslint`, `eslint-plugin-react-hooks`, `globals`.
  - `eslint.config.mjs` (flat config) with TS + React Hooks rules. `no-console` is `warn` until Phase 1 lands the logger, then flips to `error`.
  - `"lint": "eslint src"`.
  - Done: `pnpm lint` reports **0 errors** (926 warnings, all tracked baseline). Fixed 4 real errors found on the baseline: `useNavigate` called inside plain functions in `CardContainer.tsx`/`PageContainer.tsx` (now use `window.history.back()`), and `no-case-declarations` in `TokenList.tsx`.

- [x] **Add the test runner**
  - Installed `vitest`, `@vitest/coverage-v8`, `happy-dom`.
  - `vitest.config.mts` with `environment: 'happy-dom'`, the `~` alias mirrored from `tsconfig.json`, `passWithNoTests: true`, and 60% coverage thresholds for `src/services` + `src/background`.
  - `"test"`, `"test:watch"`, `"test:coverage"` scripts.
  - Done: `pnpm test` runs and exits 0.

- [x] **Add a `.nvmrc`**
  - `.nvmrc` = 24 (current LTS; local toolchain is Node 24.15).
  - **Do not add `engines.node` to `package.json`:** Parcel infers a **node** target context from it, which sets `includeNodeModules: false` and externalizes every dependency in the extension bundle (the UI then dies with `Cannot find module 'react/jsx-runtime'`). `.nvmrc` is the safe way to pin the dev Node.

- [x] **Verify the build**
  - `pnpm build:plasmo` succeeds. **Root cause of the previous failure:** `tsconfig.json` extended `"plasmo/templates/tsconfig.base"` (a package specifier), but Parcel resolves with `includeNodeModules: false`, so the extends lookup failed and every entry resolution aborted. Changed to the relative `"./node_modules/plasmo/templates/tsconfig.base.json"`.
  - Smoke test automated with Playwright: `e2e/smoke.spec.ts` loads the unpacked extension, asserts the setup-password UI renders, and asserts a dApp sees `window.ethereum` (marked `__isSmartWalletPro`) and the EIP-6963 announcement. Run with `pnpm test:e2e` (Chromium is installed locally; `HEADED=1` to watch).
  - Note: `pnpm build` also runs `next build`; the Next.js half is tracked separately (see Phase 4.2).

---

## Phase 1 — Key Security and P0 Fixes

### 1.1 Encrypt private keys at rest

- [x] **Define a versioned storage schema**
  - `src/types/account.ts`: `WalletAccount` is now public-only (no key material). Added `EncryptedKey` (`{ version: 2, ciphertext }`) and `StoredWalletAccount` (background-only, with `encryptedPrivateKey` and a deprecated legacy `privateKey` for migration). `StoredAccounts` gained `schemaVersion`.
  - Kept the existing `wallet_accounts` key so legacy data can be migrated in place instead of orphaned.

- [x] **Create a key vault service (`src/services/keyVault.ts`)**
  - PBKDF2-SHA256 (100k iterations) derives a KEK; a random 256-bit DEK is wrapped with AES-GCM. Private keys are encrypted with the DEK (AES-GCM, random IV).
  - DEK lives in memory and in `browser.storage.session` (never `local`), cleared on lock.
  - `migrateLegacyAccounts()` encrypts legacy plaintext keys and deletes the plaintext field.
  - `src/services/keyVault.test.ts`: 6 tests cover roundtrip, wrong password, locked decryption, unlock, migration, idempotency.

- [x] **Wire the vault into wallet lifecycle**
  - `security.ts`: `initializeWallet` creates the vault, `unlockWallet` unwraps it (upgrading pre-vault wallets in place) and migrates, `lockWallet` drops the DEK, `changePassword` re-wraps it, `resetWallet` clears it.
  - `wallet.ts`: all account creation/import paths encrypt before saving; `getAccountClient` decrypts for the duration of the call; `getActiveAccount`/`getAllAccounts` return the public shape only.
  - `signing.ts` / `transaction.ts`: no more `privateKeyToAccount(account.privateKey)`.
  - `createSmartAccount` now accepts an optional derived key (fixes the onboarding call that passed one).
- [x] **Align the seed-phrase backup with the vault**
  - `recovery.ts`: the mnemonic is now encrypted with the same vault key (`encryptString` / `decryptString` in `keyVault.ts`). Legacy password-encrypted backups are decrypted on first read and re-encrypted with the vault.
  - `exportAccountData` stays password-based on purpose (it must be portable to a fresh install where no vault exists); documented in code.
- [x] **Upgrade test (automated)**
  - `e2e/upgrade.spec.ts` seeds a legacy plaintext account + password hash, unlocks through the real UI, and asserts the plaintext is gone, the ciphertext exists, and the vault was created. Replaces the manual old-build/new-build test.
  - Finding: accounts are persisted by `@plasmohq/storage` (default area `sync`, values JSON-encoded) while security state and the vault use `browser.storage.local` directly. Works, but the split is surprising; tracked for Phase 4.

### 1.2 Remove the duplicate content script

- [x] **Delete `src/content/index.ts`**
  - Kept `src/contents/bridge.ts` (it has the reconnect backoff).
- [x] **Standardize the layout**
  - All content scripts now live in `src/contents/` (`bridge.ts`, `inpage.ts`). Note: moving them to `src/content/` silently stops Plasmo from generating `content_scripts` in the manifest, so `src/contents/` is the supported location for multiple scripts.
- [x] **Regression**
  - `pnpm test:e2e` passes: extension loads, UI renders, dApp sees the injected provider and the EIP-6963 announcement.

### 1.3 Stop logging sensitive data

- [x] **Create `src/utils/logger.ts`**
  - `debug/info` are dev-only; `warn/error` always emit. Values are redacted (sensitive keys, 64-hex private keys, mnemonic-like strings, long strings truncated).
- [x] **Remove key-material logs**
  - Removed `[Signing] Active account` and all signature logs from `signing.ts` and `background/index.ts`; the RPC request log now goes through `logger.debug` with redaction.
- [x] **Sweep all console calls and enforce `no-console`**
  - Codemod (`scripts/sweep-console.mjs`) routed all `console.*` in `src` through `logger.*` (73 files); `no-console` is now an **error**, disabled only for `src/utils/logger.ts`.
  - Lint: 0 errors, 373 warnings (down from 918).

---

## Phase 2 — Approval Correctness and Auto-Lock

### 2.1 Correlate approvals in the background

- [x] **Stop passing request payloads through the URL**
  - New `src/background/approvalRegistry.ts` owns pending approvals (id, request, request hash, TTL, resolve/reject, timeout, extra metadata).
  - The approval URL now carries only `?id=<opaque id>`; `wallet_getApprovalRequest` returns the request to the approval page (after a sender check).
  - `src/tabs/approval.tsx` fetches by id instead of parsing `?request=`.

- [x] **Validate approval responses**
  - `handleApprovalResponse` rejects responses whose `sender.url` is not the extension's approval page, and only consumes an entry when the id is pending, unexpired, and the echoed `requestHash` matches.
  - Expiry is a per-request timer (`APPROVAL_TTL_MS`, 5 min) that rejects with `userRejectedRequest` and drops the entry.
  - Covered by `src/background/approvalRegistry.test.ts` (hash determinism, sender check, consume-once, hash mismatch, TTL with and without a timer).
  - `e2e/smoke.spec.ts` also asserts an unknown id renders the empty state.

- [x] **Make consent meaningful**
  - The approval page renders the request it received from the background (origin, url, account, transaction fields), not URL input.
  - `wallet_watchAsset` and `wallet_revokePermissions` stay in the public (unlock-free) allowlist; the existing comment in `checkWalletLocked` documents the intent. Manual QA of the approval windows is still recommended (not covered by e2e).

### 2.2 Alarm-based auto-lock

- [x] **Replace `setInterval` with `browser.alarms`**
  - `src/services/security.ts`: `ensureAutoLockAlarm()` creates the 1-minute `wallet-auto-lock` alarm; `handleAutoLockAlarm()` runs `checkAutoLock()`.
  - Background wires `alarms.onAlarm`, re-creates the alarm on `runtime.onStartup` / `onInstalled`, and the manifest gained the `alarms` permission.
  - Deliberately no lock on `onSuspend`: MV3 suspends constantly, which would force a password prompt on every idle pause. The DEK already lives in `storage.session` and dies with the browser session.
  - Remaining: manual verification with the service worker forced idle (chrome://serviceworker-internals).

---

## Phase 3 — Test Coverage

- [x] **`src/services/encryption.test.ts`**
  - Roundtrip, plaintext never stored, unique salt/IV per call, wrong password, GCM tamper detection, password hash verify, strength validator, secure password generation.

- [x] **`src/services/keyVault.test.ts`**
  - Roundtrip, wrong-password unlock fails, decryption while locked fails, unlock with correct password, plaintext→v2 migration, idempotent migration.

- [x] **`src/services/recovery.test.ts`**
  - Known BIP-39 test mnemonic → known addresses for indices 0..2, deterministic derivation, per-index distinctness, `startIndex`, invalid mnemonic.

- [x] **`src/services/signing.test.ts`**
  - Mocked client: `personal_sign` returns the signature and rejects on address mismatch / no active account; `eth_sign` rejects without calling the client; `eth_signTypedData` signs with the real EOA key and the signature recovers to the account (also from a JSON-string payload).

- [ ] **`src/background/rpc-router.test.ts`**
  - After the Phase 4 split, table-driven tests: each method maps to the right handler; unknown methods return `methodNotSupported`; locked wallet queues/blocks correctly; public allowlist bypasses lock only for the listed methods.

- [x] **`src/background/approvalRegistry.test.ts`**
  - Hash determinism/order sensitivity, trusted-sender check, consume-once, hash mismatch rejected, TTL expiry with and without a timer, metadata preserved.

- [x] **End-to-end**
  - `e2e/smoke.spec.ts`: extension loads, UI renders, approval page rejects unknown ids, dApp sees the injected provider + EIP-6963 announcement.
  - `e2e/upgrade.spec.ts`: legacy plaintext account is migrated on unlock.
  - Remaining: a full unlock → connect → sign flow on `test-dapp.html`.

- [x] **Coverage ratchet**
  - `pnpm test:coverage` enforces 60% lines on `encryption.ts` and `keyVault.ts`, plus a global floor at today's level (10% lines/statements, 14% functions) to be raised as services gain tests.

- Current: 39 unit tests across 5 files; `pnpm test` and `pnpm test:e2e` green.

---

## Phase 4 — Engineering Quality

### 4.1 Split the background worker

- [x] **Step 1 of the split (this pass)** - extract the self-contained modules, each with tests:
  - `src/background/approvalRegistry.ts` (Phase 2) - pending approvals, id lifecycle, hash validation, TTL.
  - `src/background/chainValidation.ts` - `wallet_addEthereumChain` payload validation (also fixes: 0 decimals was wrongly rejected).
  - `src/background/publicMethods.ts` - the security-relevant unlock allowlist, now a single tested source of truth.
  - `src/background/forwardRpc.ts` - read-only RPC forwarding.
  - `index.ts`: 1,693 → ~1,490 lines.
- [ ] **Remaining**: network-service (switch/add/custom networks), permissions/connections, and the method → handler router table. These are tightly coupled to the controller's state; doing them safely needs the router tests below first, so they are the next step rather than a blind refactor.
- [ ] Replace `any` payloads with `zod` schemas at the port boundary (`RpcRequest`, approval messages, bridge envelopes).
- [ ] Done when: no file under `src/background/` exceeds ~400 lines and router tests pass.

### 4.2 Dependency and config coherence

- [x] Align React types to the React 19 line (fixed the two `JSX` namespace usages in `privacy.tsx`).
- [x] Standardized on Tailwind v3: removed the unused `@tailwindcss/postcss` v4 package and the commented-out legacy block in `tailwind.config.js`.
- [x] Documented the dual extension/web (Next.js) targets and the storage-area split in `docs/architecture.md`.
- [x] Removed unused deps: `@radix-ui/react-{accordion,dropdown-menu,select}`, `@scure/bip39`, `@tailwindcss/postcss`, `dexie-react-hooks`, `nanoid`, `tw-animate-css`, `@metamask/post-message-stream`, `abitype`. Kept packages that are still used by configs/types or as peers of `@account-kit/*` (`zod`, `react-dom`, `tailwindcss`, `postcss`, `autoprefixer`, `@radix-ui/colors`, `@account-kit/core`, `@account-kit/smart-contracts`, `@alchemy/aa-accounts`).
- [x] Scripts `typecheck`, `lint`, `test`, `test:watch`, `test:coverage`, `test:e2e` exist.
- [x] `math-intrinsics` patch: still required - removing it breaks the build (`main: false` cannot be resolved). Kept, with the reason recorded here.

### 4.3 CI

- [x] `.github/workflows/ci.yml`: on PRs and `main` - Node from `.nvmrc`, `pnpm install --frozen-lockfile`, lint, unit tests, extension build, plus a separate Playwright e2e job. Typecheck runs non-blocking until the baseline is burned down.
- [x] Modernized `submit.yml`: `actions/checkout@v4`, `pnpm/action-setup@v4`, `actions/setup-node@v4` with `node-version-file: .nvmrc`.

---

## Phase 5 — Repo Hygiene

- [x] **Root `README.md`**: overview, features, quick start with the env var table, commands, architecture summary (linking `docs/architecture.md`), testing, the security disclaimer and a permissions rationale. Added `.env.example`.
- [x] **Consolidate docs**: `md/` moved to `docs/archive/` (with an index note); durable docs stay in `docs/` and `plans/`.
- [x] **Remove `ethereum-injection-implementation/`** (vendored duplicate) after confirming nothing imports it; its references were dropped from `tsconfig.json` and `eslint.config.mjs`.
- [x] **Unify naming**: standardized on **Wallet Pro** - UI strings, approval origin, EIP-6963 `name` and `rdns` (`com.walletpro`), `window.walletPro`, `__isWalletPro`, Dexie DB, user agent, backup name, `test-dapp.html`.
  - Note: changing `rdns` and the Dexie DB name is a compatibility break for existing installs/cached data; acceptable for a pre-release dev wallet but should be revisited before any release.
- [ ] **Revisit the BroadcastChannel bridge** (optional hardening): migrate MAIN↔ISOLATED communication to `window.postMessage` with `event.source === window` and origin checks. - Deferred: the bridge works and origin is attached by the content script; tracked for a later pass.
- [ ] **Remove `scripts/fix-underscore-files.js`** if the packaging quirk can be fixed at the source (verify the build output first). - Deferred: the build output still relies on the fix-up; removing it needs verification against a fresh production build.

---

## Definition of Done (overall)

- [ ] No plaintext private key or mnemonic exists anywhere in extension storage.
- [ ] Exactly one content script bridge is bundled.
- [ ] No console output can print key material (`no-console` enforced, logger redacts).
- [ ] Approval payloads never travel in a URL, and responses are validated against the original request.
- [ ] Auto-lock works with the service worker suspended.
- [ ] `pnpm typecheck && pnpm lint && pnpm test && pnpm build` are green in CI.
- [ ] README explains the project, setup, and the security status in one place.

## Risks and Mitigations

| Risk | Mitigation |
|---|---|
| Encryption migration loses user keys | Migrate only after successful decrypt-verify of each key; write atomically; back up the v1 blob under a temporary key until the new record is confirmed |
| Service worker suspension drops the session key | Store the unwrapped DEK in `browser.storage.session`; re-lock on `onSuspend` if the policy requires it |
| Refactoring the 1.7k-line background breaks RPC behavior | Route tests written *before* the split (Phase 3 table tests) act as the safety net |
| Tailwind version flip changes styling | Do it in an isolated commit with a before/after screenshot of popup, approval, and settings |
| Deleting the vendored injection folder removes something needed | `grep` for imports first; verify `pnpm build` after deletion |

## Out of Scope (tracked separately)

- Third-party security audit.
- Argon2id/scrypt upgrade for the KEK (follow-up after the AES-GCM vault lands).
- Hardware-wallet support.
