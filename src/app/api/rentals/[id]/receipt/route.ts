import { AuthError, requireAuthenticatedUser } from "@/lib/auth/siwe";
import { getPublicConfig } from "@/lib/env";
import { jsonError, jsonPrivate } from "@/lib/http";
import { issueComputeReceiptForRentalRow } from "@/lib/receipts/service";
import { getOwnedVastRentalRawRow, VastRentalError } from "@/lib/rentals/service";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  let user;
  try {
    user = await requireAuthenticatedUser();
  } catch (err) {
    if (err instanceof AuthError) {
      return jsonError({
        code: err.code,
        message: err.message,
        status: err.status,
        isPrivate: true,
      });
    }
    return jsonError({
      code: "UNAUTHENTICATED",
      message: "Sign-In with Solana required.",
      status: 401,
      isPrivate: true,
    });
  }

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return jsonError({
      code: "INVALID_ID",
      message: "Invalid rental identifier.",
      status: 400,
      isPrivate: true,
    });
  }

  const url = new URL(request.url);
  const discloseWallet = url.searchParams.get("discloseWallet") === "1";

  try {
    const row = await getOwnedVastRentalRawRow(user, id);
    const pubCfg = getPublicConfig();
    const receipt = issueComputeReceiptForRentalRow(row, {
      discloseWallet,
      escrowContract: pubCfg.escrowContract || null,
    });
    return jsonPrivate({
      object: "compute_receipt",
      receipt,
    });
  } catch (err) {
    if (err instanceof VastRentalError) {
      return jsonError({
        code: err.code,
        message: err.message,
        status: err.statusCode,
        isPrivate: true,
      });
    }
    return jsonError({
      code: "RECEIPT_ISSUE_FAILED",
      message: "Unable to issue cryptographic compute receipt.",
      status: 500,
      isPrivate: true,
    });
  }
}
