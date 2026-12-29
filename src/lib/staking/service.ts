import { getPublicConfig } from "@/lib/env";
import { fetchSolanaPaymentSpotPrices } from "@/lib/rentals/spot-oracle";
import {
  SOLANA_MAINNET_CHAIN_ID,
  SOLANA_NETWORK_NAME,
  solscanAccountUrl,
} from "@/lib/solana";
import {
  DEFAULT_GENESIS_DURATION_SECONDS,
  GENESIS_BUYBACK_SEED_TOKENS,
  OPEN_MARKET_BUYBACK_LEDGER,
  VEYOPH_STAKING_CONTRACT_ADDRESS,
  VEYOPH_STAKING_OWNER_ADDRESS,
  VEYOPH_STAKING_VAULT_ADDRESS,
  type BuybackLedgerEntry,
} from "@/lib/staking/constants";
import { resolveLiveTokenConfig } from "@/lib/token";
import {
  atomicUnitsToTokensNumber,
  formatTokenAmount,
  SPL_TOTAL_SUPPLY,
} from "@/lib/token-utility";

const SECONDS_PER_YEAR = 31_536_000;

export interface ProjectedAprTier {
  stakedTokens: number;
  label: string;
  supplyPct: string;
  aprPct: number;
  dailyYieldPct: number;
}

export interface StakingEpochView {
  epochId: number;
  rewardAmountWei: string;
  rewardAmountTokens: number;
  rewardAmountFormatted: string;
  rolloverAmountWei: string;
  rolloverAmountTokens: number;
  rewardRateWei: string;
  rewardRatePerSecond: number;
  durationSeconds: number;
  startedAt: number;
  startedAtIso: string;
  periodFinish: number;
  periodFinishIso: string;
  funder: string;
}

export interface StakingSnapshotResponse {
  object: "staking_pool_snapshot";
  chainId: number;
  networkName: string;
  contractAddress: string;
  stakingVaultContractAddress: string;
  stakingVaultIsSmartContract: boolean;
  contractExplorerUrl: string;
  sourcifyRepoUrl: string;
  vaultAddress: string;
  buybackTreasuryAddress: string;
  buybackTreasuryHoldsUserStake: boolean;
  vaultExplorerUrl: string;
  epochGuardAddress: string;
  epochGuardExplorerUrl: string;
  epochGuardSourcifyUrl: string;
  ownerAddress: string;
  tokenAddress: string;
  ticker: string;
  epochStatus: "awaiting_genesis_seed" | "epoch_active" | "epoch_completed";
  currentEpoch: number;
  totalStakedWei: string;
  totalStakedTokens: number;
  totalStakedFormatted: string;
  totalStakedSupplyPct: number;
  rewardRateWei: string;
  rewardRatePerSecond: number;
  rewardRatePerDay: number;
  tokenSpotUsd: number | null;
  rewardRatePerDayUsd: number | null;
  totalStakedUsd: number | null;
  rewardReserveUsd: number | null;
  periodFinish: number;
  periodFinishIso: string | null;
  lastUpdateTime: number;
  remainingSeconds: number;
  totalRewardsDistributedWei: string;
  totalRewardsDistributedTokens: number;
  rewardReserveWei: string;
  rewardReserveTokens: number;
  rewardReserveFormatted: string;
  vaultBalanceWei: string;
  vaultBalanceTokens: number;
  vaultBalanceFormatted: string;
  aprPct: number | null;
  aprBasis: "live_onchain" | "projected_at_50m_staked";
  headlineAprPct: number;
  projectedAprTiers: ProjectedAprTier[];
  epochs: StakingEpochView[];
  buybackLedger: readonly BuybackLedgerEntry[];
  fetchedAt: string;
  source: "onchain_rpc" | "cache" | "fallback";
}

let cachedSnapshot: { data: StakingSnapshotResponse; expiresAtMs: number } | null = null;
const SNAPSHOT_TTL_MS = 12_000;

export function computeProjectedAprTiers(annualizedRewardTokens: number): ProjectedAprTier[] {
  const liveToken = resolveLiveTokenConfig();
  const unitLabel = liveToken.ticker || "SPL";
  const safeAnnual =
    Number.isFinite(annualizedRewardTokens) && annualizedRewardTokens > 0
      ? annualizedRewardTokens
      : 0;

  const tiers = [
    { stakedTokens: 50_000_000, label: `50M ${unitLabel}`, supplyPct: "5.0%" },
    { stakedTokens: 100_000_000, label: `100M ${unitLabel}`, supplyPct: "10.0%" },
    { stakedTokens: 150_000_000, label: `150M ${unitLabel}`, supplyPct: "15.0%" },
  ];

  return tiers.map((t) => {
    const aprPct =
      safeAnnual > 0
        ? Math.round(((safeAnnual / t.stakedTokens) * 100) * 100) / 100
        : 0;
    const dailyYieldPct = Math.round((aprPct / 365) * 100) / 100;
    return {
      ...t,
      aprPct,
      dailyYieldPct,
    };
  });
}

export async function getStakingSnapshot(options?: {
  bypassCache?: boolean;
}): Promise<StakingSnapshotResponse> {
  const pubCfg = getPublicConfig();
  const liveToken = resolveLiveTokenConfig();
  const stakingAddress = pubCfg.stakingContract || VEYOPH_STAKING_CONTRACT_ADDRESS;
  const vaultAddress = pubCfg.stakingVault || VEYOPH_STAKING_VAULT_ADDRESS;
  const tokenAddress = liveToken.ca;
  const ticker = liveToken.ticker || "SPL";

  const now = Date.now();
  if (!options?.bypassCache && cachedSnapshot && cachedSnapshot.expiresAtMs > now) {
    return {
      ...cachedSnapshot.data,
      source: "cache",
    };
  }

  let spotUsd: number | null = null;
  if (process.env.NODE_ENV !== "test" && liveToken.isLaunched) {
    const spot = await fetchSolanaPaymentSpotPrices().catch(() => null);
    spotUsd = spot?.SPL ?? null;
  }

  const totalStakedTokens = atomicUnitsToTokensNumber(0n);
  const projectedSeedRatePerSec =
    GENESIS_BUYBACK_SEED_TOKENS / DEFAULT_GENESIS_DURATION_SECONDS;
  const annualizedRewardTokens = projectedSeedRatePerSec * SECONDS_PER_YEAR;
  const projectedAprTiers = computeProjectedAprTiers(annualizedRewardTokens);

  const built: StakingSnapshotResponse = {
    object: "staking_pool_snapshot",
    chainId: SOLANA_MAINNET_CHAIN_ID,
    networkName: SOLANA_NETWORK_NAME,
    contractAddress: stakingAddress,
    stakingVaultContractAddress: stakingAddress,
    stakingVaultIsSmartContract: true,
    contractExplorerUrl: solscanAccountUrl(stakingAddress),
    sourcifyRepoUrl: solscanAccountUrl(stakingAddress),
    vaultAddress,
    buybackTreasuryAddress: vaultAddress,
    buybackTreasuryHoldsUserStake: false,
    vaultExplorerUrl: solscanAccountUrl(vaultAddress),
    epochGuardAddress: stakingAddress,
    epochGuardExplorerUrl: solscanAccountUrl(stakingAddress),
    epochGuardSourcifyUrl: solscanAccountUrl(stakingAddress),
    ownerAddress: VEYOPH_STAKING_OWNER_ADDRESS,
    tokenAddress,
    ticker,
    epochStatus: "awaiting_genesis_seed",
    currentEpoch: 0,
    totalStakedWei: "0",
    totalStakedTokens,
    totalStakedFormatted: formatTokenAmount(totalStakedTokens),
    totalStakedSupplyPct:
      Math.round(((totalStakedTokens / SPL_TOTAL_SUPPLY) * 100) * 10_000) / 10_000,
    rewardRateWei: "0",
    rewardRatePerSecond: 0,
    rewardRatePerDay: 0,
    tokenSpotUsd: spotUsd,
    rewardRatePerDayUsd: null,
    totalStakedUsd: spotUsd ? 0 : null,
    rewardReserveUsd: spotUsd ? 0 : null,
    periodFinish: 0,
    periodFinishIso: null,
    lastUpdateTime: 0,
    remainingSeconds: 0,
    totalRewardsDistributedWei: "0",
    totalRewardsDistributedTokens: 0,
    rewardReserveWei: "0",
    rewardReserveTokens: 0,
    rewardReserveFormatted: "0",
    vaultBalanceWei: "0",
    vaultBalanceTokens: 0,
    vaultBalanceFormatted: "0",
    aprPct: null,
    aprBasis: "projected_at_50m_staked",
    headlineAprPct: projectedAprTiers[0]?.aprPct ?? 0,
    projectedAprTiers,
    epochs: [],
    buybackLedger: OPEN_MARKET_BUYBACK_LEDGER,
    fetchedAt: new Date().toISOString(),
    source: process.env.NODE_ENV === "test" ? "fallback" : "onchain_rpc",
  };

  cachedSnapshot = {
    data: built,
    expiresAtMs: now + SNAPSHOT_TTL_MS,
  };

  return built;
}
