/**
 * Forward read-only RPC requests to the selected chain's provider.
 */

import { ethErrors } from "eth-rpc-errors"

import { createAlchemyClient } from "~config/alchemy"
import { defaultChain, getChainById } from "~config/chains"
import { getCustomNetworkByChainId, getSelectedNetwork } from "~utils/storage"
import { logger } from "~utils/logger"

export async function forwardToRPC(method: string, params: unknown): Promise<unknown> {
  try {
    const selectedChainId = await getSelectedNetwork()
    const customNetwork = selectedChainId
      ? await getCustomNetworkByChainId(selectedChainId)
      : null

    const client = customNetwork
      ? createAlchemyClient({
          id: customNetwork.chainId,
          name: customNetwork.name,
          nativeCurrency: customNetwork.currency,
          rpcUrls: {
            default: { http: [customNetwork.rpcUrl] },
            public: { http: [customNetwork.rpcUrl] }
          },
          blockExplorers: customNetwork.blockExplorerUrl
            ? { default: { name: "Explorer", url: customNetwork.blockExplorerUrl } }
            : undefined
        } as any)
      : createAlchemyClient(
          (selectedChainId ? getChainById(selectedChainId) : null) ?? defaultChain
        )

    logger.debug("[Background] Forwarding RPC request:", method, params)

    return await client.request({
      method: method as any,
      params: params as any
    })
  } catch (error) {
    logger.error("[Background] RPC forwarding failed:", error)
    throw ethErrors.rpc.internal({
      message: `RPC request failed: ${(error as Error).message}`
    })
  }
}
