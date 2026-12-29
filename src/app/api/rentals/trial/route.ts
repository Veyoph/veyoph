import { AuthError, requireAuthenticatedUser } from "@/lib/auth/siwe";
import { getServerConfig } from "@/lib/env";
import { jsonError, jsonPrivate, safeLog, verifySameOriginRequest } from "@/lib/http";
import { checkRateLimit, extractClientIdentifier } from "@/lib/rate-limit";
import {
  claimAndProvisionFreeVastRental,
  VastRentalError,
} from "@/lib/rentals/service";

export async function POST(request: Request) {
  const cfg = getServerConfig();
  if (!verifySameOriginRequest(request, cfg.appUrl)) {
    return jsonError({
      code: "FORBIDDEN_ORIGIN",
      message: "Cross-origin free GPU trial request rejected.",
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
      message: "Gasless Sign-In with Solana on Solana Mainnet is required.",
      status: 401,
      isPrivate: true,
    });
  }

  const clientIp = extractClientIdentifier(request.headers);

  /* Strict 3 requests / 15 minutes rate limit per authenticated user AND per client IP */
  const userRl = checkRateLimit({
    namespace: "rentals:trial:user",
    identifier: user.userId,
    limit: 3,
    windowMs: 15 * 60_000,
  });
  if (!userRl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message: "Free GPU Trial rate limit reached (max 3 attempts per 15 minutes).",
      status: 429,
      isPrivate: true,
      rateLimit: userRl,
    });
  }

  const ipRl = checkRateLimit({
    namespace: "rentals:trial:ip",
    identifier: clientIp,
    limit: 3,
    windowMs: 15 * 60_000,
  });
  if (!ipRl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message: "Free GPU Trial IP rate limit reached (max 3 attempts per 15 minutes).",
      status: 429,
      isPrivate: true,
      rateLimit: ipRl,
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
    const rental = await claimAndProvisionFreeVastRental(user, rawBody, clientIp);
    safeLog("free_gpu_trial_provisioned", {
      rentalCode: rental.rentalCode,
      provider: rental.provider,
      gpuModel: rental.gpuModel,
      hourlyPriceUsd: rental.hourlyPriceUsd,
    });
    return jsonPrivate({ ok: true, rental }, 201);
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
      code: "TRIAL_PROVISIONING_FAILED",
      message: "Unable to provision Free 1-Hour GPU Trial instance.",
      status: 500,
      isPrivate: true,
    });
  }
}
