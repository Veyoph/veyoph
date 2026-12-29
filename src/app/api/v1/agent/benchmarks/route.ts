import { checkAgentTieredRateLimit } from "@/lib/agent-rate-limit";
import {
  buildBenchmarkQueryString,
  calculateGpuBenchmarks,
  parseBenchmarkSearchParams,
} from "@/lib/benchmarks/engine";
import { jsonAgent, jsonError } from "@/lib/http";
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
      namespace: "agent:benchmarks",
      endpointKind: "calculate",
    });

  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message: liveToken.isLaunched
        ? `Agent benchmarks rate limit exceeded. Pass X-Veyoph-Wallet with ${liveToken.ticker} on Solana Mainnet for up to 900 req/min.`
        : "Agent benchmarks rate limit exceeded. Pass X-Veyoph-Wallet (Base58 Solana address) for higher throughput.",
      status: 429,
      rateLimit: rl,
    });
  }

  const url = new URL(request.url);
  const rawParams: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    rawParams[key] = value;
  });

  const input = parseBenchmarkSearchParams(rawParams);

  const dataset = await getMarketData({
    availability: "available_only",
    productCategory: "all_dedicated",
    sortBy: "price_per_gpu_asc",
    limit: 1500,
  });

  const suite = calculateGpuBenchmarks({
    input,
    offers: dataset.offers,
    holderTierId: holderTier,
  });

  const shareQuery = buildBenchmarkQueryString(suite.input);

  return jsonAgent(
    {
      object: "gpu_inference_benchmarks",
      share_url: `https://veyoph.fun/benchmarks?${shareQuery}`,
      caller_holder_tier: suite.holderTierId,
      ...(liveToken.isLaunched
        ? {
            ecosystem_token: {
              symbol: liveToken.ticker,
              chain_id: SOLANA_MAINNET_CHAIN_ID,
              network: SOLANA_NETWORK_NAME,
              mint_address: liveToken.ca,
              launchpad_url: liveToken.buyUrl,
              extra_settlement_rebate_bps: suite.splExtraRebateBps,
            },
          }
        : {}),
      input: suite.input,
      workload_summary: {
        model_id: suite.modelPreset.id,
        model_label: suite.modelPreset.label,
        architecture: suite.modelPreset.architecture,
        quantization: suite.quantLabel,
        batch_size: suite.input.batchSize,
        context_tokens: suite.input.contextTokens,
        required_vram_gb: suite.requiredVramGb,
        active_weights_gb: suite.activeWeightsGb,
        kv_cache_gb: suite.kvCacheGb,
        recommended_disk_gb: suite.recommendedDiskGb,
      },
      closed_api_baseline: {
        tier_label: suite.closedApiBaseline.tierLabel,
        low_per_1m_tokens_usd: suite.closedApiBaseline.lowPer1MTokensUsd,
        reference_per_1m_tokens_usd:
          suite.closedApiBaseline.referencePer1MTokensUsd,
        high_per_1m_tokens_usd: suite.closedApiBaseline.highPer1MTokensUsd,
      },
      fee_schedule: {
        usdc_or_sol_fee_bps: suite.usdcFeeBps,
        ...(liveToken.isLaunched
          ? {
              spl_fee_bps: suite.splFeeBps,
              spl_extra_rebate_bps: suite.splExtraRebateBps,
            }
          : {}),
      },
      market_snapshot: {
        synced_at: dataset.summary.lastSyncedAt,
        compatible_configurations: suite.rows.length,
      },
      benchmarks: suite.rows.map((r) => ({
        row_id: r.rowId,
        topology_label: r.topologyLabel,
        gpu_model: r.spec.displayName,
        vendor: r.spec.vendor,
        gpu_count: r.gpuCount,
        vram_per_gpu_gb: r.spec.vramPerGpuGb,
        total_vram_gb: r.totalVramGb,
        vram_headroom_gb: r.vramHeadroomGb,
        memory_type: r.spec.memoryType,
        memory_bandwidth_gbs: r.spec.memoryBandwidthGBs,
        single_stream_tokens_per_sec: r.singleStreamTokPerSec,
        total_tokens_per_sec: r.totalTokensPerSec,
        per_user_tokens_per_sec: r.perUserTokensPerSec,
        millions_of_tokens_per_hour: r.tokensPerHourMillions,
        pricing_source: r.pricingSource,
        best_market_provider: r.bestMarketProviderLabel,
        best_market_offer_id: r.bestMarketOffer?.id ?? null,
        direct_crypto_bootable: Boolean(r.bestDirectCryptoOffer),
        direct_crypto_provider: r.bestDirectCryptoProviderLabel,
        direct_crypto_offer_id: r.bestDirectCryptoOffer?.id ?? null,
        hourly_compute_usd: r.hourlyComputeUsd,
        usdc_effective_hourly_usd: r.usdcEffectiveHourlyUsd,
        usdc_cost_per_1m_tokens_usd: r.usdcCostPer1MTokensUsd,
        ...(liveToken.isLaunched
          ? {
              spl_effective_hourly_usd: r.splEffectiveHourlyUsd,
              spl_cost_per_1m_tokens_usd: r.splCostPer1MTokensUsd,
            }
          : {}),
        savings_vs_closed_api_pct: r.savingsVsClosedReferencePct,
        recommended_template_id: r.recommendedTemplateId,
        templates_launch_url: `https://veyoph.fun/templates?category=openai_api&model=${r.recommendedStackModelId}`,
      })),
    },
    200,
    rl,
    tierHeaders
  );
}
