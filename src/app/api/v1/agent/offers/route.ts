import { z } from "zod";
import { jsonAgent, jsonError } from "@/lib/http";
import { getMarketData } from "@/lib/providers/market-service";
import { checkAgentTieredRateLimit } from "@/lib/agent-rate-limit";

const ALLOWED_OFFERS_PARAMS = new Set([
  "model",
  "min_vram_gb",
  "max_price_per_gpu_usd",
  "provider",
  "region",
  "gpu_count",
  "category",
  "available_only",
  "availability",
  "sort",
  "offset",
  "limit",
]);

const OFFERS_PARAM_HINTS: Record<string, string> = {
  gpu_model: "use model",
  gpu: "use model",
  max_price: "use max_price_per_gpu_usd",
  max_hourly_usd: "use max_price_per_gpu_usd",
  max_hourly_price_usd: "use max_price_per_gpu_usd",
  min_vram: "use min_vram_gb",
  vram: "use min_vram_gb",
  page: "use offset",
  cursor: "use offset",
  sort_by: "use sort",
  order: "use sort",
  order_by: "use sort",
  product_category: "use category",
};

const AgentOffersQuerySchema = z.object({
  model: z.string().max(80).optional(),
  min_vram_gb: z.coerce.number().nonnegative().max(4096).optional(),
  max_price_per_gpu_usd: z.coerce.number().positive().max(100_000).optional(),
  provider: z
    .enum([
      "all",
      "vast",
      "runpod",
      "cudo",
      "vultr",
      "akash",
      "lambda",
      "crusoe",
      "scaleway",
      "hyperstack",
      "massedcompute",
      "paperspace",
      "denvr",
      "verda",
      "digitalocean",
      "boostrun",
      "excesssupply",
    ])
    .optional(),
  region: z.string().max(80).optional(),
  gpu_count: z.coerce.number().int().positive().max(512).optional(),
  category: z
    .enum([
      "all",
      "all_dedicated",
      "dedicated_instance",
      "secure_pod",
      "community_pod",
      "cloud_vm",
      "bare_metal",
      "decentralized_lease",
      "interruptible_spot",
    ])
    .optional(),
  available_only: z
    .enum(["true", "false"])
    .optional(),
  availability: z
    .enum(["all", "available_only"])
    .optional(),
  sort: z
    .enum(["price_asc", "price_desc", "vram_desc"])
    .optional()
    .default("price_asc"),
  offset: z.coerce.number().int().min(0).max(100_000).optional().default(0),
  limit: z.coerce.number().int().min(1).max(100).optional().default(50),
});

function mapSortParam(
  sort: "price_asc" | "price_desc" | "vram_desc"
): "price_per_gpu_asc" | "price_per_gpu_desc" | "vram_desc" {
  if (sort === "price_desc") return "price_per_gpu_desc";
  if (sort === "vram_desc") return "vram_desc";
  return "price_per_gpu_asc";
}

export async function GET(request: Request) {
  const { rateLimit: rl, tierHeaders } = await checkAgentTieredRateLimit({
    request,
    namespace: "agent:offers",
    endpointKind: "read",
  });

  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message:
        "Agent API rate limit exceeded. Pass X-Veyoph-Wallet (Base58 Solana address) for authenticated throughput.",
      status: 429,
      rateLimit: rl,
    });
  }

  const { searchParams } = new URL(request.url);
  const unknownParams: string[] = [];
  const raw: Record<string, string> = {};

  searchParams.forEach((value, key) => {
    if (!ALLOWED_OFFERS_PARAMS.has(key)) {
      if (!unknownParams.includes(key)) {
        unknownParams.push(key);
      }
      return;
    }
    if (value !== "") {
      raw[key] = value;
    }
  });

  if (unknownParams.length > 0) {
    const hints: Record<string, string> = {};
    const hintParts: string[] = [];
    for (const key of unknownParams) {
      const hint = OFFERS_PARAM_HINTS[key];
      if (hint) {
        hints[key] = hint;
        hintParts.push(`${key} (${hint})`);
      } else {
        hintParts.push(key);
      }
    }

    return jsonError({
      code: "UNKNOWN_QUERY_PARAMETER",
      message: `Unknown query parameter(s): ${hintParts.join(", ")}. Allowed parameters: ${Array.from(ALLOWED_OFFERS_PARAMS).join(", ")}.`,
      status: 400,
      rateLimit: rl,
      details: {
        unknown_parameters: unknownParams,
        hints,
        allowed_parameters: Array.from(ALLOWED_OFFERS_PARAMS),
      },
    });
  }

  const parsed = AgentOffersQuerySchema.safeParse(raw);
  if (!parsed.success) {
    return jsonError({
      code: "VALIDATION_ERROR",
      message: "Invalid query parameters for agent offers search.",
      status: 400,
      rateLimit: rl,
      details: parsed.error.flatten().fieldErrors,
    });
  }

  try {
    const dataset = await getMarketData({
      gpuModel: parsed.data.model,
      minVramGb: parsed.data.min_vram_gb,
      maxHourlyPriceUsd: parsed.data.max_price_per_gpu_usd,
      provider: parsed.data.provider,
      region: parsed.data.region,
      gpuCount: parsed.data.gpu_count,
      productCategory: parsed.data.category,
      availability:
        parsed.data.availability ??
        (parsed.data.available_only === "false" ? "all" : "available_only"),
      sortBy: mapSortParam(parsed.data.sort),
      offset: parsed.data.offset,
      limit: parsed.data.limit,
    });

    const total = dataset.summary.filteredOffers;
    const count = dataset.offers.length;
    const nextOffset =
      parsed.data.offset + count < total ? parsed.data.offset + count : null;

    const enrichedOffers = dataset.offers.map((offer) => {
      const liveAvailable =
        offer.availability_status !== "unavailable" && !offer.is_stale;
      return {
        ...offer,
        fetchedAt: offer.fetched_at,
        vastCryptoRentable: offer.provider === "vast" && liveAvailable,
        directCryptoRentable:
          (offer.provider === "vast" || offer.provider === "vultr") &&
          liveAvailable,
      };
    });

    return jsonAgent(
      {
        object: "gpu_offer_list",
        read_only: true,
        execution_permitted: false,
        generated_at: new Date().toISOString(),
        last_synced_at: dataset.summary.lastSyncedAt,
        syncedAt: dataset.summary.lastSyncedAt,
        has_stale_data: dataset.summary.hasStaleData,
        sort: parsed.data.sort,
        offset: parsed.data.offset,
        limit: parsed.data.limit,
        count,
        total,
        next_offset: nextOffset,
        data: enrichedOffers,
      },
      200,
      rl,
      tierHeaders
    );
  } catch {
    return jsonError({
      code: "AGENT_OFFERS_UNAVAILABLE",
      message: "Unable to query normalized GPU offers.",
      status: 503,
      rateLimit: rl,
    });
  }
}
