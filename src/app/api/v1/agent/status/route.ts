import { checkAgentTieredRateLimit } from "@/lib/agent-rate-limit";
import { getServerConfig } from "@/lib/env";
import { jsonAgent, jsonError } from "@/lib/http";
import { getMarketData } from "@/lib/providers/market-service";
import {
  SOLANA_EXPLORER_BASE,
  SOLANA_MAINNET_CHAIN_ID,
  SOLANA_NETWORK_NAME,
} from "@/lib/solana";
import { resolveLiveTokenConfig } from "@/lib/token";
import {
  VEYOPH_TIERS,
  SPL_TOKEN_DECIMALS,
  SPL_TOTAL_SUPPLY,
} from "@/lib/token-utility";

export async function GET(request: Request) {
  const liveToken = resolveLiveTokenConfig();
  const { rateLimit: rl, tierHeaders, holderTier } =
    await checkAgentTieredRateLimit({
      request,
      namespace: "agent:status",
      endpointKind: "read",
    });

  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message: liveToken.isLaunched
        ? `Agent API rate limit exceeded. Pass X-Veyoph-Wallet with ${liveToken.ticker} on Solana Mainnet for up to 600 req/min.`
        : "Agent API rate limit exceeded. Pass X-Veyoph-Wallet (Base58 Solana address) for authenticated throughput.",
      status: 429,
      rateLimit: rl,
    });
  }

  const cfg = getServerConfig();
  const dataset = await getMarketData({});

  return jsonAgent(
    {
      object: "provider_sync_status",
      read_only: false,
      caller_holder_tier: holderTier,
      ecosystem_chain: {
        name: SOLANA_NETWORK_NAME,
        chain_id: SOLANA_MAINNET_CHAIN_ID,
        explorer_url: SOLANA_EXPLORER_BASE,
        escrow_program_id: cfg.escrowContract || null,
        ...(liveToken.isLaunched
          ? {
              staking_program_id: cfg.stakingContract || null,
              staking_vault_address: cfg.stakingVault || null,
            }
          : {}),
        treasury_settlement_address: cfg.treasuryWallet,
      },
      ...(liveToken.isLaunched
        ? {
            ecosystem_token: {
              ticker: liveToken.ticker,
              mint_address: liveToken.ca,
              decimals: SPL_TOKEN_DECIMALS,
              total_supply: SPL_TOTAL_SUPPLY,
              launchpad_url: liveToken.buyUrl,
              explorer_url: liveToken.explorerUrl,
              wallet_header: "X-Veyoph-Wallet",
              rate_limit_tiers: VEYOPH_TIERS.map((t) => ({
                id: t.id,
                label: t.label,
                min_tokens: t.minTokens,
                read_rpm: t.agentReadRpm,
                calculate_rpm: t.agentCalculateRpm,
                desk_fee_bps: t.deskFeeBps,
              })),
            },
          }
        : {}),
      summary: {
        ...dataset.summary,
        syncedAt: dataset.summary.lastSyncedAt,
      },
      syncedAt: dataset.summary.lastSyncedAt,
      providers: dataset.providers,
      capabilities: {
        autonomous_instance_launch: cfg.capabilities.vastAuthenticated,
        x402_payment_gated_execution: true,
        delegated_spending: false,
        private_requests_exposed: false,
      },
    },
    200,
    rl,
    tierHeaders
  );
}
