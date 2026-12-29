import { z } from "zod";
import { AuthError, requireAuthenticatedUser } from "@/lib/auth/siwe";
import { getServerConfig } from "@/lib/env";
import { jsonError, jsonPrivate, safeLog, verifySameOriginRequest } from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  confirmVastCryptoPaymentAndProvision,
  destroyUserVastRental,
  refreshUserVastRental,
  VastRentalError,
} from "@/lib/rentals/service";

const RentalMutationSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("confirm_payment"),
    txHash: z.string().trim().min(64).max(128),
  }),
  z.object({
    action: z.literal("destroy"),
  }),
]);

export async function GET(
  _request: Request,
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

  try {
    const rental = await refreshUserVastRental(user, id);
    return jsonPrivate({ rental });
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
      code: "RENTAL_REFRESH_FAILED",
      message: "Unable to refresh GPU instance status.",
      status: 500,
      isPrivate: true,
    });
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const cfg = getServerConfig();
  if (!verifySameOriginRequest(request, cfg.appUrl)) {
    return jsonError({
      code: "FORBIDDEN_ORIGIN",
      message: "Cross-origin rental mutation rejected.",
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

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return jsonError({
      code: "INVALID_ID",
      message: "Invalid rental identifier.",
      status: 400,
      isPrivate: true,
    });
  }

  const rl = checkRateLimit({
    namespace: "rentals:mutate",
    identifier: user.userId,
    limit: 20,
    windowMs: 5 * 60_000,
  });
  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message: "Too many rental mutations. Wait briefly and try again.",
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

  const parsed = RentalMutationSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonError({
      code: "VALIDATION_ERROR",
      message: "Invalid rental action payload.",
      status: 400,
      isPrivate: true,
    });
  }

  try {
    if (parsed.data.action === "confirm_payment") {
      const rental = await confirmVastCryptoPaymentAndProvision(user, id, {
        txHash: parsed.data.txHash,
      });
      safeLog("vast_crypto_payment_confirmed", {
        rentalCode: rental.rentalCode,
        status: rental.status,
        paymentAsset: rental.paymentAsset,
      });
      return jsonPrivate({ rental });
    }

    const destroyed = await destroyUserVastRental(user, id);
    safeLog("vast_crypto_rental_destroyed", {
      rentalCode: destroyed.rentalCode,
    });
    return jsonPrivate({ rental: destroyed });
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
      code: "RENTAL_MUTATION_FAILED",
      message: "Failed to process Vast.ai rental action.",
      status: 500,
      isPrivate: true,
    });
  }
}
