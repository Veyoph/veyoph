import { z } from "zod";
import { AuthError, requireAuthenticatedUser } from "@/lib/auth/siwe";
import { getServerConfig } from "@/lib/env";
import {
  jsonError,
  jsonPrivate,
  safeLog,
  verifySameOriginRequest,
} from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  confirmVastRentalExtensionPayment,
  createVastRentalExtensionQuote,
  VastRentalError,
} from "@/lib/rentals/service";

const RentalExtensionMutationSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("quote"),
    addedHours: z.number().int().min(1).max(168).default(2),
    paymentAsset: z.enum(["USDC", "SOL", "SPL", "NVDA"]).default("USDC"),
  }),
  z.object({
    action: z.literal("confirm_payment"),
    extensionId: z.string().uuid(),
    txHash: z.string().trim().min(64).max(128),
  }),
]);

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const cfg = getServerConfig();
  if (!verifySameOriginRequest(request, cfg.appUrl)) {
    return jsonError({
      code: "FORBIDDEN_ORIGIN",
      message: "Cross-origin rental extension rejected.",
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
    namespace: "rentals:extend",
    identifier: user.userId,
    limit: 24,
    windowMs: 5 * 60_000,
  });
  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message: "Too many lease extension requests. Wait briefly and try again.",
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

  const parsed = RentalExtensionMutationSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonError({
      code: "VALIDATION_ERROR",
      message:
        parsed.error.issues[0]?.message ||
        "Invalid lease extension action payload.",
      status: 400,
      isPrivate: true,
    });
  }

  try {
    if (parsed.data.action === "quote") {
      const quote = await createVastRentalExtensionQuote(user, id, {
        addedHours: parsed.data.addedHours,
        paymentAsset: parsed.data.paymentAsset,
      });
      safeLog("vast_rental_extension_quoted", {
        rentalCode: quote.rentalCode,
        extensionCode: quote.extensionCode,
        addedHours: quote.addedHours,
        paymentAsset: quote.paymentAsset,
      });
      return jsonPrivate({ quote });
    }

    const applied = await confirmVastRentalExtensionPayment(user, id, {
      extensionId: parsed.data.extensionId,
      txHash: parsed.data.txHash,
    });
    safeLog("vast_rental_extension_applied", {
      rentalCode: applied.rental.rentalCode,
      extensionCode: applied.extension.extensionCode,
      addedHours: applied.extension.addedHours,
      paymentAsset: applied.extension.paymentAsset,
    });
    return jsonPrivate(applied);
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
      code: "RENTAL_EXTENSION_FAILED",
      message: "Failed to process GPU lease extension.",
      status: 500,
      isPrivate: true,
    });
  }
}
