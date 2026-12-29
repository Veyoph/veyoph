import { z } from "zod";
import { fetchEnterpriseCloudFeed } from "@/lib/providers/enterprise-cloud-feed";
import { normalizeGpuModelName, roundUsd } from "@/lib/providers/normalize";
import type {
  NormalizedGpuOffer,
  ProviderAdapterResult,
} from "@/lib/providers/types";

const LAMBDA_INSTANCE_TYPES_URL =
  "https://cloud.lambda.com/api/v1/instance-types";

const LambdaInstanceEntrySchema = z.object({
  instance_type: z.object({
    name: z.string().min(1),
    description: z.string().optional(),
    gpu_description: z.string().optional(),
    price_cents_per_hour: z.number().nonnegative(),
    specs: z.object({
      vcpus: z.number().nonnegative(),
      memory_gib: z.number().nonnegative(),
      storage_gib: z.number().nonnegative(),
      gpus: z.number().int().min(0),
    }),
  }),
  regions_with_capacity_available: z
    .array(
      z.object({
        name: z.string(),
        description: z.string().optional(),
      })
    )
    .default([]),
});

const LambdaResponseSchema = z.object({
  data: z.record(z.string(), LambdaInstanceEntrySchema),
});

function extractVramFromDescription(desc: string): number {
  const match = desc.match(/(\d{1,3})\s*GB/i);
  if (match?.[1]) return Number(match[1]);
  if (/H200/i.test(desc)) return 141;
  if (/B200/i.test(desc)) return 180;
  if (/H100|A100/i.test(desc)) return 80;
  if (/A6000|L40S|A40/i.test(desc)) return 48;
  return 24;
}

export async function fetchLambdaOffers(options?: {
  apiKey?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<ProviderAdapterResult> {
  const hasApiKey = Boolean(
    options?.apiKey && options.apiKey.trim().length >= 10
  );

  /* When LAMBDA_API_KEY is omitted, query Lambda Cloud's live public regional catalog feed */
  if (!hasApiKey || !options?.apiKey) {
    return fetchEnterpriseCloudFeed({
      provider: "lambda",
      cloudSlug: "lambdalabs",
      providerLabel: "Lambda Cloud",
      sourceUrl: "https://cloud.lambda.com/instances",
      fetchImpl: options?.fetchImpl,
      timeoutMs: options?.timeoutMs,
    });
  }

  const fetcher = options.fetchImpl ?? fetch;
  const fetchedAtIso = new Date().toISOString();
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? 12_000
  );

  try {
    const res = await fetcher(LAMBDA_INSTANCE_TYPES_URL, {
      headers: {
        Authorization: `Bearer ${options.apiKey.trim()}`,
        Accept: "application/json",
      },
      signal: controller.signal,
      cache: "no-store",
    });

    if (res.status === 429) {
      return {
        provider: "lambda",
        status: "rate_limited",
        authMode: "authenticated_api",
        offers: [],
        errorCode: "LAMBDA_RATE_LIMITED",
        errorMessage: "Lambda Cloud API rate limit reached.",
        rateLimitRemaining: 0,
        rateLimitResetAt: new Date(Date.now() + 60_000).toISOString(),
      };
    }

    if (!res.ok) {
      return {
        provider: "lambda",
        status: "unavailable",
        authMode: "authenticated_api",
        offers: [],
        errorCode: `LAMBDA_HTTP_${res.status}`,
        errorMessage: `Lambda Cloud API returned HTTP ${res.status}.`,
        rateLimitRemaining: null,
        rateLimitResetAt: null,
      };
    }

    const rawJson: unknown = await res.json();
    const parsed = LambdaResponseSchema.safeParse(rawJson);
    if (!parsed.success) {
      return {
        provider: "lambda",
        status: "degraded",
        authMode: "authenticated_api",
        offers: [],
        errorCode: "LAMBDA_SCHEMA_MISMATCH",
        errorMessage: "Lambda Cloud instance-types response validation failed.",
        rateLimitRemaining: null,
        rateLimitResetAt: null,
      };
    }

    const offers: NormalizedGpuOffer[] = [];
    for (const [key, entry] of Object.entries(parsed.data.data)) {
      const count = entry.instance_type.specs.gpus;
      if (count <= 0 || entry.instance_type.price_cents_per_hour <= 0) continue;

      const gpuDesc =
        entry.instance_type.gpu_description ||
        entry.instance_type.description ||
        key;
      const model = normalizeGpuModelName(gpuDesc);
      const vramGb = extractVramFromDescription(gpuDesc);
      const hourlyUsd = roundUsd(
        entry.instance_type.price_cents_per_hour / 100,
        6
      );
      const regions = entry.regions_with_capacity_available;
      const inStock = regions.length > 0;
      const regionLabel = inStock
        ? regions
            .slice(0, 2)
            .map((r) => r.description || r.name)
            .join(", ")
        : "Out of Capacity";

      offers.push({
        id: `lambda:cloud_vm:${key}`,
        provider: "lambda",
        provider_offer_id: key,
        gpu_model: model,
        gpu_raw_name: gpuDesc,
        manufacturer: "NVIDIA",
        gpu_count: count,
        vram_per_gpu_gb: vramGb,
        total_vram_gb: vramGb * count,
        hourly_price_usd: hourlyUsd,
        price_per_gpu_usd: roundUsd(hourlyUsd / count, 6),
        currency: "USD",
        price_precision: inStock ? "confirmed_offer" : "catalog_starting",
        product_category: "cloud_vm",
        region: regionLabel,
        country_code: null,
        availability_status: inStock ? "available" : "unavailable",
        reliability_score: null,
        storage_cost_per_gb_month_usd: null,
        storage_hourly_usd: null,
        egress_cost_per_gb_usd: null,
        ingress_cost_per_gb_usd: null,
        cpu_cores: entry.instance_type.specs.vcpus,
        system_ram_gb: entry.instance_type.specs.memory_gib,
        disk_space_gb: entry.instance_type.specs.storage_gib,
        cuda_version: null,
        source_url: "https://cloud.lambda.com/instances",
        fetched_at: fetchedAtIso,
        is_stale: false,
      });
    }

    return {
      provider: "lambda",
      status: "healthy",
      authMode: "authenticated_api",
      offers,
      errorCode: null,
      errorMessage: null,
      rateLimitRemaining: null,
      rateLimitResetAt: null,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      provider: "lambda",
      status: "unavailable",
      authMode: "authenticated_api",
      offers: [],
      errorCode: isAbort ? "LAMBDA_TIMEOUT" : "LAMBDA_NETWORK_ERROR",
      errorMessage: isAbort
        ? "Lambda Cloud API request timed out."
        : "Unable to reach Lambda Cloud API.",
      rateLimitRemaining: null,
      rateLimitResetAt: null,
    };
  } finally {
    clearTimeout(timer);
  }
}
