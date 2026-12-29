import { checkAgentTieredRateLimit } from "@/lib/agent-rate-limit";
import { jsonAgent, jsonError } from "@/lib/http";
import { getMarketData } from "@/lib/providers/market-service";
import {
  buildSizerQueryString,
  parseSizerSearchParams,
  selectBalancedSizerOfferPool,
  sizeAndMatchLiveOffers,
} from "@/lib/sizing/llm-sizer";
import {
  SOLANA_MAINNET_CHAIN_ID,
  SOLANA_NETWORK_NAME,
} from "@/lib/solana";
import { resolveLiveTokenConfig } from "@/lib/token";

export const dynamic = "force-dynamic";

async function handleSizingRequest(
  request: Request,
  bodyParams: Record<string, string> = {}
) {
  const liveToken = resolveLiveTokenConfig();
  const { rateLimit: rl, tierHeaders, holderTier } =
    await checkAgentTieredRateLimit({
      request,
      namespace: "agent:size",
      endpointKind: "calculate",
    });

  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message: liveToken.isLaunched
        ? `Agent sizing rate limit exceeded. Pass X-Veyoph-Wallet with ${liveToken.ticker} on Solana Mainnet for up to 900 req/min.`
        : "Agent sizing rate limit exceeded. Pass X-Veyoph-Wallet (Base58 Solana address) for higher throughput.",
      status: 429,
      rateLimit: rl,
    });
  }

  const url = new URL(request.url);
  const rawParams: Record<string, string> = { ...bodyParams };
  url.searchParams.forEach((value, key) => {
    rawParams[key] = value;
  });

  const input = parseSizerSearchParams(rawParams);
  const limitRaw = Number(
    url.searchParams.get("limit") ?? rawParams.limit ?? "20"
  );
  const limit = Number.isFinite(limitRaw)
    ? Math.min(60, Math.max(1, Math.round(limitRaw)))
    : 20;

  const dataset = await getMarketData({
    availability: "available_only",
    productCategory: "all_dedicated",
    sortBy: "price_per_gpu_asc",
    limit: 1500,
  });

  const balancedOffers = selectBalancedSizerOfferPool(dataset.offers, 350);

  const result = sizeAndMatchLiveOffers({
    input,
    offers: balancedOffers,
    holderTierId: holderTier,
    limit,
  });

  const shareQuery = buildSizerQueryString(result.input);

  return jsonAgent(
    {
      object: "model_vram_sizing",
      share_url: `https://veyoph.fun/size?${shareQuery}`,
      caller_holder_tier: result.holderTierId,
      ...(liveToken.isLaunched
        ? {
            ecosystem_token: {
              symbol: liveToken.ticker,
              chain_id: SOLANA_MAINNET_CHAIN_ID,
              network: SOLANA_NETWORK_NAME,
              mint_address: liveToken.ca,
              launchpad_url: liveToken.buyUrl,
              extra_settlement_rebate_bps: result.splExtraRebateBps,
            },
          }
        : {}),
      input: result.input,
      vram_breakdown: {
        model_label: result.breakdown.preset.label,
        architecture: result.breakdown.preset.architecture,
        parameter_count_billions: result.breakdown.parameterCountBillions,
        active_parameter_count_billions:
          result.breakdown.activeParameterCountBillions,
        weights_gb: result.breakdown.weightsGb,
        kv_cache_gb: result.breakdown.kvCacheGb,
        kv_cache_label: result.breakdown.kvCacheLabel,
        training_overhead_gb: result.breakdown.trainingOverheadGb,
        overhead_and_headroom_gb: result.breakdown.overheadAndHeadroomGb,
        minimum_vram_gb: result.breakdown.minimumVramGb,
        total_required_vram_gb: result.breakdown.totalRequiredVramGb,
        recommended_disk_gb: result.breakdown.recommendedDiskGb,
        recommended_topology: result.breakdown.recommendedTopology,
        notes: result.breakdown.notes,
      },
      fee_schedule: {
        usdc_or_sol_fee_bps: result.usdcFeeBps,
        ...(liveToken.isLaunched
          ? {
              spl_fee_bps: result.splFeeBps,
              spl_extra_rebate_bps: result.splExtraRebateBps,
            }
          : {}),
      },
      market_snapshot: {
        synced_at: dataset.summary.lastSyncedAt,
        matched_providers_count: result.matchedProvidersCount,
        direct_crypto_matches_count: result.directCryptoMatchesCount,
        matches_returned: result.matches.length,
      },
      matches: result.matches.map((m) => ({
        provider: m.offer.provider,
        provider_display_name: m.providerDisplayName,
        offer_id: m.offer.id,
        provider_offer_id: m.offer.provider_offer_id,
        gpu_model: m.gpuDisplayName,
        fit_kind: m.fitKind,
        required_gpu_count: m.requiredGpuCount,
        vram_per_gpu_gb: m.offer.vram_per_gpu_gb,
        effective_total_vram_gb: m.effectiveTotalVramGb,
        vram_headroom_gb: m.vramHeadroomGb,
        region: m.offer.region,
        hourly_compute_usd: m.hourlyComputeUsd,
        usdc_total_usd: m.usdcTotalUsd,
        ...(liveToken.isLaunched
          ? {
              spl_total_usd: m.splTotalUsd,
              spl_extra_savings_usd: m.splExtraSavingsUsd,
              spl_total_savings_vs_open_usd: m.splTotalSavingsVsOpenUsd,
            }
          : {}),
        direct_crypto_bootable: m.directCryptoBootable,
      })),
    },
    200,
    rl,
    tierHeaders
  );
}

export async function GET(request: Request) {
  return handleSizingRequest(request);
}

export async function POST(request: Request) {
  let bodyParams: Record<string, string> = {};
  try {
    const raw = await request.json();
    if (raw && typeof raw === "object") {
      for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
        if (v !== undefined && v !== null) {
          bodyParams[k] = String(v);
        }
      }
    }
  } catch {
    /* Optional JSON body */
  }
  return handleSizingRequest(request, bodyParams);
}
