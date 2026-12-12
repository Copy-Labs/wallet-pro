# Post-Remediation Audit

Re-audit after Phases 0–5, checked against the original review and for regressions introduced by the fixes.

## Verified fixed

| Original finding | Evidence |
| --- | --- |
| Private keys stored in plaintext | `WalletAccount` has no key fields; keys are encrypted by the vault; `e2e/upgrade.spec.ts` proves legacy plaintext is migrated and removed |
| Duplicate content scripts | `src/contents/` contains exactly `bridge.ts` + `inpage.ts`; one `content_scripts` entry in the manifest |
| Approval payloads in URLs | Only `tabs/approval.html?id=<id>`; requests fetched through `wallet_getApprovalRequest`; responses validated by sender + request hash |
| `setInterval` auto-lock | `browser.alarms` with `wallet-auto-lock`, re-created on startup/install, `alarms` permission added |
| Key material in logs | No `console.*` outside `src/utils/logger.ts`; logger redaction verified (sensitive keys, 64-hex keys, mnemonics) |
| Unused/incoherent deps | 10 unused packages removed, React types aligned to v19, Tailwind standardized on v3 |
| No CI | `.github/workflows/ci.yml` (lint, unit, build, e2e) |
| Doc sprawl / no README | Root `README.md`; `md/` archived under `docs/archive/` |
| Vendored duplicate | `ethereum-injection-implementation/` removed |
| Naming drift | Unified on "Wallet Pro" (`rdns`, `window.walletPro`, `__isWalletPro`, UI strings) |

## Newly found and fixed in this audit

- `src/services/connectedDApps.ts` imported `getStoredAccounts` from `~services/wallet`, which never exported it (dead import, type error, would throw if used). Removed.
- `src/store/storage-sync.ts` pushed full stored account records (including `encryptedPrivateKey`) into the Zustand UI store. Now maps through `toPublicAccount`.
- `createSmartAccount`, `importAccountFromPrivateKey` and `importAccountsFromSeedPhrase` returned stored records to UI callers. Now return the public shape.

Typecheck dropped 86 → 83 as a result.

## Known remaining issues (not regressions)

| Issue | Where | Notes |
| --- | --- | --- |
| MV3 service-worker keepalive `setInterval` | `src/background/index.ts` | Deliberate workaround; anti-pattern but harmless, revisit with `alarms`/offscreen |
| `chrome.storage.sync` per-item quota (8 KB) | `@plasmohq/storage` default | ~22 accounts per item before writes fail; moving accounts to `local` needs a migration |
| 83 TypeScript errors | across ~40 files | `next build` fails until burned down |
| Background split incomplete | `src/background/index.ts` (~1,490 lines) | Pure modules extracted; network/permissions/router still inside |
| BroadcastChannel MAIN↔ISOLATED bridge | `src/page-provider/communication.ts` | Optional hardening to `window.postMessage` |
| `scripts/fix-underscore-files.js` | build step | Still required for the production output |
| Approval windows not e2e-tested | `src/tabs/approval.tsx` | Unit-tested registry; UI needs manual QA |
| `rdns` / Dexie DB name changed | naming unification | Compatibility break for existing installs |
| Dev-only test page can build signing clients | `src/utils/test-gas-sponsorship.ts` | Test page; keys are in the page context by design of the current architecture |

## Final gate status

- `pnpm build:plasmo`: pass
- `pnpm test`: 51 passed (7 files)
- `pnpm test:e2e`: 2 passed
- `pnpm lint`: 0 errors, 368 warnings
- `pnpm typecheck`: 83 pre-existing errors (baseline, no new ones)
