# WXT Migration - Step 0 Baseline

Captured before any migration change on branch `chore/wxt-migration`.

## Gates

| Gate | Command | Result |
| --- | --- | --- |
| Build | `pnpm build:plasmo` | pass |
| Unit tests | `pnpm test` | 51 passed (7 files) |
| E2E | `pnpm test:e2e` | 2 passed (after fixing a harness flake, see below) |
| Lint | `pnpm lint` | 0 errors |
| Typecheck | `pnpm typecheck` | 83 pre-existing errors (expected) |

## Manifest snapshot

`plans/baseline/chrome-mv3-manifest.json` is the production manifest to diff against after the WXT build. Key fields:

- name: `Wallet Pro`, version `0.0.1`, MV3
- permissions: `storage`, `scripting`, `unlimitedStorage`, `activeTab`, `alarms`
- host_permissions: `file://*/*`, `http://*/*`, `https://*/*`
- action.default_popup: `popup.html`
- background.service_worker: `static/background/index.js`

## E2E harness flake (fixed)

`context.serviceWorkers()[0] ?? waitForEvent("serviceworker")` can miss the event when the worker starts between the check and the listener, hanging until the test timeout. Replaced by a race-free `getExtensionId()` poll in `e2e/utils.ts`; the suite then passed 3 consecutive runs.

## Visual baselines

The UI is the brand (see `plans/wxt-migration.md` §0). Eight screenshots at 420x700, light and dark:

```
e2e/visual.spec.ts-snapshots/
  setup-password-{light,dark}-darwin.png
  approval-empty-{light,dark}-darwin.png
  unlock-{light,dark}-darwin.png
  onboarding-{light,dark}-darwin.png
```

Run:

```bash
pnpm test:visual                 # compare
pnpm test:visual -- --update-snapshots   # only when intentionally changing design (not during migration)
```

Notes:

- Snapshots are platform-specific (`-darwin` here). Generate a `-linux` set in CI before enabling this gate there; the test is skipped unless `VISUAL=1`.
- The approval page's light and dark captures are identical, which indicates it does not participate in the app theme. Recorded as a pre-existing design gap, not a migration issue.
- Only state-independent screens are captured. Wallet screens that need live RPC data are covered by the manual both-theme review until RPC responses are mocked.

## WXT prototype result

A WXT build now exists alongside Plasmo (`.output/chrome-mv3`) and passes parity:

- `EXTENSION_PATH=.output/chrome-mv3 pnpm test:e2e` -> smoke + upgrade pass (provider injection, EIP-6963, approval page, key migration).
- `EXTENSION_PATH=.output/chrome-mv3 VISUAL=1 pnpm exec playwright test e2e/visual.spec.ts` -> all 8 light/dark screenshots match the Plasmo baselines.

Entrypoints live in `src/entrypoints/` (popup + one folder per tab + two content scripts + background) and the output keeps the same URLs (`popup.html`, `approval.html`, ...). WXT builds in ~2s vs ~10s for Plasmo.

Real bugs found by the WXT/Rolldown build that Parcel silently shipped:

1. `src/app/components/navigation.tsx` imported `useNetworkType` and `E_NetworkType` twice (this also breaks `next build`).
2. `src/tabs/onboarding.tsx` and `src/tabs/recover.tsx` imported `~components/{SeedPhrase,VerifySeedPhrase,BackupComplete}` instead of `~components/tabs/...`; Parcel externalized them, so those pages had `Cannot find module` at runtime.
3. Browser bundles need `define: { global: "globalThis" }` for a wallet dependency.

Remaining before deleting Plasmo: storage-area migration (`@plasmohq/storage` -> explicit local wrapper), script cutover, tsconfig switch, and removing the Plasmo dependencies.

## Cutover complete

- Plasmo, `@plasmohq/storage` and `scripts/fix-underscore-files.js` removed; `build/` and `.plasmo/` deleted.
- Scripts now use WXT (`dev:extension`, `build:extension`, `zip`); CI and `submit.yml` updated.
- `@plasmohq/storage` replaced by `src/utils/storageArea.ts` (`WalletStorage`), with a verified one-time `sync` -> `local` migration wired into unlock and background startup.
- `tsconfig.json` is standalone (mirrors the previous base, adds WXT types) because WXT's generated config uses `Bundler`/`Preserve` resolution and `strict`, which would surface ~17 pre-existing broken imports and change the gate. Adopting it is a follow-up.
- TypeScript upgraded to 5.9.3 (WXT requires >= 5.4 for `module: Preserve`).

Final gates: `wxt build` pass, `pnpm test` 51 passed, `pnpm test:e2e` 2 passed, visual parity 1 passed, `pnpm lint` 0 errors, `pnpm typecheck` 80 errors (below the 83 baseline).
