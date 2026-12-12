// hooks/useChainList.ts
import { useQuery } from '@tanstack/react-query';

export interface ChainData {
  name: string;
  chain: string;
  icon?: string;
  rpc: string[];
  features?: string[];
  faucets: string[];
  nativeCurrency: {
    name: string;
    symbol: string;
    decimals: number;
  };
  infoURL: string;
  shortName: string;
  chainId: number;
  networkId: number;
  explorers?: {
    name: string;
    url: string;
    standard: string;
  }[];
}

// Consumers across the chainlist UI read a mix of legacy fields (chainSlug,
// rpc entries as objects, ...) that the upstream payload does not type.
// `any[]` keeps them compiling while the runtime shape is normalized below.
const fetchChainList = async (): Promise<any[]> => {
  const response = await fetch('https://chainlist.org/rpcs.json');
  if (!response.ok) {
    throw new Error('Failed to fetch chain list');
  }

  // The endpoint returns an object keyed by chain id; consumers expect an
  // array, and the key is authoritative for chainId when the entry omits it.
  const raw = (await response.json()) as Record<string, ChainData>;
  return Object.entries(raw).map(([chainId, chain]) => ({
    ...chain,
    chainId: chain.chainId ?? Number(chainId)
  }));
};

export const useChainList = () => {
  return useQuery({
    queryKey: ['chainList'],
    queryFn: fetchChainList,
    // staleTime: 1000 * 60 * 60, // 1 hour
    // gcTime: 1000 * 60 * 60 * 24, // 24 hours
  });
};
