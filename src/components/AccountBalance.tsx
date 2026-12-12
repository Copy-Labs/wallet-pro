import { logger } from "~utils/logger"
import type { Chain } from "viem"
import { Text } from "@radix-ui/themes";
import { useNetworkState } from "@uidotdev/usehooks"
import React, { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useUIStore } from "~/store/ui-store";
import { fetchAccountBalance } from "~/services/balance";
import { getSelectedNetwork, getCustomNetworkByChainId } from "~/utils/storage";
import { getChainById, defaultChain } from "~/config/chains";
import { formatBalance } from "~/utils";

interface AccountBalanceProps {
    address: string;
    showSymbol?: boolean;
}

// Memoized AccountBalance component
const AccountBalanceComponent = ({ address }: AccountBalanceProps) => {
    const { selectedNetwork, walletLocked, balanceVersion } = useUIStore()
    const [accountBalance, setAccountBalance] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const network = useNetworkState();

    // Memoize the getBalance function to avoid unnecessary re-creation
    const getBalance = useCallback(async () => {
        if (!address || walletLocked) return;

        setIsLoading(true);
        try {
            const chainId = await getSelectedNetwork();

            let chain: Chain = defaultChain
            if (chainId) {
                // Check if it's a custom network first
                const customNetwork = await getCustomNetworkByChainId(chainId)
                if (customNetwork) {
                    // Convert custom network to chain-like object
                    chain = {
                        id: customNetwork.chainId,
                        name: customNetwork.name,
                        nativeCurrency: customNetwork.currency,
                        rpcUrls: {
                            default: { http: [customNetwork.rpcUrl] },
                            public: { http: [customNetwork.rpcUrl] },
                        },
                        blockExplorers: customNetwork.blockExplorerUrl ? {
                            default: { name: 'Explorer', url: customNetwork.blockExplorerUrl },
                        } : undefined,
                    }
                } else {
                    // Fall back to predefined chains
                    chain = getChainById(chainId) || defaultChain
                }
            }

            const balance = await fetchAccountBalance(address as `0x${string}`, chain);
            setAccountBalance(balance.eth);
        } catch (error) {
            logger.error("Error fetching balance:", error);
            toast.error("Error fetching balance");
            setAccountBalance("0");
        } finally {
            setIsLoading(false);
        }
    }, [address, walletLocked]);

    useEffect(() => {
        if (network.online && !walletLocked && selectedNetwork) {
            getBalance();
        }
    }, [network, getBalance, walletLocked, selectedNetwork, balanceVersion]);

    const displayBalance = accountBalance ? formatBalance(accountBalance) : isLoading ? "..." : "0.000000";

    return <Text>{displayBalance} ETH</Text>;
};

// AccountBalance.displayName = "AccountBalance";
export const AccountBalance = React.memo(AccountBalanceComponent);
