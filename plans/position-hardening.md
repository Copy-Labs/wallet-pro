# Position Hardening: Developer Wallet + Recoverable Wallet

Two target audiences, one product. This plan turns each position from "directionally good" into something defensible.

- **Developer position** (current strength): make Wallet Pro the best place to build, inspect and debug dApps and smart accounts on testnets.
- **Recoverable position** (future differentiator): make losing a device survivable without giving up self-custody.

---

## 0. Principles

- Harden what exists before adding surface: tests, inspectability, error clarity.
- Every feature must be usable by a developer on a testnet **today** (no audit or mainnet needed).
- Recovery work must be provable with automated tests on a local chain before any real value is possible.
- The UI is the brand: no visual changes without the parity gate.

---

## 1. Developer track

### P0 - Inspectability and debuggability
- [x] Approval registry with ids, hashes, TTL (done)
- [x] **Request/approval audit trail**: provider requests and approval decisions recorded locally (origin, method, outcome, timestamp, reason), capped at 500, shown in Settings -> Logs (`src/services/requestAudit.ts`, 6 tests). Remaining: JSON export.
- [ ] **AA inspector**: show userOps (sender, calls, paymaster, gas, status) for the active account.
- [ ] **7702 inspector**: show delegation target, authorization state and when it changes.
- [ ] **Approval simulation**: before approving, show what the transaction will do (balance changes, calls) where an RPC supports `eth_simulateV1` / `wallet_prepareCalls`.
- [ ] Clear, structured errors everywhere (code + message + hint), not raw stack traces in the UI.

### P0 - Compatibility
- [ ] **WalletConnect v2** support (most real dApps use it).
- [ ] A dApp test matrix: injected provider, EIP-6963, WalletConnect, deep links.
- [ ] Document supported RPC methods and EIPs in `docs/`.

### P1 - Tooling
- [ ] Gas sponsorship playground (policy id, sponsored vs not, estimate).
- [ ] Session-key/policy tester (once recovery Phase A lands).
- [ ] RPC diagnostics page (latency, reliability, block range, provider fallback) - much exists, surface it.
- [ ] Logs export (JSON) and clear.
- [ ] Router tests for the background method table (the Phase 4 leftover).

### Distribution for developers
- [ ] Quickstart: "connect a local dApp in 5 minutes".
- [ ] Example dApp repo / test fixtures.
- [ ] Changelog + release notes per version.

---

## 2. Recoverable track

Follows `plans/recovery-architecture.md` (Kernel v3 behind an `AccountAdapter`, passkey admin, policy session key, guardian module, 48h timelock, C+D veto).

### P0 - Foundations
- [x] **`AccountAdapter` interface** (`src/services/account/accountAdapter.ts`, rationale in `docs/account-adapter.md`): lifecycle, admin/validators, session keys, guardian recovery, signing/sending, capabilities, typed errors.
- [x] **Recovery proposal state machine** as pure, tested logic: propose -> approve -> pause -> execute/cancel/expire, with hash commitment and 48h timelock (`src/services/recoveryPolicy.ts`, 15 tests).
- [ ] Account-stack spike: Kernel v3 + passkey validator on a local anvil chain.
- [ ] Passkey creation/verification (WebAuthn + P-256).
- [ ] Session-key policy (limits, allowlist, expiry) enforced on-chain.

### P1 - Guardian recovery
- [ ] Guardian management UI (add/remove, threshold, timelock) - guardian set change requires admin + timelock.
- [ ] Recovery UI on a new device: propose -> approvals -> timelock -> execute.
- [ ] Veto/pause flows and notifications.
- [ ] **Survival Kit** export (account, modules, guardians, procedure).

### P2 - UX and evidence
- [ ] Paymaster for gasless recovery (replaceable).
- [ ] Local-chain e2e: lose device, recover 2-of-3, old key revoked.
- [ ] Threat-model tests: replay, commitment swap, guardian collusion, pause DoS.

---

## 3. Cross-cutting

- [ ] External audit before mainnet value.
- [ ] Keep `pnpm typecheck`, `lint`, `test`, `test:e2e`, visual parity green.
- [ ] Update the store listing / README positioning per release.

---

## 4. Sequencing

| Sprint | Developer | Recovery |
| --- | --- | --- |
| 1 (current) | Approval audit trail | Proposal state machine + `AccountAdapter` spec |
| 2 | WalletConnect | Kernel spike + passkey validator |
| 3 | AA / 7702 inspector | Session policy + guardian module |
| 4 | Simulation + dApp matrix | Recovery UI + e2e |

---

## 5. Success criteria

- Developer: a dev can connect a dApp, hit every supported method, and debug a failing request from the UI alone.
- Recovery: a user can lose their device, recover with 2-of-3 guardians after 48h, and the old key is provably revoked - all tested on a local chain.
