import { z } from "zod";
import { NextResponse } from "next/server";
import {
  AuthError,
  CSRF_COOKIE_NAME,
  resolveExpectedDomainAndOrigin,
  SESSION_COOKIE_NAME,
  verifySiweAndEstablishSession,
} from "@/lib/auth/siwe";
import { getServerConfig } from "@/lib/env";
import {
  jsonError,
  PRIVATE_NO_STORE_HEADERS,
  safeLog,
  verifySameOriginRequest,
} from "@/lib/http";
import { checkRateLimit, extractClientIdentifier } from "@/lib/rate-limit";

const VerifySchema = z.object({
  message: z.string().min(40).max(4000),
  signature: z.string().trim().min(40).max(256),
});

export async function POST(request: Request) {
  const cfg = getServerConfig();
  if (!verifySameOriginRequest(request, cfg.appUrl)) {
    return jsonError({
      code: "FORBIDDEN_ORIGIN",
      message: "Cross-origin authentication rejected.",
      status: 403,
      isPrivate: true,
    });
  }

  const clientId = extractClientIdentifier(request.headers);
  const rl = checkRateLimit({
    namespace: "auth:verify",
    identifier: clientId,
    limit: 15,
    windowMs: 60_000,
  });

  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message: "Too many sign-in attempts. Wait before retrying.",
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
      message: "Malformed JSON request body.",
      status: 400,
      isPrivate: true,
    });
  }

  const parsed = VerifySchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonError({
      code: "VALIDATION_ERROR",
      message: "Valid Solana sign-in message and Ed25519 signature are required.",
      status: 400,
      isPrivate: true,
    });
  }

  const { domain, origin } = resolveExpectedDomainAndOrigin(
    request.headers.get("host"),
    cfg.appUrl
  );

  try {
    const established = await verifySiweAndEstablishSession({
      message: parsed.data.message,
      signature: parsed.data.signature,
      expectedDomain: domain,
      expectedOrigin: origin,
    });

    const isSecure =
      cfg.nodeEnv === "production" &&
      !origin.startsWith("http://localhost") &&
      !origin.startsWith("http://127.0.0.1");
    const response = NextResponse.json(
      {
        authenticated: true,
        walletAddress: established.user.walletAddress,
        chainId: established.user.chainId,
        isAdmin: established.user.isAdmin,
        expiresAt: established.user.expiresAt,
        privacyDefaults: established.user.privacyDefaults,
        csrfToken: established.csrfToken,
      },
      {
        status: 200,
        headers: PRIVATE_NO_STORE_HEADERS,
      }
    );

    response.cookies.set(SESSION_COOKIE_NAME, established.sessionCookieValue, {
      httpOnly: true,
      secure: isSecure,
      sameSite: "lax",
      path: "/",
      expires: established.sessionExpiresAt,
    });

    response.cookies.set(CSRF_COOKIE_NAME, established.csrfToken, {
      httpOnly: false,
      secure: isSecure,
      sameSite: "lax",
      path: "/",
      expires: established.sessionExpiresAt,
    });

    safeLog("siws_login_succeeded", {
      chainId: established.user.chainId,
      isAdmin: established.user.isAdmin,
    });

    return response;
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
      code: "AUTH_INTERNAL_ERROR",
      message: "Unable to complete Sign-In with Solana.",
      status: 500,
      isPrivate: true,
    });
  }
}
