import { NextResponse } from "next/server";
import { buildRateLimitHeaders, type RateLimitResult } from "@/lib/rate-limit";

export const PRIVATE_NO_STORE_HEADERS: Record<string, string> = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
  Pragma: "no-cache",
  Vary: "Cookie",
};

export const PUBLIC_AGENT_HEADERS: Record<string, string> = {
  "Cache-Control": "public, max-age=30, stale-while-revalidate=60",
  "X-Content-Type-Options": "nosniff",
};

export function jsonPrivate<T>(
  payload: T,
  status = 200,
  extraHeaders?: Record<string, string>
): NextResponse {
  return NextResponse.json(payload, {
    status,
    headers: {
      ...PRIVATE_NO_STORE_HEADERS,
      ...extraHeaders,
    },
  });
}

export function jsonAgent<T>(
  payload: T,
  status = 200,
  rateLimit?: RateLimitResult,
  extraHeaders?: Record<string, string>
): NextResponse {
  return NextResponse.json(payload, {
    status,
    headers: {
      ...PUBLIC_AGENT_HEADERS,
      ...(rateLimit ? buildRateLimitHeaders(rateLimit) : {}),
      ...extraHeaders,
    },
  });
}

export function jsonError(options: {
  code: string;
  message: string;
  status: number;
  isPrivate?: boolean;
  rateLimit?: RateLimitResult;
  details?: unknown;
}): NextResponse {
  const baseHeaders = options.isPrivate
    ? PRIVATE_NO_STORE_HEADERS
    : PUBLIC_AGENT_HEADERS;

  return NextResponse.json(
    {
      error: {
        code: options.code,
        message: options.message,
        ...(options.details !== undefined ? { details: options.details } : {}),
      },
    },
    {
      status: options.status,
      headers: {
        ...baseHeaders,
        ...(options.rateLimit ? buildRateLimitHeaders(options.rateLimit) : {}),
      },
    }
  );
}

export function verifySameOriginRequest(request: Request, configuredAppUrl: string): boolean {
  const origin = request.headers.get("origin");
  if (!origin) {
    /* Non-browser or same-origin navigation without Origin header; rely on SameSite=Lax + CSRF header */
    return true;
  }
  try {
    const reqOrigin = new URL(origin).origin;
    const targetHost = request.headers.get("host");
    const appOrigin = new URL(configuredAppUrl).origin;
    if (reqOrigin === appOrigin) return true;
    if (targetHost && (reqOrigin === `http://${targetHost}` || reqOrigin === `https://${targetHost}`)) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Redacts sensitive fields before safe server logging so raw prompts, signatures,
 * keys, cookies, or budgets never enter application logs.
 */
export function safeLog(
  event: string,
  metadata: Record<string, string | number | boolean | null | undefined> = {}
): void {
  if (process.env.NODE_ENV === "test") return;
  const safeMeta: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(metadata)) {
    const lower = k.toLowerCase();
    if (
      lower.includes("prompt") ||
      lower.includes("signature") ||
      lower.includes("secret") ||
      lower.includes("token") ||
      lower.includes("budget") ||
      lower.includes("cookie") ||
      lower.includes("key")
    ) {
      continue;
    }
    safeMeta[k] = v ?? null;
  }
  console.info(JSON.stringify({ ts: new Date().toISOString(), service: "veyoph", event, ...safeMeta }));
}
