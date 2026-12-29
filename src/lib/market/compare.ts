import {
  formatProductCategory,
  formatProviderName,
  type NormalizedGpuOffer,
} from "@/lib/providers/types";
import {
  computeEffectiveDeskFee,
  SPL_SETTLEMENT_REBATE_BPS,
  type HolderTierId,
} from "@/lib/token-utility";

export const MAX_COMPARE_OFFERS = 3;
export const MAX_API_COMPARE_OFFERS = 4;

export const COMPARE_DURATION_OPTIONS = [
  { hours: 1, label: "1 Hour", shortLabel: "1h" },
  { hours: 6, label: "6 Hours", shortLabel: "6h" },
  { hours: 24, label: "24 Hours", shortLabel: "24h" },
  { hours: 168, label: "7 Days", shortLabel: "7d" },
] as const;

export interface WorkloadFitSummary {
  label: string;
  detail: string;
  tierRank: number;
}

export type CompareWinnerBadge =
  | "Best $/GB VRAM"
  | "Lowest $/hr"
  | "Most VRAM"
  | "1-Click Crypto";

export interface ComparedGpuColumn {
  offer: NormalizedGpuOffer;
  displayTitle: string;
  providerLabel: string;
  categoryLabel: string;
  isDirectCrypto: boolean;
  settlementLabel: string;
  hourlyComputeUsd: number;
  pricePerGpuHourlyUsd: number;
  pricePerGbVramHourlyUsd: number;
  usdcDurationTotalUsd: number;
  splDurationTotalUsd: number;
  splSavingsUsd: number;
  reliabilityPct: number | null;
  workloadFit: WorkloadFitSummary;
  badges: CompareWinnerBadge[];
}

export interface GpuComparisonMatrix {
  durationHours: number;
  holderTierId: HolderTierId;
  usdcFeeBps: number;
  splFeeBps: number;
  splExtraRebateBps: number;
  columns: ComparedGpuColumn[];
  winners: {
    lowestHourlyOfferId: string | null;
    bestValuePerGbOfferId: string | null;
    highestVramOfferId: string | null;
    bestDirectCryptoOfferId: string | null;
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

/**
 * Normalizes GPU title so vendor names never appear in shouty ALL CAPS
 * (e.g. "NVIDIA H100" -> "Nvidia H100").
 */
export function formatCompareGpuTitle(offer: NormalizedGpuOffer): string {
  const cleanedModel = offer.gpu_model
    .replace(/\bNVIDIA\b/gi, "Nvidia")
    .replace(/\bGEFORCE\b/gi, "GeForce")
    .replace(/\bTESLA\b/gi, "Tesla")
    .replace(/\s+/g, " ")
    .trim();
  return `${offer.gpu_count}x ${cleanedModel}`;
}

export function parseCompareIdsParam(
  raw: string | null | undefined,
  maxCount: number = MAX_COMPARE_OFFERS
): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= maxCount) break;
  }
  return out;
}

export function buildMarketCompareQuery(
  ids: readonly string[],
  durationHours: number = 24
): string {
  const cleanIds = parseCompareIdsParam(ids.join(","), MAX_API_COMPARE_OFFERS);
  const sp = new URLSearchParams();
  if (cleanIds.length > 0) {
    sp.set("compare", cleanIds.join(","));
  }
  if (durationHours !== 24 && Number.isFinite(durationHours) && durationHours > 0) {
    sp.set("hours", String(Math.round(durationHours)));
  }
  return sp.toString();
}

export function estimateMaxOpenModelFit(totalVramGb: number): WorkloadFitSummary {
  if (totalVramGb >= 380) {
    return {
      label: "DeepSeek R1 671B Q4",
      detail: "Full MoE weights + 32K context",
      tierRank: 7,
    };
  }
  if (totalVramGb >= 160) {
    return {
      label: "70B FP16 · 120B+ Q8",
      detail: "Unquantized frontier LLM serving",
      tierRank: 6,
    };
  }
  if (totalVramGb >= 80) {
    return {
      label: "Llama 3.3 70B FP8 / Q8",
      detail: "High-batch vLLM + 32K context",
      tierRank: 5,
    };
  }
  if (totalVramGb >= 48) {
    return {
      label: "Llama 3.3 70B Q4",
      detail: "70B Q4_K_M + 16K context",
      tierRank: 4,
    };
  }
  if (totalVramGb >= 24) {
    return {
      label: "32B Q4 · Flux.1 Dev",
      detail: "Qwen / DeepSeek 32B or Flux studio",
      tierRank: 3,
    };
  }
  if (totalVramGb >= 16) {
    return {
      label: "14B Q4 · 8B FP16",
      detail: "Fast coding & private chat",
      tierRank: 2,
    };
  }
  return {
    label: "Llama 3.1 8B Q4",
    detail: "Lightweight private inference",
    tierRank: 1,
  };
}

/**
 * Picks up to `targetCount` diverse, high-signal GPU offers (24 GB consumer flagship,
 * 48-80 GB value workhorse, and 80 GB+ H100/H200/MI300X flagship) so 1-click "Auto-Fill 3"
 * or default Agent API queries immediately produce a meaningful side-by-side comparison.
 */
export function pickAutoSuggestedCompareOffers(
  offers: readonly NormalizedGpuOffer[],
  existingIds: readonly string[] = [],
  targetCount: number = MAX_COMPARE_OFFERS
): NormalizedGpuOffer[] {
  const available = offers.filter(
    (o) => o.availability_status !== "unavailable" && o.hourly_price_usd > 0
  );
  const byId = new Map(available.map((o) => [o.id, o]));
  const chosen: NormalizedGpuOffer[] = [];
  const chosenIds = new Set<string>();

  for (const id of existingIds) {
    const found = byId.get(id);
    if (found && !chosenIds.has(found.id)) {
      chosen.push(found);
      chosenIds.add(found.id);
      if (chosen.length >= targetCount) return chosen;
    }
  }

  const preferDirectThenCheapest = (list: NormalizedGpuOffer[]) =>
    [...list].sort((a, b) => {
      const aDirect = a.provider === "vast" || a.provider === "vultr" ? 0 : 1;
      const bDirect = b.provider === "vast" || b.provider === "vultr" ? 0 : 1;
      if (aDirect !== bDirect) return aDirect - bDirect;
      return a.hourly_price_usd - b.hourly_price_usd;
    });

  const buckets: Array<(o: NormalizedGpuOffer) => boolean> = [
    (o) =>
      o.total_vram_gb >= 20 &&
      o.total_vram_gb <= 32 &&
      /4090|3090|l4|a5000/i.test(o.gpu_model),
    (o) =>
      o.total_vram_gb >= 48 &&
      o.total_vram_gb <= 96 &&
      /a100|l40s|6000|a6000/i.test(o.gpu_model),
    (o) =>
      o.total_vram_gb >= 80 && /h100|h200|mi300/i.test(o.gpu_model),
  ];

  for (const matchBucket of buckets) {
    if (chosen.length >= targetCount) break;
    const candidates = preferDirectThenCheapest(
      available.filter((o) => !chosenIds.has(o.id) && matchBucket(o))
    );
    if (candidates[0]) {
      chosen.push(candidates[0]);
      chosenIds.add(candidates[0].id);
    }
  }

  if (chosen.length < targetCount) {
    const fallback = preferDirectThenCheapest(
      available.filter((o) => !chosenIds.has(o.id))
    );
    for (const item of fallback) {
      chosen.push(item);
      chosenIds.add(item.id);
      if (chosen.length >= targetCount) break;
    }
  }

  return chosen;
}

export function compareGpuOffers({
  offers,
  durationHours = 24,
  holderTierId = "open",
}: {
  offers: readonly NormalizedGpuOffer[];
  durationHours?: number;
  holderTierId?: HolderTierId;
}): GpuComparisonMatrix {
  const safeHours = Math.max(
    1,
    Math.min(720, Math.round(Number(durationHours) || 24))
  );

  const usdcFeeBps = computeEffectiveDeskFee({
    tierId: holderTierId,
    settlementAsset: "USDC",
  }).effectiveFeeBps;

  const splFeeBps = computeEffectiveDeskFee({
    tierId: holderTierId,
    settlementAsset: "SPL",
  }).effectiveFeeBps;

  const rawColumns: ComparedGpuColumn[] = offers.map((offer) => {
    const isDirectCrypto =
      offer.provider === "vast" || offer.provider === "vultr";
    const hourlyComputeUsd = round3(offer.hourly_price_usd);
    const baseWindowUsd = hourlyComputeUsd * safeHours;

    const usdcDurationTotalUsd = round2(
      baseWindowUsd * (1 + usdcFeeBps / 10_000)
    );
    const splDurationTotalUsd = round2(
      baseWindowUsd * (1 + splFeeBps / 10_000)
    );
    const splSavingsUsd = round2(
      Math.max(0, usdcDurationTotalUsd - splDurationTotalUsd)
    );

    const pricePerGbVramHourlyUsd = round4(
      offer.hourly_price_usd / Math.max(1, offer.total_vram_gb)
    );

    return {
      offer,
      displayTitle: formatCompareGpuTitle(offer),
      providerLabel: formatProviderName(offer.provider),
      categoryLabel: formatProductCategory(offer.product_category),
      isDirectCrypto,
      settlementLabel: isDirectCrypto
        ? "1-Click Crypto Escrow (SSH)"
        : "Provider Cloud Console",
      hourlyComputeUsd,
      pricePerGpuHourlyUsd: round3(offer.price_per_gpu_usd),
      pricePerGbVramHourlyUsd,
      usdcDurationTotalUsd,
      splDurationTotalUsd,
      splSavingsUsd,
      reliabilityPct:
        offer.reliability_score !== null
          ? Math.round(offer.reliability_score * 1000) / 10
          : null,
      workloadFit: estimateMaxOpenModelFit(offer.total_vram_gb),
      badges: [],
    };
  });

  if (rawColumns.length === 0) {
    return {
      durationHours: safeHours,
      holderTierId,
      usdcFeeBps,
      splFeeBps,
      splExtraRebateBps: SPL_SETTLEMENT_REBATE_BPS,
      columns: [],
      winners: {
        lowestHourlyOfferId: null,
        bestValuePerGbOfferId: null,
        highestVramOfferId: null,
        bestDirectCryptoOfferId: null,
      },
    };
  }

  const lowestHourly = [...rawColumns].sort(
    (a, b) => a.hourlyComputeUsd - b.hourlyComputeUsd
  )[0]!;
  const bestValuePerGb = [...rawColumns].sort(
    (a, b) => a.pricePerGbVramHourlyUsd - b.pricePerGbVramHourlyUsd
  )[0]!;
  const highestVram = [...rawColumns].sort(
    (a, b) =>
      b.offer.total_vram_gb - a.offer.total_vram_gb ||
      a.hourlyComputeUsd - b.hourlyComputeUsd
  )[0]!;
  const directColumns = rawColumns
    .filter((c) => c.isDirectCrypto)
    .sort((a, b) => a.pricePerGbVramHourlyUsd - b.pricePerGbVramHourlyUsd);
  const bestDirectCrypto = directColumns[0] ?? null;

  const columns = rawColumns.map((col) => {
    const badges: CompareWinnerBadge[] = [];
    if (rawColumns.length > 1 && col.offer.id === bestValuePerGb.offer.id) {
      badges.push("Best $/GB VRAM");
    }
    if (rawColumns.length > 1 && col.offer.id === lowestHourly.offer.id) {
      badges.push("Lowest $/hr");
    }
    if (
      rawColumns.length > 1 &&
      col.offer.id === highestVram.offer.id &&
      highestVram.offer.total_vram_gb > lowestHourly.offer.total_vram_gb
    ) {
      badges.push("Most VRAM");
    }
    if (col.isDirectCrypto) {
      badges.push("1-Click Crypto");
    }
    return {
      ...col,
      badges,
    };
  });

  return {
    durationHours: safeHours,
    holderTierId,
    usdcFeeBps,
    splFeeBps,
    splExtraRebateBps: SPL_SETTLEMENT_REBATE_BPS,
    columns,
    winners: {
      lowestHourlyOfferId: lowestHourly.offer.id,
      bestValuePerGbOfferId: bestValuePerGb.offer.id,
      highestVramOfferId: highestVram.offer.id,
      bestDirectCryptoOfferId: bestDirectCrypto?.offer.id ?? null,
    },
  };
}
