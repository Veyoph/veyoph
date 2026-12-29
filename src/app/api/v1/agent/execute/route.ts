import { checkAgentTieredRateLimit } from "@/lib/agent-rate-limit";
import { jsonAgent, jsonError, safeLog } from "@/lib/http";
import { VastRentalError } from "@/lib/rentals/service";
import { handleAgentX402Execution } from "@/lib/rentals/x402";
import { resolveLiveTokenConfig } from "@/lib/token";

export async function POST(request: Request) {
  const liveToken = resolveLiveTokenConfig();
  const { rateLimit: rl, tierHeaders } = await checkAgentTieredRateLimit({
    request,
    namespace: "agent:x402:execute",
    endpointKind: "calculate",
  });

  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message: liveToken.isLaunched
        ? `Agent execution rate limit exceeded. Supply X-Veyoph-Wallet with ${liveToken.ticker} on Solana Mainnet for higher throughput.`
        : "Agent execution rate limit exceeded. Supply X-Veyoph-Wallet on Solana Mainnet for higher throughput.",
      status: 429,
      rateLimit: rl,
    });
  }

  let rawBody: unknown = {};
  try {
    const text = await request.text();
    if (text.trim()) {
      rawBody = JSON.parse(text);
    }
  } catch {
    return jsonError({
      code: "INVALID_JSON",
      message: "Request body must be valid JSON.",
      status: 400,
      rateLimit: rl,
    });
  }

  try {
    const result = await handleAgentX402Execution({
      walletHeader: request.headers.get("x-veyoph-wallet"),
      xPaymentHeader: request.headers.get("x-payment"),
      rawBody,
    });

    safeLog("agent_x402_execute", {
      status: result.status,
      quoteId:
        result.headers["X-Payment-Quote-Id"] ??
        result.headers["X-Veyoph-Rental-Id"],
    });

    return jsonAgent(result.body, result.status, rl, {
      ...tierHeaders,
      ...result.headers,
    });
  } catch (err) {
    if (err instanceof VastRentalError) {
      return jsonError({
        code: err.code,
        message: err.message,
        status: err.statusCode,
        rateLimit: rl,
      });
    }
    return jsonError({
      code: "AGENT_EXECUTION_FAILED",
      message: "Unable to process x402 autonomous compute execution request.",
      status: 500,
      rateLimit: rl,
    });
  }
}
