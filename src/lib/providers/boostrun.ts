import { fetchEnterpriseCloudFeed } from "@/lib/providers/enterprise-cloud-feed";
import type { ProviderAdapterResult } from "@/lib/providers/types";

export async function fetchBoostRunOffers(options?: {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<ProviderAdapterResult> {
  return fetchEnterpriseCloudFeed({
    provider: "boostrun",
    cloudSlug: "boostrun",
    providerLabel: "Boost Run",
    sourceUrl: "https://boostrun.com",
    fetchImpl: options?.fetchImpl,
    timeoutMs: options?.timeoutMs,
  });
}
