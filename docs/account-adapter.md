# Account Adapter

The `AccountAdapter` interface (`src/services/account/accountAdapter.ts`) is the only place Wallet Pro touches a smart-account implementation. The rest of the wallet - approvals, signing flows, recovery UI, policy display - talks to this interface.

Why: the account is the durable thing. Wallet Pro may be replaced or abandoned, but the account lives on-chain. Keeping the implementation behind an adapter means we can start with ZeroDev Kernel v3 and move to Safe (or another ERC-7579 account) without rewriting the wallet.

## Surface

| Group | Methods |
| --- | --- |
| Lifecycle | `describe`, `predictAddress`, `deploy` |
| Admin | `getValidators`, `addPasskey`, `removeValidator` |
| Session keys | `getSessionKeys`, `addSessionKey`, `revokeSessionKey` |
| Guardians / recovery | `getGuardianConfig`, `setGuardianConfig`, `getRecovery`, `proposeRecovery`, `approveRecovery`, `pauseRecovery`, `cancelRecovery`, `executeRecovery` |
| Signing | `signMessage`, `signTypedData`, `sendUserOperation`, `waitForUserOperation` |
| Capabilities | `capabilities`, `supports` |

`SignOptions` selects the authority: a session key, a passkey assertion, or a guardian approval. The adapter decides how each is encoded for its account implementation.

## Capability matrix (target, unverified)

| Capability | Kernel v3 (MVP) | Safe + 7579 |
| --- | --- | --- |
| Passkey admin | Yes (WebAuthn validator) | Yes (WebAuthn signer module) |
| Session keys | Yes (permission validator) | Yes (7579 session module) |
| Session policies | Yes | Depends on module |
| Guardian recovery | Yes (recovery plugin) | Yes (recovery modules) |
| Timelocked upgrade | Implementation-dependent | Yes (Safe modules) |
| Paymaster | Yes | Yes |
| EIP-7702 | Optional execution accelerator | Optional |

The matrix is a claim to verify during the Kernel spike, not a promise. `supports()` must tell the truth; the UI hides what an account cannot do.

## Invariants

1. **No key material crosses the adapter.** It never returns a private key or seed; signing happens inside.
2. **Deterministic addresses.** `predictAddress` is stable for a given init config and chain.
3. **On-chain authority.** Policy, guardians and timelocks are enforced by contracts, not by the extension. The UI can only explain and refuse.
4. **Recovery parity.** On-chain recovery state maps 1:1 to `RecoveryProposal` in `src/services/recoveryPolicy.ts`; the off-chain machine is used to preview and validate before submitting.
5. **Separate approval.** Every state-changing method is a distinct, user-approvable action; nothing batches an admin change with a transfer.
6. **Errors are typed.** `AccountAdapterError` with a code the UI can translate.

## Implementation status

- `ZeroDevKernelAdapter` (`src/services/account/zeroDevKernelAdapter.ts`) implements step 1: lifecycle (deterministic predict via address-only signer, deploy via factory), `getValidators` (root validator + ECDSA owner read), owner-mode `signMessage`/`signTypedData`/`sendUserOperation` (direct EntryPoint submission via an injected funder wallet - the spike pattern; bundler/paymaster injection comes later), `getGuardianConfig` reads when a validator is configured, and `waitForUserOperation`. Step 3 adds management flows: `setGuardianConfig` (install via sequential sudo ops / `updateGuardians`), external session keys (`addSessionKey` serializes the permission account for an agent-held signer, `revokeSessionKey` uninstalls the validation - both spike-proven encodings), `getSessionKeys`, and `addPasskey` (root rotation to a registered passkey via `changeRootValidator`; signing with the passkey itself is not yet wired). `removeValidator` currently handles session permission validators. Session signing by the external agent remains outside the wallet by design. `SignOptions` gained an explicit `{ mode: "owner" }` for the ECDSA sudo path.
- Proven end-to-end in the kernel spike: adapter prediction matches the spike account, ERC-1271 signing validates, and an adapter-sent UserOp executes.
- Step 2 (wallet integration): accounts can be created as Kernel accounts from the create-account dialog (`createKernelAccount` in `src/services/wallet.ts` - owner key vault-encrypted under the account id, Kernel counterfactual address stored as the public address, `kernelOwnerAddress`/`kernelChainId` recorded). For Kernel accounts, the background signing paths (`personal_sign`, `eth_sign`, `eth_signTypedData`, `eth_sendTransaction`) route through the adapter behind the existing approval pipeline; `eth_signTransaction` is rejected for Kernel accounts. Gas is funded by the owner EOA until a bundler submitter is injected. Account Inspector shows the Kernel owner address (fund it with testnet ETH for gas).

## Testing strategy

- A `MockAccountAdapter` (in-memory) for UI and policy tests is planned; it does not exist yet — today only the interface in `accountAdapter.ts` is implemented.
- Anvil fork tests for the Kernel implementation: deploy, session-key spend with a policy violation, passkey rotation, 2-of-3 recovery after the timelock, cancelled recovery.
- Property tests: approvals never counted twice, recovery hash commitment cannot change, session keys are revoked after recovery.

## Open questions

- One session key with a rich policy, or several scoped keys? (Tracked in `plans/recovery-architecture.md`.)
- Does the Kernel passkey validator expose the credential id on-chain, or only the P-256 public key?
- Upgrade authority: passkey only, or passkey + guardians?
- Paymaster: project-sponsored or user-funded?

## Spike results (Kernel v3)

Run with `pnpm test:spike` (needs `anvil`; forks Sepolia over a public RPC, or set `SPIKE_RPC_URL` to reuse a running fork — the spike snapshots and reverts it). The default `pnpm test` suite **skips** this spike, so a green default run proves nothing about Kernel.

Proven on a real EVM:

- Deterministic counterfactual address prediction from the owner + validator + index.
- Deployment through the Kernel factory (direct factory call, no bundler needed for the deploy).
- The ECDSA sudo validator validates an ERC-1271 signature produced by the account (`eth_sign`-style message hashing verified with `publicClient.verifyMessage`).

Also proven:

- **UserOperation round-trip** through the EntryPoint: a signed userOp packed with `toPackedUserOperation` and submitted via `handleOps` executed a call from the account (recipient balance increased).
- **Session-key (permission) validator with an on-chain call policy**: the sudo owner enables the permission validator lazily inside the first session UserOp (via the serialize/deserialize permission-account flow); a 1-wei transfer to the allowlisted target executes, and a transfer to any other target is rejected on-chain. **Revocation is also proven**: the sudo owner uninstalls the permission validation (`uninstallValidation`) and subsequent session-signed ops fail at validation. Root cause of the earlier `AA23 InvalidSignature()` failures: the session nonce key must come from the plugin manager, which encodes validator mode/type/identifier into the 24-byte Kernel nonce key. The permission validator's own `getNonceKey()` returns `0n`, which Kernel reads as sudo mode, so the ECDSA sudo validator rejected the session signature. (That earlier attempt also used `KERNEL_V3_3` + call policy - both were innocent.)

Remaining gaps (and why they are not closed yet):

- **Passkey validator** - proven by a dedicated harness (`pnpm test:spike:passkey`): Chromium's CDP virtual authenticator runs a real CTAP2 **registration ceremony** (resident key, user verification); pubX/pubY are extracted from the attestation response SPKI (`response.getPublicKey()`, the same extraction ZeroDev's `toWebAuthnKey` performs), and assertions from that credential drive a Kernel account with the passkey as *sudo* validator (ERC-1271 + UserOp through EntryPoint 0.7 both pass). Caveats: the authenticator is virtual (physical-device/browser-UI ceremony is production work), and verification uses the software (FCL) path - a live-Sepolia probe (`eth_call` to the RIP-7212 precompile `0x100` with a valid vector) returns `0x`, so Sepolia does not expose the precompile today and the software path is the correct production choice there; revisit if Sepolia activates EIP-7951.
- **Guardian recovery module on-chain** - proven by a dedicated harness (`pnpm test:spike:guardian`, contracts in `contracts/`): a 2-of-3 guardian validator (48h timelock) is installed on a Kernel account; guardians propose/approve the new owner with EIP-712 signatures, a guardian pause and an admin cancel block side proposals, and after the timelock an approving guardian executes the rotation (root validator changes to a fresh ECDSA validator owned by the new owner; the old owner is then rejected). **Guardian-set rotation is also proven**: the account (via its new owner) replaces the guardian set through an account-context `updateGuardians` call; removed guardians can no longer propose. Forge unit tests live in `contracts/test/` (`forge test` in `contracts/`).

The spike now confirms the account stack, userOp path, session-policy, passkey and guardian-recovery flows. Remaining before a production recovery feature: passkey registration via a physical/platform authenticator in a browser UI (harness uses Chromium's virtual authenticator), moving to the RIP-7212 precompile path if/when Sepolia activates it (live probe shows it absent today), guardian management UX, and a security audit.
