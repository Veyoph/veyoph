import { getServerSession } from "@/lib/auth/siwe";
import { jsonError, jsonPrivate } from "@/lib/http";
import { extractClientIdentifier } from "@/lib/rate-limit";
import { getVastCryptoCheckoutConfig } from "@/lib/rentals/service";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const queryWallet = url.searchParams.get("wallet")?.trim() || null;
    const providerHint = url.searchParams.get("provider")?.trim().toLowerCase() || null;
    const sessionUser = await getServerSession().catch(() => null);
    const wallet = sessionUser?.walletAddress || queryWallet;
    const clientIp = extractClientIdentifier(request.headers);

    const config = await getVastCryptoCheckoutConfig(wallet, providerHint, {
      userId: sessionUser?.userId ?? null,
      clientIp,
    });
    return jsonPrivate({ ok: true, ...config });
  } catch {
    return jsonError({
      code: "RENTAL_CONFIG_FAILED",
      message: "Unable to load direct crypto checkout configuration.",
      status: 500,
      isPrivate: true,
    });
  }
}
