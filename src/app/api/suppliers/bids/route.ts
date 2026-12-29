import { AuthError, requireAuthenticatedUser } from "@/lib/auth/siwe";
import { getServerConfig } from "@/lib/env";
import { jsonError, jsonPrivate, safeLog, verifySameOriginRequest } from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  submitVerifiedSupplierSealedBid,
  SupplierPortalError,
} from "@/lib/suppliers/service";

export async function POST(request: Request) {
  const cfg = getServerConfig();
  if (!verifySameOriginRequest(request, cfg.appUrl)) {
    return jsonError({
      code: "FORBIDDEN_ORIGIN",
      message: "Cross-origin sealed bid submission rejected.",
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
      message: "Sign-In with Solana required to submit a sealed hardware bid.",
      status: 401,
      isPrivate: true,
    });
  }

  const rl = checkRateLimit({
    namespace: "suppliers:bid",
    identifier: user.userId,
    limit: 40,
    windowMs: 15 * 60_000,
  });
  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message: "Sealed bid submission rate limit reached. Try again shortly.",
      status: 429,
      isPrivate: true,
      rateLimit: rl,
    });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return jsonError({
      code: "INVALID_JSON",
      message: "Malformed JSON payload.",
      status: 400,
      isPrivate: true,
    });
  }

  try {
    const result = await submitVerifiedSupplierSealedBid(user, rawBody);
    safeLog("supplier_sealed_bid_submitted", {
      bidCode: result.bidCode,
      walletSigned: result.walletSigned,
    });
    return jsonPrivate({ ok: true, bid: result }, 201);
  } catch (err) {
    if (err instanceof SupplierPortalError) {
      return jsonError({
        code: err.code,
        message: err.message,
        status: err.statusCode,
        isPrivate: true,
      });
    }
    return jsonError({
      code: "SEALED_BID_FAILED",
      message: "Unable to submit sealed bid.",
      status: 500,
      isPrivate: true,
    });
  }
}
