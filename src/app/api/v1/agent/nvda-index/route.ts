import { checkAgentTieredRateLimit } from "@/lib/agent-rate-limit";
import { jsonAgent, jsonError } from "@/lib/http";
import { buildNvdaPurchasingPowerIndex } from "@/lib/market/nvda-index";
import { getMarketData } from "@/lib/providers/market-service";
import { fetchSolanaPaymentSpotPrices } from "@/lib/rentals/spot-oracle";
import { resolveLiveTokenConfig } from "@/lib/token";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const liveToken = resolveLiveTokenConfig();
  const { rateLimit: rl, tierHeaders } = await checkAgentTieredRateLimit({
    request,
    namespace: "agent:nvda-index",
    endpointKind: "read",
  });

  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message: liveToken.isLaunched
        ? `Agent NVDAx index rate limit exceeded. Pass X-Veyoph-Wallet with ${liveToken.ticker} on Solana Mainnet for up to 600 req/min.`
        : "Agent NVDAx index rate limit exceeded. Pass X-Veyoph-Wallet (Base58 Solana address) for higher throughput.",
      status: 429,
      rateLimit: rl,
    });
  }

  const [spotPrices, dataset] = await Promise.all([
    fetchSolanaPaymentSpotPrices(),
    getMarketData({
      availability: "available_only",
      productCategory: "all_dedicated",
      sortBy: "price_per_gpu_asc",
      limit: 1500,
    }),
  ]);

  const indexPayload = buildNvdaPurchasingPowerIndex({
    nvdaUsd: spotPrices.NVDA,
    nvdaSource: spotPrices.nvdaSource,
    offers: dataset.offers,
    updatedAt: spotPrices.fetchedAt,
  });

  return jsonAgent(indexPayload, 200, rl, tierHeaders);
}
