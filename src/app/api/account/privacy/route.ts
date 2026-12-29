import { z } from "zod";
import { AuthError, requireAuthenticatedUser } from "@/lib/auth/siwe";
import { getRepository } from "@/lib/db/repository";
import { getServerConfig } from "@/lib/env";
import { jsonError, jsonPrivate, verifySameOriginRequest } from "@/lib/http";

const PrivacySchema = z.object({
  hideMaxBudget: z.boolean(),
  shareMinimumSpecsOnly: z.boolean(),
});

export async function PATCH(request: Request) {
  const cfg = getServerConfig();
  if (!verifySameOriginRequest(request, cfg.appUrl)) {
    return jsonError({
      code: "FORBIDDEN_ORIGIN",
      message: "Cross-origin privacy update rejected.",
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
      message: "Malformed JSON body.",
      status: 400,
      isPrivate: true,
    });
  }

  const parsed = PrivacySchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonError({
      code: "VALIDATION_ERROR",
      message: "Invalid privacy preference fields.",
      status: 400,
      isPrivate: true,
    });
  }

  const repo = getRepository();
  const updated = await repo.updateUserPrivacy({
    userId: user.userId,
    hideBudget: parsed.data.hideMaxBudget,
    shareMinSpecs: parsed.data.shareMinimumSpecsOnly,
  });

  return jsonPrivate({
    ok: true,
    privacyDefaults: {
      hideMaxBudget: updated.privacy_hide_budget,
      shareMinimumSpecsOnly: updated.privacy_share_min_specs,
    },
  });
}
