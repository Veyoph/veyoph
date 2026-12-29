import { z } from "zod";
import { calculateComputeCost } from "@/lib/calculator";
import { jsonAgent, jsonError } from "@/lib/http";
import { getMarketData } from "@/lib/providers/market-service";
import { checkAgentTieredRateLimit } from "@/lib/agent-rate-limit";

const AgentCalculateSchema = z.object({
  offer_id: z.string().max(160).optional(),
  gpu_model: z.string().max(120).optional(),
  gpu_count: z.coerce.number().int().min(1).max(512).default(1),
  duration_hours: z.coerce.number().positive().max(87_600),
  hourly_price_per_gpu_usd: z.coerce.number().nonnegative().max(10_000).optional(),
  storage_gb: z.coerce.number().nonnegative().max(1_000_000).default(0),
  storage_cost_per_gb_month_usd: z.coerce.number().nonnegative().max(100).optional(),
  egress_gb: z.coerce.number().nonnegative().max(1_000_000).default(0),
  egress_cost_per_gb_usd: z.coerce.number().nonnegative().max(100).optional(),
  additional_flat_fees_usd: z.coerce.number().nonnegative().max(1_000_000).default(0),
});

async function runAgentCalculation(raw: unknown, request: Request) {
  const { rateLimit: rl, tierHeaders } = await checkAgentTieredRateLimit({
    request,
    namespace: "agent:calculate",
    endpointKind: "calculate",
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

  const parsed = AgentCalculateSchema.safeParse(raw);
  if (!parsed.success) {
    return jsonError({
      code: "VALIDATION_ERROR",
      message: "Invalid compute calculation parameters.",
      status: 400,
      rateLimit: rl,
      details: parsed.error.flatten().fieldErrors,
    });
  }

  const data = parsed.data;
  let unitPrice = data.hourly_price_per_gpu_usd;
  let gpuModel = data.gpu_model || "Custom GPU";
  let storageRate = data.storage_cost_per_gb_month_usd ?? 0;
  let egressRate = data.egress_cost_per_gb_usd ?? 0;
  let sourceLabel = "Explicit agent input";
  let fetchedAt: string | undefined;

  if (data.offer_id) {
    const market = await getMarketData({});
    const offer = market.offers.find((o) => o.id === data.offer_id);
    if (!offer) {
      return jsonError({
        code: "OFFER_NOT_FOUND",
        message: `Offer ${data.offer_id} was not found in active market inventory.`,
        status: 404,
        rateLimit: rl,
      });
    }
    unitPrice = unitPrice ?? offer.price_per_gpu_usd;
    gpuModel = offer.gpu_model;
    storageRate =
      data.storage_cost_per_gb_month_usd ??
      offer.storage_cost_per_gb_month_usd ??
      0;
    egressRate =
      data.egress_cost_per_gb_usd ?? offer.egress_cost_per_gb_usd ?? 0;
    sourceLabel = `${offer.provider} (${offer.price_precision}) ${offer.id}`;
    fetchedAt = offer.fetched_at;
  }

  if (unitPrice === undefined) {
    return jsonError({
      code: "MISSING_PRICE_OR_OFFER",
      message: "Provide either offer_id or hourly_price_per_gpu_usd.",
      status: 400,
      rateLimit: rl,
    });
  }

  const result = calculateComputeCost({
    gpuModel,
    gpuCount: data.gpu_count,
    durationHours: data.duration_hours,
    hourlyPricePerGpuUsd: unitPrice,
    storageGb: data.storage_gb,
    storageCostPerGbMonthUsd: storageRate,
    egressGb: data.egress_gb,
    egressCostPerGbUsd: egressRate,
    additionalFlatFeesUsd: data.additional_flat_fees_usd,
    priceSourceLabel: sourceLabel,
    priceFetchedAt: fetchedAt,
  });

  return jsonAgent(
    {
      object: "compute_cost_estimate",
      read_only: true,
      deterministic: true,
      generated_at: new Date().toISOString(),
      data: result,
    },
    200,
    rl,
    tierHeaders
  );
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const raw: Record<string, string> = {};
  searchParams.forEach((v, k) => {
    if (v !== "") raw[k] = v;
  });
  return runAgentCalculation(raw, request);
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError({
      code: "INVALID_JSON",
      message: "Malformed JSON body.",
      status: 400,
    });
  }
  return runAgentCalculation(body, request);
}
