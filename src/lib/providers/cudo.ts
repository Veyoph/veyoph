import { z } from "zod";
import { HOURS_PER_BILLING_MONTH } from "@/lib/calculator";
import { normalizeGpuModelName, roundUsd } from "@/lib/providers/normalize";
import type {
  AvailabilityStatus,
  NormalizedGpuOffer,
  ProviderAdapterResult,
} from "@/lib/providers/types";

const CUDO_MACHINE_TYPES_URL =
  "https://rest.compute.cudo.org/v1/vms/machine-types";
const CUDO_GPU_MODELS_URL = "https://rest.compute.cudo.org/v1/vms/gpu-models";

const CudoDecimalSchema = z
  .object({
    value: z.string(),
  })
  .nullable()
  .optional();

const CudoGpuModelItemSchema = z
  .object({
    id: z.string().min(1),
    vendorName: z.string().optional(),
    modelName: z.string().optional().default(""),
    memoryGib: z.coerce.number().positive(),
  })
  .passthrough();

const CudoMachineTypeSchema = z
  .object({
    dataCenterId: z.string().optional().default(""),
    machineType: z.string().optional().default(""),
    gpuModel: z.string().optional().default(""),
    gpuModelId: z.string().optional().default(""),
    minVcpuPerGpu: z.number().nonnegative().optional().default(4),
    minVcpuPerMemoryGib: z.number().nonnegative().optional().default(0.25),
    vcpuPriceHr: CudoDecimalSchema,
    memoryGibPriceHr: CudoDecimalSchema,
    gpuPriceHr: CudoDecimalSchema,
    minStorageGibPriceHr: CudoDecimalSchema,
    ipv4PriceHr: CudoDecimalSchema,
    maxGpuFree: z.coerce.number().nonnegative().optional().default(0),
    totalGpuFree: z.coerce.number().nonnegative().optional().default(0),
    maxVcpuFree: z.coerce.number().nonnegative().optional(),
    maxMemoryGibFree: z.coerce.number().nonnegative().optional(),
  })
  .passthrough();

const CudoMachineTypesResponseSchema = z
  .object({
    machineTypes: z.array(z.unknown()),
  })
  .passthrough();

const CudoGpuModelsResponseSchema = z
  .object({
    gpuModels: z.array(z.unknown()),
  })
  .passthrough();

const FALLBACK_VRAM_BY_MODEL_GB: Record<string, number> = {
  "H100 SXM": 80,
  "H100 PCIe": 80,
  H100: 80,
  H200: 141,
  "A100 SXM": 80,
  "A100 PCIe": 80,
  A100: 80,
  L40S: 48,
  L40: 48,
  A40: 48,
  "RTX 6000 Ada": 48,
  "RTX A6000": 48,
  "RTX A5000": 24,
  "RTX A4000": 16,
  "RTX 4090": 24,
  "RTX 3090": 24,
  MI300X: 192,
  V100: 32,
};

function parseDecimal(field: z.infer<typeof CudoDecimalSchema>): number {
  if (!field?.value) return 0;
  const n = Number(field.value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function formatCudoRegion(dcId: string): {
  region: string;
  countryCode: string | null;
} {
  const parts = dcId.split("-");
  const prefix = (parts[0] || "").toUpperCase();
  const countryCode = /^[A-Z]{2}$/.test(prefix) ? prefix : null;
  const cityRaw = parts[1]
    ? parts[1].charAt(0).toUpperCase() + parts[1].slice(1)
    : dcId;
  return {
    region: countryCode ? `${cityRaw}, ${countryCode}` : dcId,
    countryCode,
  };
}

function mapFreeGpusToAvailability(totalFree: number): AvailabilityStatus {
  if (totalFree >= 8) return "high";
  if (totalFree >= 3) return "medium";
  if (totalFree >= 1) return "low";
  return "unavailable";
}

export async function fetchCudoOffers(options?: {
  apiKey?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<ProviderAdapterResult> {
  const fetcher = options?.fetchImpl ?? fetch;
  const hasApiKey = Boolean(options?.apiKey && options.apiKey.trim().length >= 10);
  const authMode = hasApiKey ? "authenticated_api" : "public_endpoint";
  const fetchedAtIso = new Date().toISOString();

  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (hasApiKey && options?.apiKey) {
    headers.Authorization = `Bearer ${options.apiKey.trim()}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    options?.timeoutMs ?? 12_000
  );

  try {
    const [vmRes, modelRes] = await Promise.all([
      fetcher(CUDO_MACHINE_TYPES_URL, {
        headers,
        signal: controller.signal,
        cache: "no-store",
      }),
      fetcher(CUDO_GPU_MODELS_URL, {
        headers,
        signal: controller.signal,
        cache: "no-store",
      }),
    ]);

    if (vmRes.status === 429 || modelRes.status === 429) {
      return {
        provider: "cudo",
        status: "rate_limited",
        authMode,
        offers: [],
        errorCode: "CUDO_RATE_LIMITED",
        errorMessage: "CUDO Compute API rate limit reached.",
        rateLimitRemaining: 0,
        rateLimitResetAt: new Date(Date.now() + 60_000).toISOString(),
      };
    }

    if (!vmRes.ok) {
      return {
        provider: "cudo",
        status: "unavailable",
        authMode,
        offers: [],
        errorCode: `CUDO_HTTP_${vmRes.status}`,
        errorMessage: `CUDO Compute endpoint returned HTTP ${vmRes.status}.`,
        rateLimitRemaining: null,
        rateLimitResetAt: null,
      };
    }

    const vmJson: unknown = await vmRes.json();
    const vmParsed = CudoMachineTypesResponseSchema.safeParse(vmJson);
    if (!vmParsed.success) {
      return {
        provider: "cudo",
        status: "degraded",
        authMode,
        offers: [],
        errorCode: "CUDO_SCHEMA_MISMATCH",
        errorMessage: "CUDO Compute machine-types schema validation failed.",
        rateLimitRemaining: null,
        rateLimitResetAt: null,
      };
    }

    const vramByModelId = new Map<string, number>();
    if (modelRes.ok) {
      const modelJson: unknown = await modelRes.json();
      const modelParsed = CudoGpuModelsResponseSchema.safeParse(modelJson);
      if (modelParsed.success) {
        for (const rawModel of modelParsed.data.gpuModels) {
          const mp = CudoGpuModelItemSchema.safeParse(rawModel);
          if (mp.success) {
            vramByModelId.set(mp.data.id, mp.data.memoryGib);
          }
        }
      }
    }

    const offers: NormalizedGpuOffer[] = [];
    for (const rawItem of vmParsed.data.machineTypes) {
      const parsedItem = CudoMachineTypeSchema.safeParse(rawItem);
      if (!parsedItem.success) continue;
      const item = parsedItem.data;
      if (!item.dataCenterId || !item.machineType || !item.gpuModel.trim()) {
        continue;
      }
      const gpuBaseHr = parseDecimal(item.gpuPriceHr);
      if (gpuBaseHr <= 0) continue;

      const vcpuHr = parseDecimal(item.vcpuPriceHr);
      const memHr = parseDecimal(item.memoryGibPriceHr);
      const ipv4Hr = parseDecimal(item.ipv4PriceHr);
      const storageGbHr = parseDecimal(item.minStorageGibPriceHr);

      /* Compute full runnable 1-GPU VM baseline (minimum required vCPU + RAM + public IPv4) */
      const baselineVcpus = Math.max(4, Math.ceil(item.minVcpuPerGpu || 4));
      const baselineRamGb =
        item.minVcpuPerMemoryGib > 0
          ? Math.max(16, Math.ceil(baselineVcpus / item.minVcpuPerMemoryGib))
          : 16;

      const fullVmHourlyUsd = roundUsd(
        gpuBaseHr + baselineVcpus * vcpuHr + baselineRamGb * memHr + ipv4Hr,
        6
      );

      const canonicalModel = normalizeGpuModelName(item.gpuModel);
      const vramGb =
        vramByModelId.get(item.gpuModelId) ??
        FALLBACK_VRAM_BY_MODEL_GB[canonicalModel] ??
        24;

      const { region, countryCode } = formatCudoRegion(item.dataCenterId);
      const availability = mapFreeGpusToAvailability(item.totalGpuFree);
      const storageMonthUsd =
        storageGbHr > 0
          ? roundUsd(storageGbHr * HOURS_PER_BILLING_MONTH, 4)
          : null;

      const offerKey = `${item.dataCenterId}:${item.machineType}`;
      offers.push({
        id: `cudo:cloud_vm:${offerKey}`,
        provider: "cudo",
        provider_offer_id: offerKey,
        gpu_model: canonicalModel,
        gpu_raw_name: item.gpuModel,
        manufacturer:
          item.gpuModelId.toLowerCase().includes("amd") ||
          canonicalModel.startsWith("MI")
            ? "AMD"
            : "NVIDIA",
        gpu_count: 1,
        vram_per_gpu_gb: vramGb,
        total_vram_gb: vramGb,
        hourly_price_usd: fullVmHourlyUsd,
        price_per_gpu_usd: fullVmHourlyUsd,
        currency: "USD",
        price_precision:
          item.totalGpuFree > 0 ? "confirmed_offer" : "catalog_starting",
        product_category: "cloud_vm",
        region,
        country_code: countryCode,
        availability_status: availability,
        reliability_score: null,
        storage_cost_per_gb_month_usd: storageMonthUsd,
        storage_hourly_usd: null,
        egress_cost_per_gb_usd: null,
        ingress_cost_per_gb_usd: null,
        cpu_cores: baselineVcpus,
        system_ram_gb: baselineRamGb,
        disk_space_gb: null,
        cuda_version: null,
        source_url: `https://compute.cudo.org/?create=vm&dc=${encodeURIComponent(item.dataCenterId)}`,
        fetched_at: fetchedAtIso,
        is_stale: false,
      });
    }

    return {
      provider: "cudo",
      status: "healthy",
      authMode,
      offers,
      errorCode: null,
      errorMessage: null,
      rateLimitRemaining: null,
      rateLimitResetAt: null,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      provider: "cudo",
      status: "unavailable",
      authMode,
      offers: [],
      errorCode: isAbort ? "CUDO_TIMEOUT" : "CUDO_NETWORK_ERROR",
      errorMessage: isAbort
        ? "CUDO Compute API request timed out."
        : "Unable to reach CUDO Compute REST API.",
      rateLimitRemaining: null,
      rateLimitResetAt: null,
    };
  } finally {
    clearTimeout(timer);
  }
}
