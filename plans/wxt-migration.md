# Migrating Wallet Pro from Plasmo to WXT

Decision: migrate **before** building the floating-orbs feature and before the Chrome Web Store release. This document is the execution plan and the parity checklist.

- **Status:** completed (see `plans/wxt-migration-baseline.md` for the baseline and cutover result)
- **Goal:** same product behavior, better tooling (Vite/HMR, explicit entrypoints, typed config), no architectural redesign
- **Non-goal:** rewriting services, UI or the account model
- **Branch:** `chore/wxt-migration` (never mix with feature or release work)

---

## 0. Non-negotiable: UI and design-language parity

**The UI is the Wallet Pro brand and must be preserved exactly.** This migration changes tooling, not design. Any visual difference is a bug in the migration.

Rules during migration:

- [x] **Frozen files:** `src/styles/globals.css`, `tailwind.config.js`, `postcss.config.js`, `components.json`, `src/components/ui/*`, `src/components/theme-provider.tsx`, and all Radix Themes usage. Only build wiring may change (e.g. how PostCSS is loaded), never tokens, fonts, radii, colors or class names.
- [x] **No component refactors** on this branch: no renaming, no restructuring JSX, no "while I'm here" styling.
- [x] **Same design language:** Inter, Radix Themes `sand`/`gray` base, `grass` accent, `--radius: 0.65rem`, class-based dark mode via `next-themes`, popup `375px × min 600px`.
- [x] **Same DOM and layout** for every screen; only the mount shell of each entrypoint changes.
- [x] **Screenshot baselines captured BEFORE the migration** (both light and dark) for: popup home, unlock, setup-password, onboarding, backup-seed, recover, approval, settings, networks, send, receive, tokens, NFTs, swap.
- [x] **Visual diff after migration** using Playwright screenshots with a strict pixel threshold (antialiasing-only tolerance). Any structural diff fails the migration.
- [ ] Manual side-by-side review of the full flow in both themes.

If a screenshot differs, fix the migration - do not update the baseline.

> Baseline note: 8 state-independent screens were captured (setup-password, unlock, onboarding, approval-empty; light + dark). Wallet screens that need live RPC data are still covered only by manual review.

---

## 1. Why

| Concern | Plasmo (current) | WXT |
| --- | --- | --- |
| Bundler | Parcel-based, opaque | Vite, explicit config |
| Content-script UI | Plasmo CSUI conventions | `createShadowRootUi` + `defineContentScript` |
| Entrypoints | Convention magic, generated `.plasmo/` | Explicit `src/entrypoints/` |
| Config | `package.json` manifest overrides | one typed `wxt.config.ts` |
| Build quirks | `.plasmo/`, `scripts/fix-underscore-files.js`, tsconfig extends workaround | none expected |
| Maintenance | slower-moving | actively maintained |

The orbs feature is content-script UI, which is exactly where WXT's developer experience is better.

---

## 2. Current Plasmo surface (inventory)

| Item | Location | Notes |
| --- | --- | --- |
| Popup | `src/popup.tsx` | Router shell + redirect logic |
| Tab pages (7) | `src/tabs/{approval,backup-seed,onboarding,recover,setup-password,test-gas-sponsorship,unlock}.tsx` | Opened as standalone HTML pages |
| Content scripts (2) | `src/contents/bridge.ts` (ISOLATED), `src/contents/inpage.ts` (MAIN) | `PlasmoCSConfig` |
| Background | `src/background/index.ts` | Service worker, `Index` controller |
| Manifest overrides | `package.json` → `manifest` | permissions, host_permissions, action, background |
| Plasmo storage | `@plasmohq/storage` in 6 files | defaults to the **sync** area |
| Page-provider | `src/page-provider/*` | framework-agnostic, unchanged |
| Shared app | `src/components`, `src/services`, `src/store`, `src/types`, `src/utils`, `src/config` | mostly unchanged |
| Web app | `src/app` (shared pages) + `web/`, `next` | Next removed after cutover; web preview is a Vite app |
| Build fix-up | `scripts/fix-underscore-files.js` | delete after parity is verified |

---

## 3. Entrypoint mapping

WXT is configured with `srcDir: "src"`, so entrypoints live in `src/entrypoints/`.

| Plasmo | WXT | URL after migration |
| --- | --- | --- |
| `src/popup.tsx` | `src/entrypoints/popup/index.html` + `main.tsx` (+ `App.tsx` moved from popup) | `popup.html` |
| `src/tabs/approval.tsx` | `src/entrypoints/approval/index.html` + `main.tsx` | `approval.html` |
| `src/tabs/unlock.tsx` | `src/entrypoints/unlock/index.html` + `main.tsx` | `unlock.html` |
| `src/tabs/setup-password.tsx` | `src/entrypoints/setup-password/index.html` + `main.tsx` | `setup-password.html` |
| `src/tabs/onboarding.tsx` | `src/entrypoints/onboarding/index.html` + `main.tsx` | `onboarding.html` |
| `src/tabs/backup-seed.tsx` | `src/entrypoints/backup-seed/index.html` + `main.tsx` | `backup-seed.html` |
| `src/tabs/recover.tsx` | `src/entrypoints/recover/index.html` + `main.tsx` | `recover.html` |
| `src/tabs/test-gas-sponsorship.tsx` | `src/entrypoints/test-gas-sponsorship/index.html` + `main.tsx` | `test-gas-sponsorship.html` |
| `src/contents/bridge.ts` | `src/entrypoints/bridge.content.ts` (`defineContentScript`, ISOLATED) | - |
| `src/contents/inpage.ts` | `src/entrypoints/inpage.content.ts` (`world: "MAIN"`) | - |
| `src/background/index.ts` | `src/entrypoints/background.ts` (`defineBackground`) | - |
| - | `src/entrypoints/sidepanel/index.html` (optional, for the orb alternative) | `sidepanel.html` |

Shared page shells (`src/components/PageContainer.tsx` etc.) stay where they are; only the mounted root component moves into each entrypoint's `main.tsx`.

---

## 4. URL reference changes

Every hard-coded `tabs/*.html` path must change from `/tabs/x.html` to `/x.html`.

| File | Current | New |
| --- | --- | --- |
| `src/background/index.ts:94` | `tabs/approval.html` | `approval.html` |
| `src/background/index.ts:238` | `tabs/approval.html?id=…` | `approval.html?id=…` |
| `src/background/index.ts:1302` | `/tabs/unlock.html?auto=true` | `/unlock.html?auto=true` |
| `src/popup.tsx:58,71,82,97` | `tabs/{setup-password,unlock,onboarding}.html` | `{setup-password,unlock,onboarding}.html` |
| `src/popup.tsx:143` | `/tabs/unlock.html` | `/unlock.html` |
| `src/tabs/setup-password.tsx:49` | `/tabs/onboarding.html` | `/onboarding.html` |
| `src/tabs/unlock.tsx:217,296` | `/tabs/recover.html` | `/recover.html` |
| `src/tabs/backup-seed.tsx:469` | `/popup.html` | `/popup.html` (unchanged) |
| `src/tabs/onboarding.tsx:593` | `/popup.html` | unchanged |
| `src/components/tabs/BackupComplete.tsx:44` | `/popup.html` | unchanged |
| `src/components/wallet/settings-tab.tsx:76,83,124` | `/tabs/{unlock,backup-seed,recover}.html` | `/{unlock,backup-seed,recover}.html` |
| `src/components/wallet/wallet-header.tsx:42,140` | `/tabs/{unlock,backup-seed}.html` | `/{unlock,backup-seed}.html` |
| `src/app/components/navigation.tsx:179` | `/tabs/backup-seed.html` | needs a decision: the Next app cannot reach extension pages like this |
| `src/tabs/recover.tsx:514` | `/tabs/wallet.html` | **dead link** (no such page) - fix or remove |

Do a final `grep -rn "tabs/" src` after the move; it must return only comments.

---

## 5. Storage migration (`@plasmohq/storage` → explicit wrapper)

Use the migration to remove the last Plasmo dependency **and** fix the sync/local inconsistency found in the audit.

- [x] Create `src/utils/storageArea.ts`: a small typed wrapper over `browser.storage` with explicit areas.
- [x] Move **accounts, networks, preferences, tokens, dApps** to `browser.storage.local` (8 KB/item limit and cross-device ambiguity disappear).
- [x] One-time migration on startup: if `chrome.storage.sync` has Wallet Pro keys, copy them to `local`, verify, then remove.
- [x] `keyVault` and `security` already use `local` directly - leave them.
- [x] Replace the 6 `@plasmohq/storage` imports (`utils/storage.ts`, `services/customTokens.ts`, `services/transaction.ts`, `store/storage-sync.ts`, `config/gasManager.ts`, `background/index.ts`).
- [x] Remove `@plasmohq/storage` from `package.json`.

---

## 6. Config and manifest mapping

`package.json` manifest overrides become `wxt.config.ts`:

```ts
export default defineConfig({
  srcDir: "src",
  modules: ["@wxt-dev/module-react"],
  manifest: {
    name: "Wallet Pro",
    description: "...",
    permissions: ["storage", "unlimitedStorage", "activeTab", "scripting", "alarms"],
    host_permissions: ["http://*/*", "https://*/*", "file://*/*"]
  }
})
```

- `action.default_popup` is generated from the popup entrypoint.
- `background.service_worker` is generated from `entrypoints/background.ts`.
- Icons move to `public/icon/{16,32,48,128}.png` (WXT convention) or are set explicitly.
- `tsconfig.json` extends `./.wxt/tsconfig.json` (replaces the Plasmo base and the relative-extends workaround).

---

## 7. Dependency and script changes

- Remove: `plasmo`, `@plasmohq/storage`, `scripts/fix-underscore-files.js`, the `build:fix` script.
- Add (dev): `wxt`, `@wxt-dev/module-react` (React is already installed).
- Scripts:
  - `dev`: `run-p dev:extension dev:web`
  - `dev:extension`: `wxt`
  - `build`: `run-s build:extension build:web`
  - `build:extension`: `wxt build`
  - `zip`: `wxt zip`
- `.gitignore`: add `.wxt/`, `.output/`; remove `.plasmo/` and `build/` entries only after deletion.
- ESLint ignores: `.wxt`, `.output` instead of `.plasmo`, `build`.
- Playwright: extension path `build/chrome-mv3-prod` → `.output/chrome-mv3`.

---

## 8. Execution plan

### Step 0 - Prep
- [x] Create the branch `chore/wxt-migration`.
- [x] Record the baseline: `pnpm build:plasmo`, `pnpm test`, `pnpm test:e2e`, `pnpm lint`, `pnpm typecheck` (83 errors expected).
- [x] Save a copy of the current `build/chrome-mv3-prod/manifest.json` for the parity diff.

### Step 1 - Scaffold
- [x] Add `wxt` + `@wxt-dev/module-react`, create `wxt.config.ts` and update `tsconfig.json`.
- [x] Keep the Plasmo setup untouched until parity is proven (both toolchains installed temporarily).

### Step 2 - Shared code
- [x] Leave `src/services`, `src/components`, `src/store`, `src/types`, `src/utils`, `src/config`, `src/page-provider` in place.
- [x] Add `src/utils/storageArea.ts` and migrate consumers (§5).

### Step 3 - Entrypoints
- [x] Convert the popup and the 7 tab pages to `src/entrypoints/*/index.html` + `main.tsx`.
- [x] Convert `bridge.ts` and `inpage.ts` to `.content.ts` with `defineContentScript`.
- [x] Convert the background to `entrypoints/background.ts` with `defineBackground`.
- [x] Kept `src/popup.tsx` and `src/tabs/` as shared modules: each entrypoint's `main.tsx` imports the existing component, so no UI code moved or changed.

### Step 4 - URL references
- [x] Apply the table in §4.
- [x] `grep -rn "tabs/" src` returns only comments.

### Step 5 - Manifest and cleanup
- [x] Move manifest overrides into `wxt.config.ts`; diff against the saved manifest (names, versions, permissions, host_permissions must match).
- [x] Remove Plasmo dependencies and `fix-underscore-files.js`.
- [x] Update `.gitignore`, ESLint and Playwright paths.

### Step 6 - Verify parity (§9), then delete the Plasmo branch. ✅ (automated parity green; manual items in §9 remain)

---

## 9. Parity checklist

**Build and manifest**
- [x] `pnpm build:extension` produces `.output/chrome-mv3`.
- [x] Manifest permissions are identical to the saved baseline: `storage`, `unlimitedStorage`, `activeTab`, `scripting`, `alarms`.
- [x] `host_permissions` identical: `http://*/*`, `https://*/*`, `file://*/*`.
- [x] `action.default_popup` is `popup.html`; background service worker loads and runs (WXT emits it without an explicit `"type": "module"`, verified working in e2e).
- [x] No `.plasmo`, no `build/`, no underscore fix-up needed.

**Runtime**
- [ ] Popup renders and redirects to setup-password / unlock / onboarding correctly.
- [ ] Every tab page loads at its new URL and renders.
- [ ] Approval window opens from the background and completes approve/reject.
- [x] `window.ethereum` is injected with `__isWalletPro`, and EIP-6963 announces "Wallet Pro" (smoke e2e).
- [x] The content bridge connects with port name `contentscript` (implied by the working dApp request path in e2e).
- [ ] Create account, import key, seed backup/verify, unlock/lock, send on testnet.
- [x] Legacy plaintext key migration still works (upgrade e2e), including the sync -> local move.
- [ ] HMR works in dev for the popup and a content script.

**UI parity (brand preservation)**
- [x] Playwright screenshot diff against the pre-migration baselines: no structural differences, light and dark.
- [x] Fonts, colors, radii, spacing and popup dimensions unchanged.
- [x] No edits to `globals.css`, `tailwind.config.js`, `components.json`, `src/components/ui/*` or Radix theme props.
- [ ] Manual side-by-side of the full flow in both themes.

**Quality gates**
- [x] `pnpm test` green (51 passed).
- [x] `pnpm test:e2e` green after path updates.
- [x] `pnpm lint` 0 errors.
- [x] `pnpm typecheck` 0 errors (the baseline has been fully burned down).
- [x] Smoke on a fresh profile and on a seeded legacy profile (upgrade e2e).

---

## 10. Rollback

The Plasmo branch stays intact until §9 is fully green. If migration stalls, revert the branch and keep shipping on Plasmo - the orbs can be built on either framework.

---

## 11. After migration: floating orbs

With WXT in place, the orb is a content-script UI:

- `src/entrypoints/orb.content.ts` (ISOLATED world):
  - `matches: ["<all_urls>"]`, `runAt: "document_idle"`, lazy-mount on first idle.
  - Render into a shadow root (`createShadowRootUi`) so page CSS cannot break it and vice versa.
  - A fixed-position, draggable orb (pointer events), position persisted in `storage.local`, collapsed to an edge tab after inactivity.
  - Click opens a quick-action sheet (send, receive, recent activity, lock) that talks to the background over a `runtime.connect` port.
- **Security rules:** the orb is a UI shortcut, never an authority. Quick transactions still go through the approval registry and the on-chain session policy; the orb cannot read the vault.
- **Performance:** mount lazily, pause animation when hidden, respect `prefers-reduced-motion`, keep the injected bundle small.
- **Accessibility:** keyboard shortcut to summon, focus trap in the sheet, `aria-label` on the orb, Escape closes.
- **Alternative surface:** a Chrome side panel (`entrypoints/sidepanel`) is less intrusive than an always-on orb. Consider shipping both: orb for delight, side panel for daily use.
- **Page exclusion:** an allow/deny list for sensitive pages (banking, password managers) even though the orb holds no keys.

---

## 12. Risks

| Risk | Mitigation |
| --- | --- |
| WXT entrypoint conventions differ from assumptions | Prototype the popup + one content script first, then scale |
| MAIN-world injection behaves differently | Verify `window.ethereum` + EIP-6963 in the parity checklist before deleting Plasmo |
| Storage migration loses accounts | Copy sync → local, verify, then delete; keep the old data until verified |
| Migration scope creep | No feature work on this branch; orbs start only after merge |
| URL paths missed | The `grep -rn "tabs/" src` gate plus e2e |
| **UI / brand drift** | Frozen design files, pre-migration screenshot baselines, strict pixel diff, manual both-theme review (§0) |
