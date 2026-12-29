import { checkAgentTieredRateLimit } from "@/lib/agent-rate-limit";
import { jsonAgent, jsonError } from "@/lib/http";
import { VastRentalError } from "@/lib/rentals/service";
import {
  getAgentX402RentalStatus,
  terminateAgentX402Rental,
} from "@/lib/rentals/x402";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { rateLimit: rl, tierHeaders } = await checkAgentTieredRateLimit({
    request,
    namespace: "agent:x402:rental:read",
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

  const { id } = await context.params;

  try {
    const rental = await getAgentX402RentalStatus({
      rentalId: id,
      authorizationHeader: request.headers.get("authorization"),
    });
    return jsonAgent(
      {
        object: "x402_rental_status",
        rental,
      },
      200,
      rl,
      tierHeaders
    );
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
      code: "RENTAL_STATUS_FAILED",
      message: "Unable to inspect rental status.",
      status: 500,
      rateLimit: rl,
    });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { rateLimit: rl, tierHeaders } = await checkAgentTieredRateLimit({
    request,
    namespace: "agent:x402:rental:destroy",
    endpointKind: "calculate",
  });

  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message: "Rate limit exceeded.",
      status: 429,
      rateLimit: rl,
    });
  }

  const { id } = await context.params;

  try {
    const rental = await terminateAgentX402Rental({
      rentalId: id,
      authorizationHeader: request.headers.get("authorization"),
    });
    return jsonAgent(
      {
        object: "x402_rental_terminated",
        rental,
      },
      200,
      rl,
      tierHeaders
    );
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
      code: "RENTAL_TERMINATION_FAILED",
      message: "Unable to terminate rental.",
      status: 500,
      rateLimit: rl,
    });
  }
}
