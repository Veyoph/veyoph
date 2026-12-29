"use client";

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Coins,
  Cpu,
} from "lucide-react";
import type { NvdaPurchasingPowerIndex } from "@/lib/market/nvda-index";
import type { NormalizedGpuOffer } from "@/lib/providers/types";
import { shortenSolanaAddress } from "@/lib/solana";
import { resolveLiveTokenConfig } from "@/lib/token";

function formatHours(hours: number | null): string {
  if (hours === null || !Number.isFinite(hours)) return "Syncing";
  if (hours >= 100) return `${Math.round(hours)} hrs`;
  if (hours >= 10) return `${hours.toFixed(1)} hrs`;
  return `${hours.toFixed(2)} hrs`;
}

export function NvdaPurchasingPowerBanner({
  initialIndex,
  offers,
  onRentWithNvda,
  variant = "pro",
}: {
  initialIndex: NvdaPurchasingPowerIndex;
  offers: NormalizedGpuOffer[];
  onRentWithNvda: (offer: NormalizedGpuOffer) => void;
  variant?: "pro" | "lite";
}) {
  const [collapsed, setCollapsed] = useState(false);
  const liveToken = resolveLiveTokenConfig();

  const { data: liveIndex } = useQuery<NvdaPurchasingPowerIndex>({
    queryKey: ["nvda-purchasing-power-index"],
    queryFn: async () => {
      const res = await fetch("/api/v1/agent/nvda-index");
      if (!res.ok) throw new Error("Failed to fetch NVDAx index");
      return res.json();
    },
    initialData: initialIndex,
    refetchInterval: 60_000,
    staleTime: 25_000,
  });

  const activeIndex = liveIndex ?? initialIndex;
  const nvdaPriceFormatted =
    activeIndex.nvdaUsd !== null
      ? `$${activeIndex.nvdaUsd.toFixed(2)}`
      : "Live Sync";

  const bannerRows = activeIndex.rows.filter((r) => r.featuredOnBanner);

  const resolveLiveOffer = (
    row: NvdaPurchasingPowerIndex["rows"][number]
  ): NormalizedGpuOffer | null => {
    if (row.offerId) {
      const fromActive = offers.find((o) => o.id === row.offerId);
      if (fromActive) return fromActive;
    }
    return row.offer ?? null;
  };

  const isLite = variant === "lite";

  return (
    <section
      aria-label="Silicon Purchasing Power Index"
      className={
        isLite
          ? "mt-8 rounded-2xl border border-[#1E3B2B] bg-[#08120C] p-5 shadow-[0_0_24px_rgba(22,131,75,0.08)]"
          : "mt-6 rounded-[2px] border border-[#1C442E] bg-[#08110C] p-4 sm:p-5"
      }
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex h-2 w-2 rounded-full bg-[#51E08E] shadow-[0_0_8px_#51E08E]" />
          <h2 className="font-display text-sm font-semibold tracking-tight text-[#E5E9E4] sm:text-base">
            Silicon Purchasing Power Index · 1 NVDAx ={" "}
            <span className="font-mono text-[#51E08E]">{nvdaPriceFormatted}</span>
          </h2>
          <span className="rounded-[2px] border border-[#234331] bg-[#0D1C14] px-2 py-0.5 font-mono text-[11px] text-[#9CC5AE]">
            Solana Mainnet
          </span>
        </div>

        <div className="flex items-center gap-2.5 font-mono text-[11px]">
          {!isLite && (
            <a
              href="/api/v1/agent/nvda-index"
              target="_blank"
              rel="noopener noreferrer"
              className="hidden items-center gap-1 text-[#8F9D93] hover:text-[#51B67C] sm:inline-flex"
            >
              <span>JSON Feed</span>
              <ArrowUpRight className="h-3 w-3" />
            </a>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-[2px] border border-[#253C2E] bg-[#0B150F] px-2.5 py-1 text-[#9CC5AE] transition-colors hover:border-[#51B67C] hover:text-[#E5E9E4]"
          >
            <span>{collapsed ? "Expand Index" : "Compact"}</span>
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
            {bannerRows.map((row) => (
              <span key={row.tierId}>
                <strong className="text-[#E5E9E4]">{row.shortLabel}:</strong>{" "}
                <span className="text-[#51E08E]">
                  {formatHours(row.hoursPerNvda)}
                </span>
              </span>
            ))}
          </div>
          <span className="text-[11px] text-[#7E9186]">
            {activeIndex.tokenomicsNote}
          </span>
        </div>
      ) : (
        <>
          {/* 4-Tier Purchasing Power Grid */}
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {bannerRows.map((row) => {
              const matchedOffer = resolveLiveOffer(row);
              return (
                <div
                  key={row.tierId}
                  className={`flex flex-col justify-between border bg-[#060B08] p-3.5 transition-colors hover:border-[#2F6A49] ${
                    isLite
                      ? "rounded-xl border-[#183022]"
                      : "rounded-[2px] border-[#1A3124]"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-display text-sm font-semibold text-[#E5E9E4]">
                        <Cpu className="h-3.5 w-3.5 text-[#51B67C]" />
                        {row.shortLabel}
                      </span>
                      <span className="rounded-[2px] border border-[#223B2C] bg-[#0C1912] px-1.5 py-0.5 font-mono text-[10px] text-[#7EF0AE]">
                        {row.vramBadge}
                      </span>
                    </div>

                    <div className="mt-2.5 flex items-baseline gap-2">
                      <span className="font-mono text-2xl font-bold tracking-tight text-[#51E08E] tabular-nums">
                        {formatHours(row.hoursPerNvda)}
                      </span>
                      {row.daysPerNvda !== null && row.daysPerNvda >= 3 && (
                        <span className="font-mono text-[11px] text-[#8F9D93]">
                          (~{row.daysPerNvda}d)
                        </span>
                      )}
                    </div>

                    <div className="mt-1 font-mono text-[11px] text-[#8F9D93] tabular-nums">
                      {row.floorHourlyUsd !== null ? (
                        <>
                          ${row.floorHourlyUsd.toFixed(2)}/hr floor
                          {row.providerLabel ? ` · ${row.providerLabel}` : ""}
                        </>
                      ) : (
                        "Awaiting direct host sync"
                      )}
                    </div>
                  </div>

                  <div className="mt-3.5 border-t border-[#13231A] pt-2.5">
                    <button
                      type="button"
                      disabled={!matchedOffer}
                      onClick={() => {
                        if (matchedOffer) {
                          onRentWithNvda(matchedOffer);
                        }
                      }}
                      className={`inline-flex w-full items-center justify-center gap-1.5 border border-[#51B67C] bg-[#132B1E] px-3 py-1.5 font-mono text-xs font-semibold text-[#6EF2A6] transition-colors hover:bg-[#16834B] hover:text-[#060907] disabled:cursor-not-allowed disabled:opacity-45 ${
                        isLite ? "rounded-lg py-2" : "rounded-[2px]"
                      }`}
                    >
                      <Coins className="h-3.5 w-3.5" />
                      <span>Rent with NVDAx</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Tokenomics & Mint Footer Strip */}
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#15281E] pt-3 font-mono text-[11px] text-[#8F9D93]">
            <span>
              {liveToken.isLaunched ? (
                <>
                  <strong className="text-[#51B67C]">{liveToken.ticker}</strong>{" "}
                  keeps the exclusive -0.15% fee rebate · Protocol fees from{" "}
                  <strong className="text-[#E5E9E4]">NVDAx</strong> rentals fund
                  open-market{" "}
                  <strong className="text-[#51B67C]">{liveToken.ticker}</strong>{" "}
                  buybacks
                </>
              ) : (
                "Settle direct Vast.ai and Vultr GPU instances natively on Solana Mainnet using NVDAx, USDC, or SOL"
              )}
            </span>
            <span className="text-[#6F8277]">
              NVDAx SPL: {shortenSolanaAddress(activeIndex.contract)} ·
              Non-custodial Escrow
            </span>
          </div>
        </>
      )}
    </section>
  );
}
