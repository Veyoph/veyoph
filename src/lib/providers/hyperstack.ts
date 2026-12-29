import { fetchEnterpriseCloudFeed } from "@/lib/providers/enterprise-cloud-feed";
import type { ProviderAdapterResult } from "@/lib/providers/types";

export async function fetchHyperstackOffers(options?: {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<ProviderAdapterResult> {
  return fetchEnterpriseCloudFeed({
    provider: "hyperstack",
    cloudSlug: "hyperstack",
    providerLabel: "Hyperstack",
    sourceUrl: "https://console.hyperstack.cloud",
    fetchImpl: options?.fetchImpl,
    timeoutMs: options?.timeoutMs,
  });
}
