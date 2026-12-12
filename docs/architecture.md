# Architecture

Wallet Pro ships two UI targets from one codebase:

- **Browser extension** (`wxt build`) - the popup (`src/popup.tsx`), the
  approval window and other tab pages (`src/tabs/`), the content scripts
  (`src/contents/`) and the background service worker (`src/background/`).
- **Web preview** (`vite build --config vite.web.config.ts`) - the same wallet UI
  served as a plain web app from `web/`, reusing `src/app/` (useful for development
  without reloading an extension), plus a landing page entry.

Both render the same components from `src/components/` and share state through
`src/store/`.

## Layers

| Layer | Location | Runs in |
| --- | --- | --- |
| Page provider (EIP-1193) | `src/page-provider/`, `src/contents/inpage.ts` | page MAIN world |
| Bridge | `src/contents/bridge.ts` | content-script ISOLATED world |
| RPC controller | `src/background/index.ts` | service worker |
| Approval registry | `src/background/approvalRegistry.ts` | service worker |
| Key vault | `src/services/keyVault.ts` | service worker only |
| UI | `src/popup.tsx`, `src/tabs/`, `src/app/` | popup / tab / web |

## Storage

Storage is split, which is deliberate but surprising:

- **`browser.storage.local`** - security state (password hash, lock flag) and the
  key vault (`wallet_vault`). Never synced.
- **`browser.storage.session`** - the unwrapped vault key while unlocked; cleared
  on lock and at the end of the browser session.
- **`browser.storage.local`** (via `src/utils/storageArea.ts`) - accounts,
  networks, preferences and tokens. Values are JSON-encoded strings. Account
  keys are stored here only as vault ciphertext.
- **`chrome.storage.sync`** - only read by a one-time migration that copies
  legacy data into `local` and then removes it.
