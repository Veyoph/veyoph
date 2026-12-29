import { AuthError, requireAuthenticatedUser } from "@/lib/auth/siwe";
import { getServerConfig } from "@/lib/env";
import { jsonError, jsonPrivate, safeLog, verifySameOriginRequest } from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  createVastCryptoQuote,
  listUserVastRentalViews,
  VastRentalError,
} from "@/lib/rentals/service";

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
    const rentals = await listUserVastRentalViews(user);
    return jsonPrivate({ rentals });
  } catch {
    return jsonError({
      code: "RENTALS_FETCH_FAILED",
      message: "Unable to load crypto GPU rentals.",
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
      message: "Cross-origin rental quote request rejected.",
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

  const rl = checkRateLimit({
    namespace: "rentals:quote",
    identifier: user.userId,
    limit: 30,
    windowMs: 15 * 60_000,
  });
  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message: "Rental quote rate limit reached. Try again shortly.",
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
    const quote = await createVastCryptoQuote(user, rawBody);
    safeLog("vast_crypto_quote_created", {
      rentalCode: quote.rentalCode,
      gpuModel: quote.gpuModel,
      paymentAsset: quote.paymentAsset,
      totalUsd: quote.totalUsd,
    });
    return jsonPrivate({ rental: quote }, 201);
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
      code: "QUOTE_CREATION_FAILED",
      message: "Unable to create Vast.ai crypto rental quote.",
      status: 500,
      isPrivate: true,
    });
  }
}
