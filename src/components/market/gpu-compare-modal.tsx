"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowUpRight,
  Check,
  Coins,
  Columns3,
  Copy,
  Sparkles,
  Trophy,
  X,
} from "lucide-react";
import {
  buildMarketCompareQuery,
  COMPARE_DURATION_OPTIONS,
  compareGpuOffers,
  formatCompareGpuTitle,
  MAX_COMPARE_OFFERS,
  type CompareWinnerBadge,
} from "@/lib/market/compare";
import type { NormalizedGpuOffer } from "@/lib/providers/types";
import { resolveLiveTokenConfig } from "@/lib/token";
import type { HolderTierId } from "@/lib/token-utility";

function badgeClassName(badge: CompareWinnerBadge): string {
  if (badge === "Best $/GB VRAM") {
    return "border-[#51E08E]/60 bg-[#0E2B1C] text-[#6BF0A2]";
  }
  if (badge === "Lowest $/hr") {
    return "border-[#3FA66B]/60 bg-[#0D2418] text-[#8DE6B2]";
  }
  if (badge === "Most VRAM") {
    return "border-[#2D5E43] bg-[#0B1D14] text-[#CBEAD8]";
  }
  return "border-[#254935] bg-[#0A1811] text-[#9BD9B5]";
}

export function GpuCompareDock({
  selectedOffers,
  onOpenModal,
  onRemoveOffer,
  onClearAll,
  onAutoFillThree,
  durationHours,
}: {
  selectedOffers: NormalizedGpuOffer[];
  onOpenModal: () => void;
  onRemoveOffer: (offerId: string) => void;
  onClearAll: () => void;
  onAutoFillThree: () => void;
  durationHours: number;
}) {
  const [copied, setCopied] = useState(false);

  if (selectedOffers.length === 0) return null;

  const handleCopyShareUrl = async () => {
    if (typeof window === "undefined") return;
    const query = buildMarketCompareQuery(
      selectedOffers.map((o) => o.id),
      durationHours
    );
    const shareUrl = `${window.location.origin}/market${query ? `?${query}` : ""}`;
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      role="region"
      aria-label="Selected GPUs for side-by-side comparison"
      className="fixed inset-x-0 bottom-4 z-30 mx-auto max-w-5xl px-4"
    >
      <div className="flex flex-col gap-3 rounded-2xl border border-[#2C5B41] bg-[#08120D]/95 p-3.5 shadow-[0_20px_60px_rgba(0,0,0,0.75)] backdrop-blur-md sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#10261B] px-2.5 py-1 font-mono text-xs font-semibold text-[#51E08E]">
            <Columns3 className="h-3.5 w-3.5" />
            {selectedOffers.length}/{MAX_COMPARE_OFFERS} Selected
          </span>

          {selectedOffers.map((offer) => (
            <span
              key={offer.id}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1F3A2B] bg-[#0C1912] px-2.5 py-1 text-xs text-[#E5E9E4]"
            >
              <span className="max-w-[150px] truncate font-medium">
                {formatCompareGpuTitle(offer)}
              </span>
              <span className="font-mono text-[11px] text-[#7AD3A0] tabular-nums">
                ${offer.hourly_price_usd.toFixed(2)}/h
              </span>
              <button
                type="button"
                onClick={() => onRemoveOffer(offer.id)}
                aria-label={`Remove ${formatCompareGpuTitle(offer)} from comparison`}
                className="ml-0.5 rounded p-0.5 text-[#8F9D93] hover:bg-[#162B1F] hover:text-[#E5E9E4]"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}

          {selectedOffers.length < MAX_COMPARE_OFFERS && (
            <button
              type="button"
              onClick={onAutoFillThree}
              className="inline-flex items-center gap-1 rounded-lg border border-dashed border-[#2B523C] px-2.5 py-1 text-xs font-medium text-[#9BD9B5] transition-colors hover:border-[#51B67C] hover:text-[#E5E9E4]"
            >
              <Sparkles className="h-3 w-3 text-[#51B67C]" />
              Fill to 3 GPUs
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => void handleCopyShareUrl()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#233B2D] bg-[#0C1610] px-3 py-2 text-xs font-medium text-[#C5D3CA] transition-colors hover:border-[#51B67C] hover:text-[#E5E9E4]"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[#51E08E]" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-[#8F9D93]" />
            )}
            {copied ? "Link Copied" : "Share"}
          </button>

          <button
            type="button"
            onClick={onClearAll}
            className="rounded-xl px-2.5 py-2 text-xs font-medium text-[#8F9D93] transition-colors hover:text-[#E5E9E4]"
          >
            Clear
          </button>

          <button
            type="button"
            onClick={onOpenModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#51B67C] px-4 py-2 text-xs font-semibold text-[#060907] shadow-[0_0_20px_rgba(81,182,124,0.25)] transition-colors hover:bg-[#62C58C]"
          >
            <Columns3 className="h-3.5 w-3.5" />
            Compare Side-by-Side
          </button>
        </div>
      </div>
    </div>
  );
}

export function GpuCompareModal({
  open,
  offers,
  holderTierId = "open",
  durationHours,
  onChangeDurationHours,
  onRemoveOffer,
  onAutoFillThree,
  onClose,
  onRentCrypto,
}: {
  open: boolean;
  offers: NormalizedGpuOffer[];
  holderTierId?: HolderTierId;
  durationHours: number;
  onChangeDurationHours: (hours: number) => void;
  onRemoveOffer: (offerId: string) => void;
  onAutoFillThree: () => void;
  onClose: () => void;
  onRentCrypto: (offer: NormalizedGpuOffer) => void;
}) {
  const [copied, setCopied] = useState(false);
  const liveToken = resolveLiveTokenConfig();

  const matrix = useMemo(
    () =>
      compareGpuOffers({
        offers,
        durationHours,
        holderTierId,
      }),
    [durationHours, holderTierId, offers]
  );

  if (!open || matrix.columns.length === 0) return null;

  const activeDurationMeta =
    COMPARE_DURATION_OPTIONS.find((d) => d.hours === matrix.durationHours) ?? {
      hours: matrix.durationHours,
      label: `${matrix.durationHours} Hours`,
      shortLabel: `${matrix.durationHours}h`,
    };

  const handleCopyLink = async () => {
    if (typeof window === "undefined") return;
    const query = buildMarketCompareQuery(
      matrix.columns.map((c) => c.offer.id),
      matrix.durationHours
    );
    const shareUrl = `${window.location.origin}/market${query ? `?${query}` : ""}`;
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="gpu-compare-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[92vh] w-full max-w-6xl overflow-y-auto rounded-2xl border border-[#284B37] bg-[#070D0A] shadow-[0_30px_90px_rgba(0,0,0,0.85)]">
        {/* Sticky Modal Header */}
        <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-[#1B3124] bg-[#09120D]/95 px-5 py-4 backdrop-blur-md sm:px-7">
          <div>
            <div className="flex items-center gap-2 font-mono text-xs font-medium text-[#51E08E]">
              <Columns3 className="h-3.5 w-3.5" />
              <span>Side-by-Side GPU Matrix · Solana Mainnet Settlement</span>
            </div>
            <h2
              id="gpu-compare-modal-title"
              className="mt-1 font-display text-xl font-semibold text-[#EEF3EF] sm:text-2xl"
            >
              Compare Live GPU Hosts ({matrix.columns.length}/{MAX_COMPARE_OFFERS})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Lease Window Selector */}
            <div
              role="group"
              aria-label="Comparison lease window"
              className="inline-flex items-center rounded-xl border border-[#1E3528] bg-[#060B08] p-1"
            >
              {COMPARE_DURATION_OPTIONS.map((opt) => {
                const active = opt.hours === matrix.durationHours;
                return (
                  <button
                    key={opt.hours}
                    type="button"
                    onClick={() => onChangeDurationHours(opt.hours)}
                    className={`rounded-lg px-2.5 py-1 font-mono text-xs font-medium transition-colors ${
                      active
                        ? "bg-[#51B67C] text-[#060907]"
                        : "text-[#8F9D93] hover:text-[#E5E9E4]"
                    }`}
                  >
                    {opt.shortLabel}
                  </button>
                );
              })}
            </div>

            {matrix.columns.length < MAX_COMPARE_OFFERS && (
              <button
                type="button"
                onClick={onAutoFillThree}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#274B36] bg-[#0D1B13] px-3 py-2 text-xs font-medium text-[#AEE6C5] transition-colors hover:border-[#51B67C] hover:text-[#E5E9E4]"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#51B67C]" />
                Auto-Fill 3 Tiers
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#243E2F] bg-[#0C1610] px-3 py-2 text-xs font-medium text-[#D6E3DA] transition-colors hover:border-[#51B67C]"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-[#51E08E]" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-[#8F9D93]" />
              )}
              {copied ? "Copied Share URL" : "Copy Share Link"}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close GPU comparison"
              className="rounded-xl border border-[#22382B] bg-[#0C1510] p-2 text-[#8F9D93] transition-colors hover:border-[#51B67C] hover:text-[#E5E9E4]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Columns Grid */}
        <div className="p-5 sm:p-7">
          <div
            className={`grid gap-4 ${
              matrix.columns.length === 1
                ? "max-w-lg grid-cols-1"
                : matrix.columns.length === 2
                  ? "grid-cols-1 md:grid-cols-2"
                  : "grid-cols-1 lg:grid-cols-3"
            }`}
          >
            {matrix.columns.map((col) => {
              const isValueWinner =
                matrix.columns.length > 1 &&
                col.offer.id === matrix.winners.bestValuePerGbOfferId;
              const isPriceWinner =
                matrix.columns.length > 1 &&
                col.offer.id === matrix.winners.lowestHourlyOfferId;

              return (
                <div
                  key={col.offer.id}
                  className={`flex flex-col justify-between rounded-2xl border p-5 transition-all ${
                    isValueWinner
                      ? "border-[#51E08E]/60 bg-gradient-to-b from-[#0E2217] to-[#08110C] shadow-[0_0_35px_rgba(81,224,142,0.09)]"
                      : "border-[#1D3225] bg-[#0A120E]"
                  }`}
                >
                  <div>
                    {/* Top Badges + Remove */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {col.badges.map((badge) => (
                          <span
                            key={badge}
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium ${badgeClassName(badge)}`}
                          >
                            {badge === "Best $/GB VRAM" && (
                              <Trophy className="h-3 w-3 text-[#51E08E]" />
                            )}
                            {badge}
                          </span>
                        ))}
                      </div>

                      {matrix.columns.length > 1 && (
                        <button
                          type="button"
                          onClick={() => onRemoveOffer(col.offer.id)}
                          title="Remove from comparison"
                          aria-label={`Remove ${col.displayTitle}`}
                          className="rounded-lg p-1 text-[#6F8277] hover:bg-[#13241B] hover:text-[#E5E9E4]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    {/* GPU Identity */}
                    <div className="mt-3.5 border-b border-[#182B20] pb-4">
                      <h3 className="font-display text-xl font-semibold text-[#F1F6F3]">
                        {col.displayTitle}
                      </h3>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[#94A69B]">
                        <span className="font-medium text-[#D2E0D7]">
                          {col.providerLabel}
                        </span>
                        <span>·</span>
                        <span>{col.categoryLabel}</span>
                        {col.offer.region && (
                          <>
                            <span>·</span>
                            <span>{col.offer.region}</span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Metric Rows */}
                    <dl className="mt-4 space-y-3 text-xs">
                      <div className="flex items-baseline justify-between rounded-xl border border-[#16281E] bg-[#070D0A] px-3.5 py-2.5">
                        <dt className="text-[#8EA095]">Hourly Compute</dt>
                        <dd className="text-right font-mono tabular-nums">
                          <span
                            className={`text-base font-semibold ${
                              isPriceWinner ? "text-[#51E08E]" : "text-[#EEF3EF]"
                            }`}
                          >
                            ${col.hourlyComputeUsd.toFixed(2)}/hr
                          </span>
                          {col.offer.gpu_count > 1 && (
                            <span className="ml-1.5 text-[11px] text-[#788B80]">
                              (${col.pricePerGpuHourlyUsd.toFixed(2)}/GPU)
                            </span>
                          )}
                        </dd>
                      </div>

                      <div className="flex items-baseline justify-between rounded-xl border border-[#16281E] bg-[#070D0A] px-3.5 py-2.5">
                        <dt className="text-[#8EA095]">VRAM &amp; $/GB/hr</dt>
                        <dd className="text-right font-mono tabular-nums">
                          <span className="font-semibold text-[#EEF3EF]">
                            {col.offer.total_vram_gb} GB
                          </span>
                          <span
                            className={`ml-2 rounded bg-[#0E2117] px-1.5 py-0.5 text-[11px] font-medium ${
                              isValueWinner ? "text-[#51E08E]" : "text-[#9AB0A3]"
                            }`}
                          >
                            ${col.pricePerGbVramHourlyUsd.toFixed(3)}/GB/h
                          </span>
                        </dd>
                      </div>

                      <div className="flex items-baseline justify-between rounded-xl border border-[#1C3828] bg-[#0A1710] px-3.5 py-2.5">
                        <dt className="text-[#9BD9B5]">
                          {liveToken.isLaunched
                            ? `${activeDurationMeta.label} in ${liveToken.ticker}`
                            : `${activeDurationMeta.label} in USDC / SOL`}
                        </dt>
                        <dd className="text-right font-mono tabular-nums">
                          <div className="text-sm font-semibold text-[#51E08E]">
                            $
                            {(liveToken.isLaunched
                              ? col.splDurationTotalUsd
                              : col.usdcDurationTotalUsd
                            ).toFixed(2)}
                          </div>
                          <div className="text-[10px] text-[#7E9487]">
                            {liveToken.isLaunched
                              ? `vs $${col.usdcDurationTotalUsd.toFixed(2)} USDC (-0.15% rebate)`
                              : "Includes Solana escrow clearing"}
                          </div>
                        </dd>
                      </div>

                      <div className="rounded-xl border border-[#16281E] bg-[#070D0A] px-3.5 py-2.5">
                        <div className="flex items-center justify-between">
                          <dt className="text-[#8EA095]">Max Open AI Fit</dt>
                          <dd className="font-mono font-semibold text-[#DCF4E6]">
                            {col.workloadFit.label}
                          </dd>
                        </div>
                        <div className="mt-1 text-right text-[11px] text-[#75887D]">
                          {col.workloadFit.detail}
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 rounded-xl border border-[#16281E] bg-[#070D0A] px-3.5 py-2.5 text-center font-mono">
                        <div>
                          <div className="text-[10px] text-[#6F8277]">CPU</div>
                          <div className="mt-0.5 text-xs text-[#E5E9E4] tabular-nums">
                            {col.offer.cpu_cores ? `${col.offer.cpu_cores} vCPU` : "Host"}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-[#6F8277]">Sys RAM</div>
                          <div className="mt-0.5 text-xs text-[#E5E9E4] tabular-nums">
                            {col.offer.system_ram_gb
                              ? `${col.offer.system_ram_gb} GB`
                              : "Host"}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-[#6F8277]">Uptime</div>
                          <div className="mt-0.5 text-xs text-[#51B67C] tabular-nums">
                            {col.reliabilityPct !== null
                              ? `${col.reliabilityPct.toFixed(1)}%`
                              : "Verified"}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between px-1 pt-0.5 text-[11px] text-[#83968B]">
                        <span>Settlement</span>
                        <span
                          className={
                            col.isDirectCrypto
                              ? "font-medium text-[#7AD3A0]"
                              : "text-[#9AA89E]"
                          }
                        >
                          {col.settlementLabel}
                        </span>
                      </div>
                    </dl>
                  </div>

                  {/* Primary Action */}
                  <div className="mt-5 border-t border-[#172A1F] pt-4">
                    {col.isDirectCrypto ? (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onRentCrypto(col.offer);
                        }}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#51B67C] px-4 py-3 text-sm font-semibold text-[#060907] transition-colors hover:bg-[#62C58C]"
                      >
                        <Coins className="h-4 w-4" />
                        {liveToken.isLaunched
                          ? `Rent with Crypto (${liveToken.ticker} / NVDAx / USDC / SOL)`
                          : "Rent with Crypto (USDC / SOL / NVDAx)"}
                      </button>
                    ) : (
                      <a
                        href={col.offer.source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#264131] bg-[#101C15] px-4 py-3 text-sm font-medium text-[#E5E9E4] transition-colors hover:border-[#51B67C]"
                      >
                        Open on {col.providerLabel}
                        <ArrowUpRight className="h-4 w-4 text-[#51B67C]" />
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#17291E] bg-[#08100C] px-4 py-3 font-mono text-xs text-[#7E9186]">
            <span>
              Direct crypto rentals lock into Veyoph Compute Escrow on Solana
              Mainnet (30-min automatic buyer self-refund guard).
            </span>
            <span className="text-[#51B67C]">
              Agent JSON API: /api/v1/agent/compare
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
