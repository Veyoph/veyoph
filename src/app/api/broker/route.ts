import { getServerSession } from "@/lib/auth/siwe";
import {
  BrokerQuerySchema,
  evaluateBrokerRecommendation,
} from "@/lib/broker/service";
import { getServerConfig } from "@/lib/env";
import {
  jsonError,
  jsonPrivate,
  safeLog,
  verifySameOriginRequest,
} from "@/lib/http";
import {
  buildRateLimitHeaders,
  checkRateLimit,
  extractClientIdentifier,
} from "@/lib/rate-limit";
import { resolveLiveTokenConfig } from "@/lib/token";
import { getWalletTokenStanding } from "@/lib/token-utility";

export async function POST(request: Request) {
  const cfg = getServerConfig();
  if (!verifySameOriginRequest(request, cfg.appUrl)) {
    return jsonError({
      code: "FORBIDDEN_ORIGIN",
      message: "Cross-origin broker request rejected.",
      status: 403,
      isPrivate: true,
    });
  }

  const session = await getServerSession();
  const standing = session
    ? await getWalletTokenStanding(session.walletAddress)
    : null;
  const brokerLimit = standing ? standing.tier.brokerLimit15m : 6;
  const clientId = session
    ? `user:${session.userId}:${standing?.tier.id ?? "open"}`
    : `anon:${extractClientIdentifier(request.headers)}`;

  const liveToken = resolveLiveTokenConfig();
  /* Public visitors receive 6 / 15m; signed-in accounts scale from 30 up to 300 / 15m */
  const rl = checkRateLimit({
    namespace: session ? "broker:auth" : "broker:public",
    identifier: clientId,
    limit: brokerLimit,
    windowMs: 15 * 60_000,
  });

  if (!rl.allowed) {
    const upgradeHint = liveToken.isLaunched
      ? ` Hold ${liveToken.ticker} on Solana Mainnet to expand throughput.`
      : "";
    return jsonError({
      code: "RATE_LIMITED",
      message: session
        ? `AI Broker ${standing?.tier.label ?? "Authenticated"} quota (${brokerLimit} / 15m) reached.${upgradeHint}`
        : `Public AI Broker preview limit reached. Sign in with your Solana wallet for expanded broker quota.${upgradeHint}`,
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
      message: "Malformed JSON body.",
      status: 400,
      isPrivate: true,
    });
  }

  const parsed = BrokerQuerySchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonError({
      code: "VALIDATION_ERROR",
      message: "Enter a workload description between 4 and 1,200 characters.",
      status: 400,
      isPrivate: true,
      details: parsed.error.flatten().fieldErrors,
    });
  }

  try {
    const recommendation = await evaluateBrokerRecommendation(parsed.data);

    /* Never log raw prompts; in Private Session omit operational telemetry entirely */
    if (!parsed.data.privateSession) {
      safeLog("broker_recommendation_served", {
        synthesisMode: recommendation.synthesisMode,
        matchCount: recommendation.matchingOffers.length,
        authenticated: Boolean(session),
      });
    }

    return jsonPrivate(
      {
        recommendation,
        quotaTier: session ? "authenticated" : "public_preview",
        holderTier: standing?.tier.id ?? null,
        holderTierLabel: standing?.tier.label ?? null,
        quotaLimit: rl.limit,
        quotaRemaining: rl.remaining,
      },
      200,
      buildRateLimitHeaders(rl)
    );
  } catch {
    return jsonError({
      code: "BROKER_EVALUATION_FAILED",
      message: "Unable to evaluate GPU recommendation at this moment.",
      status: 500,
      isPrivate: true,
    });
  }
}
