import { sha256Hex } from "@/lib/crypto";
import { getServerConfig } from "@/lib/env";
import {
  SOLANA_DEFAULT_RPC_URL,
  SOLANA_USDC_MINT,
} from "@/lib/solana";
import { getWalletTokenStanding, type WalletTokenStanding } from "@/lib/token-utility";

export const FREE_TRIAL_MAX_HOURLY_USD = 1.0;
export const FREE_TRIAL_MAX_TOTAL_COST_USD = 1.0;
export const FREE_TRIAL_MAX_DISK_GB_VAST = 100;
export const FREE_TRIAL_DURATION_HOURS = 1;
export const FREE_TRIAL_MAX_CONCURRENT_NODES = 5;

export const MIN_TRIAL_SPL_TOKENS = 100_000;
export const MIN_TRIAL_USDC_RAW = 1_000_000n; /* 1.000000 USDC (6 decimals) */
export const MIN_TRIAL_SOL_LAMPORTS = 10_000_000n; /* 0.01 SOL (9 decimals) */

const SOLANA_FALLBACK_RPCS = [
  SOLANA_DEFAULT_RPC_URL,
  "https://api.mainnet-beta.solana.com",
  "https://solana.drpc.org",
] as const;

export interface SolanaFundingSnapshot {
  solLamports: bigint;
  usdcBalanceRaw: bigint;
}

export type TrialSybilQualification =
  | "spl_holder"
  | "usdc_balance"
  | "sol_balance";

export interface TrialAntiSybilResult {
  passed: boolean;
  qualifiedBy: TrialSybilQualification | null;
  standing: WalletTokenStanding;
  solLamports: bigint;
  usdcBalanceRaw: bigint;
  reasonIfFailed: string | null;
}

type FundingReaderOverride = (
  walletAddress: string
) => Promise<SolanaFundingSnapshot> | SolanaFundingSnapshot;

let customFundingReader: FundingReaderOverride | null = null;

export function setTrialSybilBalanceReaderForTesting(
  fn: FundingReaderOverride | null
): void {
  customFundingReader = fn;
}

export function hashTrialClientIp(clientIp: string): string {
  const clean = (clientIp || "local-client").trim().toLowerCase();
  return sha256Hex(`veyoph-trial-ip:${clean}`);
}

/**
 * Hashes `<keyType> <base64KeyBody>` without any mutable trailing user@host comment
 * so changing the comment cannot bypass one-per-SSH-key uniqueness.
 */
export function hashTrialSshPublicKey(normalizedSshPubKey: string): string {
  const parts = normalizedSshPubKey.trim().split(/\s+/);
  const canonical =
    parts.length >= 2 ? `${parts[0]} ${parts[1]}` : normalizedSshPubKey.trim();
  return sha256Hex(canonical);
}

async function rpcJsonBatchCall(
  rpcUrl: string,
  batch: Array<{ id: number; method: string; params: unknown[] }>,
  timeoutMs = 3_500
): Promise<Array<{ id: number; result?: unknown; error?: unknown }> | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        batch.map((item) => ({
          jsonrpc: "2.0",
          id: item.id,
          method: item.method,
          params: item.params,
        }))
      ),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = await res.json();
    return Array.isArray(json) ? json : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function readSolanaWalletFunding(
  walletAddress: string
): Promise<SolanaFundingSnapshot> {
  const clean = walletAddress.trim();
  if (customFundingReader) {
    return customFundingReader(clean);
  }

  if (process.env.VITEST) {
    return { solLamports: 0n, usdcBalanceRaw: 0n };
  }

  const cfg = getServerConfig();
  const rpcCandidates = Array.from(
    new Set([cfg.solanaMainnetRpcUrl, ...SOLANA_FALLBACK_RPCS].filter(Boolean))
  );

  for (const rpcUrl of rpcCandidates) {
    const batch = await rpcJsonBatchCall(rpcUrl, [
      {
        id: 1,
        method: "getBalance",
        params: [clean, { commitment: "confirmed" }],
      },
      {
        id: 2,
        method: "getTokenAccountsByOwner",
        params: [
          clean,
          { mint: SOLANA_USDC_MINT },
          { encoding: "jsonParsed", commitment: "confirmed" },
        ],
      },
    ]);

    if (!batch) continue;
    const solRes = batch.find((x) => x.id === 1);
    const usdcRes = batch.find((x) => x.id === 2);

    if (solRes && !solRes.error) {
      const lamportsNum = Number(
        (solRes.result as { value?: number } | undefined)?.value ?? 0
      );
      const solLamports =
        Number.isFinite(lamportsNum) && lamportsNum > 0
          ? BigInt(Math.floor(lamportsNum))
          : 0n;

      let usdcBalanceRaw = 0n;
      const tokenItems =
        (
          usdcRes?.result as
            | {
                value?: Array<{
                  account?: {
                    data?: {
                      parsed?: {
                        info?: { tokenAmount?: { amount?: string } };
                      };
                    };
                  };
                }>;
              }
            | undefined
        )?.value ?? [];

      for (const item of tokenItems) {
        const raw = item.account?.data?.parsed?.info?.tokenAmount?.amount;
        if (raw && /^\d+$/.test(raw)) {
          usdcBalanceRaw += BigInt(raw);
        }
      }

      return { solLamports, usdcBalanceRaw };
    }
  }

  return { solLamports: 0n, usdcBalanceRaw: 0n };
}

export async function verifyFreeTrialAntiSybilStanding(
  walletAddress: string,
  preloadedStanding?: WalletTokenStanding | null
): Promise<TrialAntiSybilResult> {
  const standing =
    preloadedStanding ?? (await getWalletTokenStanding(walletAddress));

  if (standing.balanceTokens >= MIN_TRIAL_SPL_TOKENS) {
    return {
      passed: true,
      qualifiedBy: "spl_holder",
      standing,
      solLamports: 0n,
      usdcBalanceRaw: 0n,
      reasonIfFailed: null,
    };
  }

  const funding = await readSolanaWalletFunding(walletAddress);

  if (funding.usdcBalanceRaw >= MIN_TRIAL_USDC_RAW) {
    return {
      passed: true,
      qualifiedBy: "usdc_balance",
      standing,
      solLamports: funding.solLamports,
      usdcBalanceRaw: funding.usdcBalanceRaw,
      reasonIfFailed: null,
    };
  }

  if (funding.solLamports >= MIN_TRIAL_SOL_LAMPORTS) {
    return {
      passed: true,
      qualifiedBy: "sol_balance",
      standing,
      solLamports: funding.solLamports,
      usdcBalanceRaw: funding.usdcBalanceRaw,
      reasonIfFailed: null,
    };
  }

  return {
    passed: false,
    qualifiedBy: null,
    standing,
    solLamports: funding.solLamports,
    usdcBalanceRaw: funding.usdcBalanceRaw,
    reasonIfFailed:
      "Anti-Sybil verification requires an active Solana Mainnet wallet holding at least 1 USDC or 0.01 SOL.",
  };
}
