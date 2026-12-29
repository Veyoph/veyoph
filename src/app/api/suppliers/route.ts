import { AuthError, getServerSession, requireAuthenticatedUser } from "@/lib/auth/siwe";
import { getServerConfig } from "@/lib/env";
import { jsonError, jsonPrivate, safeLog, verifySameOriginRequest } from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  getSupplierPortalOverview,
  registerOrUpdateSupplierProfile,
  SupplierPortalError,
} from "@/lib/suppliers/service";

export async function GET() {
  try {
    const optionalUser = await getServerSession().catch(() => null);
    const overview = await getSupplierPortalOverview(optionalUser);
    return jsonPrivate({ ok: true, ...overview });
  } catch {
    return jsonError({
      code: "SUPPLIER_PORTAL_LOAD_FAILED",
      message: "Unable to load anonymized RFQ feed.",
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
      message: "Cross-origin supplier profile update rejected.",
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
      message: "Sign-In with Solana required to register a supplier profile.",
      status: 401,
      isPrivate: true,
    });
  }

  const rl = checkRateLimit({
    namespace: "suppliers:profile",
    identifier: user.userId,
    limit: 20,
    windowMs: 15 * 60_000,
  });
  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message: "Supplier profile update limit reached. Try again shortly.",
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
    const profile = await registerOrUpdateSupplierProfile(user, rawBody);
    safeLog("supplier_profile_upserted", {
      supplierSlug: profile.supplierSlug,
      orgType: profile.organizationType,
      tier: profile.verifiedSplTier,
    });
    return jsonPrivate({ ok: true, profile }, 201);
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
      code: "SUPPLIER_PROFILE_FAILED",
      message: "Unable to save supplier profile.",
      status: 500,
      isPrivate: true,
    });
  }
}
