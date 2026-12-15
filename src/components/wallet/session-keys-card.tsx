import { useCallback, useEffect, useState } from "react"

import { Badge, Button, Card, Flex, Text, TextField } from "@radix-ui/themes"
import { KeyRound } from "lucide-react"
import { toast } from "sonner"
import { formatEther, parseEther, type Hex } from "viem"

import type { SessionKeyInfo } from "~services/account/accountAdapter"
import { buildKernelAdapter, isKernelAccount } from "~services/kernelAccount"
import { useActiveAccount, useSelectedNetwork } from "~store/ui-store"
import { logger } from "~utils/logger"

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/

function short(address: string): string {
  return `${address.slice(0, 10)}…${address.slice(-6)}`
}

/**
 * Session-key management for Kernel accounts. Keys are external-agent
 * style: this wallet stores the serialized permission account (owner
 * enable signature embedded); the session private key stays with the
 * agent. Installation is lazy — the first session-signed UserOp enables
 * the permission validator on-chain (spike-proven).
 */
export function SessionKeysCard() {
  const account = useActiveAccount()
  const chain = useSelectedNetwork()
  const [sessions, setSessions] = useState<SessionKeyInfo[]>([])
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [signerInput, setSignerInput] = useState("")
  const [targetInput, setTargetInput] = useState("")
  const [limitInput, setLimitInput] = useState("0.001")
  const [validHoursInput, setValidHoursInput] = useState("24")

  const kernel = isKernelAccount(account)

  const load = useCallback(async () => {
    if (!account || !kernel) return
    setLoading(true)
    try {
      const adapter = buildKernelAdapter(account, chain)
      setSessions(await adapter.getSessionKeys(chain))
    } catch (error) {
      logger.error("Failed to load session keys:", error)
    } finally {
      setLoading(false)
    }
  }, [account, chain, kernel])

  useEffect(() => {
    void load()
  }, [load])

  const addSession = async () => {
    if (!account) return
    const signer = signerInput.trim()
    const target = targetInput.trim()
    if (!ADDRESS_RE.test(signer)) {
      toast.error("Enter a valid session signer address")
      return
    }
    if (!ADDRESS_RE.test(target)) {
      toast.error("Enter a valid allowed target address")
      return
    }
    let spendingLimit: bigint
    try {
      spendingLimit = parseEther(limitInput.trim() as `${number}`)
    } catch {
      toast.error("Spending limit must be a valid ETH amount")
      return
    }
    const hours = Number(validHoursInput)
    if (!Number.isFinite(hours) || hours < 0) {
      toast.error("Validity must be a non-negative number of hours")
      return
    }
    setBusy(true)
    try {
      const adapter = buildKernelAdapter(account, chain)
      const nowSeconds = Math.floor(Date.now() / 1000)
      await adapter.addSessionKey(
        chain,
        signer as Hex,
        {
          validAfter: 0,
          validUntil: hours > 0 ? nowSeconds + Math.floor(hours * 3600) : 0,
          spendingLimit,
          spendingLimitPeriodSeconds: 0,
          allowedTargets: [target as Hex],
          allowedSelectors: [],
          allowedChainIds: [chain.id]
        },
        { mode: "owner" }
      )
      toast.success("Session key registered")
      setSignerInput("")
      setTargetInput("")
      await load()
    } catch (error: any) {
      logger.error("Failed to add session key:", error)
      toast.error(error?.message ?? "Failed to add session key")
    } finally {
      setBusy(false)
    }
  }

  const revoke = async (id: Hex) => {
    if (!account) return
    setBusy(true)
    try {
      const adapter = buildKernelAdapter(account, chain)
      await adapter.revokeSessionKey(chain, id, { mode: "owner" })
      toast.success("Session key revoked")
      await load()
    } catch (error: any) {
      logger.error("Failed to revoke session key:", error)
      toast.error(error?.message ?? "Failed to revoke session key")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card variant="surface" className="p-4">
      <Flex align="center" justify="between" gap="2" mb="3">
        <Flex align="center" gap="2">
          <KeyRound className="w-4 h-4" />
          <Text weight="bold">Session keys</Text>
        </Flex>
        <Badge variant="soft" color="gray">
          {loading ? "Loading" : `${sessions.length} registered`}
        </Badge>
      </Flex>

      {!kernel ? (
        <Text size="2" color="gray">
          Session keys are available on Kernel accounts. Switch to a Kernel
          account to manage them.
        </Text>
      ) : (
        <Flex direction="column" gap="3">
          {sessions.length === 0 ? (
            <Text size="2" color="gray">
              No session keys registered for this account yet.
            </Text>
          ) : (
            sessions.map((s) => (
              <Flex key={s.id} align="center" justify="between" gap="2">
                <Text size="2">
                  {short(s.signer)} · limit {formatEther(s.policy.spendingLimit)} ETH/call
                  {s.policy.allowedTargets[0] ? ` · target ${short(s.policy.allowedTargets[0])}` : ""}
                </Text>
                <Flex align="center" gap="2">
                  {s.revokedAt ? (
                    <Badge variant="soft" color="red">Revoked</Badge>
                  ) : (
                    <Button
                      variant="soft"
                      color="red"
                      size="1"
                      disabled={busy}
                      onClick={() => void revoke(s.id)}
                    >
                      Revoke
                    </Button>
                  )}
                </Flex>
              </Flex>
            ))
          )}

          <Flex direction="column" gap="2">
            <Text weight="bold" size="2">Register external session key</Text>
            <TextField.Root
              placeholder="Session signer address (agent's EOA)"
              value={signerInput}
              onChange={(e) => setSignerInput(e.target.value)}
            />
            <TextField.Root
              placeholder="Allowed target contract/EOA"
              value={targetInput}
              onChange={(e) => setTargetInput(e.target.value)}
            />
            <Flex gap="2">
              <TextField.Root
                placeholder="Limit per call (ETH)"
                value={limitInput}
                onChange={(e) => setLimitInput(e.target.value)}
                style={{ width: 170 }}
              />
              <TextField.Root
                placeholder="Valid hours (0 = no expiry)"
                value={validHoursInput}
                onChange={(e) => setValidHoursInput(e.target.value)}
                style={{ width: 190 }}
              />
            </Flex>
            <Flex>
              <Button size="1" disabled={busy} onClick={() => void addSession()}>
                {busy ? "Working…" : "Register session key"}
              </Button>
            </Flex>
            <Text size="1" color="gray">
              The session key stays with your agent/device. This wallet stores
              only the owner-signed permission (serialized account) and can
              revoke it on-chain at any time.
            </Text>
          </Flex>
        </Flex>
      )}
    </Card>
  )
}
