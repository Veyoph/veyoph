import { AuthError, getServerSession, requireAuthenticatedUser } from "@/lib/auth/siwe";
import { getServerConfig } from "@/lib/env";
import {
  createGovernanceProposal,
  getGovernanceOverview,
  GovernanceError,
  syncActiveProposalVoterBalances,
} from "@/lib/governance/service";
import { jsonError, jsonPrivate, safeLog, verifySameOriginRequest } from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import { isValidSolanaAddress } from "@/lib/solana";
import { resolveLiveTokenConfig } from "@/lib/token";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!resolveLiveTokenConfig().isLaunched) {
    return jsonError({
      code: "NOT_FOUND",
      message: "Governance is not active yet.",
      status: 404,
      isPrivate: true,
    });
  }

  const session = await getServerSession().catch(() => null);
  const { searchParams } = new URL(request.url);
  const queryWallet = searchParams.get("wallet")?.trim() || null;
  const forceSync = searchParams.get("sync") === "1";

  const viewerWallet =
    session?.walletAddress ||
    (queryWallet && isValidSolanaAddress(queryWallet) ? queryWallet : null);

  if (forceSync) {
    await syncActiveProposalVoterBalances({ force: true }).catch(() => 0);
  }

  const overview = await getGovernanceOverview({
    viewerWallet,
    isAdmin: session?.isAdmin ?? false,
    syncBalances: !forceSync,
  });

  return jsonPrivate(overview, 200);
}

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
      message: "Cross-origin governance proposal submission rejected.",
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
      message: "Sign-In with Solana on Solana Mainnet is required to publish a proposal.",
      status: 401,
      isPrivate: true,
    });
  }

  const rl = checkRateLimit({
    namespace: "governance:propose",
    identifier: user.userId,
    limit: 6,
    windowMs: 60 * 60_000,
  });

  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message: "Proposal creation rate limit reached. Try again later.",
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

  try {
    const result = await createGovernanceProposal(
      {
        userId: user.userId,
        walletAddress: user.walletAddress,
        isAdmin: user.isAdmin,
      },
      rawBody
    );

    safeLog("governance_proposal_created", {
      proposalCode: result.proposal.proposalCode,
      category: result.proposal.category,
    });

    return jsonPrivate({ ok: true, ...result }, 201);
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
      code: "PROPOSAL_FAILED",
      message: "Unable to publish governance proposal.",
      status: 500,
      isPrivate: true,
    });
  }
}
