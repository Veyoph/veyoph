"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  Calculator,
  Check,
  Clock,
  Coins,
  Columns3,
  Eye,
  Plus,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useAuthSession } from "@/components/providers/app-providers";
import { useUiMode } from "@/components/providers/ui-mode-provider";
import { ComputeCalculator } from "@/components/market/compute-calculator";
import { CrossCloudSpreadStrip } from "@/components/market/cross-cloud-spread-strip";
import {
  GpuCompareDock,
  GpuCompareModal,
} from "@/components/market/gpu-compare-modal";
import { LiteMarketView } from "@/components/market/lite-market-view";
import { NvdaPurchasingPowerBanner } from "@/components/market/nvda-purchasing-power-banner";
import { PriceHistoryPanel } from "@/components/market/price-history-panel";
import { VastCryptoCheckoutModal } from "@/components/rentals/vast-crypto-checkout-modal";
import type { VastPaymentAsset } from "@/lib/db/repository";
import type { CrossCloudSpreadRadar } from "@/lib/market/arbitrage";
import {
  buildMarketCompareQuery,
  MAX_COMPARE_OFFERS,
  parseCompareIdsParam,
  pickAutoSuggestedCompareOffers,
} from "@/lib/market/compare";
import type { NvdaPurchasingPowerIndex } from "@/lib/market/nvda-index";
import type { MarketDataset } from "@/lib/providers/market-service";
import {
  formatProductCategory,
  formatProviderName,
  type NormalizedGpuOffer,
  type ProviderId,
} from "@/lib/providers/types";
import { resolveLiveTokenConfig } from "@/lib/token";

function formatStatus(status: NormalizedGpuOffer["availability_status"]) {
  if (status === "high" || status === "available") {
    return {
      label: status === "high" ? "High Stock" : "Available",
      dot: "bg-[#51B67C]",
      text: "text-[#E5E9E4]",
    };
  }
  if (status === "medium") {
    return {
      label: "Medium Stock",
      dot: "bg-[#16834B]",
      text: "text-[#E5E9E4]",
    };
  }
  if (status === "low") {
    return {
      label: "Low Stock",
      dot: "bg-[#8F9D93]",
      text: "text-[#8F9D93]",
    };
  }
  return {
    label: "Unavailable",
    dot: "bg-[#CB6363]",
    text: "text-[#CB6363]",
  };
}

function formatUtcShort(iso: string | null): string {
  if (!iso) return "Never";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Unknown";
  return `${d.toISOString().slice(0, 19).replace("T", " ")} UTC`;
}

export function MarketTerminal({
  initialDataset,
  initialNvdaIndex,
  initialSpreadRadar,
  initialCompareIds = [],
  initialCompareHours = 24,
}: {
  initialDataset: MarketDataset;
  initialNvdaIndex?: NvdaPurchasingPowerIndex;
  initialSpreadRadar?: CrossCloudSpreadRadar;
  initialCompareIds?: string[];
  initialCompareHours?: number;
}) {
  const auth = useAuthSession();
  const { isLite } = useUiMode();
  const liveToken = resolveLiveTokenConfig();

  /* Main Filters */
  const [gpuModel, setGpuModel] = useState<string>("");
  const [minVram, setMinVram] = useState<string>("");
  const [maxPrice, setMaxPrice] = useState<string>("");
  const [provider, setProvider] = useState<ProviderId | "all">("all");
  const [freeTrialOnly, setFreeTrialOnly] = useState<boolean>(false);

  /* Progressive Disclosure Advanced Filters */
  const [showAdvanced, setShowAdvanced] = useState<boolean>(false);
  const [region, setRegion] = useState<string>("");
  const [gpuCount, setGpuCount] = useState<string>("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const qProvider = sp.get("provider");
    const qMinVram = sp.get("minVram");
    const qGpu = sp.get("gpu");
    const qCount = sp.get("gpuCount");
    if (qProvider && qProvider !== "all") {
      setProvider(qProvider as ProviderId);
    }
    if (qMinVram && Number.isFinite(Number(qMinVram))) {
      setMinVram(String(Math.ceil(Number(qMinVram))));
    }
    if (qGpu) {
      setGpuModel(qGpu);
    }
    if (qCount && Number.isFinite(Number(qCount))) {
      setGpuCount(String(Math.round(Number(qCount))));
      setShowAdvanced(true);
    }
  }, []);
  const [category, setCategory] = useState<string>("all_dedicated");
  const [availability, setAvailability] = useState<"available_only" | "all">(
    "available_only"
  );
  const [sortBy, setSortBy] = useState<
    "price_per_gpu_asc" | "hourly_total_asc" | "vram_desc" | "reliability_desc"
  >("price_per_gpu_asc");

  /* Interactive Calculator, Details Modal, Saved Offers, History Model */
  const [calculatorOffer, setCalculatorOffer] =
    useState<NormalizedGpuOffer | null>(initialDataset.offers[0] ?? null);
  const [detailOffer, setDetailOffer] = useState<NormalizedGpuOffer | null>(null);
  const [cryptoOffer, setCryptoOffer] = useState<NormalizedGpuOffer | null>(null);
  const [cryptoInitialAsset, setCryptoInitialAsset] = useState<
    VastPaymentAsset | undefined
  >(undefined);

  const openCryptoModal = (
    offer: NormalizedGpuOffer,
    asset?: VastPaymentAsset
  ) => {
    setCryptoInitialAsset(asset);
    setCryptoOffer(offer);
  };
  const [historyModel, setHistoryModel] = useState<string>(
    initialDataset.availableModels.includes("H100 SXM")
      ? "H100 SXM"
      : (initialDataset.availableModels[0] ?? "RTX 4090")
  );
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  /* Side-by-Side GPU Comparison State (v1.13.0) */
  const [compareIds, setCompareIds] = useState<string[]>(initialCompareIds);
  const [compareHours, setCompareHours] = useState<number>(initialCompareHours);
  const [compareModalOpen, setCompareModalOpen] = useState<boolean>(
    initialCompareIds.length > 0
  );
  const [extraCompareOffers, setExtraCompareOffers] = useState<
    NormalizedGpuOffer[]
  >([]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const urlProvider = sp.get("provider");
    if (
      urlProvider &&
      [
        "vast",
        "vultr",
        "runpod",
        "cudo",
        "akash",
        "lambda",
        "crusoe",
        "scaleway",
        "hyperstack",
        "massedcompute",
        "paperspace",
        "denvr",
        "verda",
        "digitalocean",
        "boostrun",
        "excesssupply",
      ].includes(urlProvider)
    ) {
      setProvider(urlProvider as ProviderId);
    }
    const urlCompare = parseCompareIdsParam(sp.get("compare"), MAX_COMPARE_OFFERS);
    if (urlCompare.length > 0) {
      setCompareIds(urlCompare);
      setCompareModalOpen(true);
    }
    const urlHours = Number(sp.get("hours"));
    if (Number.isFinite(urlHours) && urlHours > 0) {
      setCompareHours(Math.max(1, Math.min(720, Math.round(urlHours))));
    }
  }, []);

  const queryParams = useMemo(() => {
    const qs = new URLSearchParams();
    if (gpuModel.trim()) qs.set("gpuModel", gpuModel.trim());
    if (minVram !== "" && Number(minVram) > 0) qs.set("minVram", minVram);
    if (maxPrice !== "" && Number(maxPrice) > 0) qs.set("maxPrice", maxPrice);
    if (provider !== "all") qs.set("provider", provider);
    if (region.trim()) qs.set("region", region.trim());
    if (gpuCount !== "" && Number(gpuCount) > 0) qs.set("gpuCount", gpuCount);
    if (category) qs.set("category", category);
    if (availability) qs.set("availability", availability);
    if (sortBy) qs.set("sortBy", sortBy);
    qs.set("limit", "250");
    return qs.toString();
  }, [
    availability,
    category,
    gpuCount,
    gpuModel,
    maxPrice,
    minVram,
    provider,
    region,
    sortBy,
  ]);

  const { data: dataset, isFetching } = useQuery<MarketDataset>({
    queryKey: ["market-offers", queryParams],
    queryFn: async () => {
      const res = await fetch(`/api/market/offers?${queryParams}`);
      if (!res.ok) throw new Error("Failed to fetch GPU market offers");
      return res.json();
    },
    initialData:
      queryParams ===
      "category=all_dedicated&availability=available_only&sortBy=price_per_gpu_asc&limit=250"
        ? initialDataset
        : undefined,
  });

  const activeData = dataset ?? initialDataset;

  const handleSaveOffer = async (offer: NormalizedGpuOffer) => {
    if (!auth.authenticated || !auth.csrfToken) {
      setFeedbackBanner(
        "Connect your Solana wallet and complete Sign-In (SIWS) in the top bar to save GPU offers to your private dashboard."
      );
      return;
    }

    try {
      const res = await fetch("/api/saved-offers", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-veyoph-csrf": auth.csrfToken,
        },
        credentials: "include",
        body: JSON.stringify({ offerId: offer.id }),
      });

      if (!res.ok) {
        const err = await res.json();
        setFeedbackBanner(err?.error?.message || "Failed to save GPU offer.");
        return;
      }

      setSavedIds((prev) => new Set(prev).add(offer.id));
      setFeedbackBanner(`Saved ${offer.gpu_model} (${offer.provider}) to your dashboard.`);
    } catch {
      setFeedbackBanner("Network error while saving offer.");
    }
  };

  const handleSelectForCalculator = (offer: NormalizedGpuOffer) => {
    setCalculatorOffer(offer);
    setHistoryModel(offer.gpu_model);
    const el = document.getElementById("market-calculator-anchor");
    el?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const resetFilters = () => {
    setGpuModel("");
    setMinVram("");
    setMaxPrice("");
    setProvider("all");
    setFreeTrialOnly(false);
    setRegion("");
    setGpuCount("");
    setCategory("all_dedicated");
    setAvailability("available_only");
    setSortBy("price_per_gpu_asc");
  };

  const visibleOffers = useMemo(() => {
    if (!freeTrialOnly) return activeData.offers;
    return activeData.offers.filter(
      (o) =>
        (o.provider === "vast" || o.provider === "vultr") &&
        o.hourly_price_usd <= 1.0 &&
        o.availability_status !== "unavailable"
    );
  }, [activeData.offers, freeTrialOnly]);

  /* Lookup map covering SSR dataset, spread radar quotes, and currently filtered offers */
  const offerLookup = useMemo(() => {
    const m = new Map<string, NormalizedGpuOffer>();
    if (initialSpreadRadar) {
      for (const row of initialSpreadRadar.rows) {
        for (const q of row.providerQuotes) {
          m.set(q.offer.id, q.offer);
        }
      }
    }
    for (const o of extraCompareOffers) m.set(o.id, o);
    for (const o of initialDataset.offers) m.set(o.id, o);
    for (const o of activeData.offers) m.set(o.id, o);
    return m;
  }, [
    activeData.offers,
    extraCompareOffers,
    initialDataset.offers,
    initialSpreadRadar,
  ]);

  const compareOffers = useMemo(
    () =>
      compareIds
        .map((id) => offerLookup.get(id))
        .filter((o): o is NormalizedGpuOffer => Boolean(o)),
    [compareIds, offerLookup]
  );

  const compareOfferIdSet = useMemo(
    () => new Set(compareOffers.map((o) => o.id)),
    [compareOffers]
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (compareIds.length > 0) {
      url.searchParams.set("compare", compareIds.join(","));
      if (compareHours !== 24) {
        url.searchParams.set("hours", String(compareHours));
      } else {
        url.searchParams.delete("hours");
      }
    } else {
      url.searchParams.delete("compare");
      url.searchParams.delete("hours");
    }
    const nextSearch = url.searchParams.toString();
    const targetUrl = `${url.pathname}${nextSearch ? `?${nextSearch}` : ""}${url.hash}`;
    window.history.replaceState(null, "", targetUrl);
  }, [compareHours, compareIds]);

  const handleToggleCompareOffer = (offer: NormalizedGpuOffer) => {
    setCompareIds((prev) => {
      if (prev.includes(offer.id)) {
        return prev.filter((id) => id !== offer.id);
      }
      if (prev.length >= MAX_COMPARE_OFFERS) {
        setFeedbackBanner(
          `You can compare up to ${MAX_COMPARE_OFFERS} GPUs side-by-side. Replaced the oldest selection with ${offer.gpu_model}.`
        );
        return [...prev.slice(1), offer.id];
      }
      return [...prev, offer.id];
    });
  };

  const handleAutoFillThree = () => {
    const pool =
      activeData.offers.length >= 3 ? activeData.offers : initialDataset.offers;
    const picked = pickAutoSuggestedCompareOffers(
      pool,
      compareIds,
      MAX_COMPARE_OFFERS
    );
    setCompareIds(picked.map((o) => o.id));
  };

  const handleQuickCompareThree = () => {
    const pool =
      activeData.offers.length >= 3 ? activeData.offers : initialDataset.offers;
    const picked = pickAutoSuggestedCompareOffers(
      pool,
      compareIds,
      MAX_COMPARE_OFFERS
    );
    setCompareIds(picked.map((o) => o.id));
    setCompareModalOpen(true);
  };

  const handleCompareSpreadOffers = (
    offersToCompare: NormalizedGpuOffer[],
    hours: number
  ) => {
    const capped = offersToCompare.slice(0, MAX_COMPARE_OFFERS);
    if (capped.length === 0) return;
    setExtraCompareOffers((prev) => {
      const merged = new Map<string, NormalizedGpuOffer>();
      for (const o of prev) merged.set(o.id, o);
      for (const o of capped) merged.set(o.id, o);
      return Array.from(merged.values());
    });
    setCompareHours(hours);
    setCompareIds(capped.map((o) => o.id));
    setCompareModalOpen(true);
  };

  const activeHolderTier = auth.tokenStanding?.tier.id ?? "open";

  if (isLite) {
    return (
      <>
        <LiteMarketView
          dataset={activeData}
          initialNvdaIndex={initialNvdaIndex}
          initialSpreadRadar={initialSpreadRadar}
          holderTierId={activeHolderTier}
          compareOfferIds={compareOfferIdSet}
          onToggleCompareOffer={handleToggleCompareOffer}
          onQuickCompareThree={handleQuickCompareThree}
          onCompareSpreadOffers={handleCompareSpreadOffers}
          onOpenCryptoCheckout={(offer, asset) => openCryptoModal(offer, asset)}
        />
        <GpuCompareDock
          selectedOffers={compareOffers}
          onOpenModal={() => setCompareModalOpen(true)}
          onRemoveOffer={(id) =>
            setCompareIds((prev) => prev.filter((x) => x !== id))
          }
          onClearAll={() => {
            setCompareIds([]);
            setCompareModalOpen(false);
          }}
          onAutoFillThree={handleAutoFillThree}
          durationHours={compareHours}
        />
        <GpuCompareModal
          open={compareModalOpen}
          offers={compareOffers}
          holderTierId={activeHolderTier}
          durationHours={compareHours}
          onChangeDurationHours={setCompareHours}
          onRemoveOffer={(id) =>
            setCompareIds((prev) => prev.filter((x) => x !== id))
          }
          onAutoFillThree={handleAutoFillThree}
          onClose={() => setCompareModalOpen(false)}
          onRentCrypto={(offer) => openCryptoModal(offer)}
        />
        <VastCryptoCheckoutModal
          offer={cryptoOffer}
          initialPaymentAsset={cryptoInitialAsset}
          onClose={() => {
            setCryptoOffer(null);
            setCryptoInitialAsset(undefined);
          }}
        />
      </>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Page Heading & Telemetry Summary */}
      <div className="page-masthead flex flex-col justify-between gap-6 border-b border-[#146B45] pb-10 lg:flex-row lg:items-end">
        <div>
          <div className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#51B67C]">
            NORMALIZED COMPUTE INDEX
          </div>
          <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight text-[#E5E9E4]">
            GPU MARKET
          </h1>
          <p className="mt-1.5 text-sm text-[#8F9D93]">Global compute. One view.</p>
        </div>

        <div className="grid grid-cols-3 gap-4 rounded-[2px] border border-[#26382D] bg-[#0C120E] px-4 py-3 sm:gap-8">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-wider text-[#65736A]">
              Connected Providers
            </div>
            <div className="mt-1 font-mono text-sm font-medium text-[#E5E9E4] tabular-nums">
              {activeData.summary.connectedProviders} / {activeData.summary.totalProviders}
            </div>
          </div>

          <div>
            <div className="font-mono text-[10px] uppercase tracking-wider text-[#65736A]">
              Current Offers
            </div>
            <div className="mt-1 font-mono text-sm font-medium text-[#51B67C] tabular-nums">
              {activeData.summary.filteredOffers}
              <span className="text-xs text-[#65736A]">
                {" "}
                / {activeData.summary.totalOffers}
              </span>
            </div>
          </div>

          <div>
            <div className="font-mono text-[10px] uppercase tracking-wider text-[#65736A]">
              Last Synchronization
            </div>
            <div className="mt-1 flex items-center gap-1 font-mono text-xs text-[#E5E9E4] tabular-nums">
              <Clock className="h-3 w-3 text-[#51B67C]" />
              <span>{formatUtcShort(activeData.summary.lastSyncedAt)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Provider Health, Partial Failure, Rate-Limited, or Stale Banners */}
      {(activeData.summary.hasPartialFailure || activeData.summary.hasStaleData) && (
        <div className="mt-6 flex items-start gap-3 rounded-[2px] border border-[#CB6363]/50 bg-[#170d0d] p-4 text-xs text-[#E5E9E4]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#CB6363]" />
          <div>
            <div className="font-mono uppercase tracking-wider text-[#CB6363]">
              {activeData.summary.hasPartialFailure
                ? "Partial Provider Synchronization Notice"
                : "Stale Snapshot Warning"}
            </div>
            <p className="mt-1 text-[#8F9D93]">
              One or more upstream provider APIs reported degraded availability or
              rate limiting. Affected records retain their last verified snapshot
              and timestamp and are explicitly labeled stale.
            </p>
          </div>
        </div>
      )}

      {/* Provider Source Attribution Bar */}
      <div className="mt-4 flex flex-wrap items-center gap-3 font-mono text-[11px] text-[#8F9D93]">
        {activeData.providers.map((p) => (
          <div
            key={p.provider}
            className="inline-flex items-center gap-2 rounded-[2px] border border-[#26382D] bg-[#0C120E] px-3 py-1.5"
          >
            <span
              className={`h-2 w-2 ${
                p.status === "healthy"
                  ? "bg-[#51B67C]"
                  : p.status === "rate_limited"
                    ? "bg-[#8F9D93]"
                    : "bg-[#CB6363]"
              }`}
            />
            <span className="text-[#E5E9E4]">
              {formatProviderName(p.provider)}
            </span>
            <span className="text-[#65736A]">
              ({p.offer_count} offers ·{" "}
              {p.auth_mode === "authenticated_api" ? "API Key" : "Public Feed"})
            </span>
            {p.error_message && (
              <span className="text-[#CB6363]">{p.error_message}</span>
            )}
          </div>
        ))}
      </div>

      {initialNvdaIndex && (
        <NvdaPurchasingPowerBanner
          initialIndex={initialNvdaIndex}
          offers={activeData.offers}
          onRentWithNvda={(offer) => openCryptoModal(offer, "NVDA")}
          variant="pro"
        />
      )}

      {initialSpreadRadar && (
        <CrossCloudSpreadStrip
          initialRadar={initialSpreadRadar}
          holderTierId={activeHolderTier}
          onRentCryptoFloor={(offer) =>
            openCryptoModal(offer, liveToken.isLaunched ? "SPL" : "USDC")
          }
          onCompareSpreadOffers={handleCompareSpreadOffers}
          variant="pro"
        />
      )}

      {feedbackBanner && (
        <div className="mt-4 flex items-center justify-between gap-4 rounded-[2px] border border-[#16834B] bg-[#101B14] px-4 py-2.5 text-xs text-[#E5E9E4]">
          <span>{feedbackBanner}</span>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="font-mono text-[11px] uppercase text-[#8F9D93] hover:text-[#E5E9E4]"
          >
            Close
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="mt-6 rounded-[2px] border border-[#26382D] bg-[#0C120E] p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="filter-gpu-model"
              className="block font-mono text-[10px] uppercase tracking-wider text-[#8F9D93]"
            >
              GPU Model
            </label>
            <input
              id="filter-gpu-model"
              type="text"
              list="market-model-options"
              placeholder="e.g. H100, A100, RTX 4090"
              value={gpuModel}
              onChange={(e) => setGpuModel(e.target.value)}
              className="mt-1.5 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-2 font-mono text-xs text-[#E5E9E4] placeholder:text-[#65736A]"
            />
            <datalist id="market-model-options">
              {activeData.availableModels.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </div>

          <div>
            <label
              htmlFor="filter-min-vram"
              className="block font-mono text-[10px] uppercase tracking-wider text-[#8F9D93]"
            >
              Minimum VRAM (GB)
            </label>
            <select
              id="filter-min-vram"
              value={minVram}
              onChange={(e) => setMinVram(e.target.value)}
              className="mt-1.5 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-2 font-mono text-xs text-[#E5E9E4]"
            >
              <option value="">Any VRAM</option>
              <option value="16">16 GB+</option>
              <option value="24">24 GB+</option>
              <option value="48">48 GB+</option>
              <option value="80">80 GB+</option>
              <option value="141">141 GB+</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-max-price"
              className="block font-mono text-[10px] uppercase tracking-wider text-[#8F9D93]"
            >
              Max Price / GPU / hr (USD)
            </label>
            <input
              id="filter-max-price"
              type="number"
              min={0}
              step={0.25}
              placeholder="No ceiling"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              className="mt-1.5 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-2 font-mono text-xs text-[#E5E9E4] tabular-nums placeholder:text-[#65736A]"
            />
          </div>

          <div>
            <label
              htmlFor="filter-provider"
              className="block font-mono text-[10px] uppercase tracking-wider text-[#8F9D93]"
            >
              Provider
            </label>
            <select
              id="filter-provider"
              value={provider}
              onChange={(e) =>
                setProvider(e.target.value as ProviderId | "all")
              }
              className="mt-1.5 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-2 font-mono text-xs text-[#E5E9E4]"
            >
              <option value="all">All Connected Providers (16)</option>
              <option value="vast">Vast.ai (Confirmed Host Machines)</option>
              <option value="runpod">Runpod (Secure & Community Pods)</option>
              <option value="cudo">Cudo Compute (Cloud GPU VMs)</option>
              <option value="vultr">Vultr Cloud GPU (VMs & Bare Metal)</option>
              <option value="akash">Akash Network (Compute Leases)</option>
              <option value="lambda">Lambda Cloud (Enterprise VMs)</option>
              <option value="crusoe">Crusoe Cloud (Clean-Energy AI Clusters)</option>
              <option value="scaleway">Scaleway (European Sovereign Cloud)</option>
              <option value="hyperstack">Hyperstack (API-First GPU VMs)</option>
              <option value="massedcompute">Massed Compute (Self-Serve US GPU VMs)</option>
              <option value="paperspace">Paperspace (Managed Cloud GPU Machines)</option>
              <option value="denvr">Denvr Cloud (North American SXM & Gaudi)</option>
              <option value="verda">Verda Cloud (Nordic 100% Renewable AI Cloud)</option>
              <option value="digitalocean">DigitalOcean GPU (Global Cloud GPU Droplets)</option>
              <option value="boostrun">Boost Run (High-Density US Hopper & Ada)</option>
              <option value="excesssupply">Shadeform Excess (Verified Datacenter Capacity Pool)</option>
            </select>
          </div>
        </div>

        {/* Progressive Disclosure Toggle */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#26382D] pt-3">
          <button
            type="button"
            onClick={() => setShowAdvanced((prev) => !prev)}
            className="inline-flex items-center gap-1.5 font-mono text-xs text-[#8F9D93] hover:text-[#E5E9E4]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#51B67C]" />
            {showAdvanced ? "Hide Advanced Filters" : "Advanced Filters & Sorting"}
          </button>

          <div className="flex items-center gap-4">
            {isFetching && (
              <span className="font-mono text-[11px] text-[#51B67C]">
                Updating view...
              </span>
            )}
            <button
              type="button"
              onClick={resetFilters}
              className="font-mono text-[11px] uppercase tracking-wider text-[#65736A] hover:text-[#E5E9E4]"
            >
              Reset Filters
            </button>
          </div>
        </div>

        {showAdvanced && (
          <div className="mt-3 grid gap-3 border-t border-[#26382D] pt-3 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label
                htmlFor="filter-region"
                className="block font-mono text-[10px] uppercase tracking-wider text-[#8F9D93]"
              >
                Region / Country
              </label>
              <input
                id="filter-region"
                type="text"
                placeholder="e.g. US, DE, FI"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1.5 font-mono text-xs text-[#E5E9E4]"
              />
            </div>

            <div>
              <label
                htmlFor="filter-gpu-count"
                className="block font-mono text-[10px] uppercase tracking-wider text-[#8F9D93]"
              >
                GPU Count
              </label>
              <select
                id="filter-gpu-count"
                value={gpuCount}
                onChange={(e) => setGpuCount(e.target.value)}
                className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1.5 font-mono text-xs text-[#E5E9E4]"
              >
                <option value="">Any Count</option>
                <option value="1">1x GPU</option>
                <option value="2">2x GPU</option>
                <option value="4">4x GPU</option>
                <option value="8">8x GPU</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-category"
                className="block font-mono text-[10px] uppercase tracking-wider text-[#8F9D93]"
              >
                Instance Type
              </label>
              <select
                id="filter-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1.5 font-mono text-xs text-[#E5E9E4]"
              >
                <option value="all_dedicated">All Non-Interruptible</option>
                <option value="dedicated_instance">Dedicated Machine (Vast.ai)</option>
                <option value="secure_pod">Secure Cloud Pod (Runpod)</option>
                <option value="community_pod">Community Pod (Runpod)</option>
                <option value="cloud_vm">Cloud GPU VM (Cudo / Vultr / Lambda)</option>
                <option value="bare_metal">Bare Metal Cluster (Vultr)</option>
                <option value="decentralized_lease">Compute Lease (Akash)</option>
                <option value="all">Include Interruptible / Spot</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-availability"
                className="block font-mono text-[10px] uppercase tracking-wider text-[#8F9D93]"
              >
                Availability
              </label>
              <select
                id="filter-availability"
                value={availability}
                onChange={(e) =>
                  setAvailability(e.target.value as "available_only" | "all")
                }
                className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1.5 font-mono text-xs text-[#E5E9E4]"
              >
                <option value="available_only">Available Only</option>
                <option value="all">Include Out of Stock</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-sort"
                className="block font-mono text-[10px] uppercase tracking-wider text-[#8F9D93]"
              >
                Sort Order
              </label>
              <select
                id="filter-sort"
                value={sortBy}
                onChange={(e) =>
                  setSortBy(
                    e.target.value as
                      | "price_per_gpu_asc"
                      | "hourly_total_asc"
                      | "vram_desc"
                      | "reliability_desc"
                  )
                }
                className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1.5 font-mono text-xs text-[#E5E9E4]"
              >
                <option value="price_per_gpu_asc">Lowest Price / GPU / hr</option>
                <option value="hourly_total_asc">Lowest Bundle Total / hr</option>
                <option value="vram_desc">Highest VRAM per GPU</option>
                <option value="reliability_desc">Highest Reliability Score</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Market Offers Table (Desktop) & Cards (Mobile) */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[2px] border border-[#146B45] bg-[#08130D] px-4 py-2.5 font-mono text-xs">
        <div className="flex items-center gap-2 text-[#E5E9E4]">
          <Coins className="h-3.5 w-3.5 text-[#51B67C]" />
          <span>
            <strong className="text-[#51B67C]">
              Direct Crypto Checkout (Vast.ai + Vultr):
            </strong>{" "}
            Rent Vast.ai or Vultr Cloud GPU nodes directly on Veyoph using{" "}
            {liveToken.isLaunched
              ? `USDC, SOL, NVDAx, or ${liveToken.ticker}`
              : "USDC, SOL, or NVDAx"}{" "}
            on Solana Mainnet with zero fiat or KYC.
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setFreeTrialOnly((prev) => {
                const next = !prev;
                if (next) {
                  setMaxPrice("1");
                } else if (maxPrice === "1") {
                  setMaxPrice("");
                }
                return next;
              });
            }}
            className={`rounded-[2px] border px-3 py-1 text-[11px] font-medium tracking-wide transition-colors ${
              freeTrialOnly
                ? "border-[#7EF0AE] bg-[#51B67C] font-semibold text-[#060907]"
                : "border-[#328A59] bg-[#102B1C] text-[#7EF0AE] hover:border-[#51E08E] hover:bg-[#163A26]"
            }`}
          >
            {freeTrialOnly
              ? "Showing Free 1h (<$1/hr) (Reset)"
              : "Free 1h (<$1/hr)"}
          </button>
          <button
            type="button"
            onClick={handleQuickCompareThree}
            className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#2F6E4C] bg-[#0D2317] px-3 py-1 text-[11px] font-medium tracking-wide text-[#7AF0AB] transition-colors hover:border-[#51E08E] hover:bg-[#133221]"
          >
            <Columns3 className="h-3 w-3 text-[#51E08E]" />
            Compare Top 3 GPUs
          </button>
          <button
            type="button"
            onClick={() =>
              setProvider((prev) => (prev === "vultr" ? "all" : "vultr"))
            }
            className={`rounded-[2px] border px-3 py-1 text-[11px] tracking-wide transition-colors ${
              provider === "vultr"
                ? "border-[#51B67C] bg-[#16834B] font-semibold text-[#060907]"
                : "border-[#16834B] bg-[#0C442C] text-[#E5E9E4] hover:bg-[#16834B]"
            }`}
          >
            {provider === "vultr"
              ? "Showing Vultr Only (Reset)"
              : "Vultr Crypto"}
          </button>
          <button
            type="button"
            onClick={() =>
              setProvider((prev) => (prev === "vast" ? "all" : "vast"))
            }
            className={`rounded-[2px] border px-3 py-1 text-[11px] tracking-wide transition-colors ${
              provider === "vast"
                ? "border-[#51B67C] bg-[#16834B] font-semibold text-[#060907]"
                : "border-[#16834B] bg-[#0C442C] text-[#E5E9E4] hover:bg-[#16834B]"
            }`}
          >
            {provider === "vast"
              ? "Showing Vast.ai Only (Reset)"
              : "Vast.ai Crypto"}
          </button>
        </div>
      </div>

      <div className="mt-4">
        {visibleOffers.length === 0 ? (
          <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-10 text-center">
            <p className="font-mono text-sm text-[#E5E9E4]">
              No GPU offers match the active filter criteria.
            </p>
            <p className="mt-2 text-xs text-[#8F9D93]">
              Adjust your VRAM or hourly price ceiling, or submit a custom
              procurement request on the Private Compute Desk.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-4 rounded-[2px] border border-[#16834B] bg-[#0C442C] px-4 py-2 font-mono text-xs uppercase text-[#E5E9E4] hover:bg-[#16834B]"
            >
              Clear All Filters
            </button>
          </div>
        ) : (
          <>
            {/* Desktop Institutional Terminal Table */}
            <div className="hidden overflow-x-auto rounded-[2px] border border-[#26382D] bg-[#060907] md:block">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#26382D] bg-[#101B14] font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]">
                    <th className="px-4 py-3">GPU</th>
                    <th className="px-4 py-3">VRAM</th>
                    <th className="px-4 py-3">Provider</th>
                    <th className="px-4 py-3">Region</th>
                    <th className="px-4 py-3">Price / hour</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#26382D] text-sm">
                  {visibleOffers.map((offer) => {
                    const st = formatStatus(offer.availability_status);
                    const isSaved = savedIds.has(offer.id);
                    const isTrialEligibleOffer =
                      (offer.provider === "vast" || offer.provider === "vultr") &&
                      offer.hourly_price_usd <= 1.0;

                    return (
                      <tr
                        key={offer.id}
                        className="transition-colors hover:bg-[#0C120E]"
                      >
                        <td className="px-4 py-3.5">
                          <div className="flex flex-wrap items-center gap-2 font-medium text-[#E5E9E4]">
                            <span>{offer.gpu_model}</span>
                            <span className="border border-[#26382D] bg-[#101B14] px-1.5 py-0.5 font-mono text-[10px] text-[#8F9D93]">
                              {offer.gpu_count}x
                            </span>
                            {isTrialEligibleOffer && (
                              <span className="rounded-[2px] border border-[#328A59] bg-[#102B1C] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#7EF0AE]">
                                1h Free Trial
                              </span>
                            )}
                            {offer.is_stale && (
                              <span className="border border-[#CB6363]/50 px-1.5 py-0.5 font-mono text-[10px] uppercase text-[#CB6363]">
                                Stale
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-[#65736A]">
                            {formatProductCategory(offer.product_category)}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 font-mono text-xs text-[#E5E9E4] tabular-nums">
                          <div>{offer.vram_per_gpu_gb} GB</div>
                          {offer.gpu_count > 1 && (
                            <div className="text-[10px] text-[#65736A]">
                              {offer.total_vram_gb} GB total
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3.5">
                          <div className="font-mono text-xs text-[#E5E9E4]">
                            {formatProviderName(offer.provider)}
                          </div>
                          <div className="font-mono text-[10px] text-[#65736A]">
                            {offer.price_precision === "confirmed_offer"
                              ? "Confirmed Offer"
                              : "Catalog Starting"}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 font-mono text-xs text-[#8F9D93]">
                          {offer.region}
                        </td>

                        <td className="px-4 py-3.5 font-mono tabular-nums">
                          <div className="text-sm font-medium text-[#51B67C]">
                            ${offer.price_per_gpu_usd.toFixed(2)}
                            <span className="text-[11px] font-normal text-[#8F9D93]">
                              /GPU
                            </span>
                          </div>
                          {offer.gpu_count > 1 && (
                            <div className="text-[11px] text-[#65736A]">
                              ${offer.hourly_price_usd.toFixed(2)}/hr total
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3.5 font-mono text-xs">
                          <div className={`inline-flex items-center gap-1.5 ${st.text}`}>
                            <span className={`h-2 w-2 ${st.dot}`} />
                            <span>{st.label}</span>
                          </div>
                          {offer.reliability_score !== null && (
                            <div className="mt-0.5 text-[10px] text-[#65736A] tabular-nums">
                              {(offer.reliability_score * 100).toFixed(1)}% rel.
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleToggleCompareOffer(offer)}
                              aria-pressed={compareOfferIdSet.has(offer.id)}
                              title={
                                compareOfferIdSet.has(offer.id)
                                  ? "Remove from side-by-side comparison"
                                  : "Add to side-by-side comparison"
                              }
                              className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-1.5 font-mono text-[11px] transition-colors ${
                                compareOfferIdSet.has(offer.id)
                                  ? "border-[#51E08E] bg-[#0F2A1C] font-semibold text-[#6BF0A2]"
                                  : "border-[#26382D] bg-[#0C120E] text-[#9EB0A5] hover:border-[#16834B] hover:text-[#E5E9E4]"
                              }`}
                            >
                              {compareOfferIdSet.has(offer.id) ? (
                                <>
                                  <Check className="h-3 w-3" />
                                  Added
                                </>
                              ) : (
                                <>
                                  <Plus className="h-3 w-3" />
                                  Compare
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => setDetailOffer(offer)}
                              title="View details"
                              aria-label={`View details for ${offer.gpu_model}`}
                              className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-1.5 text-[#8F9D93] hover:border-[#16834B] hover:text-[#E5E9E4]"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleSelectForCalculator(offer)}
                              title="Calculate cost"
                              aria-label={`Calculate cost for ${offer.gpu_model}`}
                              className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-1.5 text-[#8F9D93] hover:border-[#16834B] hover:text-[#51B67C]"
                            >
                              <Calculator className="h-3.5 w-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => void handleSaveOffer(offer)}
                              title="Save offer"
                              aria-label={`Save offer ${offer.gpu_model}`}
                              className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-1.5 text-[#8F9D93] hover:border-[#16834B] hover:text-[#51B67C]"
                            >
                              {isSaved ? (
                                <BookmarkCheck className="h-3.5 w-3.5 text-[#51B67C]" />
                              ) : (
                                <Bookmark className="h-3.5 w-3.5" />
                              )}
                            </button>

                            {(offer.provider === "vast" ||
                              offer.provider === "vultr") && (
                              <button
                                type="button"
                                onClick={() => openCryptoModal(offer)}
                                className="inline-flex items-center gap-1 rounded-[2px] border border-[#51B67C] bg-[#16834B] px-2.5 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#060907] transition-colors hover:bg-[#51B67C]"
                              >
                                <Coins className="h-3 w-3" />
                                Rent Crypto
                              </button>
                            )}

                            <a
                              href={offer.source_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-[2px] border border-[#16834B] bg-[#0C442C] px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-wider text-[#E5E9E4] transition-colors hover:bg-[#16834B]"
                            >
                              {offer.provider === "vast"
                                ? "Host"
                                : offer.provider === "vultr"
                                  ? "Plan"
                                  : "Open Provider"}
                              <ArrowUpRight className="h-3 w-3" />
                            </a>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile-Friendly Card List Layout */}
            <div className="space-y-3 md:hidden">
              {visibleOffers.map((offer) => {
                const st = formatStatus(offer.availability_status);
                const isTrialEligibleOffer =
                  (offer.provider === "vast" || offer.provider === "vultr") &&
                  offer.hourly_price_usd <= 1.0;
                return (
                  <div
                    key={offer.id}
                    className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 font-display text-base font-semibold text-[#E5E9E4]">
                          <span>
                            {offer.gpu_count}x {offer.gpu_model}
                          </span>
                          {isTrialEligibleOffer && (
                            <span className="rounded-[2px] border border-[#328A59] bg-[#102B1C] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#7EF0AE]">
                              1h Free Trial
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-[#8F9D93]">
                          {offer.vram_per_gpu_gb} GB VRAM ·{" "}
                          {formatProviderName(offer.provider)} ·{" "}
                          {offer.region}
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-base font-semibold text-[#51B67C]">
                          ${offer.price_per_gpu_usd.toFixed(2)}/h
                        </div>
                        <div className="text-[10px] text-[#65736A]">
                          {offer.price_precision === "confirmed_offer"
                            ? "Confirmed"
                            : "Catalog"}
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between border-t border-[#26382D] pt-3 text-xs">
                      <span className={`inline-flex items-center gap-1.5 font-mono ${st.text}`}>
                        <span className={`h-2 w-2 ${st.dot}`} />
                        {st.label}
                      </span>

                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleCompareOffer(offer)}
                          aria-pressed={compareOfferIdSet.has(offer.id)}
                          className={`inline-flex items-center gap-1 rounded-[2px] border px-2.5 py-1.5 font-mono text-[11px] ${
                            compareOfferIdSet.has(offer.id)
                              ? "border-[#51E08E] bg-[#0F2A1C] font-semibold text-[#6BF0A2]"
                              : "border-[#26382D] bg-[#060907] text-[#9EB0A5]"
                          }`}
                        >
                          {compareOfferIdSet.has(offer.id) ? "Added" : "+ Compare"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDetailOffer(offer)}
                          className="rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1.5 font-mono text-[11px] text-[#8F9D93]"
                        >
                          Details
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectForCalculator(offer)}
                          className="rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1.5 font-mono text-[11px] text-[#E5E9E4]"
                        >
                          Calculate
                        </button>
                        {offer.provider === "vast" ||
                        offer.provider === "vultr" ? (
                          <button
                            type="button"
                            onClick={() => openCryptoModal(offer)}
                            className="inline-flex items-center gap-1 rounded-[2px] border border-[#51B67C] bg-[#16834B] px-2.5 py-1.5 font-mono text-[11px] font-semibold uppercase text-[#060907]"
                          >
                            <Coins className="h-3 w-3" />
                            Rent Crypto
                          </button>
                        ) : (
                          <a
                            href={offer.source_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-[2px] border border-[#16834B] bg-[#0C442C] px-2.5 py-1.5 font-mono text-[11px] uppercase text-[#E5E9E4]"
                          >
                            Open Provider
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Integrated Compute Calculator & Observed Price History */}
      <div
        id="market-calculator-anchor"
        className="mt-10 grid gap-6 lg:grid-cols-12"
      >
        <div className="lg:col-span-7">
          <ComputeCalculator
            selectedOffer={calculatorOffer}
            availableModels={activeData.availableModels}
            onClearOffer={() => setCalculatorOffer(null)}
          />
        </div>
        <div className="lg:col-span-5">
          <PriceHistoryPanel
            selectedModel={historyModel}
            availableModels={
              activeData.availableModels.length > 0
                ? activeData.availableModels
                : ["H100 SXM", "A100 SXM", "RTX 4090"]
            }
            onSelectModel={setHistoryModel}
          />
        </div>
      </div>

      {/* Offer Detail Drawer / Modal */}
      {detailOffer && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="offer-detail-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        >
          <div className="w-full max-w-xl rounded-[2px] border border-[#26382D] bg-[#0C120E] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#26382D] bg-[#101B14] px-5 py-3.5">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-widest text-[#51B67C]">
                  NORMALIZED OFFER SPECIFICATION
                </div>
                <h3
                  id="offer-detail-title"
                  className="font-display text-lg font-semibold text-[#E5E9E4]"
                >
                  {detailOffer.gpu_count}x {detailOffer.gpu_model} (
                  {formatProviderName(detailOffer.provider)})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailOffer(null)}
                aria-label="Close specification modal"
                className="rounded-[2px] border border-[#26382D] p-1.5 text-[#8F9D93] hover:text-[#E5E9E4]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4 p-5 font-mono text-xs">
              <div>
                <span className="text-[#65736A]">Internal Offer ID</span>
                <div className="mt-0.5 break-all text-[#E5E9E4]">{detailOffer.id}</div>
              </div>
              <div>
                <span className="text-[#65736A]">Provider Offer ID</span>
                <div className="mt-0.5 text-[#E5E9E4]">
                  {detailOffer.provider_offer_id}
                </div>
              </div>
              <div>
                <span className="text-[#65736A]">VRAM Configuration</span>
                <div className="mt-0.5 text-[#E5E9E4]">
                  {detailOffer.vram_per_gpu_gb} GB / GPU ({detailOffer.total_vram_gb} GB
                  total)
                </div>
              </div>
              <div>
                <span className="text-[#65736A]">Pricing Type</span>
                <div className="mt-0.5 text-[#E5E9E4]">
                  {formatProductCategory(detailOffer.product_category)} ·{" "}
                  {detailOffer.price_precision === "confirmed_offer"
                    ? "Confirmed Rental Offer"
                    : "Catalog Starting Rate"}
                </div>
              </div>
              <div>
                <span className="text-[#65736A]">Hourly Compute Price</span>
                <div className="mt-0.5 text-[#51B67C]">
                  ${detailOffer.price_per_gpu_usd.toFixed(4)} / GPU / hr ($
                  {detailOffer.hourly_price_usd.toFixed(4)} / hr bundle)
                </div>
              </div>
              <div>
                <span className="text-[#65736A]">Region & Reliability</span>
                <div className="mt-0.5 text-[#E5E9E4]">
                  {detailOffer.region} ·{" "}
                  {detailOffer.reliability_score !== null
                    ? `${(detailOffer.reliability_score * 100).toFixed(2)}%`
                    : "Host score not reported"}
                </div>
              </div>
              <div>
                <span className="text-[#65736A]">Host CPU / System RAM</span>
                <div className="mt-0.5 text-[#E5E9E4]">
                  {detailOffer.cpu_cores ? `${detailOffer.cpu_cores} vCPU` : "Varies"} /{" "}
                  {detailOffer.system_ram_gb
                    ? `${detailOffer.system_ram_gb} GB RAM`
                    : "Varies"}
                </div>
              </div>
              <div>
                <span className="text-[#65736A]">Storage & Egress Charges</span>
                <div className="mt-0.5 text-[#E5E9E4]">
                  {detailOffer.storage_cost_per_gb_month_usd !== null
                    ? `$${detailOffer.storage_cost_per_gb_month_usd.toFixed(3)}/GB/mo`
                    : "Provider pod rate"}{" "}
                  ·{" "}
                  {detailOffer.egress_cost_per_gb_usd !== null
                    ? `$${detailOffer.egress_cost_per_gb_usd.toFixed(4)}/GB up`
                    : "See provider"}
                </div>
              </div>
              <div className="col-span-2 border-t border-[#26382D] pt-3">
                <span className="text-[#65736A]">Synchronized Timestamp</span>
                <div className="mt-0.5 text-[#8F9D93]">
                  {formatUtcShort(detailOffer.fetched_at)}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-[#26382D] bg-[#060907] px-5 py-3.5">
              <button
                type="button"
                onClick={() => {
                  handleSelectForCalculator(detailOffer);
                  setDetailOffer(null);
                }}
                className="rounded-[2px] border border-[#26382D] bg-[#101B14] px-3.5 py-2 font-mono text-xs text-[#E5E9E4] hover:border-[#16834B]"
              >
                Load in Calculator
              </button>
              {(detailOffer.provider === "vast" ||
                detailOffer.provider === "vultr") && (
                <button
                  type="button"
                  onClick={() => {
                    const chosen = detailOffer;
                    setDetailOffer(null);
                    openCryptoModal(chosen);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#51B67C] bg-[#16834B] px-4 py-2 font-mono text-xs font-semibold uppercase text-[#060907] hover:bg-[#51B67C]"
                >
                  <Coins className="h-3.5 w-3.5" />
                  Rent with Crypto
                </button>
              )}
              <a
                href={detailOffer.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#16834B] bg-[#0C442C] px-4 py-2 font-mono text-xs font-medium uppercase text-[#E5E9E4] hover:bg-[#16834B]"
              >
                Open Provider
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}

      <GpuCompareDock
        selectedOffers={compareOffers}
        onOpenModal={() => setCompareModalOpen(true)}
        onRemoveOffer={(id) =>
          setCompareIds((prev) => prev.filter((x) => x !== id))
        }
        onClearAll={() => {
          setCompareIds([]);
          setCompareModalOpen(false);
        }}
        onAutoFillThree={handleAutoFillThree}
        durationHours={compareHours}
      />

      <GpuCompareModal
        open={compareModalOpen}
        offers={compareOffers}
        holderTierId={activeHolderTier}
        durationHours={compareHours}
        onChangeDurationHours={setCompareHours}
        onRemoveOffer={(id) =>
          setCompareIds((prev) => prev.filter((x) => x !== id))
        }
        onAutoFillThree={handleAutoFillThree}
        onClose={() => setCompareModalOpen(false)}
        onRentCrypto={(offer) => openCryptoModal(offer)}
      />

      <VastCryptoCheckoutModal
        offer={cryptoOffer}
        initialPaymentAsset={cryptoInitialAsset}
        onClose={() => {
          setCryptoOffer(null);
          setCryptoInitialAsset(undefined);
        }}
      />
    </div>
  );
}
