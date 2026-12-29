import { calculateComputeCost } from "@/lib/calculator";
import {
  formatProviderName,
  type NormalizedGpuOffer,
  type ProviderId,
} from "@/lib/providers/types";

export interface DeskMatchCriteria {
  preferredGpuModel: string;
  gpuCount: number;
  minVramGb: number;
  rentalDurationHours: number;
  regionPreference: string | null;
  workloadCategory: string | null;
  /**
   * Only populated when the user explicitly opts into server-disclosed budgets.
   * For Zero-Knowledge Client-Sealed requests (default), this is null so the
   * engine matches strictly on technical specs and TCO without knowing the ceiling.
   */
  disclosedMaxBudgetUsd?: number | null;
}

export interface AutonomousMatchedQuote {
  offerId: string;
  providerId: ProviderId;
  providerDisplayName: string;
  providerOfferId: string;
  gpuModel: string;
  gpuCount: number;
  vramPerGpuGb: number;
  hourlyPriceUsd: number;
  totalEstimatedCostUsd: number;
  region: string;
  verifiedSourceUrl: string;
  matchTier: "exact_model" | "gpu_family" | "vram_compatible";
  provisioningCommand: string;
  matchNote: string;
}

function normalizeModelToken(model: string): string {
  return model.trim().toLowerCase().replace(/\s+/g, " ");
}

function extractGpuFamily(model: string): string {
  const norm = normalizeModelToken(model);
  if (norm.includes("b300")) return "b300";
  if (norm.includes("b200")) return "b200";
  if (norm.includes("h200")) return "h200";
  if (norm.includes("h100")) return "h100";
  if (norm.includes("a100")) return "a100";
  if (norm.includes("l40s")) return "l40s";
  if (norm.includes("l40")) return "l40";
  if (norm.includes("pro 6000")) return "pro_6000";
  if (norm.includes("6000 ada")) return "6000_ada";
  if (norm.includes("a6000")) return "a6000";
  if (norm.includes("5090")) return "5090";
  if (norm.includes("4090")) return "4090";
  if (norm.includes("3090")) return "3090";
  if (norm.includes("mi300x")) return "mi300x";
  if (norm.includes("a40")) return "a40";
  return norm;
}

function matchesRegionPreference(offerRegion: string, pref: string | null): boolean {
  if (!pref || !pref.trim()) return true;
  const p = pref.trim().toLowerCase();
  if (p === "any" || p === "global") return true;
  const r = offerRegion.toLowerCase();
  if (r.includes(p)) return true;

  if ((p.includes("north america") || p === "na" || p.includes("us")) &&
      (r.includes("us") || r.includes("united states") || r.includes("canada") || r.includes("texas") || r.includes("virginia") || r.includes("ca"))) {
    return true;
  }
  if ((p.includes("eu") || p.includes("europe")) &&
      (r.includes("eu") || r.includes("finland") || r.includes("france") || r.includes("germany") || r.includes("netherlands") || r.includes("norway") || r.includes("iceland") || r.includes("poland") || r.includes("se") || r.includes("fi") || r.includes("fr") || r.includes("de") || r.includes("nl"))) {
    return true;
  }
  return false;
}

export function buildNonCustodialDeployCommand(params: {
  provider: string;
  providerOfferId?: string;
  gpuModel: string;
  gpuCount: number;
  region?: string;
}): string {
  const providerNorm = params.provider.trim().toLowerCase();
  const rawOfferId = (params.providerOfferId ?? "").trim();
  const numericTail = rawOfferId.split(":").pop() || rawOfferId;
  const image = "pytorch/pytorch:2.5.1-cuda12.4-cudnn9-devel";
  const modelClean = params.gpuModel.replace(/[^a-zA-Z0-9 ._-]/g, "");
  const modelSlug = modelClean.toLowerCase().replace(/\s+/g, "-");

  if (providerNorm.includes("vast")) {
    const askId = /^\d+$/.test(numericTail) ? numericTail : "$VAST_OFFER_ID";
    return `curl -sS -X PUT "https://console.vast.ai/api/v0/asks/${askId}/" -H "Authorization: Bearer $VAST_API_KEY" -H "Content-Type: application/json" -d '{"client_id":"me","image":"${image}","disk":120,"runtype":"ssh"}'`;
  }

  if (providerNorm.includes("runpod")) {
    return `curl -sS -X POST "https://rest.runpod.io/v1/pods" -H "Authorization: Bearer $RUNPOD_API_KEY" -H "Content-Type: application/json" -d '{"name":"veyoph-pod","gpuTypeIds":["NVIDIA ${modelClean}"],"gpuCount":${params.gpuCount},"imageName":"runpod/pytorch:2.4.0-py3.11-cuda12.4.1-devel-ubuntu22.04","volumeInGb":120,"ports":["22/tcp","8888/http"]}'`;
  }

  if (providerNorm.includes("lambda")) {
    const lambdaType = `gpu_${params.gpuCount}x_${modelClean.toLowerCase().replace(/\s+/g, "_")}`;
    return `curl -sS -u "$LAMBDA_API_KEY:" -X POST "https://cloud.lambdalabs.com/api/v1/instance-operations/launch" -H "Content-Type: application/json" -d '{"region_name":"us-east-1","instance_type_name":"${lambdaType}","ssh_key_names":["default"]}'`;
  }

  if (providerNorm.includes("akash")) {
    return `provider-services tx deployment create veyoph-${params.gpuCount}x-${modelSlug}.sdl.yaml -y`;
  }

  if (providerNorm.includes("vultr")) {
    const planId =
      numericTail && (numericTail.startsWith("vcg-") || numericTail.startsWith("vbm-"))
        ? numericTail
        : `vcg-${modelSlug}`;
    const endpoint = planId.startsWith("vbm-") ? "bare-metals" : "instances";
    return `curl -sS -X POST "https://api.vultr.com/v2/${endpoint}" -H "Authorization: Bearer $VULTR_API_KEY" -H "Content-Type: application/json" -d '{"region":"ewr","plan":"${planId}","os_id":1743,"label":"veyoph-gpu"}'`;
  }

  if (providerNorm.includes("scaleway")) {
    return `curl -sS -X POST "https://api.scaleway.com/instance/v1/zones/fr-par-2/servers" -H "X-Auth-Token: $SCW_SECRET_KEY" -H "Content-Type: application/json" -d '{"name":"veyoph-gpu","commercial_type":"${modelClean.replace(/\s+/g, "-")}-${params.gpuCount}","image":"ubuntu_jammy_gpu_os_12"}'`;
  }

  if (providerNorm.includes("cudo")) {
    return `curl -sS -X POST "https://rest.compute.cudo.org/v1/projects/$CUDO_PROJECT/vm" -H "Authorization: Bearer $CUDO_API_KEY" -H "Content-Type: application/json" -d '{"vmId":"veyoph-vm","gpuModel":"${modelClean}","gpus":${params.gpuCount},"bootDisk":{"sizeGib":120,"imageId":"ubuntu-2204-nvidia"}}'`;
  }

  if (providerNorm.includes("crusoe")) {
    return `curl -sS -X POST "https://api.crusoecloud.com/v1alpha5/projects/$CRUSOE_PROJECT/compute/vms/instances" -H "Authorization: Bearer $CRUSOE_TOKEN" -H "Content-Type: application/json" -d '{"name":"veyoph-vm","type":"${modelSlug}.${params.gpuCount}x"}'`;
  }

  if (providerNorm.includes("hyperstack")) {
    return `curl -sS -X POST "https://infrahub-api.nexgencloud.com/v1/core/virtual-machines" -H "api_key: $HYPERSTACK_API_KEY" -H "Content-Type: application/json" -d '{"name":"veyoph-vm","environment_name":"default","image_name":"Ubuntu Server 22.04 LTS R535 CUDA 12.2","flavor_name":"${numericTail || `n3-${modelSlug}x${params.gpuCount}`}","key_name":"default"}'`;
  }

  if (providerNorm.includes("massed")) {
    return `curl -sS -X POST "https://api.massedcompute.com/v1/instances" -H "Authorization: Bearer $MASSED_API_KEY" -H "Content-Type: application/json" -d '{"instance_type":"${numericTail || `gpu_${params.gpuCount}x_${modelSlug}`}","image":"ubuntu_22_04_cuda_12_4","ssh_key_names":["default"]}'`;
  }

  if (providerNorm.includes("paperspace")) {
    return `curl -sS -X POST "https://api.paperspace.com/v1/machines" -H "Authorization: Bearer $PAPERSPACE_API_KEY" -H "Content-Type: application/json" -d '{"machineType":"${numericTail || modelClean}","region":"East Coast (NY2)","templateId":"ubuntu-22-04-ml-in-a-box","size":100,"assignPublicIp":true}'`;
  }

  if (providerNorm.includes("denvr")) {
    return `curl -sS -X POST "https://api.denvrdata.com/v1/servers/virtual" -H "Authorization: Bearer $DENVR_API_KEY" -H "Content-Type: application/json" -d '{"name":"veyoph-vm","hardware_package":"${numericTail || `${modelSlug}_${params.gpuCount}x`}","os_image":"ubuntu-22.04-cuda-12.4"}'`;
  }

  if (providerNorm.includes("verda")) {
    return `curl -sS -X POST "https://api.verda.com/v1/instances" -H "Authorization: Bearer $VERDA_API_KEY" -H "Content-Type: application/json" -d '{"instance_type":"${numericTail || `${params.gpuCount}${modelSlug}`}","image":"ubuntu-22.04-cuda-12.4","hostname":"veyoph-gpu","ssh_key_ids":["$VERDA_SSH_KEY_ID"]}'`;
  }

  if (providerNorm.includes("digitalocean")) {
    return `curl -sS -X POST "https://api.digitalocean.com/v2/droplets" -H "Authorization: Bearer $DIGITALOCEAN_TOKEN" -H "Content-Type: application/json" -d '{"name":"veyoph-gpu","region":"tor1","size":"${numericTail || `gpu-${modelSlug}x${params.gpuCount}`}","image":"gpu-h100x1-base","ssh_keys":["$DO_SSH_KEY_FINGERPRINT"]}'`;
  }

  if (providerNorm.includes("boostrun") || providerNorm.includes("boost run")) {
    return `curl -sS -X POST "https://api.boostrun.com/v1/instances" -H "Authorization: Bearer $BOOSTRUN_API_KEY" -H "Content-Type: application/json" -d '{"name":"veyoph-gpu","instance_type":"${numericTail || `${params.gpuCount}x_${modelSlug}`}","image":"ubuntu-22.04-cuda-12.4","ssh_key_names":["default"]}'`;
  }

  if (providerNorm.includes("excesssupply") || providerNorm.includes("shadeform")) {
    return `curl -sS -X POST "https://api.shadeform.ai/v1/instances/create" -H "X-API-KEY: $SHADEFORM_API_KEY" -H "Content-Type: application/json" -d '{"cloud":"excesssupply","region":"us-east","shade_instance_type":"${numericTail || `${modelClean.replace(/\s+/g, "")}_${params.gpuCount}x`}","name":"veyoph-gpu"}'`;
  }

  return `curl -sS "https://veyoph.fun/api/v1/agent/offers?model=${encodeURIComponent(modelClean)}&limit=3"`;
}

function computeCandidatePricing(
  offer: NormalizedGpuOffer,
  requestedGpus: number,
  durationHours: number
): {
  allocatedGpuCount: number;
  hourlyTotalUsd: number;
  totalEstimatedCostUsd: number;
  multiNodeCount: number;
} | null {
  if (offer.hourly_price_usd <= 0 || offer.price_per_gpu_usd <= 0) {
    return null;
  }

  let allocatedGpuCount = requestedGpus;
  let hourlyTotalUsd = 0;
  let multiNodeCount = 1;

  if (offer.gpu_count === requestedGpus) {
    allocatedGpuCount = offer.gpu_count;
    hourlyTotalUsd = offer.hourly_price_usd;
  } else if (offer.gpu_count > requestedGpus) {
    // Fixed larger bundle (e.g. 8x node when 4x requested)
    allocatedGpuCount = offer.gpu_count;
    hourlyTotalUsd = offer.hourly_price_usd;
  } else if (offer.gpu_count === 1 && offer.provider !== "vast") {
    // Elastic cloud catalog per-GPU SKU
    allocatedGpuCount = requestedGpus;
    hourlyTotalUsd = Math.round(offer.price_per_gpu_usd * requestedGpus * 10000) / 10000;
  } else {
    // Multi-host composition across verified dedicated nodes
    multiNodeCount = Math.ceil(requestedGpus / Math.max(1, offer.gpu_count));
    allocatedGpuCount = multiNodeCount * Math.max(1, offer.gpu_count);
    hourlyTotalUsd = Math.round(offer.hourly_price_usd * multiNodeCount * 10000) / 10000;
  }

  const hourlyPerGpuEffective =
    Math.round((hourlyTotalUsd / allocatedGpuCount) * 10000) / 10000;

  const tco = calculateComputeCost({
    gpuModel: offer.gpu_model,
    gpuCount: allocatedGpuCount,
    durationHours,
    hourlyPricePerGpuUsd: hourlyPerGpuEffective,
    storageGb: 120,
    storageCostPerGbMonthUsd: offer.storage_cost_per_gb_month_usd ?? 0,
    egressGb: 0,
    egressCostPerGbUsd: offer.egress_cost_per_gb_usd ?? 0,
    additionalFlatFeesUsd: 0,
    priceFetchedAt: offer.fetched_at,
  });

  return {
    allocatedGpuCount,
    hourlyTotalUsd: Math.round(hourlyTotalUsd * 10000) / 10000,
    totalEstimatedCostUsd: tco.estimatedTotalCostUsd,
    multiNodeCount,
  };
}

/**
 * Deterministic, sub-millisecond multi-cloud matching engine.
 * Selects up to `maxQuotes` verified live GPU offers across the 16 indexed networks
 * without any human operator intervention and without reading client-sealed budgets.
 */
export function matchLiveOffersForDeskRequest(
  allOffers: NormalizedGpuOffer[],
  criteria: DeskMatchCriteria,
  maxQuotes = 3
): AutonomousMatchedQuote[] {
  const available = allOffers.filter(
    (o) =>
      o.availability_status !== "unavailable" &&
      o.source_url.startsWith("https://")
  );
  if (available.length === 0) {
    return [];
  }

  const freshPool = available.filter((o) => !o.is_stale);
  const workingPool = freshPool.length > 0 ? freshPool : available;

  const wantAnyModel =
    !criteria.preferredGpuModel ||
    normalizeModelToken(criteria.preferredGpuModel) === "any compatible gpu";
  const targetNorm = normalizeModelToken(criteria.preferredGpuModel);
  const targetFamily = extractGpuFamily(criteria.preferredGpuModel);

  interface ScoredCandidate {
    quote: AutonomousMatchedQuote;
    tierRank: number;
    regionMatched: boolean;
    singleHostExact: boolean;
  }

  const candidates: ScoredCandidate[] = [];

  for (const offer of workingPool) {
    const offerNorm = normalizeModelToken(offer.gpu_model);
    const offerFamily = extractGpuFamily(offer.gpu_model);
    const meetsPerGpuVram = offer.vram_per_gpu_gb >= criteria.minVramGb;

    let matchTier: AutonomousMatchedQuote["matchTier"] | null = null;
    let tierRank = 99;

    if (wantAnyModel) {
      if (meetsPerGpuVram) {
        matchTier = "vram_compatible";
        tierRank = 1;
      }
    } else if (offerNorm === targetNorm && meetsPerGpuVram) {
      matchTier = "exact_model";
      tierRank = 1;
    } else if (offerFamily === targetFamily && meetsPerGpuVram) {
      matchTier = "gpu_family";
      tierRank = 2;
    } else if (meetsPerGpuVram) {
      matchTier = "vram_compatible";
      tierRank = 3;
    }

    if (!matchTier) continue;

    const pricing = computeCandidatePricing(
      offer,
      criteria.gpuCount,
      criteria.rentalDurationHours
    );
    if (!pricing) continue;

    if (
      typeof criteria.disclosedMaxBudgetUsd === "number" &&
      Number.isFinite(criteria.disclosedMaxBudgetUsd) &&
      criteria.disclosedMaxBudgetUsd > 0 &&
      pricing.totalEstimatedCostUsd > criteria.disclosedMaxBudgetUsd
    ) {
      continue;
    }

    const regionMatched = matchesRegionPreference(
      offer.region,
      criteria.regionPreference
    );

    const provisioningCommand = buildNonCustodialDeployCommand({
      provider: offer.provider,
      providerOfferId: offer.provider_offer_id || offer.id,
      gpuModel: offer.gpu_model,
      gpuCount: pricing.allocatedGpuCount,
      region: offer.region,
    });

    const precisionTag =
      offer.price_precision === "confirmed_offer"
        ? "Confirmed live host"
        : "Live catalog SKU";
    const topologyTag =
      pricing.multiNodeCount > 1
        ? `${pricing.multiNodeCount}x ${offer.gpu_count}-GPU nodes`
        : `${pricing.allocatedGpuCount}x GPU allocation`;

    const matchNote = `Autonomous match (${precisionTag} · ${topologyTag} · Offer ID ${offer.id}) | CLI: ${provisioningCommand}`;

    candidates.push({
      quote: {
        offerId: offer.id,
        providerId: offer.provider,
        providerDisplayName: formatProviderName(offer.provider),
        providerOfferId: offer.provider_offer_id || offer.id,
        gpuModel: offer.gpu_model,
        gpuCount: pricing.allocatedGpuCount,
        vramPerGpuGb: offer.vram_per_gpu_gb,
        hourlyPriceUsd: pricing.hourlyTotalUsd,
        totalEstimatedCostUsd: pricing.totalEstimatedCostUsd,
        region: offer.region,
        verifiedSourceUrl: offer.source_url,
        matchTier,
        provisioningCommand,
        matchNote,
      },
      tierRank,
      regionMatched,
      singleHostExact: pricing.multiNodeCount === 1,
    });
  }

  if (candidates.length === 0) {
    return [];
  }

  candidates.sort((a, b) => {
    if (a.tierRank !== b.tierRank) return a.tierRank - b.tierRank;
    if (a.regionMatched !== b.regionMatched) return a.regionMatched ? -1 : 1;
    if (a.singleHostExact !== b.singleHostExact)
      return a.singleHostExact ? -1 : 1;
    return a.quote.totalEstimatedCostUsd - b.quote.totalEstimatedCostUsd;
  });

  // Select top quotes while encouraging multi-cloud provider diversity
  const selected: AutonomousMatchedQuote[] = [];
  const usedOfferIds = new Set<string>();
  const usedProviders = new Set<ProviderId>();

  // First pass: best quote from distinct providers within the best available tierRank
  const bestTier = candidates[0]!.tierRank;
  for (const c of candidates) {
    if (selected.length >= maxQuotes) break;
    if (c.tierRank > bestTier + 1) continue;
    if (!usedProviders.has(c.quote.providerId)) {
      selected.push(c.quote);
      usedOfferIds.add(c.quote.offerId);
      usedProviders.add(c.quote.providerId);
    }
  }

  // Second pass: fill remaining slots up to maxQuotes strictly by rank & TCO
  for (const c of candidates) {
    if (selected.length >= maxQuotes) break;
    if (!usedOfferIds.has(c.quote.offerId)) {
      selected.push(c.quote);
      usedOfferIds.add(c.quote.offerId);
    }
  }

  return selected.sort(
    (a, b) => a.totalEstimatedCostUsd - b.totalEstimatedCostUsd
  );
}
