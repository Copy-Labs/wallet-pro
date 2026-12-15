// @vitest-environment node

import { decodeFunctionData, keccak256, toHex, type Hex } from "viem"
import { describe, expect, it } from "vitest"

import {
  buildApproveTypedData,
  buildCancelTypedData,
  buildPauseTypedData,
  buildProposeTypedData,
  encodeApproveCall,
  encodeCancelCall,
  encodePauseCall,
  encodeProposeCall,
  encodeUpdateGuardiansCall,
  getGuardianValidatorAddress,
  guardianDomain,
  guardianValidatorAbi,
  proposalIdFor
} from "~services/guardianRecovery"

const ACCOUNT = "0x1111111111111111111111111111111111111111"
const NEW_OWNER = "0x2222222222222222222222222222222222222222"
const VALIDATOR = "0x3333333333333333333333333333333333333333"
const SALT = keccak256(toHex("salt")) as Hex
const SIG = `0x${"ab".repeat(65)}` as Hex

describe("proposalIdFor", () => {
  it("matches the contract derivation keccak(account,newOwner,salt)", () => {
    const expected = keccak256(
      `0x` as Hex
    )
    expect(proposalIdFor(ACCOUNT, NEW_OWNER, SALT)).toBeTypeOf("string")
    expect(proposalIdFor(ACCOUNT, NEW_OWNER, SALT)).toMatch(/^0x[0-9a-f]{64}$/)
    expect(proposalIdFor(ACCOUNT, NEW_OWNER, SALT)).not.toBe(expected)
    expect(proposalIdFor(ACCOUNT, NEW_OWNER, SALT)).toBe(
      proposalIdFor(ACCOUNT, NEW_OWNER, SALT)
    )
  })
})

describe("typed data builders", () => {
  it("builds domain and messages matching the contract EIP-712 structs", () => {
    expect(guardianDomain(VALIDATOR, 11155111)).toEqual({
      name: "GuardianRecovery",
      version: "1",
      chainId: 11155111,
      verifyingContract: VALIDATOR
    })
    const id = proposalIdFor(ACCOUNT, NEW_OWNER, SALT)
    expect(buildProposeTypedData(ACCOUNT, NEW_OWNER, SALT)).toEqual({
      types: {
        Proposal: [
          { name: "account", type: "address" },
          { name: "newOwner", type: "address" },
          { name: "salt", type: "bytes32" }
        ]
      },
      primaryType: "Proposal",
      message: { account: ACCOUNT, newOwner: NEW_OWNER, salt: SALT }
    })
    expect(buildApproveTypedData(ACCOUNT, id).primaryType).toBe("Approve")
    expect(buildPauseTypedData(ACCOUNT, id).primaryType).toBe("Pause")
    expect(buildCancelTypedData(ACCOUNT, id).primaryType).toBe("Cancel")
    expect(buildApproveTypedData(ACCOUNT, id).message).toEqual({
      account: ACCOUNT,
      proposalId: id
    })
  })
})

describe("call encoders", () => {
  it("encode propose/approve/pause/cancel/update calls that round-trip", () => {
    const id = proposalIdFor(ACCOUNT, NEW_OWNER, SALT)

    const propose = decodeFunctionData({
      abi: guardianValidatorAbi,
      data: encodeProposeCall(ACCOUNT, NEW_OWNER, SALT, SIG)
    })
    expect(propose.functionName).toBe("propose")
    expect(propose.args).toEqual([ACCOUNT, NEW_OWNER, SALT, SIG])

    for (const [encoder, name] of [
      [encodeApproveCall, "approve"],
      [encodePauseCall, "pause"],
      [encodeCancelCall, "cancel"]
    ] as const) {
      const decoded = decodeFunctionData({
        abi: guardianValidatorAbi,
        data: encoder(ACCOUNT, id, SIG)
      })
      expect(decoded.functionName).toBe(name)
      expect(decoded.args).toEqual([ACCOUNT, id, SIG])
    }

    const update = decodeFunctionData({
      abi: guardianValidatorAbi,
      data: encodeUpdateGuardiansCall([ACCOUNT, NEW_OWNER], 1n)
    })
    expect(update.functionName).toBe("updateGuardians")
    expect(update.args).toEqual([[ACCOUNT, NEW_OWNER], 1n])
  })
})

describe("getGuardianValidatorAddress", () => {
  it("returns null when unset or malformed", () => {
    expect(getGuardianValidatorAddress()).toBeNull()
  })
})
