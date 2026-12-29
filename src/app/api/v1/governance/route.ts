import { checkAgentTieredRateLimit } from "@/lib/agent-rate-limit";
import { getGovernanceOverview } from "@/lib/governance/service";
import { jsonAgent, jsonError } from "@/lib/http";
import { resolveLiveTokenConfig } from "@/lib/token";
import { extractAgentWalletHeader } from "@/lib/token-utility";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const liveToken = resolveLiveTokenConfig();
  if (!liveToken.isLaunched) {
    return jsonError({
      code: "NOT_FOUND",
      message: "Governance API is not active yet.",
      status: 404,
    });
  }

  const { rateLimit: rl, tierHeaders } = await checkAgentTieredRateLimit({
    request,
    namespace: "agent:governance",
    endpointKind: "read",
  });

  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message: `Governance API rate limit exceeded. Pass X-Veyoph-Wallet with ${liveToken.ticker} on Solana Mainnet for up to 600 req/min.`,
      status: 429,
      rateLimit: rl,
    });
  }

  const walletHeader = extractAgentWalletHeader(request);
  const overview = await getGovernanceOverview({
    viewerWallet: walletHeader,
  });

  return jsonAgent(overview, 200, rl, {
    ...tierHeaders,
    "Cache-Control": "public, max-age=10, stale-while-revalidate=30",
  });
}
