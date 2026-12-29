import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils";
import {
  getAuthorityPublicKey,
  signWithAuthority,
} from "@/lib/crypto/signing-authority";
import type { StoredVastRentalRow } from "@/lib/db/repository";
import { computeRentalLeaseId } from "@/lib/rentals/escrow-abi";
import {
  formatDirectCryptoProviderLabel,
  resolveRentalProvider,
} from "@/lib/rentals/service";
import { SOLANA_CHAIN_ID } from "@/lib/rentals/spot-oracle";
import type { DecryptedComputeRequestView } from "@/lib/requests/service";
import {
  buildEightLeafMerkleTree,
  buildReceiptSigningMessage,
  COMPUTE_RECEIPT_SCHEME,
  computeBuyerWalletCommitmentHex,
  computeImageReferenceDigestHex,
  computeReceiptLeafHashHex,
  type ComputeReceiptClaimsMap,
  type ComputeReceiptLeafEntry,
  type VeyophComputeReceiptV1,
  RECEIPT_LEAF_SLOTS,
  type ReceiptLeafSlot,
  verifyComputeReceiptV1,
} from "@/lib/receipts/compute-receipt";

function deriveDeterministicLeafSaltHex(
  sourceSeed: string,
  slot: ReceiptLeafSlot
): string {
  const authority = getAuthorityPublicKey("compute-receipt");
  const digest = sha256(
    utf8ToBytes(`veyoph:receipt:leaf-salt:v1|${authority.keyId}|${sourceSeed}|${slot}`)
  );
  return `0x${bytesToHex(digest).slice(0, 32)}`;
}

function deriveReceiptCode(prefix: string, uniqueId: string): string {
  const year = new Date().getUTCFullYear();
  const suffix = bytesToHex(sha256(utf8ToBytes(`${prefix}:${uniqueId}`)))
    .slice(0, 8)
    .toUpperCase();
  return `RCP-${year}-${suffix}`;
}

export function signClaimsIntoComputeReceipt(params: {
  receiptCode: string;
  saltSeed: string;
  claims: ComputeReceiptClaimsMap;
}): VeyophComputeReceiptV1 {
  const leaves = RECEIPT_LEAF_SLOTS.map((slot, index) => {
    const leafSaltHex = deriveDeterministicLeafSaltHex(params.saltSeed, slot);
    const claim = params.claims[slot];
    const leafHashHex = computeReceiptLeafHashHex({
      slot,
      leafSaltHex,
      claim: claim as never,
    });
    return {
      index,
      slot,
      redacted: false,
      leafSaltHex,
      claim,
      leafHashHex,
    };
  }) as VeyophComputeReceiptV1["leaves"];

  const tree = buildEightLeafMerkleTree(leaves.map((l) => l.leafHashHex));
  const authority = getAuthorityPublicKey("compute-receipt");
  const signingMessage = buildReceiptSigningMessage({
    receiptCode: params.receiptCode,
    merkleRootHex: tree.rootHex,
    issuerKeyId: authority.keyId,
  });
  const sig = signWithAuthority("compute-receipt", signingMessage);

  return {
    scheme: COMPUTE_RECEIPT_SCHEME,
    version: 1,
    receiptCode: params.receiptCode,
    merkleRootHex: tree.rootHex,
    merkleLevelsHex: tree.levelsHex,
    leaves,
    signature: {
      algorithm: "Ed25519",
      signingMessage,
      issuerKeyId: sig.keyId,
      issuerPublicKeyHex: sig.publicKeyHex,
      signatureHex: sig.signatureHex,
    },
  };
}

function computeActiveRentalHours(row: StoredVastRentalRow): number {
  if (!row.lease_starts_at) {
    return row.tx_hash || row.is_free_trial || row.payment_asset === "FREE"
      ? row.duration_hours
      : 0;
  }
  const startMs = Date.parse(row.lease_starts_at);
  const endRefIso =
    row.terminated_at ||
    (row.lease_expires_at && Date.now() >= Date.parse(row.lease_expires_at)
      ? row.lease_expires_at
      : new Date().toISOString());
  const endMs = Date.parse(endRefIso);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return 0;
  }
  const elapsedHours = (endMs - startMs) / (3600 * 1000);
  const bounded = Math.min(row.duration_hours, Math.max(0.01, elapsedHours));
  return Number(bounded.toFixed(4));
}

export function issueComputeReceiptForRentalRow(
  row: StoredVastRentalRow,
  options?: {
    discloseWallet?: boolean;
    escrowContract?: string | null;
    hardwareQuoteHex?: string | null;
    enclaveMode?: "standard_container" | "nvidia_cc_tee" | "amd_sev_snp" | "intel_tdx";
  }
): VeyophComputeReceiptV1 {
  const receiptCode = deriveReceiptCode("rental", row.id);
  const walletSalt = deriveDeterministicLeafSaltHex(row.id, "buyer");
  const walletCommitmentHex = computeBuyerWalletCommitmentHex(
    row.wallet_address,
    walletSalt
  );

  const activeHours = computeActiveRentalHours(row);
  const activeGpuHours = Number((activeHours * row.gpu_count).toFixed(4));
  const issuedAt = row.updated_at || row.created_at || new Date().toISOString();
  const leaseId = computeRentalLeaseId(row.rental_code);

  const hardwareQuoteDigestHex = options?.hardwareQuoteHex
    ? `0x${bytesToHex(sha256(utf8ToBytes(options.hardwareQuoteHex.trim())))}`
    : null;
  const enclaveMode = options?.enclaveMode ?? "standard_container";

  const claims: ComputeReceiptClaimsMap = {
    identity: {
      receiptCode,
      sourceKind: "crypto_rental",
      sourceId: row.id,
      sourceCode: row.rental_code,
      chainId: row.chain_id || SOLANA_CHAIN_ID,
      issuedAt,
    },
    buyer: {
      walletCommitmentHex,
      disclosedWallet: options?.discloseWallet ? row.wallet_address : null,
      holderTier: row.holder_tier,
    },
    hardware: {
      provider: formatDirectCryptoProviderLabel(resolveRentalProvider(row)),
      gpuModel: row.gpu_model,
      gpuCount: row.gpu_count,
      vramPerGpuGb: Number(row.vram_per_gpu_gb),
      region: row.region,
    },
    workload: {
      dockerImage: row.docker_image,
      imageDigestHex: computeImageReferenceDigestHex(row.docker_image),
      runtype: row.runtype,
      diskGb: row.disk_gb,
    },
    telemetry: {
      quotedDurationHours: row.duration_hours,
      activeHours,
      activeGpuHours,
      leaseStartsAt: row.lease_starts_at,
      leaseExpiresAt: row.lease_expires_at,
      terminatedAt: row.terminated_at,
      executionStatus: row.status,
    },
    settlement: {
      paymentAsset: row.payment_asset,
      paymentAmountFormatted: row.payment_amount_formatted,
      hourlyPriceUsd: Number(row.hourly_price_usd),
      totalUsd: Number(row.total_usd),
      platformFeeBps: row.platform_fee_bps,
      platformFeeUsd: Number(row.platform_fee_usd),
      txHash: row.tx_hash,
      escrowContract: options?.escrowContract ?? null,
      escrowLeaseId: leaseId,
    },
    attestation: {
      enclaveMode,
      teeVendor:
        enclaveMode === "nvidia_cc_tee"
          ? "Nvidia Hopper/Blackwell CC"
          : enclaveMode === "amd_sev_snp"
            ? "AMD SEV-SNP"
            : enclaveMode === "intel_tdx"
              ? "Intel TDX"
              : null,
      hardwareQuoteDigestHex,
      ccVerified: Boolean(hardwareQuoteDigestHex && enclaveMode !== "standard_container"),
    },
    zk_link: {
      zkSolvabilityCommitmentHex: null,
      zkFloorUsd: null,
    },
  };

  return signClaimsIntoComputeReceipt({
    receiptCode,
    saltSeed: `rental:${row.id}`,
    claims,
  });
}

export function issueComputeReceiptForDeskRequest(
  req: DecryptedComputeRequestView,
  walletAddress: string,
  options?: {
    discloseWallet?: boolean;
    zkPedersenCommitmentHex?: string | null;
    zkFloorUsd?: number | null;
  }
): VeyophComputeReceiptV1 {
  const receiptCode = deriveReceiptCode("desk", req.id);
  const walletSalt = deriveDeterministicLeafSaltHex(req.id, "buyer");
  const walletCommitmentHex = computeBuyerWalletCommitmentHex(walletAddress, walletSalt);

  const acceptedOffer =
    req.offers.find((o) => o.status === "accepted") ?? req.offers[0] ?? null;

  const gpuModel = acceptedOffer ? acceptedOffer.gpuModel : req.preferredGpuModel;
  const gpuCount = acceptedOffer ? acceptedOffer.gpuCount : req.gpuCount;
  const vramPerGpuGb = acceptedOffer ? acceptedOffer.vramPerGpuGb : req.minVramGb;
  const hourlyPriceUsd = acceptedOffer ? acceptedOffer.hourlyPriceUsd : 0;
  const totalUsd = acceptedOffer ? acceptedOffer.totalEstimatedCostUsd : 0;
  const feeUsd = Number(((totalUsd * req.deskFeeBps) / 10_000).toFixed(2));
  const gpuHours = Number((req.rentalDurationHours * gpuCount).toFixed(2));

  const claims: ComputeReceiptClaimsMap = {
    identity: {
      receiptCode,
      sourceKind: "desk_procurement",
      sourceId: req.id,
      sourceCode: req.requestCode,
      chainId: SOLANA_CHAIN_ID,
      issuedAt: req.updatedAt || req.createdAt,
    },
    buyer: {
      walletCommitmentHex,
      disclosedWallet: options?.discloseWallet ? walletAddress.trim() : null,
      holderTier: req.holderTier,
    },
    hardware: {
      provider: acceptedOffer ? acceptedOffer.provider : "Multi-Cloud RFQ",
      gpuModel,
      gpuCount,
      vramPerGpuGb,
      region: acceptedOffer ? acceptedOffer.region : req.regionPreference || "Global",
    },
    workload: {
      dockerImage: req.workloadCategory || "Confidential Compute Workload",
      imageDigestHex: computeImageReferenceDigestHex(
        `desk:${req.requestCode}:${req.workloadCategory || "private"}`
      ),
      runtype: "non_custodial_rfq",
      diskGb: 0,
    },
    telemetry: {
      quotedDurationHours: req.rentalDurationHours,
      activeHours: req.status === "accepted" || req.status === "closed" ? req.rentalDurationHours : 0,
      activeGpuHours: gpuHours,
      leaseStartsAt: req.preferredStartDate,
      leaseExpiresAt: null,
      terminatedAt: null,
      executionStatus: req.status,
    },
    settlement: {
      paymentAsset: req.settlementAsset,
      paymentAmountFormatted: totalUsd > 0 ? `${totalUsd.toFixed(2)} USD eq.` : "Sealed RFQ",
      hourlyPriceUsd,
      totalUsd,
      platformFeeBps: req.deskFeeBps,
      platformFeeUsd: feeUsd,
      txHash: null,
      escrowContract: null,
      escrowLeaseId: null,
    },
    attestation: {
      enclaveMode:
        gpuModel.includes("H100") || gpuModel.includes("H200") || gpuModel.includes("B200")
          ? "nvidia_cc_tee"
          : "standard_container",
      teeVendor:
        gpuModel.includes("H100") || gpuModel.includes("H200") || gpuModel.includes("B200")
          ? "Nvidia Confidential Computing Ready"
          : null,
      hardwareQuoteDigestHex: null,
      ccVerified: false,
    },
    zk_link: {
      zkSolvabilityCommitmentHex: options?.zkPedersenCommitmentHex ?? null,
      zkFloorUsd: options?.zkFloorUsd ?? null,
    },
  };

  return signClaimsIntoComputeReceipt({
    receiptCode,
    saltSeed: `desk:${req.id}`,
    claims,
  });
}

/**
 * Generates a deterministic reference receipt signed by the live Veyoph Ed25519
 * authority so developers, auditors, and AI agents can immediately test verification,
 * tamper detection, and selective leaf redaction on /verify.
 */
export function issueReferenceSampleComputeReceipt(): VeyophComputeReceiptV1 {
  const sampleId = "00000000-0000-4000-8000-000000000404";
  const receiptCode = "RCP-2026-REF00404";
  const walletSalt = deriveDeterministicLeafSaltHex(sampleId, "buyer");
  const sampleWallet = "AAnTzTi166jwGtMUKQVxcYLbWmPEkTu9uzMfbhVncPbs";
  const dockerImage =
    "nvcr.io/nvidia/pytorch:24.10-py3@sha256:6b2d8f9e4a11c3d7b5028a0f4412e8c901d72f3a8e94b1c5d6f0a2b3c4d5e6f7";
  const teeQuoteSample =
    "NVIDIA-NRAS-EAT-V1|GPU:GH100-H100-SXM-80GB|CC_MODE:ON|DBG:DISABLED|SEV_SNP:1.55";

  const claims: ComputeReceiptClaimsMap = {
    identity: {
      receiptCode,
      sourceKind: "reference_vector",
      sourceId: sampleId,
      sourceCode: "VRN-REF404",
      chainId: SOLANA_CHAIN_ID,
      issuedAt: "2026-12-06T12:00:00.000Z",
    },
    buyer: {
      walletCommitmentHex: computeBuyerWalletCommitmentHex(sampleWallet, walletSalt),
      disclosedWallet: null,
      holderTier: "priority",
    },
    hardware: {
      provider: "Vast.ai",
      gpuModel: "H100 SXM",
      gpuCount: 4,
      vramPerGpuGb: 80,
      region: "EU-NO (Oslo)",
    },
    workload: {
      dockerImage,
      imageDigestHex: computeImageReferenceDigestHex(dockerImage),
      runtype: "ssh_direct",
      diskGb: 320,
    },
    telemetry: {
      quotedDurationHours: 12,
      activeHours: 12,
      activeGpuHours: 48,
      leaseStartsAt: "2026-12-06T00:00:00.000Z",
      leaseExpiresAt: "2026-12-06T12:00:00.000Z",
      terminatedAt: "2026-12-06T12:00:00.000Z",
      executionStatus: "completed_reference",
    },
    settlement: {
      paymentAsset: "USDC",
      paymentAmountFormatted: "113.19",
      hourlyPriceUsd: 9.4,
      totalUsd: 113.19,
      platformFeeBps: 35,
      platformFeeUsd: 0.39,
      txHash: "4vJ9JU1bJJE96FWSJKvHsmmFADCg4gpZQff4P3bkLKiS7t9k8W1X5vN2pQ6zR3mD9yH4cB8wF1eK7uL2aX6nV9qP",
      escrowContract: "DQvAhqSVGn2EESR4kKo3EedvQtFUeAGNwxDRVf5t2993",
      escrowLeaseId: computeRentalLeaseId("VRN-REF404"),
    },
    attestation: {
      enclaveMode: "nvidia_cc_tee",
      teeVendor: "Nvidia Hopper CC + AMD SEV-SNP",
      hardwareQuoteDigestHex: `0x${bytesToHex(sha256(utf8ToBytes(teeQuoteSample)))}`,
      ccVerified: true,
    },
    zk_link: {
      zkSolvabilityCommitmentHex:
        "0x0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798",
      zkFloorUsd: 100,
    },
  };

  return signClaimsIntoComputeReceipt({
    receiptCode,
    saltSeed: `reference:${sampleId}`,
    claims,
  });
}

export function verifyReceiptAgainstServerAuthority(receipt: VeyophComputeReceiptV1) {
  const authority = getAuthorityPublicKey("compute-receipt");
  return verifyComputeReceiptV1(receipt, {
    expectedIssuerPublicKeyHex: authority.publicKeyHex,
  });
}
