import { z } from "zod";
import {
  extractCountryCode,
  normalizeGpuModelName,
  normalizeVramFromMb,
  roundUsd,
} from "@/lib/providers/normalize";
import type {
  NormalizedGpuOffer,
  ProviderAdapterResult,
} from "@/lib/providers/types";

const VAST_AUTH_ENDPOINT = "https://console.vast.ai/api/v0/bundles/";
const VAST_PUBLIC_ENDPOINT = "https://cloud.vast.ai/api/v0/bundles/";

const VastOfferItemSchema = z
  .object({
    id: z.number().int(),
    ask_contract_id: z.number().int().optional(),
    bundle_id: z.number().int().nullable().optional(),
    gpu_name: z.string().min(1),
    gpu_arch: z.string().nullable().optional(),
    num_gpus: z.number().int().min(1),
    gpu_ram: z.number().positive(),
    dph_total: z.number().nonnegative(),
    dph_base: z.number().nonnegative().optional(),
    geolocation: z.string().nullable().optional(),
    reliability2: z.number().min(0).max(1).nullable().optional(),
    reliability: z.number().min(0).max(1).nullable().optional(),
    rentable: z.boolean().optional(),
    rented: z.boolean().optional(),
    is_bid: z.boolean().optional(),
    verification: z.string().nullable().optional(),
    storage_cost: z.number().nonnegative().nullable().optional(),
    storage_total_cost: z.number().nonnegative().nullable().optional(),
    inet_down_cost: z.number().nonnegative().nullable().optional(),
    inet_up_cost: z.number().nonnegative().nullable().optional(),
    cpu_cores_effective: z.number().positive().nullable().optional(),
    cpu_ram: z.number().positive().nullable().optional(),
    disk_space: z.number().positive().nullable().optional(),
    cuda_max_good: z.union([z.number(), z.string()]).nullable().optional(),
  })
  .passthrough();

const VastBundlesResponseSchema = z.object({
  offers: z.array(VastOfferItemSchema),
});

export function mapVastOfferToNormalized(
  raw: z.infer<typeof VastOfferItemSchema>,
  instanceType: "ondemand" | "bid",
  fetchedAtIso: string
): NormalizedGpuOffer | null {
  if (raw.dph_total <= 0) {
    return null;
  }

  const gpuCount = Math.max(1, raw.num_gpus);
  const vramPerGpuGb = normalizeVramFromMb(raw.gpu_ram);
  const totalVramGb = roundUsd(vramPerGpuGb * gpuCount, 2);
  const hourlyPriceUsd = roundUsd(raw.dph_total, 6);
  const pricePerGpuUsd = roundUsd(raw.dph_total / gpuCount, 6);
  const gpuModel = normalizeGpuModelName(raw.gpu_name);
  const countryCode = extractCountryCode(raw.geolocation);
  const region = raw.geolocation?.trim() || "Global";
  const isRentable = raw.rentable !== false && raw.rented !== true;
  const productCategory =
    instanceType === "bid" || raw.is_bid
      ? "interruptible_spot"
      : "dedicated_instance";

  const reliabilityRaw = raw.reliability2 ?? raw.reliability ?? null;
  const reliabilityScore =
    reliabilityRaw !== null && Number.isFinite(reliabilityRaw)
      ? Math.round(reliabilityRaw * 100000) / 100000
      : null;

  const manufacturer =
    raw.gpu_arch?.toLowerCase() === "amd"
      ? "AMD"
      : raw.gpu_arch?.toLowerCase() === "nvidia"
        ? "NVIDIA"
        : gpuModel.startsWith("MI")
          ? "AMD"
          : "NVIDIA";

  const queryGpu = encodeURIComponent(raw.gpu_name);

  return {
    id: `vast:${productCategory}:${raw.id}`,
    provider: "vast",
    provider_offer_id: String(raw.id),
    gpu_model: gpuModel,
    gpu_raw_name: raw.gpu_name,
    manufacturer,
    gpu_count: gpuCount,
    vram_per_gpu_gb: vramPerGpuGb,
    total_vram_gb: totalVramGb,
    hourly_price_usd: hourlyPriceUsd,
    price_per_gpu_usd: pricePerGpuUsd,
    currency: "USD",
    price_precision: "confirmed_offer",
    product_category: productCategory,
    region,
    country_code: countryCode,
    availability_status: isRentable ? "available" : "unavailable",
    reliability_score: reliabilityScore,
    storage_cost_per_gb_month_usd:
      raw.storage_cost !== null && raw.storage_cost !== undefined
        ? roundUsd(raw.storage_cost, 6)
        : null,
    storage_hourly_usd:
      raw.storage_total_cost !== null && raw.storage_total_cost !== undefined
        ? roundUsd(raw.storage_total_cost, 6)
        : null,
    egress_cost_per_gb_usd:
      raw.inet_up_cost !== null && raw.inet_up_cost !== undefined
        ? roundUsd(raw.inet_up_cost, 6)
        : null,
    ingress_cost_per_gb_usd:
      raw.inet_down_cost !== null && raw.inet_down_cost !== undefined
        ? roundUsd(raw.inet_down_cost, 6)
        : null,
    cpu_cores:
      raw.cpu_cores_effective !== null && raw.cpu_cores_effective !== undefined
        ? Math.round(raw.cpu_cores_effective * 10) / 10
        : null,
    system_ram_gb:
      raw.cpu_ram !== null && raw.cpu_ram !== undefined
        ? Math.round((raw.cpu_ram / 1024) * 10) / 10
        : null,
    disk_space_gb:
      raw.disk_space !== null && raw.disk_space !== undefined
        ? Math.round(raw.disk_space * 10) / 10
        : null,
    cuda_version:
      raw.cuda_max_good !== null && raw.cuda_max_good !== undefined
        ? String(raw.cuda_max_good)
        : null,
    source_url: `https://cloud.vast.ai/create/?gpu_name=${queryGpu}`,
    fetched_at: fetchedAtIso,
    is_stale: false,
  };
}

interface VastEndpointAttempt {
  endpoint: string;
  authMode: "public_endpoint" | "authenticated_api";
  headers: Record<string, string>;
}

export async function fetchVastOffers(options: {
  apiKey?: string;
  supabaseUrl?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<ProviderAdapterResult> {
  const fetcher = options.fetchImpl ?? fetch;
  const trimmedApiKey = options.apiKey?.trim() ?? "";
  const hasApiKey = trimmedApiKey.length >= 10;
  const trimmedSupabaseUrl = (options.supabaseUrl ?? "")
    .trim()
    .replace(/\/+$/, "");
  const hasEdgeCatalogRelay =
    !options.fetchImpl && /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(trimmedSupabaseUrl);
  const fetchedAtIso = new Date().toISOString();

  /*
   * 1. On Cloudflare Workers (AS13335), cloud.vast.ai's unauthenticated endpoint can be
   *    challenged by Bot Fight Mode, while console.vast.ai's authenticated bundles endpoint
   *    enforces a strict 20,000 search-rows/day per-account quota.
   * 2. Routing read-only catalog discovery through our Supabase Edge Function (vast-catalog
   *    on non-AS13335 Deno runtime) fetches Vast.ai's public marketplace cleanly with 45s
   *    edge caching and consumes ZERO rows of VAST_API_KEY's provisioning quota.
   * 3. Direct public and authenticated endpoints remain automatic fallbacks.
   */
  const attempts: VastEndpointAttempt[] = [];

  if (hasEdgeCatalogRelay) {
    attempts.push({
      endpoint: `${trimmedSupabaseUrl}/functions/v1/vast-catalog`,
      authMode: "public_endpoint",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
    });
  }

  attempts.push({
    endpoint: VAST_PUBLIC_ENDPOINT,
    authMode: "public_endpoint",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
  });

  if (hasApiKey) {
    attempts.push({
      endpoint: VAST_AUTH_ENDPOINT,
      authMode: "authenticated_api",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${trimmedApiKey}`,
      },
    });
  }

  let lastFailureResult: ProviderAdapterResult | null = null;

  for (const attempt of attempts) {
    const tierLimit = attempt.authMode === "authenticated_api" ? 35 : 60;
    const queryTiers = [
      { minRamMb: 46000, limit: tierLimit },
      { minRamMb: 22000, limit: tierLimit },
    ];
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      options.timeoutMs ?? 12_000
    );

    try {
      const responses = await Promise.all(
        queryTiers.map((tier) =>
          fetcher(attempt.endpoint, {
            method: "POST",
            headers: attempt.headers,
            body: JSON.stringify({
              limit: tier.limit,
              type: "ondemand",
              verified: { eq: true },
              rentable: { eq: true },
              rented: { eq: false },
              gpu_ram: { gte: tier.minRamMb },
              reliability2: { gte: 0.95 },
              order: [["dph_total", "asc"]],
            }),
            signal: controller.signal,
            cache: "no-store",
          })
        )
      );

      const rateLimited = responses.find((r) => r.status === 429);
      if (rateLimited) {
        const retryAfter = Number(
          rateLimited.headers.get("retry-after") || "60"
        );
        lastFailureResult = {
          provider: "vast",
          status: "rate_limited",
          authMode: attempt.authMode,
          offers: [],
          errorCode: "VAST_RATE_LIMITED",
          errorMessage:
            "Vast.ai API rate limit reached. Serving last verified snapshot if available.",
          rateLimitRemaining: 0,
          rateLimitResetAt: new Date(
            Date.now() + retryAfter * 1000
          ).toISOString(),
        };
        continue;
      }

      const failedResponse = responses.find((r) => !r.ok);
      if (failedResponse && responses.every((r) => !r.ok)) {
        lastFailureResult = {
          provider: "vast",
          status: "unavailable",
          authMode: attempt.authMode,
          offers: [],
          errorCode: `VAST_HTTP_${failedResponse.status}`,
          errorMessage: `Vast.ai endpoint returned HTTP ${failedResponse.status}.`,
          rateLimitRemaining: null,
          rateLimitResetAt: null,
        };
        continue;
      }

      const dedup = new Map<string, NormalizedGpuOffer>();
      let anyParsed = false;

      for (const res of responses) {
        if (!res.ok) continue;
        const rawJson: unknown = await res.json();
        const parsed = VastBundlesResponseSchema.safeParse(rawJson);
        if (!parsed.success) continue;
        anyParsed = true;
        for (const item of parsed.data.offers) {
          const mapped = mapVastOfferToNormalized(
            item,
            "ondemand",
            fetchedAtIso
          );
          if (mapped) {
            dedup.set(mapped.id, mapped);
          }
        }
      }

      if (!anyParsed) {
        lastFailureResult = {
          provider: "vast",
          status: "degraded",
          authMode: attempt.authMode,
          offers: [],
          errorCode: "VAST_SCHEMA_MISMATCH",
          errorMessage:
            "Vast.ai response did not match documented bundles schema.",
          rateLimitRemaining: null,
          rateLimitResetAt: null,
        };
        continue;
      }

      return {
        provider: "vast",
        status: "healthy",
        authMode: attempt.authMode,
        offers: Array.from(dedup.values()),
        errorCode: null,
        errorMessage: null,
        rateLimitRemaining: null,
        rateLimitResetAt: null,
      };
    } catch (err) {
      const isAbort = err instanceof Error && err.name === "AbortError";
      lastFailureResult = {
        provider: "vast",
        status: "unavailable",
        authMode: attempt.authMode,
        offers: [],
        errorCode: isAbort ? "VAST_TIMEOUT" : "VAST_NETWORK_ERROR",
        errorMessage: isAbort
          ? "Vast.ai API request timed out."
          : "Unable to reach Vast.ai API.",
        rateLimitRemaining: null,
        rateLimitResetAt: null,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return (
    lastFailureResult ?? {
      provider: "vast",
      status: "unavailable",
      authMode: hasApiKey ? "authenticated_api" : "public_endpoint",
      offers: [],
      errorCode: "VAST_NETWORK_ERROR",
      errorMessage: "Unable to reach Vast.ai API.",
      rateLimitRemaining: null,
      rateLimitResetAt: null,
    }
  );
}
