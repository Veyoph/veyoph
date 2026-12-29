"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Check,
  Copy,
  KeyRound,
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
import {
  formatProviderName,
  type NormalizedGpuOffer,
} from "@/lib/providers/types";
import {
  AI_STACK_TEMPLATES,
  buildTemplateImageUri,
  getStackModelChoiceById,
  STACK_MODEL_CHOICES,
  type AiStackTemplate,
  type AiTemplateCategory,
  type AiTemplateId,
  type StackModelChoiceId,
} from "@/lib/rentals/ai-templates";
import { formatBrandSafeText } from "@/lib/sizing/llm-sizer";
import { resolveLiveTokenConfig } from "@/lib/token";
import {
  computeEffectiveDeskFee,
  formatBpsPercent,
  type HolderTierId,
} from "@/lib/token-utility";

const CATEGORY_FILTERS: ReadonlyArray<{
  id: AiTemplateCategory | "all";
  label: string;
}> = [
  { id: "all", label: "All Stacks" },
  { id: "openai_api", label: "OpenAI API Serving" },
  { id: "chat_ui", label: "Private Chat UI" },
  { id: "image_gen", label: "Image Studio" },
  { id: "finetune", label: "LoRA Fine-Tuning" },
  { id: "base_cuda", label: "Base CUDA & SSH" },
];

const DURATION_OPTIONS = [1, 4, 24, 72] as const;

function formatPriceUsd(val: number): string {
  if (!Number.isFinite(val)) return "$0.00";
  if (val > 0 && val < 0.01) return `$${val.toFixed(4)}`;
  return `$${val.toFixed(2)}`;
}

function curateCompatibleDirectOffers(
  offers: NormalizedGpuOffer[],
  minVramGb: number,
  providerFilter: "all" | "vast" | "vultr",
): NormalizedGpuOffer[] {
  const matching = offers.filter((o) => {
    if (o.provider !== "vast" && o.provider !== "vultr") return false;
    if (providerFilter !== "all" && o.provider !== providerFilter) return false;
    if (o.availability_status === "unavailable") return false;
    if (o.hourly_price_usd <= 0) return false;
    return o.total_vram_gb >= minVramGb;
  });

  matching.sort((a, b) => a.hourly_price_usd - b.hourly_price_usd);

  const perModelCount = new Map<string, number>();
  const diverse: NormalizedGpuOffer[] = [];
  for (const offer of matching) {
    const key = `${offer.provider}:${offer.gpu_model}:${offer.gpu_count}`;
    const used = perModelCount.get(key) ?? 0;
    if (used >= 2) continue;
    perModelCount.set(key, used + 1);
    diverse.push(offer);
  }

  if (providerFilter === "all") {
    const topSlice = diverse.slice(0, 8);
    const hasVultr = topSlice.some((o) => o.provider === "vultr");
    if (!hasVultr) {
      const cheapestVultr = diverse.find((o) => o.provider === "vultr");
      if (cheapestVultr && topSlice.length >= 1) {
        return [...topSlice.slice(0, 7), cheapestVultr];
      }
    }
    return topSlice;
  }

  return diverse.slice(0, 8);
}

export function TemplatesTerminal({
  directOffers,
  initialCategory = "all",
  initialModelId = "auto",
}: {
  directOffers: NormalizedGpuOffer[];
  initialCategory?: AiTemplateCategory | "all";
  initialModelId?: StackModelChoiceId;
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

  const [categoryFilter, setCategoryFilter] = useState<
    AiTemplateCategory | "all"
  >(initialCategory);
  const [providerFilter, setProviderFilter] = useState<
    "all" | "vast" | "vultr"
  >("all");
  const [durationHours, setDurationHours] = useState<number>(4);

  const [cardModelMap, setCardModelMap] = useState<
    Partial<Record<AiTemplateId, StackModelChoiceId>>
  >(() =>
    initialModelId !== "auto"
      ? {
          "vllm-openai": initialModelId,
          "ollama-webui": initialModelId,
          "jupyter-unsloth": initialModelId,
          "sglang-router": initialModelId,
        }
      : {},
  );
  const [cardOfferIdMap, setCardOfferIdMap] = useState<
    Partial<Record<AiTemplateId, string>>
  >({});
  const [selectedRail, setSelectedRail] = useState<PaidVastPaymentAsset>(() =>
    liveToken.isLaunched ? "SPL" : "USDC",
  );

  const [checkoutState, setCheckoutState] = useState<{
    offer: NormalizedGpuOffer;
    templateId: AiTemplateId;
    modelChoiceId: StackModelChoiceId;
    diskGb: number;
    asset: VastPaymentAsset;
  } | null>(null);

  const [copiedUriId, setCopiedUriId] = useState<string | null>(null);

  const activeTierId: HolderTierId = auth.tokenStanding?.tier.id ?? "open";

  const feeComparison = useMemo(() => {
    const usdc = computeEffectiveDeskFee({
      tierId: activeTierId,
      settlementAsset: "USDC",
      budgetUsd: 100,
    });
    const spl = computeEffectiveDeskFee({
      tierId: activeTierId,
      settlementAsset: "SPL",
      budgetUsd: 100,
    });
    return {
      usdcBps: usdc.effectiveFeeBps,
      splBps: spl.effectiveFeeBps,
    };
  }, [activeTierId]);

  const visibleTemplates = useMemo(() => {
    if (categoryFilter === "all") return AI_STACK_TEMPLATES;
    return AI_STACK_TEMPLATES.filter((t) => t.category === categoryFilter);
  }, [categoryFilter]);

  const handleLaunchCheckout = (
    tpl: AiStackTemplate,
    modelId: StackModelChoiceId,
    offer: NormalizedGpuOffer,
    asset: VastPaymentAsset = liveToken.isLaunched ? "SPL" : "USDC",
  ) => {
    const modelMeta = getStackModelChoiceById(modelId);
    const diskGb = Math.max(tpl.recommendedDiskGb, modelMeta.recommendedDiskGb);
    setCheckoutState({
      offer,
      templateId: tpl.id,
      modelChoiceId: modelId,
      diskGb,
      asset,
    });
  };

  return (
    <div className="mt-8 space-y-8">
      {/* 3-Step Workflow Strip */}
      <section className="grid gap-3 rounded-[3px] border border-[#1B3124] bg-[#08100C] p-4 sm:grid-cols-3 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[2px] border border-[#51B67C] bg-[#0E2418] font-mono text-xs font-semibold text-[#51B67C]">
            01
          </span>
          <div>
            <div className="font-display text-sm font-semibold text-[#E5E9E4]">
              Pick Stack &amp; Open Model
            </div>
            <p className="mt-0.5 text-xs text-[#8F9D93]">
              Select vLLM OpenAI API, Ollama + WebUI, ComfyUI + Flux.1, or
              JupyterLab + Unsloth LoRA.
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[2px] border border-[#51B67C] bg-[#0E2418] font-mono text-xs font-semibold text-[#51B67C]">
            02
          </span>
          <div>
            <div className="font-display text-sm font-semibold text-[#E5E9E4]">
              Pay in USDC, SOL, or NVDAx
              {liveToken.isLaunched ? ` (or ${liveToken.ticker})` : ""}
            </div>
            <p className="mt-0.5 text-xs text-[#8F9D93]">
              Non-custodial Solana Mainnet settlement via Phantom, Solflare, or
              Backpack in ~400ms.
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[2px] border border-[#51B67C] bg-[#0E2418] font-mono text-xs font-semibold text-[#51B67C]">
            03
          </span>
          <div>
            <div className="font-display text-sm font-semibold text-[#E5E9E4]">
              Get Private Endpoint &amp; SSH
            </div>
            <p className="mt-0.5 text-xs text-[#8F9D93]">
              Receive your sk-veyoph Bearer API key, encrypted localhost tunnel,
              and root Ed25519 SSH in ~60s.
            </p>
          </div>
        </div>
      </section>

      {/* Controls Bar */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-[3px] border border-[#1E3126] bg-[#080E0A] p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {CATEGORY_FILTERS.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(cat.id)}
              className={`rounded-[2px] border px-3 py-1.5 font-mono text-xs transition-colors ${
                categoryFilter === cat.id
                  ? "border-[#51B67C] bg-[#16834B] font-semibold text-[#060907]"
                  : "border-[#22352A] bg-[#0B120E] text-[#C5CEC8] hover:border-[#51B67C]"
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center rounded-[2px] border border-[#22352A] bg-[#0B120E] p-0.5 font-mono text-xs">
            {(
              [
                { id: "all", label: "All Direct Clouds" },
                { id: "vast", label: "Vast.ai" },
                { id: "vultr", label: "Vultr" },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setProviderFilter(p.id)}
                className={`rounded-[2px] px-2.5 py-1 transition-colors ${
                  providerFilter === p.id
                    ? "bg-[#16834B] font-semibold text-[#060907]"
                    : "text-[#8F9D93] hover:text-[#E5E9E4]"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center rounded-[2px] border border-[#22352A] bg-[#0B120E] p-0.5 font-mono text-xs">
            {DURATION_OPTIONS.map((hrs) => (
              <button
                key={hrs}
                type="button"
                onClick={() => setDurationHours(hrs)}
                className={`rounded-[2px] px-2.5 py-1 transition-colors ${
                  durationHours === hrs
                    ? "bg-[#16834B] font-semibold text-[#060907]"
                    : "text-[#8F9D93] hover:text-[#E5E9E4]"
                }`}
              >
                {hrs}h
              </button>
            ))}
          </div>

          <div className="inline-flex items-center rounded-[2px] border border-[#22352A] bg-[#0B120E] p-0.5 font-mono text-xs">
            {visibleRails.map((rail) => (
              <button
                key={rail}
                type="button"
                onClick={() => setSelectedRail(rail)}
                className={`rounded-[2px] px-2.5 py-1 transition-colors ${
                  selectedRail === rail
                    ? "bg-[#16834B] font-semibold text-[#060907]"
                    : "text-[#8F9D93] hover:text-[#E5E9E4]"
                }`}
              >
                {rail === "SPL"
                  ? liveToken.ticker || "SPL"
                  : rail === "NVDA"
                    ? "NVDAx"
                    : rail}
              </button>
            ))}
          </div>

          {isLite && (
            <button
              type="button"
              onClick={() => setUiMode("pro")}
              className="inline-flex items-center gap-1 rounded-[2px] border border-[#26382D] bg-[#0C120E] px-2.5 py-1.5 font-mono text-xs text-[#51B67C] hover:border-[#51B67C]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Pro View
            </button>
          )}
        </div>
      </section>

      {/* Template Grid */}
      <div className="grid gap-6 lg:grid-cols-2">
        {visibleTemplates.map((tpl) => {
          const activeModelId: StackModelChoiceId = tpl.supportsModelPicker
            ? (cardModelMap[tpl.id] ?? tpl.defaultModelId)
            : tpl.defaultModelId;
          const modelMeta = getStackModelChoiceById(activeModelId);
          const effectiveMinVramGb = Math.max(
            tpl.minVramGb,
            tpl.supportsModelPicker ? modelMeta.minVramGb : tpl.minVramGb,
          );
          const effectiveDiskGb = Math.max(
            tpl.recommendedDiskGb,
            modelMeta.recommendedDiskGb,
          );

          const compatibleOffers = curateCompatibleDirectOffers(
            directOffers,
            effectiveMinVramGb,
            providerFilter,
          );

          const selectedOfferId = cardOfferIdMap[tpl.id];
          const activeOffer =
            compatibleOffers.find((o) => o.id === selectedOfferId) ??
            compatibleOffers[0] ??
            null;

          let splTotalUsd = 0;
          let usdcTotalUsd = 0;
          if (activeOffer) {
            const storageRate =
              activeOffer.storage_cost_per_gb_month_usd ??
              (activeOffer.provider === "vultr" ? 0 : 0.15);
            const storageUsd =
              storageRate > 0
                ? effectiveDiskGb * storageRate * (durationHours / 730)
                : 0;
            const baseUsd =
              activeOffer.hourly_price_usd * durationHours + storageUsd;
            usdcTotalUsd = baseUsd * (1 + feeComparison.usdcBps / 10_000);
            splTotalUsd = baseUsd * (1 + feeComparison.splBps / 10_000);
          }

          const templateUri = buildTemplateImageUri(tpl.id, activeModelId);

          return (
            <article
              key={tpl.id}
              className="flex flex-col justify-between rounded-[3px] border border-[#1E3327] bg-[#08100C] p-6 transition-colors hover:border-[#2E543E]"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#1D4B32] bg-[#0D2116] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#51B67C]">
                    <Sparkles className="h-3 w-3" />
                    {tpl.badge}
                  </span>
                  <span className="font-mono text-[11px] text-[#8F9D93]">
                    Min {effectiveMinVramGb} GB VRAM · {tpl.readyTimeEstimate}
                  </span>
                </div>

                <h2 className="mt-3 font-display text-2xl font-semibold text-[#E5E9E4]">
                  {tpl.name}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-[#8F9D93]">
                  {tpl.summary}
                </p>

                <div className="mt-4 flex items-center gap-2 rounded-[2px] border border-[#1A2F22] bg-[#0B150F] px-3 py-2 font-mono text-xs text-[#C5CEC8]">
                  <KeyRound className="h-3.5 w-3.5 shrink-0 text-[#51B67C]" />
                  <span className="truncate">
                    <strong className="text-[#51B67C]">You get:</strong>{" "}
                    {tpl.deliverableLabel}
                  </span>
                </div>

                {!isLite && (
                  <ul className="mt-3.5 space-y-1 font-mono text-[11px] text-[#8F9D93]">
                    {tpl.includedComponents.map((comp, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="text-[#51B67C]">·</span>
                        <span>{comp}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {tpl.supportsModelPicker && (
                  <div className="mt-4">
                    <label
                      htmlFor={`tpl-model-${tpl.id}`}
                      className="block font-mono text-[10px] uppercase tracking-wider text-[#8F9D93]"
                    >
                      Preloaded Open-Weight Checkpoint
                    </label>
                    <select
                      id={`tpl-model-${tpl.id}`}
                      value={activeModelId}
                      onChange={(e) =>
                        setCardModelMap((prev) => ({
                          ...prev,
                          [tpl.id]: e.target.value as StackModelChoiceId,
                        }))
                      }
                      className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-2 font-mono text-xs text-[#E5E9E4]"
                    >
                      {STACK_MODEL_CHOICES.filter(
                        (m) => m.id !== "flux-1-dev",
                      ).map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                          {m.id !== "auto" ? ` · ${m.minVramGb} GB+ VRAM` : ""}
                        </option>
                      ))}
                    </select>
                    <p className="mt-1 font-mono text-[10px] text-[#6E8075]">
                      {modelMeta.quantNote}
                    </p>
                  </div>
                )}

                <div className="mt-4 rounded-[2px] border border-[#1B3124] bg-[#060B08] p-3.5">
                  <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-[#8F9D93]">
                    <span className="uppercase tracking-wider">
                      Live Solana-Ready GPU Node
                    </span>
                    <Link
                      href={`/size?model=${activeModelId === "auto" ? "qwen-2.5-coder-32b" : activeModelId}`}
                      className="text-[#51B67C] hover:underline"
                    >
                      Open in Model Sizer
                    </Link>
                  </div>

                  {activeOffer ? (
                    <>
                      <select
                        aria-label={`Select GPU node for ${tpl.name}`}
                        value={activeOffer.id}
                        onChange={(e) =>
                          setCardOfferIdMap((prev) => ({
                            ...prev,
                            [tpl.id]: e.target.value,
                          }))
                        }
                        className="mt-1.5 w-full rounded-[2px] border border-[#26382D] bg-[#0B120E] px-2.5 py-2 font-mono text-xs text-[#E5E9E4]"
                      >
                        {compatibleOffers.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.gpu_count}x {formatBrandSafeText(o.gpu_model)} (
                            {o.total_vram_gb} GB) ·{" "}
                            {formatProviderName(o.provider)} · $
                            {o.hourly_price_usd.toFixed(2)}/hr
                          </option>
                        ))}
                      </select>

                      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2 font-mono">
                        <div>
                          <span className="text-lg font-semibold text-[#51B67C]">
                            {formatPriceUsd(
                              liveToken.isLaunched ? splTotalUsd : usdcTotalUsd,
                            )}
                          </span>
                          <span className="ml-1.5 text-xs text-[#8F9D93]">
                            for {durationHours}h
                            {liveToken.isLaunched
                              ? ` in ${liveToken.ticker}`
                              : " in USDC/SOL"}
                          </span>
                        </div>
                        <span className="text-[11px] text-[#6E8075]">
                          {liveToken.isLaunched
                            ? `USDC/SOL: ${formatPriceUsd(usdcTotalUsd)} · `
                            : ""}
                          {effectiveDiskGb} GB NVMe
                        </span>
                      </div>
                    </>
                  ) : (
                    <p className="mt-2 font-mono text-xs text-[#8F9D93]">
                      No live {providerFilter === "all" ? "" : providerFilter}{" "}
                      node with {effectiveMinVramGb} GB+ VRAM right now. Switch
                      cloud filter or request a dedicated node via{" "}
                      <Link
                        href="/desk"
                        className="text-[#51B67C] underline hover:text-[#E5E9E4]"
                      >
                        Private Desk
                      </Link>
                      .
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#16261D] pt-4">
                {!isLite ? (
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(templateUri);
                      setCopiedUriId(tpl.id);
                      setTimeout(() => setCopiedUriId(null), 1800);
                    }}
                    title="Copy canonical template URI for SDK & x402 Agent API"
                    className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#24382C] bg-[#0B120E] px-2.5 py-2 font-mono text-[11px] text-[#8F9D93] hover:border-[#51B67C] hover:text-[#E5E9E4]"
                  >
                    {copiedUriId === tpl.id ? (
                      <>
                        <Check className="h-3 w-3 text-[#51B67C]" />
                        Copied URI
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        {templateUri}
                      </>
                    )}
                  </button>
                ) : (
                  <span className="font-mono text-xs text-[#8F9D93]">
                    {liveToken.isLaunched
                      ? wallet.isConnected
                        ? `Fee: ${formatBpsPercent(feeComparison.splBps)} in ${liveToken.ticker}`
                        : `-0.15% extra rebate in ${liveToken.ticker}`
                      : `Fee: ${formatBpsPercent(feeComparison.usdcBps)} on Solana`}
                  </span>
                )}

                <button
                  type="button"
                  disabled={!activeOffer}
                  onClick={() => {
                    if (activeOffer) {
                      handleLaunchCheckout(
                        tpl,
                        activeModelId,
                        activeOffer,
                        selectedRail,
                      );
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#51B67C] bg-[#16834B] px-4 py-2 font-mono text-xs font-semibold text-[#060907] transition-colors hover:bg-[#51B67C] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Zap className="h-3.5 w-3.5" />
                  Deploy in 1 Click
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {!isLite && (
        <section className="rounded-[2px] border border-[#1C3024] bg-[#070C09] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-mono text-xs font-semibold text-[#51B67C]">
              <Terminal className="h-4 w-4" />
              Autonomous Agent &amp; x402 Programmatic Stack Provisioning
            </div>
            <a
              href="/api/v1/agent/templates"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-mono text-xs text-[#51B67C] hover:underline"
            >
              GET /api/v1/agent/templates
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          </div>
          <p className="mt-1.5 text-xs text-[#8F9D93]">
            AI agents and SDK clients can boot any preconfigured stack by
            passing its <code className="text-[#E5E9E4]">veyoph-tpl:...</code>{" "}
            URI in the <code className="text-[#E5E9E4]">dockerImage</code> field
            when creating a rental quote or settling an x402 compute lease on
            Solana Mainnet.
          </p>
        </section>
      )}

      <VastCryptoCheckoutModal
        offer={checkoutState?.offer ?? null}
        onClose={() => setCheckoutState(null)}
        initialDurationHours={durationHours}
        initialPaymentAsset={
          checkoutState?.asset ?? (liveToken.isLaunched ? "SPL" : "USDC")
        }
        initialDiskGb={checkoutState?.diskGb ?? 120}
        initialTemplateId={checkoutState?.templateId ?? "vllm-openai"}
        initialModelChoiceId={checkoutState?.modelChoiceId ?? "auto"}
      />
    </div>
  );
}
