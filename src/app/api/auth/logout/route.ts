import { NextResponse } from "next/server";
import {
  CSRF_COOKIE_NAME,
  revokeCurrentSession,
  SESSION_COOKIE_NAME,
} from "@/lib/auth/siwe";
import { getServerConfig } from "@/lib/env";
import {
  jsonError,
  PRIVATE_NO_STORE_HEADERS,
  verifySameOriginRequest,
} from "@/lib/http";

export async function POST(request: Request) {
  const cfg = getServerConfig();
  if (!verifySameOriginRequest(request, cfg.appUrl)) {
    return jsonError({
      code: "FORBIDDEN_ORIGIN",
      message: "Cross-origin sign-out rejected.",
      status: 403,
      isPrivate: true,
    });
  }

  await revokeCurrentSession();

  const response = NextResponse.json(
    { ok: true, authenticated: false },
    { status: 200, headers: PRIVATE_NO_STORE_HEADERS }
  );

  const hostHeader = request.headers.get("host") || "";
  const isSecure =
    cfg.nodeEnv === "production" &&
    !hostHeader.startsWith("localhost") &&
    !hostHeader.startsWith("127.0.0.1");

  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: isSecure,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });

  response.cookies.set(CSRF_COOKIE_NAME, "", {
    httpOnly: false,
    secure: isSecure,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });

  return response;
}
