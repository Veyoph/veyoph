import { z } from "zod";
import { normalizeGpuModelName, roundUsd } from "@/lib/providers/normalize";
import type {
  AvailabilityStatus,
  NormalizedGpuOffer,
  ProviderAdapterResult,
} from "@/lib/providers/types";

const AKASH_GPU_PRICES_URL = "https://console-api.akash.network/v1/gpu-prices";

const AkashModelItemSchema = z
  .object({
    vendor: z.string().min(1),
    model: z.string().min(1),
    ram: z.string().min(1),
    interface: z.string().nullable().optional(),
    availability: z.object({
      total: z.number().int().nonnegative(),
      available: z.number().int().nonnegative(),
    }),
    price: z
      .object({
        currency: z.string().optional(),
        min: z.number().nonnegative().nullable().optional(),
        max: z.number().nonnegative().nullable().optional(),
        avg: z.number().nonnegative().nullable().optional(),
        weightedAverage: z.number().nonnegative().nullable().optional(),
        med: z.number().nonnegative().nullable().optional(),
      })
      .nullable()
      .optional(),
  })
  .passthrough();

const AkashGpuPricesResponseSchema = z.object({
  models: z.array(AkashModelItemSchema),
});

function parseAkashGiRam(ramStr: string): number {
  const match = ramStr.match(/(\d+(?:\.\d+)?)/);
  if (!match?.[1]) return 0;
  return Number(match[1]);
}

function mapAkashAvailability(availableUnits: number): AvailabilityStatus {
  if (availableUnits >= 12) return "high";
  if (availableUnits >= 4) return "medium";
  if (availableUnits >= 1) return "low";
  return "unavailable";
}

export async function fetchAkashOffers(options?: {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<ProviderAdapterResult> {
  const fetcher = options?.fetchImpl ?? fetch;
  const fetchedAtIso = new Date().toISOString();

  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    options?.timeoutMs ?? 12_000
  );

  try {
    const res = await fetcher(AKASH_GPU_PRICES_URL, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
      cache: "no-store",
    });

    if (res.status === 429) {
      return {
        provider: "akash",
        status: "rate_limited",
        authMode: "public_endpoint",
        offers: [],
        errorCode: "AKASH_RATE_LIMITED",
        errorMessage: "Akash Console API rate limit reached.",
        rateLimitRemaining: 0,
        rateLimitResetAt: new Date(Date.now() + 60_000).toISOString(),
      };
    }

    if (!res.ok) {
      return {
        provider: "akash",
        status: "unavailable",
        authMode: "public_endpoint",
        offers: [],
        errorCode: `AKASH_HTTP_${res.status}`,
        errorMessage: `Akash Console API returned HTTP ${res.status}.`,
        rateLimitRemaining: null,
        rateLimitResetAt: null,
      };
    }

    const rawJson: unknown = await res.json();
    const parsed = AkashGpuPricesResponseSchema.safeParse(rawJson);
    if (!parsed.success) {
      return {
        provider: "akash",
        status: "degraded",
        authMode: "public_endpoint",
        offers: [],
        errorCode: "AKASH_SCHEMA_MISMATCH",
        errorMessage: "Akash Console API response schema validation failed.",
        rateLimitRemaining: null,
        rateLimitResetAt: null,
      };
    }

    const offers: NormalizedGpuOffer[] = [];
    for (const item of parsed.data.models) {
      const vramGb = parseAkashGiRam(item.ram);
      if (vramGb < 12) continue;

      const unitPrice =
        item.price?.med ??
        item.price?.weightedAverage ??
        item.price?.avg ??
        item.price?.min ??
        null;

      if (unitPrice === null || unitPrice <= 0) continue;

      const ifaceLabel = item.interface ? ` ${item.interface}` : "";
      const rawName = `${item.vendor.toUpperCase()} ${item.model.toUpperCase()}${ifaceLabel} (${vramGb} GB)`;
      const canonical = normalizeGpuModelName(
        `${item.model} ${item.interface ?? ""}`
      );
      const slug = `${item.model}-${item.ram}-${item.interface ?? "std"}`
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-");

      const availability = mapAkashAvailability(item.availability.available);

      offers.push({
        id: `akash:decentralized_lease:${slug}`,
        provider: "akash",
        provider_offer_id: slug,
        gpu_model: canonical,
        gpu_raw_name: rawName,
        manufacturer:
          item.vendor.toLowerCase() === "amd" || canonical.startsWith("MI")
            ? "AMD"
            : "NVIDIA",
        gpu_count: 1,
        vram_per_gpu_gb: vramGb,
        total_vram_gb: vramGb,
        hourly_price_usd: roundUsd(unitPrice, 6),
        price_per_gpu_usd: roundUsd(unitPrice, 6),
        currency: "USD",
        price_precision:
          item.availability.available > 0
            ? "confirmed_offer"
            : "catalog_starting",
        product_category: "decentralized_lease",
        region: `Global Network (${item.availability.available}/${item.availability.total} free)`,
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
        source_url: "https://console.akash.network/new-deployment",
        fetched_at: fetchedAtIso,
        is_stale: false,
      });
    }

    return {
      provider: "akash",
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
      provider: "akash",
      status: "unavailable",
      authMode: "public_endpoint",
      offers: [],
      errorCode: isAbort ? "AKASH_TIMEOUT" : "AKASH_NETWORK_ERROR",
      errorMessage: isAbort
        ? "Akash Console API request timed out."
        : "Unable to reach Akash Console API.",
      rateLimitRemaining: null,
      rateLimitResetAt: null,
    };
  } finally {
    clearTimeout(timer);
  }
}
