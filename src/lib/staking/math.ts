import { SPL_TOKEN_DECIMALS } from "@/lib/token-utility";

const ONE_TOKEN_UNITS = 10n ** BigInt(SPL_TOKEN_DECIMALS);
const TWO_TOKEN_UNITS = 2n * ONE_TOKEN_UNITS;

function formatDecimalUnits(units: bigint, decimals: number = SPL_TOKEN_DECIMALS): string {
  const clamped = units < 0n ? 0n : units;
  const scale = 10n ** BigInt(decimals);
  const whole = clamped / scale;
  const frac = clamped % scale;
  if (frac === 0n) return whole.toString();
  const fracStr = frac.toString().padStart(decimals, "0").replace(/0+$/, "");
  return fracStr ? `${whole.toString()}.${fracStr}` : whole.toString();
}

function parseDecimalUnits(raw: string, decimals: number = SPL_TOKEN_DECIMALS): bigint {
  const [wholePart = "0", fracPart = ""] = raw.split(".");
  const paddedFrac = fracPart.slice(0, decimals).padEnd(decimals, "0");
  const scale = 10n ** BigInt(decimals);
  return BigInt(wholePart) * scale + BigInt(paddedFrac || "0");
}

/**
 * Holder-count protection guard:
 * When wallet balance exceeds 2 tokens, clicking MAX leaves 1 token in the wallet
 * so Solana explorers and DEX trackers keep the SPL token account non-zero.
 */
export function computeMaxStakeAmountWithDustGuard(walletBalanceWei: bigint): {
  amountWei: bigint;
  formattedInput: string;
  dustGuardApplied: boolean;
} {
  if (walletBalanceWei <= 0n) {
    return {
      amountWei: 0n,
      formattedInput: "0",
      dustGuardApplied: false,
    };
  }

  if (walletBalanceWei > TWO_TOKEN_UNITS) {
    const guardedWei = walletBalanceWei - ONE_TOKEN_UNITS;
    return {
      amountWei: guardedWei,
      formattedInput: trimTrailingZeros(formatDecimalUnits(guardedWei)),
      dustGuardApplied: true,
    };
  }

  return {
    amountWei: walletBalanceWei,
    formattedInput: trimTrailingZeros(formatDecimalUnits(walletBalanceWei)),
    dustGuardApplied: false,
  };
}

export function computePercentageAmount(
  balanceWei: bigint,
  pct: 25 | 50 | 75 | 100
): { amountWei: bigint; formattedInput: string } {
  if (balanceWei <= 0n) {
    return { amountWei: 0n, formattedInput: "0" };
  }
  const amountWei = pct === 100 ? balanceWei : (balanceWei * BigInt(pct)) / 100n;
  return {
    amountWei,
    formattedInput: trimTrailingZeros(formatDecimalUnits(amountWei)),
  };
}

export function safeParseTokenInput(raw: string): bigint | null {
  const cleaned = raw.replace(/,/g, "").trim();
  if (!cleaned || !/^\d+(\.\d{1,6})?$/.test(cleaned)) {
    return null;
  }
  try {
    const units = parseDecimalUnits(cleaned, SPL_TOKEN_DECIMALS);
    return units > 0n ? units : null;
  } catch {
    return null;
  }
}

export function trimTrailingZeros(decimalStr: string): string {
  if (!decimalStr.includes(".")) return decimalStr;
  return decimalStr.replace(/\.?0+$/, "");
}

export function formatCountdownDuration(remainingSeconds: number): string {
  const safe = Math.max(0, Math.floor(remainingSeconds));
  const days = Math.floor(safe / 86_400);
  const hours = Math.floor((safe % 86_400) / 3_600);
  const mins = Math.floor((safe % 3_600) / 60);
  const secs = safe % 60;

  if (days > 0) {
    return `${days}d ${String(hours).padStart(2, "0")}h ${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
  }
  return `${String(hours).padStart(2, "0")}h ${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
}
