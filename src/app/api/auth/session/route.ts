import { cookies } from "next/headers";
import { CSRF_COOKIE_NAME, getServerSession } from "@/lib/auth/siwe";
import { getServerConfig } from "@/lib/env";
import { jsonPrivate } from "@/lib/http";
import { getWalletTokenStanding } from "@/lib/token-utility";

export async function GET() {
  const cfg = getServerConfig();
  if (!cfg.capabilities.authConfigured) {
    return jsonPrivate({
      authenticated: false,
      authConfigured: false,
      tokenStanding: null,
    });
  }

  const session = await getServerSession();
  if (!session) {
    return jsonPrivate({
      authenticated: false,
      authConfigured: true,
      tokenStanding: null,
    });
  }

  const [cookieStore, tokenStanding] = await Promise.all([
    cookies(),
    getWalletTokenStanding(session.walletAddress),
  ]);
  const csrfToken = cookieStore.get(CSRF_COOKIE_NAME)?.value ?? null;

  return jsonPrivate({
    authenticated: true,
    authConfigured: true,
    walletAddress: session.walletAddress,
    chainId: session.chainId,
    isAdmin: session.isAdmin,
    expiresAt: session.expiresAt,
    privacyDefaults: session.privacyDefaults,
    csrfToken,
    tokenStanding,
  });
}
