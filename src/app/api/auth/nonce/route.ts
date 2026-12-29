import { z } from "zod";
import {
  AuthError,
  issueServerNonce,
  resolveExpectedDomainAndOrigin,
} from "@/lib/auth/siwe";
import { getServerConfig } from "@/lib/env";
import { jsonError, jsonPrivate } from "@/lib/http";
import { checkRateLimit, extractClientIdentifier } from "@/lib/rate-limit";
import { isValidSolanaAddress } from "@/lib/solana";

const NonceBodySchema = z
  .object({
    address: z
      .string()
      .trim()
      .refine((v) => isValidSolanaAddress(v), {
        message: "Invalid Base58 Solana public key.",
      })
      .optional(),
  })
  .optional();

async function handleIssueNonce(request: Request, walletAddress?: string) {
  const clientId = extractClientIdentifier(request.headers);
  const rl = checkRateLimit({
    namespace: "auth:nonce",
    identifier: clientId,
    limit: 20,
    windowMs: 60_000,
  });

  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message: "Too many nonce requests. Please wait before retrying.",
      status: 429,
      isPrivate: true,
      rateLimit: rl,
    });
  }

  const cfg = getServerConfig();
  const { domain, origin } = resolveExpectedDomainAndOrigin(
    request.headers.get("host"),
    cfg.appUrl
  );

  try {
    const issued = await issueServerNonce({
      domain,
      origin,
      walletAddress: walletAddress ?? null,
      clientIp: clientId,
    });
    return jsonPrivate(issued, 200);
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
      code: "NONCE_ISSUE_FAILED",
      message: "Unable to issue authentication nonce.",
      status: 500,
      isPrivate: true,
    });
  }
}

export async function GET(request: Request) {
  return handleIssueNonce(request);
}

export async function POST(request: Request) {
  const cfg = getServerConfig();
  let walletAddress: string | undefined;
  try {
    const body = await request.json();
    const parsed = NonceBodySchema.safeParse(body);
    if (parsed.success && parsed.data?.address) {
      walletAddress = parsed.data.address;
    }
  } catch {
    /* Optional JSON body */
  }
  void cfg;
  return handleIssueNonce(request, walletAddress);
}
