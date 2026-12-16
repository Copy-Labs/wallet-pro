import { useCallback, useEffect, useState } from "react"

import { Badge, Button, Card, Flex, Text, TextField } from "@radix-ui/themes"
import { ShieldCheck } from "lucide-react"
import { toast } from "sonner"
import { keccak256, toHex, type Hex } from "viem"

import {
  buildApproveTypedData,
  buildCancelTypedData,
  buildPauseTypedData,
  buildProposeTypedData,
  encodeApproveCall,
  encodeCancelCall,
  encodePauseCall,
  encodeProposeCall,
  fetchGuardianState,
  getGuardianValidatorAddress,
  guardianDomain,
  type GuardianState
} from "~services/guardianRecovery"
import { buildKernelAdapter, isKernelAccount } from "~services/kernelAccount"
import { sendTransaction as sendTransactionService, signTypedData as signTypedDataService } from "~services/signing"
import { useActiveAccount, useSelectedNetwork } from "~store/ui-store"
import { logger } from "~utils/logger"

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/
const SIGNATURE_RE = /^0x[0-9a-fA-F]{130}$/

function short(address: string): string {
  return `${address.slice(0, 10)}…${address.slice(-6)}`
}

function statusBadge(proposal: GuardianState["proposals"][number]) {
  if (proposal.executed) return <Badge variant="soft" color="green">Executed</Badge>
  if (proposal.cancelled) return <Badge variant="soft" color="red">Cancelled</Badge>
  if (proposal.paused) return <Badge variant="soft" color="amber">Paused</Badge>
  return <Badge variant="soft" color="gray">Pending</Badge>
}

/**
 * Guardian recovery card: on-chain state for the active account (when a
 * validator is deployed + configured via WXT_GUARDIAN_VALIDATOR_ADDRESS),
 * plus propose/approve/pause/cancel submission helpers. Guardian
 * signatures are collected by pasting a signature produced with the
 * displayed EIP-712 payload (guardians sign on their own devices);
 * cancellation by the admin is signed directly by the active account.
 */
export function GuardianCard() {
  const account = useActiveAccount()
  const chain = useSelectedNetwork()
  const validatorAddress = getGuardianValidatorAddress()
  const [state, setState] = useState<GuardianState | null>(null)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [newOwner, setNewOwner] = useState("")
  const [proposeSig, setProposeSig] = useState("")
  const [prepared, setPrepared] = useState<{ salt: Hex; typed: string } | null>(null)
  const [actionProposalId, setActionProposalId] = useState("")
  const [actionSig, setActionSig] = useState("")
  const [actionTyped, setActionTyped] = useState("")
  const [guardiansInput, setGuardiansInput] = useState("")
  const [thresholdInput, setThresholdInput] = useState("2")
  const [timelockHoursInput, setTimelockHoursInput] = useState("48")

  const load = useCallback(async () => {
    if (!validatorAddress || !account?.address) return
    setLoading(true)
    try {
      setState(await fetchGuardianState(validatorAddress, account.address as Hex, chain))
    } catch (error) {
      logger.error("Failed to load guardian state:", error)
      setState(null)
    } finally {
      setLoading(false)
    }
  }, [validatorAddress, account?.address, chain])

  useEffect(() => {
    void load()
  }, [load])

  if (!validatorAddress) {
    return (
      <Card variant="surface" className="p-4">
        <Flex align="center" gap="2" mb="2">
          <ShieldCheck className="w-4 h-4" />
          <Text weight="bold">Guardian recovery</Text>
          <Badge variant="soft" color="gray">Not configured</Badge>
        </Flex>
        <Text size="2" color="gray">
          No guardian validator is configured for this build. Deploy the
          contracts in <code>contracts/</code> (see
          <code> scripts/deploy-guardian.mjs</code>) and set
          <code> WXT_GUARDIAN_VALIDATOR_ADDRESS</code> to enable recovery
          management.
        </Text>
      </Card>
    )
  }

  const submit = async (data: Hex, action: string) => {
    if (!account) return
    setBusy(true)
    try {
      await sendTransactionService(account.address, { to: validatorAddress, data, value: 0 })
      toast.success(`${action} submitted`)
      await load()
    } catch (error: any) {
      logger.error(`Guardian ${action} failed:`, error)
      toast.error(error?.message ?? `${action} failed`)
    } finally {
      setBusy(false)
    }
  }

  const prepareProposal = () => {
    if (!account) return
    if (!ADDRESS_RE.test(newOwner.trim())) {
      toast.error("Enter a valid new owner address")
      return
    }
    const salt = keccak256(toHex(crypto.randomUUID())) as Hex
    const typed = {
      domain: guardianDomain(validatorAddress, chain.id),
      ...buildProposeTypedData(account.address as Hex, newOwner.trim() as Hex, salt)
    }
    setPrepared({ salt, typed: JSON.stringify(typed, null, 2) })
  }

  const submitGuardianConfig = async () => {
    if (!account || !isKernelAccount(account)) return
    const guardians = guardiansInput
      .split(/[\s,]+/)
      .map((a) => a.trim())
      .filter(Boolean)
    if (guardians.length === 0 || guardians.some((g) => !ADDRESS_RE.test(g))) {
      toast.error("Enter guardian addresses (0x..., comma or newline separated)")
      return
    }
    const threshold = Number(thresholdInput)
    const hours = Number(timelockHoursInput)
    if (!Number.isInteger(threshold) || threshold < 1 || threshold > guardians.length) {
      toast.error("Threshold must be between 1 and the number of guardians")
      return
    }
    if (!Number.isFinite(hours) || hours <= 0) {
      toast.error("Timelock must be a positive number of hours")
      return
    }
    setBusy(true)
    try {
      const adapter = buildKernelAdapter(account, chain)
      await adapter.setGuardianConfig(
        chain,
        {
          guardians: guardians as Hex[],
          threshold,
          timelockSeconds: Math.floor(hours * 3600),
          pauseSeconds: 0
        },
        { mode: "owner" }
      )
      toast.success(state?.installed ? "Guardians updated" : "Guardian recovery installed")
      await load()
    } catch (error: any) {
      logger.error("Guardian config update failed:", error)
      toast.error(error?.message ?? "Guardian config update failed")
    } finally {
      setBusy(false)
    }
  }

  const submitProposal = () => {
    if (!prepared || !account) return
    if (!ADDRESS_RE.test(newOwner.trim())) {
      toast.error("Enter a valid new owner address")
      return
    }
    if (!SIGNATURE_RE.test(proposeSig.trim())) {
      toast.error("Paste a guardian signature (0x + 130 hex chars)")
      return
    }
    void submit(
      encodeProposeCall(
        account.address as Hex,
        newOwner.trim() as Hex,
        prepared.salt,
        proposeSig.trim() as Hex
      ),
      "Proposal"
    )
  }

  const submitAction = (kind: "approve" | "pause") => {
    const proposalId = actionProposalId.trim() as Hex
    if (!/^0x[0-9a-fA-F]{64}$/.test(proposalId)) {
      toast.error("Enter a proposal id (0x + 64 hex chars)")
      return
    }
    if (!SIGNATURE_RE.test(actionSig.trim())) {
      toast.error("Paste a guardian signature (0x + 130 hex chars)")
      return
    }
    const data =
      kind === "approve"
        ? encodeApproveCall(account!.address as Hex, proposalId, actionSig.trim() as Hex)
        : encodePauseCall(account!.address as Hex, proposalId, actionSig.trim() as Hex)
    void submit(data, kind === "approve" ? "Approval" : "Pause")
  }

  const cancelProposal = async (proposalId: Hex) => {
    if (!account) return
    setBusy(true)
    try {
      const signature = await signTypedDataService(account.address, {
        domain: guardianDomain(validatorAddress, chain.id),
        ...buildCancelTypedData(account.address as Hex, proposalId)
      })
      await sendTransactionService(account.address, {
        to: validatorAddress,
        data: encodeCancelCall(account.address as Hex, proposalId, signature as Hex),
        value: 0
      })
      toast.success("Cancellation submitted")
      await load()
    } catch (error: any) {
      logger.error("Guardian cancel failed:", error)
      toast.error(error?.message ?? "Cancel failed")
    } finally {
      setBusy(false)
    }
  }

  const isAdmin =
    state?.installed &&
    (account?.address.toLowerCase() === state.admin?.toLowerCase() ||
      account?.kernelOwnerAddress?.toLowerCase() === state.admin?.toLowerCase())

  return (
    <Card variant="surface" className="p-4">
      <Flex align="center" justify="between" gap="2" mb="3">
        <Flex align="center" gap="2">
          <ShieldCheck className="w-4 h-4" />
          <Text weight="bold">Guardian recovery</Text>
        </Flex>
        <Flex align="center" gap="2">
          <Badge variant="soft" color={state?.installed ? "green" : "gray"}>
            {loading ? "Loading" : state?.installed ? "Installed" : "Not installed"}
          </Badge>
          <Button variant="ghost" size="1" onClick={() => void load()} disabled={loading}>
            Refresh
          </Button>
        </Flex>
      </Flex>

      {!state?.installed ? (
        isKernelAccount(account) ? (
          <Flex direction="column" gap="2">
            <Text size="2" color="gray">
              Recovery is not installed for this account on {chain.name} yet.
              Install it with a sudo UserOp (≥ approval in the normal send
              flow is not required — this submits directly after your
              confirmation here):
            </Text>
            <TextField.Root
              placeholder="Guardian addresses (comma separated)"
              value={guardiansInput}
              onChange={(e) => setGuardiansInput(e.target.value)}
            />
            <Flex gap="2">
              <TextField.Root
                placeholder="Threshold"
                value={thresholdInput}
                onChange={(e) => setThresholdInput(e.target.value)}
                style={{ width: 120 }}
              />
              <TextField.Root
                placeholder="Timelock (hours)"
                value={timelockHoursInput}
                onChange={(e) => setTimelockHoursInput(e.target.value)}
                style={{ width: 160 }}
              />
            </Flex>
            <Flex>
              <Button disabled={busy} onClick={() => void submitGuardianConfig()}>
                {busy ? "Submitting…" : "Install guardian recovery"}
              </Button>
            </Flex>
          </Flex>
        ) : (
          <Text size="2" color="gray">
            Recovery is not installed for this account on {chain.name}. Installation
            runs through the Kernel account flow (spike-proven); switch to a
            Kernel account to install it.
          </Text>
        )
      ) : (
        <Flex direction="column" gap="3">
          <Flex direction="column" gap="1">
            <Text size="2">
              Threshold: {String(state.threshold)} of {state.guardians.length} guardians
            </Text>
            <Text size="2" color="gray">
              Timelock: {state.timelockDelay ? `${Number(state.timelockDelay) / 3600}h` : "-"}
            </Text>
            <Text size="2" color="gray">
              Admin: {state.admin ? short(state.admin) : "-"}
            </Text>
            {state.guardians.map((g) => (
              <Text key={g} size="2" color="gray">
                Guardian: {short(g)}
              </Text>
            ))}
          </Flex>

          {isKernelAccount(account) && (
            <Flex direction="column" gap="2">
              <Text weight="bold" size="2">Update guardian set</Text>
              <TextField.Root
                placeholder="Guardian addresses (comma separated)"
                value={guardiansInput}
                onChange={(e) => setGuardiansInput(e.target.value)}
              />
              <Flex gap="2">
                <TextField.Root
                  placeholder="Threshold"
                  value={thresholdInput}
                  onChange={(e) => setThresholdInput(e.target.value)}
                  style={{ width: 120 }}
                />
                <TextField.Root
                  placeholder="Timelock (hours)"
                  value={timelockHoursInput}
                  onChange={(e) => setTimelockHoursInput(e.target.value)}
                  style={{ width: 160 }}
                />
              </Flex>
              <Flex>
                <Button variant="soft" size="1" disabled={busy} onClick={() => void submitGuardianConfig()}>
                  Update guardians
                </Button>
              </Flex>
            </Flex>
          )}

          {state.proposals.length > 0 && (
            <Flex direction="column" gap="2">
              <Text weight="bold" size="2">Proposals</Text>
              {state.proposals.map((p) => (
                <Flex key={p.id} align="center" justify="between" gap="2">
                  <Flex direction="column" gap="1">
                    <Text size="2">
                      {short(p.newOwner)} · {p.approvals}/{String(state.threshold)} approvals
                    </Text>
                    <Text size="1" color="gray" title={p.id}>
                      id: {short(p.id)}
                    </Text>
                  </Flex>
                  <Flex align="center" gap="2">
                    {statusBadge(p)}
                    {!p.executed && !p.cancelled && (
                      <>
                        <Button
                          variant="soft"
                          size="1"
                          onClick={() => {
                            setActionProposalId(p.id)
                            setActionTyped(
                              JSON.stringify(
                                {
                                  domain: guardianDomain(validatorAddress, chain.id),
                                  ...buildApproveTypedData(account!.address as Hex, p.id)
                                },
                                null,
                                2
                              )
                            )
                          }}
                        >
                          Approve payload
                        </Button>
                        <Button
                          variant="soft"
                          color="amber"
                          size="1"
                          onClick={() => {
                            setActionProposalId(p.id)
                            setActionTyped(
                              JSON.stringify(
                                {
                                  domain: guardianDomain(validatorAddress, chain.id),
                                  ...buildPauseTypedData(account!.address as Hex, p.id)
                                },
                                null,
                                2
                              )
                            )
                          }}
                        >
                          Pause payload
                        </Button>
                      </>
                    )}
                    {isAdmin && !p.executed && !p.cancelled && (
                      <Button
                        variant="soft"
                        color="red"
                        size="1"
                        disabled={busy}
                        onClick={() => void cancelProposal(p.id)}
                      >
                        Cancel
                      </Button>
                    )}
                  </Flex>
                </Flex>
              ))}
            </Flex>
          )}

          <Flex direction="column" gap="2">
            <Text weight="bold" size="2">Propose new owner</Text>
            <TextField.Root
              placeholder="New owner address (0x...)"
              value={newOwner}
              onChange={(e) => setNewOwner(e.target.value)}
            />
            <Flex gap="2">
              <Button variant="soft" size="1" onClick={prepareProposal}>
                Prepare payload
              </Button>
            </Flex>
            {prepared && (
              <>
                <Text size="1" color="gray">
                  Ask a guardian to sign this EIP-712 payload, then paste the
                  signature:
                </Text>
                <textarea
                  readOnly
                  rows={8}
                  value={prepared.typed}
                  style={{ width: "100%", fontSize: 11 }}
                />
                <TextField.Root
                  placeholder="Guardian signature (0x...)"
                  value={proposeSig}
                  onChange={(e) => setProposeSig(e.target.value)}
                />
                <Flex>
                  <Button size="1" disabled={busy} onClick={submitProposal}>
                    Submit proposal
                  </Button>
                </Flex>
              </>
            )}
          </Flex>

          <Flex direction="column" gap="2">
            <Text weight="bold" size="2">Approve / pause by signature</Text>
            {actionTyped && (
              <>
                <Text size="1" color="gray">
                  Ask a guardian to sign this payload, then paste the signature:
                </Text>
                <textarea readOnly rows={7} value={actionTyped} style={{ width: "100%", fontSize: 11 }} />
              </>
            )}
            <TextField.Root
              placeholder="Proposal id (0x...)"
              value={actionProposalId}
              onChange={(e) => setActionProposalId(e.target.value)}
            />
            <TextField.Root
              placeholder="Guardian signature (0x...)"
              value={actionSig}
              onChange={(e) => setActionSig(e.target.value)}
            />
            <Flex gap="2">
              <Button variant="soft" size="1" disabled={busy} onClick={() => submitAction("approve")}>
                Submit approval
              </Button>
              <Button variant="soft" color="amber" size="1" disabled={busy} onClick={() => submitAction("pause")}>
                Submit pause
              </Button>
            </Flex>
            <Text size="1" color="gray">
              Approve/pause payloads are the EIP-712 structs
              Approve(account,proposalId) / Pause(account,proposalId) under
              the GuardianRecovery domain shown when preparing a proposal.
            </Text>
          </Flex>
        </Flex>
      )}
    </Card>
  )
}
