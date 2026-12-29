import { z } from "zod";

export const HOURS_PER_BILLING_MONTH = 730;

export const CalculatorInputSchema = z.object({
  gpuModel: z.string().min(1).max(120).default("Custom GPU"),
  gpuCount: z.number().int().min(1).max(512),
  durationHours: z.number().positive().max(87_600),
  hourlyPricePerGpuUsd: z.number().nonnegative().max(10_000),
  storageGb: z.number().nonnegative().max(1_000_000).default(0),
  storageCostPerGbMonthUsd: z.number().nonnegative().max(100).default(0),
  additionalFlatFeesUsd: z.number().nonnegative().max(1_000_000).default(0),
  egressGb: z.number().nonnegative().max(1_000_000).default(0),
  egressCostPerGbUsd: z.number().nonnegative().max(100).default(0),
  priceSourceLabel: z.string().max(160).optional(),
  priceFetchedAt: z.string().optional(),
});

export type CalculatorInput = z.infer<typeof CalculatorInputSchema>;

export interface CalculatorResult {
  gpuModel: string;
  gpuCount: number;
  durationHours: number;
  hourlyPricePerGpuUsd: number;
  totalGpuHours: number;
  estimatedComputeCostUsd: number;
  estimatedStorageCostUsd: number;
  estimatedNetworkCostUsd: number;
  estimatedAdditionalCostsUsd: number;
  estimatedTotalCostUsd: number;
  effectiveHourlyRateUsd: number;
  priceSourceLabel: string;
  priceAgeSeconds: number | null;
  formulaSummary: string;
  disclaimer: string;
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function roundPrecise(value: number): number {
  return Math.round((value + Number.EPSILON) * 10000) / 10000;
}

/**
 * Deterministic compute cost calculation.
 * All arithmetic is performed in TypeScript code and never delegated to an LLM.
 */
export function calculateComputeCost(
  rawInput: CalculatorInput,
  nowMs = Date.now()
): CalculatorResult {
  const input = CalculatorInputSchema.parse(rawInput);

  const totalGpuHours = roundPrecise(input.gpuCount * input.durationHours);
  const rawCompute = totalGpuHours * input.hourlyPricePerGpuUsd;
  const rawStorage =
    input.storageGb > 0 && input.storageCostPerGbMonthUsd > 0
      ? input.storageGb *
        input.storageCostPerGbMonthUsd *
        (input.durationHours / HOURS_PER_BILLING_MONTH)
      : 0;
  const rawNetwork =
    input.egressGb > 0 && input.egressCostPerGbUsd > 0
      ? input.egressGb * input.egressCostPerGbUsd
      : 0;
  const rawAdditional = rawStorage + rawNetwork + input.additionalFlatFeesUsd;
  const rawTotal = rawCompute + rawAdditional;

  let priceAgeSeconds: number | null = null;
  if (input.priceFetchedAt) {
    const parsedTs = Date.parse(input.priceFetchedAt);
    if (!Number.isNaN(parsedTs)) {
      priceAgeSeconds = Math.max(0, Math.floor((nowMs - parsedTs) / 1000));
    }
  }

  return {
    gpuModel: input.gpuModel,
    gpuCount: input.gpuCount,
    durationHours: input.durationHours,
    hourlyPricePerGpuUsd: roundPrecise(input.hourlyPricePerGpuUsd),
    totalGpuHours,
    estimatedComputeCostUsd: roundMoney(rawCompute),
    estimatedStorageCostUsd: roundMoney(rawStorage),
    estimatedNetworkCostUsd: roundMoney(rawNetwork),
    estimatedAdditionalCostsUsd: roundMoney(rawAdditional),
    estimatedTotalCostUsd: roundMoney(rawTotal),
    effectiveHourlyRateUsd: roundPrecise(rawTotal / input.durationHours),
    priceSourceLabel: input.priceSourceLabel || "Manual hourly rate input",
    priceAgeSeconds,
    formulaSummary: `${input.gpuCount} GPU x ${input.durationHours}h x $${roundPrecise(input.hourlyPricePerGpuUsd)}/h + $${roundMoney(rawAdditional).toFixed(2)} ancillary`,
    disclaimer:
      "Deterministic estimate only. Final provider billing may vary with container boot time, stopped-volume retention, network egress, and tax.",
  };
}
