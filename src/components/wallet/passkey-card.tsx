import { useEffect, useRef, useState } from "react"

import { Badge, Button, Card, Flex, Text } from "@radix-ui/themes"
import { Fingerprint, Trash2 } from "lucide-react"
import { toast } from "sonner"

import {
  buildRegisteredPasskey,
  clearRegisteredPasskey,
  createPasskeyRegistrationRequest,
  loadRegisteredPasskey,
  parsePasskeyCeremonyMessage,
  PASSKEY_CEREMONY_ORIGIN,
  saveRegisteredPasskey,
  type RegisteredPasskey
} from "~services/passkeyRegistration"
import { buildKernelAdapter, isKernelAccount } from "~services/kernelAccount"
import { useActiveAccount, useSelectedNetwork } from "~store/ui-store"
import { logger } from "~utils/logger"

/**
 * Passkey registration card. Creation runs on the hosted ceremony page
 * (extension pages cannot be a WebAuthn RP); this card opens it in a tab,
 * validates the nonce-bound postMessage reply, and stores the public key.
 * Signing with the passkey is not wired into wallet flows yet.
 */
export function PasskeyCard() {
  const account = useActiveAccount()
  const chain = useSelectedNetwork()
  const [registered, setRegistered] = useState<RegisteredPasskey | null>(null)
  const [waiting, setWaiting] = useState(false)
  const [confirmingAdmin, setConfirmingAdmin] = useState(false)
  const [rotating, setRotating] = useState(false)
  const cleanupRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    loadRegisteredPasskey()
      .then(setRegistered)
      .catch((error) => logger.error("Failed to load registered passkey:", error))
    return () => cleanupRef.current?.()
  }, [])

  const cleanup = () => {
    cleanupRef.current?.()
    cleanupRef.current = null
    setWaiting(false)
  }

  const startRegistration = () => {
    const request = createPasskeyRegistrationRequest()
    const popup = window.open(request.url, "_blank", "width=480,height=720")
    if (!popup) {
      toast.error("Could not open the passkey ceremony tab")
      return
    }
    setWaiting(true)

    const timeout = window.setTimeout(() => {
      cleanup()
      toast.error("Passkey registration timed out")
    }, 180_000)

    const handler = async (event: MessageEvent) => {
      if (event.origin !== PASSKEY_CEREMONY_ORIGIN) return
      const payload = parsePasskeyCeremonyMessage(event.data, request.nonce)
      if (!payload) {
        // Error reports carry no credential payload; surface and stop.
        const maybeError = (event.data as { error?: unknown })?.error
        if (typeof maybeError === "string" && maybeError) {
          cleanup()
          toast.error(maybeError)
        }
        return
      }
      try {
        const key = await buildRegisteredPasskey(payload, request.rpID)
        await saveRegisteredPasskey(key)
        setRegistered(key)
        cleanup()
        toast.success("Passkey registered")
      } catch (error) {
        logger.error("Failed to save passkey:", error)
        cleanup()
        toast.error("Received passkey data but failed to save it")
      }
    }

    cleanupRef.current = () => {
      window.clearTimeout(timeout)
      window.removeEventListener("message", handler)
    }
    window.addEventListener("message", handler)
  }

  const remove = async () => {
    try {
      await clearRegisteredPasskey()
      setRegistered(null)
      toast.success("Passkey removed")
    } catch (error) {
      logger.error("Failed to remove passkey:", error)
      toast.error("Failed to remove passkey")
    }
  }

  return (
    <Card variant="surface" className="p-4">
      <Flex align="center" justify="between" gap="2" mb="3">
        <Flex align="center" gap="2">
          <Fingerprint className="w-4 h-4" />
          <Text weight="bold">Passkey</Text>
        </Flex>
        <Badge variant="soft" color={registered ? "green" : "gray"}>
          {registered ? "Registered" : "Not registered"}
        </Badge>
      </Flex>

      {registered ? (
        <Flex direction="column" gap="2">
          <Text size="2" color="gray">
            Credential: {registered.authenticatorId.slice(0, 12)}…
          </Text>
          <Text size="2" color="gray">
            Public key X: {`0x${registered.pubX.toString(16).padStart(64, "0").slice(0, 18)}…`}
          </Text>
          <Text size="2" color="gray">
            Relying party: {registered.rpID}
          </Text>
          <Flex>
            <Button variant="soft" color="red" size="1" onClick={remove}>
              <Trash2 className="w-3 h-3" /> Remove passkey
            </Button>
          </Flex>
          <Text size="1" color="gray">
            Registration only for now — signing with this passkey is not yet
            wired into wallet flows.
          </Text>
          {account && isKernelAccount(account) && (
            <Flex direction="column" gap="2">
              <Text size="2" color="amber">
                Warning: setting this passkey as Kernel admin rotates the
                root validator. The EOA owner will no longer be able to sign
                for this account until passkey signing is wired — only
                confirm if you understand this lock-out.
              </Text>
              <Flex>
                <Button
                  variant={confirmingAdmin ? "solid" : "soft"}
                  color={confirmingAdmin ? "red" : undefined}
                  size="1"
                  disabled={rotating}
                  onClick={async () => {
                    if (!confirmingAdmin) {
                      setConfirmingAdmin(true)
                      return
                    }
                    setRotating(true)
                    try {
                      const adapter = buildKernelAdapter(account, chain)
                      await adapter.addPasskey(chain, registered.authenticatorId, {
                        mode: "owner"
                      })
                      toast.success("Passkey set as Kernel admin")
                    } catch (error: any) {
                      logger.error("Failed to set passkey as admin:", error)
                      toast.error(error?.message ?? "Failed to rotate admin to passkey")
                    } finally {
                      setRotating(false)
                      setConfirmingAdmin(false)
                    }
                  }}
                >
                  {rotating
                    ? "Rotating…"
                    : confirmingAdmin
                      ? "Click again to confirm rotation"
                      : "Set as Kernel admin"}
                </Button>
              </Flex>
            </Flex>
          )}
        </Flex>
      ) : (
        <Flex direction="column" gap="2">
          <Text size="2" color="gray">
            Register a passkey on this device to use as a future admin key.
            Creation happens on the Wallet Pro ceremony page; only the
            public key is shared with your wallet.
          </Text>
          <Flex>
            <Button onClick={startRegistration} disabled={waiting}>
              {waiting ? "Waiting for ceremony…" : "Create passkey"}
            </Button>
          </Flex>
        </Flex>
      )}
    </Card>
  )
}
