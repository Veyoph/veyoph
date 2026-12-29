import { AuthError, requireAuthenticatedUser } from "@/lib/auth/siwe";
import { getServerConfig } from "@/lib/env";
import { jsonError, jsonPrivate, safeLog, verifySameOriginRequest } from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  CreateComputeRequestSchema,
  createPrivateComputeRequest,
  InvalidZkSolvabilityProofError,
  listOwnedComputeRequests,
} from "@/lib/requests/service";
import { getWalletTokenStanding } from "@/lib/token-utility";

export async function GET() {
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

  try {
    const requests = await listOwnedComputeRequests(user.userId);
    return jsonPrivate({ requests });
  } catch {
    return jsonError({
      code: "REQUEST_FETCH_FAILED",
      message: "Unable to load private compute requests.",
      status: 500,
      isPrivate: true,
    });
  }
}

export async function POST(request: Request) {
  const cfg = getServerConfig();
  if (!verifySameOriginRequest(request, cfg.appUrl)) {
    return jsonError({
      code: "FORBIDDEN_ORIGIN",
      message: "Cross-origin submission rejected.",
      status: 403,
      isPrivate: true,
    });
  }

  let user;
  try {
    user = await requireAuthenticatedUser({ request, requireCsrf: true });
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

  const standing = await getWalletTokenStanding(user.walletAddress);
  const tierRequestLimit =
    standing.tier.id === "institutional"
      ? 60
      : standing.tier.id === "priority"
        ? 40
        : standing.tier.id === "verified"
          ? 20
          : 10;

  const rl = checkRateLimit({
    namespace: "requests:create",
    identifier: user.userId,
    limit: tierRequestLimit,
    windowMs: 15 * 60_000,
  });

  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message: "Private request submission limit reached. Try again shortly.",
      status: 429,
      isPrivate: true,
      rateLimit: rl,
    });
  }

  if (!cfg.capabilities.encryptionConfigured) {
    return jsonError({
      code: "ENCRYPTION_UNCONFIGURED",
      message: "FIELD_ENCRYPTION_KEY is not configured on the server.",
      status: 503,
      isPrivate: true,
    });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return jsonError({
      code: "INVALID_JSON",
      message: "Malformed JSON request payload.",
      status: 400,
      isPrivate: true,
    });
  }

  const parsed = CreateComputeRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonError({
      code: "VALIDATION_ERROR",
      message: "Please verify all required compute request fields.",
      status: 400,
      isPrivate: true,
      details: parsed.error.flatten().fieldErrors,
    });
  }

  try {
    const created = await createPrivateComputeRequest(user.userId, parsed.data, {
      walletAddress: user.walletAddress,
    });
    safeLog("private_request_created", {
      requestCode: created.requestCode,
      gpuCount: created.gpuCount,
      holderTier: created.holderTier,
      settlementAsset: created.settlementAsset,
    });
    return jsonPrivate({ request: created }, 201);
  } catch (err) {
    if (err instanceof InvalidZkSolvabilityProofError) {
      return jsonError({
        code: err.code,
        message: err.message,
        status: 400,
        isPrivate: true,
      });
    }
    return jsonError({
      code: "CREATE_REQUEST_FAILED",
      message: "Failed to persist encrypted compute request.",
      status: 500,
      isPrivate: true,
    });
  }
}
