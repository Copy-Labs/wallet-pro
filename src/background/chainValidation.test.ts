// @vitest-environment node

import { describe, expect, it } from "vitest"

import { isValidUrl, validateChainConfig } from "~background/chainValidation"

const validConfig = {
  chainId: "0x1",
  chainName: "Test Chain",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: ["https://rpc.example.com"],
  blockExplorerUrls: ["https://explorer.example.com"]
}

describe("isValidUrl", () => {
  it("accepts absolute URLs only", () => {
    expect(isValidUrl("https://rpc.example.com")).toBe(true)
    expect(isValidUrl("not a url")).toBe(false)
    expect(isValidUrl("/relative")).toBe(false)
  })
})

describe("validateChainConfig", () => {
  it("accepts a complete config", () => {
    expect(validateChainConfig(validConfig)).toEqual({ isValid: true, errors: [] })
  })

  it("requires chainId, chainName, nativeCurrency and rpcUrls", () => {
    const { isValid, errors } = validateChainConfig({})
    expect(isValid).toBe(false)
    expect(errors).toEqual(
      expect.arrayContaining([
        "chainId is required",
        "chainName is required and must be a non-empty string",
        "nativeCurrency is required",
        "rpcUrls is required and must be a non-empty array"
      ])
    )
  })

  it("rejects a non-positive chainId", () => {
    expect(validateChainConfig({ ...validConfig, chainId: "0x0" }).errors).toContain(
      "chainId must be a positive number"
    )
  })

  it("rejects invalid rpc and explorer URLs", () => {
    expect(validateChainConfig({ ...validConfig, rpcUrls: ["nope"] }).errors).toContain(
      "rpcUrls must contain valid URLs"
    )
    expect(
      validateChainConfig({ ...validConfig, blockExplorerUrls: ["nope"] }).errors
    ).toContain("blockExplorerUrls must contain valid URLs")
  })

  it("rejects out-of-range decimals", () => {
    expect(
      validateChainConfig({
        ...validConfig,
        nativeCurrency: { name: "X", symbol: "X", decimals: 19 }
      }).errors
    ).toContain("nativeCurrency.decimals must be a number between 0 and 18")
  })

  it("accepts 0 decimals", () => {
    const result = validateChainConfig({
      ...validConfig,
      nativeCurrency: { name: "X", symbol: "X", decimals: 0 }
    })
    expect(result.isValid).toBe(true)
  })
})
