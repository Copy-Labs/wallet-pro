// @vitest-environment node

import { describe, expect, it } from "vitest"

import {
  isPublicMethod,
  PUBLIC_METHODS,
  READ_ONLY_FORWARD_METHODS,
  UNLOCK_PROMPT_METHODS
} from "~background/publicMethods"

describe("public methods allowlist", () => {
  it("allows read-only RPC and chain metadata", () => {
    for (const method of READ_ONLY_FORWARD_METHODS) {
      expect(isPublicMethod(method)).toBe(true)
    }
    expect(isPublicMethod("eth_chainId")).toBe(true)
  })

  it("allows disconnecting and watching assets without unlock", () => {
    expect(isPublicMethod("wallet_revokePermissions")).toBe(true)
    expect(isPublicMethod("wallet_disconnectDapp")).toBe(true)
    expect(isPublicMethod("wallet_watchAsset")).toBe(true)
  })

  it("does not allow anything that touches keys or sends transactions", () => {
    for (const method of [
      "eth_sendTransaction",
      "eth_signTransaction",
      "eth_sign",
      "personal_sign",
      "eth_signTypedData_v4",
      "eth_requestAccounts",
      "wallet_switchEthereumChain",
      "wallet_addEthereumChain"
    ]) {
      expect(isPublicMethod(method)).toBe(false)
    }
  })

  it("prompts for unlock on connect/permission methods", () => {
    expect(UNLOCK_PROMPT_METHODS.has("eth_requestAccounts")).toBe(true)
    expect(UNLOCK_PROMPT_METHODS.has("eth_sendTransaction")).toBe(false)
  })

  it("public and unlock-prompt sets do not overlap in a conflicting way", () => {
    for (const method of UNLOCK_PROMPT_METHODS) {
      expect(PUBLIC_METHODS.has(method)).toBe(false)
    }
  })
})
