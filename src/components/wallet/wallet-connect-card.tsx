import { useEffect, useState } from "react"

import { Badge, Button, Card, Flex, Text, TextField } from "@radix-ui/themes"
import { Link2, Plug, Unplug } from "lucide-react"
import { toast } from "sonner"
import browser from "webextension-polyfill"

import QRCodeScanner from "~components/QRCode/QRCodeScanner"
import type { WalletConnectSessionSummary } from "~services/walletConnectUtils"
import { logger } from "~utils/logger"

/**
 * Pair and manage WalletConnect sessions. The actual pairing and request
 * handling live in the background (src/services/walletConnect.ts).
 */
export function WalletConnectCard() {
  const [uri, setUri] = useState("")
  const [sessions, setSessions] = useState<WalletConnectSessionSummary[]>([])
  const [busy, setBusy] = useState(false)

  const refresh = async () => {
    try {
      const result = await browser.runtime.sendMessage({ type: "walletconnect_sessions" })
      setSessions((result as WalletConnectSessionSummary[]) ?? [])
    } catch (error) {
      logger.error("Failed to load WalletConnect sessions:", error)
    }
  }

  useEffect(() => {
    refresh()
  }, [])

  const pair = async () => {
    if (!uri.trim()) return
    setBusy(true)
    try {
      await browser.runtime.sendMessage({ type: "walletconnect_pair", uri: uri.trim() })
      setUri("")
      toast.success("Pairing requested")
      await refresh()
    } catch (error: any) {
      toast.error(error?.message ?? "Failed to pair")
    } finally {
      setBusy(false)
    }
  }

  const disconnect = async (topic: string) => {
    try {
      await browser.runtime.sendMessage({ type: "walletconnect_disconnect", topic })
      await refresh()
      toast.success("Disconnected")
    } catch (error: any) {
      toast.error(error?.message ?? "Failed to disconnect")
    }
  }

  return (
    <Card variant="surface" className="p-4">
      <Flex align="center" gap="2" mb="3">
        <Plug className="w-4 h-4" />
        <Text weight="bold">WalletConnect</Text>
        <Badge variant="soft" color="gray">
          {sessions.length}
        </Badge>
      </Flex>

      <Flex gap="2" mb="3">
        <TextField.Root
          className="flex-1"
          placeholder="Paste a WalletConnect URI (wc:...)"
          value={uri}
          onChange={(event) => setUri(event.target.value)}
        />
        <QRCodeScanner callback={(value) => setUri(value)} />
        <Button onClick={pair} disabled={busy || !uri.trim()}>
          Pair
        </Button>
      </Flex>

      {sessions.length === 0 ? (
        <Text size="1" color="gray">
          No WalletConnect sessions. Copy the pairing URI from a dApp's WalletConnect option.
        </Text>
      ) : (
        <Flex direction="column" gap="2">
          {sessions.map((session) => (
            <Flex
              key={session.topic}
              align="center"
              justify="between"
              className="rounded-md border p-2"
              gap="2"
            >
              <Flex align="center" gap="2" style={{ minWidth: 0 }}>
                {session.icon ? (
                  <img src={session.icon} alt="" className="w-5 h-5 rounded" />
                ) : (
                  <Link2 className="w-4 h-4 shrink-0" />
                )}
                <div style={{ minWidth: 0 }}>
                  <Text size="2" className="truncate">{session.name}</Text>
                  <Text size="1" color="gray" as="div" className="truncate">
                    {session.url}
                  </Text>
                </div>
              </Flex>
              <Flex align="center" gap="2" className="shrink-0">
                <Text size="1" color="gray">
                  {session.chains.join(", ")}
                </Text>
                <Button
                  variant="ghost"
                  size="1"
                  color="red"
                  onClick={() => disconnect(session.topic)}
                >
                  <Unplug className="w-4 h-4" />
                </Button>
              </Flex>
            </Flex>
          ))}
        </Flex>
      )}
    </Card>
  )
}
