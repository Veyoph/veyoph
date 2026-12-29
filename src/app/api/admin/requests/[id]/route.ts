import { z } from "zod";
import { AuthError, requireAdminUser } from "@/lib/auth/siwe";
import { getRepository } from "@/lib/db/repository";
import { getServerConfig } from "@/lib/env";
import { jsonError, jsonPrivate, verifySameOriginRequest } from "@/lib/http";
import { AdminUpdateStatusSchema } from "@/lib/requests/service";

const IdSchema = z.string().uuid();

export async function PATCH(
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

  const parsed = AdminUpdateStatusSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonError({
      code: "VALIDATION_ERROR",
      message: "Invalid status transition payload.",
      status: 400,
      isPrivate: true,
    });
  }

  const repo = getRepository();
  const res = await repo.adminUpdateRequestStatus({
    requestId: id,
    adminWallet: admin.walletAddress,
    newStatus: parsed.data.status,
    summary: parsed.data.summary,
  });

  if (!res.ok) {
    return jsonError({
      code: res.code || "UPDATE_FAILED",
      message: "Unable to update request status.",
      status: res.code === "NOT_FOUND" ? 404 : 400,
      isPrivate: true,
    });
  }

  return jsonPrivate({ ok: true, status: parsed.data.status });
}
