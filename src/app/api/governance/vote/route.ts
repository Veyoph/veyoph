import { AuthError, requireAuthenticatedUser } from "@/lib/auth/siwe";
import { getServerConfig } from "@/lib/env";
import { castGovernanceVote, GovernanceError } from "@/lib/governance/service";
import { jsonError, jsonPrivate, safeLog, verifySameOriginRequest } from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import { resolveLiveTokenConfig } from "@/lib/token";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!resolveLiveTokenConfig().isLaunched) {
    return jsonError({
      code: "NOT_FOUND",
      message: "Governance is not active yet.",
      status: 404,
      isPrivate: true,
    });
  }

  const cfg = getServerConfig();
  if (!verifySameOriginRequest(request, cfg.appUrl)) {
    return jsonError({
      code: "FORBIDDEN_ORIGIN",
      message: "Cross-origin governance vote rejected.",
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
      message: "Sign-In with Solana on Solana Mainnet is required to vote.",
      status: 401,
      isPrivate: true,
    });
  }

  const rl = checkRateLimit({
    namespace: "governance:vote",
    identifier: user.userId,
    limit: 30,
    windowMs: 15 * 60_000,
  });

  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message: "Vote submission rate limit reached. Try again shortly.",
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
      message: "Malformed JSON ballot payload.",
      status: 400,
      isPrivate: true,
    });
  }

  try {
    const result = await castGovernanceVote(
      {
        userId: user.userId,
        walletAddress: user.walletAddress,
        isAdmin: user.isAdmin,
      },
      rawBody
    );

    safeLog("governance_vote_cast", {
      proposalId: result.vote.proposalId,
      optionId: result.vote.optionId,
      walletSigned: result.vote.walletSigned,
      holderTier: result.vote.holderTier,
    });

    return jsonPrivate({ ok: true, ...result }, 200);
  } catch (err) {
    if (err instanceof GovernanceError) {
      return jsonError({
        code: err.code,
        message: err.message,
        status: err.statusCode,
        isPrivate: true,
      });
    }
    return jsonError({
      code: "VOTE_FAILED",
      message: "Unable to record governance ballot.",
      status: 500,
      isPrivate: true,
    });
  }
}
