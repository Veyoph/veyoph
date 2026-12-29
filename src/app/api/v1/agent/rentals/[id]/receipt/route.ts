import { checkAgentTieredRateLimit } from "@/lib/agent-rate-limit";
import { getPublicConfig } from "@/lib/env";
import { jsonAgent, jsonError } from "@/lib/http";
import { issueComputeReceiptForRentalRow } from "@/lib/receipts/service";
import { getOwnedVastRentalRawRow, VastRentalError } from "@/lib/rentals/service";
import { verifyAgentRentalBearerOrThrow } from "@/lib/rentals/x402";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { rateLimit: rl, tierHeaders } = await checkAgentTieredRateLimit({
    request,
    namespace: "agent:x402:rental:receipt",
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
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return jsonError({
      code: "INVALID_ID",
      message: "Invalid rental identifier.",
      status: 400,
      rateLimit: rl,
    });
  }

  try {
    const actor = verifyAgentRentalBearerOrThrow({
      rentalId: id,
      authorizationHeader: request.headers.get("authorization"),
    });
    const row = await getOwnedVastRentalRawRow(actor, id);
    const pubCfg = getPublicConfig();
    const receipt = issueComputeReceiptForRentalRow(row, {
      discloseWallet: false,
      escrowContract: pubCfg.escrowContract || null,
    });

    return jsonAgent(
      {
        object: "x402_compute_receipt",
        receipt,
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
      code: "RECEIPT_ISSUE_FAILED",
      message: "Unable to issue agent cryptographic compute receipt.",
      status: 500,
      rateLimit: rl,
    });
  }
}
