import { z } from "zod";
import {
  buildRateLimitHeaders,
  checkRateLimit,
  extractClientIdentifier,
} from "@/lib/rate-limit";
import { jsonError, PUBLIC_AGENT_HEADERS } from "@/lib/http";
import { getMarketData } from "@/lib/providers/market-service";
import { NextResponse } from "next/server";

const MarketQuerySchema = z.object({
  gpuModel: z.string().max(80).optional(),
  minVram: z.coerce.number().nonnegative().max(4096).optional(),
  maxPrice: z.coerce.number().positive().max(100_000).optional(),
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
  gpuCount: z.coerce.number().int().positive().max(512).optional(),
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
  availability: z.enum(["all", "available_only"]).optional(),
  sortBy: z
    .enum([
      "price_per_gpu_asc",
      "hourly_total_asc",
      "vram_desc",
      "reliability_desc",
    ])
    .optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
});

export async function GET(request: Request) {
  const clientId = extractClientIdentifier(request.headers);
  const rl = checkRateLimit({
    namespace: "market:offers",
    identifier: clientId,
    limit: 90,
    windowMs: 60_000,
  });

  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message: "Too many market queries. Retry shortly.",
      status: 429,
      rateLimit: rl,
    });
  }

  const { searchParams } = new URL(request.url);
  const rawQuery: Record<string, string> = {};
  searchParams.forEach((value, key) => {
    if (value !== "") rawQuery[key] = value;
  });

  const parsed = MarketQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    return jsonError({
      code: "INVALID_QUERY_PARAMETERS",
      message: "Invalid market filter parameters.",
      status: 400,
      rateLimit: rl,
      details: parsed.error.flatten().fieldErrors,
    });
  }

  try {
    const dataset = await getMarketData({
      gpuModel: parsed.data.gpuModel,
      minVramGb: parsed.data.minVram,
      maxHourlyPriceUsd: parsed.data.maxPrice,
      provider: parsed.data.provider,
      region: parsed.data.region,
      gpuCount: parsed.data.gpuCount,
      productCategory: parsed.data.category,
      availability: parsed.data.availability,
      sortBy: parsed.data.sortBy,
      limit: parsed.data.limit,
    });

    return NextResponse.json(dataset, {
      status: 200,
      headers: {
        ...PUBLIC_AGENT_HEADERS,
        ...buildRateLimitHeaders(rl),
      },
    });
  } catch {
    return jsonError({
      code: "MARKET_UNAVAILABLE",
      message: "Market synchronization service encountered an error.",
      status: 503,
      rateLimit: rl,
    });
  }
}
