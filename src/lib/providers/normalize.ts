import type {
  NormalizedGpuOffer,
  PriceHistoryBucketRow,
  PriceSnapshot,
  ProductCategory,
} from "@/lib/providers/types";

const STANDARD_VRAM_TIERS_GB = [
  4, 6, 8, 10, 11, 12, 16, 20, 24, 32, 40, 48, 64, 80, 94, 96, 141, 180, 192, 288,
];

const MODEL_ALIASES: Array<{ pattern: RegExp; canonical: string }> = [
  { pattern: /\bGB300\b/i, canonical: "GB300" },
  { pattern: /\bGB200\b/i, canonical: "GB200" },
  { pattern: /\bB300(?:[_\s]*\d+G(?:B)?)?\b/i, canonical: "B300" },
  { pattern: /\bB200(?:[_\s]*\d+G(?:B)?)?\b/i, canonical: "B200" },
  { pattern: /\bGH200\b/i, canonical: "GH200" },
  { pattern: /\bH200\b/i, canonical: "H200" },
  { pattern: /\bH100\b.*\b(SXM\d*|HBM3|HGX)\b/i, canonical: "H100 SXM" },
  { pattern: /\bHGX\s*H100\b/i, canonical: "H100 SXM" },
  { pattern: /\bH100\b.*\bNVL\b/i, canonical: "H100 NVL" },
  { pattern: /\bH100\b.*\bPCIe\b/i, canonical: "H100 PCIe" },
  { pattern: /\bH100\b/i, canonical: "H100" },
  { pattern: /\bA100(?:[_\s]*\d+G(?:B)?)?\b.*\bSXM/i, canonical: "A100 SXM" },
  { pattern: /\bA100(?:[_\s]*\d+G(?:B)?)?\b.*\bPCIe/i, canonical: "A100 PCIe" },
  { pattern: /\bA100(?:[_\s]*\d+G(?:B)?)?\b/i, canonical: "A100" },
  { pattern: /\bA800\b/i, canonical: "A800" },
  { pattern: /\bH800\b/i, canonical: "H800" },
  { pattern: /\bL40S\b/i, canonical: "L40S" },
  { pattern: /\bL40\b/i, canonical: "L40" },
  { pattern: /\bL4\b/i, canonical: "L4" },
  { pattern: /\bA40\b/i, canonical: "A40" },
  { pattern: /\bA30\b/i, canonical: "A30" },
  { pattern: /\bA16\b/i, canonical: "A16" },
  { pattern: /\bA10G\b/i, canonical: "A10G" },
  { pattern: /\bA10\b/i, canonical: "A10" },
  { pattern: /\bRTX[_\s]*6000[_\s]*Ada\b|\brtx6000ada\b/i, canonical: "RTX 6000 Ada" },
  { pattern: /\bRTX[_\s]*5000[_\s]*Ada\b|\brtx5000ada\b/i, canonical: "RTX 5000 Ada" },
  { pattern: /\bRTX[_\s]*4000[_\s]*Ada\b|\brtx4000ada\b/i, canonical: "RTX 4000 Ada" },
  { pattern: /\bRTX[_\s]*2000[_\s]*Ada\b|\brtx2000ada\b/i, canonical: "RTX 2000 Ada" },
  { pattern: /\bRTX[_\s]*Pro[_\s]*6000(?:[_\s]*SE)?\b|\bPro[_\s]*6000(?:[_\s]*SE)?\b|\bpro6000se\b/i, canonical: "RTX Pro 6000" },
  { pattern: /\bRTX[_\s]*A6000\b|\brtxa6000\b|\ba6000\b/i, canonical: "RTX A6000" },
  { pattern: /\bRTX[_\s]*A5000\b|\brtxa5000\b|\ba5000\b/i, canonical: "RTX A5000" },
  { pattern: /\bRTX[_\s]*A4500\b|\brtxa4500\b/i, canonical: "RTX A4500" },
  { pattern: /\bRTX[_\s]*A4000\b|\brtxa4000\b|\ba4000\b/i, canonical: "RTX A4000" },
  { pattern: /\bRTX[_\s]*5090\b|\brtx5090\b/i, canonical: "RTX 5090" },
  { pattern: /\bRTX[_\s]*5080\b|\brtx5080\b/i, canonical: "RTX 5080" },
  { pattern: /\bRTX\s*4090\s*D\b|\bRTX[_\s]*4090D\b/i, canonical: "RTX 4090D" },
  { pattern: /\bRTX[_\s]*4090\b|\brtx4090\b/i, canonical: "RTX 4090" },
  { pattern: /\bRTX[_\s]*4080\s*Super\b/i, canonical: "RTX 4080 Super" },
  { pattern: /\bRTX[_\s]*4080\b/i, canonical: "RTX 4080" },
  { pattern: /\bRTX[_\s]*4070\s*Ti\b/i, canonical: "RTX 4070 Ti" },
  { pattern: /\bRTX[_\s]*3090\s*Ti\b/i, canonical: "RTX 3090 Ti" },
  { pattern: /\bRTX[_\s]*3090\b/i, canonical: "RTX 3090" },
  { pattern: /\bRTX[_\s]*3080\s*Ti\b/i, canonical: "RTX 3080 Ti" },
  { pattern: /\bRTX[_\s]*3080\b/i, canonical: "RTX 3080" },
  { pattern: /\bMI350X?\b/i, canonical: "MI350X" },
  { pattern: /\bMI325X\b/i, canonical: "MI325X" },
  { pattern: /\bMI300X\b/i, canonical: "MI300X" },
  { pattern: /\bMI250X?\b/i, canonical: "MI250X" },
  { pattern: /\bGAUDI\s*3\b/i, canonical: "Gaudi 3" },
  { pattern: /\bGAUDI\s*2\b/i, canonical: "Gaudi 2" },
  { pattern: /\bV100\b/i, canonical: "V100" },
  { pattern: /\bT4\b/i, canonical: "T4" },
];

export function normalizeGpuModelName(rawName: string): string {
  const cleaned = rawName
    .replace(/^NVIDIA\s+(GeForce\s+)?/i, "")
    .replace(/^AMD\s+(Instinct\s+)?/i, "")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  for (const entry of MODEL_ALIASES) {
    if (entry.pattern.test(cleaned) || entry.pattern.test(rawName)) {
      return entry.canonical;
    }
  }
  return cleaned || "Unknown GPU";
}

export function normalizeVramFromMb(vramMb: number): number {
  if (!Number.isFinite(vramMb) || vramMb <= 0) {
    return 1;
  }
  const exactGb = vramMb / 1024;
  for (const tier of STANDARD_VRAM_TIERS_GB) {
    if (Math.abs(exactGb - tier) / tier <= 0.04) {
      return tier;
    }
  }
  return Math.max(1, Math.round(exactGb * 10) / 10);
}

export function roundUsd(value: number, decimals = 4): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function extractCountryCode(geolocation: string | null | undefined): string | null {
  if (!geolocation) return null;
  const parts = geolocation.split(",").map((p) => p.trim());
  const tail = parts[parts.length - 1];
  if (tail && /^[A-Z]{2}$/.test(tail)) {
    return tail;
  }
  return null;
}

export function computePriceSnapshots(
  offers: NormalizedGpuOffer[],
  observedAtIso = new Date().toISOString()
): PriceSnapshot[] {
  const groups = new Map<string, NormalizedGpuOffer[]>();

  for (const offer of offers) {
    if (offer.availability_status === "unavailable" || offer.price_per_gpu_usd <= 0) {
      continue;
    }
    const key = `${offer.provider}::${offer.gpu_model}::${offer.product_category}`;
    const bucket = groups.get(key) ?? [];
    bucket.push(offer);
    groups.set(key, bucket);
  }

  const snapshots: PriceSnapshot[] = [];
  for (const bucket of groups.values()) {
    const first = bucket[0];
    if (!first) continue;

    const sortedPrices = bucket
      .map((item) => item.price_per_gpu_usd)
      .sort((a, b) => a - b);

    const minPrice = sortedPrices[0] ?? 0;
    const mid = Math.floor(sortedPrices.length / 2);
    const medianPrice =
      sortedPrices.length % 2 === 1
        ? (sortedPrices[mid] ?? minPrice)
        : ((sortedPrices[mid - 1] ?? minPrice) + (sortedPrices[mid] ?? minPrice)) / 2;

    snapshots.push({
      observed_at: observedAtIso,
      provider: first.provider,
      gpu_model: first.gpu_model,
      product_category: first.product_category,
      vram_per_gpu_gb: first.vram_per_gpu_gb,
      min_price_per_gpu_usd: roundUsd(minPrice, 6),
      median_price_per_gpu_usd: roundUsd(medianPrice, 6),
      offer_count: bucket.length,
    });
  }

  return snapshots;
}

export function floorTo15MinuteUtc(input: string | Date = new Date()): string {
  const date = input instanceof Date ? new Date(input.getTime()) : new Date(input);
  const ms = Number.isNaN(date.getTime()) ? Date.now() : date.getTime();
  const bucketMs = Math.floor(ms / (15 * 60 * 1000)) * (15 * 60 * 1000);
  return new Date(bucketMs).toISOString();
}

export function computePriceHistoryBuckets(
  offers: NormalizedGpuOffer[],
  nowIso = new Date().toISOString()
): { bucketAt: string; rows: PriceHistoryBucketRow[] } {
  const bucketAt = floorTo15MinuteUtc(nowIso);
  const groups = new Map<
    string,
    {
      gpu_model: string;
      vram_per_gpu_gb: number;
      category: ProductCategory | "all";
      prices: number[];
      providers: Set<string>;
    }
  >();

  for (const offer of offers) {
    if (
      offer.is_stale ||
      offer.availability_status === "unavailable" ||
      !Number.isFinite(offer.price_per_gpu_usd) ||
      offer.price_per_gpu_usd <= 0 ||
      !Number.isFinite(offer.vram_per_gpu_gb) ||
      offer.vram_per_gpu_gb <= 0
    ) {
      continue;
    }

    const categories: Array<ProductCategory | "all"> = [
      "all",
      offer.product_category,
    ];

    for (const category of categories) {
      const key = `${offer.gpu_model}::${offer.vram_per_gpu_gb}::${category}`;
      let entry = groups.get(key);
      if (!entry) {
        entry = {
          gpu_model: offer.gpu_model,
          vram_per_gpu_gb: offer.vram_per_gpu_gb,
          category,
          prices: [],
          providers: new Set<string>(),
        };
        groups.set(key, entry);
      }
      entry.prices.push(offer.price_per_gpu_usd);
      entry.providers.add(offer.provider);
    }
  }

  const rows: PriceHistoryBucketRow[] = [];
  for (const entry of groups.values()) {
    const sorted = entry.prices.sort((a, b) => a - b);
    if (sorted.length === 0) continue;
    const minPrice = sorted[0] ?? 0;
    const maxPrice = sorted[sorted.length - 1] ?? minPrice;
    const mid = Math.floor(sorted.length / 2);
    const medianPrice =
      sorted.length % 2 === 1
        ? (sorted[mid] ?? minPrice)
        : ((sorted[mid - 1] ?? minPrice) + (sorted[mid] ?? minPrice)) / 2;

    rows.push({
      bucket_at: bucketAt,
      gpu_model: entry.gpu_model,
      vram_per_gpu_gb: entry.vram_per_gpu_gb,
      category: entry.category,
      min_price_per_gpu_usd: roundUsd(minPrice, 6),
      median_price_per_gpu_usd: roundUsd(medianPrice, 6),
      max_price_per_gpu_usd: roundUsd(maxPrice, 6),
      offer_count: sorted.length,
      provider_count: entry.providers.size,
    });
  }

  return { bucketAt, rows };
}
