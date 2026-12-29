import { z } from "zod";
import { AuthError, requireAuthenticatedUser } from "@/lib/auth/siwe";
import { getRepository } from "@/lib/db/repository";
import { getServerConfig } from "@/lib/env";
import { jsonError, jsonPrivate, verifySameOriginRequest } from "@/lib/http";
import { UserMutateRequestSchema } from "@/lib/requests/service";

const IdParamSchema = z.string().uuid();

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const cfg = getServerConfig();
  if (!verifySameOriginRequest(request, cfg.appUrl)) {
    return jsonError({
      code: "FORBIDDEN_ORIGIN",
      message: "Cross-origin mutation rejected.",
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

  const { id } = await context.params;
  if (!IdParamSchema.safeParse(id).success) {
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

  const parsed = UserMutateRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonError({
      code: "VALIDATION_ERROR",
      message: "Invalid mutation parameters.",
      status: 400,
      isPrivate: true,
    });
  }

  const repo = getRepository();
  let result = await repo.mutateUserRequest({
    userId: user.userId,
    requestId: id,
    action: parsed.data.action,
    offerId: parsed.data.offerId,
  });

  if (!result.ok && parsed.data.action === "delete" && result.code === "DELETE_NOT_ELIGIBLE") {
    const cancelled = await repo.mutateUserRequest({
      userId: user.userId,
      requestId: id,
      action: "cancel",
    });
    if (cancelled.ok) {
      result = await repo.mutateUserRequest({
        userId: user.userId,
        requestId: id,
        action: "delete",
      });
    }
  }

  if (!result.ok) {
    const statusMap: Record<string, number> = {
      NOT_FOUND: 404,
      FORBIDDEN: 403,
      INVALID_STATE: 409,
      DELETE_NOT_ELIGIBLE: 409,
      OFFER_REQUIRED: 400,
      OFFER_NOT_FOUND: 404,
    };
    return jsonError({
      code: result.code || "MUTATION_REJECTED",
      message:
        result.code === "FORBIDDEN"
          ? "You are not authorized to modify this request."
          : result.code === "DELETE_NOT_ELIGIBLE"
            ? "Requests with active quotes must be cancelled or closed before deletion."
            : "Unable to apply requested action.",
      status: statusMap[result.code || ""] ?? 400,
      isPrivate: true,
    });
  }

  return jsonPrivate(result);
}
