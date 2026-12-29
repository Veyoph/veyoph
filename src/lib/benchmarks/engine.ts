import {
  formatProviderName,
  type NormalizedGpuOffer,
} from "@/lib/providers/types";
import type { StackModelChoiceId } from "@/lib/rentals/ai-templates";
import {
  calculateModelVram,
  MODEL_PRESETS,
  QUANTIZATION_OPTIONS,
  type ModelPreset,
  type ModelPresetId,
  type SizerQuantization,
} from "@/lib/sizing/llm-sizer";
import {
  computeEffectiveDeskFee,
  SPL_SETTLEMENT_REBATE_BPS,
  type HolderTierId,
} from "@/lib/token-utility";

export const BENCHMARK_BATCH_OPTIONS = [1, 4, 8, 16, 32] as const;
export type BenchmarkBatchSize = (typeof BENCHMARK_BATCH_OPTIONS)[number];

export const BENCHMARK_CONTEXT_OPTIONS = [4096, 8192, 16384, 32768, 65536] as const;

export type BenchmarkSortMode = "cost_per_1m" | "throughput" | "hourly_price";

export type BenchmarkModelId = Exclude<
  ModelPresetId,
  "flux-1-dev" | "custom"
>;

export interface BenchmarkGpuHardwareSpec {
  id: string;
  displayName: string;
  vendor: "Nvidia" | "AMD";
  vramPerGpuGb: number;
  memoryType: string;
  memoryBandwidthGBs: number;
  fp8OrBf16Tflops: number;
  supportsNativeFp8: boolean;
  allowedCounts: readonly number[];
  fallbackHourlyPerGpuUsd: number;
  matchTokens: readonly string[];
  excludeTokens?: readonly string[];
}

export const BENCHMARK_GPU_SPECS: readonly BenchmarkGpuHardwareSpec[] = [
  {
    id: "b200",
    displayName: "Nvidia B200",
    vendor: "Nvidia",
    vramPerGpuGb: 180,
    memoryType: "HBM3e",
    memoryBandwidthGBs: 8000,
    fp8OrBf16Tflops: 4500,
    supportsNativeFp8: true,
    allowedCounts: [1, 2, 4, 8],
    fallbackHourlyPerGpuUsd: 3.99,
    matchTokens: ["B200"],
  },
  {
    id: "h200",
    displayName: "Nvidia H200",
    vendor: "Nvidia",
    vramPerGpuGb: 141,
    memoryType: "HBM3e",
    memoryBandwidthGBs: 4800,
    fp8OrBf16Tflops: 1979,
    supportsNativeFp8: true,
    allowedCounts: [1, 2, 4, 8],
    fallbackHourlyPerGpuUsd: 2.8,
    matchTokens: ["H200"],
  },
  {
    id: "h100",
    displayName: "Nvidia H100",
    vendor: "Nvidia",
    vramPerGpuGb: 80,
    memoryType: "HBM3",
    memoryBandwidthGBs: 3350,
    fp8OrBf16Tflops: 1979,
    supportsNativeFp8: true,
    allowedCounts: [1, 2, 4, 8],
    fallbackHourlyPerGpuUsd: 1.73,
    matchTokens: ["H100"],
  },
  {
    id: "mi300x",
    displayName: "AMD MI300X",
    vendor: "AMD",
    vramPerGpuGb: 192,
    memoryType: "HBM3",
    memoryBandwidthGBs: 5300,
    fp8OrBf16Tflops: 2614,
    supportsNativeFp8: true,
    allowedCounts: [1, 2, 4, 8],
    fallbackHourlyPerGpuUsd: 2.45,
    matchTokens: ["MI300X", "MI300"],
  },
  {
    id: "a100-80",
    displayName: "Nvidia A100",
    vendor: "Nvidia",
    vramPerGpuGb: 80,
    memoryType: "HBM2e",
    memoryBandwidthGBs: 2039,
    fp8OrBf16Tflops: 312,
    supportsNativeFp8: false,
    allowedCounts: [1, 2, 4, 8],
    fallbackHourlyPerGpuUsd: 1.36,
    matchTokens: ["A100"],
  },
  {
    id: "l40s",
    displayName: "Nvidia L40S",
    vendor: "Nvidia",
    vramPerGpuGb: 48,
    memoryType: "GDDR6",
    memoryBandwidthGBs: 864,
    fp8OrBf16Tflops: 733,
    supportsNativeFp8: true,
    allowedCounts: [1, 2, 4, 8],
    fallbackHourlyPerGpuUsd: 0.79,
    matchTokens: ["L40S"],
  },
  {
    id: "rtx-6000-ada",
    displayName: "Nvidia RTX 6000 Ada",
    vendor: "Nvidia",
    vramPerGpuGb: 48,
    memoryType: "GDDR6",
    memoryBandwidthGBs: 960,
    fp8OrBf16Tflops: 730,
    supportsNativeFp8: true,
    allowedCounts: [1, 2, 4],
    fallbackHourlyPerGpuUsd: 0.76,
    matchTokens: ["6000 ADA", "RTX 6000"],
  },
  {
    id: "rtx-5090",
    displayName: "Nvidia RTX 5090",
    vendor: "Nvidia",
    vramPerGpuGb: 32,
    memoryType: "GDDR7",
    memoryBandwidthGBs: 1792,
    fp8OrBf16Tflops: 419,
    supportsNativeFp8: true,
    allowedCounts: [1, 2, 4, 8],
    fallbackHourlyPerGpuUsd: 0.69,
    matchTokens: ["5090"],
  },
  {
    id: "rtx-4090",
    displayName: "Nvidia RTX 4090",
    vendor: "Nvidia",
    vramPerGpuGb: 24,
    memoryType: "GDDR6X",
    memoryBandwidthGBs: 1008,
    fp8OrBf16Tflops: 330,
    supportsNativeFp8: true,
    allowedCounts: [1, 2, 4, 8],
    fallbackHourlyPerGpuUsd: 0.34,
    matchTokens: ["4090"],
  },
  {
    id: "rtx-3090",
    displayName: "Nvidia RTX 3090",
    vendor: "Nvidia",
    vramPerGpuGb: 24,
    memoryType: "GDDR6X",
    memoryBandwidthGBs: 936,
    fp8OrBf16Tflops: 142,
    supportsNativeFp8: false,
    allowedCounts: [1, 2, 4],
    fallbackHourlyPerGpuUsd: 0.14,
    matchTokens: ["3090"],
  },
] as const;

export interface ClosedApiBaseline {
  tierLabel: string;
  lowPer1MTokensUsd: number;
  referencePer1MTokensUsd: number;
  highPer1MTokensUsd: number;
}

export function getClosedApiBaseline(modelId: BenchmarkModelId): ClosedApiBaseline {
  switch (modelId) {
    case "deepseek-r1-671b":
      return {
        tierLabel: "Frontier Reasoning APIs",
        lowPer1MTokensUsd: 4.0,
        referencePer1MTokensUsd: 10.0,
        highPer1MTokensUsd: 15.0,
      };
    case "llama-3.3-70b":
    case "qwen-2.5-72b":
      return {
        tierLabel: "Closed 70B+ Frontier APIs",
        lowPer1MTokensUsd: 3.0,
        referencePer1MTokensUsd: 7.5,
        highPer1MTokensUsd: 15.0,
      };
    case "deepseek-r1-distill-32b":
    case "qwen-2.5-coder-32b":
    case "mistral-small-24b":
      return {
        tierLabel: "Closed Coding & Reasoning APIs",
        lowPer1MTokensUsd: 2.0,
        referencePer1MTokensUsd: 4.5,
        highPer1MTokensUsd: 10.0,
      };
    case "llama-3.1-8b":
      return {
        tierLabel: "Hosted Fast Instruct APIs",
        lowPer1MTokensUsd: 0.4,
        referencePer1MTokensUsd: 0.9,
        highPer1MTokensUsd: 2.4,
      };
  }
}

export const BENCHMARK_MODEL_PRESETS: readonly ModelPreset[] = MODEL_PRESETS.filter(
  (m): m is ModelPreset & { id: BenchmarkModelId } =>
    m.id !== "flux-1-dev" && m.id !== "custom"
);

export interface BenchmarkQueryInput {
  modelId: BenchmarkModelId;
  quantization: SizerQuantization;
  batchSize: BenchmarkBatchSize;
  contextTokens: number;
  sortBy: BenchmarkSortMode;
}

const VALID_MODEL_IDS = new Set<string>(
  BENCHMARK_MODEL_PRESETS.map((m) => m.id)
);
const VALID_QUANTS = new Set<string>(QUANTIZATION_OPTIONS.map((q) => q.id));
const VALID_BATCHES = new Set<number>(BENCHMARK_BATCH_OPTIONS);
const VALID_CONTEXTS = new Set<number>(BENCHMARK_CONTEXT_OPTIONS);

export function parseBenchmarkSearchParams(
  params: Record<string, string | string[] | undefined>
): BenchmarkQueryInput {
  const firstStr = (val: string | string[] | undefined): string =>
    Array.isArray(val) ? (val[0] ?? "") : (val ?? "");

  const rawModel = firstStr(params.model).trim().toLowerCase();
  const modelId: BenchmarkModelId = VALID_MODEL_IDS.has(rawModel)
    ? (rawModel as BenchmarkModelId)
    : "llama-3.3-70b";

  const defaultPreset = MODEL_PRESETS[0]!;
  const preset =
    BENCHMARK_MODEL_PRESETS.find((m) => m.id === modelId) ?? defaultPreset;

  const rawQuant = firstStr(params.quant).trim().toLowerCase();
  const quantization: SizerQuantization = VALID_QUANTS.has(rawQuant)
    ? (rawQuant as SizerQuantization)
    : preset.defaultQuantization;

  const rawBatch = Number(firstStr(params.batch));
  const batchSize: BenchmarkBatchSize = VALID_BATCHES.has(rawBatch)
    ? (rawBatch as BenchmarkBatchSize)
    : 16;

  const rawCtx = Number(firstStr(params.ctx));
  const contextTokens = VALID_CONTEXTS.has(rawCtx) ? rawCtx : 16384;

  const rawSort = firstStr(params.sort).trim().toLowerCase();
  const sortBy: BenchmarkSortMode =
    rawSort === "throughput" || rawSort === "hourly_price"
      ? rawSort
      : "cost_per_1m";

  return {
    modelId,
    quantization,
    batchSize,
    contextTokens,
    sortBy,
  };
}

export function buildBenchmarkQueryString(input: BenchmarkQueryInput): string {
  const sp = new URLSearchParams();
  sp.set("model", input.modelId);
  sp.set("quant", input.quantization);
  sp.set("batch", String(input.batchSize));
  sp.set("ctx", String(input.contextTokens));
  if (input.sortBy !== "cost_per_1m") {
    sp.set("sort", input.sortBy);
  }
  return sp.toString();
}

export function mapBenchmarkModelToStackChoice(
  modelId: BenchmarkModelId
): StackModelChoiceId {
  if (modelId === "deepseek-r1-671b") return "deepseek-r1-distill-32b";
  return modelId;
}

export interface BenchmarkHardwareRow {
  rowId: string;
  spec: BenchmarkGpuHardwareSpec;
  gpuCount: number;
  topologyLabel: string;
  totalVramGb: number;
  vramHeadroomGb: number;
  singleStreamTokPerSec: number;
  totalTokensPerSec: number;
  perUserTokensPerSec: number;
  tokensPerHourMillions: number;
  pricingSource: "live_orderbook" | "reference_floor";
  bestMarketOffer: NormalizedGpuOffer | null;
  bestMarketProviderLabel: string;
  bestDirectCryptoOffer: NormalizedGpuOffer | null;
  bestDirectCryptoProviderLabel: string | null;
  hourlyComputeUsd: number;
  usdcEffectiveHourlyUsd: number;
  splEffectiveHourlyUsd: number;
  usdcCostPer1MTokensUsd: number;
  splCostPer1MTokensUsd: number;
  savingsVsClosedReferencePct: number;
  recommendedTemplateId: "vllm-openai" | "ollama-webui";
  recommendedStackModelId: StackModelChoiceId;
  recommendedDiskGb: number;
}

export interface BenchmarkSuiteResult {
  input: BenchmarkQueryInput;
  modelPreset: ModelPreset;
  quantLabel: string;
  requiredVramGb: number;
  activeWeightsGb: number;
  kvCacheGb: number;
  recommendedDiskGb: number;
  holderTierId: HolderTierId;
  usdcFeeBps: number;
  splFeeBps: number;
  splExtraRebateBps: number;
  closedApiBaseline: ClosedApiBaseline;
  rows: BenchmarkHardwareRow[];
}

function offerMatchesHardwareSpec(
  offer: NormalizedGpuOffer,
  spec: BenchmarkGpuHardwareSpec
): boolean {
  const upper = offer.gpu_model.toUpperCase();
  if (
    spec.excludeTokens &&
    spec.excludeTokens.some((ex) => upper.includes(ex))
  ) {
    return false;
  }
  if (!spec.matchTokens.some((tok) => upper.includes(tok))) {
    return false;
  }
  // Ensure A100 40GB offers are not mistaken for A100 80GB
  if (offer.vram_per_gpu_gb < spec.vramPerGpuGb * 0.88) {
    return false;
  }
  return true;
}

function computeRooflineTokensPerSec(params: {
  spec: BenchmarkGpuHardwareSpec;
  gpuCount: number;
  activeWeightsGb: number;
  kvCachePerSeqGb: number;
  batchSize: number;
  quantization: SizerQuantization;
}): {
  singleStreamTokPerSec: number;
  totalTokensPerSec: number;
  perUserTokensPerSec: number;
} {
  const {
    spec,
    gpuCount,
    activeWeightsGb,
    kvCachePerSeqGb,
    batchSize,
    quantization,
  } = params;

  // Tensor-parallel all-reduce efficiency across PCIe / NVLink / xGMI
  const isHighSpeedInterconnect =
    spec.id === "h200" || spec.id === "h100" || spec.id === "mi300x";
  const tpStepRetention = isHighSpeedInterconnect ? 0.91 : 0.84;
  const tpEfficiency =
    gpuCount <= 1 ? 1.0 : Math.pow(tpStepRetention, Math.log2(gpuCount));

  const aggregateBandwidthGBs =
    spec.memoryBandwidthGBs * gpuCount * tpEfficiency;

  // Non-native FP8 on Ampere/Ampere-consumer incurs software dequant overhead
  const quantEfficiency =
    quantization === "fp8" && !spec.supportsNativeFp8
      ? 0.68
      : quantization === "q4_k_m" || quantization === "int4"
        ? 0.72
        : 0.76;

  const singleFootprintGb = Math.max(1.2, activeWeightsGb + kvCachePerSeqGb);
  const rawSingle =
    (aggregateBandwidthGBs / singleFootprintGb) * quantEfficiency;
  const singleStreamTokPerSec = Math.max(
    4,
    Math.round(rawSingle * 10) / 10
  );

  if (batchSize <= 1) {
    const rounded = Math.round(singleStreamTokPerSec);
    return {
      singleStreamTokPerSec: rounded,
      totalTokensPerSec: rounded,
      perUserTokensPerSec: rounded,
    };
  }

  // Continuous batching amortizes weight reads across B requests while KV reads scale with B
  const batchFootprintGb =
    activeWeightsGb + kvCachePerSeqGb * batchSize * 0.85;
  const bandwidthBoundBatchTokS =
    ((aggregateBandwidthGBs * batchSize) / Math.max(1.5, batchFootprintGb)) *
    quantEfficiency;

  // Compute / scheduler roofline saturation factor (calibrated to vLLM PagedAttention throughput)
  const saturationKnee = isHighSpeedInterconnect ? 26 : 19;
  const computeCeilingMultiplier =
    (batchSize * (1 + saturationKnee / 16)) /
    (1 + batchSize / saturationKnee);
  const computeBoundTokS = singleStreamTokPerSec * computeCeilingMultiplier;

  const blendedTotal = Math.min(bandwidthBoundBatchTokS, computeBoundTokS);
  const totalTokensPerSec = Math.max(
    Math.round(singleStreamTokPerSec),
    Math.round(blendedTotal / 5) * 5
  );
  const perUserTokensPerSec = Math.max(
    1,
    Math.round(totalTokensPerSec / batchSize)
  );

  return {
    singleStreamTokPerSec: Math.round(singleStreamTokPerSec),
    totalTokensPerSec,
    perUserTokensPerSec,
  };
}

export function calculateGpuBenchmarks(params: {
  input: BenchmarkQueryInput;
  offers: NormalizedGpuOffer[];
  holderTierId?: HolderTierId;
}): BenchmarkSuiteResult {
  const { input, offers, holderTierId = "open" } = params;

  // Size single-sequence VRAM first so KV cache scales cleanly with batch size
  const singleSeqSizing = calculateModelVram({
    presetId: input.modelId,
    workload: "inference",
    quantization: input.quantization,
    contextTokens: input.contextTokens,
    batchSize: 1,
    durationHours: 4,
  });

  // For vLLM PagedAttention, realistic average active context per concurrent slot is ~25% of max context
  const effectiveConcurrentKvSlots =
    input.batchSize <= 1 ? 1 : Math.max(1, Math.ceil(input.batchSize * 0.25));

  const batchedSizing = calculateModelVram({
    presetId: input.modelId,
    workload: "inference",
    quantization: input.quantization,
    contextTokens: input.contextTokens,
    batchSize: Math.min(16, effectiveConcurrentKvSlots),
    durationHours: 4,
  });

  const quantMeta =
    QUANTIZATION_OPTIONS.find((q) => q.id === input.quantization) ??
    QUANTIZATION_OPTIONS[0]!;

  const activeParamsB =
    batchedSizing.activeParameterCountBillions ||
    batchedSizing.parameterCountBillions;
  const activeWeightsGb =
    Math.round(activeParamsB * quantMeta.bytesPerParam * 100) / 100;
  const kvCachePerSeqGb = Math.max(0.15, singleSeqSizing.kvCacheGb * 0.35);

  const requiredVramGb = batchedSizing.totalRequiredVramGb;
  const usdcFeeBps = computeEffectiveDeskFee({
    tierId: holderTierId,
    settlementAsset: "USDC",
  }).effectiveFeeBps;
  const splFeeBps = computeEffectiveDeskFee({
    tierId: holderTierId,
    settlementAsset: "SPL",
  }).effectiveFeeBps;
  const closedApiBaseline = getClosedApiBaseline(input.modelId);
  const stackModelId = mapBenchmarkModelToStackChoice(input.modelId);

  const availableOffers = offers.filter(
    (o) => o.availability_status !== "unavailable" && o.hourly_price_usd > 0
  );

  const rows: BenchmarkHardwareRow[] = [];

  for (const spec of BENCHMARK_GPU_SPECS) {
    // Pick the smallest supported GPU count that satisfies total required VRAM
    const neededCount = spec.allowedCounts.find(
      (count) => count * spec.vramPerGpuGb >= requiredVramGb
    );
    if (!neededCount) continue;

    const totalVramGb = neededCount * spec.vramPerGpuGb;
    const vramHeadroomGb =
      Math.round((totalVramGb - requiredVramGb) * 10) / 10;

    const matchingSpecOffers = availableOffers.filter((o) =>
      offerMatchesHardwareSpec(o, spec)
    );

    // Exact multi-GPU offers or scaled per-GPU dedicated nodes
    const exactCountOffers = matchingSpecOffers
      .filter((o) => o.gpu_count === neededCount)
      .sort((a, b) => a.hourly_price_usd - b.hourly_price_usd);

    const perGpuScaledOffers = matchingSpecOffers
      .filter((o) => o.gpu_count === 1 && neededCount > 1)
      .sort((a, b) => a.price_per_gpu_usd - b.price_per_gpu_usd);

    const bestMarketOffer =
      exactCountOffers[0] ?? perGpuScaledOffers[0] ?? null;

    const directExactOffers = exactCountOffers.filter(
      (o) => o.provider === "vast" || o.provider === "vultr"
    );
    const bestDirectCryptoOffer = directExactOffers[0] ?? null;

    let hourlyComputeUsd: number;
    let pricingSource: "live_orderbook" | "reference_floor";

    if (exactCountOffers[0]) {
      hourlyComputeUsd = exactCountOffers[0].hourly_price_usd;
      pricingSource = "live_orderbook";
    } else if (perGpuScaledOffers[0]) {
      hourlyComputeUsd = perGpuScaledOffers[0].price_per_gpu_usd * neededCount;
      pricingSource = "live_orderbook";
    } else {
      hourlyComputeUsd = spec.fallbackHourlyPerGpuUsd * neededCount;
      pricingSource = "reference_floor";
    }

    hourlyComputeUsd = Math.round(hourlyComputeUsd * 1000) / 1000;

    const usdcEffectiveHourlyUsd =
      Math.round(hourlyComputeUsd * (1 + usdcFeeBps / 10_000) * 1000) / 1000;
    const splEffectiveHourlyUsd =
      Math.round(hourlyComputeUsd * (1 + splFeeBps / 10_000) * 1000) / 1000;

    const { singleStreamTokPerSec, totalTokensPerSec, perUserTokensPerSec } =
      computeRooflineTokensPerSec({
        spec,
        gpuCount: neededCount,
        activeWeightsGb,
        kvCachePerSeqGb,
        batchSize: input.batchSize,
        quantization: input.quantization,
      });

    const tokensPerHourMillions =
      (totalTokensPerSec * 3600) / 1_000_000;

    const usdcCostPer1MTokensUsd =
      Math.round((usdcEffectiveHourlyUsd / tokensPerHourMillions) * 100) / 100;
    const splCostPer1MTokensUsd =
      Math.round((splEffectiveHourlyUsd / tokensPerHourMillions) * 100) / 100;

    const rawSavingsPct =
      ((closedApiBaseline.referencePer1MTokensUsd - splCostPer1MTokensUsd) /
        closedApiBaseline.referencePer1MTokensUsd) *
      100;
    const savingsVsClosedReferencePct = Math.max(
      0,
      Math.min(98, Math.round(rawSavingsPct))
    );

    const topologyLabel =
      neededCount === 1
        ? `1x ${spec.displayName}`
        : `${neededCount}x ${spec.displayName} (TP${neededCount})`;

    rows.push({
      rowId: `${spec.id}-${neededCount}x`,
      spec,
      gpuCount: neededCount,
      topologyLabel,
      totalVramGb,
      vramHeadroomGb,
      singleStreamTokPerSec,
      totalTokensPerSec,
      perUserTokensPerSec,
      tokensPerHourMillions: Math.round(tokensPerHourMillions * 100) / 100,
      pricingSource,
      bestMarketOffer,
      bestMarketProviderLabel: bestMarketOffer
        ? formatProviderName(bestMarketOffer.provider)
        : "16-Cloud Reference",
      bestDirectCryptoOffer,
      bestDirectCryptoProviderLabel: bestDirectCryptoOffer
        ? formatProviderName(bestDirectCryptoOffer.provider)
        : null,
      hourlyComputeUsd,
      usdcEffectiveHourlyUsd,
      splEffectiveHourlyUsd,
      usdcCostPer1MTokensUsd,
      splCostPer1MTokensUsd,
      savingsVsClosedReferencePct,
      recommendedTemplateId:
        input.batchSize > 1 || neededCount > 1 ? "vllm-openai" : "ollama-webui",
      recommendedStackModelId: stackModelId,
      recommendedDiskGb: batchedSizing.recommendedDiskGb,
    });
  }

  rows.sort((a, b) => {
    if (input.sortBy === "throughput") {
      return b.totalTokensPerSec - a.totalTokensPerSec;
    }
    if (input.sortBy === "hourly_price") {
      return a.splEffectiveHourlyUsd - b.splEffectiveHourlyUsd;
    }
    return a.splCostPer1MTokensUsd - b.splCostPer1MTokensUsd;
  });

  return {
    input,
    modelPreset: batchedSizing.preset,
    quantLabel: quantMeta.shortLabel,
    requiredVramGb,
    activeWeightsGb,
    kvCacheGb: batchedSizing.kvCacheGb,
    recommendedDiskGb: batchedSizing.recommendedDiskGb,
    holderTierId,
    usdcFeeBps,
    splFeeBps,
    splExtraRebateBps: SPL_SETTLEMENT_REBATE_BPS,
    closedApiBaseline,
    rows,
  };
}
