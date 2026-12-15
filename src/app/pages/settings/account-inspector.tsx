import { useCallback, useEffect, useState, type ReactNode } from "react"

import { Badge, Button, Callout, Card, Code, Flex, Text } from "@radix-ui/themes"
import { CheckCircle, Clock, Copy, RefreshCw, XCircle } from "lucide-react"
import { toast } from "sonner"

import { PageBody, PageContainer, PageHeader, PageHeading } from "~components/PageContainer"
import { GuardianCard } from "~components/wallet/guardian-card"
import { SessionKeysCard } from "~components/wallet/session-keys-card"
import { PasskeyCard } from "~components/wallet/passkey-card"
import { getGasManagerConfig } from "~config/gasManager"
import {
  inspectAccount,
  summarizeOperations,
  type AccountInspection,
  type OperationSummary
} from "~services/accountInspector"
import { TransactionLogger } from "~services/transactionLogger"
import { useActiveAccount, useSelectedNetwork } from "~store/ui-store"
import { logger } from "~utils/logger"

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Flex align="center" justify="between" gap="3" py="2">
      <Text size="2" color="gray">
        {label}
      </Text>
      <Flex align="center" gap="2" style={{ minWidth: 0 }}>
        {children}
      </Flex>
    </Flex>
  )
}

function StatusIcon({ status }: { status: OperationSummary["status"] }) {
  if (status === "success") return <CheckCircle className="w-4 h-4 text-green-600" />
  if (status === "failed") return <XCircle className="w-4 h-4 text-red-600" />
  return <Clock className="w-4 h-4 text-amber-500" />
}

export function AccountInspectorPage() {
  const account = useActiveAccount()
  const chain = useSelectedNetwork()
  const [inspection, setInspection] = useState<AccountInspection | null>(null)
  const [operations, setOperations] = useState<OperationSummary[]>([])
  const [gasSponsored, setGasSponsored] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!account?.address) return
    setLoading(true)
    setError(null)
    try {
      const [state, logs, gasConfig] = await Promise.all([
        inspectAccount(account.address, chain),
        TransactionLogger.getAccountTransactions(account.id).catch(() => []),
        getGasManagerConfig().catch(() => undefined)
      ])

      setInspection(state)
      setOperations(summarizeOperations(logs, chain.id))
      setGasSponsored(Boolean(gasConfig?.policyId))
    } catch (err: any) {
      logger.error("Account inspection failed:", err)
      setError(err?.message ?? "Failed to inspect the account")
    } finally {
      setLoading(false)
    }
  }, [account?.address, account?.id, chain])

  useEffect(() => {
    load()
  }, [load])

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      toast.success("Copied")
    } catch {
      toast.error("Could not copy")
    }
  }

  return (
    <PageContainer>
      <PageHeader>
        <Flex align="center" justify="between" width="100%">
          <PageHeading>Account Inspector</PageHeading>
          <Button variant="ghost" size="1" onClick={load} disabled={loading || !account}>
            <RefreshCw className={loading ? "w-4 h-4 animate-spin" : "w-4 h-4"} />
          </Button>
        </Flex>
      </PageHeader>

      <PageBody>
        <Flex direction="column" gap="3" p="4">
          {!account ? (
            <Text color="gray">No active account. Create or select an account first.</Text>
          ) : (
            <>
              <Card variant="surface">
                <Row label="Account">
                  <Text size="2">{account.name}</Text>
                </Row>
                <Row label="Address">
                  <Code size="1">{account.address.slice(0, 10)}…{account.address.slice(-6)}</Code>
                  <Button variant="ghost" size="1" onClick={() => copy(account.address)}>
                    <Copy className="w-3 h-3" />
                  </Button>
                </Row>
                {account.kernelOwnerAddress && (
                  <Row label="Kernel owner">
                    <Code size="1">{account.kernelOwnerAddress.slice(0, 10)}…{account.kernelOwnerAddress.slice(-6)}</Code>
                    <Button variant="ghost" size="1" onClick={() => copy(account.kernelOwnerAddress!)}>
                      <Copy className="w-3 h-3" />
                    </Button>
                  </Row>
                )}
                <Row label="Network">
                  <Text size="2">{chain.name}</Text>
                  <Badge variant="soft" color="gray">{chain.id}</Badge>
                </Row>
                <Row label="Balance">
                  <Text size="2">{inspection ? `${inspection.balance} ${chain.nativeCurrency.symbol}` : "-"}</Text>
                </Row>
                <Row label="Nonce">
                  <Text size="2">{inspection ? inspection.nonce : "-"}</Text>
                </Row>
                <Row label="Code size">
                  <Text size="2">{inspection ? `${inspection.codeSize} bytes` : "-"}</Text>
                </Row>
                <Row label="Gas sponsorship">
                  <Badge variant="soft" color={gasSponsored ? "green" : "gray"} title="A gas sponsorship policy is configured; individual operations are sponsored only when the policy accepts them">
                    {gasSponsored ? "Policy configured" : "Not configured"}
                  </Badge>
                </Row>
              </Card>

              <Card variant="surface">
                <Flex align="center" justify="between" mb="2">
                  <Text weight="bold" size="2">EIP-7702 delegation</Text>
                  <Badge
                    variant="soft"
                    color={inspection?.delegation.delegated ? "green" : "gray"}
                  >
                    {inspection?.delegation.delegated ? "Delegated" : "Not delegated"}
                  </Badge>
                </Flex>

                {inspection?.delegation.delegated ? (
                  <Row label="Delegate">
                    <Code size="1">{inspection.delegation.delegate}</Code>
                    <Button
                      variant="ghost"
                      size="1"
                      onClick={() => copy(inspection.delegation.delegate!)}
                    >
                      <Copy className="w-3 h-3" />
                    </Button>
                  </Row>
                ) : (
                  <Text size="1" color="gray">
                    This account has no EIP-7702 designator on-chain.
                  </Text>
                )}

                {inspection?.delegation.malformed && (
                  <Callout.Root color="amber" size="1" mt="2">
                    <Callout.Text>
                      Code starts with the EIP-7702 designator prefix but is not a valid
                      23-byte delegation designator.
                    </Callout.Text>
                  </Callout.Root>
                )}

                <Text size="1" color="gray" as="p" mt="2">
                  Raw code: {inspection ? `${inspection.code.slice(0, 34)}${inspection.code.length > 34 ? "…" : ""}` : "-"}
                </Text>
              </Card>

              <Card variant="surface">
                <Flex align="center" justify="between" mb="2">
                  <Text weight="bold" size="2">Recent activity</Text>
                  <Badge variant="soft" color="gray">{operations.length}</Badge>
                </Flex>

                {operations.length === 0 ? (
                  <Text size="1" color="gray">
                    No operations recorded on this network yet.
                  </Text>
                ) : (
                  <Flex direction="column" gap="2">
                    {operations.map((op) => (
                      <Flex
                        key={op.id}
                        align="center"
                        justify="between"
                        gap="2"
                        className="rounded-md border p-2"
                      >
                        <Flex align="center" gap="2" style={{ minWidth: 0 }}>
                          <StatusIcon status={op.status} />
                          <div style={{ minWidth: 0 }}>
                            <Text size="2" className="truncate">
                              {op.value}
                              {op.to ? ` → ${op.to.slice(0, 8)}…${op.to.slice(-4)}` : ""}
                            </Text>
                            <Text size="1" color="gray" as="div" className="truncate">
                              {op.txHash ?? op.id}
                            </Text>
                            {op.error && (
                              <Text size="1" color="red" as="div" className="truncate">
                                {op.error}
                              </Text>
                            )}
                          </div>
                        </Flex>
                        <Flex align="center" gap="2" className="shrink-0">
                          {op.sponsored && (
                            <Badge variant="soft" color="green" className="text-xs" title="Gas sponsorship was requested for this operation">⚡</Badge>
                          )}
                          {op.isUserOp && (
                            <Badge variant="soft" color="gray" className="text-xs">AA</Badge>
                          )}
                          {op.gasUsed && (
                            <Text size="1" color="gray">{op.gasUsed} gas</Text>
                          )}
                          <Text size="1" color="gray">
                            {new Date(op.timestamp).toLocaleTimeString()}
                          </Text>
                        </Flex>
                      </Flex>
                    ))}
                  </Flex>
                )}
              </Card>

              <PasskeyCard />
              <GuardianCard />
              <SessionKeysCard />

              {error && (
                <Callout.Root color="red" size="1">
                  <Callout.Text>{error}</Callout.Text>
                </Callout.Root>
              )}
            </>
          )}
        </Flex>
      </PageBody>
    </PageContainer>
  )
}
