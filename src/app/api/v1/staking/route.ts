import { checkAgentTieredRateLimit } from "@/lib/agent-rate-limit";
import { jsonAgent, jsonError } from "@/lib/http";
import { getStakingSnapshot } from "@/lib/staking/service";
import { resolveLiveTokenConfig } from "@/lib/token";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const liveToken = resolveLiveTokenConfig();
  if (!liveToken.isLaunched) {
    return jsonError({
      code: "NOT_FOUND",
      message: "Staking API is not active yet.",
      status: 404,
    });
  }

  const { rateLimit: rl, tierHeaders } = await checkAgentTieredRateLimit({
    request,
    namespace: "agent:staking",
    endpointKind: "read",
  });

  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message: `Staking API rate limit exceeded. Pass X-Veyoph-Wallet with ${liveToken.ticker} on Solana Mainnet for up to 600 req/min.`,
      status: 429,
      rateLimit: rl,
    });
  }

  const { searchParams } = new URL(request.url);
  const refresh = searchParams.get("refresh") === "1";

  const snapshot = await getStakingSnapshot({ bypassCache: refresh });

  return jsonAgent(snapshot, 200, rl, {
    ...tierHeaders,
    "Cache-Control": "public, max-age=5, stale-while-revalidate=15",
  });
}
