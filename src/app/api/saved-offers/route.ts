import { z } from "zod";
import { AuthError, requireAuthenticatedUser } from "@/lib/auth/siwe";
import { getRepository } from "@/lib/db/repository";
import { getServerConfig } from "@/lib/env";
import { jsonError, jsonPrivate, verifySameOriginRequest } from "@/lib/http";
import { getMarketData } from "@/lib/providers/market-service";

const SaveOfferSchema = z.object({
  offerId: z.string().min(3).max(160),
});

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
      message: "Sign-In required.",
      status: 401,
      isPrivate: true,
    });
  }

  const repo = getRepository();
  const items = await repo.listSavedOffers(user.userId);
  return jsonPrivate({ items });
}

export async function POST(request: Request) {
  const cfg = getServerConfig();
  if (!verifySameOriginRequest(request, cfg.appUrl)) {
    return jsonError({
      code: "FORBIDDEN_ORIGIN",
      message: "Cross-origin request rejected.",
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
      message: "Sign-In required.",
      status: 401,
      isPrivate: true,
    });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return jsonError({
      code: "INVALID_JSON",
      message: "Invalid JSON body.",
      status: 400,
      isPrivate: true,
    });
  }

  const parsed = SaveOfferSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonError({
      code: "VALIDATION_ERROR",
      message: "Valid offerId is required.",
      status: 400,
      isPrivate: true,
    });
  }

  const market = await getMarketData({}, { allowAutoSync: false });
  const target = market.offers.find((o) => o.id === parsed.data.offerId);
  if (!target) {
    return jsonError({
      code: "OFFER_NOT_FOUND",
      message: "Selected GPU offer was not found in the active market dataset.",
      status: 404,
      isPrivate: true,
    });
  }

  const repo = getRepository();
  await repo.saveOffer(user.userId, target.id, target);
  return jsonPrivate({ ok: true, offerId: target.id }, 201);
}

export async function DELETE(request: Request) {
  const cfg = getServerConfig();
  if (!verifySameOriginRequest(request, cfg.appUrl)) {
    return jsonError({
      code: "FORBIDDEN_ORIGIN",
      message: "Cross-origin request rejected.",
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
      message: "Sign-In required.",
      status: 401,
      isPrivate: true,
    });
  }

  const { searchParams } = new URL(request.url);
  const offerId = searchParams.get("offerId") || "";
  if (!offerId) {
    return jsonError({
      code: "VALIDATION_ERROR",
      message: "offerId query parameter is required.",
      status: 400,
      isPrivate: true,
    });
  }

  const repo = getRepository();
  await repo.removeSavedOffer(user.userId, offerId);
  return jsonPrivate({ ok: true });
}
