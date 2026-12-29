import type { PaidVastPaymentAsset } from "@/lib/db/repository";
import {
  SOLANA_MAINNET_CHAIN_ID,
  SOLANA_NVDAX_MINT,
  SOLANA_USDC_MINT,
  SOLANA_WSOL_MINT,
} from "@/lib/solana";
import { resolveLiveTokenConfig } from "@/lib/token";

export const SOLANA_CHAIN_ID = SOLANA_MAINNET_CHAIN_ID;
export const NATIVE_SOL_SENTINEL = SOLANA_WSOL_MINT;
export { SOLANA_USDC_MINT, SOLANA_WSOL_MINT, SOLANA_NVDAX_MINT };

export interface PaymentAssetSpec {
  asset: PaidVastPaymentAsset;
  symbol: string;
  label: string;
  tokenAddress: string;
  decimals: number;
  isNative: boolean;
  extraFeeRebateBps: number;
  enabled: boolean;
}

export function getSolanaPaymentAssets(): Record<PaidVastPaymentAsset, PaymentAssetSpec> {
  const liveToken = resolveLiveTokenConfig();
  const splLabel =
    liveToken.isLaunched && liveToken.ticker
      ? `${liveToken.ticker} Ecosystem Rail (0.15% extra fee rebate)`
      : "Ecosystem SPL Rail (0.15% extra fee rebate)";

  return {
    USDC: {
      asset: "USDC",
      symbol: "USDC",
      label: "USDC Stablecoin (Solana Mainnet)",
      tokenAddress: SOLANA_USDC_MINT,
      decimals: 6,
      isNative: false,
      extraFeeRebateBps: 0,
      enabled: true,
    },
    SOL: {
      asset: "SOL",
      symbol: "SOL",
      label: "Native SOL (Solana Mainnet)",
      tokenAddress: NATIVE_SOL_SENTINEL,
      decimals: 9,
      isNative: true,
      extraFeeRebateBps: 0,
      enabled: true,
    },
    SPL: {
      asset: "SPL",
      symbol: liveToken.ticker || "SPL",
      label: splLabel,
      tokenAddress: liveToken.ca,
      decimals: 6,
      isNative: false,
      extraFeeRebateBps: 15,
      enabled: liveToken.isLaunched,
    },
    NVDA: {
      asset: "NVDA",
      symbol: "NVDAx",
      label: "Tokenized Nvidia xStock (Solana Mainnet)",
      tokenAddress: SOLANA_NVDAX_MINT,
      decimals: 8,
      isNative: false,
      extraFeeRebateBps: 0,
      enabled: true,
    },
  };
}

export interface SolanaSpotPrices {
  USDC: number;
  SOL: number | null;
  SPL: number | null;
  NVDA: number | null;
  nvdaSource?: "jupiter" | "geckoterminal" | "dexscreener" | "cache" | "test_override" | "unavailable";
  source: "live_dex" | "jupiter" | "coinbase_spot" | "cache" | "test_override";
  fetchedAt: string;
}

type SpotOracleOverride = () => Promise<
  Omit<SolanaSpotPrices, "NVDA"> & { NVDA?: number | null }
>;
let customSpotOracle: SpotOracleOverride | null = null;

let cachedSpot: { data: SolanaSpotPrices; expiresAtMs: number } | null = null;
const SPOT_CACHE_TTL_MS = 25_000;

export function setSpotOracleForTesting(fn: SpotOracleOverride | null): void {
  customSpotOracle = fn;
  cachedSpot = null;
}

export async function fetchSolanaPaymentSpotPrices(options?: {
  bypassCache?: boolean;
}): Promise<SolanaSpotPrices> {
  if (customSpotOracle) {
    const overridden = await customSpotOracle();
    return {
      ...overridden,
      NVDA: overridden.NVDA ?? null,
      nvdaSource:
        overridden.nvdaSource ??
        (typeof overridden.NVDA === "number" ? "test_override" : "unavailable"),
    };
  }

  const now = Date.now();
  if (!options?.bypassCache && cachedSpot && cachedSpot.expiresAtMs > now) {
    return {
      ...cachedSpot.data,
      nvdaSource: cachedSpot.data.NVDA !== null ? "cache" : "unavailable",
      source: "cache",
    };
  }

  const liveToken = resolveLiveTokenConfig();
  const splMint = liveToken.ca;

  let solUsd: number | null = null;
  let splUsd: number | null = null;
  let nvdaUsd: number | null = null;
  let nvdaSource: SolanaSpotPrices["nvdaSource"] = "unavailable";
  let source: SolanaSpotPrices["source"] = "coinbase_spot";

  const mintsToQuery: string[] = [SOLANA_WSOL_MINT, SOLANA_NVDAX_MINT];
  if (splMint) {
    mintsToQuery.push(splMint);
  }

  // 1. Primary Solana DEX pool prices via GeckoTerminal Solana multi-token endpoint
  const gtUrl = `https://api.geckoterminal.com/api/v2/networks/solana/tokens/multi/${mintsToQuery
    .map(encodeURIComponent)
    .join(",")}`;

  const [gtOutcome, cbSolOutcome] = await Promise.allSettled([
    fetch(gtUrl, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(4_500),
    }),
    fetch("https://api.coinbase.com/v2/prices/SOL-USD/spot", {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(3_500),
    }),
  ]);

  if (gtOutcome.status === "fulfilled" && gtOutcome.value.ok) {
    try {
      const gtJson = (await gtOutcome.value.json()) as {
        data?: Array<{
          attributes?: {
            address?: string;
            price_usd?: string | null;
          };
        }>;
      };
      for (const item of gtJson.data ?? []) {
        const addr = item.attributes?.address?.trim();
        const price = Number(item.attributes?.price_usd);
        if (!addr || !Number.isFinite(price) || price <= 0) continue;
        if (addr === SOLANA_WSOL_MINT) {
          solUsd = price;
          source = "live_dex";
        } else if (addr === SOLANA_NVDAX_MINT) {
          nvdaUsd = price;
          nvdaSource = "geckoterminal";
          source = "live_dex";
        } else if (splMint && addr === splMint) {
          splUsd = price;
          source = "live_dex";
        }
      }
    } catch {
      /* Fall through to secondary feeds */
    }
  }

  // 2. Fallback for SOL via Coinbase SOL-USD spot API
  if (solUsd === null && cbSolOutcome.status === "fulfilled" && cbSolOutcome.value.ok) {
    try {
      const cbJson = (await cbSolOutcome.value.json()) as {
        data?: { amount?: string };
      };
      const parsed = Number(cbJson.data?.amount);
      if (Number.isFinite(parsed) && parsed > 5) {
        solUsd = parsed;
      }
    } catch {
      /* Ignore */
    }
  }

  // 3. Fallback for NVDAx via DexScreener Solana
  if (nvdaUsd === null) {
    try {
      const dsNvda = await fetch(
        `https://api.dexscreener.com/latest/dex/tokens/${encodeURIComponent(SOLANA_NVDAX_MINT)}`,
        {
          headers: { Accept: "application/json" },
          signal: AbortSignal.timeout(3_500),
        }
      );
      if (dsNvda.ok) {
        const dsJson = (await dsNvda.json()) as {
          pairs?: Array<{ priceUsd?: string; liquidity?: { usd?: number } }>;
        };
        const valid = (dsJson.pairs ?? [])
          .filter((p) => Number(p.priceUsd) > 0)
          .sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0));
        if (valid[0]?.priceUsd) {
          nvdaUsd = Number(valid[0].priceUsd);
          nvdaSource = "dexscreener";
          source = "live_dex";
        }
      }
    } catch {
      /* Keep nvdaUsd null if unreachable */
    }
  }

  // 4. Fallback for launched SPL token via DexScreener Solana
  if (splMint && splUsd === null) {
    try {
      const dsRes = await fetch(
        `https://api.dexscreener.com/latest/dex/tokens/${encodeURIComponent(splMint)}`,
        {
          headers: { Accept: "application/json" },
          signal: AbortSignal.timeout(3_500),
        }
      );
      if (dsRes.ok) {
        const dsJson = (await dsRes.json()) as {
          pairs?: Array<{ priceUsd?: string; liquidity?: { usd?: number } }>;
        };
        const validPairs = (dsJson.pairs ?? [])
          .filter((p) => Number(p.priceUsd) > 0)
          .sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0));
        if (validPairs[0]?.priceUsd) {
          splUsd = Number(validPairs[0].priceUsd);
          source = "live_dex";
        }
      }
    } catch {
      /* Keep splUsd null if unindexed */
    }
  }

  const snapshot: SolanaSpotPrices = {
    USDC: 1,
    SOL: solUsd,
    SPL: splUsd,
    NVDA: nvdaUsd,
    nvdaSource,
    source,
    fetchedAt: new Date().toISOString(),
  };

  cachedSpot = {
    data: snapshot,
    expiresAtMs: now + SPOT_CACHE_TTL_MS,
  };

  return snapshot;
}

/**
 * Deterministic ceiling conversion from USD total to exact atomic token units (BigInt)
 * so on-chain Solana lamport / SPL Transfer verification (`paidRaw >= quotedRaw`) is exact to 1 atomic unit.
 */
export function convertUsdToTokenAmount(params: {
  totalUsd: number;
  tokenSpotUsd: number;
  decimals: number;
}): {
  amountRaw: string;
  amountFormatted: string;
} {
  if (!Number.isFinite(params.totalUsd) || params.totalUsd <= 0) {
    throw new Error("Total USD must be greater than zero.");
  }
  if (!Number.isFinite(params.tokenSpotUsd) || params.tokenSpotUsd <= 0) {
    throw new Error("Token USD spot price is unavailable.");
  }

  const usdScaled = BigInt(Math.ceil(params.totalUsd * 1e8));
  const priceScaled = BigInt(Math.max(1, Math.round(params.tokenSpotUsd * 1e12)));
  const unitScale = 10n ** BigInt(params.decimals);

  const numerator = usdScaled * 10_000n * unitScale;
  const rawBig = (numerator + priceScaled - 1n) / priceScaled;
  const safeRaw = rawBig > 0n ? rawBig : 1n;

  const whole = safeRaw / unitScale;
  const frac = safeRaw % unitScale;

  let displayDecimals = 6;
  if (params.decimals <= 6) {
    displayDecimals = params.decimals;
  } else if (whole >= 1_000n) {
    displayDecimals = 2;
  } else if (whole >= 1n) {
    displayDecimals = 4;
  } else {
    displayDecimals = 6;
  }

  const fracPadded = frac.toString().padStart(params.decimals, "0");
  const trimmedFrac = fracPadded.slice(0, displayDecimals).replace(/0+$/, "");
  const formattedWhole = whole.toLocaleString("en-US");
  const amountFormatted = trimmedFrac
    ? `${formattedWhole}.${trimmedFrac}`
    : formattedWhole;

  return {
    amountRaw: safeRaw.toString(),
    amountFormatted,
  };
}
