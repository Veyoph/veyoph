import { fetchEnterpriseCloudFeed } from "@/lib/providers/enterprise-cloud-feed";
import type { ProviderAdapterResult } from "@/lib/providers/types";

export async function fetchExcessSupplyOffers(options?: {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<ProviderAdapterResult> {
  return fetchEnterpriseCloudFeed({
    provider: "excesssupply",
    cloudSlug: "excesssupply",
    providerLabel: "Shadeform Excess",
    sourceUrl: "https://platform.shadeform.ai",
    fetchImpl: options?.fetchImpl,
    timeoutMs: options?.timeoutMs,
  });
}
