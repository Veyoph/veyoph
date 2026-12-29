import { getPublicConfig } from "@/lib/env";
import { VEYOPH_COMPUTE_ESCROW_ADDRESS } from "@/lib/rentals/escrow-abi";
import {
  SOLANA_DEFAULT_RPC_URL,
  SOLANA_MAINNET_CHAIN_ID,
  SOLANA_NETWORK_NAME,
  SOLANA_SYSTEM_PROGRAM_ID,
  solscanAccountUrl,
} from "@/lib/solana";
import {
  VEYOPH_STAKING_CONTRACT_ADDRESS,
  VEYOPH_STAKING_OWNER_ADDRESS,
  VEYOPH_STAKING_VAULT_ADDRESS,
} from "@/lib/staking/constants";
import { resolveLiveTokenConfig } from "@/lib/token";
import { SPL_TOKEN_DECIMALS, SPL_TOTAL_SUPPLY } from "@/lib/token-utility";

export const BURN_INCINERATOR_ADDRESS =
  "1nc1nerator11111111111111111111111111111111" as const;
export const BURN_SYSTEM_ADDRESS = SOLANA_SYSTEM_PROGRAM_ID;

export const SPL_MAX_SUPPLY_UNITS =
  BigInt(SPL_TOTAL_SUPPLY) * 10n ** BigInt(SPL_TOKEN_DECIMALS);

export interface SupplyExclusionBreakdown {
  id: string;
  label: string;
  address: string;
  category: "burned" | "non_circulating_protocol" | "liquid_user_staked_info";
  deductedFromTotal: boolean;
  deductedFromCirculating: boolean;
  balanceWei: string;
  balanceFormatted: string;
  explorerUrl: string;
}

export interface LiveTokenSupplySnapshot {
  token: {
    name: "Veyoph";
    symbol: string;
    chainId: typeof SOLANA_MAINNET_CHAIN_ID;
    network: typeof SOLANA_NETWORK_NAME;
    contractAddress: string;
    decimals: typeof SPL_TOKEN_DECIMALS;
  };
  blockNumber: string;
  fetchedAt: string;
  maxSupply: string;
  totalSupply: string;
  burnedSupply: string;
  circulatingSupply: string;
  circulatingSupplyExcludingUserStaked: string;
  nonCirculatingProtocolSupply: string;
  userLiquidStakedSupply: string;
  stakingRewardReserveSupply: string;
  endpoints: {
    maxPlainText: string;
    totalPlainText: string;
    circulatingPlainText: string;
    circulatingExcludingStakedPlainText: string;
  };
  breakdown: SupplyExclusionBreakdown[];
}

export interface RawOnChainSupplyState {
  blockNumber: bigint;
  contractTotalSupplyWei: bigint;
  deadBurnWei: bigint;
  zeroBurnWei: bigint;
  stakingContractBalanceWei: bigint;
  userStakedSupplyWei: bigint;
  buybackStagingWei: bigint;
  protocolTreasuryWei: bigint;
  epochGuardWei: bigint;
  computeEscrowWei: bigint;
}

type SupplyReaderFn = () => Promise<RawOnChainSupplyState>;

let customSupplyReader: SupplyReaderFn | null = null;
let cachedSnapshot: { expiresAt: number; data: LiveTokenSupplySnapshot } | null =
  null;

const CACHE_TTL_MS = 45_000;

export function setSupplyReaderForTesting(reader: SupplyReaderFn | null): void {
  customSupplyReader = reader;
  cachedSnapshot = null;
}

/**
 * Formats atomic SPL units (6 decimals) as a plain-text decimal string
 * compliant with CoinMarketCap and CoinGecko plain-text supply parsers.
 */
export function formatPlainDecimalTokens(
  amountUnits: bigint,
  decimals: number = SPL_TOKEN_DECIMALS
): string {
  const clamped = amountUnits < 0n ? 0n : amountUnits;
  const scale = 10n ** BigInt(decimals);
  const whole = clamped / scale;
  const frac = clamped % scale;
  if (frac === 0n) return whole.toString();
  const fracStr = frac.toString().padStart(decimals, "0").replace(/0+$/, "");
  return fracStr ? `${whole.toString()}.${fracStr}` : whole.toString();
}

async function fetchSplOwnerBalance(
  rpcUrl: string,
  owner: string,
  mint: string,
  signal: AbortSignal
): Promise<bigint> {
  const res = await fetch(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getTokenAccountsByOwner",
      params: [owner, { mint }, { encoding: "jsonParsed", commitment: "confirmed" }],
    }),
    signal,
  });
  if (!res.ok) return 0n;
  const json = (await res.json()) as {
    result?: {
      value?: Array<{
        account?: {
          data?: { parsed?: { info?: { tokenAmount?: { amount?: string } } } };
        };
      }>;
    };
  };
  let sum = 0n;
  for (const item of json.result?.value ?? []) {
    const raw = item.account?.data?.parsed?.info?.tokenAmount?.amount;
    if (raw && /^\d+$/.test(raw)) {
      sum += BigInt(raw);
    }
  }
  return sum;
}

async function fetchRawOnChainSupplyState(): Promise<RawOnChainSupplyState> {
  const liveToken = resolveLiveTokenConfig();
  if (!liveToken.isLaunched || !liveToken.ca) {
    return {
      blockNumber: 0n,
      contractTotalSupplyWei: 0n,
      deadBurnWei: 0n,
      zeroBurnWei: 0n,
      stakingContractBalanceWei: 0n,
      userStakedSupplyWei: 0n,
      buybackStagingWei: 0n,
      protocolTreasuryWei: 0n,
      epochGuardWei: 0n,
      computeEscrowWei: 0n,
    };
  }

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
    const timer = setTimeout(() => controller.abort(), 5_500);
    try {
      const supplyRes = await fetch(rpcUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "getTokenSupply",
          params: [liveToken.ca, { commitment: "confirmed" }],
        }),
        signal: controller.signal,
      });
      if (!supplyRes.ok) throw new Error(`Solana RPC HTTP ${supplyRes.status}`);
      const supplyJson = (await supplyRes.json()) as {
        result?: {
          context?: { slot?: number };
          value?: { amount?: string };
        };
        error?: { message?: string };
      };
      if (supplyJson.error || !supplyJson.result?.value?.amount) {
        throw new Error(supplyJson.error?.message || "Missing getTokenSupply value");
      }

      const slot = BigInt(supplyJson.result.context?.slot ?? 0);
      const mintedSupply = BigInt(supplyJson.result.value.amount);
      const burnedFromMax =
        SPL_MAX_SUPPLY_UNITS > mintedSupply ? SPL_MAX_SUPPLY_UNITS - mintedSupply : 0n;

      const [incineratorBurn, stakingBal, stagingBal, treasuryBal, escrowBal] =
        await Promise.all([
          fetchSplOwnerBalance(rpcUrl, BURN_INCINERATOR_ADDRESS, liveToken.ca, controller.signal),
          fetchSplOwnerBalance(
            rpcUrl,
            VEYOPH_STAKING_CONTRACT_ADDRESS,
            liveToken.ca,
            controller.signal
          ),
          fetchSplOwnerBalance(
            rpcUrl,
            VEYOPH_STAKING_VAULT_ADDRESS,
            liveToken.ca,
            controller.signal
          ),
          fetchSplOwnerBalance(
            rpcUrl,
            VEYOPH_STAKING_OWNER_ADDRESS,
            liveToken.ca,
            controller.signal
          ),
          fetchSplOwnerBalance(
            rpcUrl,
            VEYOPH_COMPUTE_ESCROW_ADDRESS,
            liveToken.ca,
            controller.signal
          ),
        ]);

      return {
        blockNumber: slot,
        contractTotalSupplyWei: SPL_MAX_SUPPLY_UNITS,
        deadBurnWei: incineratorBurn,
        zeroBurnWei: burnedFromMax,
        stakingContractBalanceWei: stakingBal,
        userStakedSupplyWei: 0n,
        buybackStagingWei: stagingBal,
        protocolTreasuryWei: treasuryBal,
        epochGuardWei: 0n,
        computeEscrowWei: escrowBal,
      };
    } catch (err) {
      lastErr = err;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error("Unable to query Solana Mainnet SPL supply state.");
}

export function computeSupplySnapshotFromRaw(
  raw: RawOnChainSupplyState,
  appBaseUrl = "https://veyoph.fun"
): LiveTokenSupplySnapshot {
  const liveToken = resolveLiveTokenConfig();
  const burnedWei = raw.deadBurnWei + raw.zeroBurnWei;
  const totalSupplyWei =
    raw.contractTotalSupplyWei > burnedWei
      ? raw.contractTotalSupplyWei - burnedWei
      : 0n;

  const stakingRewardReserveWei =
    raw.stakingContractBalanceWei > raw.userStakedSupplyWei
      ? raw.stakingContractBalanceWei - raw.userStakedSupplyWei
      : 0n;

  const nonCirculatingProtocolWei =
    stakingRewardReserveWei +
    raw.buybackStagingWei +
    raw.protocolTreasuryWei +
    raw.epochGuardWei +
    raw.computeEscrowWei;

  const circulatingWei =
    totalSupplyWei > nonCirculatingProtocolWei
      ? totalSupplyWei - nonCirculatingProtocolWei
      : 0n;

  const circulatingExclStakedWei =
    circulatingWei > raw.userStakedSupplyWei
      ? circulatingWei - raw.userStakedSupplyWei
      : 0n;

  const base = appBaseUrl.replace(/\/$/, "");
  const cleanSymbol = liveToken.ticker ? liveToken.ticker.replace(/^\$/, "") : "SPL";

  return {
    token: {
      name: "Veyoph",
      symbol: cleanSymbol,
      chainId: SOLANA_MAINNET_CHAIN_ID,
      network: SOLANA_NETWORK_NAME,
      contractAddress: liveToken.ca,
      decimals: SPL_TOKEN_DECIMALS,
    },
    blockNumber: raw.blockNumber.toString(),
    fetchedAt: new Date().toISOString(),
    maxSupply: formatPlainDecimalTokens(SPL_MAX_SUPPLY_UNITS),
    totalSupply: formatPlainDecimalTokens(totalSupplyWei),
    burnedSupply: formatPlainDecimalTokens(burnedWei),
    circulatingSupply: formatPlainDecimalTokens(circulatingWei),
    circulatingSupplyExcludingUserStaked: formatPlainDecimalTokens(
      circulatingExclStakedWei
    ),
    nonCirculatingProtocolSupply: formatPlainDecimalTokens(
      nonCirculatingProtocolWei
    ),
    userLiquidStakedSupply: formatPlainDecimalTokens(raw.userStakedSupplyWei),
    stakingRewardReserveSupply: formatPlainDecimalTokens(
      stakingRewardReserveWei
    ),
    endpoints: {
      maxPlainText: `${base}/api/v1/supply/max`,
      totalPlainText: `${base}/api/v1/supply/total`,
      circulatingPlainText: `${base}/api/v1/supply/circulating`,
      circulatingExcludingStakedPlainText: `${base}/api/v1/supply/circulating?exclude_staked=true`,
    },
    breakdown: [
      {
        id: "burn-incinerator",
        label: "Solana Incinerator Burn Account",
        address: BURN_INCINERATOR_ADDRESS,
        category: "burned",
        deductedFromTotal: true,
        deductedFromCirculating: true,
        balanceWei: raw.deadBurnWei.toString(),
        balanceFormatted: formatPlainDecimalTokens(raw.deadBurnWei),
        explorerUrl: solscanAccountUrl(BURN_INCINERATOR_ADDRESS),
      },
      {
        id: "burn-spl-mint",
        label: "Direct SPL Burn Instruction Reduction",
        address: BURN_SYSTEM_ADDRESS,
        category: "burned",
        deductedFromTotal: true,
        deductedFromCirculating: true,
        balanceWei: raw.zeroBurnWei.toString(),
        balanceFormatted: formatPlainDecimalTokens(raw.zeroBurnWei),
        explorerUrl: solscanAccountUrl(BURN_SYSTEM_ADDRESS),
      },
      {
        id: "staking-reward-reserve",
        label: "Unissued Epoch Reward Reserve",
        address: VEYOPH_STAKING_CONTRACT_ADDRESS,
        category: "non_circulating_protocol",
        deductedFromTotal: false,
        deductedFromCirculating: true,
        balanceWei: stakingRewardReserveWei.toString(),
        balanceFormatted: formatPlainDecimalTokens(stakingRewardReserveWei),
        explorerUrl: solscanAccountUrl(VEYOPH_STAKING_CONTRACT_ADDRESS),
      },
      {
        id: "buyback-staging",
        label: "Reward Staging Vault",
        address: VEYOPH_STAKING_VAULT_ADDRESS,
        category: "non_circulating_protocol",
        deductedFromTotal: false,
        deductedFromCirculating: true,
        balanceWei: raw.buybackStagingWei.toString(),
        balanceFormatted: formatPlainDecimalTokens(raw.buybackStagingWei),
        explorerUrl: solscanAccountUrl(VEYOPH_STAKING_VAULT_ADDRESS),
      },
      {
        id: "protocol-treasury",
        label: "Protocol & Cloud Liquidity Treasury",
        address: VEYOPH_STAKING_OWNER_ADDRESS,
        category: "non_circulating_protocol",
        deductedFromTotal: false,
        deductedFromCirculating: true,
        balanceWei: raw.protocolTreasuryWei.toString(),
        balanceFormatted: formatPlainDecimalTokens(raw.protocolTreasuryWei),
        explorerUrl: solscanAccountUrl(VEYOPH_STAKING_OWNER_ADDRESS),
      },
      {
        id: "compute-escrow",
        label: "Locked Active Lease Escrow (veyoph_compute_escrow)",
        address: VEYOPH_COMPUTE_ESCROW_ADDRESS,
        category: "non_circulating_protocol",
        deductedFromTotal: false,
        deductedFromCirculating: true,
        balanceWei: raw.computeEscrowWei.toString(),
        balanceFormatted: formatPlainDecimalTokens(raw.computeEscrowWei),
        explorerUrl: solscanAccountUrl(VEYOPH_COMPUTE_ESCROW_ADDRESS),
      },
      {
        id: "user-liquid-staked",
        label: "Zero-Lockup User Staked Principal",
        address: VEYOPH_STAKING_CONTRACT_ADDRESS,
        category: "liquid_user_staked_info",
        deductedFromTotal: false,
        deductedFromCirculating: false,
        balanceWei: raw.userStakedSupplyWei.toString(),
        balanceFormatted: formatPlainDecimalTokens(raw.userStakedSupplyWei),
        explorerUrl: solscanAccountUrl(VEYOPH_STAKING_CONTRACT_ADDRESS),
      },
    ],
  };
}

export async function getLiveTokenSupplySnapshot(): Promise<LiveTokenSupplySnapshot> {
  const now = Date.now();
  if (!customSupplyReader && cachedSnapshot && cachedSnapshot.expiresAt > now) {
    return cachedSnapshot.data;
  }

  try {
    const reader = customSupplyReader ?? fetchRawOnChainSupplyState;
    const raw = await reader();
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://veyoph.fun";
    const snapshot = computeSupplySnapshotFromRaw(raw, appUrl);
    if (!customSupplyReader) {
      cachedSnapshot = {
        expiresAt: now + CACHE_TTL_MS,
        data: snapshot,
      };
    }
    return snapshot;
  } catch (err) {
    if (cachedSnapshot) {
      return cachedSnapshot.data;
    }
    throw err;
  }
}

export function buildPlainTextSupplyResponse(numericValue: string): Response {
  return new Response(numericValue, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
