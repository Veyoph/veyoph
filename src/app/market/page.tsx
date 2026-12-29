import React from "react";
import type { Metadata } from "next";
import { ArrowUpRight } from "lucide-react";
import { MarketTerminal } from "@/components/market/market-terminal";
import { CopyContractButton } from "@/components/token/copy-contract-button";
import { buildCrossCloudSpreadRadar } from "@/lib/market/arbitrage";
import {
  MAX_COMPARE_OFFERS,
  parseCompareIdsParam,
} from "@/lib/market/compare";
import { buildNvdaPurchasingPowerIndex } from "@/lib/market/nvda-index";
import { getMarketData } from "@/lib/providers/market-service";
import { fetchSolanaPaymentSpotPrices } from "@/lib/rentals/spot-oracle";
import { resolveLiveTokenConfig } from "@/lib/token";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "GPU Market · 16-Cloud Live GPU Index & Solana Checkout | Veyoph",
  description:
    "Compare normalized live hourly GPU prices across 16 clouds and rent Vast.ai or Vultr SSH instances in one click using USDC, SOL, or NVDAx on Solana Mainnet.",
  alternates: {
    canonical: "https://veyoph.fun/market",
  },
};

type SearchParamsInput = Promise<Record<string, string | string[] | undefined>>;

function readSingleParam(
  params: Record<string, string | string[] | undefined>,
  key: string
): string | null {
  const val = params[key];
  if (typeof val === "string") return val;
  if (Array.isArray(val) && typeof val[0] === "string") return val[0];
  return null;
}

export default async function MarketPage({
  searchParams,
}: {
  searchParams?: SearchParamsInput;
}) {
  const liveToken = resolveLiveTokenConfig();
  const resolved = searchParams ? await searchParams : {};
  const initialCompareIds = parseCompareIdsParam(
    readSingleParam(resolved, "compare"),
    MAX_COMPARE_OFFERS
  );
  const rawHours = Number(readSingleParam(resolved, "hours"));
  const initialCompareHours =
    Number.isFinite(rawHours) && rawHours > 0
      ? Math.max(1, Math.min(720, Math.round(rawHours)))
      : 24;

  const [initialDataset, fullIndexDataset, spotPrices] = await Promise.all([
    getMarketData({
      availability: "available_only",
      productCategory: "all_dedicated",
      sortBy: "price_per_gpu_asc",
      limit: 250,
    }),
    getMarketData({
      availability: "available_only",
      productCategory: "all_dedicated",
      sortBy: "price_per_gpu_asc",
      limit: 1500,
    }),
    fetchSolanaPaymentSpotPrices(),
  ]);

  const initialNvdaIndex = buildNvdaPurchasingPowerIndex({
    nvdaUsd: spotPrices.NVDA,
    nvdaSource: spotPrices.nvdaSource,
    offers: fullIndexDataset.offers,
    updatedAt: spotPrices.fetchedAt,
  });

  const initialSpreadRadar = buildCrossCloudSpreadRadar({
    offers: fullIndexDataset.offers,
    durationHours: initialCompareHours,
    updatedAt: fullIndexDataset.summary.lastSyncedAt ?? spotPrices.fetchedAt,
  });

  return (
    <>
      <MarketTerminal
        initialDataset={initialDataset}
        initialNvdaIndex={initialNvdaIndex}
        initialSpreadRadar={initialSpreadRadar}
        initialCompareIds={initialCompareIds}
        initialCompareHours={initialCompareHours}
      />

      {liveToken.isLaunched && liveToken.ca && (
        <div className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#193A28] bg-[#08110C] px-5 py-3.5 font-mono text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[#51B67C]">
                {liveToken.ticker} Settlement Token (Solana Mainnet):
              </span>
              <code className="break-all text-[#E5E9E4]">{liveToken.ca}</code>
              <CopyContractButton contractAddress={liveToken.ca} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={liveToken.explorerUrl}
                target="_blank"
                rel="noopener"
                className="inline-flex items-center gap-1 rounded-lg border border-[#26382D] bg-[#0C120E] px-3 py-1.5 text-xs text-[#E5E9E4] transition-colors hover:border-[#51B67C]"
              >
                Solscan
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
              <a
                href={liveToken.buyUrl}
                target="_blank"
                rel="noopener"
                className="inline-flex items-center gap-1 rounded-lg border border-[#51B67C] bg-[#16834B] px-3.5 py-1.5 text-xs font-semibold text-[#060907] transition-colors hover:bg-[#51B67C]"
              >
                {liveToken.buyLabel}
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
