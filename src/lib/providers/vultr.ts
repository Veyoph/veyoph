import { z } from "zod";
import { fetchEnterpriseCloudFeed } from "@/lib/providers/enterprise-cloud-feed";
import { normalizeGpuModelName, roundUsd } from "@/lib/providers/normalize";
import type {
  NormalizedGpuOffer,
  ProviderAdapterResult,
} from "@/lib/providers/types";

const VULTR_PLANS_URL = "https://api.vultr.com/v2/plans?per_page=500";
const VULTR_METAL_URL = "https://api.vultr.com/v2/plans-metal?per_page=500";

const VULTR_LOCATION_MAP: Record<string, { label: string; country: string }> = {
  ewr: { label: "New Jersey, US", country: "US" },
  ord: { label: "Chicago, US", country: "US" },
  dfw: { label: "Dallas, US", country: "US" },
  sea: { label: "Seattle, US", country: "US" },
  lax: { label: "Los Angeles, US", country: "US" },
  atl: { label: "Atlanta, US", country: "US" },
  sjc: { label: "Silicon Valley, US", country: "US" },
  mia: { label: "Miami, US", country: "US" },
  yto: { label: "Toronto, CA", country: "CA" },
  lhr: { label: "London, GB", country: "GB" },
  man: { label: "Manchester, GB", country: "GB" },
  ams: { label: "Amsterdam, NL", country: "NL" },
  fra: { label: "Frankfurt, DE", country: "DE" },
  cdg: { label: "Paris, FR", country: "FR" },
  waw: { label: "Warsaw, PL", country: "PL" },
  mad: { label: "Madrid, ES", country: "ES" },
  sto: { label: "Stockholm, SE", country: "SE" },
  nrt: { label: "Tokyo, JP", country: "JP" },
  itm: { label: "Osaka, JP", country: "JP" },
  icn: { label: "Seoul, KR", country: "KR" },
  sgp: { label: "Singapore, SG", country: "SG" },
  syd: { label: "Sydney, AU", country: "AU" },
  mel: { label: "Melbourne, AU", country: "AU" },
  blr: { label: "Bangalore, IN", country: "IN" },
  del: { label: "Delhi NCR, IN", country: "IN" },
  gru: { label: "Sao Paulo, BR", country: "BR" },
};

const VultrCloudGpuPlanSchema = z
  .object({
    id: z.string().min(1),
    vcpu_count: z.number().nonnegative().optional(),
    ram: z.number().nonnegative().optional(),
    disk: z.number().nonnegative().optional(),
    hourly_cost: z.number().nonnegative().optional(),
    hourly_cost_preemptible: z.number().nonnegative().optional(),
    locations: z.array(z.string()).optional().default([]),
    deploy_ondemand: z.boolean().optional(),
    deploy_preemptible: z.boolean().optional(),
    gpu_brand: z.string().optional(),
    gpu_vram_gb: z.number().nonnegative().optional(),
    gpu_type: z.string().optional(),
    gpu_count: z.number().int().positive().optional(),
  })
  .passthrough();

const VultrBareMetalPlanSchema = z
  .object({
    id: z.string().min(1),
    cpu_threads: z.number().nonnegative().optional(),
    cpu_cores: z.number().nonnegative().optional(),
    ram: z.number().nonnegative().optional(),
    disk: z.number().nonnegative().optional(),
    disk_count: z.number().int().nonnegative().optional(),
    hourly_cost: z.number().nonnegative().optional(),
    hourly_cost_preemptible: z.number().nonnegative().optional(),
    locations: z.array(z.string()).optional().default([]),
    deploy_ondemand: z.boolean().optional(),
    deploy_preemptible: z.boolean().optional(),
    gpu_brand: z.string().optional(),
    gpu_vram_gb: z.number().nonnegative().optional(),
    gpu_type: z.string().optional(),
    gpu_count: z.number().int().positive().optional(),
  })
  .passthrough();

function resolveVultrRegion(locations: string[]): {
  region: string;
  countryCode: string | null;
} {
  if (locations.length === 0) {
    return { region: "Global Catalog", countryCode: null };
  }
  const firstCode = locations[0]!.toLowerCase();
  const mapped = VULTR_LOCATION_MAP[firstCode];
  const baseLabel = mapped ? mapped.label : firstCode.toUpperCase();
  const suffix = locations.length > 1 ? ` +${locations.length - 1}` : "";
  return {
    region: `${baseLabel}${suffix}`,
    countryCode: mapped?.country ?? null,
  };
}

function cleanVultrGpuName(gpuType: string | undefined, fallbackId: string): string {
  if (gpuType) {
    return gpuType.replace(/^NVIDIA_/i, "NVIDIA ").replace(/^AMD_/i, "AMD ").replace(/_/g, " ");
  }
  const slugMatch = fallbackId.match(/^vcg-([a-z0-9]+)-/i);
  if (slugMatch?.[1]) {
    return `NVIDIA ${slugMatch[1].toUpperCase()}`;
  }
  return fallbackId;
}

export async function fetchVultrOffers(options?: {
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
    const [vcgRes, bmRes] = await Promise.all([
      fetcher(VULTR_PLANS_URL, {
        headers,
        signal: controller.signal,
        cache: "no-store",
      }),
      fetcher(VULTR_METAL_URL, {
        headers,
        signal: controller.signal,
        cache: "no-store",
      }),
    ]);

    if (vcgRes.status === 429 || bmRes.status === 429) {
      return {
        provider: "vultr",
        status: "rate_limited",
        authMode,
        offers: [],
        errorCode: "VULTR_RATE_LIMITED",
        errorMessage: "Vultr API v2 rate limit reached.",
        rateLimitRemaining: 0,
        rateLimitResetAt: new Date(Date.now() + 60_000).toISOString(),
      };
    }

    if (!vcgRes.ok && !bmRes.ok) {
      /* On edge worker egress IPs where Vultr's WAF or IP ACL returns 403, fall back to the live regional cloud feed */
      if (vcgRes.status === 403 || bmRes.status === 403) {
        return fetchEnterpriseCloudFeed({
          provider: "vultr",
          cloudSlug: "vultr",
          providerLabel: "Vultr Cloud GPU",
          sourceUrl: "https://my.vultr.com/deploy/",
          fetchImpl: fetcher,
          timeoutMs: options?.timeoutMs,
        });
      }

      return {
        provider: "vultr",
        status: "unavailable",
        authMode,
        offers: [],
        errorCode: `VULTR_HTTP_${vcgRes.status}`,
        errorMessage: `Vultr API returned HTTP ${vcgRes.status}.`,
        rateLimitRemaining: null,
        rateLimitResetAt: null,
      };
    }

    const offers: NormalizedGpuOffer[] = [];

    if (vcgRes.ok) {
      const vcgJson = (await vcgRes.json()) as { plans?: unknown };
      const parsedPlans = z.array(VultrCloudGpuPlanSchema).safeParse(vcgJson.plans);
      if (parsedPlans.success) {
        for (const plan of parsedPlans.data) {
          const idVramMatch = plan.id.match(/-(\d+)vram$/i);
          const inferredVramGb =
            plan.gpu_vram_gb && plan.gpu_vram_gb > 0
              ? plan.gpu_vram_gb
              : idVramMatch?.[1]
                ? Number(idVramMatch[1])
                : 0;

          if (
            inferredVramGb <= 0 ||
            !plan.gpu_brand ||
            plan.gpu_brand === "none"
          ) {
            continue;
          }

          const count = plan.gpu_count ?? 1;
          /* Only include full-GPU plans (>= 16 GB per GPU) to avoid fractional vGPU desktop slices */
          const vramPerGpu = Math.round((inferredVramGb / count) * 10) / 10;
          if (vramPerGpu < 16) continue;

          const hourlyUsd = plan.hourly_cost ?? 0;
          if (hourlyUsd <= 0) continue;

          const rawGpu = cleanVultrGpuName(plan.gpu_type, plan.id);
          const model = normalizeGpuModelName(rawGpu);
          const { region, countryCode } = resolveVultrRegion(plan.locations);
          const inStock = plan.locations.length > 0 && plan.deploy_ondemand !== false;

          offers.push({
            id: `vultr:cloud_vm:${plan.id}`,
            provider: "vultr",
            provider_offer_id: plan.id,
            gpu_model: model,
            gpu_raw_name: rawGpu,
            manufacturer:
              plan.gpu_brand.toUpperCase() === "AMD" || model.startsWith("MI")
                ? "AMD"
                : "NVIDIA",
            gpu_count: count,
            vram_per_gpu_gb: vramPerGpu,
            total_vram_gb: inferredVramGb,
            hourly_price_usd: roundUsd(hourlyUsd, 6),
            price_per_gpu_usd: roundUsd(hourlyUsd / count, 6),
            currency: "USD",
            price_precision: inStock ? "confirmed_offer" : "catalog_starting",
            product_category: "cloud_vm",
            region,
            country_code: countryCode,
            availability_status: inStock ? "available" : "unavailable",
            reliability_score: null,
            storage_cost_per_gb_month_usd: null,
            storage_hourly_usd: null,
            egress_cost_per_gb_usd: null,
            ingress_cost_per_gb_usd: null,
            cpu_cores: plan.vcpu_count ?? null,
            system_ram_gb: plan.ram ? Math.round(plan.ram / 1024) : null,
            disk_space_gb: plan.disk ?? null,
            cuda_version: null,
            source_url: "https://my.vultr.com/deploy/",
            fetched_at: fetchedAtIso,
            is_stale: false,
          });
        }
      }
    }

    if (bmRes.ok) {
      const bmJson = (await bmRes.json()) as { plans_metal?: unknown };
      const parsedMetal = z
        .array(VultrBareMetalPlanSchema)
        .safeParse(bmJson.plans_metal);
      if (parsedMetal.success) {
        for (const metal of parsedMetal.data) {
          if (
            !metal.gpu_vram_gb ||
            metal.gpu_vram_gb <= 0 ||
            !metal.gpu_brand ||
            metal.gpu_brand === "none"
          ) {
            continue;
          }

          const count = metal.gpu_count ?? 1;
          const vramPerGpu = Math.round((metal.gpu_vram_gb / count) * 10) / 10;
          const isPreemptibleOnly =
            metal.deploy_ondemand === false && metal.deploy_preemptible === true;
          const hourlyUsd = isPreemptibleOnly
            ? (metal.hourly_cost_preemptible ?? metal.hourly_cost ?? 0)
            : (metal.hourly_cost ?? 0);

          if (hourlyUsd <= 0) continue;

          const rawGpu = cleanVultrGpuName(metal.gpu_type, metal.id);
          const model = normalizeGpuModelName(rawGpu);
          const { region, countryCode } = resolveVultrRegion(metal.locations);
          const inStock = metal.locations.length > 0;
          const category = isPreemptibleOnly
            ? "interruptible_spot"
            : "bare_metal";

          offers.push({
            id: `vultr:${category}:${metal.id}`,
            provider: "vultr",
            provider_offer_id: metal.id,
            gpu_model: model,
            gpu_raw_name: rawGpu,
            manufacturer:
              metal.gpu_brand.toUpperCase() === "AMD" || model.startsWith("MI")
                ? "AMD"
                : "NVIDIA",
            gpu_count: count,
            vram_per_gpu_gb: vramPerGpu,
            total_vram_gb: metal.gpu_vram_gb,
            hourly_price_usd: roundUsd(hourlyUsd, 6),
            price_per_gpu_usd: roundUsd(hourlyUsd / count, 6),
            currency: "USD",
            price_precision: inStock ? "confirmed_offer" : "catalog_starting",
            product_category: category,
            region,
            country_code: countryCode,
            availability_status: inStock ? "available" : "unavailable",
            reliability_score: null,
            storage_cost_per_gb_month_usd: null,
            storage_hourly_usd: null,
            egress_cost_per_gb_usd: null,
            ingress_cost_per_gb_usd: null,
            cpu_cores: metal.cpu_cores ?? metal.cpu_threads ?? null,
            system_ram_gb: metal.ram ? Math.round(metal.ram / 1024) : null,
            disk_space_gb:
              metal.disk && metal.disk_count
                ? metal.disk * metal.disk_count
                : (metal.disk ?? null),
            cuda_version: null,
            source_url: "https://my.vultr.com/deploy/",
            fetched_at: fetchedAtIso,
            is_stale: false,
          });
        }
      }
    }

    return {
      provider: "vultr",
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
      provider: "vultr",
      status: "unavailable",
      authMode,
      offers: [],
      errorCode: isAbort ? "VULTR_TIMEOUT" : "VULTR_NETWORK_ERROR",
      errorMessage: isAbort
        ? "Vultr API request timed out."
        : "Unable to reach Vultr Cloud GPU API.",
      rateLimitRemaining: null,
      rateLimitResetAt: null,
    };
  } finally {
    clearTimeout(timer);
  }
}
