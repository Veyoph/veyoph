import { z } from "zod";
import { AuthError, requireAdminUser } from "@/lib/auth/siwe";
import { getServerConfig } from "@/lib/env";
import { jsonError, jsonPrivate, verifySameOriginRequest } from "@/lib/http";
import {
  AdminAttachOfferSchema,
  adminAttachVerifiedOffer,
} from "@/lib/requests/service";

const IdSchema = z.string().uuid();

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const cfg = getServerConfig();
  if (!verifySameOriginRequest(request, cfg.appUrl)) {
    return jsonError({
      code: "FORBIDDEN_ORIGIN",
      message: "Cross-origin admin action rejected.",
      status: 403,
      isPrivate: true,
    });
  }

  let admin;
  try {
    admin = await requireAdminUser({ request, requireCsrf: true });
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
      code: "FORBIDDEN",
      message: "Administrator authorization required.",
      status: 403,
      isPrivate: true,
    });
  }

  const { id } = await context.params;
  if (!IdSchema.safeParse(id).success) {
    return jsonError({
      code: "INVALID_ID",
      message: "Invalid request UUID.",
      status: 400,
      isPrivate: true,
    });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return jsonError({
      code: "INVALID_JSON",
      message: "Malformed JSON body.",
      status: 400,
      isPrivate: true,
    });
  }

  const parsed = AdminAttachOfferSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonError({
      code: "VALIDATION_ERROR",
      message: "Verify all offer fields and ensure a valid HTTPS source URL.",
      status: 400,
      isPrivate: true,
      details: parsed.error.flatten().fieldErrors,
    });
  }

  const attached = await adminAttachVerifiedOffer({
    requestId: id,
    adminWallet: admin.walletAddress,
    input: parsed.data,
  });

  if (!attached.ok) {
    return jsonError({
      code: attached.code || "ATTACH_FAILED",
      message: "Unable to attach verified offer.",
      status: attached.code === "NOT_FOUND" ? 404 : 400,
      isPrivate: true,
    });
  }

  return jsonPrivate({ ok: true }, 201);
}
