import { checkAgentTieredRateLimit } from "@/lib/agent-rate-limit";
import { jsonAgent, jsonError, safeLog } from "@/lib/http";
import { VastRentalError } from "@/lib/rentals/service";
import { handleAgentX402RentalExtension } from "@/lib/rentals/x402";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { rateLimit: rl, tierHeaders } = await checkAgentTieredRateLimit({
    request,
    namespace: "agent:x402:rental:extend",
    endpointKind: "calculate",
  });

  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message: "Agent lease extension rate limit exceeded.",
      status: 429,
      rateLimit: rl,
    });
  }

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return jsonError({
      code: "INVALID_ID",
      message: "Invalid rental identifier.",
      status: 400,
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
    const result = await handleAgentX402RentalExtension({
      rentalId: id,
      authorizationHeader: request.headers.get("authorization"),
      xPaymentHeader: request.headers.get("x-payment"),
      rawBody,
    });

    safeLog("agent_x402_rental_extend", {
      rentalId: id,
      status: result.status,
      quoteId:
        result.headers["X-Payment-Quote-Id"] ??
        result.headers["X-Veyoph-Extension-Id"],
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
      code: "RENTAL_EXTENSION_FAILED",
      message: "Unable to process x402 GPU lease extension.",
      status: 500,
      rateLimit: rl,
    });
  }
}
