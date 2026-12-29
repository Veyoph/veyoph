import { timingSafeEqual } from "node:crypto";
import { getServerConfig } from "@/lib/env";
import { requireAdminUser } from "@/lib/auth/siwe";
import { checkRateLimit, extractClientIdentifier } from "@/lib/rate-limit";
import { jsonError, jsonPrivate, verifySameOriginRequest } from "@/lib/http";
import { synchronizeMarketProviders } from "@/lib/providers/market-service";
import { terminateExpiredVastRentals } from "@/lib/rentals/service";

function verifyBearerCronSecret(authHeader: string | null, expected: string): boolean {
  if (!authHeader || !expected || expected.length < 16) return false;
  if (!authHeader.startsWith("Bearer ")) return false;
  const provided = authHeader.slice(7).trim();
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const cfg = getServerConfig();
  const authHeader = request.headers.get("authorization");
  const isCronAuthorized = verifyBearerCronSecret(authHeader, cfg.cronSyncSecret);

  if (!isCronAuthorized) {
    if (!verifySameOriginRequest(request, cfg.appUrl)) {
      return jsonError({
        code: "FORBIDDEN_ORIGIN",
        message: "Cross-origin market sync rejected.",
        status: 403,
        isPrivate: true,
      });
    }

    try {
      await requireAdminUser({ request, requireCsrf: true });
    } catch {
      return jsonError({
        code: "FORBIDDEN",
        message: "Administrator session or valid CRON_SYNC_SECRET required.",
        status: 403,
        isPrivate: true,
      });
    }
  }

  const clientId = extractClientIdentifier(request.headers);
  const rl = checkRateLimit({
    namespace: "market:sync",
    identifier: clientId,
    limit: 6,
    windowMs: 60_000,
  });

  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message: "Market refresh rate limit reached. Wait before triggering another sync.",
      status: 429,
      isPrivate: true,
      rateLimit: rl,
    });
  }

  const [result, leaseCleanup] = await Promise.all([
    synchronizeMarketProviders({ force: true }),
    terminateExpiredVastRentals().catch(() => ({ checked: 0, terminated: 0 })),
  ]);
  return jsonPrivate({
    ok: true,
    syncedAt: new Date().toISOString(),
    leaseCleanup,
    ...result,
  });
}
