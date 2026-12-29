import { z } from "zod";
import { normalizeGpuModelName, roundUsd } from "@/lib/providers/normalize";
import type {
  AvailabilityStatus,
  NormalizedGpuOffer,
  ProviderAdapterResult,
} from "@/lib/providers/types";

const RUNPOD_V2_BASE = "https://api.runpod.io/v2/catalog/gpus";
const RUNPOD_GRAPHQL_ENDPOINT = "https://api.runpod.io/graphql";

const RunpodV2GpuSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    manufacturer: z.enum(["NVIDIA", "AMD", "UNKNOWN"]).optional(),
    memory: z.number().positive(),
    secure: z.boolean(),
    community: z.boolean(),
    price: z.object({
      secure: z.number().nonnegative().nullable().optional(),
      community: z.number().nonnegative().nullable().optional(),
    }),
    availability: z.enum(["NONE", "LOW", "MEDIUM", "HIGH"]).optional(),
    dataCenters: z
      .array(
        z.object({
          id: z.string(),
          name: z.string(),
          availability: z.enum(["NONE", "LOW", "MEDIUM", "HIGH"]),
        })
      )
      .optional(),
    minVcpuCount: z.number().positive().optional(),
    minRam: z.number().positive().optional(),
    cudaVersions: z
      .array(
        z.object({
          version: z.string(),
          available: z.boolean(),
        })
      )
      .optional(),
  })
  .passthrough();

const RunpodV2ResponseSchema = z.object({
  gpus: z.array(RunpodV2GpuSchema),
});

const RunpodGraphqlGpuSchema = z.object({
  id: z.string().min(1),
  displayName: z.string().nullable().optional(),
  memoryInGb: z.number().nonnegative().nullable().optional(),
  secureCloud: z.boolean().nullable().optional(),
  communityCloud: z.boolean().nullable().optional(),
  securePrice: z.number().nonnegative().nullable().optional(),
  communityPrice: z.number().nonnegative().nullable().optional(),
  secureLow: z
    .object({
      uninterruptablePrice: z.number().nonnegative().nullable().optional(),
      minimumBidPrice: z.number().nonnegative().nullable().optional(),
      stockStatus: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
  communityLow: z
    .object({
      uninterruptablePrice: z.number().nonnegative().nullable().optional(),
      minimumBidPrice: z.number().nonnegative().nullable().optional(),
      stockStatus: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
});

const RunpodGraphqlResponseSchema = z.object({
  data: z.object({
    gpuTypes: z.array(RunpodGraphqlGpuSchema),
  }),
});

function mapAvailabilityLevel(raw: string | null | undefined, fallbackAvailable: boolean): AvailabilityStatus {
  const upper = (raw || "").toUpperCase();
  if (upper === "HIGH") return "high";
  if (upper === "MEDIUM") return "medium";
  if (upper === "LOW") return "low";
  if (upper === "NONE") return "unavailable";
  return fallbackAvailable ? "available" : "unavailable";
}

function slugifyId(input: string): string {
  return input.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

export function parseRunpodRateLimitHeader(headerValue: string | null): {
  remaining: number | null;
  resetAtIso: string | null;
} {
  if (!headerValue) {
    return { remaining: null, resetAtIso: null };
  }
  const minuteMatch = headerValue.match(/"minute";r=(\d+);t=(\d+)/i);
  if (!minuteMatch) {
    return { remaining: null, resetAtIso: null };
  }
  const remaining = Number(minuteMatch[1]);
  const resetSeconds = Number(minuteMatch[2]);
  return {
    remaining: Number.isFinite(remaining) ? remaining : null,
    resetAtIso: Number.isFinite(resetSeconds)
      ? new Date(Date.now() + resetSeconds * 1000).toISOString()
      : null,
  };
}

export function mapRunpodV2CatalogToOffers(
  gpus: Array<z.infer<typeof RunpodV2GpuSchema>>,
  cloudType: "SECURE" | "COMMUNITY",
  fetchedAtIso: string
): NormalizedGpuOffer[] {
  const offers: NormalizedGpuOffer[] = [];
  for (const gpu of gpus) {
    const isSecure = cloudType === "SECURE";
    if (isSecure && !gpu.secure) continue;
    if (!isSecure && !gpu.community) continue;

    const unitPrice = isSecure ? gpu.price.secure : gpu.price.community;
    if (!unitPrice || unitPrice <= 0) continue;

    const avail = mapAvailabilityLevel(gpu.availability, true);
    const activeDcs = (gpu.dataCenters ?? []).filter((dc) => dc.availability !== "NONE");
    const regionLabel =
      activeDcs.length > 0
        ? activeDcs
            .slice(0, 2)
            .map((dc) => dc.id)
            .join(", ") + (activeDcs.length > 2 ? ` +${activeDcs.length - 2}` : "")
        : isSecure
          ? "Secure Cloud"
          : "Community Cloud";

    const countryMatch = activeDcs[0]?.id.match(/^([A-Z]{2})-/);
    const countryCode = countryMatch?.[1] ?? null;
    const latestCuda =
      gpu.cudaVersions?.find((c) => c.available)?.version ??
      gpu.cudaVersions?.[0]?.version ??
      null;

    const category = isSecure ? "secure_pod" : "community_pod";
    const model = normalizeGpuModelName(gpu.name || gpu.id);
    const slug = slugifyId(gpu.id);

    offers.push({
      id: `runpod:${category}:${slug}`,
      provider: "runpod",
      provider_offer_id: `${gpu.id}:${category}`,
      gpu_model: model,
      gpu_raw_name: gpu.id,
      manufacturer:
        gpu.manufacturer ?? (model.startsWith("MI") ? "AMD" : "NVIDIA"),
      gpu_count: 1,
      vram_per_gpu_gb: gpu.memory,
      total_vram_gb: gpu.memory,
      hourly_price_usd: roundUsd(unitPrice, 6),
      price_per_gpu_usd: roundUsd(unitPrice, 6),
      currency: "USD",
      price_precision: "catalog_starting",
      product_category: category,
      region: regionLabel,
      country_code: countryCode,
      availability_status: avail,
      reliability_score: null,
      storage_cost_per_gb_month_usd: null,
      storage_hourly_usd: null,
      egress_cost_per_gb_usd: null,
      ingress_cost_per_gb_usd: null,
      cpu_cores: gpu.minVcpuCount ?? null,
      system_ram_gb: gpu.minRam ?? null,
      disk_space_gb: null,
      cuda_version: latestCuda,
      source_url: `https://www.console.runpod.io/deploy?gpu=${encodeURIComponent(gpu.id)}`,
      fetched_at: fetchedAtIso,
      is_stale: false,
    });
  }
  return offers;
}

export function mapRunpodGraphqlToOffers(
  gpuTypes: Array<z.infer<typeof RunpodGraphqlGpuSchema>>,
  fetchedAtIso: string
): NormalizedGpuOffer[] {
  const offers: NormalizedGpuOffer[] = [];
  for (const item of gpuTypes) {
    if (
      !item.memoryInGb ||
      item.memoryInGb <= 0 ||
      item.id.toLowerCase() === "unknown"
    ) {
      continue;
    }
    const vramGb = item.memoryInGb;
    const model = normalizeGpuModelName(item.displayName || item.id);
    const manufacturer =
      item.id.toUpperCase().includes("AMD") || model.startsWith("MI")
        ? "AMD"
        : "NVIDIA";
    const slug = slugifyId(item.id);

    if (item.secureCloud && item.securePrice && item.securePrice > 0) {
      const unitPrice = item.secureLow?.uninterruptablePrice ?? item.securePrice;
      const stockStatus = item.secureLow?.stockStatus;
      const availability = stockStatus
        ? mapAvailabilityLevel(stockStatus, true)
        : "available";

      offers.push({
        id: `runpod:secure_pod:${slug}`,
        provider: "runpod",
        provider_offer_id: `${item.id}:secure_pod`,
        gpu_model: model,
        gpu_raw_name: item.id,
        manufacturer,
        gpu_count: 1,
        vram_per_gpu_gb: vramGb,
        total_vram_gb: vramGb,
        hourly_price_usd: roundUsd(unitPrice, 6),
        price_per_gpu_usd: roundUsd(unitPrice, 6),
        currency: "USD",
        price_precision: "catalog_starting",
        product_category: "secure_pod",
        region: "Secure Cloud",
        country_code: null,
        availability_status: availability,
        reliability_score: null,
        storage_cost_per_gb_month_usd: null,
        storage_hourly_usd: null,
        egress_cost_per_gb_usd: null,
        ingress_cost_per_gb_usd: null,
        cpu_cores: null,
        system_ram_gb: null,
        disk_space_gb: null,
        cuda_version: null,
        source_url: `https://www.console.runpod.io/deploy?gpu=${encodeURIComponent(item.id)}`,
        fetched_at: fetchedAtIso,
        is_stale: false,
      });
    }

    if (item.communityCloud && item.communityPrice && item.communityPrice > 0) {
      const unitPrice =
        item.communityLow?.uninterruptablePrice ?? item.communityPrice;
      const stockStatus = item.communityLow?.stockStatus;
      const availability = stockStatus
        ? mapAvailabilityLevel(stockStatus, true)
        : "available";

      offers.push({
        id: `runpod:community_pod:${slug}`,
        provider: "runpod",
        provider_offer_id: `${item.id}:community_pod`,
        gpu_model: model,
        gpu_raw_name: item.id,
        manufacturer,
        gpu_count: 1,
        vram_per_gpu_gb: vramGb,
        total_vram_gb: vramGb,
        hourly_price_usd: roundUsd(unitPrice, 6),
        price_per_gpu_usd: roundUsd(unitPrice, 6),
        currency: "USD",
        price_precision: "catalog_starting",
        product_category: "community_pod",
        region: "Community Cloud",
        country_code: null,
        availability_status: availability,
        reliability_score: null,
        storage_cost_per_gb_month_usd: null,
        storage_hourly_usd: null,
        egress_cost_per_gb_usd: null,
        ingress_cost_per_gb_usd: null,
        cpu_cores: null,
        system_ram_gb: null,
        disk_space_gb: null,
        cuda_version: null,
        source_url: `https://www.console.runpod.io/deploy?gpu=${encodeURIComponent(item.id)}`,
        fetched_at: fetchedAtIso,
        is_stale: false,
      });
    }
  }
  return offers;
}

export async function fetchRunpodOffers(options: {
  apiKey?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<ProviderAdapterResult> {
  const fetcher = options.fetchImpl ?? fetch;
  const hasApiKey = Boolean(options.apiKey && options.apiKey.trim().length >= 10);
  const fetchedAtIso = new Date().toISOString();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 12_000);

  try {
    if (hasApiKey && options.apiKey) {
      const authHeaders = {
        Authorization: `Bearer ${options.apiKey.trim()}`,
        Accept: "application/json",
      };

      const [secRes, comRes] = await Promise.all([
        fetcher(`${RUNPOD_V2_BASE}?include=AVAILABILITY&product=POD&cloud=SECURE`, {
          headers: authHeaders,
          signal: controller.signal,
          cache: "no-store",
        }),
        fetcher(`${RUNPOD_V2_BASE}?include=AVAILABILITY&product=POD&cloud=COMMUNITY`, {
          headers: authHeaders,
          signal: controller.signal,
          cache: "no-store",
        }),
      ]);

      if (secRes.status === 429 || comRes.status === 429) {
        const rl = parseRunpodRateLimitHeader(
          secRes.headers.get("ratelimit") ?? comRes.headers.get("ratelimit")
        );
        return {
          provider: "runpod",
          status: "rate_limited",
          authMode: "authenticated_api",
          offers: [],
          errorCode: "RUNPOD_RATE_LIMITED",
          errorMessage: "Runpod API v2 rate limit reached.",
          rateLimitRemaining: 0,
          rateLimitResetAt: rl.resetAtIso,
        };
      }

      if (secRes.ok && comRes.ok) {
        const [secJson, comJson] = await Promise.all([secRes.json(), comRes.json()]);
        const secParsed = RunpodV2ResponseSchema.safeParse(secJson);
        const comParsed = RunpodV2ResponseSchema.safeParse(comJson);
        const rl = parseRunpodRateLimitHeader(secRes.headers.get("ratelimit"));

        if (secParsed.success && comParsed.success) {
          const offers = [
            ...mapRunpodV2CatalogToOffers(secParsed.data.gpus, "SECURE", fetchedAtIso),
            ...mapRunpodV2CatalogToOffers(comParsed.data.gpus, "COMMUNITY", fetchedAtIso),
          ];
          return {
            provider: "runpod",
            status: "healthy",
            authMode: "authenticated_api",
            offers,
            errorCode: null,
            errorMessage: null,
            rateLimitRemaining: rl.remaining,
            rateLimitResetAt: rl.resetAtIso,
          };
        }
      }

      return {
        provider: "runpod",
        status: "unavailable",
        authMode: "authenticated_api",
        offers: [],
        errorCode: `RUNPOD_V2_HTTP_${secRes.status}`,
        errorMessage:
          secRes.status === 401 || secRes.status === 403
            ? "RUNPOD_API_KEY was rejected or lacks catalog:read scope."
            : `Runpod REST API v2 returned HTTP ${secRes.status}.`,
        rateLimitRemaining: null,
        rateLimitResetAt: null,
      };
    }

    /* Official Runpod public catalog endpoint when RUNPOD_API_KEY is not configured */
    const gqlQuery = `
      query VeyophRunpodCatalog {
        gpuTypes {
          id
          displayName
          memoryInGb
          secureCloud
          communityCloud
          securePrice
          communityPrice
          secureLow: lowestPrice(input: { gpuCount: 1, secureCloud: true }) {
            uninterruptablePrice
            minimumBidPrice
            stockStatus
          }
          communityLow: lowestPrice(input: { gpuCount: 1, secureCloud: false }) {
            uninterruptablePrice
            minimumBidPrice
            stockStatus
          }
        }
      }
    `;

    const gqlRes = await fetcher(RUNPOD_GRAPHQL_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ query: gqlQuery }),
      signal: controller.signal,
      cache: "no-store",
    });

    if (gqlRes.status === 429) {
      return {
        provider: "runpod",
        status: "rate_limited",
        authMode: "public_endpoint",
        offers: [],
        errorCode: "RUNPOD_RATE_LIMITED",
        errorMessage: "Runpod public catalog rate limit reached.",
        rateLimitRemaining: 0,
        rateLimitResetAt: new Date(Date.now() + 60_000).toISOString(),
      };
    }

    if (!gqlRes.ok) {
      return {
        provider: "runpod",
        status: "unavailable",
        authMode: "public_endpoint",
        offers: [],
        errorCode: `RUNPOD_HTTP_${gqlRes.status}`,
        errorMessage: `Runpod catalog endpoint returned HTTP ${gqlRes.status}. Configure RUNPOD_API_KEY with catalog:read scope for REST API v2.`,
        rateLimitRemaining: null,
        rateLimitResetAt: null,
      };
    }

    const rawGql: unknown = await gqlRes.json();
    const parsedGql = RunpodGraphqlResponseSchema.safeParse(rawGql);
    if (!parsedGql.success) {
      return {
        provider: "runpod",
        status: "degraded",
        authMode: "public_endpoint",
        offers: [],
        errorCode: "RUNPOD_SCHEMA_MISMATCH",
        errorMessage: "Runpod catalog response did not match expected schema.",
        rateLimitRemaining: null,
        rateLimitResetAt: null,
      };
    }

    const offers = mapRunpodGraphqlToOffers(parsedGql.data.data.gpuTypes, fetchedAtIso);
    return {
      provider: "runpod",
      status: "healthy",
      authMode: "public_endpoint",
      offers,
      errorCode: null,
      errorMessage: null,
      rateLimitRemaining: null,
      rateLimitResetAt: null,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      provider: "runpod",
      status: "unavailable",
      authMode: hasApiKey ? "authenticated_api" : "public_endpoint",
      offers: [],
      errorCode: isAbort ? "RUNPOD_TIMEOUT" : "RUNPOD_NETWORK_ERROR",
      errorMessage: isAbort
        ? "Runpod catalog request timed out."
        : "Unable to reach Runpod catalog endpoint.",
      rateLimitRemaining: null,
      rateLimitResetAt: null,
    };
  } finally {
    clearTimeout(timer);
  }
}
