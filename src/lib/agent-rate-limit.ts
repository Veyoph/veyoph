import {
  checkRateLimit,
  extractClientIdentifier,
  type RateLimitResult,
} from "@/lib/rate-limit";
import {
  extractAgentWalletHeader,
  getWalletTokenStanding,
  VEYOPH_TIERS,
  type HolderTierId,
} from "@/lib/token-utility";

export async function checkAgentTieredRateLimit(params: {
  request: Request;
  namespace: string;
  endpointKind: "read" | "calculate";
}): Promise<{
  rateLimit: RateLimitResult;
  tierHeaders: Record<string, string>;
  holderTier: HolderTierId;
}> {
  const ip = extractClientIdentifier(params.request.headers);
  const wallet = extractAgentWalletHeader(params.request);

  let tier = VEYOPH_TIERS[0]!;
  if (wallet) {
    const standing = await getWalletTokenStanding(wallet);
    tier = standing.tier;
  }

  const limit =
    params.endpointKind === "calculate"
      ? tier.agentCalculateRpm
      : tier.agentReadRpm;

  const bucketId =
    wallet && tier.id !== "open" ? `${ip}:${wallet}:${tier.id}` : ip;

  const rateLimit = checkRateLimit({
    namespace: params.namespace,
    identifier: bucketId,
    limit,
    windowMs: 60_000,
  });

  const tierHeaders: Record<string, string> = {
    "X-Veyoph-Holder-Tier": tier.id,
  };
  if (wallet && tier.id !== "open") {
    tierHeaders["Vary"] = "X-Veyoph-Wallet";
  }

  return {
    rateLimit,
    tierHeaders,
    holderTier: tier.id,
  };
}
