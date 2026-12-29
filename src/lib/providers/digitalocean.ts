import { fetchEnterpriseCloudFeed } from "@/lib/providers/enterprise-cloud-feed";
import type { ProviderAdapterResult } from "@/lib/providers/types";

export async function fetchDigitalOceanOffers(options?: {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<ProviderAdapterResult> {
  return fetchEnterpriseCloudFeed({
    provider: "digitalocean",
    cloudSlug: "digitalocean",
    providerLabel: "DigitalOcean GPU",
    sourceUrl: "https://cloud.digitalocean.com/droplets/new",
    fetchImpl: options?.fetchImpl,
    timeoutMs: options?.timeoutMs,
  });
}
