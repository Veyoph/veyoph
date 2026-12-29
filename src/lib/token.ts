import { isValidSolanaAddress } from "@/lib/solana";

/**
 * Official Veyoph ecosystem SPL token configuration on Solana Mainnet.
 * Kept empty during stealth pre-launch so zero token/utility/governance surfaces
 * or ticker strings appear prior to official token deployment.
 */

// VEYOPH_TOKEN_CA_START
export const TOKEN_CA: string = "";
export const TOKEN_BUY_URL_CONFIG: string = "";
export const TOKEN_BUY_LABEL_CONFIG: string = "Buy on Pump.fun";
export const TOKEN_TICKER_CONFIG: string = "";
// VEYOPH_TOKEN_CA_END

export const VEYOPH_LAUNCHPAD_BASE = "https://pump.fun/coin";
export const VEYOPH_EXPLORER_TOKEN_BASE = "https://solscan.io/token";

export function isValidSolanaTokenAddress(value: string): boolean {
  return isValidSolanaAddress(value.trim());
}

function getCloudflareRuntimeEnv(): Record<string, string | undefined> | undefined {
  try {
    const sym = Symbol.for("__cloudflare-context__");
    const store = (
      globalThis as Record<symbol, { env?: Record<string, string | undefined> } | undefined>
    )[sym];
    return store?.env;
  } catch {
    return undefined;
  }
}

export function detectLaunchpadLabel(url: string): string {
  const lower = url.toLowerCase();
  if (lower.includes("pump.fun")) return "Buy on Pump.fun";
  if (lower.includes("jup.ag")) return "Swap on Jupiter";
  if (lower.includes("raydium.io")) return "Swap on Raydium";
  if (lower.includes("dexscreener.com")) return "View on DexScreener";
  return "Buy Token";
}

/**
 * Preserves Title Case ticker formatting (never ALL CAPS brand name).
 */
export function formatTokenTicker(rawTicker: string): string {
  const clean = rawTicker.trim();
  if (!clean) return "";
  const bare = clean.replace(/^\$+/, "");
  if (!bare) return "";
  return `$${bare}`;
}

export interface LiveTokenConfig {
  ca: string;
  isLaunched: boolean;
  buyUrl: string;
  buyLabel: string;
  ticker: string;
  explorerUrl: string;
}

export function resolveLiveTokenConfig(): LiveTokenConfig {
  const cfEnv = getCloudflareRuntimeEnv();
  const rawCa = (
    TOKEN_CA ||
    cfEnv?.VEYOPH_TOKEN_CA ||
    process.env.VEYOPH_TOKEN_CA ||
    ""
  ).trim();

  const ca = rawCa && isValidSolanaTokenAddress(rawCa) ? rawCa : "";

  if (!ca) {
    return {
      ca: "",
      isLaunched: false,
      buyUrl: "",
      buyLabel: "Buy on Pump.fun",
      ticker: "",
      explorerUrl: "",
    };
  }

  const buyUrl = (
    TOKEN_BUY_URL_CONFIG ||
    cfEnv?.VEYOPH_BUY_URL ||
    process.env.VEYOPH_BUY_URL ||
    `${VEYOPH_LAUNCHPAD_BASE}/${ca}`
  ).trim();

  const buyLabel = (
    TOKEN_BUY_LABEL_CONFIG ||
    cfEnv?.VEYOPH_BUY_LABEL ||
    process.env.VEYOPH_BUY_LABEL ||
    detectLaunchpadLabel(buyUrl)
  ).trim();

  const rawTicker = (
    TOKEN_TICKER_CONFIG ||
    cfEnv?.VEYOPH_TOKEN_TICKER ||
    process.env.VEYOPH_TOKEN_TICKER ||
    ""
  ).trim();

  const ticker = formatTokenTicker(rawTicker);
  const explorerUrl = `${VEYOPH_EXPLORER_TOKEN_BASE}/${ca}`;

  return {
    ca,
    isLaunched: true,
    buyUrl,
    buyLabel,
    ticker,
    explorerUrl,
  };
}

export function isTokenLaunched(): boolean {
  return resolveLiveTokenConfig().isLaunched;
}
