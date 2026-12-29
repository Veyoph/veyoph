"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Check,
  Coins,
  Cpu,
  Gauge,
  Layers,
  Share2,
  Sparkles,
  Terminal,
  Zap,
} from "lucide-react";
import { useAuthSession } from "@/components/providers/app-providers";
import { useUiMode } from "@/components/providers/ui-mode-provider";
import { VastCryptoCheckoutModal } from "@/components/rentals/vast-crypto-checkout-modal";
import {
  BENCHMARK_BATCH_OPTIONS,
  BENCHMARK_CONTEXT_OPTIONS,
  BENCHMARK_MODEL_PRESETS,
  buildBenchmarkQueryString,
  calculateGpuBenchmarks,
  type BenchmarkBatchSize,
  type BenchmarkHardwareRow,
  type BenchmarkModelId,
  type BenchmarkQueryInput,
  type BenchmarkSortMode,
} from "@/lib/benchmarks/engine";
import type {
  PaidVastPaymentAsset,
  VastPaymentAsset,
} from "@/lib/db/repository";
import type { NormalizedGpuOffer } from "@/lib/providers/types";
import type { AiTemplateId, StackModelChoiceId } from "@/lib/rentals/ai-templates";
import {
  QUANTIZATION_OPTIONS,
  type SizerQuantization,
} from "@/lib/sizing/llm-sizer";
import { resolveLiveTokenConfig } from "@/lib/token";
import { formatBpsPercent, type HolderTierId } from "@/lib/token-utility";

function formatUsd(val: number): string {
  if (!Number.isFinite(val)) return "$0.00";
  if (val > 0 && val < 0.01) return `$${val.toFixed(4)}`;
  return `$${val.toFixed(2)}`;
}

function formatCtxLabel(tokens: number): string {
  return `${Math.round(tokens / 1024)}K`;
}

export function BenchmarksTerminal({
  offers,
  initialInput,
}: {
  offers: NormalizedGpuOffer[];
  initialInput: BenchmarkQueryInput;
}) {
  const { isLite, setUiMode } = useUiMode();
  const auth = useAuthSession();
  const liveToken = resolveLiveTokenConfig();

  const [modelId, setModelId] = useState<BenchmarkModelId>(initialInput.modelId);
  const [quantization, setQuantization] = useState<SizerQuantization>(
    initialInput.quantization
  );
  const [batchSize, setBatchSize] = useState<BenchmarkBatchSize>(
    initialInput.batchSize
  );
  const [contextTokens, setContextTokens] = useState<number>(
    initialInput.contextTokens
  );
  const [sortBy, setSortBy] = useState<BenchmarkSortMode>(initialInput.sortBy);
  const [selectedRail, setSelectedRail] = useState<PaidVastPaymentAsset>(
    liveToken.isLaunched ? "SPL" : "USDC"
  );
  const [copiedShare, setCopiedShare] = useState(false);

  const [checkoutState, setCheckoutState] = useState<{
    offer: NormalizedGpuOffer;
    templateId: AiTemplateId;
    modelChoiceId: StackModelChoiceId;
    diskGb: number;
    asset: VastPaymentAsset;
  } | null>(null);

  const holderTierId: HolderTierId = auth.tokenStanding?.tier.id ?? "open";
  const railOptions: PaidVastPaymentAsset[] = liveToken.isLaunched
    ? ["USDC", "SOL", "SPL", "NVDA"]
    : ["USDC", "SOL", "NVDA"];

  const currentInput: BenchmarkQueryInput = useMemo(
    () => ({
      modelId,
      quantization,
      batchSize,
      contextTokens,
      sortBy,
    }),
    [modelId, quantization, batchSize, contextTokens, sortBy]
  );

  const shareQuery = useMemo(
    () => buildBenchmarkQueryString(currentInput),
    [currentInput]
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const targetUrl = `${window.location.pathname}?${shareQuery}`;
    window.history.replaceState(null, "", targetUrl);
  }, [shareQuery]);

  const suite = useMemo(
    () =>
      calculateGpuBenchmarks({
        input: currentInput,
        offers,
        holderTierId,
      }),
    [currentInput, offers, holderTierId]
  );

  const bestValueRow = useMemo(() => {
    if (suite.rows.length === 0) return null;
    return [...suite.rows].sort((a, b) =>
      liveToken.isLaunched
        ? a.splCostPer1MTokensUsd - b.splCostPer1MTokensUsd
        : a.usdcCostPer1MTokensUsd - b.usdcCostPer1MTokensUsd
    )[0];
  }, [liveToken.isLaunched, suite.rows]);

  const fastestRow = useMemo(() => {
    if (suite.rows.length === 0) return null;
    return [...suite.rows].sort(
      (a, b) => b.totalTokensPerSec - a.totalTokensPerSec
    )[0];
  }, [suite.rows]);

  const handleCopyShareLink = async () => {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/benchmarks?${shareQuery}`;
    await navigator.clipboard.writeText(url);
    setCopiedShare(true);
    setTimeout(() => setCopiedShare(false), 1800);
  };

  const handleBootDirect = (row: BenchmarkHardwareRow) => {
    if (!row.bestDirectCryptoOffer) return;
    setCheckoutState({
      offer: row.bestDirectCryptoOffer,
      templateId: row.recommendedTemplateId,
      modelChoiceId: row.recommendedStackModelId,
      diskGb: row.recommendedDiskGb,
      asset: selectedRail,
    });
  };

  return (
    <div className="mt-8 space-y-8">
      {/* Control Panel */}
      <section className="rounded-[2px] border border-[#26382D] bg-[#0B120E] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E2E24] pb-4">
          <div className="flex items-center gap-2 font-mono text-xs text-[#51B67C]">
            <Gauge className="h-4 w-4" />
            <span>
              {isLite
                ? "Pick your open model and concurrency"
                : "Roofline Throughput & Token Economics Configurator"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-[2px] border border-[#26382D] bg-[#070C09] p-0.5 font-mono text-[11px]">
              {railOptions.map((rail) => (
                <button
                  key={rail}
                  type="button"
                  onClick={() => setSelectedRail(rail)}
                  className={`rounded-[2px] px-2 py-1 transition-colors ${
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

            <button
              type="button"
              onClick={() => void handleCopyShareLink()}
              className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#26382D] bg-[#070C09] px-3 py-1.5 font-mono text-xs text-[#E5E9E4] hover:border-[#51B67C]"
            >
              {copiedShare ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#51B67C]" />
                  Link Copied
                </>
              ) : (
                <>
                  <Share2 className="h-3.5 w-3.5 text-[#51B67C]" />
                  Share Benchmark
                </>
              )}
            </button>

            <Link
              href={`/size?model=${modelId}&quant=${quantization}&ctx=${contextTokens}`}
              className="inline-flex items-center gap-1 rounded-[2px] border border-[#26382D] bg-[#070C09] px-3 py-1.5 font-mono text-xs text-[#9AA89E] hover:border-[#51B67C] hover:text-[#E5E9E4]"
            >
              <Cpu className="h-3.5 w-3.5 text-[#51B67C]" />
              Inspect VRAM (/size)
            </Link>
          </div>
        </div>

        {/* Model Selector Pills */}
        <div className="mt-5">
          <div className="font-mono text-[11px] tracking-wider text-[#8F9D93]">
            Open-Weight Model
          </div>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {BENCHMARK_MODEL_PRESETS.map((preset) => {
              const active = preset.id === modelId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setModelId(preset.id as BenchmarkModelId);
                  }}
                  className={`flex flex-col items-start rounded-[2px] border p-3 text-left transition-colors ${
                    active
                      ? "border-[#51B67C] bg-[#0E2418] text-[#E5E9E4]"
                      : "border-[#223328] bg-[#070C09] text-[#9AA89E] hover:border-[#375341] hover:text-[#E5E9E4]"
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="font-display text-sm font-semibold text-[#E5E9E4]">
                      {preset.label}
                    </span>
                    <span className="rounded-[2px] border border-[#26382D] bg-[#0B140F] px-1.5 py-0.5 font-mono text-[10px] text-[#51B67C]">
                      {preset.shortBadge}
                    </span>
                  </div>
                  <span className="mt-1 font-mono text-[11px] text-[#7D8E83]">
                    {preset.familyTag}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Precision + Batch + Context + Sort */}
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="font-mono text-[11px] tracking-wider text-[#8F9D93]">
              Weight Precision
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {QUANTIZATION_OPTIONS.map((q) => {
                const active = q.id === quantization;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setQuantization(q.id)}
                    className={`rounded-[2px] border px-2.5 py-1.5 font-mono text-xs transition-colors ${
                      active
                        ? "border-[#51B67C] bg-[#16834B] font-semibold text-[#060907]"
                        : "border-[#24382C] bg-[#070C09] text-[#9AA89E] hover:text-[#E5E9E4]"
                    }`}
                  >
                    {q.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="font-mono text-[11px] tracking-wider text-[#8F9D93]">
              vLLM Concurrency (Batch)
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {BENCHMARK_BATCH_OPTIONS.map((b) => {
                const active = b === batchSize;
                return (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setBatchSize(b)}
                    className={`rounded-[2px] border px-2.5 py-1.5 font-mono text-xs transition-colors ${
                      active
                        ? "border-[#51B67C] bg-[#16834B] font-semibold text-[#060907]"
                        : "border-[#24382C] bg-[#070C09] text-[#9AA89E] hover:text-[#E5E9E4]"
                    }`}
                  >
                    {b}x
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="font-mono text-[11px] tracking-wider text-[#8F9D93]">
              Context Window
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {BENCHMARK_CONTEXT_OPTIONS.map((ctx) => {
                const active = ctx === contextTokens;
                return (
                  <button
                    key={ctx}
                    type="button"
                    onClick={() => setContextTokens(ctx)}
                    className={`rounded-[2px] border px-2.5 py-1.5 font-mono text-xs transition-colors ${
                      active
                        ? "border-[#51B67C] bg-[#16834B] font-semibold text-[#060907]"
                        : "border-[#24382C] bg-[#070C09] text-[#9AA89E] hover:text-[#E5E9E4]"
                    }`}
                  >
                    {formatCtxLabel(ctx)}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="font-mono text-[11px] tracking-wider text-[#8F9D93]">
              Rank Configurations By
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {[
                { id: "cost_per_1m" as const, label: "$/1M Tokens" },
                { id: "throughput" as const, label: "Max tok/s" },
                { id: "hourly_price" as const, label: "Lowest $/hr" },
              ].map((opt) => {
                const active = opt.id === sortBy;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSortBy(opt.id)}
                    className={`rounded-[2px] border px-2.5 py-1.5 font-mono text-xs transition-colors ${
                      active
                        ? "border-[#51B67C] bg-[#16834B] font-semibold text-[#060907]"
                        : "border-[#24382C] bg-[#070C09] text-[#9AA89E] hover:text-[#E5E9E4]"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Summary KPI Strip */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-[2px] border border-[#146B45] bg-[#08130D] p-5">
          <div className="font-mono text-[11px] tracking-wider text-[#51B67C]">
            Lowest Private Cost per 1M Tokens
          </div>
          <div className="mt-2 font-display text-3xl font-semibold text-[#E5E9E4]">
            {bestValueRow
              ? `${formatUsd(
                  liveToken.isLaunched
                    ? bestValueRow.splCostPer1MTokensUsd
                    : bestValueRow.usdcCostPer1MTokensUsd
                )} / 1M tok`
              : "No single cluster fit"}
          </div>
          <div className="mt-1.5 font-mono text-xs text-[#8F9D93]">
            {bestValueRow
              ? `On ${bestValueRow.topologyLabel} · Save ~${bestValueRow.savingsVsClosedReferencePct}% vs ${suite.closedApiBaseline.tierLabel}`
              : "Reduce precision or context window to fit standard GPU clusters."}
          </div>
        </div>

        <div className="rounded-[2px] border border-[#26382D] bg-[#0B120E] p-5">
          <div className="font-mono text-[11px] tracking-wider text-[#51B67C]">
            Peak Aggregate Throughput ({batchSize}x Batch)
          </div>
          <div className="mt-2 font-display text-3xl font-semibold text-[#E5E9E4]">
            {fastestRow ? `~${fastestRow.totalTokensPerSec} tok/s` : "0 tok/s"}
          </div>
          <div className="mt-1.5 font-mono text-xs text-[#8F9D93]">
            {fastestRow
              ? `${fastestRow.topologyLabel} · ~${fastestRow.perUserTokensPerSec} tok/s per stream`
              : "Select a compatible quantization"}
          </div>
        </div>

        <div className="rounded-[2px] border border-[#26382D] bg-[#0B120E] p-5">
          <div className="font-mono text-[11px] tracking-wider text-[#51B67C]">
            {liveToken.isLaunched
              ? `Closed API Baseline vs ${liveToken.ticker} Settlement`
              : "Closed API Baseline vs Solana Settlement"}
          </div>
          <div className="mt-2 font-display text-3xl font-semibold text-[#E5E9E4]">
            {formatUsd(suite.closedApiBaseline.lowPer1MTokensUsd)} to{" "}
            {formatUsd(suite.closedApiBaseline.highPer1MTokensUsd)}
          </div>
          <div className="mt-1.5 font-mono text-xs text-[#8F9D93]">
            {liveToken.isLaunched
              ? `Per 1M output tokens · Settling in ${liveToken.ticker} saves extra 0.15% (Fee: ${formatBpsPercent(suite.splFeeBps)})`
              : `Per 1M output tokens · Direct USDC / SOL / NVDAx clearing (${formatBpsPercent(suite.usdcFeeBps)} fee)`}
          </div>
        </div>
      </section>

      {/* Benchmark Rows */}
      {suite.rows.length === 0 ? (
        <div className="rounded-[2px] border border-[#26382D] bg-[#0B120E] p-8 text-center">
          <p className="font-display text-lg font-semibold text-[#E5E9E4]">
            Required VRAM ({suite.requiredVramGb} GB) exceeds single-node 8x GPU
            clusters.
          </p>
          <p className="mt-2 text-sm text-[#8F9D93]">
            Switch precision from {suite.quantLabel} to Q4_K_M or FP8, or submit
            a multi-node cluster RFQ on the Private Compute Desk.
          </p>
          <div className="mt-4 flex justify-center gap-3">
            <button
              type="button"
              onClick={() => setQuantization("q4_k_m")}
              className="rounded-[2px] border border-[#51B67C] bg-[#16834B] px-4 py-2 font-mono text-xs font-semibold text-[#060907]"
            >
              Switch to Q4_K_M
            </button>
            <Link
              href="/desk"
              className="rounded-[2px] border border-[#26382D] bg-[#070C09] px-4 py-2 font-mono text-xs text-[#E5E9E4]"
            >
              Open Sealed-Bid Desk
            </Link>
          </div>
        </div>
      ) : (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-[#8F9D93]">
            <span>
              Minimum VRAM required:{" "}
              <strong className="text-[#E5E9E4]">{suite.requiredVramGb} GB</strong>{" "}
              ({suite.activeWeightsGb} GB active weights + KV cache)
            </span>
            {isLite && (
              <button
                type="button"
                onClick={() => setUiMode("pro")}
                className="text-[#51B67C] hover:underline"
              >
                Switch to Pro view for memory bandwidth &amp; JSON API
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3">
            {suite.rows.map((row, idx) => {
              const isBestValue = bestValueRow?.rowId === row.rowId;
              const effectiveCostPer1M = liveToken.isLaunched
                ? row.splCostPer1MTokensUsd
                : row.usdcCostPer1MTokensUsd;
              const effectiveHourly = liveToken.isLaunched
                ? row.splEffectiveHourlyUsd
                : row.usdcEffectiveHourlyUsd;

              return (
                <article
                  key={row.rowId}
                  className={`rounded-[2px] border p-5 transition-colors ${
                    isBestValue
                      ? "border-[#51B67C] bg-gradient-to-r from-[#0C2116] to-[#08100C]"
                      : "border-[#223328] bg-[#0B120E] hover:border-[#375341]"
                  }`}
                >
                  <div className="grid grid-cols-1 items-center gap-5 lg:grid-cols-12">
                    {/* Hardware & Topology */}
                    <div className="lg:col-span-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-lg font-semibold text-[#E5E9E4]">
                          {row.topologyLabel}
                        </h3>
                        {isBestValue && (
                          <span className="inline-flex items-center gap-1 rounded-[2px] border border-[#51B67C]/50 bg-[#16834B]/25 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#6AF0A2]">
                            <Sparkles className="h-3 w-3" />
                            Best $/1M Tokens
                          </span>
                        )}
                        {idx === 0 && !isBestValue && (
                          <span className="rounded-[2px] border border-[#26382D] bg-[#070C09] px-2 py-0.5 font-mono text-[10px] text-[#51B67C]">
                            #1 Ranked
                          </span>
                        )}
                      </div>
                      <div className="mt-1 font-mono text-xs text-[#8F9D93]">
                        {row.totalVramGb} GB {row.spec.memoryType} (+
                        {row.vramHeadroomGb} GB headroom)
                        {!isLite &&
                          ` · ${row.spec.memoryBandwidthGBs * row.gpuCount} GB/s raw BW`}
                      </div>
                      <div className="mt-1 font-mono text-[11px] text-[#51B67C]">
                        {row.pricingSource === "live_orderbook"
                          ? `Live floor via ${row.bestMarketProviderLabel}`
                          : "16-Cloud reference floor"}
                      </div>
                    </div>

                    {/* Throughput */}
                    <div className="lg:col-span-3">
                      <div className="font-mono text-[11px] text-[#8F9D93]">
                        Estimated Throughput ({batchSize}x)
                      </div>
                      <div className="mt-0.5 font-mono text-xl font-semibold text-[#E5E9E4]">
                        ~{row.totalTokensPerSec} tok/s
                      </div>
                      <div className="mt-0.5 font-mono text-xs text-[#51B67C]">
                        ~{row.perUserTokensPerSec} tok/s per user ·{" "}
                        {row.tokensPerHourMillions}M tok/hr
                      </div>
                    </div>

                    {/* $/hr & $/1M Tokens */}
                    <div className="lg:col-span-2">
                      <div className="font-mono text-[11px] text-[#8F9D93]">
                        Effective $/1M Tokens
                      </div>
                      <div className="mt-0.5 font-display text-2xl font-semibold text-[#51E08E]">
                        {formatUsd(effectiveCostPer1M)}
                      </div>
                      <div className="mt-0.5 font-mono text-xs text-[#8F9D93]">
                        {formatUsd(effectiveHourly)}/hr in{" "}
                        {liveToken.isLaunched ? liveToken.ticker : "USDC"}
                        {row.savingsVsClosedReferencePct > 0 &&
                          ` · -${row.savingsVsClosedReferencePct}% vs API`}
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex flex-wrap items-center justify-start gap-2 lg:col-span-3 lg:justify-end">
                      {row.bestDirectCryptoOffer ? (
                        <button
                          type="button"
                          onClick={() => handleBootDirect(row)}
                          className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#51B67C] bg-[#16834B] px-4 py-2 font-mono text-xs font-semibold text-[#060907] transition-colors hover:bg-[#51B67C]"
                        >
                          <Zap className="h-3.5 w-3.5" />
                          Boot in 1 Click ({row.bestDirectCryptoProviderLabel})
                        </button>
                      ) : (
                        <Link
                          href={`/templates?category=openai_api&model=${row.recommendedStackModelId}`}
                          className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#51B67C] bg-[#0C442C] px-3.5 py-2 font-mono text-xs font-semibold text-[#E5E9E4] transition-colors hover:bg-[#16834B]"
                        >
                          <Layers className="h-3.5 w-3.5 text-[#51E08E]" />
                          Open in /templates
                        </Link>
                      )}

                      {!isLite && (
                        <Link
                          href={`/market?search=${encodeURIComponent(
                            row.spec.matchTokens[0] ?? row.spec.displayName
                          )}`}
                          className="inline-flex items-center gap-1 rounded-[2px] border border-[#26382D] bg-[#070C09] px-3 py-2 font-mono text-xs text-[#9AA89E] hover:border-[#51B67C] hover:text-[#E5E9E4]"
                        >
                          Market
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </Link>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Pro Mode: Agent API & Methodology Footer */}
      {!isLite && (
        <section className="rounded-[2px] border border-[#1C3024] bg-[#070C09] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-mono text-xs font-semibold text-[#51B67C]">
              <Terminal className="h-4 w-4" />
              Programmatic Agent Benchmark API &amp; Roofline Methodology
            </div>
            <a
              href={`/api/v1/agent/benchmarks?${shareQuery}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-mono text-xs text-[#51B67C] hover:underline"
            >
              GET /api/v1/agent/benchmarks?{shareQuery}
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[#8F9D93]">
            Throughput estimates model HBM and GDDR memory-bandwidth bounds for
            active parameters plus PagedAttention KV-cache reads across{" "}
            <code className="text-[#E5E9E4]">1x to 32x</code> continuous vLLM
            batching, incorporating multi-GPU tensor-parallel all-reduce
            overhead. Effective <code className="text-[#E5E9E4]">$/1M tokens</code>{" "}
            combines live hourly compute offers with{" "}
            {liveToken.isLaunched ? (
              <>
                <span className="inline-flex items-center gap-1 text-[#E5E9E4]">
                  <Coins className="h-3 w-3 text-[#51B67C]" />
                  {liveToken.ticker}
                </span>{" "}
                settlement rebates on Solana Mainnet.
              </>
            ) : (
              "non-custodial Solana Mainnet settlement."
            )}
          </p>
        </section>
      )}

      <VastCryptoCheckoutModal
        offer={checkoutState?.offer ?? null}
        onClose={() => setCheckoutState(null)}
        initialDurationHours={4}
        initialPaymentAsset={
          checkoutState?.asset ?? (liveToken.isLaunched ? "SPL" : "USDC")
        }
        initialDiskGb={checkoutState?.diskGb ?? 140}
        initialTemplateId={checkoutState?.templateId ?? "vllm-openai"}
        initialModelChoiceId={checkoutState?.modelChoiceId ?? "auto"}
      />
    </div>
  );
}
