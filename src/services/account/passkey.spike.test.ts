// @vitest-environment node

/**
 * Passkey (Kernel WebAuthn validator) spike harness
 *
 * Proves a real WebAuthn assertion can drive a Kernel account:
 *   1. Chromium's CDP virtual authenticator (CTAP2, resident key, UV) runs a
 *      real registration ceremony on http://localhost (a secure context);
 *      pubX/pubY are extracted from the attestation response SPKI
 *      (response.getPublicKey()), the same extraction ZeroDev's
 *      toWebAuthnKey performs via SimpleWebAuthn. Production difference:
 *      a physical/platform authenticator and browser UI instead of the
 *      virtual one.
 *   2. The credential becomes the Kernel account's *sudo* validator via
 *      @zerodev/passkey-validator (V0_0_3_PATCHED).
 *   3. ERC-1271 signature validation succeeds (and fails for a wrong message).
 *   4. A UserOperation signed with a fresh WebAuthn assertion executes
 *      through EntryPoint 0.7.
 *
 * ZeroDev signs by calling navigator.credentials.get in a browser context;
 * vitest runs in Node, so `signMessageCallback` bridges each assertion to
 * the Playwright page and ABI-encodes it exactly like the SDK does.
 *
 * Opt-in: `PASSKEY_SPIKE=1 pnpm test:spike:passkey` with SPIKE_RPC_URL set to
 * a running anvil fork of Sepolia (e.g. via the RPC proxy). Skipped otherwise.
 */

import { createServer, type Server } from "node:http"
import { createPublicKey as createNodePublicKey, createVerify as createNodeVerify } from "node:crypto"

import { chromium, type Browser, type Page } from "@playwright/test"
import { afterAll, describe, expect, it } from "vitest"
import {
  createPublicClient,
  createWalletClient,
  encodeAbiParameters,
  http,
  keccak256,
  parseEther,
  toHex,
  type Hex
} from "viem"
import { entryPoint07Abi, toPackedUserOperation } from "viem/account-abstraction"
import { mnemonicToAccount } from "viem/accounts"
import { sepolia } from "viem/chains"

import { createKernelAccount } from "@zerodev/sdk"
import { getEntryPoint, KERNEL_V3_3 } from "@zerodev/sdk/constants"
import {
  PasskeyValidatorContractVersion,
  toPasskeyValidator
} from "@zerodev/passkey-validator"
import {
  b64ToBytes,
  findQuoteIndices,
  hexStringToUint8Array,
  parseAndNormalizeSig,
  uint8ArrayToHexString,
  type WebAuthnKey
} from "@zerodev/webauthn-key"

const RPC = process.env.SPIKE_RPC_URL ?? ""
const RP_ID = "localhost"

let browser: Browser | undefined
let server: Server | undefined
let snapshotId: string | undefined

afterAll(async () => {
  await browser?.close().catch(() => {})
  server?.close()
  if (snapshotId) {
    try {
      const client = createPublicClient({
        chain: sepolia,
        transport: http(RPC, { timeout: 30_000 })
      }) as any
      await client.request({ method: "anvil_revert", params: [snapshotId] })
    } catch {
      // best effort
    }
  }
})

describe.skipIf(process.env.PASSKEY_SPIKE !== "1" || !RPC)("passkeys spike", () => {
  it(
    "drives a Kernel account with a virtual-authenticator credential",
    async () => {
      const publicClient = createPublicClient({
        chain: sepolia,
        transport: http(RPC, { timeout: 120_000 })
      }) as any
      try {
        snapshotId = await publicClient.request({ method: "anvil_snapshot" })
      } catch {
        snapshotId = undefined
      }

      // --- Browser + virtual authenticator ----------------------------------
      server = createServer((_req, res) => {
        res.setHeader("content-type", "text/html")
        res.end("<!doctype html><title>passkey spike</title>")
      })
      await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve))
      const { port } = server.address() as { port: number }

      browser = await chromium.launch({ headless: true, channel: "chromium" } as any)
      const context = await browser.newContext()
      const page: Page = await context.newPage()
      const cdp = await context.newCDPSession(page)
      await cdp.send("WebAuthn.enable")
      await cdp.send("WebAuthn.addVirtualAuthenticator", {
        options: {
          protocol: "ctap2",
          transport: "usb",
          hasResidentKey: true,
          hasUserVerification: true,
          isUserVerified: true,
          automaticPresenceSimulation: true
        }
      } as any)
      await page.goto(`http://localhost:${port}/`)

      // --- Registration ceremony (real CTAP2 create via the virtual
      //     authenticator) -----------------------------------------------------
      const registration = await page.evaluate(async (rpId: string) => {
        const toB64 = (buf: ArrayBuffer) => {
          const bytes = new Uint8Array(buf)
          let binary = ""
          for (let i = 0; i < bytes.length; i += 0x8000) {
            binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
          }
          return btoa(binary)
        }
        const cred = (await navigator.credentials.create({
          publicKey: {
            challenge: crypto.getRandomValues(new Uint8Array(32)),
            rp: { name: "Wallet Pro Spike", id: rpId },
            user: {
              id: Uint8Array.from([119, 97, 108, 108, 101, 116, 45, 112, 114, 111]),
              name: "spike@wallet-pro.local",
              displayName: "Wallet Pro Spike"
            },
            pubKeyCredParams: [{ type: "public-key", alg: -7 }],
            attestation: "direct",
            authenticatorSelection: {
              residentKey: "required",
              userVerification: "required"
            },
            timeout: 30_000
          }
        })) as PublicKeyCredential
        if (!cred) throw new Error("credential creation returned null")
        const response = cred.response as AuthenticatorAttestationResponse
        const spki = ((response as any).getPublicKey?.() ??
          (cred as any).getPublicKey?.()) as ArrayBuffer | null
        return {
          id: cred.id,
          spkiBase64: spki ? toB64(spki) : null
        }
      }, RP_ID)
      if (!registration.spkiBase64) {
        throw new Error(
          "virtual authenticator returned no SPKI public key from registration"
        )
      }
      const spki = Buffer.from(registration.spkiBase64, "base64")
      const spkiKey = await crypto.subtle.importKey(
        "spki",
        new Uint8Array(spki),
        { name: "ECDSA", namedCurve: "P-256" },
        true,
        ["verify"]
      )
      const raw = Buffer.from(await crypto.subtle.exportKey("raw", spkiKey))
      const pubX = BigInt(`0x${raw.subarray(1, 33).toString("hex")}`)
      const pubY = BigInt(`0x${raw.subarray(33, 65).toString("hex")}`)
      const authenticatorId = registration.id
      const credIdBytes = Buffer.from(authenticatorId, "base64url")
      const authenticatorIdHash = keccak256(toHex(new Uint8Array(credIdBytes))) as Hex
      const nodePublicKey = createNodePublicKey({ key: spki, format: "der", type: "spki" })

      // --- Assertion bridge ---------------------------------------------------
      const signMessageCallback = Object.assign(
        async (message: { raw?: unknown } | string, _rpId: string, _chainId: number) => {
          const rawMessage =
            typeof message === "string"
              ? message
              : ((message as { raw?: unknown }).raw as string)
          const challengeHex = rawMessage.startsWith("0x")
            ? rawMessage.slice(2)
            : rawMessage
          const challenge = Array.from(hexStringToUint8Array(challengeHex))

          const assertion = await page.evaluate(
            async ({ challengeBytes, credIdB64 }: { challengeBytes: number[]; credIdB64: string }) => {
              const toB64 = (buf: ArrayBuffer) => {
                const bytes = new Uint8Array(buf)
                let binary = ""
                for (let i = 0; i < bytes.length; i += 0x8000) {
                  binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
                }
                return btoa(binary)
              }
              const b64urlToBytes = (value: string) => {
                const b64 = value.replace(/-/g, "+").replace(/_/g, "/")
                const padded = b64.padEnd(b64.length + ((4 - (b64.length % 4)) % 4), "=")
                const binary = atob(padded)
                return Uint8Array.from(binary, (c) => c.charCodeAt(0))
              }
              const cred = (await navigator.credentials.get({
                publicKey: {
                  challenge: Uint8Array.from(challengeBytes),
                  allowCredentials: [
                    { type: "public-key", id: b64urlToBytes(credIdB64) }
                  ],
                  userVerification: "required"
                }
              })) as PublicKeyCredential
              if (!cred) throw new Error("assertion returned null")
              const response = cred.response as AuthenticatorAssertionResponse
              return {
                authenticatorData: toB64(response.authenticatorData),
                clientDataJSON: toB64(response.clientDataJSON),
                signature: toB64(response.signature)
              }
            },
            { challengeBytes: challenge, credIdB64: authenticatorId }
          )

          // Fixture invariant: the assertion verifies off-chain (OpenSSL)
          // before we trust it on-chain.
          const authData = Buffer.from(assertion.authenticatorData, "base64")
          const clientData = Buffer.from(assertion.clientDataJSON, "base64")
          const clientDataHash = Buffer.from(
            await crypto.subtle.digest("SHA-256", new Uint8Array(clientData))
          )
          const verifier = createNodeVerify("SHA256")
          verifier.update(Buffer.concat([authData as any, clientDataHash as any]) as any)
          expect(
            verifier.verify(nodePublicKey, Buffer.from(assertion.signature, "base64") as any)
          ).toBe(true)

          const authenticatorDataHex = uint8ArrayToHexString(b64ToBytes(assertion.authenticatorData))
          const clientDataJSON = clientData.toString("utf8")
          const { r, s } = parseAndNormalizeSig(
            uint8ArrayToHexString(b64ToBytes(assertion.signature))
          )
          return encodeAbiParameters(
            [
              { name: "authenticatorData", type: "bytes" },
              { name: "clientDataJSON", type: "string" },
              { name: "responseTypeLocation", type: "uint256" },
              { name: "r", type: "uint256" },
              { name: "s", type: "uint256" },
              { name: "usePrecompiled", type: "bool" }
            ],
            [
              authenticatorDataHex,
              clientDataJSON,
              findQuoteIndices(clientDataJSON).beforeType,
              r,
              s,
              // Software (FCL) verification path: anvil's forked EVM does not
              // activate the RIP-7212 precompile at 0x100 (eth_call returns
              // 0x), so the progressive validator must not be told to use it.
              // On real Sepolia the SDK default (true) applies.
              false
            ]
          )
        },
        { usePrecompiled: () => false }
      )

      const webAuthnKey: WebAuthnKey = {
        pubX,
        pubY,
        authenticatorId,
        authenticatorIdHash,
        rpID: RP_ID,
        signMessageCallback: signMessageCallback as WebAuthnKey["signMessageCallback"]
      }

      // --- Kernel account with passkey sudo validator -----------------------
      const walletClient = createWalletClient({
        account: mnemonicToAccount(
          "test test test test test test test test test test test junk"
        ),
        chain: sepolia,
        transport: http(RPC, { timeout: 120_000 })
      }) as any
      const entryPoint = getEntryPoint("0.7")

      const passkeyValidator = await toPasskeyValidator(publicClient, {
        webAuthnKey,
        entryPoint,
        kernelVersion: KERNEL_V3_3,
        validatorContractVersion: PasskeyValidatorContractVersion.V0_0_3_PATCHED
      })
      const account = await createKernelAccount(publicClient, {
        plugins: { sudo: passkeyValidator },
        entryPoint,
        kernelVersion: KERNEL_V3_3
      })

      const { factory, factoryData } = await account.getFactoryArgs()
      const deployHash = await walletClient.sendTransaction({ to: factory!, data: factoryData })
      await publicClient.waitForTransactionReceipt({ hash: deployHash })
      const fundHash = await walletClient.sendTransaction({
        to: account.address,
        value: parseEther("1")
      })
      await publicClient.waitForTransactionReceipt({ hash: fundHash })
      expect((await publicClient.getCode({ address: account.address }))?.length).toBeGreaterThan(2)

      // --- ERC-1271 ----------------------------------------------------------
      const message = "Wallet Pro passkey spike"
      const signature = await account.signMessage({ message })
      expect(
        await publicClient.verifyMessage({ address: account.address, message, signature })
      ).toBe(true)
      expect(
        await publicClient.verifyMessage({
          address: account.address,
          message: "a different message",
          signature
        })
      ).toBe(false)

      // --- UserOperation -------------------------------------------------------
      const recipient = "0x000000000000000000000000000000000000dEaD" as const
      const balanceBefore = await publicClient.getBalance({ address: recipient })
      const nonceKey = await account.kernelPluginManager.getNonceKey(account.address)
      const op = {
        sender: account.address,
        nonce: await publicClient.readContract({
          address: entryPoint.address,
          abi: entryPoint07Abi,
          functionName: "getNonce",
          args: [account.address, nonceKey]
        }),
        callData: await account.encodeCalls([{ to: recipient, value: 1n, data: "0x" }]),
        callGasLimit: 300_000n,
        verificationGasLimit: 1_500_000n,
        preVerificationGas: 150_000n,
        maxFeePerGas: 2_000_000_000n,
        maxPriorityFeePerGas: 1_000_000_000n,
        signature: "0x" as Hex
      }
      op.signature = await account.signUserOperation(op as any)
      const opHash = await walletClient.writeContract({
        address: entryPoint.address,
        abi: entryPoint07Abi,
        functionName: "handleOps",
        args: [[toPackedUserOperation(op as any)], walletClient.account.address]
      })
      expect((await publicClient.waitForTransactionReceipt({ hash: opHash })).status).toBe(
        "success"
      )
      expect((await publicClient.getBalance({ address: recipient })) - balanceBefore).toBe(1n)
    },
    600_000
  )
})
