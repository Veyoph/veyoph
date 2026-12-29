import { getPublicConfig } from "@/lib/env";
import {
  isValidSolanaAddress,
  SOLANA_DEFAULT_RPC_URL,
  SOLANA_MAINNET_CHAIN_ID,
  VEYOPH_STAKING_PROGRAM_ID,
} from "@/lib/solana";
import { isValidSolanaTokenAddress, resolveLiveTokenConfig } from "@/lib/token";

export const SPL_TOKEN_DECIMALS = 6;
export const SPL_TOTAL_SUPPLY = 1_000_000_000;
export const SPL_SETTLEMENT_REBATE_BPS = 15;
export const DEFAULT_STAKING_CONTRACT_ADDRESS = VEYOPH_STAKING_PROGRAM_ID;

export const SETTLEMENT_ASSETS = ["USDC", "SPL", "SOL", "USD"] as const;
export type SettlementAsset = (typeof SETTLEMENT_ASSETS)[number];

export const SETTLEMENT_ASSET_META: Record<
  SettlementAsset,
  {
    id: SettlementAsset;
    label: string;
    shortLabel: string;
    networkLabel: string;
    extraRebateBps: number;
  }
> = {
  SPL: {
    id: "SPL",
    label: "Ecosystem SPL Rail (0.15% extra fee rebate)",
    shortLabel: "SPL",
    networkLabel: "Solana Mainnet",
    extraRebateBps: SPL_SETTLEMENT_REBATE_BPS,
  },
  USDC: {
    id: "USDC",
    label: "USDC Stablecoin Settlement",
    shortLabel: "USDC",
    networkLabel: "Solana Mainnet",
    extraRebateBps: 0,
  },
  SOL: {
    id: "SOL",
    label: "SOL Native Settlement",
    shortLabel: "SOL",
    networkLabel: "Solana Mainnet",
    extraRebateBps: 0,
  },
  USD: {
    id: "USD",
    label: "USD Direct Provider Billing",
    shortLabel: "USD",
    networkLabel: "Upstream Host Console",
    extraRebateBps: 0,
  },
};

export function getActiveSettlementAssetMeta(asset: SettlementAsset) {
  const base = SETTLEMENT_ASSET_META[asset];
  if (asset !== "SPL") return base;
  const live = resolveLiveTokenConfig();
  if (!live.isLaunched || !live.ticker) return base;
  return {
    ...base,
    label: `${live.ticker} Ecosystem Rail (0.15% extra fee rebate)`,
    shortLabel: live.ticker,
  };
}

export type HolderTierId = "open" | "verified" | "priority" | "institutional";

export interface VeyophTierSpec {
  id: HolderTierId;
  code: string;
  label: string;
  shortLabel: string;
  minTokens: number;
  supplySharePct: string;
  deskQueueLabel: string;
  deskPriorityRank: number;
  deskFeeBps: number;
  feeRebatePct: number;
  brokerLimit15m: number;
  agentReadRpm: number;
  agentCalculateRpm: number;
  perks: string[];
}

export const VEYOPH_TIERS: readonly VeyophTierSpec[] = [
  {
    id: "open",
    code: "Tier 00",
    label: "Open Access",
    shortLabel: "Open",
    minTokens: 0,
    supplySharePct: "0.00%",
    deskQueueLabel: "Standard Queue",
    deskPriorityRank: 0,
    deskFeeBps: 100,
    feeRebatePct: 0,
    brokerLimit15m: 30,
    agentReadRpm: 60,
    agentCalculateRpm: 90,
    perks: [
      "Full 16-cloud GPU Market terminal, Arbitrage Spread Radar, and deterministic TCO calculator",
      "Standard Private Compute Desk submission (1.00% OTC coordination fee)",
      "30 AI Compute Broker sizing queries per 15 minutes when signed in",
      "60 req/min Read-Only Agent API and stdio MCP discovery",
    ],
  },
  {
    id: "verified",
    code: "Tier 01",
    label: "Verified Holder",
    shortLabel: "Verified",
    minTokens: 100_000,
    supplySharePct: "0.01%",
    deskQueueLabel: "Priority Batch",
    deskPriorityRank: 1,
    deskFeeBps: 75,
    feeRebatePct: 25,
    brokerLimit15m: 75,
    agentReadRpm: 150,
    agentCalculateRpm: 225,
    perks: [
      "On-chain Verified Holder badge attached to Solana SIWS session and Desk orders",
      "Priority Batch autonomous routing on Private Compute Desk",
      "25% OTC Desk fee rebate (0.75% base, or 0.60% on Ecosystem SPL rail)",
      "75 AI Broker queries / 15m and 150 req/min Agent API via X-Veyoph-Wallet",
    ],
  },
  {
    id: "priority",
    code: "Tier 02",
    label: "Priority Desk",
    shortLabel: "Priority",
    minTokens: 1_000_000,
    supplySharePct: "0.10%",
    deskQueueLabel: "Dedicated Sourcing",
    deskPriorityRank: 2,
    deskFeeBps: 50,
    feeRebatePct: 50,
    brokerLimit15m: 150,
    agentReadRpm: 300,
    agentCalculateRpm: 450,
    perks: [
      "Dedicated multi-node cluster sourcing queue across 16 connected clouds",
      "50% OTC Desk fee rebate (0.50% base, or 0.35% on Ecosystem SPL rail)",
      "150 AI Broker queries / 15m for multi-run architecture benchmarking",
      "300 req/min Agent API throughput (450 req/min on /calculate)",
    ],
  },
  {
    id: "institutional",
    code: "Tier 03",
    label: "Institutional Clearing",
    shortLabel: "Institutional",
    minTokens: 5_000_000,
    supplySharePct: "0.50%",
    deskQueueLabel: "Direct Allocation",
    deskPriorityRank: 3,
    deskFeeBps: 0,
    feeRebatePct: 100,
    brokerLimit15m: 300,
    agentReadRpm: 600,
    agentCalculateRpm: 900,
    perks: [
      "100% OTC Desk coordination fee waiver (0.00% platform fee on cluster quotes)",
      "Top-of-queue Direct Allocation priority for H100, H200, B200, B300, and MI300X nodes",
      "300 AI Broker queries / 15m for continuous autonomous team workflows",
      "600 req/min Agent API institutional rate limit (900 req/min on /calculate)",
    ],
  },
] as const;

export interface WalletTokenStanding {
  walletAddress: string;
  tokenAddress: string;
  stakingContractAddress: string;
  ticker: string;
  chainId: number;
  balanceWei: string;
  balanceTokens: number;
  balanceFormatted: string;
  walletBalanceWei: string;
  walletBalanceTokens: number;
  walletBalanceFormatted: string;
  stakedBalanceWei: string;
  stakedBalanceTokens: number;
  stakedBalanceFormatted: string;
  tier: VeyophTierSpec;
  nextTier: VeyophTierSpec | null;
  tokensToNextTier: number;
  progressToNextPct: number;
  source: "onchain_rpc" | "cache" | "fallback";
  checkedAt: string;
  buyUrl: string;
  explorerUrl: string;
}

const ATOMIC_UNITS_PER_TOKEN = 10n ** BigInt(SPL_TOKEN_DECIMALS);

export function atomicUnitsToTokensNumber(units: bigint): number {
  if (units <= 0n) return 0;
  const whole = Number(units / ATOMIC_UNITS_PER_TOKEN);
  const rem = Number(units % ATOMIC_UNITS_PER_TOKEN) / 10 ** SPL_TOKEN_DECIMALS;
  return whole + rem;
}

export const weiToTokensNumber = atomicUnitsToTokensNumber;

export function formatTokenAmount(tokens: number): string {
  if (!Number.isFinite(tokens) || tokens <= 0) return "0";
  if (tokens >= 1_000_000) {
    return tokens.toLocaleString("en-US", {
      maximumFractionDigits: 0,
    });
  }
  if (tokens >= 1) {
    return tokens.toLocaleString("en-US", {
      maximumFractionDigits: 2,
    });
  }
  return tokens.toLocaleString("en-US", {
    maximumFractionDigits: 4,
  });
}

export function formatBpsPercent(bps: number): string {
  return `${(Math.max(0, bps) / 100).toFixed(2)}%`;
}

export function resolveTierForBalance(balanceTokens: number): {
  tier: VeyophTierSpec;
  nextTier: VeyophTierSpec | null;
  tokensToNextTier: number;
  progressToNextPct: number;
} {
  const safeBalance = Number.isFinite(balanceTokens) && balanceTokens > 0 ? balanceTokens : 0;
  let currentIndex = 0;

  for (let i = VEYOPH_TIERS.length - 1; i >= 0; i -= 1) {
    const candidate = VEYOPH_TIERS[i];
    if (candidate && safeBalance >= candidate.minTokens) {
      currentIndex = i;
      break;
    }
  }

  const tier = VEYOPH_TIERS[currentIndex] ?? VEYOPH_TIERS[0]!;
  const nextTier = VEYOPH_TIERS[currentIndex + 1] ?? null;

  if (!nextTier) {
    return {
      tier,
      nextTier: null,
      tokensToNextTier: 0,
      progressToNextPct: 100,
    };
  }

  const span = Math.max(1, nextTier.minTokens - tier.minTokens);
  const progressed = Math.max(0, safeBalance - tier.minTokens);
  const progressToNextPct = Math.min(100, Math.round((progressed / span) * 100));
  const tokensToNextTier = Math.max(0, Math.ceil(nextTier.minTokens - safeBalance));

  return {
    tier,
    nextTier,
    tokensToNextTier,
    progressToNextPct,
  };
}

export function getTierSpecById(tierId: string | null | undefined): VeyophTierSpec {
  const match = VEYOPH_TIERS.find((t) => t.id === tierId);
  return match ?? VEYOPH_TIERS[0]!;
}

export function computeEffectiveDeskFee(params: {
  tierId: HolderTierId;
  settlementAsset: SettlementAsset | "NVDA";
  budgetUsd?: number | null;
}): {
  baseFeeBps: number;
  settlementRebateBps: number;
  effectiveFeeBps: number;
  standardFeeUsd: number | null;
  effectiveFeeUsd: number | null;
  savedUsd: number | null;
} {
  const tier = getTierSpecById(params.tierId);
  const assetMeta =
    params.settlementAsset === "NVDA"
      ? { extraRebateBps: 0 }
      : (SETTLEMENT_ASSET_META[params.settlementAsset] ?? SETTLEMENT_ASSET_META.USDC);
  const baseFeeBps = tier.deskFeeBps;
  const settlementRebateBps = baseFeeBps > 0 ? Math.min(baseFeeBps, assetMeta.extraRebateBps) : 0;
  const effectiveFeeBps = Math.max(0, baseFeeBps - settlementRebateBps);

  const budget =
    typeof params.budgetUsd === "number" && Number.isFinite(params.budgetUsd) && params.budgetUsd > 0
      ? params.budgetUsd
      : null;

  if (budget === null) {
    return {
      baseFeeBps,
      settlementRebateBps,
      effectiveFeeBps,
      standardFeeUsd: null,
      effectiveFeeUsd: null,
      savedUsd: null,
    };
  }

  const standardFeeUsd = Math.round(budget * (VEYOPH_TIERS[0]!.deskFeeBps / 10_000) * 100) / 100;
  const effectiveFeeUsd = Math.round(budget * (effectiveFeeBps / 10_000) * 100) / 100;
  const savedUsd = Math.max(0, Math.round((standardFeeUsd - effectiveFeeUsd) * 100) / 100);

  return {
    baseFeeBps,
    settlementRebateBps,
    effectiveFeeBps,
    standardFeeUsd,
    effectiveFeeUsd,
    savedUsd,
  };
}

type BalanceReaderFn = (walletAddress: string, contractAddress: string) => Promise<bigint>;

let customBalanceReaderForTesting: BalanceReaderFn | null = null;
let customStakedReaderForTesting: BalanceReaderFn | null = null;

interface CacheEntry {
  walletUnits: bigint;
  stakedUnits: bigint;
  expiresAtMs: number;
}

const standingCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 25_000;

export function setTokenBalanceReaderForTesting(reader: BalanceReaderFn | null): void {
  customBalanceReaderForTesting = reader;
  standingCache.clear();
}

export function setStakedBalanceReaderForTesting(reader: BalanceReaderFn | null): void {
  customStakedReaderForTesting = reader;
  standingCache.clear();
}

async function fetchSplTokenBalanceSingle(
  rpcUrl: string,
  ownerAddress: string,
  mintAddress: string,
  signal: AbortSignal
): Promise<bigint> {
  const res = await fetch(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getTokenAccountsByOwner",
      params: [
        ownerAddress,
        { mint: mintAddress },
        { encoding: "jsonParsed", commitment: "confirmed" },
      ],
    }),
    signal,
  });

  if (!res.ok) {
    throw new Error(`Solana RPC HTTP ${res.status}`);
  }

  const payload = (await res.json()) as {
    result?: {
      value?: Array<{
        account?: {
          data?: {
            parsed?: {
              info?: {
                tokenAmount?: {
                  amount?: string;
                };
              };
            };
          };
        };
      }>;
    };
    error?: { message?: string };
  };

  if (payload.error || !payload.result) {
    throw new Error(payload.error?.message || "Invalid Solana getTokenAccountsByOwner response");
  }

  let total = 0n;
  for (const acc of payload.result.value ?? []) {
    const rawAmt = acc.account?.data?.parsed?.info?.tokenAmount?.amount;
    if (typeof rawAmt === "string" && /^\d+$/.test(rawAmt)) {
      total += BigInt(rawAmt);
    }
  }
  return total;
}

async function fetchCombinedSplBalancesViaRpc(
  walletAddress: string,
  tokenMint: string
): Promise<{ walletUnits: bigint; stakedUnits: bigint }> {
  const pubCfg = getPublicConfig();
  const rpcCandidates = Array.from(
    new Set([
      pubCfg.solanaMainnetRpcUrl || SOLANA_DEFAULT_RPC_URL,
      "https://api.mainnet-beta.solana.com",
      "https://solana.drpc.org",
    ])
  );

  let lastErr: unknown = null;
  for (const rpcUrl of rpcCandidates) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4_000);
    try {
      const walletUnits = await fetchSplTokenBalanceSingle(
        rpcUrl,
        walletAddress,
        tokenMint,
        controller.signal
      );
      return { walletUnits, stakedUnits: 0n };
    } catch (err) {
      lastErr = err;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error("All Solana Mainnet RPC endpoints failed");
}

function buildStandingRecord(params: {
  walletAddress: string;
  tokenAddress: string;
  stakingContractAddress: string;
  ticker: string;
  walletUnits: bigint;
  stakedUnits: bigint;
  source: "onchain_rpc" | "cache" | "fallback";
  checkedAt: string;
  buyUrl: string;
  explorerUrl: string;
}): WalletTokenStanding {
  const combinedUnits = params.walletUnits + params.stakedUnits;
  const walletBalanceTokens = atomicUnitsToTokensNumber(params.walletUnits);
  const stakedBalanceTokens = atomicUnitsToTokensNumber(params.stakedUnits);
  const balanceTokens = atomicUnitsToTokensNumber(combinedUnits);
  const resolved = resolveTierForBalance(balanceTokens);

  return {
    walletAddress: params.walletAddress,
    tokenAddress: params.tokenAddress,
    stakingContractAddress: params.stakingContractAddress,
    ticker: params.ticker,
    chainId: SOLANA_MAINNET_CHAIN_ID,
    balanceWei: combinedUnits.toString(),
    balanceTokens,
    balanceFormatted: formatTokenAmount(balanceTokens),
    walletBalanceWei: params.walletUnits.toString(),
    walletBalanceTokens,
    walletBalanceFormatted: formatTokenAmount(walletBalanceTokens),
    stakedBalanceWei: params.stakedUnits.toString(),
    stakedBalanceTokens,
    stakedBalanceFormatted: formatTokenAmount(stakedBalanceTokens),
    ...resolved,
    source: params.source,
    checkedAt: params.checkedAt,
    buyUrl: params.buyUrl,
    explorerUrl: params.explorerUrl,
  };
}

export async function getWalletTokenStanding(
  walletAddress: string,
  options?: { bypassCache?: boolean }
): Promise<WalletTokenStanding> {
  const liveToken = resolveLiveTokenConfig();
  const pubCfg = getPublicConfig();
  const normalizedWallet = walletAddress.trim();
  const tokenAddress = liveToken.ca;
  const stakingContractAddress =
    pubCfg.stakingContract || DEFAULT_STAKING_CONTRACT_ADDRESS;
  const ticker = liveToken.ticker || "SPL";
  const checkedAt = new Date().toISOString();

  if (!isValidSolanaAddress(normalizedWallet) || !isValidSolanaTokenAddress(tokenAddress)) {
    return buildStandingRecord({
      walletAddress: normalizedWallet,
      tokenAddress,
      stakingContractAddress,
      ticker,
      walletUnits: 0n,
      stakedUnits: 0n,
      source: "fallback",
      checkedAt,
      buyUrl: liveToken.buyUrl,
      explorerUrl: liveToken.explorerUrl,
    });
  }

  const cacheKey = `${tokenAddress}:${stakingContractAddress}:${normalizedWallet}`;
  const now = Date.now();

  if (!options?.bypassCache) {
    const cached = standingCache.get(cacheKey);
    if (cached && cached.expiresAtMs > now) {
      return buildStandingRecord({
        walletAddress: normalizedWallet,
        tokenAddress,
        stakingContractAddress,
        ticker,
        walletUnits: cached.walletUnits,
        stakedUnits: cached.stakedUnits,
        source: "cache",
        checkedAt,
        buyUrl: liveToken.buyUrl,
        explorerUrl: liveToken.explorerUrl,
      });
    }
  }

  try {
    let walletUnits = 0n;
    let stakedUnits = 0n;

    if (customBalanceReaderForTesting || customStakedReaderForTesting) {
      walletUnits = customBalanceReaderForTesting
        ? await customBalanceReaderForTesting(normalizedWallet, tokenAddress)
        : 0n;
      stakedUnits = customStakedReaderForTesting
        ? await customStakedReaderForTesting(normalizedWallet, stakingContractAddress)
        : 0n;
    } else if (process.env.NODE_ENV === "test") {
      walletUnits = 0n;
      stakedUnits = 0n;
    } else {
      const combined = await fetchCombinedSplBalancesViaRpc(
        normalizedWallet,
        tokenAddress
      );
      walletUnits = combined.walletUnits;
      stakedUnits = combined.stakedUnits;
    }

    standingCache.set(cacheKey, {
      walletUnits,
      stakedUnits,
      expiresAtMs: now + CACHE_TTL_MS,
    });

    return buildStandingRecord({
      walletAddress: normalizedWallet,
      tokenAddress,
      stakingContractAddress,
      ticker,
      walletUnits,
      stakedUnits,
      source: "onchain_rpc",
      checkedAt,
      buyUrl: liveToken.buyUrl,
      explorerUrl: liveToken.explorerUrl,
    });
  } catch {
    const stale = standingCache.get(cacheKey);
    return buildStandingRecord({
      walletAddress: normalizedWallet,
      tokenAddress,
      stakingContractAddress,
      ticker,
      walletUnits: stale ? stale.walletUnits : 0n,
      stakedUnits: stale ? stale.stakedUnits : 0n,
      source: "fallback",
      checkedAt,
      buyUrl: liveToken.buyUrl,
      explorerUrl: liveToken.explorerUrl,
    });
  }
}

export function extractAgentWalletHeader(request: Request): string | null {
  const fromHeader =
    request.headers.get("x-veyoph-wallet")?.trim() ||
    request.headers.get("x-solana-wallet")?.trim() ||
    "";
  if (fromHeader && isValidSolanaAddress(fromHeader)) {
    return fromHeader;
  }
  try {
    const { searchParams } = new URL(request.url);
    const fromQuery = searchParams.get("wallet")?.trim() || "";
    if (fromQuery && isValidSolanaAddress(fromQuery)) {
      return fromQuery;
    }
  } catch {
    return null;
  }
  return null;
}
