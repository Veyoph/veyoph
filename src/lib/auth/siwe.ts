import { cookies } from "next/headers";
import { SUPPORTED_SIWS_CHAIN_IDS } from "@/lib/chains";
import {
  generateOpaqueToken,
  sha256Hex,
  signCookiePayload,
  verifyCookiePayload,
} from "@/lib/crypto";
import { verifySolanaMessageSignature } from "@/lib/crypto/solana-ed25519";
import { getRepository } from "@/lib/db/repository";
import { getServerConfig } from "@/lib/env";
import {
  generateSolanaNonce,
  isValidSolanaAddress,
  parseSiwsMessage,
  SOLANA_MAINNET_CHAIN_ID,
} from "@/lib/solana";

export const SESSION_COOKIE_NAME = "veyoph_session";
export const CSRF_COOKIE_NAME = "veyoph_csrf";
export const NONCE_TTL_MS = 10 * 60 * 1000;
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface AuthenticatedContext {
  sessionId: string;
  userId: string;
  walletAddress: string;
  chainId: number;
  isAdmin: boolean;
  csrfTokenHash: string;
  expiresAt: string;
  privacyDefaults: {
    hideMaxBudget: boolean;
    shareMinimumSpecsOnly: boolean;
  };
}

export class AuthError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 401) {
    super(message);
    this.name = "AuthError";
    this.code = code;
    this.status = status;
  }
}

export function resolveExpectedDomainAndOrigin(
  requestHostHeader: string | null,
  configuredAppUrl: string
): { domain: string; origin: string } {
  if (requestHostHeader) {
    const cleanHost = requestHostHeader.trim();
    const isLocal =
      cleanHost.startsWith("localhost") || cleanHost.startsWith("127.0.0.1");
    const proto = isLocal ? "http" : "https";
    return {
      domain: cleanHost,
      origin: `${proto}://${cleanHost}`,
    };
  }

  const parsed = new URL(configuredAppUrl);
  return {
    domain: parsed.host,
    origin: parsed.origin,
  };
}

export async function issueServerNonce(options: {
  domain: string;
  origin: string;
  walletAddress?: string | null;
  clientIp?: string | null;
}): Promise<{
  nonce: string;
  domain: string;
  uri: string;
  issuedAt: string;
  expiresAt: string;
}> {
  const cfg = getServerConfig();
  if (!cfg.capabilities.authConfigured) {
    throw new AuthError(
      "AUTH_UNCONFIGURED",
      "Authentication service is not configured. Configure Supabase and SESSION_SIGNING_SECRET.",
      503
    );
  }

  const repo = getRepository();
  const nonce = generateSolanaNonce();
  const now = Date.now();
  const issuedAt = new Date(now).toISOString();
  const expiresAt = new Date(now + NONCE_TTL_MS).toISOString();
  const ipHash = options.clientIp
    ? sha256Hex(`veyoph-ip:${options.clientIp}`)
    : null;

  await repo.issueNonce({
    nonce,
    domain: options.domain,
    uri: options.origin,
    walletAddress: options.walletAddress ? options.walletAddress.trim() : null,
    expiresAtIso: expiresAt,
    ipHash,
  });

  return {
    nonce,
    domain: options.domain,
    uri: options.origin,
    issuedAt,
    expiresAt,
  };
}

export async function verifySiweAndEstablishSession(options: {
  message: string;
  signature: string;
  expectedDomain: string;
  expectedOrigin: string;
}): Promise<{
  sessionCookieValue: string;
  csrfToken: string;
  sessionExpiresAt: Date;
  user: AuthenticatedContext;
}> {
  const cfg = getServerConfig();
  if (!cfg.capabilities.authConfigured) {
    throw new AuthError(
      "AUTH_UNCONFIGURED",
      "Server authentication is not configured.",
      503
    );
  }

  if (!options.signature || options.signature.trim().length < 64) {
    throw new AuthError(
      "INVALID_SIGNATURE_FORMAT",
      "Malformed Ed25519 Solana signature.",
      400
    );
  }

  let parsedMessage: ReturnType<typeof parseSiwsMessage>;
  try {
    parsedMessage = parseSiwsMessage(options.message);
  } catch {
    throw new AuthError(
      "INVALID_SIWS_MESSAGE",
      "Unable to parse Sign-In With Solana message.",
      400
    );
  }

  if (
    !parsedMessage.address ||
    !parsedMessage.nonce ||
    !parsedMessage.domain ||
    !parsedMessage.uri
  ) {
    throw new AuthError(
      "INCOMPLETE_SIWS_MESSAGE",
      "SIWS message is missing required Solana sign-in fields.",
      400
    );
  }

  if (!isValidSolanaAddress(parsedMessage.address)) {
    throw new AuthError(
      "INVALID_SOLANA_ADDRESS",
      "SIWS message address is not a valid 32-byte Base58 Solana public key.",
      400
    );
  }

  const chainId = parsedMessage.chainId ?? SOLANA_MAINNET_CHAIN_ID;
  if (!SUPPORTED_SIWS_CHAIN_IDS.has(chainId)) {
    throw new AuthError(
      "UNSUPPORTED_CHAIN",
      `Unsupported chain ID ${chainId}. Connect a Solana Mainnet wallet.`,
      400
    );
  }

  if (parsedMessage.domain !== options.expectedDomain) {
    throw new AuthError(
      "DOMAIN_MISMATCH",
      "SIWS domain does not match application host.",
      401
    );
  }

  if (parsedMessage.expirationTime) {
    const expMs = Date.parse(parsedMessage.expirationTime);
    if (!Number.isFinite(expMs) || expMs <= Date.now()) {
      throw new AuthError("MESSAGE_EXPIRED", "SIWS message has expired.", 401);
    }
  }

  let messageOrigin: string;
  try {
    messageOrigin = new URL(parsedMessage.uri).origin;
  } catch {
    throw new AuthError("INVALID_SIWS_URI", "Invalid URI in SIWS message.", 400);
  }

  if (messageOrigin !== options.expectedOrigin) {
    throw new AuthError(
      "URI_MISMATCH",
      "SIWS URI origin does not match server origin.",
      401
    );
  }

  const sigValid = verifySolanaMessageSignature({
    address: parsedMessage.address,
    message: options.message,
    signature: options.signature,
  });

  if (!sigValid) {
    throw new AuthError(
      "INVALID_SIGNATURE",
      "Ed25519 Solana signature verification failed.",
      401
    );
  }

  const rawSessionToken = generateOpaqueToken(32);
  const csrfToken = generateOpaqueToken(24);
  const tokenHash = sha256Hex(rawSessionToken);
  const csrfTokenHash = sha256Hex(csrfToken);
  const sessionExpiresAt = new Date(Date.now() + SESSION_TTL_MS);

  const repo = getRepository();
  const txResult = await repo.consumeNonceAndCreateSession({
    nonce: parsedMessage.nonce,
    domain: options.expectedDomain,
    uri: options.expectedOrigin,
    walletAddress: parsedMessage.address.trim(),
    chainId,
    tokenHash,
    csrfTokenHash,
    sessionExpiresAtIso: sessionExpiresAt.toISOString(),
  });

  if (!txResult.ok || !txResult.user_id || !txResult.session_id || !txResult.wallet_address) {
    const code = txResult.code || "NONCE_INVALID";
    if (code === "NONCE_EXPIRED") {
      throw new AuthError(
        "NONCE_EXPIRED",
        "Authentication nonce has expired. Request a new nonce.",
        401
      );
    }
    if (code === "NONCE_REPLAYED") {
      throw new AuthError(
        "NONCE_REPLAYED",
        "Authentication nonce was already used.",
        401
      );
    }
    throw new AuthError(code, "Nonce verification failed.", 401);
  }

  const walletCanonical = txResult.wallet_address.trim();
  const isAdmin =
    Boolean(txResult.is_db_admin) ||
    cfg.adminWalletAllowlist.includes(walletCanonical);

  const sessionCookieValue = signCookiePayload(
    rawSessionToken,
    cfg.sessionSigningSecret
  );

  return {
    sessionCookieValue,
    csrfToken,
    sessionExpiresAt,
    user: {
      sessionId: txResult.session_id,
      userId: txResult.user_id,
      walletAddress: walletCanonical,
      chainId,
      isAdmin,
      csrfTokenHash,
      expiresAt: sessionExpiresAt.toISOString(),
      privacyDefaults: {
        hideMaxBudget: txResult.privacy_hide_budget ?? true,
        shareMinimumSpecsOnly: txResult.privacy_share_min_specs ?? true,
      },
    },
  };
}

export const verifySiwsAndEstablishSession = verifySiweAndEstablishSession;

export async function resolveSessionFromCookieValue(
  signedCookie: string | undefined | null
): Promise<AuthenticatedContext | null> {
  if (!signedCookie) return null;
  const cfg = getServerConfig();
  if (!cfg.capabilities.authConfigured) return null;

  const rawToken = verifyCookiePayload(signedCookie, cfg.sessionSigningSecret);
  if (!rawToken) return null;

  const tokenHash = sha256Hex(rawToken);
  const repo = getRepository();
  const record = await repo.getSession(tokenHash);
  if (!record) return null;

  const walletCanonical = record.wallet_address.trim();
  const isAdmin =
    record.is_db_admin || cfg.adminWalletAllowlist.includes(walletCanonical);

  return {
    sessionId: record.session_id,
    userId: record.user_id,
    walletAddress: walletCanonical,
    chainId: record.chain_id,
    isAdmin,
    csrfTokenHash: record.csrf_token_hash,
    expiresAt: record.expires_at,
    privacyDefaults: {
      hideMaxBudget: record.privacy_hide_budget,
      shareMinimumSpecsOnly: record.privacy_share_min_specs,
    },
  };
}

export async function getServerSession(): Promise<AuthenticatedContext | null> {
  const cookieStore = await cookies();
  const signed = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return resolveSessionFromCookieValue(signed);
}

export async function requireAuthenticatedUser(options?: {
  request?: Request;
  requireCsrf?: boolean;
}): Promise<AuthenticatedContext> {
  const ctx = await getServerSession();
  if (!ctx) {
    throw new AuthError(
      "UNAUTHENTICATED",
      "Sign in with Solana required.",
      401
    );
  }

  if (options?.requireCsrf && options.request) {
    const providedCsrf = options.request.headers.get("x-veyoph-csrf") || "";
    if (!providedCsrf || sha256Hex(providedCsrf) !== ctx.csrfTokenHash) {
      throw new AuthError("CSRF_INVALID", "Invalid or missing CSRF token.", 403);
    }
  }

  return ctx;
}

export async function requireAdminUser(options?: {
  request?: Request;
  requireCsrf?: boolean;
}): Promise<AuthenticatedContext> {
  const ctx = await requireAuthenticatedUser(options);
  if (!ctx.isAdmin) {
    throw new AuthError(
      "FORBIDDEN_ADMIN",
      "Administrator authorization required.",
      403
    );
  }
  return ctx;
}

export async function revokeCurrentSession(): Promise<void> {
  const cookieStore = await cookies();
  const signed = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!signed) return;

  const cfg = getServerConfig();
  const rawToken = verifyCookiePayload(signed, cfg.sessionSigningSecret);
  if (!rawToken) return;

  const repo = getRepository();
  if (repo.isConfigured()) {
    await repo.revokeSession(sha256Hex(rawToken));
  }
}
