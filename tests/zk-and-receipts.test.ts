import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createSolanaKeypairForTesting } from "@/lib/crypto/solana-ed25519";
import { setSigningAuthoritySeedForTesting } from "@/lib/crypto/signing-authority";
import { setRepositoryForTesting } from "@/lib/db/repository";
import {
  COMPUTE_RECEIPT_SCHEME,
  redactComputeReceiptLeaves,
  verifyComputeReceiptV1,
} from "@/lib/receipts/compute-receipt";
import {
  issueComputeReceiptForDeskRequest,
  issueReferenceSampleComputeReceipt,
} from "@/lib/receipts/service";
import { createPrivateComputeRequest } from "@/lib/requests/service";
import { SOLANA_MAINNET_CHAIN_ID } from "@/lib/solana";
import {
  getSupplierPortalOverview,
  registerOrUpdateSupplierProfile,
  submitVerifiedSupplierSealedBid,
} from "@/lib/suppliers/service";
import { setTokenBalanceReaderForTesting } from "@/lib/token-utility";
import {
  generateZkBudgetSolvabilityProof,
  verifyPedersenBudgetOpening,
  verifyZkBudgetSolvabilityProof,
  ZK_SOLVABILITY_SCHEME,
} from "@/lib/zk/solvability";
import {
  issueBlindedLiquidityAttestationIfSolvent,
  setWalletLiquidityReaderForTesting,
  verifyServerLiquidityAttestation,
} from "@/lib/zk/wallet-liquidity";
import { InMemoryTestRepository } from "./helpers/memory-repository";

describe("ZK Budget Solvability Proofs, Sealed Desk RFQs & Ed25519 Compute Receipts", () => {
  let repo: InMemoryTestRepository;
  const encKey = Buffer.alloc(32, 41).toString("base64");

  beforeEach(() => {
    repo = new InMemoryTestRepository();
    setRepositoryForTesting(repo);
    setSigningAuthoritySeedForTesting(
      "veyoph-deterministic-ed25519-authority-seed-unit-tests"
    );

    process.env.NEXT_PUBLIC_APP_URL = "https://veyoph.fun";
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service_role_test_key_minimum_24chars";
    process.env.SESSION_SIGNING_SECRET =
      "veyoph_test_session_signing_secret_at_least_32_chars";
    process.env.FIELD_ENCRYPTION_KEY = encKey;

    setTokenBalanceReaderForTesting(async () => 0n);
    setWalletLiquidityReaderForTesting(async () => ({
      usdcBalance: 9_500,
      solBalance: 12,
      splCombinedTokens: 0,
      solSpotUsd: 180,
      splSpotUsd: 0,
    }));
  });

  afterEach(() => {
    setSigningAuthoritySeedForTesting(null);
    setTokenBalanceReaderForTesting(null);
    setWalletLiquidityReaderForTesting(null);
  });

  it("proves and verifies secp256k1 Pedersen + Borromean ZK budget solvability with Solana liquidity attestation", async () => {
    const buyer = createSolanaKeypairForTesting();
    const generated = generateZkBudgetSolvabilityProof({
      maxBudgetUsd: 8_400,
      floorUsd: 5_000,
      scopeContext: "veyoph-rfq-unit-test",
      chainId: SOLANA_MAINNET_CHAIN_ID,
    });

    expect(generated.proof.scheme).toBe(ZK_SOLVABILITY_SCHEME);
    expect(
      verifyPedersenBudgetOpening({
        pedersenCommitmentHex: generated.proof.pedersenCommitmentHex,
        budgetCents: generated.secretOpening.budgetCents,
        blindingScalarHex: generated.secretOpening.blindingScalarHex,
      })
    ).toBe(true);

    const attestationResult = await issueBlindedLiquidityAttestationIfSolvent({
      walletAddress: buyer.address,
      floorUsd: generated.proof.floorUsd,
      pedersenCommitmentHex: generated.proof.pedersenCommitmentHex,
    });
    expect(attestationResult.eligible).toBe(true);
    expect(attestationResult.attestation).not.toBeNull();

    const attestedProof = {
      ...generated.proof,
      liquidityAttestation: attestationResult.attestation!,
    };

    const verified = verifyZkBudgetSolvabilityProof(attestedProof, {
      verifyAttestationFn: verifyServerLiquidityAttestation,
    });
    expect(verified.valid).toBe(true);
    expect(verified.liquidityAttestationValid).toBe(true);
  });

  it("creates a private Solana desk RFQ, accepts a supplier sealed bid, and verifies selectively redacted Ed25519 receipts", async () => {
    const buyer = createSolanaKeypairForTesting();
    const supplier = createSolanaKeypairForTesting();

    const buyerId = randomUUID();
    const supplierId = randomUUID();
    repo.usersByWallet.set(buyer.address, {
      id: buyerId,
      walletAddress: buyer.address,
      privacyHideBudget: true,
      privacyShareMinSpecs: true,
    });
    repo.usersById.set(buyerId, repo.usersByWallet.get(buyer.address)!);
    repo.usersByWallet.set(supplier.address, {
      id: supplierId,
      walletAddress: supplier.address,
      privacyHideBudget: true,
      privacyShareMinSpecs: true,
    });
    repo.usersById.set(supplierId, repo.usersByWallet.get(supplier.address)!);

    const buyerCtx = {
      sessionId: randomUUID(),
      userId: buyerId,
      walletAddress: buyer.address,
      chainId: SOLANA_MAINNET_CHAIN_ID,
      isAdmin: false,
      csrfTokenHash: "csrf",
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      privacyDefaults: { hideMaxBudget: true, shareMinimumSpecsOnly: true },
    };

    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    const rfq = await createPrivateComputeRequest(
      buyerId,
      {
        preferredGpuModel: "H200 SXM",
        gpuCount: 8,
        minVramGb: 141,
        rentalDurationHours: 48,
        maxBudgetUsd: 12_000,
        preferredStartDate: tomorrow,
        regionPreference: "US-East",
        workloadCategory: "Model Fine-Tuning / LoRA",
        settlementAsset: "USDC",
        hideMaxBudget: true,
        shareMinimumSpecsOnly: true,
      },
      { walletAddress: buyer.address }
    );

    expect(rfq.settlementAsset).toBe("USDC");

    const supplierCtx = {
      ...buyerCtx,
      userId: supplierId,
      walletAddress: supplier.address,
    };

    await registerOrUpdateSupplierProfile(supplierCtx, {
      supplierSlug: "nordic-h200-dc",
      displayName: "Nordic H200 Cluster",
      organizationType: "bare_metal_dc",
      primaryRegions: ["EU-North"],
      hardwareModels: ["H200 SXM"],
      endpointUrl: "https://nordic-dc.example.com",
      contactHandle: "@nordich200",
    });

    const portal = await getSupplierPortalOverview(supplierCtx);
    expect(portal.rfqs.some((r) => r.id === rfq.id)).toBe(true);

    const bidRes = await submitVerifiedSupplierSealedBid(supplierCtx, {
      requestId: rfq.id,
      gpuModel: "H200 SXM",
      gpuCount: 8,
      vramPerGpuGb: 141,
      interconnect: "NVLink + InfiniBand NDR 400G",
      slaUptimePct: 99.95,
      hourlyPriceUsd: 21.5,
      durationHours: 48,
      region: "EU-North",
      provisioningUrl: "https://nordic-dc.example.com/provision/991",
      deliveryNotes: "Ready within 15 minutes",
    });
    expect(bidRes.bidCode).toContain("SBD-");

    const receipt = issueComputeReceiptForDeskRequest(rfq, buyer.address, {
      discloseWallet: false,
    });
    expect(receipt.scheme).toBe(COMPUTE_RECEIPT_SCHEME);
    expect(verifyComputeReceiptV1(receipt).valid).toBe(true);

    const redacted = redactComputeReceiptLeaves(receipt, [
      "settlement",
      "buyer",
    ]);
    const redactedCheck = verifyComputeReceiptV1(redacted);
    expect(redactedCheck.valid).toBe(true);
    expect(redactedCheck.redactedLeafSlots).toContain("settlement");

    const sample = issueReferenceSampleComputeReceipt();
    expect(verifyComputeReceiptV1(sample).valid).toBe(true);
  });
});
