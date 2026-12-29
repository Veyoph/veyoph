import {
  VEYOPH_COMPUTE_ESCROW_ADDRESS,
  VEYOPH_COMPUTE_ESCROW_OPERATOR_ADDRESS,
} from "@/lib/rentals/escrow-abi";
import {
  SOLANA_MAINNET_CHAIN_ID,
  SOLANA_NETWORK_NAME,
  solscanAccountUrl,
} from "@/lib/solana";
import {
  OPEN_MARKET_BUYBACK_LEDGER,
  VEYOPH_STAKING_CONTRACT_ADDRESS,
  VEYOPH_STAKING_OWNER_ADDRESS,
  VEYOPH_STAKING_VAULT_ADDRESS,
} from "@/lib/staking/constants";

export interface OnChainAddressDisclosure {
  id: string;
  label: string;
  address: string;
  entityKind: "verified_program" | "operational_wallet";
  holdsUserStake: boolean;
  custodySummary: string;
  explorerUrl: string;
}

export interface FeeAllocationBucket {
  id: string;
  title: string;
  status: string;
  summary: string;
  verifiableProof: string;
}

export const ON_CHAIN_ADDRESS_DISCLOSURES: readonly OnChainAddressDisclosure[] = [
  {
    id: "compute-escrow-program",
    label: "Compute Lease Escrow Program (veyoph_compute_escrow)",
    address: VEYOPH_COMPUTE_ESCROW_ADDRESS,
    entityKind: "verified_program",
    holdsUserStake: false,
    custodySummary:
      "Anchor escrow program on Solana Mainnet locking USDC, SOL, NVDAx, and ecosystem SPL compute rental deposits with a 30-minute provisioning timeout and permissionless buyer self-refund.",
    explorerUrl: solscanAccountUrl(VEYOPH_COMPUTE_ESCROW_ADDRESS),
  },
  {
    id: "staking-vault-program",
    label: "Staking Rewards Program",
    address: VEYOPH_STAKING_CONTRACT_ADDRESS,
    entityKind: "verified_program",
    holdsUserStake: true,
    custodySummary:
      "Program-controlled vault PDA architecture with zero admin drain instructions over user staked principal.",
    explorerUrl: solscanAccountUrl(VEYOPH_STAKING_CONTRACT_ADDRESS),
  },
  {
    id: "escrow-hot-operator",
    label: "Escrow Provisioning Operator",
    address: VEYOPH_COMPUTE_ESCROW_OPERATOR_ADDRESS,
    entityKind: "operational_wallet",
    holdsUserStake: false,
    custodySummary:
      "Automated Ed25519 operator key authorized only to invoke confirm_delivery, refund_lease, and post-expiry settlement.",
    explorerUrl: solscanAccountUrl(VEYOPH_COMPUTE_ESCROW_OPERATOR_ADDRESS),
  },
  {
    id: "staking-vault-pda",
    label: "Reward Reserve Staging Account",
    address: VEYOPH_STAKING_VAULT_ADDRESS,
    entityKind: "operational_wallet",
    holdsUserStake: false,
    custodySummary:
      "Dedicated staging account for epoch reward funding and protocol reserve operations.",
    explorerUrl: solscanAccountUrl(VEYOPH_STAKING_VAULT_ADDRESS),
  },
  {
    id: "protocol-liquidity-treasury",
    label: "Protocol & Cloud Liquidity Treasury",
    address: VEYOPH_STAKING_OWNER_ADDRESS,
    entityKind: "operational_wallet",
    holdsUserStake: false,
    custodySummary:
      "Receives settled compute fees to fund upstream Vast.ai and Vultr Cloud GPU liquidity pools, Solana transaction fees, and core infrastructure engineering.",
    explorerUrl: solscanAccountUrl(VEYOPH_STAKING_OWNER_ADDRESS),
  },
];

export const CREATOR_FEE_ALLOCATION_BUCKETS: readonly FeeAllocationBucket[] = [
  {
    id: "cloud-gpu-liquidity",
    title: "Upstream GPU Cloud Liquidity Pools (Vast.ai & Vultr)",
    status: "Active USD compute reserves",
    summary:
      "Pre-funds master USD provider balances on Vast.ai and Vultr Cloud GPU so builders and x402 agents can boot dedicated SSH instances in USDC, SOL, and NVDAx on Solana without fiat credit cards.",
    verifiableProof:
      "Live pool readiness exposed at GET /api/rentals/config and settled on Solana Mainnet.",
  },
  {
    id: "engineering-and-infra",
    title: "Core Development, Solana Anchor Programs & 16-Cloud Infra",
    status: "Anchor escrow program · 16 live cloud adapters",
    summary:
      "Covers ongoing protocol engineering, Solana program deployments, 15-minute multi-cloud market ingestion workers, Arbitrage Spread Radar, and security maintenance.",
    verifiableProof:
      "Open-source repository published under github.com/Veyoph/veyoph.",
  },
];

export function buildPublicTreasuryLedgerSnapshot() {
  return {
    object: "veyoph_public_treasury_disclosure",
    chainId: SOLANA_MAINNET_CHAIN_ID,
    network: SOLANA_NETWORK_NAME,
    generatedAt: new Date().toISOString(),
    custodyGuarantee:
      "Non-custodial Solana Anchor escrow and PDA vaults isolate user deposits from operational hot keys.",
    escrowRoutingPolicy:
      "Direct 1-click crypto GPU rentals (USDC, SOL, NVDAx) settle on Solana Mainnet with 30-minute permissionless timeout refund protection.",
    addresses: ON_CHAIN_ADDRESS_DISCLOSURES,
    creatorFeeAllocations: CREATOR_FEE_ALLOCATION_BUCKETS,
    onChainBuybackAndBurnLedger: OPEN_MARKET_BUYBACK_LEDGER,
  };
}
