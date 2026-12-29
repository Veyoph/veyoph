import {
  formatProviderName,
  type NormalizedGpuOffer,
  type ProviderId,
} from "@/lib/providers/types";
import {
  computeEffectiveDeskFee,
  getTierSpecById,
  SPL_SETTLEMENT_REBATE_BPS,
  VEYOPH_TIERS,
  type HolderTierId,
} from "@/lib/token-utility";

export type SizerWorkloadMode = "inference" | "lora_finetune" | "full_finetune";

export type SizerQuantization = "bf16" | "fp8" | "q8_0" | "q4_k_m" | "int4";

export type ModelArchitectureKind = "dense_llm" | "moe_llm" | "diffusion";

export type ModelPresetId =
  | "llama-3.3-70b"
  | "deepseek-r1-distill-32b"
  | "qwen-2.5-coder-32b"
  | "qwen-2.5-72b"
  | "mistral-small-24b"
  | "llama-3.1-8b"
  | "flux-1-dev"
  | "deepseek-r1-671b"
  | "custom";

export const CONTEXT_WINDOW_OPTIONS = [
  4096,
  8192,
  16384,
  32768,
  65536,
  131072,
] as const;

export const BATCH_SIZE_OPTIONS = [1, 2, 4, 8, 16] as const;

export const RENTAL_DURATION_OPTIONS = [1, 4, 24, 168] as const;

export interface WorkloadOptionMeta {
  id: SizerWorkloadMode;
  label: string;
  shortLabel: string;
  description: string;
}

export const WORKLOAD_OPTIONS: readonly WorkloadOptionMeta[] = [
  {
    id: "inference",
    label: "Inference",
    shortLabel: "Inference",
    description: "Production token serving or image generation with KV/activation headroom.",
  },
  {
    id: "lora_finetune",
    label: "LoRA / QLoRA Fine-Tune",
    shortLabel: "LoRA Fine-Tune",
    description: "Low-rank adapter training (~2.5% trainable rank states + gradient checkpointing).",
  },
  {
    id: "full_finetune",
    label: "Full Fine-Tune",
    shortLabel: "Full Fine-Tune",
    description: "Full-parameter mixed-precision training with AdamW optimizer states & gradients.",
  },
] as const;

export interface QuantizationOptionMeta {
  id: SizerQuantization;
  label: string;
  shortLabel: string;
  bytesPerParam: number;
  kvBytesPerElem: number;
  qualityNote: string;
}

export const QUANTIZATION_OPTIONS: readonly QuantizationOptionMeta[] = [
  {
    id: "bf16",
    label: "FP16 / BF16",
    shortLabel: "FP16 / BF16",
    bytesPerParam: 2.0,
    kvBytesPerElem: 2.0,
    qualityNote: "Uncompressed 16-bit native weights (2.00 B/param).",
  },
  {
    id: "fp8",
    label: "FP8 / INT8",
    shortLabel: "FP8 / INT8",
    bytesPerParam: 1.0,
    kvBytesPerElem: 1.0,
    qualityNote: "8-bit tensor-core quantization + FP8 KV cache on Hopper/Ada/Blackwell (1.00 B/param).",
  },
  {
    id: "q8_0",
    label: "Q8_0",
    shortLabel: "Q8_0",
    bytesPerParam: 1.06,
    kvBytesPerElem: 2.0,
    qualityNote: "Near-lossless 8-bit block quantization for GGUF / llama.cpp (1.06 B/param).",
  },
  {
    id: "q4_k_m",
    label: "Q4_K_M",
    shortLabel: "Q4_K_M",
    bytesPerParam: 0.6,
    kvBytesPerElem: 2.0,
    qualityNote: "Sweet-spot 4-bit K-quant balancing perplexity and VRAM density (0.60 B/param).",
  },
  {
    id: "int4",
    label: "INT4 / AWQ",
    shortLabel: "INT4",
    bytesPerParam: 0.55,
    kvBytesPerElem: 2.0,
    qualityNote: "Compact 4-bit AWQ / GPTQ group quantization for maximum throughput (0.55 B/param).",
  },
] as const;

export interface ModelPreset {
  id: ModelPresetId;
  label: string;
  shortBadge: string;
  familyTag: string;
  parameterCountBillions: number;
  activeParameterCountBillions?: number;
  architecture: ModelArchitectureKind;
  hfRepo: string;
  defaultQuantization: SizerQuantization;
  defaultContextTokens: number;
  summary: string;
}

export const MODEL_PRESETS: readonly ModelPreset[] = [
  {
    id: "llama-3.3-70b",
    label: "Llama 3.3 70B",
    shortBadge: "70B",
    familyTag: "General Instruct",
    parameterCountBillions: 70,
    architecture: "dense_llm",
    hfRepo: "meta-llama/Llama-3.3-70B-Instruct",
    defaultQuantization: "q4_k_m",
    defaultContextTokens: 32768,
    summary: "Flagship open 70B instruct model with GQA-8 attention and 128K context.",
  },
  {
    id: "deepseek-r1-distill-32b",
    label: "DeepSeek R1 Distill 32B",
    shortBadge: "32B",
    familyTag: "Reasoning",
    parameterCountBillions: 32,
    architecture: "dense_llm",
    hfRepo: "deepseek-ai/DeepSeek-R1-Distill-Qwen-32B",
    defaultQuantization: "q4_k_m",
    defaultContextTokens: 32768,
    summary: "High-accuracy chain-of-thought reasoning model distilled onto a dense 32B backbone.",
  },
  {
    id: "qwen-2.5-coder-32b",
    label: "Qwen 2.5 Coder 32B",
    shortBadge: "32B",
    familyTag: "Code & Agents",
    parameterCountBillions: 32,
    architecture: "dense_llm",
    hfRepo: "Qwen/Qwen2.5-Coder-32B-Instruct",
    defaultQuantization: "q8_0",
    defaultContextTokens: 32768,
    summary: "Repository-scale code synthesis, multi-file editing, and tool-use 32B model.",
  },
  {
    id: "qwen-2.5-72b",
    label: "Qwen 2.5 72B",
    shortBadge: "72B",
    familyTag: "Multilingual",
    parameterCountBillions: 72,
    architecture: "dense_llm",
    hfRepo: "Qwen/Qwen2.5-72B-Instruct",
    defaultQuantization: "q4_k_m",
    defaultContextTokens: 32768,
    summary: "Dense 72B multilingual and structured JSON generation model with long-context GQA.",
  },
  {
    id: "mistral-small-24b",
    label: "Mistral Small 24B",
    shortBadge: "24B",
    familyTag: "Low Latency",
    parameterCountBillions: 24,
    architecture: "dense_llm",
    hfRepo: "mistralai/Mistral-Small-24B-Instruct-2501",
    defaultQuantization: "q8_0",
    defaultContextTokens: 32768,
    summary: "Fast single-GPU 24B instruct model tuned for low-latency agentic calls.",
  },
  {
    id: "llama-3.1-8b",
    label: "Llama 3.1 8B",
    shortBadge: "8B",
    familyTag: "Fast Edge",
    parameterCountBillions: 8,
    architecture: "dense_llm",
    hfRepo: "meta-llama/Llama-3.1-8B-Instruct",
    defaultQuantization: "bf16",
    defaultContextTokens: 32768,
    summary: "Compact 8B model ideal for high-concurrency serving and rapid LoRA fine-tuning.",
  },
  {
    id: "flux-1-dev",
    label: "Flux.1 Dev",
    shortBadge: "12B Image",
    familyTag: "Image Pipeline",
    parameterCountBillions: 12,
    architecture: "diffusion",
    hfRepo: "black-forest-labs/FLUX.1-dev",
    defaultQuantization: "bf16",
    defaultContextTokens: 4096,
    summary: "12B rectified-flow transformer image pipeline including T5-XXL + CLIP encoders.",
  },
  {
    id: "deepseek-r1-671b",
    label: "DeepSeek R1 671B MoE",
    shortBadge: "671B MoE",
    familyTag: "Frontier MoE",
    parameterCountBillions: 671,
    activeParameterCountBillions: 37,
    architecture: "moe_llm",
    hfRepo: "deepseek-ai/DeepSeek-R1",
    defaultQuantization: "q4_k_m",
    defaultContextTokens: 32768,
    summary: "Full 671B Mixture-of-Experts frontier reasoning model (37B active per token + MLA KV).",
  },
  {
    id: "custom",
    label: "Custom Model",
    shortBadge: "1B - 1000B",
    familyTag: "Custom Params",
    parameterCountBillions: 70,
    architecture: "dense_llm",
    hfRepo: "custom/checkpoint",
    defaultQuantization: "q4_k_m",
    defaultContextTokens: 32768,
    summary: "Specify any custom parameter count between 1B and 1000B for deterministic sizing.",
  },
] as const;

export interface SizerQueryInput {
  presetId: ModelPresetId;
  customParametersBillions?: number;
  workload: SizerWorkloadMode;
  quantization: SizerQuantization;
  contextTokens: number;
  batchSize: number;
  durationHours: number;
}

export interface RecommendedGpuTopology {
  gpuCount: 1 | 2 | 4 | 8 | 16;
  minVramPerGpuGb: number;
  totalClusterVramGb: number;
  configBadge: string;
  summaryLabel: string;
  suggestedGpuFamilies: string[];
  requiresMultiNodeOrDesk: boolean;
}

export interface ModelVramBreakdown {
  preset: ModelPreset;
  parameterCountBillions: number;
  activeParameterCountBillions: number;
  workload: SizerWorkloadMode;
  quantization: SizerQuantization;
  contextTokens: number;
  batchSize: number;
  weightsGb: number;
  kvCacheGb: number;
  kvCacheLabel: string;
  trainingOverheadGb: number;
  cudaAndSafetyGb: number;
  overheadAndHeadroomGb: number;
  minimumVramGb: number;
  totalRequiredVramGb: number;
  recommendedDiskGb: number;
  recommendedTopology: RecommendedGpuTopology;
  notes: string[];
}

export interface MatchedOfferTco {
  offer: NormalizedGpuOffer;
  providerDisplayName: string;
  gpuDisplayName: string;
  fitKind: "single_offer" | "multi_gpu_scale";
  requiredGpuCount: number;
  scaleMultiplier: number;
  effectiveTotalVramGb: number;
  vramHeadroomGb: number;
  vramUtilizationPct: number;
  hourlyComputeUsd: number;
  storageEstimateUsd: number;
  baseRuntimeUsd: number;
  usdcFeeBps: number;
  splFeeBps: number;
  usdcTotalUsd: number;
  splTotalUsd: number;
  splExtraSavingsUsd: number;
  splTotalSavingsVsOpenUsd: number;
  directCryptoBootable: boolean;
}

export interface ModelSizingResult {
  input: Required<SizerQueryInput>;
  breakdown: ModelVramBreakdown;
  holderTierId: HolderTierId;
  holderTierLabel: string;
  usdcFeeBps: number;
  splFeeBps: number;
  splExtraRebateBps: number;
  matches: MatchedOfferTco[];
  directCryptoMatchesCount: number;
  matchedProvidersCount: number;
  bestOverallMatch: MatchedOfferTco | null;
  bestDirectCryptoMatch: MatchedOfferTco | null;
}

const BRAND_CASING_REPLACEMENTS: ReadonlyArray<[RegExp, string]> = [
  [/\bNVIDIA\b/gi, "Nvidia"],
  [/\bVEYOPH\b/g, "Veyoph"],
  [/\bSOLANA MAINNET\b/gi, "Solana Mainnet"],
  [/\bVAST\.AI\b/gi, "Vast.ai"],
  [/\bVULTR\b/g, "Vultr"],
  [/\bRUNPOD\b/g, "Runpod"],
  [/\bAKASH\b/g, "Akash"],
  [/\bLAMBDA\b/g, "Lambda"],
  [/\bCRUSOE\b/g, "Crusoe"],
  [/\bSCALEWAY\b/g, "Scaleway"],
  [/\bCUDO\b/g, "Cudo"],
  [/\bHYPERSTACK\b/g, "Hyperstack"],
  [/\bPAPERSPACE\b/g, "Paperspace"],
  [/\bPONS\b/g, "Pons"],
];

/**
 * Normalizes upstream hardware/provider strings so brand names always use Title Case.
 */
export function formatBrandSafeText(input: string): string {
  let out = input;
  for (const [pattern, replacement] of BRAND_CASING_REPLACEMENTS) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

export function getModelPresetById(id: string | null | undefined): ModelPreset {
  const normalized = (id ?? "").trim().toLowerCase();
  const found = MODEL_PRESETS.find((preset) => preset.id === normalized);
  return found ?? MODEL_PRESETS[0]!;
}

export function getQuantizationMeta(quant: SizerQuantization): QuantizationOptionMeta {
  return (
    QUANTIZATION_OPTIONS.find((item) => item.id === quant) ??
    QUANTIZATION_OPTIONS[3]!
  );
}

export function parseSizerSearchParams(
  raw: Record<string, string | string[] | undefined | null>
): Required<SizerQueryInput> {
  const first = (key: string): string => {
    const val = raw[key];
    if (Array.isArray(val)) return (val[0] ?? "").trim();
    return typeof val === "string" ? val.trim() : "";
  };

  const rawModel = first("model").toLowerCase();
  const matchedPreset = MODEL_PRESETS.find((p) => p.id === rawModel);
  const preset = matchedPreset ?? MODEL_PRESETS[0]!;

  const rawParamsNum = Number(first("params"));
  const customParametersBillions =
    Number.isFinite(rawParamsNum) && rawParamsNum >= 1 && rawParamsNum <= 1000
      ? Math.round(rawParamsNum * 10) / 10
      : preset.id === "custom"
        ? 70
        : preset.parameterCountBillions;

  const rawMode = first("mode").toLowerCase();
  let workload: SizerWorkloadMode = "inference";
  if (rawMode === "lora" || rawMode === "lora_finetune" || rawMode === "qlora") {
    workload = "lora_finetune";
  } else if (rawMode === "full" || rawMode === "full_finetune" || rawMode === "finetune") {
    workload = "full_finetune";
  }

  const rawQuant = first("quant").toLowerCase();
  let quantization: SizerQuantization = preset.defaultQuantization;
  if (rawQuant === "bf16" || rawQuant === "fp16") {
    quantization = "bf16";
  } else if (rawQuant === "fp8" || rawQuant === "int8") {
    quantization = "fp8";
  } else if (rawQuant === "q8_0" || rawQuant === "q8") {
    quantization = "q8_0";
  } else if (rawQuant === "q4_k_m" || rawQuant === "q4") {
    quantization = "q4_k_m";
  } else if (rawQuant === "int4" || rawQuant === "awq" || rawQuant === "gptq") {
    quantization = "int4";
  }

  const rawCtx = Number(first("ctx"));
  const contextTokens =
    Number.isFinite(rawCtx) && rawCtx >= 1024 && rawCtx <= 262144
      ? Math.round(rawCtx)
      : preset.defaultContextTokens;

  const rawBatch = Number(first("batch"));
  const batchSize =
    Number.isFinite(rawBatch) && rawBatch >= 1 && rawBatch <= 64
      ? Math.round(rawBatch)
      : 1;

  const rawHours = Number(first("hours"));
  const durationHours =
    Number.isFinite(rawHours) && rawHours >= 1 && rawHours <= 720
      ? Math.round(rawHours)
      : 4;

  return {
    presetId: preset.id,
    customParametersBillions,
    workload,
    quantization,
    contextTokens,
    batchSize,
    durationHours,
  };
}

export function buildSizerQueryString(input: SizerQueryInput): string {
  const params = new URLSearchParams();
  params.set("model", input.presetId);
  if (
    input.presetId === "custom" &&
    typeof input.customParametersBillions === "number"
  ) {
    params.set("params", String(input.customParametersBillions));
  }
  params.set("quant", input.quantization);
  params.set("mode", input.workload);
  params.set("ctx", String(input.contextTokens));
  if (input.batchSize !== 1) {
    params.set("batch", String(input.batchSize));
  }
  params.set("hours", String(input.durationHours));
  return params.toString();
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function roundSavings(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value < 0.01) {
    return Math.round(value * 10000) / 10000;
  }
  return round2(value);
}

/**
 * Builds a balanced multi-cloud pool (~350 offers) so high-volume host marketplaces
 * (like Vast.ai consumer cards) never crowd out enterprise H100/A100/L40S rows across the other 11 clouds.
 */
export function selectBalancedSizerOfferPool(
  offers: NormalizedGpuOffer[],
  maxOffers = 350
): NormalizedGpuOffer[] {
  if (offers.length <= maxOffers) return offers;

  const nonVast: NormalizedGpuOffer[] = [];
  const vastSmall: NormalizedGpuOffer[] = [];
  const vastMid: NormalizedGpuOffer[] = [];
  const vastLarge: NormalizedGpuOffer[] = [];
  const vastCluster: NormalizedGpuOffer[] = [];
  const perProviderCap = new Map<ProviderId, number>();

  for (const offer of offers) {
    if (offer.provider !== "vast") {
      const count = perProviderCap.get(offer.provider) ?? 0;
      if (count < 45) {
        perProviderCap.set(offer.provider, count + 1);
        nonVast.push(offer);
      }
      continue;
    }
    if (offer.total_vram_gb > 80) {
      vastCluster.push(offer);
    } else if (offer.total_vram_gb >= 49) {
      vastLarge.push(offer);
    } else if (offer.total_vram_gb >= 25) {
      vastMid.push(offer);
    } else {
      vastSmall.push(offer);
    }
  }

  const remainingSlots = Math.max(80, maxOffers - nonVast.length);
  const perBucket = Math.max(20, Math.floor(remainingSlots / 4));

  const selectedVast = [
    ...vastCluster.slice(0, perBucket),
    ...vastLarge.slice(0, perBucket),
    ...vastMid.slice(0, perBucket),
    ...vastSmall.slice(0, perBucket),
  ];

  const merged = [...nonVast, ...selectedVast];
  merged.sort((a, b) => a.price_per_gpu_usd - b.price_per_gpu_usd);
  return merged.slice(0, maxOffers);
}

export function recommendMinimumGpuTopology(
  requiredVramGb: number
): RecommendedGpuTopology {
  if (requiredVramGb <= 16) {
    return {
      gpuCount: 1,
      minVramPerGpuGb: 16,
      totalClusterVramGb: 16,
      configBadge: "1x GPU · 16 GB+",
      summaryLabel: "1x 16 GB+ GPU (RTX 4080 / A4000 / T4)",
      suggestedGpuFamilies: ["RTX 4090", "RTX A4000", "L4"],
      requiresMultiNodeOrDesk: false,
    };
  }
  if (requiredVramGb <= 24) {
    return {
      gpuCount: 1,
      minVramPerGpuGb: 24,
      totalClusterVramGb: 24,
      configBadge: "1x GPU · 24 GB",
      summaryLabel: "1x 24 GB GPU (RTX 4090 / RTX 3090 / L4)",
      suggestedGpuFamilies: ["RTX 4090", "L4", "RTX A5000"],
      requiresMultiNodeOrDesk: false,
    };
  }
  if (requiredVramGb <= 32) {
    return {
      gpuCount: 1,
      minVramPerGpuGb: 32,
      totalClusterVramGb: 32,
      configBadge: "1x GPU · 32 GB+",
      summaryLabel: "1x 32 GB+ GPU (RTX 5090 / A100 40GB)",
      suggestedGpuFamilies: ["RTX 5090", "A100", "L40S"],
      requiresMultiNodeOrDesk: false,
    };
  }
  if (requiredVramGb <= 48) {
    return {
      gpuCount: 1,
      minVramPerGpuGb: 48,
      totalClusterVramGb: 48,
      configBadge: "1x GPU · 48 GB",
      summaryLabel: "1x 48 GB GPU (L40S / RTX 6000 Ada / A6000)",
      suggestedGpuFamilies: ["L40S", "RTX 6000 Ada", "RTX A6000"],
      requiresMultiNodeOrDesk: false,
    };
  }
  if (requiredVramGb <= 80) {
    return {
      gpuCount: 1,
      minVramPerGpuGb: 80,
      totalClusterVramGb: 80,
      configBadge: "1x GPU · 80 GB",
      summaryLabel: "1x 80 GB GPU (H100 / A100 80GB) or 2x 48 GB",
      suggestedGpuFamilies: ["H100", "A100", "L40S"],
      requiresMultiNodeOrDesk: false,
    };
  }
  if (requiredVramGb <= 141) {
    return {
      gpuCount: 2,
      minVramPerGpuGb: 80,
      totalClusterVramGb: 160,
      configBadge: "2x GPU · 160 GB (or 1x H200)",
      summaryLabel: "2x 80 GB GPUs (2x A100 / 2x H100) or 1x H200 141 GB",
      suggestedGpuFamilies: ["H200", "H100", "A100"],
      requiresMultiNodeOrDesk: false,
    };
  }
  if (requiredVramGb <= 160) {
    return {
      gpuCount: 2,
      minVramPerGpuGb: 80,
      totalClusterVramGb: 160,
      configBadge: "2x GPU · 160 GB",
      summaryLabel: "2x 80 GB GPUs (2x H100 / 2x A100) or 4x 48 GB",
      suggestedGpuFamilies: ["H100", "A100", "L40S"],
      requiresMultiNodeOrDesk: false,
    };
  }
  if (requiredVramGb <= 320) {
    return {
      gpuCount: 4,
      minVramPerGpuGb: 80,
      totalClusterVramGb: 320,
      configBadge: "4x GPU · 320 GB",
      summaryLabel: "4x 80 GB GPUs (4x H100 / 4x A100) or 2x B200",
      suggestedGpuFamilies: ["H100", "H200", "A100", "B200"],
      requiresMultiNodeOrDesk: false,
    };
  }
  if (requiredVramGb <= 640) {
    return {
      gpuCount: 8,
      minVramPerGpuGb: 80,
      totalClusterVramGb: 640,
      configBadge: "8x GPU · 640 GB",
      summaryLabel: "8x 80 GB GPUs (8x H100 / 8x A100) or 4x H200 141 GB",
      suggestedGpuFamilies: ["H100", "H200", "B200", "MI300X"],
      requiresMultiNodeOrDesk: false,
    };
  }
  if (requiredVramGb <= 1128) {
    return {
      gpuCount: 8,
      minVramPerGpuGb: 141,
      totalClusterVramGb: 1128,
      configBadge: "8x GPU · 1,128 GB+",
      summaryLabel: "8x H200 (1,128 GB) or 8x B200 (1,536 GB) Cluster",
      suggestedGpuFamilies: ["H200", "B200", "MI300X"],
      requiresMultiNodeOrDesk: true,
    };
  }
  return {
    gpuCount: 16,
    minVramPerGpuGb: 80,
    totalClusterVramGb: Math.ceil(requiredVramGb / 80) * 80,
    configBadge: "16x+ Multi-Node Cluster",
    summaryLabel: "Multi-node InfiniBand H100 / H200 / B200 Cluster via Private Desk",
    suggestedGpuFamilies: ["H200", "B200", "H100"],
    requiresMultiNodeOrDesk: true,
  };
}

/**
 * Deterministic VRAM estimator adapted from veyoph-sizing-engine/src/sizing.ts:
 * - Model weights from parameter count and quantization bytes/parameter
 * - GQA KV-cache scaling across layers, KV projection dim, context tokens, and batch size
 *   (with MLA active-parameter scaling for MoE models and latent/T5 workspace for Diffusion)
 * - Training states + activation memory for LoRA and Full Fine-Tune modes
 * - 1.5 GB CUDA runtime context + 15% allocator & fragmentation headroom
 */
export function calculateModelVram(input: SizerQueryInput): ModelVramBreakdown {
  const preset = getModelPresetById(input.presetId);
  const rawParams =
    preset.id === "custom"
      ? input.customParametersBillions ?? preset.parameterCountBillions
      : preset.parameterCountBillions;
  const parameterCountBillions = Math.min(1000, Math.max(1, rawParams));
  const activeParameterCountBillions =
    preset.id === "custom"
      ? parameterCountBillions
      : preset.activeParameterCountBillions ?? parameterCountBillions;

  const contextTokens = Math.min(
    262144,
    Math.max(1024, Math.round(input.contextTokens || 8192))
  );
  const batchSize = Math.min(64, Math.max(1, Math.round(input.batchSize || 1)));
  const quantMeta = getQuantizationMeta(input.quantization);
  const notes: string[] = [];

  // Full fine-tuning requires 16-bit master/forward weights even if a quantized option is clicked
  const effectiveWeightBytesPerParam =
    input.workload === "full_finetune"
      ? Math.max(2.0, quantMeta.bytesPerParam)
      : quantMeta.bytesPerParam;

  if (input.workload === "full_finetune" && quantMeta.bytesPerParam < 2.0) {
    notes.push(
      "Full Fine-Tune keeps 16-bit master weights (2.0 B/param) plus mixed-precision AdamW optimizer states; switch to LoRA Fine-Tune for quantized QLoRA training."
    );
  }

  let weightsBytes =
    parameterCountBillions * 1_000_000_000 * effectiveWeightBytesPerParam;

  // Diffusion pipelines like Flux.1 Dev co-load T5-XXL (~4.7B) + CLIP-L + VAE alongside the 12B DiT
  if (preset.architecture === "diffusion") {
    const encoderBytesPerParam = Math.min(2.0, Math.max(1.0, effectiveWeightBytesPerParam));
    weightsBytes += 4.9 * 1_000_000_000 * encoderBytesPerParam;
    notes.push(
      "Includes co-loaded T5-XXL + CLIP-L text encoders and VAE decoder alongside the 12B rectified-flow transformer."
    );
  }

  const weightsGb = weightsBytes / 1024 ** 3;

  let kvCacheGb = 0;
  let kvCacheLabel = "GQA KV Cache";

  if (preset.architecture === "diffusion") {
    kvCacheLabel = "Latent & Attention Workspace";
    const perBatchLatentGb = quantMeta.bytesPerParam <= 1.0 ? 0.95 : 1.45;
    const baseWorkspaceGb = quantMeta.bytesPerParam <= 1.0 ? 1.6 : 2.3;
    kvCacheGb = baseWorkspaceGb + batchSize * perBatchLatentGb;
  } else {
    // GQA KV-cache formula from veyoph-sizing-engine/src/sizing.ts
    const estimatedLayers =
      preset.architecture === "moe_llm"
        ? Math.min(80, Math.max(24, Math.round(14 * Math.pow(activeParameterCountBillions, 0.44))))
        : Math.max(24, Math.round(14 * Math.pow(parameterCountBillions, 0.42)));
    const kvHiddenDim = Math.max(
      512,
      Math.round(320 * Math.pow(activeParameterCountBillions, 0.34))
    );
    const kvBytes =
      2 *
      estimatedLayers *
      kvHiddenDim *
      contextTokens *
      batchSize *
      quantMeta.kvBytesPerElem;
    kvCacheGb = kvBytes / 1024 ** 3;

    if (preset.architecture === "moe_llm") {
      kvCacheLabel = "MLA / GQA KV Cache";
      notes.push(
        `All ${parameterCountBillions}B MoE expert weights stay resident in VRAM while KV cache scales with the ${activeParameterCountBillions}B active attention profile.`
      );
    }
  }

  let trainingOverheadGb = 0;
  if (input.workload === "lora_finetune") {
    const adapterStatesGb =
      (activeParameterCountBillions * 1_000_000_000 * 0.025 * 16) / 1024 ** 3;
    const contextFactor =
      preset.architecture === "diffusion" ? 1 : Math.sqrt(contextTokens / 4096);
    const activationsGb =
      activeParameterCountBillions *
      0.14 *
      contextFactor *
      Math.sqrt(batchSize);
    trainingOverheadGb = adapterStatesGb + activationsGb;
    notes.push(
      input.quantization === "q4_k_m" || input.quantization === "int4"
        ? "Sized for QLoRA: 4-bit frozen base weights + 16-bit LoRA rank adapters + gradient-checkpointed activations."
        : "Sized for LoRA: frozen base weights + ~2.5% trainable adapter states + gradient-checkpointed activations."
    );
  } else if (input.workload === "full_finetune") {
    const optimizerAndGradsGb =
      (parameterCountBillions * 1_000_000_000 * 14) / 1024 ** 3;
    const contextFactor =
      preset.architecture === "diffusion" ? 1 : Math.sqrt(contextTokens / 4096);
    const activationsGb =
      activeParameterCountBillions *
      0.25 *
      contextFactor *
      Math.sqrt(batchSize);
    trainingOverheadGb = optimizerAndGradsGb + activationsGb;
  }

  const cudaContextGb = 1.5;
  const rawRequiredGb =
    weightsGb + kvCacheGb + trainingOverheadGb + cudaContextGb;
  const safetyBufferGb = rawRequiredGb * 0.15;
  const cudaAndSafetyGb = cudaContextGb + safetyBufferGb;
  const overheadAndHeadroomGb = trainingOverheadGb + cudaAndSafetyGb;

  const minimumVramGb = round1(rawRequiredGb);
  const totalRequiredVramGb = round1(rawRequiredGb + safetyBufferGb);

  const recommendedDiskGb = Math.max(
    80,
    Math.ceil(
      (weightsGb * (input.workload === "full_finetune" ? 3.2 : 1.8) + 35) / 10
    ) * 10
  );

  const recommendedTopology = recommendMinimumGpuTopology(totalRequiredVramGb);

  notes.push(
    `Includes 1.5 GB CUDA runtime context and 15% memory-allocator safety buffer (${round1(cudaAndSafetyGb)} GB combined system headroom).`
  );

  return {
    preset,
    parameterCountBillions,
    activeParameterCountBillions,
    workload: input.workload,
    quantization: input.quantization,
    contextTokens,
    batchSize,
    weightsGb: round1(weightsGb),
    kvCacheGb: round1(kvCacheGb),
    kvCacheLabel,
    trainingOverheadGb: round1(trainingOverheadGb),
    cudaAndSafetyGb: round1(cudaAndSafetyGb),
    overheadAndHeadroomGb: round1(overheadAndHeadroomGb),
    minimumVramGb,
    totalRequiredVramGb,
    recommendedDiskGb,
    recommendedTopology,
    notes,
  };
}

const VALID_CLUSTER_GPU_COUNTS = [1, 2, 4, 8, 16] as const;

function pickScaledGpuCount(
  offer: NormalizedGpuOffer,
  requiredVramGb: number
): number | null {
  if (offer.vram_per_gpu_gb < 24 || offer.price_per_gpu_usd <= 0) {
    return null;
  }
  for (const candidateCount of VALID_CLUSTER_GPU_COUNTS) {
    if (candidateCount <= offer.gpu_count) continue;
    if (candidateCount % offer.gpu_count !== 0) continue;
    if (candidateCount * offer.vram_per_gpu_gb >= requiredVramGb) {
      return candidateCount;
    }
  }
  return null;
}

/**
 * Matches live NormalizedGpuOffer[] against a computed VRAM requirement and ranks by full TCO
 * over the selected duration, comparing USDC/SOL settlement vs SPL (-0.15% extra rebate + holder tier).
 */
export function sizeAndMatchLiveOffers(params: {
  input: SizerQueryInput;
  offers: NormalizedGpuOffer[];
  holderTierId?: HolderTierId | null;
  limit?: number;
}): ModelSizingResult {
  const normalizedInput: Required<SizerQueryInput> = {
    presetId: getModelPresetById(params.input.presetId).id,
    customParametersBillions:
      params.input.customParametersBillions ??
      getModelPresetById(params.input.presetId).parameterCountBillions,
    workload: params.input.workload,
    quantization: params.input.quantization,
    contextTokens: Math.min(
      262144,
      Math.max(1024, Math.round(params.input.contextTokens || 8192))
    ),
    batchSize: Math.min(64, Math.max(1, Math.round(params.input.batchSize || 1))),
    durationHours: Math.min(
      720,
      Math.max(1, Math.round(params.input.durationHours || 4))
    ),
  };

  const breakdown = calculateModelVram(normalizedInput);
  const tierSpec = getTierSpecById(params.holderTierId ?? "open");
  const holderTierId = tierSpec.id;

  const sampleUsdcFee = computeEffectiveDeskFee({
    tierId: holderTierId,
    settlementAsset: "USDC",
    budgetUsd: 1000,
  });
  const sampleSplFee = computeEffectiveDeskFee({
    tierId: holderTierId,
    settlementAsset: "SPL",
    budgetUsd: 1000,
  });

  const openTierFeeBps = VEYOPH_TIERS[0]!.deskFeeBps; // 100 bps (1.00%)
  const usdcFeeBps = sampleUsdcFee.effectiveFeeBps;
  const splFeeBps = sampleSplFee.effectiveFeeBps;
  const splExtraRebateBps =
    usdcFeeBps > splFeeBps ? usdcFeeBps - splFeeBps : SPL_SETTLEMENT_REBATE_BPS;

  const singleOfferMatches: MatchedOfferTco[] = [];
  const scaledClusterCandidates: MatchedOfferTco[] = [];
  const nativeBundleKeys = new Set<string>();

  for (const offer of params.offers) {
    if (offer.availability_status === "unavailable") continue;
    if (!Number.isFinite(offer.hourly_price_usd) || offer.hourly_price_usd <= 0) {
      continue;
    }

    if (offer.total_vram_gb >= breakdown.totalRequiredVramGb) {
      const storageRate = offer.storage_cost_per_gb_month_usd ?? 0;
      const storageEstimateUsd =
        storageRate > 0
          ? breakdown.recommendedDiskGb *
            storageRate *
            (normalizedInput.durationHours / 730)
          : 0;
      const baseRuntimeUsd =
        offer.hourly_price_usd * normalizedInput.durationHours +
        storageEstimateUsd;

      const openTotalUsd = baseRuntimeUsd * (1 + openTierFeeBps / 10_000);
      const usdcTotalUsd = baseRuntimeUsd * (1 + usdcFeeBps / 10_000);
      const splTotalUsd = baseRuntimeUsd * (1 + splFeeBps / 10_000);
      // Show explicit 0.15% SPL rail advantage (or exact fee delta) clearly
      const effectiveExtraSavings =
        usdcTotalUsd > splTotalUsd
          ? usdcTotalUsd - splTotalUsd
          : baseRuntimeUsd * (SPL_SETTLEMENT_REBATE_BPS / 10_000);

      nativeBundleKeys.add(
        `${offer.provider}:${offer.gpu_model}:${offer.gpu_count}`
      );

      singleOfferMatches.push({
        offer,
        providerDisplayName: formatProviderName(offer.provider),
        gpuDisplayName: formatBrandSafeText(offer.gpu_model),
        fitKind: "single_offer",
        requiredGpuCount: offer.gpu_count,
        scaleMultiplier: 1,
        effectiveTotalVramGb: offer.total_vram_gb,
        vramHeadroomGb: round1(
          offer.total_vram_gb - breakdown.totalRequiredVramGb
        ),
        vramUtilizationPct: Math.min(
          100,
          Math.round((breakdown.totalRequiredVramGb / offer.total_vram_gb) * 100)
        ),
        hourlyComputeUsd: round2(offer.hourly_price_usd),
        storageEstimateUsd: round2(storageEstimateUsd),
        baseRuntimeUsd: round2(baseRuntimeUsd),
        usdcFeeBps,
        splFeeBps,
        usdcTotalUsd: round2(usdcTotalUsd),
        splTotalUsd: round2(splTotalUsd),
        splExtraSavingsUsd: roundSavings(effectiveExtraSavings),
        splTotalSavingsVsOpenUsd: roundSavings(
          Math.max(0, openTotalUsd - splTotalUsd)
        ),
        directCryptoBootable:
          offer.provider === "vast" || offer.provider === "vultr",
      });
    } else {
      const scaledGpuCount = pickScaledGpuCount(
        offer,
        breakdown.totalRequiredVramGb
      );
      if (scaledGpuCount !== null) {
        const scaleMultiplier = scaledGpuCount / offer.gpu_count;
        const effectiveTotalVramGb = scaledGpuCount * offer.vram_per_gpu_gb;
        const hourlyComputeUsd = offer.price_per_gpu_usd * scaledGpuCount;
        const storageRate = offer.storage_cost_per_gb_month_usd ?? 0;
        const storageEstimateUsd =
          storageRate > 0
            ? breakdown.recommendedDiskGb *
              storageRate *
              (normalizedInput.durationHours / 730)
            : 0;
        const baseRuntimeUsd =
          hourlyComputeUsd * normalizedInput.durationHours + storageEstimateUsd;

        const openTotalUsd = baseRuntimeUsd * (1 + openTierFeeBps / 10_000);
        const usdcTotalUsd = baseRuntimeUsd * (1 + usdcFeeBps / 10_000);
        const splTotalUsd = baseRuntimeUsd * (1 + splFeeBps / 10_000);
        const effectiveExtraSavings =
          usdcTotalUsd > splTotalUsd
            ? usdcTotalUsd - splTotalUsd
            : baseRuntimeUsd * (SPL_SETTLEMENT_REBATE_BPS / 10_000);

        scaledClusterCandidates.push({
          offer,
          providerDisplayName: formatProviderName(offer.provider),
          gpuDisplayName: formatBrandSafeText(offer.gpu_model),
          fitKind: "multi_gpu_scale",
          requiredGpuCount: scaledGpuCount,
          scaleMultiplier,
          effectiveTotalVramGb,
          vramHeadroomGb: round1(
            effectiveTotalVramGb - breakdown.totalRequiredVramGb
          ),
          vramUtilizationPct: Math.min(
            100,
            Math.round(
              (breakdown.totalRequiredVramGb / effectiveTotalVramGb) * 100
            )
          ),
          hourlyComputeUsd: round2(hourlyComputeUsd),
          storageEstimateUsd: round2(storageEstimateUsd),
          baseRuntimeUsd: round2(baseRuntimeUsd),
          usdcFeeBps,
          splFeeBps,
          usdcTotalUsd: round2(usdcTotalUsd),
          splTotalUsd: round2(splTotalUsd),
          splExtraSavingsUsd: roundSavings(effectiveExtraSavings),
          splTotalSavingsVsOpenUsd: roundSavings(
            Math.max(0, openTotalUsd - splTotalUsd)
          ),
          directCryptoBootable: false,
        });
      }
    }
  }

  singleOfferMatches.sort((a, b) => {
    if (a.splTotalUsd !== b.splTotalUsd) {
      return a.splTotalUsd - b.splTotalUsd;
    }
    if (a.directCryptoBootable !== b.directCryptoBootable) {
      return a.directCryptoBootable ? -1 : 1;
    }
    return (b.offer.reliability_score ?? 0) - (a.offer.reliability_score ?? 0);
  });

  // Cap duplicate host listings per (provider, gpu_model, gpu_count) to top 3 cheapest hosts
  // so multi-cloud diversity across all 16 providers surfaces cleanly in the top results
  const perGroupCount = new Map<string, number>();
  const diverseSingleMatches: MatchedOfferTco[] = [];
  for (const item of singleOfferMatches) {
    const groupKey = `${item.offer.provider}:${item.offer.gpu_model}:${item.requiredGpuCount}`;
    const used = perGroupCount.get(groupKey) ?? 0;
    if (used >= 3) continue;
    perGroupCount.set(groupKey, used + 1);
    diverseSingleMatches.push(item);
  }

  // Deduplicate scaled cluster projections per (provider, gpu_model, requiredGpuCount)
  // and omit if a real native single_offer already exists for that exact bundle
  const seenScaledKeys = new Set<string>();
  const dedupedScaled: MatchedOfferTco[] = [];
  scaledClusterCandidates.sort((a, b) => a.splTotalUsd - b.splTotalUsd);

  for (const item of scaledClusterCandidates) {
    const key = `${item.offer.provider}:${item.offer.gpu_model}:${item.requiredGpuCount}`;
    if (nativeBundleKeys.has(key) || seenScaledKeys.has(key)) continue;
    seenScaledKeys.add(key);
    dedupedScaled.push(item);
  }

  // Always prefer native single-node live offers first; supplement with multi-GPU cluster
  // configurations when total Required VRAM > 80 GB or native offers are sparse
  const combined =
    diverseSingleMatches.length >= 24 && breakdown.totalRequiredVramGb <= 80
      ? diverseSingleMatches
      : [...diverseSingleMatches, ...dedupedScaled].sort((a, b) => {
          if (a.fitKind !== b.fitKind) {
            return a.fitKind === "single_offer" ? -1 : 1;
          }
          return a.splTotalUsd - b.splTotalUsd;
        });

  const maxResults = params.limit ?? 60;
  const matches = combined.slice(0, maxResults);

  const uniqueProviders = new Set<ProviderId>();
  for (const m of combined) {
    uniqueProviders.add(m.offer.provider);
  }

  const bestOverallMatch = matches[0] ?? null;
  const bestDirectCryptoMatch =
    singleOfferMatches.find((m) => m.directCryptoBootable) ?? null;

  return {
    input: normalizedInput,
    breakdown,
    holderTierId,
    holderTierLabel: tierSpec.label,
    usdcFeeBps,
    splFeeBps,
    splExtraRebateBps,
    matches,
    directCryptoMatchesCount: singleOfferMatches.filter(
      (m) => m.directCryptoBootable
    ).length,
    matchedProvidersCount: uniqueProviders.size,
    bestOverallMatch,
    bestDirectCryptoMatch,
  };
}

/**
 * Generates a ready-to-run serving / fine-tuning snippet for Pro Mode engineers
 * without using double-hyphens anywhere (uses Python / env configuration syntax).
 */
export function buildEngineQuickstartSnippet(
  breakdown: ModelVramBreakdown,
  gpuCount: number
): { title: string; code: string } {
  const tp = Math.max(1, gpuCount);
  if (breakdown.preset.architecture === "diffusion") {
    return {
      title: "Diffusers PyTorch Pipeline",
      code: `import torch\nfrom diffusers import FluxPipeline\n\npipe = FluxPipeline.from_pretrained("${breakdown.preset.hfRepo}", torch_dtype=torch.bfloat16)\npipe.to("cuda")`,
    };
  }
  if (breakdown.workload !== "inference") {
    return {
      title: "Unsloth / Axolotl Training Env",
      code: `MODEL_ID="${breakdown.preset.hfRepo}" \\\nMAX_SEQ_LEN=${breakdown.contextTokens} \\\nACCELERATE_NUM_PROCESSES=${tp} \\\npython train_${breakdown.workload === "lora_finetune" ? "lora" : "full"}.py`,
    };
  }
  return {
    title: "vLLM Python Engine Init",
    code: `from vllm import LLM\n\nllm = LLM(\n    model="${breakdown.preset.hfRepo}",\n    tensor_parallel_size=${tp},\n    max_model_len=${breakdown.contextTokens},\n)`,
  };
}
