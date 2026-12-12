// @vitest-environment node

import { describe, expect, it } from "vitest"

import {
  buildEip155Namespaces,
  getSessionRequestError,
  isWalletConnectConfigured,
  isWalletConnectUri,
  parseCaip10,
  parseChainId,
  summarizeSessions
} from "~services/walletConnectUtils"

const ADDRESS = "0x1111111111111111111111111111111111111111"
const URI = `wc:${"a".repeat(64)}@2?relay-protocol=irn&symKey=${"b".repeat(64)}`

describe("isWalletConnectUri", () => {
  it("accepts v1/v2 pairing URIs", () => {
    expect(isWalletConnectUri(URI)).toBe(true)
    expect(isWalletConnectUri(` wc:${"a".repeat(64)}@1?bridge=x `)).toBe(true)
  })

  it("rejects everything else", () => {
    expect(isWalletConnectUri("https://example.com")).toBe(false)
    expect(isWalletConnectUri("wc:short@2?x")).toBe(false)
  })
})

describe("parseChainId / parseCaip10", () => {
  it("parses CAIP-2 chain ids", () => {
    expect(parseChainId("eip155:11155111")).toBe(11155111)
    expect(() => parseChainId("eip155:0")).toThrow(/unsupported chain/i)
    expect(() => parseChainId("solana:mainnet")).toThrow(/unsupported chain/i)
  })

  it("parses CAIP-10 accounts", () => {
    expect(parseCaip10(`eip155:1:${ADDRESS}`)).toEqual({ chainId: 1, address: ADDRESS })
    expect(() => parseCaip10(`solana:1:${ADDRESS}`)).toThrow(/unsupported account/i)
  })

  it("rejects non-decimal or malformed chain ids", () => {
    expect(() => parseChainId("eip155:0x1")).toThrow(/unsupported chain/i)
    expect(() => parseChainId("eip155:1.5")).toThrow(/unsupported chain/i)
    expect(() => parseChainId("eip155:")).toThrow(/unsupported chain/i)
    expect(() => parseChainId("eip155:1:extra")).toThrow(/unsupported chain/i)
    expect(() => parseCaip10("eip155:0x1:0x1234")).toThrow(/unsupported account/i)
    expect(() => parseCaip10("eip155:1:not-an-address")).toThrow(/unsupported account/i)
    expect(() => parseCaip10(`eip155:1:${ADDRESS}:extra`)).toThrow(/unsupported account/i)
  })

  it("guards the pairing URI check against non-strings", () => {
    expect(isWalletConnectUri(undefined as unknown as string)).toBe(false)
    expect(isWalletConnectUri(null as unknown as string)).toBe(false)
  })
})

describe("isWalletConnectConfigured", () => {
  it("reflects whether a project id is present", () => {
    expect(isWalletConnectConfigured("project-123")).toBe(true)
    expect(isWalletConnectConfigured("")).toBe(false)
    expect(isWalletConnectConfigured(undefined)).toBe(false)
  })
})

describe("buildEip155Namespaces", () => {
  it("requires an EVM chain", () => {
    expect(() => buildEip155Namespaces({}, ADDRESS)).toThrow(/does not request an EVM chain/i)
  })

  it("requires a valid address", () => {
    expect(() =>
      buildEip155Namespaces({ eip155: { chains: ["eip155:1"] } }, "0x1234")
    ).toThrow(/no active account/i)
  })

  it("builds accounts per chain and adds safe defaults", () => {
    const ns = buildEip155Namespaces(
      {
        eip155: {
          chains: ["eip155:1", "eip155:11155111"],
          methods: ["personal_sign"],
          events: ["accountsChanged"]
        }
      },
      ADDRESS
    )

    expect(ns.eip155.chains).toEqual(["eip155:1", "eip155:11155111"])
    expect(ns.eip155.accounts).toEqual([`eip155:1:${ADDRESS}`, `eip155:11155111:${ADDRESS}`])
    expect(ns.eip155.methods).toEqual(
      expect.arrayContaining(["personal_sign", "eth_accounts", "eth_chainId", "wallet_switchEthereumChain"])
    )
    // No duplicates when the dApp already requested a default.
    expect(ns.eip155.events.filter((e) => e === "accountsChanged")).toHaveLength(1)
  })
})

describe("buildEip155Namespaces filtering", () => {
  it("drops unsupported methods and invalid chains, keeps supported ones", () => {
    const ns = buildEip155Namespaces(
      {
        eip155: {
          chains: ["eip155:1", "eip155:notanumber", "solana:mainnet"],
          methods: ["personal_sign", "wallet_sendCalls", "eth_signMessage"],
          events: ["chainChanged", "someRandomEvent"]
        }
      },
      ADDRESS
    )
    expect(ns.eip155.chains).toEqual(["eip155:1"])
    expect(ns.eip155.methods).toEqual(
      expect.arrayContaining(["personal_sign", "eth_accounts", "eth_chainId", "wallet_switchEthereumChain"])
    )
    expect(ns.eip155.methods).not.toContain("wallet_sendCalls")
    expect(ns.eip155.events).toEqual(expect.arrayContaining(["chainChanged", "accountsChanged"]))
    expect(ns.eip155.events).not.toContain("someRandomEvent")
  })

  it("derives chains from accounts when chains are omitted", () => {
    const ns = buildEip155Namespaces(
      { eip155: { accounts: [`eip155:11155111:${ADDRESS}`] } },
      ADDRESS
    )
    expect(ns.eip155.chains).toEqual(["eip155:11155111"])
    expect(ns.eip155.accounts).toEqual([`eip155:11155111:${ADDRESS}`])
  })

  it("merges optional namespaces", () => {
    const ns = buildEip155Namespaces(
      { eip155: { chains: ["eip155:1"], methods: ["personal_sign"] } },
      ADDRESS,
      { eip155: { chains: ["eip155:11155111"], methods: ["eth_call"] } }
    )
    expect(ns.eip155.chains).toEqual(expect.arrayContaining(["eip155:1", "eip155:11155111"]))
    expect(ns.eip155.methods).toEqual(expect.arrayContaining(["personal_sign", "eth_call"]))
  })
})

describe("getSessionRequestError", () => {
  const session = {
    namespaces: {
      eip155: {
        chains: ["eip155:11155111"],
        methods: ["eth_accounts", "personal_sign"],
        accounts: [`eip155:11155111:${ADDRESS}`]
      }
    }
  }

  it("rejects missing sessions", () => {
    expect(getSessionRequestError(undefined, 11155111, "eth_accounts")).toMatch(/not found/i)
  })

  it("rejects chains and methods outside the approved namespace", () => {
    expect(getSessionRequestError(session, 1, "eth_accounts")).toMatch(/not part/i)
    expect(getSessionRequestError(session, 11155111, "eth_sendTransaction")).toMatch(/not part/i)
  })

  it("allows requests inside the approved namespace", () => {
    expect(getSessionRequestError(session, 11155111, "personal_sign")).toBeNull()
  })
})

describe("summarizeSessions", () => {
  it("maps metadata, chains and accounts", () => {
    const sessions = {
      topic1: {
        peer: { metadata: { name: "Test dApp", url: "https://dapp.example", icons: ["https://dapp.example/i.png"] } },
        namespaces: {
          eip155: {
            chains: ["eip155:1", "eip155:bad"],
            accounts: [`eip155:1:${ADDRESS}`]
          }
        }
      }
    }

    const [summary] = summarizeSessions(sessions)
    expect(summary).toEqual({
      topic: "topic1",
      name: "Test dApp",
      url: "https://dapp.example",
      icon: "https://dapp.example/i.png",
      chains: [1],
      accounts: [ADDRESS]
    })
  })

  it("falls back for missing metadata", () => {
    const [summary] = summarizeSessions({ t: {} })
    expect(summary.name).toBe("Unknown dApp")
    expect(summary.chains).toEqual([])
  })
})
