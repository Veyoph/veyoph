import { fetchEnterpriseCloudFeed } from "@/lib/providers/enterprise-cloud-feed";
import type { ProviderAdapterResult } from "@/lib/providers/types";

export async function fetchDenvrOffers(options?: {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<ProviderAdapterResult> {
  return fetchEnterpriseCloudFeed({
    provider: "denvr",
    cloudSlug: "denvr",
    providerLabel: "Denvr Cloud",
    sourceUrl: "https://cloud.denvrdata.com",
    fetchImpl: options?.fetchImpl,
    timeoutMs: options?.timeoutMs,
  });
}
