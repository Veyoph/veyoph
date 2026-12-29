import { checkAgentTieredRateLimit } from "@/lib/agent-rate-limit";
import { jsonAgent, jsonError } from "@/lib/http";
import { resolveLiveTokenConfig } from "@/lib/token";
import { buildPublicTreasuryLedgerSnapshot } from "@/lib/treasury/ledger";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!resolveLiveTokenConfig().isLaunched) {
    return jsonError({
      code: "NOT_FOUND",
      message: "Treasury ledger API is not active yet.",
      status: 404,
    });
  }

  const { rateLimit: rl, tierHeaders } = await checkAgentTieredRateLimit({
    request,
    namespace: "agent:treasury",
    endpointKind: "read",
  });

  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message: "Rate limit exceeded.",
      status: 429,
      rateLimit: rl,
    });
  }

  return jsonAgent(buildPublicTreasuryLedgerSnapshot(), 200, rl, tierHeaders);
}
