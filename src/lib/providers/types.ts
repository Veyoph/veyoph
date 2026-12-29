export type ProviderId =
  | "vast"
  | "runpod"
  | "cudo"
  | "vultr"
  | "akash"
  | "lambda"
  | "crusoe"
  | "scaleway"
  | "hyperstack"
  | "massedcompute"
  | "paperspace"
  | "denvr"
  | "verda"
  | "digitalocean"
  | "boostrun"
  | "excesssupply";

export const CORE_PUBLIC_PROVIDERS: ProviderId[] = [
  "vast",
  "runpod",
  "cudo",
  "vultr",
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
];

export const ALL_PROVIDER_IDS: ProviderId[] = [
  "vast",
  "runpod",
  "cudo",
  "vultr",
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
];

export interface ProviderMetadata {
  id: ProviderId;
  displayName: string;
  shortLabel: string;
  networkModel: string;
  websiteUrl: string;
  docsUrl: string;
  requiresApiKeyForCatalog: boolean;
}

export const PROVIDER_CATALOG: Record<ProviderId, ProviderMetadata> = {
  vast: {
    id: "vast",
    displayName: "Vast.ai",
    shortLabel: "Vast.ai",
    networkModel: "Verified On-Demand Host Marketplace",
    websiteUrl: "https://cloud.vast.ai",
    docsUrl: "https://docs.vast.ai/api-reference",
    requiresApiKeyForCatalog: false,
  },
  runpod: {
    id: "runpod",
    displayName: "Runpod",
    shortLabel: "Runpod",
    networkModel: "Managed Secure & Community AI Pods",
    websiteUrl: "https://www.runpod.io",
    docsUrl: "https://docs.runpod.io",
    requiresApiKeyForCatalog: false,
  },
  cudo: {
    id: "cudo",
    displayName: "Cudo Compute",
    shortLabel: "Cudo",
    networkModel: "Sovereign European & US Cloud GPU VMs",
    websiteUrl: "https://www.cudocompute.com",
    docsUrl: "https://docs.cudocompute.com/api",
    requiresApiKeyForCatalog: false,
  },
  vultr: {
    id: "vultr",
    displayName: "Vultr Cloud GPU",
    shortLabel: "Vultr",
    networkModel: "Enterprise Cloud GPU & Bare Metal Clusters",
    websiteUrl: "https://www.vultr.com/products/cloud-gpu/",
    docsUrl: "https://www.vultr.com/api/",
    requiresApiKeyForCatalog: false,
  },
  akash: {
    id: "akash",
    displayName: "Akash Network",
    shortLabel: "Akash",
    networkModel: "Decentralized Compute Lease Network",
    websiteUrl: "https://console.akash.network",
    docsUrl: "https://akash.network/docs/api-documentation/rest-api/",
    requiresApiKeyForCatalog: false,
  },
  lambda: {
    id: "lambda",
    displayName: "Lambda Cloud",
    shortLabel: "Lambda",
    networkModel: "Dedicated Enterprise AI Cloud",
    websiteUrl: "https://lambda.ai",
    docsUrl: "https://docs.lambda.com/api/cloud",
    requiresApiKeyForCatalog: false,
  },
  crusoe: {
    id: "crusoe",
    displayName: "Crusoe Cloud",
    shortLabel: "Crusoe",
    networkModel: "Clean-Energy AI Training & Inference Clusters",
    websiteUrl: "https://www.crusoe.ai/cloud",
    docsUrl: "https://docs.crusoecloud.com",
    requiresApiKeyForCatalog: false,
  },
  scaleway: {
    id: "scaleway",
    displayName: "Scaleway",
    shortLabel: "Scaleway",
    networkModel: "European Sovereign AI Cloud (Paris & Warsaw)",
    websiteUrl: "https://www.scaleway.com/en/gpu-instances/",
    docsUrl: "https://www.scaleway.com/en/developers/api/",
    requiresApiKeyForCatalog: false,
  },
  hyperstack: {
    id: "hyperstack",
    displayName: "Hyperstack",
    shortLabel: "Hyperstack",
    networkModel: "API-First Renewable Cloud GPU VMs",
    websiteUrl: "https://www.hyperstack.cloud",
    docsUrl: "https://docs.hyperstack.cloud/docs/api-reference",
    requiresApiKeyForCatalog: false,
  },
  massedcompute: {
    id: "massedcompute",
    displayName: "Massed Compute",
    shortLabel: "Massed Compute",
    networkModel: "Self-Serve US Data Center GPU VMs",
    websiteUrl: "https://massedcompute.com",
    docsUrl: "https://docs.massedcompute.com",
    requiresApiKeyForCatalog: false,
  },
  paperspace: {
    id: "paperspace",
    displayName: "Paperspace",
    shortLabel: "Paperspace",
    networkModel: "Managed Cloud GPU Machines & API",
    websiteUrl: "https://www.paperspace.com",
    docsUrl: "https://docs.digitalocean.com/reference/paperspace/pspace/api/",
    requiresApiKeyForCatalog: false,
  },
  denvr: {
    id: "denvr",
    displayName: "Denvr Cloud",
    shortLabel: "Denvr",
    networkModel: "North American SXM & Gaudi AI Clusters",
    websiteUrl: "https://www.denvrdata.com",
    docsUrl: "https://docs.denvrdata.com",
    requiresApiKeyForCatalog: false,
  },
  verda: {
    id: "verda",
    displayName: "Verda Cloud",
    shortLabel: "Verda",
    networkModel: "Nordic 100% Renewable AI Cloud Clusters",
    websiteUrl: "https://verda.com",
    docsUrl: "https://docs.verda.com",
    requiresApiKeyForCatalog: false,
  },
  digitalocean: {
    id: "digitalocean",
    displayName: "DigitalOcean GPU",
    shortLabel: "DigitalOcean",
    networkModel: "Global Cloud GPU Droplets & Bare Metal",
    websiteUrl: "https://www.digitalocean.com/products/gpu-droplets",
    docsUrl: "https://docs.digitalocean.com/products/droplets/how-to/choose-plan/",
    requiresApiKeyForCatalog: false,
  },
  boostrun: {
    id: "boostrun",
    displayName: "Boost Run",
    shortLabel: "Boost Run",
    networkModel: "High-Density US Hopper & Ada Clusters",
    websiteUrl: "https://boostrun.com",
    docsUrl: "https://boostrun.com",
    requiresApiKeyForCatalog: false,
  },
  excesssupply: {
    id: "excesssupply",
    displayName: "Shadeform Excess",
    shortLabel: "Shadeform Excess",
    networkModel: "Verified Datacenter Excess GPU Capacity Pool",
    websiteUrl: "https://www.shadeform.ai",
    docsUrl: "https://docs.shadeform.ai",
    requiresApiKeyForCatalog: false,
  },
};

export function formatProviderName(provider: string): string {
  const meta = PROVIDER_CATALOG[provider as ProviderId];
  return meta ? meta.displayName : provider;
}

export function isProviderId(value: unknown): value is ProviderId {
  return (
    typeof value === "string" &&
    (ALL_PROVIDER_IDS as readonly string[]).includes(value)
  );
}

export type PricePrecision = "confirmed_offer" | "catalog_starting";

export type ProductCategory =
  | "dedicated_instance"
  | "secure_pod"
  | "community_pod"
  | "cloud_vm"
  | "bare_metal"
  | "decentralized_lease"
  | "interruptible_spot";

export function formatProductCategory(category: ProductCategory): string {
  switch (category) {
    case "dedicated_instance":
      return "Dedicated Machine";
    case "secure_pod":
      return "Secure Pod";
    case "community_pod":
      return "Community Pod";
    case "cloud_vm":
      return "Cloud VM";
    case "bare_metal":
      return "Bare Metal";
    case "decentralized_lease":
      return "Compute Lease";
    case "interruptible_spot":
      return "Interruptible / Spot";
  }
}

export type AvailabilityStatus =
  | "available"
  | "high"
  | "medium"
  | "low"
  | "unavailable";

export type ProviderHealthStatus =
  | "healthy"
  | "degraded"
  | "rate_limited"
  | "unavailable"
  | "unconfigured";

export type ProviderAuthMode =
  | "authenticated_api"
  | "public_endpoint"
  | "unconfigured";

export interface NormalizedGpuOffer {
  id: string;
  provider: ProviderId;
  provider_offer_id: string;
  gpu_model: string;
  gpu_raw_name: string;
  manufacturer: "NVIDIA" | "AMD" | "UNKNOWN";
  gpu_count: number;
  vram_per_gpu_gb: number;
  total_vram_gb: number;
  hourly_price_usd: number;
  price_per_gpu_usd: number;
  currency: "USD";
  price_precision: PricePrecision;
  product_category: ProductCategory;
  region: string;
  country_code: string | null;
  availability_status: AvailabilityStatus;
  reliability_score: number | null;
  storage_cost_per_gb_month_usd: number | null;
  storage_hourly_usd: number | null;
  egress_cost_per_gb_usd: number | null;
  ingress_cost_per_gb_usd: number | null;
  cpu_cores: number | null;
  system_ram_gb: number | null;
  disk_space_gb: number | null;
  cuda_version: string | null;
  source_url: string;
  fetched_at: string;
  is_stale: boolean;
}

export interface ProviderSyncStatus {
  provider: ProviderId;
  status: ProviderHealthStatus;
  auth_mode: ProviderAuthMode;
  offer_count: number;
  last_attempted_at: string | null;
  last_succeeded_at: string | null;
  error_code: string | null;
  error_message: string | null;
  rate_limit_remaining: number | null;
  rate_limit_reset_at: string | null;
}

export interface PriceSnapshot {
  observed_at: string;
  provider: ProviderId;
  gpu_model: string;
  product_category: ProductCategory;
  vram_per_gpu_gb: number;
  min_price_per_gpu_usd: number;
  median_price_per_gpu_usd: number;
  offer_count: number;
}

export interface PriceHistoryBucketRow {
  bucket_at: string;
  gpu_model: string;
  vram_per_gpu_gb: number;
  category: ProductCategory | "all";
  min_price_per_gpu_usd: number;
  median_price_per_gpu_usd: number;
  max_price_per_gpu_usd: number;
  offer_count: number;
  provider_count: number;
}

export type PriceHistoryWindow = "24h" | "7d" | "30d";
export type PriceHistoryInterval = "15m" | "1h" | "1d";

export interface PriceHistoryPoint {
  t: string;
  min: number;
  median: number;
  max: number;
  offers: number;
  providers: number;
}

export interface PriceHistoryQueryResult {
  matched_models: string[];
  first_recorded_at: string | null;
  coverage_hours: number;
  points: PriceHistoryPoint[];
}

export interface ProviderAdapterResult {
  provider: ProviderId;
  status: ProviderHealthStatus;
  authMode: ProviderAuthMode;
  offers: NormalizedGpuOffer[];
  errorCode: string | null;
  errorMessage: string | null;
  rateLimitRemaining: number | null;
  rateLimitResetAt: string | null;
}

export interface MarketFilterParams {
  gpuModel?: string;
  minVramGb?: number;
  maxHourlyPriceUsd?: number;
  provider?: ProviderId | "all";
  region?: string;
  gpuCount?: number;
  productCategory?: ProductCategory | "all_dedicated" | "all";
  availability?: "available_only" | "all";
  sortBy?:
    | "price_per_gpu_asc"
    | "price_per_gpu_desc"
    | "hourly_total_asc"
    | "vram_desc"
    | "reliability_desc";
  offset?: number;
  limit?: number;
}
