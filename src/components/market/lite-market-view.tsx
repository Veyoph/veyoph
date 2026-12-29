"use client";

import React, { useMemo, useState } from "react";
import { ArrowUpRight, Check, Columns3, Plus, Search } from "lucide-react";
import { CrossCloudSpreadStrip } from "@/components/market/cross-cloud-spread-strip";
import { NvdaPurchasingPowerBanner } from "@/components/market/nvda-purchasing-power-banner";
import { useUiMode } from "@/components/providers/ui-mode-provider";
import { VastCryptoCheckoutModal } from "@/components/rentals/vast-crypto-checkout-modal";
import type { VastPaymentAsset } from "@/lib/db/repository";
import type { CrossCloudSpreadRadar } from "@/lib/market/arbitrage";
import { formatCompareGpuTitle } from "@/lib/market/compare";
import type { NvdaPurchasingPowerIndex } from "@/lib/market/nvda-index";
import type { MarketDataset } from "@/lib/providers/market-service";
import {
  formatProviderName,
  type NormalizedGpuOffer,
} from "@/lib/providers/types";
import { resolveLiveTokenConfig } from "@/lib/token";
import type { HolderTierId } from "@/lib/token-utility";

type QuickChipId =
  | "all"
  | "free_trial"
  | "crypto"
  | "vultr"
  | "4090"
  | "3090"
  | "a100"
  | "h100"
  | "48gb";

const QUICK_CHIPS: Array<{ id: QuickChipId; label: string }> = [
  { id: "all", label: "All GPUs" },
  { id: "free_trial", label: "Free 1h (<$1/hr)" },
  { id: "crypto", label: "Crypto Instant" },
  { id: "vultr", label: "Vultr Cloud" },
  { id: "4090", label: "RTX 4090" },
  { id: "3090", label: "RTX 3090" },
  { id: "a100", label: "A100" },
  { id: "h100", label: "H100 / H200" },
  { id: "48gb", label: "48 GB+ VRAM" },
];

export function LiteMarketView({
  dataset,
  initialNvdaIndex,
  initialSpreadRadar,
  holderTierId = "open",
  compareOfferIds,
  onToggleCompareOffer,
  onQuickCompareThree,
  onCompareSpreadOffers,
  onOpenCryptoCheckout,
}: {
  dataset: MarketDataset;
  initialNvdaIndex?: NvdaPurchasingPowerIndex;
  initialSpreadRadar?: CrossCloudSpreadRadar;
  holderTierId?: HolderTierId;
  compareOfferIds?: Set<string>;
  onToggleCompareOffer?: (offer: NormalizedGpuOffer) => void;
  onQuickCompareThree?: () => void;
  onCompareSpreadOffers?: (
    offers: NormalizedGpuOffer[],
    durationHours: number
  ) => void;
  onOpenCryptoCheckout?: (
    offer: NormalizedGpuOffer,
    asset?: VastPaymentAsset
  ) => void;
}) {
  const { setUiMode } = useUiMode();
  const liveToken = resolveLiveTokenConfig();
  const [activeChip, setActiveChip] = useState<QuickChipId>("all");
  const [search, setSearch] = useState("");
  const [visibleCount, setVisibleCount] = useState(18);
  const [localCryptoOffer, setLocalCryptoOffer] =
    useState<NormalizedGpuOffer | null>(null);
  const [localInitialAsset, setLocalInitialAsset] = useState<
    VastPaymentAsset | undefined
  >(undefined);

  const openCrypto = (
    offer: NormalizedGpuOffer,
    asset?: VastPaymentAsset
  ) => {
    if (onOpenCryptoCheckout) {
      onOpenCryptoCheckout(offer, asset);
    } else {
      setLocalInitialAsset(asset);
      setLocalCryptoOffer(offer);
    }
  };

  const filteredOffers = useMemo(() => {
    const q = search.trim().toLowerCase();

    return dataset.offers.filter((offer) => {
      if (offer.availability_status === "unavailable") return false;

      if (
        activeChip === "free_trial" &&
        ((offer.provider !== "vast" && offer.provider !== "vultr") ||
          offer.hourly_price_usd > 1.0)
      ) {
        return false;
      }
      if (
        activeChip === "crypto" &&
        offer.provider !== "vast" &&
        offer.provider !== "vultr"
      ) {
        return false;
      }
      if (activeChip === "vultr" && offer.provider !== "vultr") return false;
      if (
        activeChip === "4090" &&
        !offer.gpu_model.toLowerCase().includes("4090")
      ) {
        return false;
      }
      if (
        activeChip === "3090" &&
        !offer.gpu_model.toLowerCase().includes("3090")
      ) {
        return false;
      }
      if (
        activeChip === "a100" &&
        !offer.gpu_model.toLowerCase().includes("a100")
      ) {
        return false;
      }
      if (
        activeChip === "h100" &&
        !offer.gpu_model.toLowerCase().includes("h100") &&
        !offer.gpu_model.toLowerCase().includes("h200")
      ) {
        return false;
      }
      if (activeChip === "48gb" && offer.total_vram_gb < 48) {
        return false;
      }

      if (q) {
        const haystack = `${offer.gpu_model} ${formatProviderName(offer.provider)} ${offer.region}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [activeChip, dataset.offers, search]);

  const shownOffers = filteredOffers.slice(0, visibleCount);

  return (
    <div className="mx-auto max-w-6xl px-4 py-14 pb-28 sm:px-6 sm:py-20 lg:px-8">
      {/* Clean Centered Header */}
      <div className="mx-auto max-w-2xl text-center">
        <h1 className="font-display text-4xl font-semibold tracking-[-0.03em] text-[#E5E9E4] sm:text-5xl">
          Rent a GPU
        </h1>
        <p className="mt-4 text-lg leading-relaxed text-[#9AA89E]">
          Choose a server below to rent directly with crypto (
          {liveToken.isLaunched
            ? `${liveToken.ticker}, NVDAx, USDC, or SOL`
            : "USDC, SOL, or NVDAx"}
          ) on Solana Mainnet, or select up to 3 hosts to compare side-by-side.
        </p>
      </div>

      {initialNvdaIndex && (
        <NvdaPurchasingPowerBanner
          initialIndex={initialNvdaIndex}
          offers={dataset.offers}
          onRentWithNvda={(offer) => openCrypto(offer, "NVDA")}
          variant="lite"
        />
      )}

      {initialSpreadRadar && onCompareSpreadOffers && (
        <CrossCloudSpreadStrip
          initialRadar={initialSpreadRadar}
          holderTierId={holderTierId}
          onRentCryptoFloor={(offer) =>
            openCrypto(offer, liveToken.isLaunched ? "SPL" : "USDC")
          }
          onCompareSpreadOffers={onCompareSpreadOffers}
          variant="lite"
        />
      )}

      {/* Simple Search + 1-Click Filter Chips */}
      <div className="mx-auto mt-10 max-w-3xl">
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#65736A]" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setVisibleCount(18);
            }}
            placeholder="Search GPU model (RTX 4090, A100, H100, L40S...)"
            aria-label="Search GPU model"
            className="w-full rounded-2xl border border-[#1E3126] bg-[#0A110D] py-4 pl-12 pr-4 text-base text-[#E5E9E4] placeholder:text-[#65736A] focus:border-[#51B67C] focus:outline-none"
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {QUICK_CHIPS.map((chip) => {
            const active = activeChip === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => {
                  setActiveChip(chip.id);
                  setVisibleCount(18);
                }}
                className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                  active
                    ? "bg-[#51B67C] text-[#060907]"
                    : "border border-[#1D2F24] bg-[#0A110D] text-[#9AA89E] hover:border-[#355A44] hover:text-[#E5E9E4]"
                }`}
              >
                {chip.label}
              </button>
            );
          })}

          {onQuickCompareThree && (
            <button
              type="button"
              onClick={onQuickCompareThree}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#2F6E4C] bg-[#0D2116] px-4 py-2 text-sm font-medium text-[#7EF0AE] transition-all hover:border-[#51E08E] hover:bg-[#132E1F]"
            >
              <Columns3 className="h-3.5 w-3.5 text-[#51E08E]" />
              <span>Compare Top 3</span>
            </button>
          )}
        </div>
      </div>

      {/* Spacious GPU Cards Grid */}
      {shownOffers.length === 0 ? (
        <div className="mx-auto mt-14 max-w-md rounded-2xl border border-[#1A2B21] bg-[#0A110D] p-10 text-center">
          <p className="text-base text-[#9AA89E]">
            No GPUs match this filter right now.
          </p>
          <button
            type="button"
            onClick={() => {
              setActiveChip("all");
              setSearch("");
            }}
            className="mt-5 rounded-xl bg-[#51B67C] px-5 py-2.5 text-sm font-semibold text-[#060907]"
          >
            Show All GPUs
          </button>
        </div>
      ) : (
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {shownOffers.map((offer) => {
            const isDirectCrypto =
              offer.provider === "vast" || offer.provider === "vultr";
            const isComparing = Boolean(compareOfferIds?.has(offer.id));

            return (
              <div
                key={offer.id}
                className={`flex flex-col justify-between rounded-2xl border bg-[#0A110D] p-6 transition-all ${
                  isComparing
                    ? "border-[#51E08E]/65 shadow-[0_0_28px_rgba(81,224,142,0.08)]"
                    : "border-[#1A2B21] hover:border-[#2E523D]"
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="font-display text-xl font-semibold text-[#E5E9E4]">
                      {formatCompareGpuTitle(offer)}
                    </h2>
                    <span className="shrink-0 rounded-full bg-[#11241A] px-3 py-1 text-xs font-semibold text-[#51B67C] tabular-nums">
                      {offer.total_vram_gb} GB
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-[#8F9D93]">
                    <span>{formatProviderName(offer.provider)}</span>
                    {offer.region && offer.region !== "Global" && (
                      <>
                        <span>·</span>
                        <span>{offer.region}</span>
                      </>
                    )}
                  </div>

                  {isDirectCrypto && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <div className="inline-flex items-center gap-1.5 rounded-md bg-[#0E2016] px-2.5 py-1 text-xs font-medium text-[#7AD3A0]">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#51B67C]" />
                        Direct Crypto · Instant SSH
                      </div>
                      {offer.hourly_price_usd <= 1.0 && (
                        <div className="inline-flex items-center gap-1 rounded-md border border-[#328A59] bg-[#102B1C] px-2.5 py-1 text-xs font-semibold text-[#7EF0AE]">
                          1h Free Trial
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-7 flex items-center justify-between gap-2.5 border-t border-[#15231B] pt-5">
                  <div>
                    <span className="font-display text-2xl font-semibold text-[#E5E9E4] tabular-nums">
                      ${offer.hourly_price_usd.toFixed(2)}
                    </span>
                    <span className="ml-1 text-sm text-[#8F9D93]">/ hr</span>
                  </div>

                  <div className="flex items-center gap-2">
                    {onToggleCompareOffer && (
                      <button
                        type="button"
                        onClick={() => onToggleCompareOffer(offer)}
                        aria-pressed={isComparing}
                        title={
                          isComparing
                            ? "Remove from side-by-side comparison"
                            : "Add to side-by-side comparison"
                        }
                        className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2.5 text-xs font-medium transition-colors ${
                          isComparing
                            ? "border-[#51E08E] bg-[#10291B] text-[#6BF0A2]"
                            : "border-[#21382A] bg-[#0D1711] text-[#A3B5AA] hover:border-[#3F7054] hover:text-[#E5E9E4]"
                        }`}
                      >
                        {isComparing ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            Added
                          </>
                        ) : (
                          <>
                            <Plus className="h-3.5 w-3.5" />
                            Compare
                          </>
                        )}
                      </button>
                    )}

                    {isDirectCrypto ? (
                      <button
                        type="button"
                        onClick={() => openCrypto(offer)}
                        className="rounded-xl bg-[#51B67C] px-4 py-2.5 text-sm font-semibold text-[#060907] transition-colors hover:bg-[#62C58C]"
                      >
                        Rent Crypto
                      </button>
                    ) : (
                      <a
                        href={offer.source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#26382D] bg-[#101B14] px-4 py-2.5 text-sm font-medium text-[#E5E9E4] transition-colors hover:border-[#51B67C]"
                      >
                        Open Cloud
                        <ArrowUpRight className="h-3.5 w-3.5 text-[#51B67C]" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Load More + Quiet Switch to Pro */}
      <div className="mt-12 flex flex-col items-center gap-5 text-center">
        {filteredOffers.length > visibleCount && (
          <button
            type="button"
            onClick={() => setVisibleCount((prev) => prev + 18)}
            className="rounded-xl border border-[#264232] bg-[#0B150F] px-7 py-3.5 text-sm font-medium text-[#E5E9E4] transition-colors hover:border-[#51B67C]"
          >
            Show More GPUs ({filteredOffers.length - visibleCount} remaining)
          </button>
        )}

        <p className="text-sm text-[#65736A]">
          Need advanced multi-cloud filters, TCO math, or price history charts?{" "}
          <button
            type="button"
            onClick={() => setUiMode("pro")}
            className="font-medium text-[#51B67C] hover:underline"
          >
            Switch to Pro
          </button>
        </p>
      </div>

      {localCryptoOffer && (
        <VastCryptoCheckoutModal
          offer={localCryptoOffer}
          initialPaymentAsset={localInitialAsset}
          onClose={() => {
            setLocalCryptoOffer(null);
            setLocalInitialAsset(undefined);
          }}
        />
      )}
    </div>
  );
}
