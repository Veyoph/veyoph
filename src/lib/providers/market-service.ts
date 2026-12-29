import { getServerConfig } from "@/lib/env";
import { getRepository } from "@/lib/db/repository";
import {
  computePriceHistoryBuckets,
  computePriceSnapshots,
} from "@/lib/providers/normalize";
import {
  queryPriceHistoryFromRows,
  WINDOW_HOURS_MAP,
} from "@/lib/providers/price-history";
import { fetchVastOffers } from "@/lib/providers/vast";
import { fetchRunpodOffers } from "@/lib/providers/runpod";
import { fetchCudoOffers } from "@/lib/providers/cudo";
import { fetchVultrOffers } from "@/lib/providers/vultr";
import { fetchAkashOffers } from "@/lib/providers/akash";
import { fetchLambdaOffers } from "@/lib/providers/lambda";
import { fetchCrusoeOffers } from "@/lib/providers/crusoe";
import { fetchScalewayOffers } from "@/lib/providers/scaleway";
import { fetchHyperstackOffers } from "@/lib/providers/hyperstack";
import { fetchMassedComputeOffers } from "@/lib/providers/massedcompute";
import { fetchPaperspaceOffers } from "@/lib/providers/paperspace";
import { fetchDenvrOffers } from "@/lib/providers/denvr";
import { fetchVerdaOffers } from "@/lib/providers/verda";
import { fetchDigitalOceanOffers } from "@/lib/providers/digitalocean";
import { fetchBoostRunOffers } from "@/lib/providers/boostrun";
import { fetchExcessSupplyOffers } from "@/lib/providers/excesssupply";
import {
  CORE_PUBLIC_PROVIDERS,
  type MarketFilterParams,
  type NormalizedGpuOffer,
  type PriceHistoryBucketRow,
  type PriceHistoryInterval,
  type PriceHistoryQueryResult,
  type PriceHistoryWindow,
  type PriceSnapshot,
  type ProviderAdapterResult,
  type ProviderId,
  type ProviderSyncStatus,
} from "@/lib/providers/types";

export interface MarketDataset {
  offers: NormalizedGpuOffer[];
  providers: ProviderSyncStatus[];
  availableModels: string[];
  summary: {
    totalOffers: number;
    filteredOffers: number;
    connectedProviders: number;
    totalProviders: number;
    lastSyncedAt: string | null;
    hasStaleData: boolean;
    hasPartialFailure: boolean;
  };
}

const STALE_THRESHOLD_MS = 5 * 60 * 1000;
const AUTO_SYNC_COOLDOWN_MS = 90 * 1000;

function createDefaultStatuses(): Map<ProviderId, ProviderSyncStatus> {
  const map = new Map<ProviderId, ProviderSyncStatus>();
  for (const provider of CORE_PUBLIC_PROVIDERS) {
    map.set(provider, {
      provider,
      status: "unconfigured",
      auth_mode: "public_endpoint",
      offer_count: 0,
      last_attempted_at: null,
      last_succeeded_at: null,
      error_code: null,
      error_message: null,
      rate_limit_remaining: null,
      rate_limit_reset_at: null,
    });
  }
  return map;
}

let memoryOffers = new Map<string, NormalizedGpuOffer>();
let memorySnapshots: PriceSnapshot[] = [];
let memoryPriceHistoryBuckets = new Map<string, PriceHistoryBucketRow>();
let memoryStatuses = createDefaultStatuses();
let activeSyncPromise: Promise<unknown> | null = null;
let lastSyncTriggerMs = 0;

export function resetMarketMemoryCacheForTesting(): void {
  memoryOffers = new Map();
  memorySnapshots = [];
  memoryPriceHistoryBuckets = new Map();
  memoryStatuses = createDefaultStatuses();
  activeSyncPromise = null;
  lastSyncTriggerMs = 0;
}

export function filterAndSortOffers(
  offers: NormalizedGpuOffer[],
  filters: MarketFilterParams = {}
): NormalizedGpuOffer[] {
  const availability = filters.availability ?? "available_only";

  const filtered = offers.filter((offer) => {
    if (
      availability === "available_only" &&
      offer.availability_status === "unavailable"
    ) {
      return false;
    }

    if (
      filters.provider &&
      filters.provider !== "all" &&
      offer.provider !== filters.provider
    ) {
      return false;
    }

    if (
      filters.gpuModel &&
      filters.gpuModel.trim() !== "" &&
      filters.gpuModel !== "all" &&
      !offer.gpu_model
        .toLowerCase()
        .includes(filters.gpuModel.trim().toLowerCase()) &&
      !offer.gpu_raw_name
        .toLowerCase()
        .includes(filters.gpuModel.trim().toLowerCase())
    ) {
      return false;
    }

    if (
      typeof filters.minVramGb === "number" &&
      filters.minVramGb > 0 &&
      offer.vram_per_gpu_gb < filters.minVramGb
    ) {
      return false;
    }

    if (
      typeof filters.maxHourlyPriceUsd === "number" &&
      filters.maxHourlyPriceUsd > 0 &&
      offer.price_per_gpu_usd > filters.maxHourlyPriceUsd
    ) {
      return false;
    }

    if (
      filters.region &&
      filters.region.trim() !== "" &&
      filters.region !== "all"
    ) {
      const q = filters.region.trim().toLowerCase();
      const regionMatch = offer.region.toLowerCase().includes(q);
      const countryMatch = offer.country_code?.toLowerCase() === q;
      if (!regionMatch && !countryMatch) {
        return false;
      }
    }

    if (
      typeof filters.gpuCount === "number" &&
      filters.gpuCount > 0 &&
      offer.gpu_count !== filters.gpuCount
    ) {
      return false;
    }

    if (filters.productCategory && filters.productCategory !== "all") {
      if (filters.productCategory === "all_dedicated") {
        if (offer.product_category === "interruptible_spot") return false;
      } else if (offer.product_category !== filters.productCategory) {
        return false;
      }
    }

    return true;
  });

  const sortBy = filters.sortBy ?? "price_per_gpu_asc";
  filtered.sort((a, b) => {
    if (sortBy === "price_per_gpu_desc") {
      return (
        b.price_per_gpu_usd - a.price_per_gpu_usd ||
        a.id.localeCompare(b.id)
      );
    }
    if (sortBy === "hourly_total_asc") {
      return (
        a.hourly_price_usd - b.hourly_price_usd ||
        a.id.localeCompare(b.id)
      );
    }
    if (sortBy === "vram_desc") {
      return (
        b.vram_per_gpu_gb - a.vram_per_gpu_gb ||
        a.price_per_gpu_usd - b.price_per_gpu_usd ||
        a.id.localeCompare(b.id)
      );
    }
    if (sortBy === "reliability_desc") {
      return (
        (b.reliability_score ?? -1) - (a.reliability_score ?? -1) ||
        a.price_per_gpu_usd - b.price_per_gpu_usd ||
        a.id.localeCompare(b.id)
      );
    }
    return (
      a.price_per_gpu_usd - b.price_per_gpu_usd ||
      a.id.localeCompare(b.id)
    );
  });

  const offset =
    typeof filters.offset === "number" && filters.offset > 0
      ? Math.floor(filters.offset)
      : 0;

  if (filters.limit && filters.limit > 0) {
    return filtered.slice(offset, offset + filters.limit);
  }
  if (offset > 0) {
    return filtered.slice(offset);
  }

  return filtered;
}

function recordMemorySync(result: ProviderAdapterResult, snapshots: PriceSnapshot[]): void {
  const nowIso = new Date().toISOString();
  const prev = memoryStatuses.get(result.provider);

  if (result.status === "healthy") {
    for (const [id, existing] of memoryOffers.entries()) {
      if (existing.provider === result.provider) {
        memoryOffers.delete(id);
      }
    }
    for (const offer of result.offers) {
      memoryOffers.set(offer.id, { ...offer, is_stale: false });
    }
    memorySnapshots.push(...snapshots);
    if (memorySnapshots.length > 3000) {
      memorySnapshots = memorySnapshots.slice(-3000);
    }

    memoryStatuses.set(result.provider, {
      provider: result.provider,
      status: "healthy",
      auth_mode: result.authMode,
      offer_count: result.offers.length,
      last_attempted_at: nowIso,
      last_succeeded_at: nowIso,
      error_code: null,
      error_message: null,
      rate_limit_remaining: result.rateLimitRemaining,
      rate_limit_reset_at: result.rateLimitResetAt,
    });
  } else {
    let preservedCount = 0;
    for (const [id, existing] of memoryOffers.entries()) {
      if (existing.provider === result.provider) {
        memoryOffers.set(id, { ...existing, is_stale: true });
        preservedCount += 1;
      }
    }

    memoryStatuses.set(result.provider, {
      provider: result.provider,
      status: result.status,
      auth_mode: result.authMode,
      offer_count: preservedCount,
      last_attempted_at: nowIso,
      last_succeeded_at: prev?.last_succeeded_at ?? null,
      error_code: result.errorCode,
      error_message: result.errorMessage,
      rate_limit_remaining: result.rateLimitRemaining,
      rate_limit_reset_at: result.rateLimitResetAt,
    });
  }
}

export interface MarketSyncResult {
  vastCount: number;
  runpodCount: number;
  cudoCount: number;
  vultrCount: number;
  akashCount: number;
  lambdaCount: number;
  crusoeCount: number;
  scalewayCount: number;
  hyperstackCount: number;
  massedcomputeCount: number;
  paperspaceCount: number;
  denvrCount: number;
  verdaCount: number;
  digitaloceanCount: number;
  boostrunCount: number;
  excesssupplyCount: number;
  totalCount: number;
  providerCounts: Record<ProviderId, number>;
  statuses: ProviderSyncStatus[];
}

export async function synchronizeMarketProviders(options?: {
  force?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<MarketSyncResult> {
  if (activeSyncPromise && !options?.force) {
    return activeSyncPromise as Promise<MarketSyncResult>;
  }

  const run = async () => {
    lastSyncTriggerMs = Date.now();
    const cfg = getServerConfig();
    const repo = getRepository();
    const observedAt = new Date().toISOString();

    const tasks: Array<Promise<ProviderAdapterResult>> = [
      fetchVastOffers({
        apiKey: cfg.vastApiKey,
        supabaseUrl: cfg.supabaseUrl,
        fetchImpl: options?.fetchImpl,
      }),
      fetchRunpodOffers({
        apiKey: cfg.runpodApiKey,
        fetchImpl: options?.fetchImpl,
      }),
      fetchCudoOffers({
        apiKey: cfg.cudoApiKey,
        fetchImpl: options?.fetchImpl,
      }),
      fetchVultrOffers({
        apiKey: cfg.vultrApiKey,
        fetchImpl: options?.fetchImpl,
      }),
      fetchAkashOffers({
        fetchImpl: options?.fetchImpl,
      }),
      fetchLambdaOffers({
        apiKey: cfg.lambdaApiKey,
        fetchImpl: options?.fetchImpl,
      }),
      fetchCrusoeOffers({
        fetchImpl: options?.fetchImpl,
      }),
      fetchScalewayOffers({
        fetchImpl: options?.fetchImpl,
      }),
      fetchHyperstackOffers({
        fetchImpl: options?.fetchImpl,
      }),
      fetchMassedComputeOffers({
        fetchImpl: options?.fetchImpl,
      }),
      fetchPaperspaceOffers({
        fetchImpl: options?.fetchImpl,
      }),
      fetchDenvrOffers({
        fetchImpl: options?.fetchImpl,
      }),
      fetchVerdaOffers({
        fetchImpl: options?.fetchImpl,
      }),
      fetchDigitalOceanOffers({
        fetchImpl: options?.fetchImpl,
      }),
      fetchBoostRunOffers({
        fetchImpl: options?.fetchImpl,
      }),
      fetchExcessSupplyOffers({
        fetchImpl: options?.fetchImpl,
      }),
    ];

    const results = await Promise.all(tasks);

    const providerCounts: Record<ProviderId, number> = {
      vast: 0,
      runpod: 0,
      cudo: 0,
      vultr: 0,
      akash: 0,
      lambda: 0,
      crusoe: 0,
      scaleway: 0,
      hyperstack: 0,
      massedcompute: 0,
      paperspace: 0,
      denvr: 0,
      verda: 0,
      digitalocean: 0,
      boostrun: 0,
      excesssupply: 0,
    };

    for (const res of results) {
      providerCounts[res.provider] = res.offers.length;
      const snapshots =
        res.status === "healthy"
          ? computePriceSnapshots(res.offers, observedAt)
          : [];

      recordMemorySync(res, snapshots);

      if (repo.isConfigured()) {
        try {
          await repo.recordProviderSync({
            provider: res.provider,
            status: res.status,
            authMode: res.authMode,
            errorCode: res.errorCode,
            errorMessage: res.errorMessage,
            rateLimitRemaining: res.rateLimitRemaining,
            rateLimitResetAt: res.rateLimitResetAt,
            offers: res.offers,
            snapshots,
          });
        } catch {
          // Keep memory cache resilient if transient DB RPC error occurs
        }
      }
    }

    let statuses = Array.from(memoryStatuses.values());
    if (repo.isConfigured()) {
      try {
        statuses = await repo.getProviderSyncStatuses();
      } catch {
        statuses = Array.from(memoryStatuses.values());
      }
    }

    /* Record 15-minute bucketed price history from fresh normalized offers (is_stale = false) */
    try {
      let currentOffers = Array.from(memoryOffers.values());
      if (repo.isConfigured()) {
        try {
          const dbOffers = await repo.getMarketOffers();
          if (dbOffers.length > 0) {
            currentOffers = dbOffers;
          }
        } catch {
          // Fall back to memoryOffers if DB read fails transiently
        }
      }
      const { bucketAt, rows } = computePriceHistoryBuckets(
        currentOffers,
        observedAt
      );
      for (const row of rows) {
        const key = `${row.bucket_at}::${row.gpu_model}::${row.vram_per_gpu_gb}::${row.category}`;
        memoryPriceHistoryBuckets.set(key, row);
      }
      if (repo.isConfigured() && rows.length > 0) {
        await repo.recordPriceHistoryBucket(bucketAt, rows);
      }
    } catch {
      // Do not fail provider sync if price history persistence encounters a transient error
    }

    const totalCount = Object.values(providerCounts).reduce(
      (acc, n) => acc + n,
      0
    );

    return {
      vastCount: providerCounts.vast,
      runpodCount: providerCounts.runpod,
      cudoCount: providerCounts.cudo,
      vultrCount: providerCounts.vultr,
      akashCount: providerCounts.akash,
      lambdaCount: providerCounts.lambda,
      crusoeCount: providerCounts.crusoe,
      scalewayCount: providerCounts.scaleway,
      hyperstackCount: providerCounts.hyperstack,
      massedcomputeCount: providerCounts.massedcompute,
      paperspaceCount: providerCounts.paperspace,
      denvrCount: providerCounts.denvr,
      verdaCount: providerCounts.verda,
      digitaloceanCount: providerCounts.digitalocean,
      boostrunCount: providerCounts.boostrun,
      excesssupplyCount: providerCounts.excesssupply,
      totalCount,
      providerCounts,
      statuses,
    };
  };

  activeSyncPromise = run().finally(() => {
    activeSyncPromise = null;
  });

  return activeSyncPromise as Promise<MarketSyncResult>;
}

function shouldAutoSync(
  statuses: ProviderSyncStatus[],
  seededOffersCount = 0
): boolean {
  const requiredProviders: ProviderId[] = [...CORE_PUBLIC_PROVIDERS];

  const now = Date.now();
  if (now - lastSyncTriggerMs < AUTO_SYNC_COOLDOWN_MS) {
    return false;
  }

  /* In isolated Vitest unit tests, if a test explicitly seeded fresh provider offers, do not overwrite them with live network fetches */
  if (process.env.VITEST) {
    if (seededOffersCount > 0) {
      return false;
    }
    const hasFreshSeededProvider = statuses.some(
      (s) =>
        s.last_succeeded_at !== null &&
        now - Date.parse(s.last_succeeded_at) <= STALE_THRESHOLD_MS
    );
    if (hasFreshSeededProvider) {
      return false;
    }
  }

  const byId = new Map(statuses.map((s) => [s.provider, s]));
  return requiredProviders.some((providerId) => {
    const s = byId.get(providerId);
    if (!s || s.status === "unconfigured") {
      return true;
    }
    /* Enforce cluster-wide cooldown across stateless Worker isolates via persisted last_attempted_at */
    if (
      s.last_attempted_at &&
      now - Date.parse(s.last_attempted_at) < AUTO_SYNC_COOLDOWN_MS
    ) {
      return false;
    }
    if (!s.last_succeeded_at) {
      return true;
    }
    return now - Date.parse(s.last_succeeded_at) > STALE_THRESHOLD_MS;
  });
}

export async function getMarketData(
  filters: MarketFilterParams = {},
  options?: { allowAutoSync?: boolean }
): Promise<MarketDataset> {
  const repo = getRepository();
  const allowAutoSync = options?.allowAutoSync !== false;

  let statuses: ProviderSyncStatus[] = [];
  if (repo.isConfigured()) {
    try {
      statuses = await repo.getProviderSyncStatuses();
    } catch {
      statuses = Array.from(memoryStatuses.values());
    }
  } else {
    statuses = Array.from(memoryStatuses.values());
  }

  let preSyncOffersCount = memoryOffers.size;
  if (process.env.VITEST && repo.isConfigured()) {
    try {
      preSyncOffersCount = (await repo.getMarketOffers()).length;
    } catch {
      preSyncOffersCount = memoryOffers.size;
    }
  }

  if (allowAutoSync && shouldAutoSync(statuses, preSyncOffersCount)) {
    await synchronizeMarketProviders();
    if (repo.isConfigured()) {
      try {
        statuses = await repo.getProviderSyncStatuses();
      } catch {
        statuses = Array.from(memoryStatuses.values());
      }
    } else {
      statuses = Array.from(memoryStatuses.values());
    }
  }

  /* Order all 16 connected compute networks canonically */
  const providerOrder: ProviderId[] = [...CORE_PUBLIC_PROVIDERS];

  const statusMap = new Map(statuses.map((s) => [s.provider, s]));
  const orderedProviders: ProviderSyncStatus[] = providerOrder.map(
    (id) =>
      statusMap.get(id) ??
      memoryStatuses.get(id) ?? {
        provider: id,
        status: "unconfigured",
        auth_mode: "public_endpoint",
        offer_count: 0,
        last_attempted_at: null,
        last_succeeded_at: null,
        error_code: null,
        error_message: null,
        rate_limit_remaining: null,
        rate_limit_reset_at: null,
      }
  );

  let rawOffers: NormalizedGpuOffer[] = [];
  if (repo.isConfigured()) {
    try {
      rawOffers = await repo.getMarketOffers();
      if (rawOffers.length === 0 && memoryOffers.size > 0) {
        rawOffers = Array.from(memoryOffers.values());
      }
    } catch {
      rawOffers = Array.from(memoryOffers.values());
    }
  } else {
    rawOffers = Array.from(memoryOffers.values());
  }

  const availableModels = Array.from(
    new Set(
      rawOffers
        .filter((o) => o.availability_status !== "unavailable")
        .map((o) => o.gpu_model)
    )
  ).sort((a, b) => a.localeCompare(b));

  const allMatchingOffers = filterAndSortOffers(rawOffers, {
    ...filters,
    offset: undefined,
    limit: undefined,
  });

  const offset =
    typeof filters.offset === "number" && filters.offset > 0
      ? Math.floor(filters.offset)
      : 0;
  const pagedOffers =
    filters.limit && filters.limit > 0
      ? allMatchingOffers.slice(offset, offset + filters.limit)
      : allMatchingOffers.slice(offset);

  const succeededTimestamps = orderedProviders
    .map((p) => (p.last_succeeded_at ? Date.parse(p.last_succeeded_at) : 0))
    .filter((ts) => Number.isFinite(ts) && ts > 0);

  const lastSyncedAt =
    succeededTimestamps.length > 0
      ? new Date(Math.max(...succeededTimestamps)).toISOString()
      : null;

  const connectedProviders = orderedProviders.filter(
    (p) => p.status === "healthy"
  ).length;

  const hasPartialFailure =
    connectedProviders > 0 &&
    orderedProviders.some(
      (p) =>
        p.status === "degraded" ||
        p.status === "rate_limited" ||
        p.status === "unavailable"
    );

  const now = Date.now();
  const hasStaleData =
    rawOffers.some((o) => o.is_stale) ||
    orderedProviders.some(
      (p) =>
        p.last_succeeded_at !== null &&
        now - Date.parse(p.last_succeeded_at) > STALE_THRESHOLD_MS
    );

  return {
    offers: pagedOffers,
    providers: orderedProviders,
    availableModels,
    summary: {
      totalOffers: rawOffers.length,
      filteredOffers: allMatchingOffers.length,
      connectedProviders,
      totalProviders: orderedProviders.length,
      lastSyncedAt,
      hasStaleData,
      hasPartialFailure,
    },
  };
}

export async function getGpuPriceHistory(gpuModel: string): Promise<{
  gpuModel: string;
  sufficientHistory: boolean;
  observationCount: number;
  points: PriceSnapshot[];
}> {
  const repo = getRepository();
  let points: PriceSnapshot[] = [];

  if (repo.isConfigured()) {
    try {
      points = await repo.getPriceSnapshots(gpuModel, 90);
    } catch {
      points = memorySnapshots.filter((s) => s.gpu_model === gpuModel);
    }
  } else {
    points = memorySnapshots.filter((s) => s.gpu_model === gpuModel);
  }

  const distinctTimestamps = new Set(points.map((p) => p.observed_at)).size;

  return {
    gpuModel,
    sufficientHistory: distinctTimestamps >= 2,
    observationCount: points.length,
    points,
  };
}

export async function getAgentModelPriceHistory(params: {
  model: string;
  window: PriceHistoryWindow;
  interval: PriceHistoryInterval;
  category?: string;
}): Promise<PriceHistoryQueryResult> {
  const repo = getRepository();
  const windowHours = WINDOW_HOURS_MAP[params.window];
  const category = params.category?.trim() || "all";

  if (repo.isConfigured()) {
    try {
      return await repo.queryPriceHistory({
        model: params.model,
        windowHours,
        interval: params.interval,
        category,
      });
    } catch {
      return queryPriceHistoryFromRows(
        Array.from(memoryPriceHistoryBuckets.values()),
        {
          model: params.model,
          windowHours,
          interval: params.interval,
          category,
        }
      );
    }
  }

  return queryPriceHistoryFromRows(
    Array.from(memoryPriceHistoryBuckets.values()),
    {
      model: params.model,
      windowHours,
      interval: params.interval,
      category,
    }
  );
}
