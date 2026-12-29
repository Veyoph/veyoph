import { checkAgentTieredRateLimit } from "@/lib/agent-rate-limit";
import { jsonAgent, jsonError } from "@/lib/http";
import {
  buildMarketCompareQuery,
  compareGpuOffers,
  MAX_API_COMPARE_OFFERS,
  parseCompareIdsParam,
  pickAutoSuggestedCompareOffers,
} from "@/lib/market/compare";
import { getMarketData } from "@/lib/providers/market-service";
import {
  SOLANA_MAINNET_CHAIN_ID,
  SOLANA_NETWORK_NAME,
} from "@/lib/solana";
import { resolveLiveTokenConfig } from "@/lib/token";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const liveToken = resolveLiveTokenConfig();
  const { rateLimit: rl, tierHeaders, holderTier } =
    await checkAgentTieredRateLimit({
      request,
      namespace: "agent:compare",
      endpointKind: "calculate",
    });

  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message: liveToken.isLaunched
        ? `Agent GPU compare rate limit exceeded. Pass X-Veyoph-Wallet with ${liveToken.ticker} on Solana Mainnet for up to 900 req/min.`
        : "Agent GPU compare rate limit exceeded. Pass X-Veyoph-Wallet (Base58 Solana address) for higher throughput.",
      status: 429,
      rateLimit: rl,
    });
  }

  const url = new URL(request.url);
  const requestedIds = parseCompareIdsParam(
    url.searchParams.get("ids") ?? url.searchParams.get("compare"),
    MAX_API_COMPARE_OFFERS
  );
  const durationHours = Math.max(
    1,
    Math.min(720, Math.round(Number(url.searchParams.get("hours")) || 24))
  );

  const dataset = await getMarketData({
    availability: "available_only",
    productCategory: "all_dedicated",
    sortBy: "price_per_gpu_asc",
    limit: 1500,
  });

  const byId = new Map(dataset.offers.map((o) => [o.id, o]));
  const matchedExplicit = requestedIds
    .map((id) => byId.get(id))
    .filter((o): o is NonNullable<typeof o> => Boolean(o));

  const selectedOffers =
    matchedExplicit.length > 0
      ? matchedExplicit
      : pickAutoSuggestedCompareOffers(dataset.offers, [], 3);

  const matrix = compareGpuOffers({
    offers: selectedOffers,
    durationHours,
    holderTierId: holderTier,
  });

  const compareIds = matrix.columns.map((c) => c.offer.id);
  const shareQuery = buildMarketCompareQuery(compareIds, matrix.durationHours);

  return jsonAgent(
    {
      object: "gpu_offer_comparison",
      selection_mode:
        matchedExplicit.length > 0 ? "explicit_ids" : "auto_curated_tiers",
      share_url: `https://veyoph.fun/market${shareQuery ? `?${shareQuery}` : ""}`,
      caller_holder_tier: matrix.holderTierId,
      duration_hours: matrix.durationHours,
      ...(liveToken.isLaunched
        ? {
            ecosystem_token: {
              symbol: liveToken.ticker,
              chain_id: SOLANA_MAINNET_CHAIN_ID,
              network: SOLANA_NETWORK_NAME,
              mint_address: liveToken.ca,
              launchpad_url: liveToken.buyUrl,
              extra_settlement_rebate_bps: matrix.splExtraRebateBps,
            },
          }
        : {}),
      fee_schedule: {
        usdc_or_sol_fee_bps: matrix.usdcFeeBps,
        ...(liveToken.isLaunched
          ? {
              spl_fee_bps: matrix.splFeeBps,
              spl_extra_rebate_bps: matrix.splExtraRebateBps,
            }
          : {}),
      },
      winners: {
        lowest_hourly_offer_id: matrix.winners.lowestHourlyOfferId,
        best_value_per_gb_offer_id: matrix.winners.bestValuePerGbOfferId,
        highest_vram_offer_id: matrix.winners.highestVramOfferId,
        best_direct_crypto_offer_id: matrix.winners.bestDirectCryptoOfferId,
      },
      market_synced_at: dataset.summary.lastSyncedAt,
      compared_offers: matrix.columns.map((col) => ({
        offer_id: col.offer.id,
        display_title: col.displayTitle,
        provider_id: col.offer.provider,
        provider_label: col.providerLabel,
        category_label: col.categoryLabel,
        region: col.offer.region,
        gpu_count: col.offer.gpu_count,
        vram_per_gpu_gb: col.offer.vram_per_gpu_gb,
        total_vram_gb: col.offer.total_vram_gb,
        cpu_cores: col.offer.cpu_cores,
        system_ram_gb: col.offer.system_ram_gb,
        disk_space_gb: col.offer.disk_space_gb,
        reliability_pct: col.reliabilityPct,
        direct_crypto_bootable: col.isDirectCrypto,
        settlement_label: col.settlementLabel,
        hourly_compute_usd: col.hourlyComputeUsd,
        price_per_gpu_hourly_usd: col.pricePerGpuHourlyUsd,
        price_per_gb_vram_hourly_usd: col.pricePerGbVramHourlyUsd,
        usdc_duration_total_usd: col.usdcDurationTotalUsd,
        ...(liveToken.isLaunched
          ? {
              spl_duration_total_usd: col.splDurationTotalUsd,
              spl_savings_usd: col.splSavingsUsd,
            }
          : {}),
        max_open_model_fit: col.workloadFit.label,
        workload_fit_detail: col.workloadFit.detail,
        badges: col.badges,
        source_url: col.offer.source_url,
      })),
    },
    200,
    rl,
    tierHeaders
  );
}
