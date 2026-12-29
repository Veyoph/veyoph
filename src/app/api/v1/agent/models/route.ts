import { jsonAgent, jsonError } from "@/lib/http";
import { getMarketData } from "@/lib/providers/market-service";
import { checkAgentTieredRateLimit } from "@/lib/agent-rate-limit";

export async function GET(request: Request) {
  const { rateLimit: rl, tierHeaders } = await checkAgentTieredRateLimit({
    request,
    namespace: "agent:models",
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

  try {
    const market = await getMarketData({});
    const grouped = new Map<
      string,
      {
        gpu_model: string;
        manufacturer: string;
        vram_per_gpu_gb: number;
        available_offer_count: number;
        min_price_per_gpu_usd: number;
        median_price_per_gpu_usd: number;
        providers: Set<string>;
      }
    >();

    const pricesByModel = new Map<string, number[]>();

    for (const offer of market.offers) {
      if (offer.availability_status === "unavailable") continue;
      const existing = grouped.get(offer.gpu_model);
      const list = pricesByModel.get(offer.gpu_model) ?? [];
      list.push(offer.price_per_gpu_usd);
      pricesByModel.set(offer.gpu_model, list);

      if (!existing) {
        grouped.set(offer.gpu_model, {
          gpu_model: offer.gpu_model,
          manufacturer: offer.manufacturer,
          vram_per_gpu_gb: offer.vram_per_gpu_gb,
          available_offer_count: 1,
          min_price_per_gpu_usd: offer.price_per_gpu_usd,
          median_price_per_gpu_usd: offer.price_per_gpu_usd,
          providers: new Set([offer.provider]),
        });
      } else {
        existing.available_offer_count += 1;
        existing.min_price_per_gpu_usd = Math.min(
          existing.min_price_per_gpu_usd,
          offer.price_per_gpu_usd
        );
        existing.providers.add(offer.provider);
      }
    }

    const models = Array.from(grouped.values())
      .map((item) => {
        const sorted = (pricesByModel.get(item.gpu_model) ?? []).sort(
          (a, b) => a - b
        );
        const mid = Math.floor(sorted.length / 2);
        const median =
          sorted.length % 2 === 1
            ? (sorted[mid] ?? item.min_price_per_gpu_usd)
            : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;

        return {
          gpu_model: item.gpu_model,
          manufacturer: item.manufacturer,
          vram_per_gpu_gb: item.vram_per_gpu_gb,
          available_offer_count: item.available_offer_count,
          min_price_per_gpu_usd: Math.round(item.min_price_per_gpu_usd * 10000) / 10000,
          median_price_per_gpu_usd: Math.round(median * 10000) / 10000,
          currency: "USD",
          providers: Array.from(item.providers),
        };
      })
      .sort((a, b) => a.min_price_per_gpu_usd - b.min_price_per_gpu_usd);

    return jsonAgent(
      {
        object: "gpu_model_catalog",
        read_only: true,
        generated_at: new Date().toISOString(),
        last_synced_at: market.summary.lastSyncedAt,
        count: models.length,
        data: models,
      },
      200,
      rl,
      tierHeaders
    );
  } catch {
    return jsonError({
      code: "AGENT_MODELS_UNAVAILABLE",
      message: "Unable to retrieve GPU model catalog.",
      status: 503,
      rateLimit: rl,
    });
  }
}
