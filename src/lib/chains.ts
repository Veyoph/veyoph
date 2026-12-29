import {
  SOLANA_CAIP2,
  SOLANA_DEFAULT_RPC_URL,
  SOLANA_EXPLORER_BASE,
  SOLANA_MAINNET_CHAIN_ID,
  SOLANA_NETWORK_NAME,
} from "@/lib/solana";

export interface ChainDescriptor {
  id: number;
  caip2: string;
  name: string;
  nativeCurrency: {
    decimals: number;
    name: string;
    symbol: string;
  };
  rpcUrls: {
    default: {
      http: string[];
    };
  };
  blockExplorers: {
    default: {
      name: string;
      url: string;
    };
  };
}

export const solanaMainnet: ChainDescriptor = {
  id: SOLANA_MAINNET_CHAIN_ID,
  caip2: SOLANA_CAIP2,
  name: SOLANA_NETWORK_NAME,
  nativeCurrency: {
    decimals: 9,
    name: "Solana",
    symbol: "SOL",
  },
  rpcUrls: {
    default: {
      http: [
        process.env.NEXT_PUBLIC_SOLANA_MAINNET_RPC_URL ||
          SOLANA_DEFAULT_RPC_URL,
      ],
    },
  },
  blockExplorers: {
    default: {
      name: "Solscan",
      url: SOLANA_EXPLORER_BASE,
    },
  },
};

export const SUPPORTED_SIWS_CHAIN_IDS = new Set<number>([
  SOLANA_MAINNET_CHAIN_ID,
]);

export const SUPPORTED_CHAINS = [solanaMainnet] as const;
