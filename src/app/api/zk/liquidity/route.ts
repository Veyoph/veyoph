import { AuthError, requireAuthenticatedUser } from "@/lib/auth/siwe";
import { jsonError, jsonPrivate } from "@/lib/http";
import { inspectWalletSolanaLiquidity } from "@/lib/zk/wallet-liquidity";

export async function GET() {
  let user;
  try {
    user = await requireAuthenticatedUser();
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
      message: "Sign-In with Solana required.",
      status: 401,
      isPrivate: true,
    });
  }

  const liquidity = await inspectWalletSolanaLiquidity(user.walletAddress);
  return jsonPrivate({
    object: "wallet_solana_liquidity",
    liquidity,
  });
}
