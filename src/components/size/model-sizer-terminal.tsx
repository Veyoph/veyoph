"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Check,
  Coins,
  Copy,
  Cpu,
  HardDrive,
  Layers,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  Zap,
} from "lucide-react";
import {
  useAuthSession,
  useSolanaWallet,
} from "@/components/providers/app-providers";
import { useUiMode } from "@/components/providers/ui-mode-provider";
import { VastCryptoCheckoutModal } from "@/components/rentals/vast-crypto-checkout-modal";
import type {
  PaidVastPaymentAsset,
  VastPaymentAsset,
} from "@/lib/db/repository";
import type { MarketDataset } from "@/lib/providers/market-service";
import {
  formatProviderName,
  type NormalizedGpuOffer,
  type ProviderId,
} from "@/lib/providers/types";
import { recommendTemplateFromSizer } from "@/lib/rentals/ai-templates";
import {
  BATCH_SIZE_OPTIONS,
  buildEngineQuickstartSnippet,
  buildSizerQueryString,
  CONTEXT_WINDOW_OPTIONS,
  MODEL_PRESETS,
  QUANTIZATION_OPTIONS,
  RENTAL_DURATION_OPTIONS,
  sizeAndMatchLiveOffers,
  WORKLOAD_OPTIONS,
  type MatchedOfferTco,
  type ModelPresetId,
  type SizerQuantization,
  type SizerQueryInput,
  type SizerWorkloadMode,
} from "@/lib/sizing/llm-sizer";
import { resolveLiveTokenConfig } from "@/lib/token";
import { formatBpsPercent, type HolderTierId } from "@/lib/token-utility";

function formatContextShort(tokens: number): string {
  return `${Math.round(tokens / 1024)}K`;
}

function formatDurationLabel(hours: number): string {
  if (hours === 168) return "168h (7d)";
  if (hours === 24) return "24h (1d)";
  return `${hours}h`;
}

function formatUsd(amount: number): string {
  if (!Number.isFinite(amount)) return "$0.00";
  if (amount > 0 && amount < 0.01) {
    return `$${amount.toFixed(4)}`;
  }
  if (amount >= 1000) {
    return `$${amount.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  return `$${amount.toFixed(2)}`;
}

function mapWorkloadToDeskCategory(
  workload: SizerWorkloadMode,
  presetId: ModelPresetId,
): string {
  if (presetId === "flux-1-dev") return "Image / Video Generation";
  if (workload === "lora_finetune") return "Model Fine-Tuning / LoRA";
  if (workload === "full_finetune") return "Pre-training / Multi-Node";
  return "LLM Inference";
}

function mapGpuToDeskChoice(gpuName: string): string {
  const upper = gpuName.toUpperCase();
  if (upper.includes("H200")) return "H200";
  if (upper.includes("H100") && upper.includes("SXM")) return "H100 SXM";
  if (upper.includes("H100")) return "H100 PCIe";
  if (upper.includes("A100") && upper.includes("SXM")) return "A100 SXM";
  if (upper.includes("A100")) return "A100 PCIe";
  if (upper.includes("L40S")) return "L40S";
  if (upper.includes("6000 ADA")) return "RTX 6000 Ada";
  if (upper.includes("A6000")) return "RTX A6000";
  if (upper.includes("5090")) return "RTX 5090";
  if (upper.includes("4090")) return "RTX 4090";
  if (upper.includes("MI300")) return "MI300X";
  return "Any compatible GPU";
}

function buildDeskPrefillHref(
  match: MatchedOfferTco | null,
  requiredVramGb: number,
  fallbackGpuCount: number,
  durationHours: number,
  workload: SizerWorkloadMode,
  presetId: ModelPresetId,
  modelLabel: string,
  quantLabel: string,
): string {
  const params = new URLSearchParams();
  if (match) {
    params.set("gpu", mapGpuToDeskChoice(match.gpuDisplayName));
    params.set("vram", String(Math.ceil(match.offer.vram_per_gpu_gb)));
    params.set("count", String(match.requiredGpuCount));
    params.set("budget", String(Math.max(15, Math.ceil(match.usdcTotalUsd))));
  } else {
    params.set("gpu", "Any compatible GPU");
    params.set(
      "vram",
      String(Math.ceil(requiredVramGb / Math.max(1, fallbackGpuCount))),
    );
    params.set("count", String(fallbackGpuCount));
    params.set("budget", String(Math.max(50, Math.ceil(durationHours * 18))));
  }
  params.set("hours", String(durationHours));
  params.set("workload", mapWorkloadToDeskCategory(workload, presetId));
  params.set(
    "notes",
    `Sized on Veyoph /size for ${modelLabel} (${quantLabel}), ${requiredVramGb} GB total VRAM target.`,
  );
  return `/desk?${params.toString()}`;
}

function buildMarketPrefillHref(
  match: MatchedOfferTco | null,
  requiredVramGb: number,
): string {
  const params = new URLSearchParams();
  if (match) {
    params.set("provider", match.offer.provider);
    params.set(
      "minVram",
      String(
        match.fitKind === "single_offer"
          ? Math.floor(requiredVramGb)
          : Math.floor(match.offer.vram_per_gpu_gb),
      ),
    );
  } else {
    params.set("minVram", String(Math.floor(Math.min(80, requiredVramGb))));
  }
  return `/market?${params.toString()}`;
}

export function ModelSizerTerminal({
  initialDataset,
  initialInput,
}: {
  initialDataset: MarketDataset;
  initialInput: Required<SizerQueryInput>;
}) {
  const liveToken = resolveLiveTokenConfig();
  const { isLite, setUiMode } = useUiMode();
  const wallet = useSolanaWallet();
  const auth = useAuthSession();

  const visibleRails = useMemo<PaidVastPaymentAsset[]>(
    () =>
      liveToken.isLaunched
        ? ["USDC", "SOL", "SPL", "NVDA"]
        : ["USDC", "SOL", "NVDA"],
    [liveToken.isLaunched],
  );

  const [presetId, setPresetId] = useState<ModelPresetId>(
    initialInput.presetId,
  );
  const [customParamsB, setCustomParamsB] = useState<number>(
    initialInput.customParametersBillions,
  );
  const [workload, setWorkload] = useState<SizerWorkloadMode>(
    initialInput.workload,
  );
  const [quantization, setQuantization] = useState<SizerQuantization>(
    initialInput.quantization,
  );
  const [contextTokens, setContextTokens] = useState<number>(
    initialInput.contextTokens,
  );
  const [batchSize, setBatchSize] = useState<number>(initialInput.batchSize);
  const [durationHours, setDurationHours] = useState<number>(
    initialInput.durationHours,
  );

  const [onlyDirectCrypto, setOnlyDirectCrypto] = useState<boolean>(false);
  const [providerFilter, setProviderFilter] = useState<ProviderId | "all">(
    "all",
  );
  const [copiedShare, setCopiedShare] = useState<boolean>(false);
  const [copiedSnippet, setCopiedSnippet] = useState<boolean>(false);

  const [checkoutOffer, setCheckoutOffer] = useState<NormalizedGpuOffer | null>(
    null,
  );
  const [selectedRail, setSelectedRail] = useState<PaidVastPaymentAsset>(() =>
    liveToken.isLaunched ? "SPL" : "USDC",
  );
  const [checkoutInitialAsset, setCheckoutInitialAsset] =
    useState<VastPaymentAsset>(() => (liveToken.isLaunched ? "SPL" : "USDC"));
  const [customSizerHfRepo, setCustomSizerHfRepo] = useState<string>("");

  const activeTierId: HolderTierId = auth.tokenStanding?.tier.id ?? "open";

  const currentInput: SizerQueryInput = useMemo(
    () => ({
      presetId,
      customParametersBillions: customParamsB,
      workload,
      quantization,
      contextTokens,
      batchSize,
      durationHours,
    }),
    [
      presetId,
      customParamsB,
      workload,
      quantization,
      contextTokens,
      batchSize,
      durationHours,
    ],
  );

  const sizing = useMemo(
    () =>
      sizeAndMatchLiveOffers({
        input: currentInput,
        offers: initialDataset.offers,
        holderTierId: activeTierId,
        limit: 80,
      }),
    [currentInput, initialDataset.offers, activeTierId],
  );

  const shareQueryString = useMemo(
    () => buildSizerQueryString(sizing.input),
    [sizing.input],
  );

  const shareFullUrl = `https://veyoph.fun/size?${shareQueryString}`;

  useEffect(() => {
    if (typeof window === "undefined") return;
    const nextUrl = `${window.location.pathname}?${shareQueryString}`;
    window.history.replaceState(null, "", nextUrl);
  }, [shareQueryString]);

  const availableProvidersInMatches = useMemo(() => {
    const set = new Set<ProviderId>();
    for (const m of sizing.matches) {
      set.add(m.offer.provider);
    }
    return Array.from(set);
  }, [sizing.matches]);

  const filteredMatches = useMemo(() => {
    return sizing.matches.filter((item) => {
      if (onlyDirectCrypto && !item.directCryptoBootable) return false;
      if (providerFilter !== "all" && item.offer.provider !== providerFilter) {
        return false;
      }
      return true;
    });
  }, [sizing.matches, onlyDirectCrypto, providerFilter]);

  const handleSelectPreset = (id: ModelPresetId) => {
    const found = MODEL_PRESETS.find((p) => p.id === id);
    setPresetId(id);
    if (found && id !== "custom") {
      setQuantization(found.defaultQuantization);
      setContextTokens(found.defaultContextTokens);
    }
  };

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(shareFullUrl);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2200);
    } catch {
      /* Ignore clipboard denial */
    }
  };

  const openCryptoCheckout = (
    offer: NormalizedGpuOffer,
    asset: VastPaymentAsset = liveToken.isLaunched ? "SPL" : "USDC",
  ) => {
    setCheckoutInitialAsset(asset);
    setCheckoutOffer(offer);
  };

  const { breakdown } = sizing;
  const totalForBars = Math.max(
    0.1,
    breakdown.weightsGb + breakdown.kvCacheGb + breakdown.overheadAndHeadroomGb,
  );
  const weightsPct = Math.max(
    6,
    Math.round((breakdown.weightsGb / totalForBars) * 100),
  );
  const kvPct = Math.max(
    4,
    Math.round((breakdown.kvCacheGb / totalForBars) * 100),
  );
  const headroomPct = Math.max(4, 100 - weightsPct - kvPct);

  const engineSnippet = useMemo(
    () =>
      buildEngineQuickstartSnippet(
        breakdown,
        sizing.bestOverallMatch?.requiredGpuCount ??
          breakdown.recommendedTopology.gpuCount,
      ),
    [breakdown, sizing.bestOverallMatch],
  );

  const recommendedCheckoutStack = useMemo(
    () =>
      recommendTemplateFromSizer({
        presetId,
        workload,
      }),
    [presetId, workload],
  );

  const formatRailLabel = (rail: PaidVastPaymentAsset): string => {
    if (rail === "SPL") return liveToken.ticker || "SPL";
    if (rail === "NVDA") return "NVDAx";
    return rail;
  };

  const bestTotalForShare = sizing.bestOverallMatch
    ? liveToken.isLaunched
      ? sizing.bestOverallMatch.splTotalUsd
      : sizing.bestOverallMatch.usdcTotalUsd
    : 0;

  const sharePostText = `${breakdown.preset.label} (${breakdown.quantization.toUpperCase()}, ${formatContextShort(
    breakdown.contextTokens,
  )} ctx) needs ${breakdown.totalRequiredVramGb} GB VRAM.${
    sizing.bestOverallMatch
      ? ` Live match on Veyoph: ${sizing.bestOverallMatch.requiredGpuCount}x ${sizing.bestOverallMatch.gpuDisplayName} (${sizing.bestOverallMatch.providerDisplayName}) at ${formatUsd(bestTotalForShare)} for ${durationHours}h.`
      : ""
  }`;

  const shareXHref = `https://x.com/intent/tweet?text=${encodeURIComponent(
    sharePostText,
  )}&url=${encodeURIComponent(shareFullUrl)}`;
  const shareTelegramHref = `https://t.me/share/url?url=${encodeURIComponent(
    shareFullUrl,
  )}&text=${encodeURIComponent(sharePostText)}`;

  /* LITE MODE */
  if (isLite) {
    const litePrimaryMatch =
      sizing.bestDirectCryptoMatch ?? sizing.bestOverallMatch;
    const liteCheapestOverall = sizing.bestOverallMatch;
    const showSeparateCheapestNote =
      litePrimaryMatch &&
      liteCheapestOverall &&
      litePrimaryMatch.offer.id !== liteCheapestOverall.offer.id;

    return (
      <div className="mt-8 space-y-8">
        <section className="rounded-[4px] border border-[#1E3326] bg-[#09100C] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="font-mono text-[11px] uppercase tracking-wider text-[#51B67C]">
                Step 1 · Choose Model
              </span>
              <h2 className="mt-1 font-display text-xl font-semibold text-[#E5E9E4]">
                Which AI model do you want to run?
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setUiMode("pro")}
              className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#26382D] bg-[#0C120E] px-3 py-1.5 font-mono text-xs text-[#51B67C] hover:border-[#51B67C]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Switch to Pro Sizer
            </button>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {MODEL_PRESETS.map((preset) => {
              const active = preset.id === presetId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPreset(preset.id)}
                  className={`flex flex-col justify-between rounded-[4px] border p-4 text-left transition-all ${
                    active
                      ? "border-[#51B67C] bg-[#0E1D14] shadow-[0_0_0_1px_rgba(81,182,124,0.25)]"
                      : "border-[#1C2C22] bg-[#0B120E] hover:border-[#2F4B3A]"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-base font-semibold text-[#E5E9E4]">
                        {preset.label}
                      </span>
                      <span
                        className={`rounded-[2px] px-2 py-0.5 font-mono text-[11px] ${
                          active
                            ? "bg-[#16834B] font-semibold text-[#060907]"
                            : "bg-[#111B15] text-[#8F9D93]"
                        }`}
                      >
                        {preset.shortBadge}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#8F9D93]">
                      {preset.summary}
                    </p>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-[#16241B] pt-2 font-mono text-[11px] text-[#6E8075]">
                    <span>{preset.familyTag}</span>
                    <span>{preset.defaultQuantization.toUpperCase()}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {presetId === "custom" && (
            <div className="mt-4 rounded-[4px] border border-[#26382D] bg-[#0C140F] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label
                  htmlFor="lite-custom-params"
                  className="text-sm font-medium text-[#E5E9E4]"
                >
                  Custom Model Size:{" "}
                  <span className="font-mono text-[#51B67C]">
                    {customParamsB}B parameters
                  </span>
                </label>
                <input
                  id="lite-custom-params-num"
                  type="number"
                  min={1}
                  max={1000}
                  step={1}
                  value={customParamsB}
                  onChange={(e) =>
                    setCustomParamsB(
                      Math.min(1000, Math.max(1, Number(e.target.value) || 1)),
                    )
                  }
                  className="w-28 rounded-[2px] border border-[#26382D] bg-[#070B08] px-3 py-1.5 font-mono text-sm text-[#E5E9E4]"
                />
              </div>
              <input
                id="lite-custom-params"
                type="range"
                min={1}
                max={1000}
                step={1}
                value={customParamsB}
                onChange={(e) => setCustomParamsB(Number(e.target.value))}
                className="mt-3 w-full accent-[#51B67C]"
              />
            </div>
          )}

          <div className="mt-5 grid gap-4 border-t border-[#18261D] pt-5 sm:grid-cols-3">
            <div>
              <span className="block font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]">
                Goal / Workload
              </span>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {WORKLOAD_OPTIONS.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => setWorkload(w.id)}
                    className={`rounded-[3px] border px-3 py-1.5 text-xs font-medium transition-colors ${
                      workload === w.id
                        ? "border-[#51B67C] bg-[#16834B] font-semibold text-[#060907]"
                        : "border-[#223429] bg-[#0B120E] text-[#C5CEC8] hover:border-[#51B67C]"
                    }`}
                  >
                    {w.shortLabel}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]">
                Precision
              </span>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {QUANTIZATION_OPTIONS.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setQuantization(q.id)}
                    className={`rounded-[3px] border px-2.5 py-1.5 font-mono text-xs transition-colors ${
                      quantization === q.id
                        ? "border-[#51B67C] bg-[#16834B] font-semibold text-[#060907]"
                        : "border-[#223429] bg-[#0B120E] text-[#C5CEC8] hover:border-[#51B67C]"
                    }`}
                  >
                    {q.shortLabel}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]">
                Rental Time
              </span>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {RENTAL_DURATION_OPTIONS.map((hrs) => (
                  <button
                    key={hrs}
                    type="button"
                    onClick={() => setDurationHours(hrs)}
                    className={`rounded-[3px] border px-3 py-1.5 font-mono text-xs transition-colors ${
                      durationHours === hrs
                        ? "border-[#51B67C] bg-[#16834B] font-semibold text-[#060907]"
                        : "border-[#223429] bg-[#0B120E] text-[#C5CEC8] hover:border-[#51B67C]"
                    }`}
                  >
                    {formatDurationLabel(hrs)}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        <div className="grid gap-6 lg:grid-cols-12">
          <div className="rounded-[4px] border border-[#146B45] bg-[#08120C] p-6 lg:col-span-5">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#1E4B33] bg-[#0D1E14] px-3 py-1 font-mono text-xs text-[#51B67C]">
              <Sparkles className="h-3.5 w-3.5" />
              Deterministic VRAM Estimate
            </div>
            <h3 className="mt-4 font-display text-2xl font-semibold text-[#E5E9E4] sm:text-3xl">
              Fits comfortably in{" "}
              <span className="text-[#51B67C]">
                {breakdown.totalRequiredVramGb} GB VRAM
              </span>
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#8F9D93]">
              Recommended setup:{" "}
              <strong className="text-[#E5E9E4]">
                {breakdown.recommendedTopology.summaryLabel}
              </strong>
              .
            </p>

            <div className="mt-5 space-y-2.5 rounded-[3px] border border-[#1A2D22] bg-[#0A130E] p-4 font-mono text-xs">
              <div className="flex items-center justify-between text-[#C5CEC8]">
                <span>Model Weights ({quantization.toUpperCase()})</span>
                <span className="text-[#E5E9E4]">{breakdown.weightsGb} GB</span>
              </div>
              <div className="flex items-center justify-between text-[#C5CEC8]">
                <span>
                  {breakdown.kvCacheLabel} ({formatContextShort(contextTokens)})
                </span>
                <span className="text-[#E5E9E4]">{breakdown.kvCacheGb} GB</span>
              </div>
              <div className="flex items-center justify-between text-[#C5CEC8]">
                <span>System &amp; 15% Safety Headroom</span>
                <span className="text-[#E5E9E4]">
                  {breakdown.overheadAndHeadroomGb} GB
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-[#1D3125] pt-2 font-semibold text-[#51B67C]">
                <span>Total Recommended VRAM</span>
                <span>{breakdown.totalRequiredVramGb} GB</span>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="inline-flex items-center gap-1.5 rounded-[3px] border border-[#26382D] bg-[#0C120E] px-3 py-2 font-mono text-xs text-[#E5E9E4] hover:border-[#51B67C]"
              >
                {copiedShare ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#51B67C]" />
                    Link Copied
                  </>
                ) : (
                  <>
                    <Share2 className="h-3.5 w-3.5 text-[#51B67C]" />
                    Share Estimate
                  </>
                )}
              </button>
              <a
                href={shareXHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-[3px] border border-[#26382D] bg-[#0C120E] px-3 py-2 font-mono text-xs text-[#8F9D93] hover:border-[#51B67C] hover:text-[#E5E9E4]"
              >
                Share on X
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>

          <div className="rounded-[4px] border border-[#51B67C] bg-[#09140E] p-6 lg:col-span-7">
            {litePrimaryMatch ? (
              <div className="flex h-full flex-col justify-between">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#16834B] px-3 py-1 font-mono text-xs font-semibold text-[#060907]">
                      <Zap className="h-3.5 w-3.5" />
                      {litePrimaryMatch.directCryptoBootable
                        ? "Best Live Crypto-Ready GPU Right Now"
                        : "Best Live GPU Match Right Now"}
                    </span>
                    <span className="font-mono text-xs text-[#8F9D93]">
                      {litePrimaryMatch.providerDisplayName} ·{" "}
                      {litePrimaryMatch.offer.region}
                    </span>
                  </div>

                  <h3 className="mt-4 font-display text-2xl font-semibold text-[#E5E9E4] sm:text-3xl">
                    {litePrimaryMatch.requiredGpuCount}x{" "}
                    {litePrimaryMatch.gpuDisplayName}{" "}
                    <span className="text-lg font-normal text-[#8F9D93]">
                      ({litePrimaryMatch.effectiveTotalVramGb} GB VRAM)
                    </span>
                  </h3>

                  <p className="mt-1.5 text-xs text-[#8F9D93]">
                    {litePrimaryMatch.vramHeadroomGb} GB free VRAM headroom above
                    your {breakdown.totalRequiredVramGb} GB target ·{" "}
                    {formatUsd(litePrimaryMatch.hourlyComputeUsd)}/hr base node
                    rate.
                  </p>

                  {liveToken.isLaunched ? (
                    <div className="mt-5 grid gap-3 sm:grid-cols-2">
                      <div className="rounded-[3px] border border-[#1E3126] bg-[#0B130E] p-4">
                        <div className="font-mono text-[11px] text-[#8F9D93]">
                          Pay with USDC / SOL ({durationHours}h total)
                        </div>
                        <div className="mt-1 font-mono text-2xl font-semibold text-[#E5E9E4]">
                          {formatUsd(litePrimaryMatch.usdcTotalUsd)}
                        </div>
                        <div className="mt-1 font-mono text-[11px] text-[#6E8075]">
                          Includes {formatBpsPercent(sizing.usdcFeeBps)}{" "}
                          settlement fee
                        </div>
                      </div>

                      <div className="rounded-[3px] border border-[#146B45] bg-[#0D1C13] p-4">
                        <div className="flex items-center justify-between font-mono text-[11px] text-[#51B67C]">
                          <span>
                            Pay with {liveToken.ticker} ({durationHours}h total)
                          </span>
                          <span>-0.15% Rebate</span>
                        </div>
                        <div className="mt-1 font-mono text-2xl font-semibold text-[#51B67C]">
                          {formatUsd(litePrimaryMatch.splTotalUsd)}
                        </div>
                        <div className="mt-1 font-mono text-[11px] text-[#9CC5AE]">
                          Save {formatUsd(litePrimaryMatch.splExtraSavingsUsd)}{" "}
                          vs USDC/SOL
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-5 rounded-[3px] border border-[#146B45] bg-[#0D1C13] p-4">
                      <div className="flex items-center justify-between font-mono text-[11px] text-[#51B67C]">
                        <span>
                          Solana Settlement ({durationHours}h total · USDC / SOL
                          / NVDAx)
                        </span>
                        <span>{formatBpsPercent(sizing.usdcFeeBps)} fee</span>
                      </div>
                      <div className="mt-1 font-mono text-2xl font-semibold text-[#51B67C]">
                        {formatUsd(litePrimaryMatch.usdcTotalUsd)}
                      </div>
                    </div>
                  )}

                  {showSeparateCheapestNote && liteCheapestOverall && (
                    <div className="mt-3 rounded-[3px] border border-[#1D2F24] bg-[#0A110D] px-3.5 py-2.5 text-xs text-[#8F9D93]">
                      Lowest multi-cloud price across all 16 providers:{" "}
                      <strong className="text-[#E5E9E4]">
                        {liteCheapestOverall.requiredGpuCount}x{" "}
                        {liteCheapestOverall.gpuDisplayName}
                      </strong>{" "}
                      on{" "}
                      <strong className="text-[#E5E9E4]">
                        {liteCheapestOverall.providerDisplayName}
                      </strong>{" "}
                      at{" "}
                      <strong className="text-[#51B67C]">
                        {formatUsd(
                          liveToken.isLaunched
                            ? liteCheapestOverall.splTotalUsd
                            : liteCheapestOverall.usdcTotalUsd,
                        )}
                      </strong>{" "}
                      for {durationHours}h.{" "}
                      <Link
                        href={buildMarketPrefillHref(
                          liteCheapestOverall,
                          breakdown.totalRequiredVramGb,
                        )}
                        className="text-[#51B67C] underline hover:text-[#E5E9E4]"
                      >
                        View in Market
                      </Link>
                    </div>
                  )}
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                  <span className="mr-1 text-[#8F9D93]">Pay Rail:</span>
                  {visibleRails.map((rail) => (
                    <button
                      key={rail}
                      type="button"
                      onClick={() => setSelectedRail(rail)}
                      className={`rounded-[2px] border px-2.5 py-1 transition-colors ${
                        selectedRail === rail
                          ? "border-[#51B67C] bg-[#16834B] font-semibold text-[#060907]"
                          : "border-[#26382D] bg-[#0B120E] text-[#C5CEC8] hover:border-[#51B67C]"
                      }`}
                    >
                      {rail === "SPL"
                        ? `${liveToken.ticker} (-0.15%)`
                        : formatRailLabel(rail)}
                    </button>
                  ))}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-3">
                  {litePrimaryMatch.directCryptoBootable ? (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          openCryptoCheckout(litePrimaryMatch.offer, selectedRail)
                        }
                        className="inline-flex items-center gap-2 rounded-[3px] border border-[#51B67C] bg-[#16834B] px-5 py-2.5 font-mono text-xs font-semibold text-[#060907] transition-colors hover:bg-[#51B67C]"
                      >
                        <Coins className="h-4 w-4" />
                        Rent with {formatRailLabel(selectedRail)}
                      </button>
                      <Link
                        href={buildMarketPrefillHref(
                          litePrimaryMatch,
                          breakdown.totalRequiredVramGb,
                        )}
                        className="inline-flex items-center gap-1.5 rounded-[3px] border border-[#26382D] bg-[#0C120E] px-4 py-2.5 font-mono text-xs text-[#E5E9E4] hover:border-[#51B67C]"
                      >
                        See All {sizing.matches.length} Matches
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                    </>
                  ) : (
                    <>
                      <Link
                        href={buildDeskPrefillHref(
                          litePrimaryMatch,
                          breakdown.totalRequiredVramGb,
                          breakdown.recommendedTopology.gpuCount,
                          durationHours,
                          workload,
                          presetId,
                          breakdown.preset.label,
                          quantization.toUpperCase(),
                        )}
                        className="inline-flex items-center gap-2 rounded-[3px] border border-[#51B67C] bg-[#16834B] px-5 py-2.5 font-mono text-xs font-semibold text-[#060907] hover:bg-[#51B67C]"
                      >
                        Request Cluster via Private Desk
                        <ArrowUpRight className="h-4 w-4" />
                      </Link>
                      <Link
                        href={buildMarketPrefillHref(
                          litePrimaryMatch,
                          breakdown.totalRequiredVramGb,
                        )}
                        className="inline-flex items-center gap-1.5 rounded-[3px] border border-[#26382D] bg-[#0C120E] px-4 py-2.5 font-mono text-xs text-[#E5E9E4] hover:border-[#51B67C]"
                      >
                        Browse in Market
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex h-full flex-col justify-between">
                <div>
                  <span className="font-mono text-xs text-[#51B67C]">
                    Multi-Node Enterprise Cluster Sizing
                  </span>
                  <h3 className="mt-2 font-display text-2xl font-semibold text-[#E5E9E4]">
                    {breakdown.recommendedTopology.summaryLabel}
                  </h3>
                  <p className="mt-2 text-sm text-[#8F9D93]">
                    This configuration requires {breakdown.totalRequiredVramGb} GB
                    of aggregate VRAM across InfiniBand or NVLink nodes. Route a
                    confidential Private Desk RFQ to provision dedicated cluster
                    capacity on Solana Mainnet.
                  </p>
                </div>
                <div className="mt-6">
                  <Link
                    href={buildDeskPrefillHref(
                      null,
                      breakdown.totalRequiredVramGb,
                      breakdown.recommendedTopology.gpuCount,
                      durationHours,
                      workload,
                      presetId,
                      breakdown.preset.label,
                      quantization.toUpperCase(),
                    )}
                    className="inline-flex items-center gap-2 rounded-[3px] border border-[#51B67C] bg-[#16834B] px-5 py-2.5 font-mono text-xs font-semibold text-[#060907] hover:bg-[#51B67C]"
                  >
                    Open Prefilled Private Desk Request
                    <ArrowUpRight className="h-4 w-4" />
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>

        <VastCryptoCheckoutModal
          offer={checkoutOffer}
          onClose={() => setCheckoutOffer(null)}
          initialDurationHours={durationHours}
          initialPaymentAsset={checkoutInitialAsset}
          initialDiskGb={breakdown.recommendedDiskGb}
          initialTemplateId={recommendedCheckoutStack.templateId}
          initialModelChoiceId={recommendedCheckoutStack.modelChoiceId}
        />
      </div>
    );
  }

  /* PRO MODE */
  return (
    <div className="mt-8 space-y-8">
      <section className="rounded-[2px] border border-[#1E3126] bg-[#080E0A] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[#51B67C]">
            <Cpu className="h-3.5 w-3.5" />
            1-Click Model Presets · Deterministic GQA + MoE + Diffusion Math
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyShareLink}
              className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#51B67C] bg-[#0F2117] px-3 py-1.5 font-mono text-xs font-semibold text-[#51B67C] transition-colors hover:bg-[#16834B] hover:text-[#060907]"
            >
              {copiedShare ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Copied Share URL
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy Config Link
                </>
              )}
            </button>
            <a
              href={shareXHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-[2px] border border-[#26382D] bg-[#0C120E] px-2.5 py-1.5 font-mono text-xs text-[#C5CEC8] hover:border-[#51B67C] hover:text-[#E5E9E4]"
            >
              Post on X
              <ArrowUpRight className="h-3 w-3" />
            </a>
            <a
              href={shareTelegramHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-[2px] border border-[#26382D] bg-[#0C120E] px-2.5 py-1.5 font-mono text-xs text-[#C5CEC8] hover:border-[#51B67C] hover:text-[#E5E9E4]"
            >
              Share on Telegram
              <ArrowUpRight className="h-3 w-3" />
            </a>
          </div>
        </div>

        <div className="mt-4 grid gap-2.5 sm:grid-cols-3 lg:grid-cols-9">
          {MODEL_PRESETS.map((preset) => {
            const active = preset.id === presetId;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset.id)}
                className={`flex flex-col justify-between rounded-[2px] border p-3 text-left transition-colors ${
                  active
                    ? "border-[#51B67C] bg-[#102318]"
                    : "border-[#1C2C22] bg-[#0B120E] hover:border-[#355442]"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-[10px] text-[#51B67C]">
                    {preset.shortBadge}
                  </span>
                  <span className="font-mono text-[10px] text-[#6E8075]">
                    {preset.defaultQuantization.toUpperCase()}
                  </span>
                </div>
                <div className="mt-1.5 font-display text-xs font-semibold leading-snug text-[#E5E9E4]">
                  {preset.label}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="space-y-5 rounded-[2px] border border-[#1E3126] bg-[#080E0A] p-5 lg:col-span-5">
          <div className="border-b border-[#18271E] pb-3">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]">
              Active Checkpoint
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <h2 className="font-display text-xl font-semibold text-[#E5E9E4]">
                {breakdown.preset.label}
              </h2>
              <span className="font-mono text-xs text-[#51B67C]">
                {breakdown.parameterCountBillions}B params
                {breakdown.activeParameterCountBillions !==
                breakdown.parameterCountBillions
                  ? ` (${breakdown.activeParameterCountBillions}B active)`
                  : ""}
              </span>
            </div>
            <p className="mt-1 text-xs text-[#8F9D93]">
              {breakdown.preset.summary}
            </p>
          </div>

          {presetId === "custom" && (
            <div className="rounded-[2px] border border-[#26382D] bg-[#0C140F] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="pro-custom-params"
                  className="font-mono text-xs text-[#C5CEC8]"
                >
                  Parameter Count (1B to 1000B)
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    id="pro-custom-params"
                    type="number"
                    min={1}
                    max={1000}
                    step={0.5}
                    value={customParamsB}
                    onChange={(e) =>
                      setCustomParamsB(
                        Math.min(1000, Math.max(1, Number(e.target.value) || 1)),
                      )
                    }
                    className="w-24 rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1 font-mono text-xs text-[#E5E9E4]"
                  />
                  <span className="font-mono text-xs text-[#8F9D93]">B</span>
                </div>
              </div>
              <input
                type="range"
                min={1}
                max={1000}
                step={1}
                value={customParamsB}
                onChange={(e) => setCustomParamsB(Number(e.target.value))}
                className="mt-2.5 w-full accent-[#51B67C]"
              />
              <div className="mt-2.5 border-t border-[#1C2C22] pt-2.5">
                <label
                  htmlFor="pro-custom-hf-repo"
                  className="block font-mono text-[10px] tracking-wider text-[#8F9D93]"
                >
                  Optional Hugging Face Auto-Pull (owner/repo)
                </label>
                <input
                  id="pro-custom-hf-repo"
                  type="text"
                  value={customSizerHfRepo}
                  onChange={(e) => setCustomSizerHfRepo(e.target.value)}
                  placeholder="Qwen/Qwen2.5-Coder-32B-Instruct-AWQ"
                  className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1 font-mono text-xs text-[#E5E9E4] placeholder:text-[#4F5D54]"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]">
              Workload Regime
            </label>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {WORKLOAD_OPTIONS.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => setWorkload(w.id)}
                  className={`rounded-[2px] border px-2.5 py-2 font-mono text-xs transition-colors ${
                    workload === w.id
                      ? "border-[#51B67C] bg-[#16834B] font-semibold text-[#060907]"
                      : "border-[#223429] bg-[#0B120E] text-[#C5CEC8] hover:border-[#51B67C]"
                  }`}
                >
                  {w.shortLabel}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]">
              Weight &amp; Cache Precision
            </label>
            <div className="mt-2 grid grid-cols-5 gap-1.5">
              {QUANTIZATION_OPTIONS.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setQuantization(q.id)}
                  className={`rounded-[2px] border px-2 py-2 font-mono text-[11px] transition-colors ${
                    quantization === q.id
                      ? "border-[#51B67C] bg-[#16834B] font-semibold text-[#060907]"
                      : "border-[#223429] bg-[#0B120E] text-[#C5CEC8] hover:border-[#51B67C]"
                  }`}
                >
                  {q.shortLabel}
                </button>
              ))}
            </div>
            <p className="mt-1.5 font-mono text-[11px] text-[#6E8075]">
              {
                QUANTIZATION_OPTIONS.find((q) => q.id === quantization)
                  ?.qualityNote
              }
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]">
                Context Window
              </label>
              <span className="font-mono text-xs text-[#51B67C]">
                {contextTokens.toLocaleString("en-US")} tokens
              </span>
            </div>
            <div className="mt-2 grid grid-cols-6 gap-1.5">
              {CONTEXT_WINDOW_OPTIONS.map((ctx) => (
                <button
                  key={ctx}
                  type="button"
                  onClick={() => setContextTokens(ctx)}
                  className={`rounded-[2px] border px-2 py-1.5 font-mono text-xs transition-colors ${
                    contextTokens === ctx
                      ? "border-[#51B67C] bg-[#16834B] font-semibold text-[#060907]"
                      : "border-[#223429] bg-[#0B120E] text-[#C5CEC8] hover:border-[#51B67C]"
                  }`}
                >
                  {formatContextShort(ctx)}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]">
                Batch / Parallel Sessions
              </label>
              <div className="mt-2 grid grid-cols-5 gap-1.5">
                {BATCH_SIZE_OPTIONS.map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setBatchSize(b)}
                    className={`rounded-[2px] border py-1.5 font-mono text-xs transition-colors ${
                      batchSize === b
                        ? "border-[#51B67C] bg-[#16834B] font-semibold text-[#060907]"
                        : "border-[#223429] bg-[#0B120E] text-[#C5CEC8] hover:border-[#51B67C]"
                    }`}
                  >
                    {b}x
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="pro-duration-hours"
                  className="font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]"
                >
                  Lease Duration (Hours)
                </label>
                <input
                  id="pro-duration-hours"
                  type="number"
                  min={1}
                  max={720}
                  value={durationHours}
                  onChange={(e) =>
                    setDurationHours(
                      Math.min(720, Math.max(1, Number(e.target.value) || 1)),
                    )
                  }
                  className="w-16 rounded-[2px] border border-[#26382D] bg-[#060907] px-2 py-0.5 text-right font-mono text-xs text-[#E5E9E4]"
                />
              </div>
              <div className="mt-2 grid grid-cols-4 gap-1.5">
                {RENTAL_DURATION_OPTIONS.map((hrs) => (
                  <button
                    key={hrs}
                    type="button"
                    onClick={() => setDurationHours(hrs)}
                    className={`rounded-[2px] border py-1.5 font-mono text-xs transition-colors ${
                      durationHours === hrs
                        ? "border-[#51B67C] bg-[#16834B] font-semibold text-[#060907]"
                        : "border-[#223429] bg-[#0B120E] text-[#C5CEC8] hover:border-[#51B67C]"
                    }`}
                  >
                    {hrs === 168 ? "168h" : `${hrs}h`}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="flex flex-col justify-between rounded-[2px] border border-[#146B45] bg-[#08110C] p-5 lg:col-span-7">
          <div>
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#163423] pb-4">
              <div>
                <div className="font-mono text-[11px] uppercase tracking-wider text-[#51B67C]">
                  Total Required VRAM (With 15% Safety Buffer)
                </div>
                <div className="mt-1 flex items-baseline gap-3">
                  <span className="font-mono text-4xl font-bold tracking-tight text-[#E5E9E4]">
                    {breakdown.totalRequiredVramGb} GB
                  </span>
                  <span className="font-mono text-xs text-[#8F9D93]">
                    ({breakdown.minimumVramGb} GB strict floor before safety
                    margin)
                  </span>
                </div>
              </div>

              <div className="rounded-[2px] border border-[#244834] bg-[#0C1911] px-3.5 py-2 text-right">
                <div className="font-mono text-[10px] uppercase tracking-wider text-[#8F9D93]">
                  Minimum Topology
                </div>
                <div className="mt-0.5 font-mono text-sm font-semibold text-[#51B67C]">
                  {breakdown.recommendedTopology.configBadge}
                </div>
              </div>
            </div>

            <div className="mt-5">
              <div className="flex items-center justify-between font-mono text-[11px] text-[#8F9D93]">
                <span>Memory Footprint Allocation</span>
                <span>100% = {breakdown.totalRequiredVramGb} GB</span>
              </div>
              <div className="mt-2 flex h-5 w-full overflow-hidden rounded-[2px] border border-[#1F3A2B] bg-[#060907]">
                <div
                  style={{ width: `${weightsPct}%` }}
                  title={`Model Weights: ${breakdown.weightsGb} GB`}
                  className="h-full bg-[#51B67C] transition-all duration-300"
                />
                <div
                  style={{ width: `${kvPct}%` }}
                  title={`${breakdown.kvCacheLabel}: ${breakdown.kvCacheGb} GB`}
                  className="h-full bg-[#24916B] transition-all duration-300"
                />
                <div
                  style={{ width: `${headroomPct}%` }}
                  title={`Overhead & Headroom: ${breakdown.overheadAndHeadroomGb} GB`}
                  className="h-full bg-[#2B4C3B] transition-all duration-300"
                />
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <div className="rounded-[2px] border border-[#1B2F23] bg-[#0B140F] p-3">
                  <div className="flex items-center gap-2 font-mono text-[11px] text-[#8F9D93]">
                    <span className="h-2.5 w-2.5 rounded-[1px] bg-[#51B67C]" />
                    Model Weights
                  </div>
                  <div className="mt-1 font-mono text-lg font-semibold text-[#E5E9E4]">
                    {breakdown.weightsGb} GB
                  </div>
                  <div className="font-mono text-[10px] text-[#6E8075]">
                    {breakdown.parameterCountBillions}B ·{" "}
                    {quantization.toUpperCase()}
                  </div>
                </div>

                <div className="rounded-[2px] border border-[#1B2F23] bg-[#0B140F] p-3">
                  <div className="flex items-center gap-2 font-mono text-[11px] text-[#8F9D93]">
                    <span className="h-2.5 w-2.5 rounded-[1px] bg-[#24916B]" />
                    {breakdown.kvCacheLabel}
                  </div>
                  <div className="mt-1 font-mono text-lg font-semibold text-[#E5E9E4]">
                    {breakdown.kvCacheGb} GB
                  </div>
                  <div className="font-mono text-[10px] text-[#6E8075]">
                    {formatContextShort(contextTokens)} ctx · {batchSize}x batch
                  </div>
                </div>

                <div className="rounded-[2px] border border-[#1B2F23] bg-[#0B140F] p-3">
                  <div className="flex items-center gap-2 font-mono text-[11px] text-[#8F9D93]">
                    <span className="h-2.5 w-2.5 rounded-[1px] bg-[#2B4C3B]" />
                    Overhead &amp; Headroom
                  </div>
                  <div className="mt-1 font-mono text-lg font-semibold text-[#E5E9E4]">
                    {breakdown.overheadAndHeadroomGb} GB
                  </div>
                  <div className="font-mono text-[10px] text-[#6E8075]">
                    {breakdown.trainingOverheadGb > 0
                      ? `${breakdown.trainingOverheadGb} GB train + ${breakdown.cudaAndSafetyGb} GB sys`
                      : "CUDA 1.5 GB + 15% buffer"}
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-[2px] border border-[#1B2F23] bg-[#0B130E] p-3.5">
                <div className="flex items-center gap-1.5 font-mono text-[11px] text-[#51B67C]">
                  <Layers className="h-3.5 w-3.5" />
                  Recommended Hardware Tier
                </div>
                <p className="mt-1 text-xs font-medium text-[#E5E9E4]">
                  {breakdown.recommendedTopology.summaryLabel}
                </p>
                <p className="mt-1 font-mono text-[11px] text-[#6E8075]">
                  Target families:{" "}
                  {breakdown.recommendedTopology.suggestedGpuFamilies.join(
                    " · ",
                  )}
                </p>
              </div>

              <div className="rounded-[2px] border border-[#1B2F23] bg-[#0B130E] p-3.5">
                <div className="flex items-center gap-1.5 font-mono text-[11px] text-[#51B67C]">
                  <HardDrive className="h-3.5 w-3.5" />
                  Container &amp; Checkpoint Storage
                </div>
                <p className="mt-1 text-xs font-medium text-[#E5E9E4]">
                  {breakdown.recommendedDiskGb} GB NVMe Scratch Recommended
                </p>
                <p className="mt-1 font-mono text-[11px] text-[#6E8075]">
                  Auto-prefilled into Vast.ai &amp; Vultr Solana SSH checkout
                </p>
              </div>
            </div>

            <ul className="mt-4 space-y-1 font-mono text-[11px] text-[#8F9D93]">
              {breakdown.notes.map((note, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="text-[#51B67C]">·</span>
                  <span>{note}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-5 rounded-[2px] border border-[#1B2D22] bg-[#060A08] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#51B67C]">
                <Terminal className="h-3.5 w-3.5" />
                {engineSnippet.title}
              </span>
              <div className="flex items-center gap-3">
                <a
                  href={`/api/v1/agent/size?${shareQueryString}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-[11px] text-[#8F9D93] hover:text-[#51B67C]"
                >
                  JSON API
                  <ArrowUpRight className="h-3 w-3" />
                </a>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(engineSnippet.code);
                      setCopiedSnippet(true);
                      setTimeout(() => setCopiedSnippet(false), 1800);
                    } catch {
                      /* Ignore clipboard denial */
                    }
                  }}
                  className="inline-flex items-center gap-1 font-mono text-[11px] text-[#C5CEC8] hover:text-[#51B67C]"
                >
                  {copiedSnippet ? (
                    <>
                      <Check className="h-3 w-3 text-[#51B67C]" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      Copy
                    </>
                  )}
                </button>
              </div>
            </div>
            <pre className="mt-2 overflow-x-auto font-mono text-[11px] leading-relaxed text-[#C5CEC8]">
              {engineSnippet.code}
            </pre>
          </div>
        </section>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[2px] border border-[#1B3325] bg-[#09120D] px-4 py-3 font-mono text-xs">
        <div className="flex flex-wrap items-center gap-2 text-[#C5CEC8]">
          <ShieldCheck className="h-4 w-4 text-[#51B67C]" />
          <span>Solana Settlement Schedule:</span>
          <span className="rounded-[2px] border border-[#243B2D] bg-[#0D1711] px-2 py-0.5 text-[#E5E9E4]">
            USDC / SOL / NVDAx: {formatBpsPercent(sizing.usdcFeeBps)}
          </span>
          {liveToken.isLaunched && (
            <span className="rounded-[2px] border border-[#146B45] bg-[#0F2318] px-2 py-0.5 font-semibold text-[#51B67C]">
              {liveToken.ticker} Rail: {formatBpsPercent(sizing.splFeeBps)}{" "}
              (-0.15% extra rebate)
            </span>
          )}
          <div className="ml-1 inline-flex items-center rounded-[2px] border border-[#22352A] bg-[#0B120E] p-0.5 text-[11px]">
            {visibleRails.map((rail) => (
              <button
                key={rail}
                type="button"
                onClick={() => setSelectedRail(rail)}
                className={`rounded-[2px] px-2 py-0.5 transition-colors ${
                  selectedRail === rail
                    ? "bg-[#16834B] font-semibold text-[#060907]"
                    : "text-[#8F9D93] hover:text-[#E5E9E4]"
                }`}
              >
                {formatRailLabel(rail)}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#8F9D93]">
          {wallet.isConnected && wallet.address ? (
            <span>
              Wallet{" "}
              <strong className="text-[#E5E9E4]">
                {wallet.address.slice(0, 6)}...{wallet.address.slice(-4)}
              </strong>{" "}
              · Active Tier:{" "}
              <strong className="text-[#51B67C]">
                {sizing.holderTierLabel}
              </strong>
            </span>
          ) : (
            <span>Solana Mainnet non-custodial SSH checkout</span>
          )}
          {liveToken.isLaunched && (
            <Link
              href="/stake"
              className="text-[#51B67C] underline hover:text-[#E5E9E4]"
            >
              Stake {liveToken.ticker}
            </Link>
          )}
        </div>
      </div>

      <section className="rounded-[2px] border border-[#1E3126] bg-[#080E0A]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#18281F] p-5">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#E5E9E4]">
              Live Matching GPU Offers ({filteredMatches.length} matches across{" "}
              {sizing.matchedProvidersCount} clouds)
            </h2>
            <p className="mt-0.5 font-mono text-xs text-[#8F9D93]">
              Ranked by full {durationHours}h TCO · Direct 1-click Solana SSH
              checkout enabled for Vast.ai and Vultr Cloud GPU.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setOnlyDirectCrypto((v) => !v)}
              className={`rounded-[2px] border px-3 py-1.5 font-mono text-xs transition-colors ${
                onlyDirectCrypto
                  ? "border-[#51B67C] bg-[#16834B] font-semibold text-[#060907]"
                  : "border-[#26382D] bg-[#0C120E] text-[#C5CEC8] hover:border-[#51B67C]"
              }`}
            >
              Instant Crypto SSH ({sizing.directCryptoMatchesCount})
            </button>

            <select
              aria-label="Filter by Cloud Provider"
              value={providerFilter}
              onChange={(e) =>
                setProviderFilter(e.target.value as ProviderId | "all")
              }
              className="rounded-[2px] border border-[#26382D] bg-[#0C120E] px-3 py-1.5 font-mono text-xs text-[#E5E9E4]"
            >
              <option value="all">All Matched Clouds</option>
              {availableProvidersInMatches.map((pid) => (
                <option key={pid} value={pid}>
                  {formatProviderName(pid)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredMatches.length === 0 ? (
          <div className="p-8 text-center">
            <p className="font-display text-base font-medium text-[#E5E9E4]">
              No live offers match the current filter combination (
              {breakdown.totalRequiredVramGb} GB VRAM required).
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-3">
              {onlyDirectCrypto && (
                <button
                  type="button"
                  onClick={() => setOnlyDirectCrypto(false)}
                  className="rounded-[2px] border border-[#26382D] bg-[#0C120E] px-4 py-2 font-mono text-xs text-[#E5E9E4] hover:border-[#51B67C]"
                >
                  Show All Matched Clouds
                </button>
              )}
              <Link
                href={buildDeskPrefillHref(
                  null,
                  breakdown.totalRequiredVramGb,
                  breakdown.recommendedTopology.gpuCount,
                  durationHours,
                  workload,
                  presetId,
                  breakdown.preset.label,
                  quantization.toUpperCase(),
                )}
                className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#51B67C] bg-[#16834B] px-4 py-2 font-mono text-xs font-semibold text-[#060907] hover:bg-[#51B67C]"
              >
                Route Cluster via Private Desk
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[#18281F] bg-[#0A120D] font-mono text-[11px] text-[#8F9D93]">
                  <th className="px-4 py-3 font-medium">Cloud Provider</th>
                  <th className="px-4 py-3 font-medium">GPU Topology</th>
                  <th className="px-4 py-3 font-medium">VRAM &amp; Fit</th>
                  <th className="px-4 py-3 font-medium">Hourly Node</th>
                  <th className="px-4 py-3 font-medium">
                    USDC / SOL ({durationHours}h)
                  </th>
                  {liveToken.isLaunched && (
                    <th className="px-4 py-3 font-medium text-[#51B67C]">
                      {liveToken.ticker} TCO ({durationHours}h)
                    </th>
                  )}
                  <th className="px-4 py-3 text-right font-medium">
                    Execution
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#142119] font-mono text-xs">
                {filteredMatches.slice(0, 30).map((match, idx) => (
                  <tr
                    key={`${match.offer.id}-${match.requiredGpuCount}`}
                    className="transition-colors hover:bg-[#0C1610]"
                  >
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-[#65736A]">
                          #{idx + 1}
                        </span>
                        <div>
                          <div className="font-sans text-xs font-semibold text-[#E5E9E4]">
                            {match.providerDisplayName}
                          </div>
                          <div className="text-[11px] text-[#6E8075]">
                            {match.offer.region}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-[#E5E9E4]">
                        {match.requiredGpuCount}x {match.gpuDisplayName}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                        {match.fitKind === "single_offer" ? (
                          <span className="rounded-[2px] bg-[#102419] px-1.5 py-0.5 text-[#51B67C]">
                            Single-Offer Node
                          </span>
                        ) : (
                          <span className="rounded-[2px] bg-[#19221D] px-1.5 py-0.5 text-[#9CC5AE]">
                            Scaled {match.requiredGpuCount}x Cluster Estimate
                          </span>
                        )}
                        {match.directCryptoBootable && (
                          <span className="rounded-[2px] border border-[#1E4D33] px-1.5 py-0.5 text-[#51B67C]">
                            Solana SSH Ready
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="text-[#E5E9E4]">
                        {match.effectiveTotalVramGb} GB total
                      </div>
                      <div className="text-[11px] text-[#6E8075]">
                        +{match.vramHeadroomGb} GB free ({match.vramUtilizationPct}
                        % used)
                      </div>
                    </td>

                    <td className="px-4 py-3.5 text-[#C5CEC8]">
                      <div>{formatUsd(match.hourlyComputeUsd)}/hr</div>
                      <div className="text-[10px] text-[#6E8075]">
                        {formatUsd(
                          match.hourlyComputeUsd /
                            Math.max(1, match.requiredGpuCount),
                        )}
                        /GPU
                      </div>
                    </td>

                    <td className="px-4 py-3.5 text-[#C5CEC8]">
                      <div>{formatUsd(match.usdcTotalUsd)}</div>
                      {match.storageEstimateUsd > 0 && (
                        <div className="text-[10px] text-[#6E8075]">
                          incl. {formatUsd(match.storageEstimateUsd)} disk
                        </div>
                      )}
                    </td>

                    {liveToken.isLaunched && (
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-[#51B67C]">
                          {formatUsd(match.splTotalUsd)}
                        </div>
                        <div className="text-[10px] text-[#9CC5AE]">
                          Save {formatUsd(match.splExtraSavingsUsd)} vs USDC
                        </div>
                      </td>
                    )}

                    <td className="px-4 py-3.5 text-right">
                      {match.directCryptoBootable ? (
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              openCryptoCheckout(match.offer, selectedRail)
                            }
                            className="inline-flex items-center gap-1 rounded-[2px] border border-[#51B67C] bg-[#16834B] px-3 py-1.5 font-mono text-[11px] font-semibold text-[#060907] transition-colors hover:bg-[#51B67C]"
                          >
                            <Coins className="h-3 w-3" />
                            Rent {formatRailLabel(selectedRail)}
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <Link
                            href={buildMarketPrefillHref(
                              match,
                              breakdown.totalRequiredVramGb,
                            )}
                            className="rounded-[2px] border border-[#26382D] bg-[#0C120E] px-2.5 py-1.5 text-[11px] text-[#E5E9E4] hover:border-[#51B67C]"
                          >
                            Market
                          </Link>
                          <Link
                            href={buildDeskPrefillHref(
                              match,
                              breakdown.totalRequiredVramGb,
                              breakdown.recommendedTopology.gpuCount,
                              durationHours,
                              workload,
                              presetId,
                              breakdown.preset.label,
                              quantization.toUpperCase(),
                            )}
                            className="rounded-[2px] border border-[#1E4430] bg-[#0E1C14] px-2.5 py-1.5 text-[11px] text-[#51B67C] hover:border-[#51B67C]"
                          >
                            Desk RFQ
                          </Link>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <VastCryptoCheckoutModal
        offer={checkoutOffer}
        onClose={() => setCheckoutOffer(null)}
        initialDurationHours={durationHours}
        initialPaymentAsset={checkoutInitialAsset}
        initialDiskGb={breakdown.recommendedDiskGb}
        initialTemplateId={recommendedCheckoutStack.templateId}
        initialModelChoiceId={recommendedCheckoutStack.modelChoiceId}
        initialHfRepo={
          presetId === "custom" && customSizerHfRepo.trim()
            ? customSizerHfRepo.trim()
            : undefined
        }
      />
    </div>
  );
}
