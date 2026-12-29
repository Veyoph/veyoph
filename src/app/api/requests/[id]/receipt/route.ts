import { AuthError, requireAuthenticatedUser } from "@/lib/auth/siwe";
import { jsonError, jsonPrivate } from "@/lib/http";
import { issueComputeReceiptForDeskRequest } from "@/lib/receipts/service";
import { listOwnedComputeRequests } from "@/lib/requests/service";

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
      message: "Invalid request identifier.",
      status: 400,
      isPrivate: true,
    });
  }

  const url = new URL(request.url);
  const discloseWallet = url.searchParams.get("discloseWallet") === "1";

  try {
    const owned = await listOwnedComputeRequests(user.userId);
    const target = owned.find((r) => r.id === id);
    if (!target) {
      return jsonError({
        code: "NOT_FOUND",
        message: "Compute request not found.",
        status: 404,
        isPrivate: true,
      });
    }

    const receipt = issueComputeReceiptForDeskRequest(target, user.walletAddress, {
      discloseWallet,
      zkPedersenCommitmentHex: target.zkPedersenCommitment,
      zkFloorUsd: target.zkFloorUsd,
    });

    return jsonPrivate({
      object: "compute_receipt",
      receipt,
    });
  } catch {
    return jsonError({
      code: "RECEIPT_ISSUE_FAILED",
      message: "Unable to issue cryptographic procurement receipt.",
      status: 500,
      isPrivate: true,
    });
  }
}
