import { beforeEach, describe, expect, it } from "vitest";
import { calculateGpuBenchmarks, parseBenchmarkSearchParams } from "@/lib/benchmarks/engine";
import { calculateComputeCost } from "@/lib/calculator";
import { setRepositoryForTesting } from "@/lib/db/repository";
import { buildCrossCloudSpreadRadar } from "@/lib/market/arbitrage";
import { compareGpuOffers } from "@/lib/market/compare";
import { filterAndSortOffers } from "@/lib/providers/market-service";
import { normalizeGpuModelName } from "@/lib/providers/normalize";
import type { NormalizedGpuOffer } from "@/lib/providers/types";
import {
  parseSizerSearchParams,
  sizeAndMatchLiveOffers,
} from "@/lib/sizing/llm-sizer";
import { SOLANA_MAINNET_CHAIN_ID } from "@/lib/solana";
import { InMemoryTestRepository } from "./helpers/memory-repository";

function makeOffer(
  id: string,
  provider: NormalizedGpuOffer["provider"],
  gpuModel: string,
  vramGb: number,
  pricePerGpu: number,
  gpuCount = 1
): NormalizedGpuOffer {
  return {
    id,
    provider,
    provider_offer_id: id,
    gpu_model: gpuModel,
    gpu_raw_name: gpuModel,
    manufacturer: "NVIDIA",
    gpu_count: gpuCount,
    vram_per_gpu_gb: vramGb,
    total_vram_gb: vramGb * gpuCount,
    hourly_price_usd: pricePerGpu * gpuCount,
    price_per_gpu_usd: pricePerGpu,
    currency: "USD",
    product_category: "dedicated_instance",
    price_precision: "confirmed_offer",
    region: "US-East",
    country_code: "US",
    availability_status: "available",
    reliability_score: 0.995,
    cpu_cores: 32,
    system_ram_gb: 256,
    disk_space_gb: 500,
    cuda_version: "12.6",
    storage_cost_per_gb_month_usd: 0.12,
    storage_hourly_usd: null,
    egress_cost_per_gb_usd: 0.01,
    ingress_cost_per_gb_usd: 0,
    source_url: "https://veyoph.fun/market",
    fetched_at: new Date().toISOString(),
    is_stale: false,
  };
}

describe("16-Cloud Market Engine, Arbitrage Radar, VRAM Sizer & Roofline Benchmarks", () => {
  let repo: InMemoryTestRepository;
  let sampleOffers: NormalizedGpuOffer[];

  beforeEach(() => {
    repo = new InMemoryTestRepository();
    setRepositoryForTesting(repo);
    sampleOffers = [
      makeOffer("vast:9001", "vast", "H100 SXM", 80, 1.89, 1),
      makeOffer("vultr:vbm-h100", "vultr", "H100 SXM", 80, 2.39, 1),
      makeOffer("runpod:h100", "runpod", "H100 SXM", 80, 2.69, 1),
      makeOffer("lambda:h100", "lambda", "H100 SXM", 80, 2.99, 1),
      makeOffer("vast:9002", "vast", "RTX 4090", 24, 0.36, 1),
      makeOffer("cudo:4090", "cudo", "RTX 4090", 24, 0.62, 1),
      makeOffer("vast:9003", "vast", "H200 SXM", 141, 3.15, 8),
    ];
  });

  it("normalizes GPU model names and calculates deterministic compute TCO", () => {
    expect(normalizeGpuModelName("NVIDIA H100 80GB HBM3")).toContain("H100");

    const cost = calculateComputeCost({
      gpuModel: "H100 SXM",
      gpuCount: 4,
      durationHours: 24,
      hourlyPricePerGpuUsd: 1.9,
      storageGb: 500,
      storageCostPerGbMonthUsd: 0.15,
      additionalFlatFeesUsd: 0,
      egressGb: 100,
      egressCostPerGbUsd: 0.01,
    });

    expect(cost.totalGpuHours).toBe(96);
    expect(cost.estimatedComputeCostUsd).toBeCloseTo(182.4, 2);
    expect(cost.estimatedTotalCostUsd).toBeGreaterThan(
      cost.estimatedComputeCostUsd
    );
  });

  it("computes cross-cloud arbitrage spreads on Solana Mainnet and side-by-side comparisons", () => {
    const filtered = filterAndSortOffers(sampleOffers, {
      availability: "available_only",
      sortBy: "price_per_gpu_asc",
    });
    expect(filtered[0]?.id).toBe("vast:9002");

    const spreads = buildCrossCloudSpreadRadar({
      offers: sampleOffers,
      durationHours: 24,
      cryptoOnly: false,
      updatedAt: new Date().toISOString(),
    });
    expect(spreads.chainId).toBe(SOLANA_MAINNET_CHAIN_ID);
    expect(spreads.rows.length).toBeGreaterThan(0);

    const matrix = compareGpuOffers({
      offers: sampleOffers.slice(0, 3),
      durationHours: 24,
      holderTierId: "open",
    });
    expect(matrix.columns).toHaveLength(3);
    expect(matrix.usdcFeeBps).toBe(100);
    expect(matrix.columns[0]!.splDurationTotalUsd).toBeLessThanOrEqual(
      matrix.columns[0]!.usdcDurationTotalUsd
    );
  });

  it("sizes LLM VRAM deterministically and ranks roofline GPU benchmarks", () => {
    const sizerInput = parseSizerSearchParams({
      model: "llama-3.3-70b",
      quant: "fp8",
      ctx: "32768",
      hours: "24",
    });
    const sized = sizeAndMatchLiveOffers({
      input: sizerInput,
      offers: sampleOffers,
      holderTierId: "open",
      limit: 10,
    });

    expect(sized.breakdown.totalRequiredVramGb).toBeGreaterThan(60);
    expect(sized.usdcFeeBps).toBe(100);
    expect(sized.matches.length).toBeGreaterThan(0);
    expect(sized.matches[0]!.usdcTotalUsd).toBeGreaterThan(0);

    const benchInput = parseBenchmarkSearchParams({
      model: "llama-3.3-70b",
      quant: "fp8",
      batch: "8",
      ctx: "8192",
    });
    const bench = calculateGpuBenchmarks({
      input: benchInput,
      offers: sampleOffers,
      holderTierId: "open",
    });
    expect(bench.rows.length).toBeGreaterThan(0);
    expect(bench.rows[0]!.usdcEffectiveHourlyUsd).toBeGreaterThan(0);
    expect(bench.rows[0]!.splEffectiveHourlyUsd).toBeLessThanOrEqual(
      bench.rows[0]!.usdcEffectiveHourlyUsd
    );
  });

  it("records and queries genuine 15-minute GPU price history without synthetic backfill", async () => {
    const nowMs = Date.now();
    const b1Ms = Math.floor((nowMs - 30 * 60_000) / (15 * 60_000)) * (15 * 60_000);
    const b2Ms = b1Ms + 15 * 60_000;
    const t1 = new Date(b1Ms).toISOString();
    const t2 = new Date(b2Ms).toISOString();
    await repo.recordPriceHistoryBucket(t1, [
      {
        bucket_at: t1,
        gpu_model: "H100 SXM",
        vram_per_gpu_gb: 80,
        category: "all",
        min_price_per_gpu_usd: 1.89,
        median_price_per_gpu_usd: 2.39,
        max_price_per_gpu_usd: 2.99,
        offer_count: 4,
        provider_count: 4,
      },
    ]);
    await repo.recordPriceHistoryBucket(t2, [
      {
        bucket_at: t2,
        gpu_model: "H100 SXM",
        vram_per_gpu_gb: 80,
        category: "all",
        min_price_per_gpu_usd: 1.85,
        median_price_per_gpu_usd: 2.35,
        max_price_per_gpu_usd: 2.95,
        offer_count: 4,
        provider_count: 4,
      },
    ]);

    const history = await repo.queryPriceHistory({
      model: "H100 SXM",
      windowHours: 24,
      interval: "15m",
      category: "all",
    });
    expect(history.points.length).toBe(2);
    expect(history.points[0]?.min).toBe(1.89);
    expect(history.points[1]?.min).toBe(1.85);
  });
});
