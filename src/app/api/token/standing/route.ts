import { getServerSession } from "@/lib/auth/siwe";
import { jsonError, jsonPrivate } from "@/lib/http";
import { checkRateLimit, extractClientIdentifier } from "@/lib/rate-limit";
import {
  isValidSolanaAddress,
  SOLANA_MAINNET_CHAIN_ID,
  SOLANA_NETWORK_NAME,
} from "@/lib/solana";
import { resolveLiveTokenConfig } from "@/lib/token";
import {
  getWalletTokenStanding,
  SPL_SETTLEMENT_REBATE_BPS,
  VEYOPH_TIERS,
  SPL_TOKEN_DECIMALS,
  SPL_TOTAL_SUPPLY,
} from "@/lib/token-utility";

export async function GET(request: Request) {
  const rl = checkRateLimit({
    namespace: "token:standing",
    identifier: extractClientIdentifier(request.headers),
    limit: 60,
    windowMs: 60_000,
  });

  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message: "Wallet standing lookup rate limit exceeded.",
      status: 429,
      isPrivate: true,
      rateLimit: rl,
    });
  }

  const { searchParams } = new URL(request.url);
  const queryAddress = (searchParams.get("address") || "").trim();
  const refresh = searchParams.get("refresh") === "1";

  let targetAddress = "";
  if (queryAddress) {
    if (!isValidSolanaAddress(queryAddress)) {
      return jsonError({
        code: "INVALID_WALLET_ADDRESS",
        message: "Provide a valid Base58 Solana wallet address.",
        status: 400,
        isPrivate: true,
        rateLimit: rl,
      });
    }
    targetAddress = queryAddress;
  } else {
    const session = await getServerSession();
    if (session?.walletAddress) {
      targetAddress = session.walletAddress;
    }
  }

  const liveToken = resolveLiveTokenConfig();
  const standing = targetAddress
    ? await getWalletTokenStanding(targetAddress, { bypassCache: refresh })
    : null;

  if (!liveToken.isLaunched) {
    return jsonPrivate({
      launched: false,
      token: null,
      tiers: [],
      standing,
    });
  }

  return jsonPrivate({
    launched: true,
    token: {
      ticker: liveToken.ticker,
      contractAddress: liveToken.ca,
      chainId: SOLANA_MAINNET_CHAIN_ID,
      chainName: SOLANA_NETWORK_NAME,
      decimals: SPL_TOKEN_DECIMALS,
      totalSupply: SPL_TOTAL_SUPPLY,
      settlementExtraRebateBps: SPL_SETTLEMENT_REBATE_BPS,
      buyUrl: liveToken.buyUrl,
      explorerUrl: liveToken.explorerUrl,
    },
    tiers: VEYOPH_TIERS,
    standing,
  });
}
