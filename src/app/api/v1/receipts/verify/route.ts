import { checkAgentTieredRateLimit } from "@/lib/agent-rate-limit";
import { getAuthorityPublicKey } from "@/lib/crypto/signing-authority";
import { jsonAgent, jsonError } from "@/lib/http";
import {
  COMPUTE_RECEIPT_SCHEME,
  RECEIPT_LEAF_SLOTS,
  type VeyophComputeReceiptV1,
} from "@/lib/receipts/compute-receipt";
import {
  issueReferenceSampleComputeReceipt,
  verifyReceiptAgainstServerAuthority,
} from "@/lib/receipts/service";

export async function GET(request: Request) {
  const { rateLimit: rl, tierHeaders } = await checkAgentTieredRateLimit({
    request,
    namespace: "agent:receipts:spec",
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

  const url = new URL(request.url);
  const includeSample = url.searchParams.get("sample") !== "0";
  const authority = getAuthorityPublicKey("compute-receipt");

  return jsonAgent(
    {
      object: "compute_receipt_authority_spec",
      scheme: COMPUTE_RECEIPT_SCHEME,
      merkleLeafSlots: RECEIPT_LEAF_SLOTS,
      authority,
      ...(includeSample
        ? { sampleReceipt: issueReferenceSampleComputeReceipt() }
        : {}),
    },
    200,
    rl,
    tierHeaders
  );
}

export async function POST(request: Request) {
  const { rateLimit: rl, tierHeaders } = await checkAgentTieredRateLimit({
    request,
    namespace: "agent:receipts:verify",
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError({
      code: "INVALID_JSON",
      message: "Expected JSON body containing a VeyophComputeReceiptV1 payload.",
      status: 400,
      rateLimit: rl,
    });
  }

  const candidate =
    body && typeof body === "object" && "receipt" in body
      ? ((body as { receipt: unknown }).receipt as VeyophComputeReceiptV1)
      : (body as VeyophComputeReceiptV1);

  const verification = verifyReceiptAgainstServerAuthority(candidate);

  return jsonAgent(
    {
      object: "compute_receipt_verification",
      verification,
    },
    verification.valid ? 200 : 422,
    rl,
    tierHeaders
  );
}
