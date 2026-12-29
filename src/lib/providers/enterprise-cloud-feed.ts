import { z } from "zod";
import {
  normalizeGpuModelName,
  roundUsd,
} from "@/lib/providers/normalize";
import type {
  NormalizedGpuOffer,
  ProductCategory,
  ProviderAdapterResult,
  ProviderId,
} from "@/lib/providers/types";

const ENTERPRISE_INSTANCES_BASE_URL =
  "https://api.shadeform.ai/v1/instances/types";

const EnterpriseAvailabilityItemSchema = z.object({
  region: z.string(),
  available: z.boolean(),
  display_name: z.string().optional(),
  rental_type: z.string().optional(),
});

const EnterpriseInstanceSchema = z.object({
  cloud: z.string(),
  shade_instance_type: z.string(),
  cloud_instance_type: z.string().min(1),
  hourly_price: z.number().nonnegative(),
  deployment_type: z.string().optional(),
  configuration: z.object({
    num_gpus: z.number().int().min(0),
    gpu_type: z.string().optional(),
    interconnect: z.string().optional(),
    nvlink: z.boolean().optional(),
    vram_per_gpu_in_gb: z.number().nonnegative().optional(),
    vcpus: z.number().nonnegative().optional(),
    memory_in_gb: z.number().nonnegative().optional(),
    storage_in_gb: z.number().nonnegative().optional(),
    gpu_manufacturer: z.string().optional(),
    os_options: z.array(z.string()).optional(),
  }),
  availability: z.array(EnterpriseAvailabilityItemSchema).default([]),
});

const EnterpriseFeedResponseSchema = z.object({
  instance_types: z.array(EnterpriseInstanceSchema),
});

let sharedCatalogCache: {
  expiresAtMs: number;
  promise: Promise<{ status: number; ok: boolean; body: unknown }>;
} | null = null;

async function fetchSharedEnterpriseCatalog(
  timeoutMs: number
): Promise<{ status: number; ok: boolean; body: unknown }> {
  const now = Date.now();
  if (sharedCatalogCache && sharedCatalogCache.expiresAtMs > now) {
    return sharedCatalogCache.promise;
  }

  const promise = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(ENTERPRISE_INSTANCES_BASE_URL, {
        headers: { Accept: "application/json" },
        signal: controller.signal,
        cache: "no-store",
      });
      const body: unknown = res.ok ? await res.json() : null;
      return { status: res.status, ok: res.ok, body };
    } finally {
      clearTimeout(timer);
    }
  })();

  sharedCatalogCache = {
    expiresAtMs: now + 15_000,
    promise,
  };

  promise.catch(() => {
    if (sharedCatalogCache?.promise === promise) {
      sharedCatalogCache = null;
    }
  });

  return promise;
}

function extractCudaVersion(osOptions?: string[]): string | null {
  if (!osOptions || osOptions.length === 0) return null;
  for (const opt of osOptions) {
    const match = opt.match(/cuda(\d+\.\d+)/i);
    if (match?.[1]) return match[1];
  }
  return null;
}

function extractCountryCode(displayName?: string): string | null {
  if (!displayName) return null;
  const match = displayName.match(/^([A-Z]{2}),\s*/);
  return match?.[1] ?? null;
}

function buildRawGpuLabel(
  gpuType: string,
  interconnect?: string,
  nvlink?: boolean
): string {
  const cleaned = gpuType.replace(/_/g, " ").trim();
  if (interconnect && /sxm/i.test(interconnect) && !/sxm/i.test(cleaned)) {
    return `${cleaned} SXM`;
  }
  if (interconnect && /pcie/i.test(interconnect) && /H100|A100/i.test(cleaned)) {
    return `${cleaned} PCIe`;
  }
  if (nvlink && /H100|A100/i.test(cleaned) && !/sxm/i.test(cleaned)) {
    return `${cleaned} SXM`;
  }
  return cleaned;
}

export async function fetchEnterpriseCloudFeed(params: {
  provider: ProviderId;
  cloudSlug: string;
  providerLabel: string;
  sourceUrl: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<ProviderAdapterResult> {
  const fetcher = params.fetchImpl ?? fetch;
  const fetchedAtIso = new Date().toISOString();
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    params.timeoutMs ?? 12_000
  );

  const upperCode = params.provider.toUpperCase();

  try {
    let status: number;
    let ok: boolean;
    let rawJson: unknown;

    if (params.fetchImpl) {
      const url = `${ENTERPRISE_INSTANCES_BASE_URL}?cloud=${encodeURIComponent(params.cloudSlug)}`;
      const res = await fetcher(url, {
        headers: { Accept: "application/json" },
        signal: controller.signal,
        cache: "no-store",
      });
      status = res.status;
      ok = res.ok;
      rawJson = res.ok ? await res.json() : null;
    } else {
      const shared = await fetchSharedEnterpriseCatalog(
        params.timeoutMs ?? 12_000
      );
      status = shared.status;
      ok = shared.ok;
      rawJson = shared.body;
    }

    if (status === 429) {
      return {
        provider: params.provider,
        status: "rate_limited",
        authMode: "public_endpoint",
        offers: [],
        errorCode: `${upperCode}_RATE_LIMITED`,
        errorMessage: `${params.providerLabel} feed rate limit reached.`,
        rateLimitRemaining: 0,
        rateLimitResetAt: new Date(Date.now() + 60_000).toISOString(),
      };
    }

    if (!ok) {
      return {
        provider: params.provider,
        status: "unavailable",
        authMode: "public_endpoint",
        offers: [],
        errorCode: `${upperCode}_HTTP_${status}`,
        errorMessage: `${params.providerLabel} feed returned HTTP ${status}.`,
        rateLimitRemaining: null,
        rateLimitResetAt: null,
      };
    }

    const parsed = EnterpriseFeedResponseSchema.safeParse(rawJson);
    if (!parsed.success) {
      return {
        provider: params.provider,
        status: "degraded",
        authMode: "public_endpoint",
        offers: [],
        errorCode: `${upperCode}_SCHEMA_MISMATCH`,
        errorMessage: `${params.providerLabel} feed validation failed.`,
        rateLimitRemaining: null,
        rateLimitResetAt: null,
      };
    }

    const offers: NormalizedGpuOffer[] = [];
    for (const item of parsed.data.instance_types) {
      if (item.cloud.toLowerCase() !== params.cloudSlug.toLowerCase()) continue;
      const gpuCount = item.configuration.num_gpus;
      const vramGb = item.configuration.vram_per_gpu_in_gb ?? 0;
      if (gpuCount <= 0 || vramGb <= 0 || item.hourly_price <= 0) continue;

      const rawGpuLabel = buildRawGpuLabel(
        item.configuration.gpu_type || item.shade_instance_type,
        item.configuration.interconnect,
        item.configuration.nvlink
      );
      const gpuModel = normalizeGpuModelName(rawGpuLabel);
      const hourlyPriceUsd = roundUsd(item.hourly_price / 100, 6);
      const pricePerGpuUsd = roundUsd(hourlyPriceUsd / gpuCount, 6);

      const availableRegions = item.availability.filter((a) => a.available);
      const inStock = availableRegions.length > 0;
      const primaryRegion = availableRegions[0] ?? item.availability[0];
      const regionLabel = inStock
        ? availableRegions
            .slice(0, 2)
            .map((r) => r.display_name || r.region)
            .join(" / ")
        : primaryRegion?.display_name || "Out of Capacity";

      const category: ProductCategory =
        item.deployment_type === "bare_metal" ? "bare_metal" : "cloud_vm";

      offers.push({
        id: `${params.provider}:${category}:${item.cloud_instance_type}`,
        provider: params.provider,
        provider_offer_id: item.cloud_instance_type,
        gpu_model: gpuModel,
        gpu_raw_name: `${rawGpuLabel} (${item.cloud_instance_type})`,
        manufacturer:
          item.configuration.gpu_manufacturer?.toLowerCase() === "amd" ||
          /\bMI\d{3}|AMD\b/i.test(rawGpuLabel)
            ? "AMD"
            : item.configuration.gpu_manufacturer?.toLowerCase() === "intel" ||
                /\bGAUDI\b/i.test(rawGpuLabel)
              ? "UNKNOWN"
              : "NVIDIA",
        gpu_count: gpuCount,
        vram_per_gpu_gb: Math.round(vramGb),
        total_vram_gb: Math.round(vramGb * gpuCount),
        hourly_price_usd: hourlyPriceUsd,
        price_per_gpu_usd: pricePerGpuUsd,
        currency: "USD",
        price_precision: inStock ? "confirmed_offer" : "catalog_starting",
        product_category: category,
        region: regionLabel,
        country_code: extractCountryCode(primaryRegion?.display_name),
        availability_status:
          availableRegions.length >= 3
            ? "high"
            : inStock
              ? "available"
              : "unavailable",
        reliability_score: null,
        storage_cost_per_gb_month_usd: null,
        storage_hourly_usd: null,
        egress_cost_per_gb_usd: null,
        ingress_cost_per_gb_usd: null,
        cpu_cores:
          item.configuration.vcpus && item.configuration.vcpus > 0
            ? item.configuration.vcpus
            : null,
        system_ram_gb:
          item.configuration.memory_in_gb && item.configuration.memory_in_gb > 0
            ? item.configuration.memory_in_gb
            : null,
        disk_space_gb:
          item.configuration.storage_in_gb && item.configuration.storage_in_gb > 0
            ? item.configuration.storage_in_gb
            : null,
        cuda_version: extractCudaVersion(item.configuration.os_options),
        source_url: params.sourceUrl,
        fetched_at: fetchedAtIso,
        is_stale: false,
      });
    }

    return {
      provider: params.provider,
      status: offers.length > 0 ? "healthy" : "degraded",
      authMode: "public_endpoint",
      offers,
      errorCode: offers.length > 0 ? null : `${upperCode}_EMPTY_CATALOG`,
      errorMessage:
        offers.length > 0
          ? null
          : `${params.providerLabel} returned zero active GPU instance types.`,
      rateLimitRemaining: null,
      rateLimitResetAt: null,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      provider: params.provider,
      status: "unavailable",
      authMode: "public_endpoint",
      offers: [],
      errorCode: isAbort
        ? `${upperCode}_TIMEOUT`
        : `${upperCode}_NETWORK_ERROR`,
      errorMessage: isAbort
        ? `${params.providerLabel} catalog request timed out.`
        : `Unable to reach ${params.providerLabel} catalog endpoint.`,
      rateLimitRemaining: null,
      rateLimitResetAt: null,
    };
  } finally {
    clearTimeout(timer);
  }
}
