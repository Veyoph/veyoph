import { checkAgentTieredRateLimit } from "@/lib/agent-rate-limit";
import { jsonAgent, jsonError } from "@/lib/http";
import {
  buildCrossCloudSpreadRadar,
  resolveArbitrageTierFilter,
} from "@/lib/market/arbitrage";
import { getMarketData } from "@/lib/providers/market-service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { rateLimit: rl, tierHeaders } = await checkAgentTieredRateLimit({
    request,
    namespace: "agent:spreads",
    endpointKind: "read",
  });

  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message:
        "Agent spreads rate limit exceeded. Pass X-Veyoph-Wallet (Base58 Solana address) for authenticated throughput.",
      status: 429,
      rateLimit: rl,
    });
  }

  const url = new URL(request.url);
  const rawTier = url.searchParams.get("tier");
  const rawHours = url.searchParams.get("hours");
  const rawCryptoOnly = url.searchParams.get("cryptoOnly");

  let durationHours = 24;
  if (rawHours !== null && rawHours.trim() !== "") {
    const parsed = Number(rawHours);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 720) {
      return jsonError({
        code: "INVALID_QUERY",
        message: "Query parameter 'hours' must be a number between 1 and 720.",
        status: 400,
        rateLimit: rl,
      });
    }
    durationHours = Math.round(parsed);
  }

  const tierFilter = resolveArbitrageTierFilter(rawTier);
  if (rawTier !== null && rawTier.trim() !== "" && (!tierFilter || tierFilter.length === 0)) {
    return jsonError({
      code: "INVALID_QUERY",
      message:
        "Unknown GPU tier filter. Supported tiers: b200_180gb, h200_141gb, h100_80gb, a100_80gb, l40s_48gb, rtx_5090_32gb, rtx_4090_24gb, rtx_3090_24gb.",
      status: 400,
      rateLimit: rl,
    });
  }

  const cryptoOnly =
    rawCryptoOnly === "true" ||
    rawCryptoOnly === "1" ||
    rawCryptoOnly === "yes";

  const dataset = await getMarketData({
    availability: "available_only",
    productCategory: "all_dedicated",
    sortBy: "price_per_gpu_asc",
    limit: 1500,
  });

  const payload = buildCrossCloudSpreadRadar({
    offers: dataset.offers,
    durationHours,
    cryptoOnly,
    tierFilter,
    updatedAt: dataset.summary.lastSyncedAt ?? new Date().toISOString(),
  });

  return jsonAgent(payload, 200, rl, tierHeaders);
}
