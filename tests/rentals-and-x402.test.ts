import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createSolanaKeypairForTesting } from "@/lib/crypto/solana-ed25519";
import { setRepositoryForTesting } from "@/lib/db/repository";
import type { NormalizedGpuOffer } from "@/lib/providers/types";
import {
  buildTemplateImageUri,
  parseTemplateImageUri,
} from "@/lib/rentals/ai-templates";
import { setPaymentVerifierForTesting } from "@/lib/rentals/chain-verifier";
import { setTrialSybilBalanceReaderForTesting } from "@/lib/rentals/free-trial-sybil";
import {
  claimAndProvisionFreeVastRental,
  confirmVastCryptoPaymentAndProvision,
  confirmVastRentalExtensionPayment,
  createVastCryptoQuote,
  createVastRentalExtensionQuote,
  getVastCryptoCheckoutConfig,
} from "@/lib/rentals/service";
import { setSpotOracleForTesting } from "@/lib/rentals/spot-oracle";
import { setVastGatewayAdapterForTesting } from "@/lib/rentals/vast-provisioner";
import { handleAgentX402Execution } from "@/lib/rentals/x402";
import {
  DEFAULT_VEYOPH_TREASURY_WALLET,
  encodeBase58,
  SOLANA_MAINNET_CHAIN_ID,
  SOLANA_NVDAX_MINT,
  SOLANA_USDC_MINT,
  VEYOPH_COMPUTE_ESCROW_PROGRAM_ID,
} from "@/lib/solana";
import { generateEd25519SshKeypairInBrowser } from "@/lib/ssh-keygen";
import { setTokenBalanceReaderForTesting } from "@/lib/token-utility";
import { InMemoryTestRepository } from "./helpers/memory-repository";

const TEST_ENCRYPTION_KEY_B64 = Buffer.alloc(32, 23).toString("base64");

function makeVastOffer(askId: string, hourlyUsd: number, vramGb = 80): NormalizedGpuOffer {
  return {
    id: `vast-${askId}`,
    provider: "vast",
    provider_offer_id: askId,
    gpu_model: vramGb >= 80 ? "H100 SXM" : "RTX 4090",
    gpu_raw_name: vramGb >= 80 ? "H100 SXM" : "RTX 4090",
    manufacturer: "NVIDIA",
    gpu_count: 1,
    vram_per_gpu_gb: vramGb,
    total_vram_gb: vramGb,
    hourly_price_usd: hourlyUsd,
    price_per_gpu_usd: hourlyUsd,
    currency: "USD",
    product_category: "dedicated_instance",
    price_precision: "confirmed_offer",
    region: "US-TX",
    country_code: "US",
    availability_status: "available",
    reliability_score: 0.997,
    cpu_cores: 32,
    system_ram_gb: 128,
    disk_space_gb: 500,
    cuda_version: "12.6",
    storage_cost_per_gb_month_usd: 0.15,
    storage_hourly_usd: null,
    egress_cost_per_gb_usd: 0.01,
    ingress_cost_per_gb_usd: 0,
    source_url: `https://cloud.vast.ai/?ask_id=${askId}`,
    fetched_at: new Date().toISOString(),
    is_stale: false,
  };
}

describe("Direct Solana GPU Rentals (USDC, SOL, NVDAx), Free Trial, Lease Extensions & x402", () => {
  let repo: InMemoryTestRepository;
  let sshPublicKey: string;

  beforeEach(async () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://veyoph.fun";
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
    process.env.NEXT_PUBLIC_VEYOPH_TREASURY_WALLET = DEFAULT_VEYOPH_TREASURY_WALLET;
    process.env.NEXT_PUBLIC_VEYOPH_ESCROW_CONTRACT = VEYOPH_COMPUTE_ESCROW_PROGRAM_ID;
    process.env.VEYOPH_DB_GATEWAY_SECRET =
      "test_gateway_secret_with_at_least_32_characters_ok";
    process.env.SESSION_SIGNING_SECRET =
      "test_session_secret_with_at_least_32_characters_ok";
    process.env.FIELD_ENCRYPTION_KEY = TEST_ENCRYPTION_KEY_B64;
    process.env.VAST_API_KEY = "vast_unit_test_api_key";

    const kp = await generateEd25519SshKeypairInBrowser("veyoph-test");
    sshPublicKey = kp.publicKeyOpenSsh;

    repo = new InMemoryTestRepository();
    repo.offers.set("vast-701", makeVastOffer("701", 1.95, 80));
    repo.offers.set("vast-702", makeVastOffer("702", 0.39, 24));
    setRepositoryForTesting(repo);

    setSpotOracleForTesting(async () => ({
      USDC: 1.0,
      SOL: 180.0,
      SPL: 0.001,
      NVDA: 138.5,
      nvdaSource: "test_override",
      source: "test_override",
      fetchedAt: new Date().toISOString(),
    }));

    setTokenBalanceReaderForTesting(async () => 0n);

    setTrialSybilBalanceReaderForTesting(async () => ({
      solLamports: 250_000_000n,
      usdcBalanceRaw: 25_000_000n,
    }));

    setVastGatewayAdapterForTesting({
      async provisionInstance(input) {
        return {
          ok: true,
          instanceId: `vast-inst-${input.vastAskId}`,
        };
      },
      async inspectInstance(params) {
        return {
          ok: true,
          actualStatus: "running",
          sshHost: "ssh5.vast.ai",
          sshPort: 41222,
          jupyterUrl: null,
          errorMessage: params.instanceId ? undefined : "missing",
        };
      },
      async destroyInstance() {
        return { ok: true };
      },
    });
  });

  afterEach(() => {
    setSpotOracleForTesting(null);
    setTokenBalanceReaderForTesting(null);
    setTrialSybilBalanceReaderForTesting(null);
    setPaymentVerifierForTesting(null);
    setVastGatewayAdapterForTesting(null);
  });

  it("quotes and provisions a Solana GPU lease in USDC and NVDAx and extends in place", async () => {
    const buyer = createSolanaKeypairForTesting();
    const userId = randomUUID();
    repo.usersByWallet.set(buyer.address, {
      id: userId,
      walletAddress: buyer.address,
      privacyHideBudget: true,
      privacyShareMinSpecs: true,
    });
    repo.usersById.set(userId, repo.usersByWallet.get(buyer.address)!);

    const userCtx = {
      sessionId: randomUUID(),
      userId,
      walletAddress: buyer.address,
      chainId: SOLANA_MAINNET_CHAIN_ID,
      isAdmin: false,
      csrfTokenHash: "csrf",
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      privacyDefaults: { hideMaxBudget: true, shareMinimumSpecsOnly: true },
    };

    const cfg = await getVastCryptoCheckoutConfig(buyer.address, "vast", {
      userId,
      clientIp: "198.51.100.10",
    });
    expect(cfg.chainId).toBe(SOLANA_MAINNET_CHAIN_ID);
    expect(cfg.paymentAssets.some((a) => a.asset === "USDC")).toBe(true);
    expect(cfg.paymentAssets.some((a) => a.asset === "SOL")).toBe(true);
    expect(cfg.paymentAssets.some((a) => a.asset === "NVDA")).toBe(true);

    const nvdaQuote = await createVastCryptoQuote(userCtx, {
      offerId: "vast-701",
      durationHours: 2,
      diskGb: 80,
      paymentAsset: "NVDA",
      sshPublicKey,
      dockerImage: buildTemplateImageUri("vllm-openai", "qwen-2.5-coder-32b"),
      hfRepo: "Qwen/Qwen2.5-Coder-32B-Instruct-AWQ",
    });
    expect(nvdaQuote.paymentAsset).toBe("NVDA");
    expect(nvdaQuote.paymentTokenAddress).toBe(SOLANA_NVDAX_MINT);
    expect(parseTemplateImageUri(nvdaQuote.dockerImage)?.template.id).toBe(
      "vllm-openai"
    );

    const usdcQuote = await createVastCryptoQuote(userCtx, {
      offerId: "vast-701",
      durationHours: 2,
      diskGb: 80,
      paymentAsset: "USDC",
      sshPublicKey,
    });
    expect(usdcQuote.paymentTokenAddress).toBe(SOLANA_USDC_MINT);

    const solSig = encodeBase58(new Uint8Array(64).fill(11));
    setPaymentVerifierForTesting(async () => ({
      verified: true,
      txHash: solSig,
      blockNumber: 312_000_001,
      paidAmountRaw: usdcQuote.paymentAmountRaw,
      settlementMode: "escrow",
    }));

    const provisioned = await confirmVastCryptoPaymentAndProvision(
      userCtx,
      usdcQuote.id,
      { txHash: solSig }
    );
    expect(provisioned.status).toBe("running");
    expect(provisioned.sshHost).toBe("ssh5.vast.ai");

    const extQuote = await createVastRentalExtensionQuote(userCtx, provisioned.id, {
      addedHours: 3,
      paymentAsset: "SOL",
    });
    expect(extQuote.addedHours).toBe(3);

    const extSig = encodeBase58(new Uint8Array(64).fill(22));
    setPaymentVerifierForTesting(async () => ({
      verified: true,
      txHash: extSig,
      blockNumber: 312_000_099,
      paidAmountRaw: extQuote.paymentAmountRaw,
      settlementMode: "direct_treasury",
    }));

    const extended = await confirmVastRentalExtensionPayment(
      userCtx,
      provisioned.id,
      { extensionId: extQuote.id, txHash: extSig }
    );
    expect(extended.rental.durationHours).toBe(5);
  });

  it("provisions a Free 1-Hour GPU Trial for a funded Solana wallet and executes x402 agent challenges", async () => {
    const trialWallet = createSolanaKeypairForTesting();
    const userId = randomUUID();
    repo.usersByWallet.set(trialWallet.address, {
      id: userId,
      walletAddress: trialWallet.address,
      privacyHideBudget: true,
      privacyShareMinSpecs: true,
    });
    repo.usersById.set(userId, repo.usersByWallet.get(trialWallet.address)!);

    const trialRental = await claimAndProvisionFreeVastRental(
      {
        userId,
        walletAddress: trialWallet.address,
      },
      {
        offerId: "vast-702",
        diskGb: 60,
        sshPublicKey,
      },
      "203.0.113.55"
    );
    expect(trialRental.isFreeTrial).toBe(true);
    expect(trialRental.durationHours).toBe(1);

    const agentWallet = createSolanaKeypairForTesting();
    const step1 = await handleAgentX402Execution({
      walletHeader: agentWallet.address,
      xPaymentHeader: null,
      rawBody: {
        offerId: "vast-702",
        durationHours: 2,
        paymentAsset: "USDC",
        sshPublicKey,
        maxSpendUsd: 25,
      },
    });
    expect(step1.status).toBe(402);
    const quoteId = step1.headers["X-Payment-Quote-Id"]!;
    expect(quoteId).toBeTruthy();

    const agentTxSig = encodeBase58(new Uint8Array(64).fill(33));
    setPaymentVerifierForTesting(async () => ({
      verified: true,
      txHash: agentTxSig,
      blockNumber: 312_000_500,
      paidAmountRaw: "1000000",
      settlementMode: "direct_treasury",
    }));

    const xPayment = Buffer.from(
      JSON.stringify({ quoteId, txHash: agentTxSig })
    ).toString("base64");

    const step2 = await handleAgentX402Execution({
      walletHeader: agentWallet.address,
      xPaymentHeader: xPayment,
      rawBody: {},
    });
    expect(step2.status).toBe(200);
    expect(step2.headers["X-Veyoph-Rental-Id"]).toBeTruthy();
  });
});
