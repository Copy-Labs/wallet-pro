# Recovery and Policy Architecture

How Wallet Pro gets **recoverable** and **policy-bounded** accounts without inventing cryptographic protocols, and without depending on Wallet Pro staying online.

- **Status:** design decided; implementation started (recovery proposal state machine)
- **Scope:** account model, validators, session keys, guardian recovery, survival kit
- **Decisions locked in**
  1. Recovery **and** policy are both goals.
  2. The account must survive Wallet Pro disappearing.
  3. MPC is out of scope for this release (see `plans/` discussion; Web3Auth remains a later evaluation).

---

## 1. Core decision: ERC-4337 modular account as the root

The account is a contract (ERC-4337), not an EOA. Keys are **validators** that can be added, rotated and removed, and policy is enforced **on-chain** by modules.

Why not EIP-7702 as the root:

- The EOA private key is the ultimate authority: it can re-delegate the account and override any module.
- Recovery cannot revoke a lost EOA key, so "recovery" would be incomplete.
- Policy is not enforceable against the root key.

EIP-7702 may still be used **inside** the system as an execution accelerator for a session-key EOA (batching), but never as the account's authority.

```
            ┌──────────────────────────────────────────────────┐
            │   On-chain modular account (ERC-4337 + ERC-7579)  │
            │                                                    │
 passkey ──►│   Admin validator (WebAuthn / P-256)               │
            │   Session-key validator (policy-bounded)           │
 guardians ►│   Guardian recovery module (m-of-n, timelock, veto)│
            │   Upgrade path (timelocked, guardian-gated)        │
            └───────────────────────┬────────────────────────────┘
                                    │ EntryPoint
                    bundler / paymaster (replaceable, non-proprietary)
```

---

## 2. Roles and signers

| Role | Holder | Can do | Cannot do |
| --- | --- | --- | --- |
| **Admin** | Passkey on user's device(s) | Add/remove validators, change guardians, revoke sessions, approve upgrades | Sign routine transactions (not for day-to-day) |
| **Session key** | Wallet Pro extension (encrypted in key vault) | Send transactions within policy | Exceed policy, change account config |
| **Guardian** | m-of-n external keys | Approve a recovery after a loss | Sign transactions directly |
| **Recovery executor** | Anyone | Execute an approved recovery after the timelock | Skip the timelock or veto |

### 2.1 Admin passkey

- WebAuthn credential (`navigator.credentials.create`), ES256.
- On-chain verification: P-256 precompile (RIP-7212, address `0x100`) when available, Solidity fallback otherwise.
- The signature must bind: `userOpHash`, `authenticatorData`, `clientDataJSON` challenge, and the credential id.
- Multiple admin passkeys allowed (laptop + phone), each removable.

### 2.2 Session key + policy

A session key is a normal secp256k1 key stored in `src/services/keyVault.ts` (already encrypted at rest). The on-chain session validator enforces:

```solidity
struct SessionPolicy {
    uint48 validAfter;
    uint48 validUntil;
    uint256 spendingLimit;       // total
    uint256 spendingLimitPeriod; // window
    address[] allowedTargets;    // empty = any
    bytes4[] allowedSelectors;
    uint256[] allowedChainIds;
    bool requirePasskeyAbove;    // e.g. above N wei needs admin
}
```

- Extension UI shows the policy next to every action ("Limit: 0.1 ETH/day").
- Revocation is by the admin passkey, immediately.
- A compromised extension can only do what the policy allows; higher-value actions require the passkey.

---

## 3. Recovery

### 3.1 Guardian set

- Default: **2-of-3** (configurable up to 3-of-5).
- Candidate guardians, in the recommended order (the user must be able to choose any of them):
  1. **Passkey on another platform** (best: phishing-resistant, strong factor separation),
  2. **Hardware wallet** address,
  3. **Social** guardian (trusted contact / second wallet),
  4. **Email/relay service** (most convenient, weakest: reintroduces a vendor).
- Guardian addresses are stored **on-chain** in the account. Wallet Pro's sync storage only mirrors them for display.
- Changing the guardian set requires **admin passkey + timelock** (prevents a compromised admin from silently installing its own guardians).

### 3.2 Proposal state machine

```
             propose(newConfigHash)
  IDLE ───────────────────────────────► PROPOSED
   ▲                                      │  guardians approve (m-of-n)
   │ cancel (admin)                       ▼
   │                                   APPROVED
   │                                      │  timelock starts
   │                                      ▼
   ├──── veto (admin) ◄────────────── TIMELOCKED ──────► READY ──► EXECUTED
   │                                                        (anyone)
   └───────────────────────────────────────────────────────────

  Also: EXPIRED (past deadline), CANCELLED
```

A proposal contains:

```solidity
struct RecoveryProposal {
    uint256 nonce;
    bytes32 newConfigHash;   // hash of the new validator set (commitment)
    uint48 proposedAt;
    uint48 executeAfter;     // proposedAt + timelock
    uint48 expiresAt;
    uint8 approvals;
    bool executed;
    bool cancelled;
}
```

- **Commitment, not the key:** only `newConfigHash` is public. Execution must present the new validator config; the module checks the hash (prevents front-running/replacing the new owner).
- **Guardian approval** signatures are domain-separated:
  `keccak256("WalletPro.Recovery.Approval", chainId, account, module, nonce, newConfigHash)`.
- **Timelock:** **48h** (decided).
- **Veto:** see §3.4.
- **Notifications:** the UI listens to `RecoveryProposed` / `RecoveryApproved` / `RecoveryExecuted` events; email/push optional.
- **Execution:** permissionless after the timelock (a relayer or guardian submits), so recovery does not depend on Wallet Pro infrastructure.

### 3.3 Who can veto (options)

| Option | Effect | Trade-off |
| --- | --- | --- |
| **A. Current admin passkey only** | The legitimate owner cancels a hostile recovery | Fails exactly when recovery is needed (admin key lost) - but then there is nobody to protect |
| **B. Any single guardian** | One guardian can block a bad proposal | One compromised/lazy guardian can permanently DoS recovery |
| **C. Admin + proposer cancel; guardian can pause** | Admin or the proposer cancels; a guardian can freeze for one timelock period | Prevents silent takeover without letting one guardian block forever |
| **D. Sentinel/watchdog** (email relay) | Can pause and notify, cannot cancel | Bounded power; needs a trusted relay |
| **E. Anyone (bonded challenge)** | Economic veto | Overkill here |

**Decided: C + D.** The current admin passkey can cancel; the proposer can withdraw; any guardian can *pause* (extending the timelock once); a sentinel can pause and notify but never cancel. A pause automatically notifies all guardians, who then either approve or let it expire. This avoids both silent takeover and guardian DoS.

### 3.4 What recovery replaces

- Revokes all session keys.
- Rotates the admin validator to the new passkey.
- Optionally rotates guardians.
- Never touches funds directly, only authority.

---

## 4. Surviving Wallet Pro's disappearance

Requirement: the user can recover and operate the account without Wallet Pro.

- [ ] Everything authoritative is on-chain: validators, guardians, threshold, timelock, modules, upgrade rules.
- [ ] No recovery metadata only in `chrome.storage.sync` or a Wallet Pro backend.
- [ ] Bundler/paymaster are interchangeable; recovery works when the user pays gas directly.
- [ ] A **Survival Kit** export (JSON + PDF) containing:
  - account address, chain ids,
  - module and validator addresses,
  - guardian addresses + threshold,
  - the recovery procedure written in plain language,
  - links to a generic 4337 explorer / direct call instructions.
- [ ] The account core is immutable or upgradeable only through a timelocked, guardian-aware path (no hidden proxy admin).
- [ ] Public documentation of the account layout so another team can assist.

---

## 5. Threat model

| Threat | Mitigation |
| --- | --- |
| Malware in the extension while unlocked | Session policy caps spend; passkey for high value; on-chain limits |
| Stolen device with extension data | Session key encrypted; vault password; policy limits |
| Guardian collusion | m-of-n + timelock + veto + notifications |
| Malicious recovery proposal | Admin veto during timelock; new config is a commitment |
| Guardian key loss | Threshold tolerant; guardian rotation via admin |
| Admin passkey loss | Recovery via guardians |
| Replay of guardian signatures | Chain/account/module/nonce in the signed digest |
| Front-running the new owner | `newConfigHash` commitment |
| Upgrade/admin key compromise | Timelocked upgrades; document and renounce if possible |
| Wallet Pro disappears | On-chain config + Survival Kit + standard modules |
| Phishing the recovery UI | Show account address, guardian set, and config hash before approving |

---

## 6. Standards and building blocks

| Concern | Standard / option |
| --- | --- |
| Account abstraction | ERC-4337 (EntryPoint v0.7 / v0.8) |
| Modular account | ERC-7579 (validators, executors, hooks, fallback) |
| Contract signatures | ERC-1271 |
| Passkey verification | WebAuthn (W3C) + P-256; RIP-7212 precompile, Solidity fallback |
| Module discovery | ERC-7484 module registry |
| Older Alchemy stack | ERC-6900 (Alchemy Modular Account), which fits the existing Account Kit dependency |
| Session keys | ERC-7579 session-key validators (ZeroDev, Rhinestone, Biconomy, Alchemy) |
| Recovery modules | ERC-7579 social-recovery modules (Rhinestone, ZeroDev), Safe recovery modules |
| Guardian UX | ENS names / address book |

Candidate account implementations: **Alchemy Modular Account** (already on the Account Kit stack), **Safe + modules**, **ZeroDev Kernel**, **Biconomy Nexus**, **Rhinestone**.

> Verify current audit status, versions and module compatibility before choosing. The module ecosystem moves fast.

---

## 7. Integration with the existing codebase

| Area | File | Change |
| --- | --- | --- |
| Session-key vault | `src/services/keyVault.ts` | Keep; stores the session key (already encrypted, migrated) |
| Account client | `src/services/wallet.ts` | `getAccountClient` builds a 4337 client around the session key |
| Signing | `src/services/signing.ts` | Route through the 4337 client (userOps), keep the passkey prompt for admin |
| Approvals | `src/background/approvalRegistry.ts` | Reuse for admin/recovery approvals |
| Recovery | `src/services/recovery.ts` | Guardian config, proposal management, Survival Kit |
| Settings UI | `src/app/pages/settings/*` | New "Recovery & policy" screens |
| Storage | `src/utils/storage.ts` | Guardian mirror, session policy cache (authoritative data read from chain) |
| Provider | `src/page-provider/*` | Expose 4337 account address; keep EIP-1193/6963 |

Migration note: legacy EIP-7702 accounts do **not** need to be supported (decided). The 4337 account is a new address; existing test funds can be moved manually. No migration wizard is in scope.

---

## 8. Phasing

### Phase A - Passkey admin + session key
- [ ] Choose the account implementation and pin its version.
- [ ] Passkey creation/verification (WebAuthn + P256).
- [ ] Session-key validator with a minimal policy (limit + expiry).
- [ ] Extension signs userOps with the session key.
- [ ] Passkey prompt for admin actions.
- **Exit:** send/receive on a testnet with a passkey-admin account; policy blocks an over-limit transaction.

### Phase B - Guardian recovery
- [x] Proposal state machine + timelock + veto as pure logic (`src/services/recoveryPolicy.ts`, 15 tests).
- [ ] Guardian module (on-chain) + wiring.
- [ ] Guardian management UI (add/remove, threshold, timelock).
- [ ] Recovery UI on a new device: propose → approvals → execute.
- [ ] Event notifications in the popup.
- **Exit:** e2e on a local chain: lose the device, recover with 2-of-3, old key is revoked.

### Phase C - Policy and UX
- [ ] Full policy editor (targets, selectors, chains, limits).
- [ ] Revocation and session management.
- [ ] Survival Kit export.
- [ ] Paymaster for gasless recovery (replaceable).

### Phase D - Hardening
- [ ] Upgrade-path review and timelock.
- [ ] External audit of the account/module configuration.
- [ ] Fuzz/property tests for the recovery state machine (unit edge cases already covered).

---

## 9. Acceptance criteria

**Functional**
- [ ] A passkey-only account can send a policy-bounded transaction on a testnet.
- [ ] A transaction above the policy limit requires the passkey.
- [ ] Losing all extension data is recoverable with 2-of-3 guardians after the timelock.
- [ ] The legitimate admin can veto a malicious proposal.
- [ ] A guardian set change is timelocked.
- [ ] The account is fully usable with Wallet Pro uninstalled (documented procedure, tested).

**Security**
- [ ] Guardian signatures cannot be replayed across chain/account/nonce.
- [ ] The new validator cannot be swapped during execution.
- [ ] Session keys are revoked on recovery.
- [ ] No plaintext key is ever stored or logged.
- [ ] Upgrade/admin paths are documented and tested.

**UX**
- [ ] Onboarding explains guardians in one screen with sensible defaults.
- [ ] Recovery status is visible from any device.
- [ ] Policy is shown before signing, in human terms.

---

## 10. Decision log

| # | Decision | Status |
| --- | --- | --- |
| 1 | Guardian types: passkey on another platform > hardware wallet > social > email/relay; user chooses | **Decided** |
| 2 | Timelock: 48h | **Decided** |
| 2b | Veto: admin cancels, proposer withdraws, guardian can pause, sentinel can pause + notify | **Decided (C + D)** |
| 3 | Legacy EIP-7702 accounts do not need to be supported | **Decided** |
| 4 | Account implementation: ZeroDev Kernel v3 for the MVP behind an `AccountAdapter`; revisit Safe before a real-value release | **Decided** |
| 5 | One session key with a rich policy, or multiple scoped keys? | Open |
| 6 | Paymaster: Wallet Pro-sponsored or user-funded? (must not be required for recovery) | Open |

---

## 11. Account implementation comparison

> Snapshot based on published module ecosystems at the time of writing. Audit status, ERC support and module availability change quickly - verify against current docs before committing. All four are ERC-4337 accounts deployed on-chain, so **all four survive Wallet Pro disappearing**; the differences are audit maturity, module portability and integration cost.

| Criterion | Alchemy Modular Account | Safe | ZeroDev Kernel v3 | Biconomy Nexus |
| --- | --- | --- | --- | --- |
| **Module standard** | ERC-6900 (Alchemy) | Native Safe modules; ERC-7579 via adapter | ERC-7579 | ERC-7579 |
| **Audit maturity** | Medium | **Highest** (largest TVL, many audits) | Medium-high | Medium |
| **Passkey / WebAuthn admin** | Via Alchemy plugins | WebAuthn signer modules | Built-in WebAuthn validator | Passkey module |
| **Session keys / policy** | Plugin-based | Via modules (e.g. permissions, Zodiac) | **Strong** permission validator | **Strong** Smart Sessions |
| **Guardian recovery module** | Alchemy recovery plugin | Large module ecosystem | Recovery plugin | ERC-7579 modules (Rhinestone) |
| **Module portability** | Proprietary (6900) | Safe-specific | ERC-7579 (portable) | ERC-7579 (portable) |
| **Ecosystem / tooling** | Alchemy-owned | **Huge** | Good | Good |
| **Gas overhead** | Moderate | Higher | Low | Low |
| **Upgrade/admin model** | Upgradeable account | Singleton + modules/proxy | Upgradeable kernel | Upgradeable account |
| **Integration cost in this repo** | **Lowest** (already on Account Kit/aa-sdk) | Medium-high | Medium | Medium |
| **Vendor coupling** | Highest (Alchemy stack) | Lowest (neutral standard) | Medium | Medium |

### Reading the table

- **Safe** is the conservative choice: the most audited account, massive tooling, and the least vendor coupling. The cost is gas, a heavier module model, and more integration work.
- **ZeroDev Kernel v3** is the fastest path to your exact feature set: ERC-7579 modules for passkeys, policy session keys and recovery, portable across 7579 accounts.
- **Alchemy Modular Account** is the least code to write here because you already depend on Account Kit - but it has the weakest module portability and ties recovery/policy to one vendor's plugin ecosystem.
- **Biconomy Nexus** is a solid middle ground: 7579, Smart Sessions, but a smaller ecosystem than Safe or ZeroDev.

### Recommendation

Use **ZeroDev Kernel v3** (or Nexus) for the testnet MVP, behind an `AccountAdapter` interface, so the extension never imports account-specific code directly. Move to **Safe + ERC-7579 adapter** before any real-value release if audit maturity is the deciding factor. Avoid making Alchemy the account layer just because it is already installed - the account outlives the wallet, and that is exactly the constraint you care about.

**Decided:** ZeroDev Kernel v3 for the MVP, behind an `AccountAdapter` interface, with a move to Safe considered before any real-value release.
