"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Calculator, Info, X } from "lucide-react";
import { calculateComputeCost } from "@/lib/calculator";
import {
  formatProviderName,
  type NormalizedGpuOffer,
} from "@/lib/providers/types";

interface ComputeCalculatorProps {
  selectedOffer: NormalizedGpuOffer | null;
  availableModels: string[];
  onClearOffer?: () => void;
}

function formatAge(seconds: number | null): string {
  if (seconds === null) return "Manual rate";
  if (seconds < 60) return `${seconds}s ago`;
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m ago`;
}

export function ComputeCalculator({
  selectedOffer,
  availableModels,
  onClearOffer,
}: ComputeCalculatorProps) {
  const [gpuModel, setGpuModel] = useState<string>("H100 SXM");
  const [gpuCount, setGpuCount] = useState<number>(1);
  const [durationHours, setDurationHours] = useState<number>(24);
  const [hourlyPricePerGpuUsd, setHourlyPricePerGpuUsd] = useState<number>(2.69);
  const [storageGb, setStorageGb] = useState<number>(0);
  const [storageCostPerGbMonthUsd, setStorageCostPerGbMonthUsd] =
    useState<number>(0.1);
  const [additionalFlatFeesUsd, setAdditionalFlatFeesUsd] = useState<number>(0);
  const [showAncillary, setShowAncillary] = useState<boolean>(false);

  useEffect(() => {
    if (selectedOffer) {
      setGpuModel(selectedOffer.gpu_model);
      setGpuCount(selectedOffer.gpu_count);
      setHourlyPricePerGpuUsd(selectedOffer.price_per_gpu_usd);
      if (selectedOffer.storage_cost_per_gb_month_usd !== null) {
        setStorageCostPerGbMonthUsd(selectedOffer.storage_cost_per_gb_month_usd);
      }
    }
  }, [selectedOffer]);

  const estimate = useMemo(() => {
    return calculateComputeCost({
      gpuModel: gpuModel || "Custom GPU",
      gpuCount: Math.max(1, Math.min(512, Math.floor(gpuCount) || 1)),
      durationHours: Math.max(0.25, Math.min(87_600, Number(durationHours) || 1)),
      hourlyPricePerGpuUsd: Math.max(0, Number(hourlyPricePerGpuUsd) || 0),
      storageGb: Math.max(0, Number(storageGb) || 0),
      storageCostPerGbMonthUsd: Math.max(0, Number(storageCostPerGbMonthUsd) || 0),
      additionalFlatFeesUsd: Math.max(0, Number(additionalFlatFeesUsd) || 0),
      egressGb: 0,
      egressCostPerGbUsd: 0,
      priceSourceLabel: selectedOffer
        ? `${formatProviderName(selectedOffer.provider)} · ${
            selectedOffer.price_precision === "confirmed_offer"
              ? "Confirmed Offer"
              : "Catalog Starting Rate"
          } (${selectedOffer.provider_offer_id})`
        : "Manual rate input",
      priceFetchedAt: selectedOffer?.fetched_at,
    });
  }, [
    additionalFlatFeesUsd,
    durationHours,
    gpuCount,
    gpuModel,
    hourlyPricePerGpuUsd,
    selectedOffer,
    storageCostPerGbMonthUsd,
    storageGb,
  ]);

  return (
    <section
      aria-labelledby="calculator-heading"
      className="rounded-[2px] border border-[#26382D] bg-[#0C120E]"
    >
      <div className="flex items-center justify-between border-b border-[#26382D] bg-[#101B14] px-4 py-3">
        <div className="flex items-center gap-2">
          <Calculator className="h-4 w-4 text-[#51B67C]" />
          <h2
            id="calculator-heading"
            className="font-mono text-xs font-medium uppercase tracking-widest text-[#E5E9E4]"
          >
            Deterministic Compute Calculator
          </h2>
        </div>

        {selectedOffer && onClearOffer && (
          <button
            type="button"
            onClick={onClearOffer}
            className="inline-flex items-center gap-1 font-mono text-[11px] text-[#8F9D93] hover:text-[#E5E9E4]"
          >
            <X className="h-3.5 w-3.5" />
            Detach Offer
          </button>
        )}
      </div>

      <div className="p-4 sm:p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="calc-gpu-model"
              className="block font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]"
            >
              GPU Model
            </label>
            <input
              id="calc-gpu-model"
              list="calc-gpu-models-list"
              type="text"
              value={gpuModel}
              onChange={(e) => setGpuModel(e.target.value)}
              className="mt-1.5 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-2 font-mono text-xs text-[#E5E9E4]"
            />
            <datalist id="calc-gpu-models-list">
              {availableModels.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </div>

          <div>
            <label
              htmlFor="calc-gpu-count"
              className="block font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]"
            >
              Number of GPUs
            </label>
            <input
              id="calc-gpu-count"
              type="number"
              min={1}
              max={512}
              step={1}
              value={gpuCount}
              onChange={(e) => setGpuCount(Number(e.target.value))}
              className="mt-1.5 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-2 font-mono text-xs text-[#E5E9E4] tabular-nums"
            />
          </div>

          <div>
            <label
              htmlFor="calc-duration"
              className="block font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]"
            >
              Rental Duration (Hours)
            </label>
            <input
              id="calc-duration"
              type="number"
              min={0.5}
              max={87600}
              step={0.5}
              value={durationHours}
              onChange={(e) => setDurationHours(Number(e.target.value))}
              className="mt-1.5 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-2 font-mono text-xs text-[#E5E9E4] tabular-nums"
            />
          </div>

          <div>
            <label
              htmlFor="calc-hourly-rate"
              className="block font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]"
            >
              Hourly Rate per GPU (USD)
            </label>
            <input
              id="calc-hourly-rate"
              type="number"
              min={0}
              max={10000}
              step={0.01}
              value={hourlyPricePerGpuUsd}
              onChange={(e) => setHourlyPricePerGpuUsd(Number(e.target.value))}
              className="mt-1.5 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-2 font-mono text-xs text-[#E5E9E4] tabular-nums"
            />
          </div>
        </div>

        <div className="mt-3">
          <button
            type="button"
            onClick={() => setShowAncillary((prev) => !prev)}
            className="font-mono text-[11px] uppercase tracking-wider text-[#51B67C] hover:underline"
          >
            {showAncillary
              ? "- Hide Optional Storage & Ancillary Fees"
              : "+ Optional Storage & Ancillary Fees"}
          </button>

          {showAncillary && (
            <div className="mt-3 grid gap-3 border-t border-[#26382D] pt-3 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="calc-storage-gb"
                  className="block font-mono text-[10px] uppercase tracking-wider text-[#8F9D93]"
                >
                  Extra Storage (GB)
                </label>
                <input
                  id="calc-storage-gb"
                  type="number"
                  min={0}
                  step={10}
                  value={storageGb}
                  onChange={(e) => setStorageGb(Number(e.target.value))}
                  className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1.5 font-mono text-xs text-[#E5E9E4] tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="calc-storage-rate"
                  className="block font-mono text-[10px] uppercase tracking-wider text-[#8F9D93]"
                >
                  Storage ($/GB/mo)
                </label>
                <input
                  id="calc-storage-rate"
                  type="number"
                  min={0}
                  step={0.01}
                  value={storageCostPerGbMonthUsd}
                  onChange={(e) =>
                    setStorageCostPerGbMonthUsd(Number(e.target.value))
                  }
                  className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1.5 font-mono text-xs text-[#E5E9E4] tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="calc-flat-fees"
                  className="block font-mono text-[10px] uppercase tracking-wider text-[#8F9D93]"
                >
                  Additional Fees (USD)
                </label>
                <input
                  id="calc-flat-fees"
                  type="number"
                  min={0}
                  step={0.5}
                  value={additionalFlatFeesUsd}
                  onChange={(e) => setAdditionalFlatFeesUsd(Number(e.target.value))}
                  className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1.5 font-mono text-xs text-[#E5E9E4] tabular-nums"
                />
              </div>
            </div>
          )}
        </div>

        {/* Deterministic Output Breakdown */}
        <div className="mt-5 rounded-[2px] border border-[#26382D] bg-[#060907] p-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-[#65736A]">
                Total GPU-Hours
              </div>
              <div
                data-testid="calc-total-gpu-hours"
                className="mt-1 font-mono text-base font-medium text-[#E5E9E4] tabular-nums"
              >
                {estimate.totalGpuHours}
              </div>
            </div>

            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-[#65736A]">
                Compute Cost
              </div>
              <div
                data-testid="calc-compute-cost"
                className="mt-1 font-mono text-base font-medium text-[#E5E9E4] tabular-nums"
              >
                ${estimate.estimatedComputeCostUsd.toFixed(2)}
              </div>
            </div>

            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-[#65736A]">
                Additional Costs
              </div>
              <div
                data-testid="calc-additional-cost"
                className="mt-1 font-mono text-base font-medium text-[#E5E9E4] tabular-nums"
              >
                ${estimate.estimatedAdditionalCostsUsd.toFixed(2)}
              </div>
            </div>

            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-[#51B67C]">
                Estimated Total
              </div>
              <div
                data-testid="calc-total-cost"
                className="mt-1 font-mono text-lg font-semibold text-[#51B67C] tabular-nums"
              >
                ${estimate.estimatedTotalCostUsd.toFixed(2)}
              </div>
            </div>
          </div>

          <div className="mt-3 border-t border-[#26382D] pt-3 font-mono text-[11px] text-[#8F9D93]">
            <div>Source: {estimate.priceSourceLabel}</div>
            <div className="mt-0.5 text-[#65736A]">
              Price age: {formatAge(estimate.priceAgeSeconds)} · Formula:{" "}
              {estimate.formulaSummary}
            </div>
          </div>

          <div className="mt-2.5 flex items-start gap-1.5 text-[11px] leading-relaxed text-[#65736A]">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8F9D93]" />
            <span>{estimate.disclaimer}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
