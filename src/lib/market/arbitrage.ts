import { buildMarketCompareQuery } from "@/lib/market/compare";
import {
  formatProviderName,
  type NormalizedGpuOffer,
  type ProviderId,
} from "@/lib/providers/types";
import { VEYOPH_COMPUTE_ESCROW_ADDRESS } from "@/lib/rentals/escrow-abi";
import { SOLANA_CHAIN_ID } from "@/lib/rentals/spot-oracle";
import {
  computeEffectiveDeskFee,
  SPL_SETTLEMENT_REBATE_BPS,
  type HolderTierId,
} from "@/lib/token-utility";

export type ArbitrageTierId =
  | "b200_180gb"
  | "h200_141gb"
  | "h100_80gb"
  | "a100_80gb"
  | "l40s_48gb"
  | "rtx_5090_32gb"
  | "rtx_4090_24gb"
  | "rtx_3090_24gb";

export const ARBITRAGE_TIER_IDS: readonly ArbitrageTierId[] = [
  "b200_180gb",
  "h200_141gb",
  "h100_80gb",
  "a100_80gb",
  "l40s_48gb",
  "rtx_5090_32gb",
  "rtx_4090_24gb",
  "rtx_3090_24gb",
] as const;

export const SPREAD_DURATION_OPTIONS = [
  { hours: 1, label: "1 Hour", shortLabel: "1h" },
  { hours: 24, label: "24 Hours", shortLabel: "24h" },
  { hours: 168, label: "7 Days", shortLabel: "7d" },
] as const;

export interface ProviderFloorQuote {
  provider: ProviderId;
  providerLabel: string;
  isDirectCrypto: boolean;
  perGpuHourlyUsd: number;
  nodeHourlyUsd: number;
  gpuCount: number;
  region: string;
  offerId: string;
  offer: NormalizedGpuOffer;
}

export interface ArbitrageSpreadRow {
  tierId: ArbitrageTierId;
  tierLabel: string;
  shortLabel: string;
  architecture: "Blackwell" | "Hopper" | "Ada" | "Ampere";
  vramBadge: string;
  available: boolean;
  isMultiCloud: boolean;
  providerCount: number;
  offerCount: number;
  floorPerGpuUsd: number | null;
  medianPerGpuUsd: number | null;
  ceilingPerGpuUsd: number | null;
  spreadPct: number | null;
  vsMedianPct: number | null;
  spreadMultiplier: number | null;
  durationHours: number;
  floorDurationUsd: number | null;
  medianDurationUsd: number | null;
  ceilingDurationUsd: number | null;
  arbitrageSavingsUsd: number | null;
  vsMedianSavingsUsd: number | null;
  splDurationTotalUsd: number | null;
  usdcDurationTotalUsd: number | null;
  splRebateSavingsUsd: number | null;
  floorQuote: ProviderFloorQuote | null;
  medianQuote: ProviderFloorQuote | null;
  ceilingQuote: ProviderFloorQuote | null;
  directCryptoFloor: (ProviderFloorQuote & { provider: "vast" | "vultr" }) | null;
  providerQuotes: ProviderFloorQuote[];
  compareOfferIds: string[];
  compareHref: string | null;
}

export interface CrossCloudSpreadRadar {
  object: "gpu_arbitrage_spread_radar";
  readOnly: true;
  durationHours: number;
  cryptoOnly: boolean;
  holderTierId: HolderTierId;
  connectedCloudsWithStock: number;
  chainId: number;
  network: "Solana Mainnet";
  escrowContract: string;
  splExtraFeeRebateBps: number;
  updatedAt: string;
  summary: {
    activeTiers: number;
    multiCloudTiers: number;
    maxSpreadPct: number;
    maxSpreadTierId: ArbitrageTierId | null;
    maxSpreadTierLabel: string | null;
    avgSpreadPct: number;
  };
  rows: ArbitrageSpreadRow[];
}

interface ArbitrageTierDefinition {
  tierId: ArbitrageTierId;
  tierLabel: string;
  shortLabel: string;
  architecture: "Blackwell" | "Hopper" | "Ada" | "Ampere";
  vramBadge: string;
  aliases: readonly string[];
  matchesOffer: (offer: NormalizedGpuOffer) => boolean;
}

const ARBITRAGE_TIERS: readonly ArbitrageTierDefinition[] = [
  {
    tierId: "b200_180gb",
    tierLabel: "Nvidia B200 180GB",
    shortLabel: "B200 180GB",
    architecture: "Blackwell",
    vramBadge: "180 GB HBM3e",
    aliases: ["b200_180gb", "b200", "blackwell-b200"],
    matchesOffer: (o) =>
      /\bb200\b/i.test(o.gpu_model) && o.vram_per_gpu_gb >= 160,
  },
  {
    tierId: "h200_141gb",
    tierLabel: "Nvidia H200 141GB",
    shortLabel: "H200 141GB",
    architecture: "Hopper",
    vramBadge: "141 GB HBM3e",
    aliases: ["h200_141gb", "h200"],
    matchesOffer: (o) =>
      /\bh200\b/i.test(o.gpu_model) && o.vram_per_gpu_gb >= 130,
  },
  {
    tierId: "h100_80gb",
    tierLabel: "Nvidia H100 80GB",
    shortLabel: "H100 80GB",
    architecture: "Hopper",
    vramBadge: "80 GB HBM3",
    aliases: ["h100_80gb", "h100", "h100-80gb"],
    matchesOffer: (o) =>
      /\bh100\b/i.test(o.gpu_model) && o.vram_per_gpu_gb >= 76,
  },
  {
    tierId: "a100_80gb",
    tierLabel: "Nvidia A100 80GB",
    shortLabel: "A100 80GB",
    architecture: "Ampere",
    vramBadge: "80 GB HBM2e",
    aliases: ["a100_80gb", "a100", "a100-80gb"],
    matchesOffer: (o) =>
      /\ba100\b/i.test(o.gpu_model) && o.vram_per_gpu_gb >= 76,
  },
  {
    tierId: "l40s_48gb",
    tierLabel: "Nvidia L40S 48GB",
    shortLabel: "L40S 48GB",
    architecture: "Ada",
    vramBadge: "48 GB GDDR6",
    aliases: ["l40s_48gb", "l40s", "l40s-48gb"],
    matchesOffer: (o) =>
      /\bl40s\b/i.test(o.gpu_model) && o.vram_per_gpu_gb >= 44,
  },
  {
    tierId: "rtx_5090_32gb",
    tierLabel: "Nvidia RTX 5090 32GB",
    shortLabel: "RTX 5090 32GB",
    architecture: "Blackwell",
    vramBadge: "32 GB GDDR7",
    aliases: ["rtx_5090_32gb", "rtx_5090", "rtx-5090", "5090"],
    matchesOffer: (o) =>
      /\b5090\b/i.test(o.gpu_model) && o.vram_per_gpu_gb >= 30,
  },
  {
    tierId: "rtx_4090_24gb",
    tierLabel: "Nvidia RTX 4090 24GB",
    shortLabel: "RTX 4090 24GB",
    architecture: "Ada",
    vramBadge: "24 GB GDDR6X",
    aliases: ["rtx_4090_24gb", "rtx_4090", "rtx-4090", "4090"],
    matchesOffer: (o) =>
      /\b4090d?\b/i.test(o.gpu_model) && o.vram_per_gpu_gb >= 22,
  },
  {
    tierId: "rtx_3090_24gb",
    tierLabel: "Nvidia RTX 3090 24GB",
    shortLabel: "RTX 3090 24GB",
    architecture: "Ampere",
    vramBadge: "24 GB GDDR6X",
    aliases: ["rtx_3090_24gb", "rtx_3090", "rtx-3090", "3090"],
    matchesOffer: (o) =>
      /\b3090(?:\s*ti)?\b/i.test(o.gpu_model) && o.vram_per_gpu_gb >= 22,
  },
];

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function isUsableOffer(offer: NormalizedGpuOffer): boolean {
  return (
    offer.availability_status !== "unavailable" &&
    Number.isFinite(offer.price_per_gpu_usd) &&
    offer.price_per_gpu_usd > 0 &&
    Number.isFinite(offer.hourly_price_usd) &&
    offer.hourly_price_usd > 0 &&
    Number.isFinite(offer.gpu_count) &&
    offer.gpu_count >= 1
  );
}

function toProviderQuote(offer: NormalizedGpuOffer): ProviderFloorQuote {
  const isDirectCrypto =
    offer.provider === "vast" || offer.provider === "vultr";
  return {
    provider: offer.provider,
    providerLabel: formatProviderName(offer.provider),
    isDirectCrypto,
    perGpuHourlyUsd: round4(offer.price_per_gpu_usd),
    nodeHourlyUsd: round4(offer.hourly_price_usd),
    gpuCount: offer.gpu_count,
    region: offer.region,
    offerId: offer.id,
    offer,
  };
}

function sortOffersByPerGpuFloor(
  offers: readonly NormalizedGpuOffer[]
): NormalizedGpuOffer[] {
  return [...offers].sort((a, b) => {
    const delta = a.price_per_gpu_usd - b.price_per_gpu_usd;
    if (Math.abs(delta) > 1e-6) return delta;
    const aSingle = a.gpu_count === 1 ? 0 : 1;
    const bSingle = b.gpu_count === 1 ? 0 : 1;
    if (aSingle !== bSingle) return aSingle - bSingle;
    return a.hourly_price_usd - b.hourly_price_usd;
  });
}

export function resolveArbitrageTierFilter(
  rawTier: string | null | undefined
): ArbitrageTierId[] | null {
  if (!rawTier || !rawTier.trim()) return null;
  const matched = new Set<ArbitrageTierId>();

  for (const part of rawTier.split(",")) {
    const token = part.trim().toLowerCase().replace(/\s+/g, "-");
    if (!token) continue;
    for (const def of ARBITRAGE_TIERS) {
      if (
        def.tierId === token ||
        def.aliases.includes(token) ||
        def.shortLabel.toLowerCase().replace(/\s+/g, "-") === token
      ) {
        matched.add(def.tierId);
      }
    }
  }

  return Array.from(matched);
}

export function recomputeRowDurationTotals(
  row: ArbitrageSpreadRow,
  durationHours: number,
  holderTierId: HolderTierId = "open"
): ArbitrageSpreadRow {
  const safeHours = Math.max(
    1,
    Math.min(720, Math.round(Number(durationHours) || 24))
  );

  if (
    !row.available ||
    row.floorPerGpuUsd === null ||
    row.medianPerGpuUsd === null ||
    row.ceilingPerGpuUsd === null
  ) {
    return {
      ...row,
      durationHours: safeHours,
    };
  }

  const usdcFeeBps = computeEffectiveDeskFee({
    tierId: holderTierId,
    settlementAsset: "USDC",
  }).effectiveFeeBps;
  const splFeeBps = computeEffectiveDeskFee({
    tierId: holderTierId,
    settlementAsset: "SPL",
  }).effectiveFeeBps;

  const floorDurationUsd = round2(row.floorPerGpuUsd * safeHours);
  const medianDurationUsd = round2(row.medianPerGpuUsd * safeHours);
  const ceilingDurationUsd = round2(row.ceilingPerGpuUsd * safeHours);
  const arbitrageSavingsUsd = round2(
    Math.max(0, ceilingDurationUsd - floorDurationUsd)
  );
  const vsMedianSavingsUsd = round2(
    Math.max(0, medianDurationUsd - floorDurationUsd)
  );
  const usdcDurationTotalUsd = round2(
    floorDurationUsd * (1 + usdcFeeBps / 10_000)
  );
  const splDurationTotalUsd = round2(
    floorDurationUsd * (1 + splFeeBps / 10_000)
  );
  const splRebateSavingsUsd = round2(
    Math.max(0, usdcDurationTotalUsd - splDurationTotalUsd)
  );

  const compareHref =
    row.compareOfferIds.length > 0
      ? `/market?${buildMarketCompareQuery(row.compareOfferIds, safeHours)}`
      : null;

  return {
    ...row,
    durationHours: safeHours,
    floorDurationUsd,
    medianDurationUsd,
    ceilingDurationUsd,
    arbitrageSavingsUsd,
    vsMedianSavingsUsd,
    usdcDurationTotalUsd,
    splDurationTotalUsd,
    splRebateSavingsUsd,
    compareHref,
  };
}

export function buildCrossCloudSpreadRadar(params: {
  offers: readonly NormalizedGpuOffer[];
  durationHours?: number;
  cryptoOnly?: boolean;
  tierFilter?: readonly ArbitrageTierId[] | null;
  holderTierId?: HolderTierId;
  updatedAt?: string;
}): CrossCloudSpreadRadar {
  const safeHours = Math.max(
    1,
    Math.min(720, Math.round(Number(params.durationHours) || 24))
  );
  const cryptoOnly = Boolean(params.cryptoOnly);
  const holderTierId: HolderTierId = params.holderTierId ?? "open";

  const usable = params.offers.filter((offer) => {
    if (!isUsableOffer(offer)) return false;
    if (
      cryptoOnly &&
      offer.provider !== "vast" &&
      offer.provider !== "vultr"
    ) {
      return false;
    }
    return true;
  });

  const activeProviders = new Set<ProviderId>(usable.map((o) => o.provider));
  const selectedTiers =
    params.tierFilter && params.tierFilter.length > 0
      ? ARBITRAGE_TIERS.filter((t) => params.tierFilter!.includes(t.tierId))
      : ARBITRAGE_TIERS;

  const rows: ArbitrageSpreadRow[] = selectedTiers.map((tier) => {
    const candidates = usable.filter((o) => tier.matchesOffer(o));

    if (candidates.length === 0) {
      return {
        tierId: tier.tierId,
        tierLabel: tier.tierLabel,
        shortLabel: tier.shortLabel,
        architecture: tier.architecture,
        vramBadge: tier.vramBadge,
        available: false,
        isMultiCloud: false,
        providerCount: 0,
        offerCount: 0,
        floorPerGpuUsd: null,
        medianPerGpuUsd: null,
        ceilingPerGpuUsd: null,
        spreadPct: null,
        vsMedianPct: null,
        spreadMultiplier: null,
        durationHours: safeHours,
        floorDurationUsd: null,
        medianDurationUsd: null,
        ceilingDurationUsd: null,
        arbitrageSavingsUsd: null,
        vsMedianSavingsUsd: null,
        splDurationTotalUsd: null,
        usdcDurationTotalUsd: null,
        splRebateSavingsUsd: null,
        floorQuote: null,
        medianQuote: null,
        ceilingQuote: null,
        directCryptoFloor: null,
        providerQuotes: [],
        compareOfferIds: [],
        compareHref: null,
      };
    }

    const byProvider = new Map<ProviderId, NormalizedGpuOffer[]>();
    for (const offer of candidates) {
      const bucket = byProvider.get(offer.provider) ?? [];
      bucket.push(offer);
      byProvider.set(offer.provider, bucket);
    }

    const providerQuotes: ProviderFloorQuote[] = [];
    for (const [, list] of byProvider.entries()) {
      const sorted = sortOffersByPerGpuFloor(list);
      if (sorted[0]) {
        providerQuotes.push(toProviderQuote(sorted[0]));
      }
    }

    providerQuotes.sort((a, b) => a.perGpuHourlyUsd - b.perGpuHourlyUsd);

    const isMultiCloud = providerQuotes.length >= 2;
    const floorQuote = providerQuotes[0]!;

    let ceilingQuote: ProviderFloorQuote;
    let medianQuote: ProviderFloorQuote;

    if (isMultiCloud) {
      ceilingQuote = providerQuotes[providerQuotes.length - 1]!;
      const midIdx = Math.floor((providerQuotes.length - 1) / 2);
      medianQuote = providerQuotes[midIdx]!;
    } else {
      const sortedSingleCloud = sortOffersByPerGpuFloor(candidates);
      ceilingQuote = toProviderQuote(
        sortedSingleCloud[sortedSingleCloud.length - 1]!
      );
      const midIdx = Math.floor((sortedSingleCloud.length - 1) / 2);
      medianQuote = toProviderQuote(sortedSingleCloud[midIdx]!);
    }

    const floorPerGpuUsd = floorQuote.perGpuHourlyUsd;
    const ceilingPerGpuUsd = ceilingQuote.perGpuHourlyUsd;

    const medianPerGpuUsd =
      isMultiCloud && providerQuotes.length % 2 === 0
        ? round4(
            (providerQuotes[providerQuotes.length / 2 - 1]!.perGpuHourlyUsd +
              providerQuotes[providerQuotes.length / 2]!.perGpuHourlyUsd) /
              2
          )
        : medianQuote.perGpuHourlyUsd;

    const spreadPct =
      ceilingPerGpuUsd > floorPerGpuUsd && ceilingPerGpuUsd > 0
        ? round1(((ceilingPerGpuUsd - floorPerGpuUsd) / ceilingPerGpuUsd) * 100)
        : 0;

    const vsMedianPct =
      medianPerGpuUsd > floorPerGpuUsd && medianPerGpuUsd > 0
        ? round1(((medianPerGpuUsd - floorPerGpuUsd) / medianPerGpuUsd) * 100)
        : 0;

    const spreadMultiplier =
      floorPerGpuUsd > 0
        ? round2(ceilingPerGpuUsd / floorPerGpuUsd)
        : 1;

    const directCandidates = sortOffersByPerGpuFloor(
      candidates.filter(
        (o): o is NormalizedGpuOffer & { provider: "vast" | "vultr" } =>
          o.provider === "vast" || o.provider === "vultr"
      )
    );
    const directCryptoFloor = directCandidates[0]
      ? (toProviderQuote(directCandidates[0]) as ProviderFloorQuote & {
          provider: "vast" | "vultr";
        })
      : null;

    const compareIdSet = new Set<string>();
    for (const q of [floorQuote, medianQuote, ceilingQuote]) {
      if (q.offerId && !compareIdSet.has(q.offerId)) {
        compareIdSet.add(q.offerId);
      }
    }
    const compareOfferIds = Array.from(compareIdSet).slice(0, 3);

    const baseRow: ArbitrageSpreadRow = {
      tierId: tier.tierId,
      tierLabel: tier.tierLabel,
      shortLabel: tier.shortLabel,
      architecture: tier.architecture,
      vramBadge: tier.vramBadge,
      available: true,
      isMultiCloud,
      providerCount: providerQuotes.length,
      offerCount: candidates.length,
      floorPerGpuUsd,
      medianPerGpuUsd,
      ceilingPerGpuUsd,
      spreadPct,
      vsMedianPct,
      spreadMultiplier,
      durationHours: safeHours,
      floorDurationUsd: null,
      medianDurationUsd: null,
      ceilingDurationUsd: null,
      arbitrageSavingsUsd: null,
      vsMedianSavingsUsd: null,
      splDurationTotalUsd: null,
      usdcDurationTotalUsd: null,
      splRebateSavingsUsd: null,
      floorQuote,
      medianQuote,
      ceilingQuote,
      directCryptoFloor,
      providerQuotes,
      compareOfferIds,
      compareHref: null,
    };

    return recomputeRowDurationTotals(baseRow, safeHours, holderTierId);
  });

  const activeRows = rows.filter((r) => r.available);
  const multiCloudRows = activeRows.filter((r) => r.isMultiCloud);
  const spreadSourceRows = multiCloudRows.length > 0 ? multiCloudRows : activeRows;

  let maxSpreadPct = 0;
  let maxSpreadTierId: ArbitrageTierId | null = null;
  let maxSpreadTierLabel: string | null = null;

  for (const r of spreadSourceRows) {
    const pct = r.spreadPct ?? 0;
    if (pct >= maxSpreadPct && r.available) {
      maxSpreadPct = pct;
      maxSpreadTierId = r.tierId;
      maxSpreadTierLabel = r.shortLabel;
    }
  }

  const avgSpreadPct =
    spreadSourceRows.length > 0
      ? round1(
          spreadSourceRows.reduce((acc, r) => acc + (r.spreadPct ?? 0), 0) /
            spreadSourceRows.length
        )
      : 0;

  return {
    object: "gpu_arbitrage_spread_radar",
    readOnly: true,
    durationHours: safeHours,
    cryptoOnly,
    holderTierId,
    connectedCloudsWithStock: activeProviders.size,
    chainId: SOLANA_CHAIN_ID,
    network: "Solana Mainnet",
    escrowContract: VEYOPH_COMPUTE_ESCROW_ADDRESS,
    splExtraFeeRebateBps: SPL_SETTLEMENT_REBATE_BPS,
    updatedAt: params.updatedAt ?? new Date().toISOString(),
    summary: {
      activeTiers: activeRows.length,
      multiCloudTiers: multiCloudRows.length,
      maxSpreadPct,
      maxSpreadTierId,
      maxSpreadTierLabel,
      avgSpreadPct,
    },
    rows,
  };
}
