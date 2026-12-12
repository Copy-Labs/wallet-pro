import { Button, Dialog, Flex } from "@radix-ui/themes"
import { LucideScan } from "lucide-react"
import { useState } from "react"

import { Scanner } from "@yudiel/react-qr-scanner"

import { logger } from "~utils/logger"

/**
 * Scan button + dialog. Calls `callback` with the first decoded value and closes.
 */
export default function QRCodeScanner({ callback }: { callback: (value: string) => void }) {
  const [open, setOpen] = useState(false)

  const handleScan = (result: Array<{ rawValue?: string }>) => {
    const value = result?.[0]?.rawValue
    if (!value) return
    callback(value)
    setOpen(false)
  }

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger>
        <Button variant={"soft"} radius={"large"} style={{ height: "100%" }}>
          <LucideScan />
        </Button>
      </Dialog.Trigger>

      <Dialog.Content
        maxWidth={{ initial: "100%", lg: "480px" }}
        height={"96dvh"}
        style={{ padding: 0 }}
      >
        <Dialog.Title style={{ paddingInline: "1rem", paddingTop: "1.4rem" }}>
          Scan QRCode
        </Dialog.Title>
        <Dialog.Description size="2" mb="4" style={{ padding: "0.8rem" }}>
          Scan a QRCode to fill in its value.
        </Dialog.Description>

        <Flex
          direction="column"
          align={"center"}
          gap="3"
          style={{ padding: "8px", borderRadius: "8px", overflow: "hidden" }}
        >
          {open && (
            <Scanner
              onScan={handleScan}
              onError={(error) => logger.warn("QR scan error:", error)}
              styles={{
                container: {
                  display: "flex",
                  flexFlow: "column nowrap",
                  alignItems: "center",
                  justifyContent: "center",
                  width: "100%",
                  height: "100%",
                  borderRadius: "8px",
                  overflow: "hidden"
                },
                video: { width: "100%", objectFit: "contain" }
              }}
              components={{ finder: true, torch: true, onOff: true }}
            />
          )}
        </Flex>

        <Flex gap="3" mt="4" justify="end">
          <Dialog.Close>
            <Button variant="soft" color="gray">
              Cancel
            </Button>
          </Dialog.Close>
        </Flex>
      </Dialog.Content>
    </Dialog.Root>
  )
}
