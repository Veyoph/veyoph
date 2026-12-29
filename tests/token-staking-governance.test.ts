import { afterEach, describe, expect, it } from "vitest";
import { GET as getGovernanceApi } from "@/app/api/v1/governance/route";
import { GET as getStakingApi } from "@/app/api/v1/staking/route";
import { GET as getSupplyApi } from "@/app/api/v1/supply/route";
import { createSolanaKeypairForTesting } from "@/lib/crypto/solana-ed25519";
import {
  buildGovernanceBallotMessage,
  castGovernanceVote,
  getGovernanceOverview,
  resetGovernanceBalanceSyncThrottleForTesting,
} from "@/lib/governance/service";
import {
  InMemoryGovernanceStore,
  setGovernanceStoreForTesting,
} from "@/lib/governance/store";
import {
  SOLANA_MAINNET_CHAIN_ID,
  VEYOPH_STAKING_PROGRAM_ID,
  VEYOPH_STAKING_VAULT_PDA,
} from "@/lib/solana";
import { computeMaxStakeAmountWithDustGuard } from "@/lib/staking/math";
import {
  formatPlainDecimalTokens,
  getLiveTokenSupplySnapshot,
  setSupplyReaderForTesting,
  SPL_MAX_SUPPLY_UNITS,
} from "@/lib/supply/service";
import { resolveLiveTokenConfig } from "@/lib/token";
import {
  computeEffectiveDeskFee,
  getWalletTokenStanding,
  setStakedBalanceReaderForTesting,
  setTokenBalanceReaderForTesting,
  SPL_TOKEN_DECIMALS,
} from "@/lib/token-utility";

const ONE_SPL_UNIT = 10n ** BigInt(SPL_TOKEN_DECIMALS);
const SAMPLE_SPL_MINT = "So11111111111111111111111111111111111111112";

describe("Stealth Pre-Launch Gating & Post-Launch SPL Utility, Staking, Supply & Governance", () => {
  afterEach(() => {
    delete process.env.VEYOPH_TOKEN_CA;
    delete process.env.VEYOPH_TOKEN_TICKER;
    setTokenBalanceReaderForTesting(null);
    setStakedBalanceReaderForTesting(null);
    setSupplyReaderForTesting(null);
    setGovernanceStoreForTesting(null);
  });

  it("keeps token surfaces hidden (404) and leaks zero ticker during stealth pre-launch", async () => {
    delete process.env.VEYOPH_TOKEN_CA;
    const prelaunch = resolveLiveTokenConfig();
    expect(prelaunch.isLaunched).toBe(false);
    expect(prelaunch.ca).toBe("");
    expect(prelaunch.ticker).toBe("");

    const stakingRes = await getStakingApi(
      new Request("https://veyoph.fun/api/v1/staking")
    );
    expect(stakingRes.status).toBe(404);

    const govRes = await getGovernanceApi(
      new Request("https://veyoph.fun/api/v1/governance")
    );
    expect(govRes.status).toBe(404);

    const supplyRes = await getSupplyApi();
    expect(supplyRes.status).toBe(404);
  });

  it("activates SPL 6-decimal holder tiers, staking snapshot, supply math, and Ed25519 governance once VEYOPH_TOKEN_CA is set", async () => {
    process.env.VEYOPH_TOKEN_CA = SAMPLE_SPL_MINT;
    process.env.VEYOPH_TOKEN_TICKER = "TestToken";

    const live = resolveLiveTokenConfig();
    expect(live.isLaunched).toBe(true);
    expect(live.ca).toBe(SAMPLE_SPL_MINT);
    expect(live.buyUrl).toBe(`https://pump.fun/coin/${SAMPLE_SPL_MINT}`);
    expect(live.explorerUrl).toBe(`https://solscan.io/token/${SAMPLE_SPL_MINT}`);

    const staker = createSolanaKeypairForTesting();
    setTokenBalanceReaderForTesting(async () => 1n * ONE_SPL_UNIT);
    setStakedBalanceReaderForTesting(async () => 4_999_999n * ONE_SPL_UNIT);

    const standing = await getWalletTokenStanding(staker.address, {
      bypassCache: true,
    });
    expect(standing.balanceTokens).toBe(5_000_000);
    expect(standing.tier.id).toBe("institutional");
    expect(standing.tier.deskFeeBps).toBe(0);

    const splFee = computeEffectiveDeskFee({
      tierId: standing.tier.id,
      settlementAsset: "SPL",
    });
    expect(splFee.effectiveFeeBps).toBe(0);

    const dust = computeMaxStakeAmountWithDustGuard(250_000n * ONE_SPL_UNIT);
    expect(dust.dustGuardApplied).toBe(true);
    expect(dust.amountWei).toBe(249_999n * ONE_SPL_UNIT);

    setSupplyReaderForTesting(async () => ({
      blockNumber: 312_100_000n,
      contractTotalSupplyWei: SPL_MAX_SUPPLY_UNITS,
      deadBurnWei: 10_000_000n * ONE_SPL_UNIT,
      zeroBurnWei: 0n,
      stakingContractBalanceWei: 120_000_000n * ONE_SPL_UNIT,
      userStakedSupplyWei: 45_000_000n * ONE_SPL_UNIT,
      buybackStagingWei: 5_000_000n * ONE_SPL_UNIT,
      protocolTreasuryWei: 50_000_000n * ONE_SPL_UNIT,
      epochGuardWei: 0n,
      computeEscrowWei: 2_000_000n * ONE_SPL_UNIT,
    }));

    const supply = await getLiveTokenSupplySnapshot();
    expect(supply.token.chainId).toBe(SOLANA_MAINNET_CHAIN_ID);
    expect(supply.token.decimals).toBe(6);
    expect(formatPlainDecimalTokens(SPL_MAX_SUPPLY_UNITS)).toBe("1000000000");

    const stakingRes = await getStakingApi(
      new Request("https://veyoph.fun/api/v1/staking")
    );
    expect(stakingRes.status).toBe(200);
    const stakingJson = await stakingRes.json();
    expect(stakingJson.contractAddress).toBe(VEYOPH_STAKING_PROGRAM_ID);
    expect(stakingJson.vaultAddress).toBe(VEYOPH_STAKING_VAULT_PDA);

    setGovernanceStoreForTesting(new InMemoryGovernanceStore());
    resetGovernanceBalanceSyncThrottleForTesting();

    const overview = await getGovernanceOverview({
      viewerWallet: staker.address,
    });
    expect(overview.proposals.length).toBeGreaterThan(0);
    const firstProposal = overview.proposals[0]!;
    const firstOption = firstProposal.options[0]!;

    const ballotMsg = buildGovernanceBallotMessage({
      proposalCode: firstProposal.proposalCode,
      optionId: firstOption.id,
      optionLabel: firstOption.label,
      walletAddress: staker.address,
      issuedAt: new Date().toISOString(),
    });
    const ballotSig = staker.signMessageBase58(ballotMsg);

    const cast = await castGovernanceVote(
      {
        userId: "user-gov-1",
        walletAddress: staker.address,
        isAdmin: false,
      },
      {
        proposalId: firstProposal.id,
        optionId: firstOption.id,
        signedMessage: ballotMsg,
        signature: ballotSig,
      }
    );
    expect(cast.vote.walletSigned).toBe(true);
    expect(cast.vote.votingPowerTokens).toBe(5_000_000);
  });
});
