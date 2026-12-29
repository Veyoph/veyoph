import {
  formatProviderName,
  type NormalizedGpuOffer,
} from "@/lib/providers/types";
import { VEYOPH_COMPUTE_ESCROW_ADDRESS } from "@/lib/rentals/escrow-abi";
import {
  SOLANA_CHAIN_ID,
  SOLANA_NVDAX_MINT,
  type SolanaSpotPrices,
} from "@/lib/rentals/spot-oracle";

export type NvdaIndexTierId =
  | "h100_80gb"
  | "a100"
  | "l40s_48gb"
  | "rtx_4090_24gb"
  | "rtx_3090_24gb";

export interface NvdaPurchasingPowerRow {
  tierId: NvdaIndexTierId;
  tierLabel: string;
  shortLabel: string;
  vramBadge: string;
  featuredOnBanner: boolean;
  available: boolean;
  offerId: string | null;
  provider: "vast" | "vultr" | null;
  providerLabel: string | null;
  gpuModel: string | null;
  gpuCount: number | null;
  vramPerGpuGb: number | null;
  region: string | null;
  floorHourlyUsd: number | null;
  nodeHourlyUsd: number | null;
  hoursPerNvda: number | null;
  daysPerNvda: number | null;
  offer: NormalizedGpuOffer | null;
}

export interface NvdaPurchasingPowerIndex {
  object: "nvda_purchasing_power_index";
  nvdaUsd: number | null;
  nvdaSource: NonNullable<SolanaSpotPrices["nvdaSource"]>;
  symbol: "NVDAx";
  contract: string;
  contractLowercase: string;
  chainId: number;
  network: "Solana Mainnet";
  escrowContract: string;
  extraFeeRebateBps: 0;
  splExtraFeeRebateBps: 15;
  tokenomicsNote: string;
  updatedAt: string;
  rows: NvdaPurchasingPowerRow[];
}

export const NVDA_TOKENOMICS_NOTE =
  "Settle dedicated SSH GPUs in NVDAx, USDC, or SOL on Solana Mainnet · Verified Anchor escrow protection";

interface TierDefinition {
  tierId: NvdaIndexTierId;
  tierLabel: string;
  shortLabel: string;
  vramBadge: string;
  featuredOnBanner: boolean;
  matchesOffer: (offer: NormalizedGpuOffer) => boolean;
}

const NVDA_INDEX_TIERS: readonly TierDefinition[] = [
  {
    tierId: "h100_80gb",
    tierLabel: "Nvidia H100 80GB",
    shortLabel: "H100 80GB",
    vramBadge: "80 GB HBM3",
    featuredOnBanner: true,
    matchesOffer: (o) =>
      /\bh100\b/i.test(o.gpu_model) && o.vram_per_gpu_gb >= 76,
  },
  {
    tierId: "a100",
    tierLabel: "Nvidia A100",
    shortLabel: "A100",
    vramBadge: "40/80 GB HBM2e",
    featuredOnBanner: false,
    matchesOffer: (o) => /\ba100\b/i.test(o.gpu_model),
  },
  {
    tierId: "l40s_48gb",
    tierLabel: "Nvidia L40S 48GB",
    shortLabel: "L40S 48GB",
    vramBadge: "48 GB GDDR6",
    featuredOnBanner: true,
    matchesOffer: (o) =>
      /\bl40s\b/i.test(o.gpu_model) && o.vram_per_gpu_gb >= 44,
  },
  {
    tierId: "rtx_4090_24gb",
    tierLabel: "Nvidia RTX 4090 24GB",
    shortLabel: "RTX 4090 24GB",
    vramBadge: "24 GB GDDR6X",
    featuredOnBanner: true,
    matchesOffer: (o) =>
      /\brtx\s*4090d?\b/i.test(o.gpu_model) && o.vram_per_gpu_gb >= 22,
  },
  {
    tierId: "rtx_3090_24gb",
    tierLabel: "Nvidia RTX 3090 24GB",
    shortLabel: "RTX 3090 24GB",
    vramBadge: "24 GB GDDR6X",
    featuredOnBanner: true,
    matchesOffer: (o) =>
      /\brtx\s*3090(?:\s*ti)?\b/i.test(o.gpu_model) && o.vram_per_gpu_gb >= 22,
  },
];

function isDirectBootableOffer(
  offer: NormalizedGpuOffer
): offer is NormalizedGpuOffer & { provider: "vast" | "vultr" } {
  return (
    (offer.provider === "vast" || offer.provider === "vultr") &&
    offer.availability_status !== "unavailable" &&
    Number.isFinite(offer.hourly_price_usd) &&
    offer.hourly_price_usd > 0 &&
    Number.isFinite(offer.price_per_gpu_usd) &&
    offer.price_per_gpu_usd > 0
  );
}

export function buildNvdaPurchasingPowerIndex(params: {
  nvdaUsd: number | null;
  nvdaSource?: SolanaSpotPrices["nvdaSource"];
  offers: NormalizedGpuOffer[];
  updatedAt?: string;
}): NvdaPurchasingPowerIndex {
  const validNvdaUsd =
    typeof params.nvdaUsd === "number" &&
    Number.isFinite(params.nvdaUsd) &&
    params.nvdaUsd > 0
      ? Math.round(params.nvdaUsd * 10000) / 10000
      : null;

  const directOffers = params.offers.filter(isDirectBootableOffer);

  const rows: NvdaPurchasingPowerRow[] = NVDA_INDEX_TIERS.map((tier) => {
    const candidates = directOffers.filter((o) => tier.matchesOffer(o));
    if (candidates.length === 0) {
      return {
        tierId: tier.tierId,
        tierLabel: tier.tierLabel,
        shortLabel: tier.shortLabel,
        vramBadge: tier.vramBadge,
        featuredOnBanner: tier.featuredOnBanner,
        available: false,
        offerId: null,
        provider: null,
        providerLabel: null,
        gpuModel: null,
        gpuCount: null,
        vramPerGpuGb: null,
        region: null,
        floorHourlyUsd: null,
        nodeHourlyUsd: null,
        hoursPerNvda: null,
        daysPerNvda: null,
        offer: null,
      };
    }

    const singleGpuOffers = candidates
      .filter((o) => o.gpu_count === 1)
      .sort((a, b) => a.hourly_price_usd - b.hourly_price_usd);

    const bestOffer =
      singleGpuOffers[0] ??
      [...candidates].sort(
        (a, b) => a.price_per_gpu_usd - b.price_per_gpu_usd
      )[0]!;

    const floorHourlyUsd =
      Math.round(
        (bestOffer.gpu_count === 1
          ? bestOffer.hourly_price_usd
          : bestOffer.price_per_gpu_usd) * 10000
      ) / 10000;

    const hoursPerNvda =
      validNvdaUsd !== null && floorHourlyUsd > 0
        ? Math.round((validNvdaUsd / floorHourlyUsd) * 100) / 100
        : null;

    const daysPerNvda =
      hoursPerNvda !== null
        ? Math.round((hoursPerNvda / 24) * 10) / 10
        : null;

    return {
      tierId: tier.tierId,
      tierLabel: tier.tierLabel,
      shortLabel: tier.shortLabel,
      vramBadge: tier.vramBadge,
      featuredOnBanner: tier.featuredOnBanner,
      available: true,
      offerId: bestOffer.id,
      provider: bestOffer.provider,
      providerLabel: formatProviderName(bestOffer.provider),
      gpuModel: bestOffer.gpu_model,
      gpuCount: bestOffer.gpu_count,
      vramPerGpuGb: bestOffer.vram_per_gpu_gb,
      region: bestOffer.region,
      floorHourlyUsd,
      nodeHourlyUsd: Math.round(bestOffer.hourly_price_usd * 10000) / 10000,
      hoursPerNvda,
      daysPerNvda,
      offer: bestOffer,
    };
  });

  return {
    object: "nvda_purchasing_power_index",
    nvdaUsd: validNvdaUsd,
    nvdaSource: params.nvdaSource ?? (validNvdaUsd ? "geckoterminal" : "unavailable"),
    symbol: "NVDAx",
    contract: SOLANA_NVDAX_MINT,
    contractLowercase: SOLANA_NVDAX_MINT,
    chainId: SOLANA_CHAIN_ID,
    network: "Solana Mainnet",
    escrowContract: VEYOPH_COMPUTE_ESCROW_ADDRESS,
    extraFeeRebateBps: 0,
    splExtraFeeRebateBps: 15,
    tokenomicsNote: NVDA_TOKENOMICS_NOTE,
    updatedAt: params.updatedAt ?? new Date().toISOString(),
    rows,
  };
}
