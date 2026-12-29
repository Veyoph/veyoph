"use client";

import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Columns3,
  TrendingDown,
  Zap,
} from "lucide-react";
import {
  recomputeRowDurationTotals,
  SPREAD_DURATION_OPTIONS,
  type ArbitrageSpreadRow,
  type CrossCloudSpreadRadar,
} from "@/lib/market/arbitrage";
import type { NormalizedGpuOffer } from "@/lib/providers/types";
import { resolveLiveTokenConfig } from "@/lib/token";
import type { HolderTierId } from "@/lib/token-utility";

function formatUsdRate(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return "Syncing";
  return `$${n.toFixed(2)}`;
}

function formatUsdSavings(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return "$0.00";
  if (n >= 1000) {
    return `$${n.toLocaleString("en-US", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    })}`;
  }
  return `$${n.toFixed(2)}`;
}

export function CrossCloudSpreadStrip({
  initialRadar,
  holderTierId = "open",
  onRentCryptoFloor,
  onCompareSpreadOffers,
  variant = "pro",
}: {
  initialRadar: CrossCloudSpreadRadar;
  holderTierId?: HolderTierId;
  onRentCryptoFloor: (offer: NormalizedGpuOffer) => void;
  onCompareSpreadOffers: (
    offers: NormalizedGpuOffer[],
    durationHours: number
  ) => void;
  variant?: "pro" | "lite";
}) {
  const [collapsed, setCollapsed] = useState(false);
  const liveToken = resolveLiveTokenConfig();
  const [durationHours, setDurationHours] = useState<number>(
    initialRadar.durationHours || 24
  );
  const [showAllTiers, setShowAllTiers] = useState(false);

  const { data: liveRadar } = useQuery<CrossCloudSpreadRadar>({
    queryKey: ["cross-cloud-spread-radar"],
    queryFn: async () => {
      const res = await fetch("/api/v1/agent/spreads?hours=24");
      if (!res.ok) throw new Error("Failed to fetch GPU arbitrage spreads");
      return res.json();
    },
    initialData: initialRadar,
    refetchInterval: 60_000,
    staleTime: 25_000,
  });

  const activeRadar = liveRadar ?? initialRadar;

  const computedRows = useMemo(() => {
    return activeRadar.rows
      .filter((r) => r.available && r.floorPerGpuUsd !== null)
      .map((row) =>
        recomputeRowDurationTotals(row, durationHours, holderTierId)
      );
  }, [activeRadar.rows, durationHours, holderTierId]);

  if (computedRows.length === 0) {
    return null;
  }

  const visibleRows = showAllTiers ? computedRows : computedRows.slice(0, 4);
  const isLite = variant === "lite";
  const maxSpreadRounded = Math.round(activeRadar.summary.maxSpreadPct);
  const durationBadge =
    durationHours === 168
      ? "7d"
      : durationHours === 24
        ? "24h"
        : `${durationHours}h`;

  const handleCompareRow = (row: ArbitrageSpreadRow) => {
    const picked: NormalizedGpuOffer[] = [];
    const seen = new Set<string>();
    for (const q of [row.floorQuote, row.medianQuote, row.ceilingQuote]) {
      if (q?.offer && !seen.has(q.offer.id)) {
        seen.add(q.offer.id);
        picked.push(q.offer);
      }
    }
    if (picked.length > 0) {
      onCompareSpreadOffers(picked, durationHours);
    }
  };

  return (
    <section
      aria-label="16-Cloud GPU Arbitrage and Spread Radar"
      className={
        isLite
          ? "mt-6 rounded-2xl border border-[#1E3B2B] bg-[#07100B] p-5 shadow-[0_0_24px_rgba(22,131,75,0.07)]"
          : "mt-4 rounded-[2px] border border-[#1C442E] bg-[#07100B] p-4 sm:p-5"
      }
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex h-2 w-2 rounded-full bg-[#51E08E] shadow-[0_0_8px_#51E08E]" />
          <h2 className="font-display text-sm font-semibold tracking-tight text-[#E5E9E4] sm:text-base">
            16-Cloud Price Spread Radar{" "}
            {maxSpreadRounded > 0 && (
              <>
                · Up to{" "}
                <span className="font-mono text-[#51E08E]">
                  -{maxSpreadRounded}%
                </span>{" "}
                Cross-Cloud Arbitrage
              </>
            )}
          </h2>
          <span className="rounded-[2px] border border-[#234331] bg-[#0D1C14] px-2 py-0.5 font-mono text-[11px] text-[#9CC5AE]">
            {activeRadar.connectedCloudsWithStock} clouds live
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
          {/* Duration Switcher */}
          {!collapsed && (
            <div
              role="group"
              aria-label="Spread savings window"
              className="inline-flex items-center rounded-[2px] border border-[#253C2E] bg-[#0B150F] p-0.5"
            >
              {SPREAD_DURATION_OPTIONS.map((opt) => {
                const active = durationHours === opt.hours;
                return (
                  <button
                    key={opt.hours}
                    type="button"
                    onClick={() => setDurationHours(opt.hours)}
                    className={`rounded-[2px] px-2 py-0.5 text-[11px] transition-colors ${
                      active
                        ? "bg-[#51B67C] font-semibold text-[#060907]"
                        : "text-[#9AA89E] hover:text-[#E5E9E4]"
                    }`}
                  >
                    {opt.shortLabel}
                  </button>
                );
              })}
            </div>
          )}

          {!isLite && (
            <a
              href={`/api/v1/agent/spreads?hours=${durationHours}`}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden items-center gap-1 text-[#8F9D93] hover:text-[#51B67C] sm:inline-flex"
            >
              <span>Spreads API</span>
              <ArrowUpRight className="h-3 w-3" />
            </a>
          )}

          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-[2px] border border-[#253C2E] bg-[#0B150F] px-2.5 py-1 text-[#9CC5AE] transition-colors hover:border-[#51B67C] hover:text-[#E5E9E4]"
          >
            <span>{collapsed ? "Expand Radar" : "Compact"}</span>
            {collapsed ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {collapsed ? (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#16291E] pt-2.5 font-mono text-xs text-[#9AA89E]">
          <div className="flex flex-wrap items-center gap-3">
            {computedRows.slice(0, 5).map((row) => (
              <span key={row.tierId}>
                <strong className="text-[#E5E9E4]">{row.shortLabel}:</strong>{" "}
                <span className="text-[#51E08E]">
                  {formatUsdRate(row.floorPerGpuUsd)}
                </span>{" "}
                to {formatUsdRate(row.ceilingPerGpuUsd)}/hr
                {row.spreadPct && row.spreadPct > 0 ? (
                  <span className="ml-1 text-[#51B67C]">
                    (-{Math.round(row.spreadPct)}%)
                  </span>
                ) : null}
              </span>
            ))}
          </div>
          <span className="text-[11px] text-[#7D9485]">
            {liveToken.isLaunched
              ? `Extra -0.15% fee rebate when settling in ${liveToken.ticker}`
              : "Instant Solana Mainnet settlement in USDC, SOL, or NVDAx"}
          </span>
        </div>
      ) : (
        <>
          <p className="mt-1.5 text-xs text-[#9AA89E]">
            Same Nvidia silicon, different cloud orderbooks. Each bar compares
            the lowest and highest live per-GPU starting rates across connected
            providers right now.
          </p>

          <div className="mt-3.5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {visibleRows.map((row) => {
              const floorUsd = row.floorPerGpuUsd ?? 0;
              const ceilingUsd = row.ceilingPerGpuUsd ?? floorUsd;
              const medianUsd = row.medianPerGpuUsd ?? floorUsd;
              const span = Math.max(0.0001, ceilingUsd - floorUsd);
              const medianRatio =
                ceilingUsd > floorUsd
                  ? Math.min(
                      92,
                      Math.max(12, Math.round(((medianUsd - floorUsd) / span) * 100))
                    )
                  : 50;
              const spreadBadge =
                row.spreadPct && row.spreadPct > 0
                  ? `-${Math.round(row.spreadPct)}%`
                  : "1 cloud";

              return (
                <div
                  key={row.tierId}
                  className={
                    isLite
                      ? "flex flex-col justify-between rounded-xl border border-[#1E3628] bg-[#0B1610] p-3.5"
                      : "flex flex-col justify-between rounded-[2px] border border-[#1E3628] bg-[#0B1610] p-3.5"
                  }
                >
                  <div>
                    {/* Top Row */}
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-display text-sm font-semibold text-[#E5E9E4]">
                          {row.shortLabel}
                        </div>
                        <div className="font-mono text-[10px] text-[#7E9486]">
                          {row.vramBadge} · {row.providerCount}{" "}
                          {row.providerCount === 1 ? "cloud" : "clouds"}
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-[2px] border border-[#245A3C] bg-[#0F291B] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#51E08E]">
                        <TrendingDown className="h-3 w-3" />
                        {spreadBadge}
                      </span>
                    </div>

                    {/* Floor vs Ceiling Labels */}
                    <div className="mt-3 flex items-baseline justify-between gap-2 font-mono">
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-[#6D8576]">
                          Floor
                        </div>
                        <div className="text-base font-bold text-[#51E08E] tabular-nums">
                          {formatUsdRate(row.floorPerGpuUsd)}
                          <span className="text-[11px] font-normal text-[#8BA695]">
                            /hr
                          </span>
                        </div>
                        <div className="truncate text-[10px] text-[#A8C4B3]">
                          {row.floorQuote?.providerLabel}
                        </div>
                      </div>

                      <div className="text-right">
                        <div className="text-[10px] uppercase tracking-wider text-[#6D8576]">
                          Ceiling
                        </div>
                        <div className="text-sm font-medium text-[#9AA89E] line-through decoration-[#5E7065] tabular-nums">
                          {formatUsdRate(row.ceilingPerGpuUsd)}/hr
                        </div>
                        <div className="truncate text-[10px] text-[#788C80]">
                          {row.ceilingQuote?.providerLabel}
                        </div>
                      </div>
                    </div>

                    {/* Visual Spread Track */}
                    <div className="relative mt-2.5 h-2 w-full rounded-full bg-[#122219]">
                      <div
                        className="absolute inset-y-0 left-0 right-0 rounded-full"
                        style={{
                          background:
                            "linear-gradient(90deg, #51E08E 0%, rgba(81,182,124,0.35) 55%, rgba(143,157,147,0.22) 100%)",
                        }}
                      />
                      {/* Floor Pin */}
                      <span
                        title={`Floor: ${formatUsdRate(row.floorPerGpuUsd)}/hr`}
                        className="absolute left-0 top-1/2 h-3 w-3 -translate-y-1/2 rounded-full border-2 border-[#060907] bg-[#51E08E] shadow-[0_0_8px_#51E08E]"
                      />
                      {/* Median Tick */}
                      {row.isMultiCloud && row.providerCount >= 3 && (
                        <span
                          title={`Median cloud: ${formatUsdRate(row.medianPerGpuUsd)}/hr`}
                          style={{ left: `${medianRatio}%` }}
                          className="absolute top-1/2 h-3 w-0.5 -translate-x-1/2 -translate-y-1/2 bg-[#E5E9E4]/80"
                        />
                      )}
                      {/* Ceiling Pin */}
                      <span
                        title={`Ceiling: ${formatUsdRate(row.ceilingPerGpuUsd)}/hr`}
                        className="absolute right-0 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full border border-[#5B6E62] bg-[#24342B]"
                      />
                    </div>

                    {/* Arbitrage Savings Readout */}
                    <div className="mt-2 flex items-center justify-between font-mono text-[11px] text-[#9AA89E]">
                      <span>
                        Save{" "}
                        <strong className="text-[#E5E9E4]">
                          {formatUsdSavings(row.arbitrageSavingsUsd)}
                        </strong>{" "}
                        / {durationBadge}
                      </span>
                      <span>
                        Med {formatUsdRate(row.medianPerGpuUsd)}/hr
                      </span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="mt-3 flex items-center gap-1.5 border-t border-[#182C20] pt-2.5">
                    {row.directCryptoFloor ? (
                      <button
                        type="button"
                        onClick={() =>
                          onRentCryptoFloor(row.directCryptoFloor!.offer)
                        }
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-[2px] border border-[#2C7A50] bg-[#123322] px-2 py-1.5 font-mono text-[11px] font-semibold text-[#6EF2A5] transition-colors hover:border-[#51E08E] hover:bg-[#18442D]"
                      >
                        <Zap className="h-3 w-3" />
                        <span>
                          Crypto {formatUsdRate(row.directCryptoFloor.perGpuHourlyUsd)}
                        </span>
                      </button>
                    ) : null}

                    {row.compareOfferIds.length >= 2 && (
                      <button
                        type="button"
                        onClick={() => handleCompareRow(row)}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-[2px] border border-[#253C2E] bg-[#0E1A13] px-2 py-1.5 font-mono text-[11px] text-[#C8D8CE] transition-colors hover:border-[#51B67C] hover:text-[#E5E9E4]"
                      >
                        <Columns3 className="h-3 w-3 text-[#51B67C]" />
                        <span>Compare</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Footer Toggle & Settlement Note */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#16291E] pt-2.5 font-mono text-[11px] text-[#8AA394]">
            <span>
              {liveToken.isLaunched
                ? `Direct 1-click SSH rentals on Vast.ai and Vultr settle via Veyoph Compute Escrow on Solana in ${liveToken.ticker} (-0.15% extra fee rebate), NVDAx, USDC, or SOL`
                : "Direct 1-click SSH rentals on Vast.ai and Vultr settle via Veyoph Compute Escrow on Solana Mainnet in USDC, SOL, or NVDAx"}
            </span>
            {computedRows.length > 4 && (
              <button
                type="button"
                onClick={() => setShowAllTiers((prev) => !prev)}
                className="text-[#51E08E] hover:underline"
              >
                {showAllTiers
                  ? "Show Top 4 Tiers"
                  : `Show All ${computedRows.length} Silicon Tiers`}
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
