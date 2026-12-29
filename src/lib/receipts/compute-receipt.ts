import { ed25519 } from "@noble/curves/ed25519";
import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils";

/**
 * Veyoph Phase 04: Cryptographic Compute Receipts (v1)
 *
 * Portable, offline-verifiable cryptographic receipt binding:
 *   0. identity    (receiptCode, sourceKind, sourceCode, chainId, issuedAt)
 *   1. buyer       (walletCommitmentHex, disclosedWallet, holderTier)
 *   2. hardware    (provider, gpuModel, gpuCount, vramPerGpuGb, region)
 *   3. workload    (dockerImage, imageDigestHex, runtype, diskGb)
 *   4. telemetry   (quotedDurationHours, activeHours, activeGpuHours, leaseStartsAt, leaseExpiresAt, terminatedAt, executionStatus)
 *   5. settlement  (paymentAsset, paymentAmountFormatted, hourlyPriceUsd, totalUsd, platformFeeBps, platformFeeUsd, txHash, escrowContract, escrowLeaseId)
 *   6. attestation (enclaveMode, teeVendor, hardwareQuoteDigestHex, ccVerified)
 *   7. zk_link     (zkSolvabilityCommitmentHex, zkFloorUsd)
 *
 * Each leaf i in 0..7 hashes to SHA-256("veyoph:receipt:leaf:v1|" + slot + "|" + canonicalJson(payload)).
 * Supports selective disclosure: any leaf payload can be replaced by null while retaining
 * its 32-byte leafHashHex, preserving the 8-leaf SHA-256 Merkle root and Ed25519 signature.
 */

export const COMPUTE_RECEIPT_SCHEME = "veyoph-compute-receipt-merkle-ed25519-v1" as const;

export const RECEIPT_LEAF_SLOTS = [
  "identity",
  "buyer",
  "hardware",
  "workload",
  "telemetry",
  "settlement",
  "attestation",
  "zk_link",
] as const;

export type ReceiptLeafSlot = (typeof RECEIPT_LEAF_SLOTS)[number];

export interface ReceiptIdentityClaim {
  receiptCode: string;
  sourceKind: "crypto_rental" | "desk_procurement" | "reference_vector";
  sourceId: string;
  sourceCode: string;
  chainId: number;
  issuedAt: string;
}

export interface ReceiptBuyerClaim {
  walletCommitmentHex: string;
  disclosedWallet: string | null;
  holderTier: "open" | "verified" | "priority" | "institutional";
}

export interface ReceiptHardwareClaim {
  provider: string;
  gpuModel: string;
  gpuCount: number;
  vramPerGpuGb: number;
  region: string;
}

export interface ReceiptWorkloadClaim {
  dockerImage: string;
  imageDigestHex: string;
  runtype: string;
  diskGb: number;
}

export interface ReceiptTelemetryClaim {
  quotedDurationHours: number;
  activeHours: number;
  activeGpuHours: number;
  leaseStartsAt: string | null;
  leaseExpiresAt: string | null;
  terminatedAt: string | null;
  executionStatus: string;
}

export interface ReceiptSettlementClaim {
  paymentAsset: string;
  paymentAmountFormatted: string;
  hourlyPriceUsd: number;
  totalUsd: number;
  platformFeeBps: number;
  platformFeeUsd: number;
  txHash: string | null;
  escrowContract: string | null;
  escrowLeaseId: string | null;
}

export interface ReceiptAttestationClaim {
  enclaveMode: "standard_container" | "nvidia_cc_tee" | "amd_sev_snp" | "intel_tdx";
  teeVendor: string | null;
  hardwareQuoteDigestHex: string | null;
  ccVerified: boolean;
}

export interface ReceiptZkLinkClaim {
  zkSolvabilityCommitmentHex: string | null;
  zkFloorUsd: number | null;
}

export interface ComputeReceiptClaimsMap {
  identity: ReceiptIdentityClaim;
  buyer: ReceiptBuyerClaim;
  hardware: ReceiptHardwareClaim;
  workload: ReceiptWorkloadClaim;
  telemetry: ReceiptTelemetryClaim;
  settlement: ReceiptSettlementClaim;
  attestation: ReceiptAttestationClaim;
  zk_link: ReceiptZkLinkClaim;
}

export interface ComputeReceiptLeafEntry<K extends ReceiptLeafSlot = ReceiptLeafSlot> {
  index: number;
  slot: K;
  redacted: boolean;
  leafSaltHex: string | null;
  claim: ComputeReceiptClaimsMap[K] | null;
  leafHashHex: string;
}

export interface VeyophComputeReceiptV1 {
  scheme: typeof COMPUTE_RECEIPT_SCHEME;
  version: 1;
  receiptCode: string;
  merkleRootHex: string;
  merkleLevelsHex: string[][];
  leaves: [
    ComputeReceiptLeafEntry<"identity">,
    ComputeReceiptLeafEntry<"buyer">,
    ComputeReceiptLeafEntry<"hardware">,
    ComputeReceiptLeafEntry<"workload">,
    ComputeReceiptLeafEntry<"telemetry">,
    ComputeReceiptLeafEntry<"settlement">,
    ComputeReceiptLeafEntry<"attestation">,
    ComputeReceiptLeafEntry<"zk_link">,
  ];
  signature: {
    algorithm: "Ed25519";
    signingMessage: string;
    issuerKeyId: string;
    issuerPublicKeyHex: string;
    signatureHex: string;
  };
}

export interface ComputeReceiptVerificationResult {
  valid: boolean;
  signatureValid: boolean;
  merkleRootValid: boolean;
  signingMessageValid: boolean;
  issuerKeyMatchesServer?: boolean;
  receiptCode: string;
  merkleRootHex: string;
  computedMerkleRootHex: string;
  disclosedLeafCount: number;
  redactedLeafSlots: ReceiptLeafSlot[];
  verifiedLeafSlots: ReceiptLeafSlot[];
  tamperedLeafSlots: ReceiptLeafSlot[];
  summary: {
    provider: string | null;
    gpuSpec: string | null;
    activeGpuHours: number | null;
    totalUsd: number | null;
    paymentAsset: string | null;
    txHash: string | null;
    enclaveMode: string | null;
  };
  errorCode?: string;
  errorMessage?: string;
}

function canonicalizeJsonValue(val: unknown): string {
  if (val === null || val === undefined) return "null";
  if (typeof val === "number") {
    if (!Number.isFinite(val)) return "null";
    return JSON.stringify(val);
  }
  if (typeof val === "boolean" || typeof val === "string") {
    return JSON.stringify(val);
  }
  if (Array.isArray(val)) {
    return `[${val.map((item) => canonicalizeJsonValue(item)).join(",")}]`;
  }
  if (typeof val === "object") {
    const record = val as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    const pairs = keys.map(
      (k) => `${JSON.stringify(k)}:${canonicalizeJsonValue(record[k])}`
    );
    return `{${pairs.join(",")}}`;
  }
  return "null";
}

export function computeImageReferenceDigestHex(dockerImage: string): string {
  const normalized = dockerImage.trim();
  const shaMatch = normalized.match(/@sha256:([0-9a-fA-F]{64})$/);
  if (shaMatch?.[1]) {
    return `0x${shaMatch[1].toLowerCase()}`;
  }
  const digest = sha256(utf8ToBytes(`veyoph:oci-image-ref:v1|${normalized}`));
  return `0x${bytesToHex(digest)}`;
}

export function computeBuyerWalletCommitmentHex(
  walletAddress: string,
  saltHex: string
): string {
  const cleanWallet = walletAddress.trim();
  const cleanSalt = saltHex.trim().toLowerCase().replace(/^0x/, "");
  const digest = sha256(
    utf8ToBytes(`veyoph:receipt:wallet-commit:v1|${cleanWallet}|${cleanSalt}`)
  );
  return `0x${bytesToHex(digest)}`;
}

export function computeReceiptLeafHashHex<K extends ReceiptLeafSlot>(params: {
  slot: K;
  leafSaltHex: string;
  claim: ComputeReceiptClaimsMap[K];
}): string {
  const cleanSalt = params.leafSaltHex.trim().toLowerCase().replace(/^0x/, "");
  const canonicalClaim = canonicalizeJsonValue(params.claim);
  const preimage = `veyoph:receipt:leaf:v1|${params.slot}|${cleanSalt}|${canonicalClaim}`;
  return `0x${bytesToHex(sha256(utf8ToBytes(preimage)))}`;
}

export function hashMerklePairHex(leftHex: string, rightHex: string): string {
  const cleanL = leftHex.trim().toLowerCase().replace(/^0x/, "");
  const cleanR = rightHex.trim().toLowerCase().replace(/^0x/, "");
  if (!/^[0-9a-f]{64}$/.test(cleanL) || !/^[0-9a-f]{64}$/.test(cleanR)) {
    throw new Error("Merkle node hash must be 32 bytes (64 hex chars).");
  }
  const combined = new Uint8Array(65);
  combined[0] = 0x01;
  combined.set(hexToBytes(cleanL), 1);
  combined.set(hexToBytes(cleanR), 33);
  return `0x${bytesToHex(sha256(combined))}`;
}

export function buildEightLeafMerkleTree(leafHashesHex: string[]): {
  rootHex: string;
  levelsHex: string[][];
} {
  if (leafHashesHex.length !== 8) {
    throw new Error("Veyoph Compute Receipt v1 requires exactly 8 Merkle leaves.");
  }
  const level0 = leafHashesHex.map((h) => `0x${h.trim().toLowerCase().replace(/^0x/, "")}`);
  const level1 = [
    hashMerklePairHex(level0[0]!, level0[1]!),
    hashMerklePairHex(level0[2]!, level0[3]!),
    hashMerklePairHex(level0[4]!, level0[5]!),
    hashMerklePairHex(level0[6]!, level0[7]!),
  ];
  const level2 = [
    hashMerklePairHex(level1[0]!, level1[1]!),
    hashMerklePairHex(level1[2]!, level1[3]!),
  ];
  const rootHex = hashMerklePairHex(level2[0]!, level2[1]!);

  return {
    rootHex,
    levelsHex: [level0, level1, level2, [rootHex]],
  };
}

export function buildReceiptSigningMessage(params: {
  receiptCode: string;
  merkleRootHex: string;
  issuerKeyId: string;
}): string {
  return [
    COMPUTE_RECEIPT_SCHEME,
    `receipt:${params.receiptCode}`,
    `merkle_root:${params.merkleRootHex.toLowerCase()}`,
    `key_id:${params.issuerKeyId}`,
  ].join("|");
}

/**
 * Redacts selected leaf claims for privacy-preserving sharing while keeping
 * their salted SHA-256 leaf hashes so the Merkle root and Ed25519 signature remain valid.
 */
export function redactComputeReceiptLeaves(
  receipt: VeyophComputeReceiptV1,
  slotsToRedact: ReceiptLeafSlot[]
): VeyophComputeReceiptV1 {
  const redactSet = new Set<ReceiptLeafSlot>(slotsToRedact);
  const nextLeaves = receipt.leaves.map((entry) => {
    if (!redactSet.has(entry.slot)) {
      return { ...entry };
    }
    return {
      index: entry.index,
      slot: entry.slot,
      redacted: true,
      leafSaltHex: null,
      claim: null,
      leafHashHex: entry.leafHashHex,
    };
  }) as VeyophComputeReceiptV1["leaves"];

  return {
    ...receipt,
    leaves: nextLeaves,
  };
}

/**
 * Verifies any VeyophComputeReceiptV1 (full or selectively redacted) in Browser, Node, or Worker.
 */
export function verifyComputeReceiptV1(
  receipt: VeyophComputeReceiptV1,
  options?: {
    expectedIssuerPublicKeyHex?: string;
  }
): ComputeReceiptVerificationResult {
  const emptySummary = {
    provider: null,
    gpuSpec: null,
    activeGpuHours: null,
    totalUsd: null,
    paymentAsset: null,
    txHash: null,
    enclaveMode: null,
  };

  try {
    if (
      !receipt ||
      receipt.scheme !== COMPUTE_RECEIPT_SCHEME ||
      receipt.version !== 1 ||
      !Array.isArray(receipt.leaves) ||
      receipt.leaves.length !== 8
    ) {
      return {
        valid: false,
        signatureValid: false,
        merkleRootValid: false,
        signingMessageValid: false,
        receiptCode: String(receipt?.receiptCode ?? ""),
        merkleRootHex: String(receipt?.merkleRootHex ?? ""),
        computedMerkleRootHex: "",
        disclosedLeafCount: 0,
        redactedLeafSlots: [],
        verifiedLeafSlots: [],
        tamperedLeafSlots: [],
        summary: emptySummary,
        errorCode: "UNSUPPORTED_RECEIPT_FORMAT",
        errorMessage: "Receipt must conform to veyoph-compute-receipt-merkle-ed25519-v1 with 8 leaves.",
      };
    }

    const redactedLeafSlots: ReceiptLeafSlot[] = [];
    const verifiedLeafSlots: ReceiptLeafSlot[] = [];
    const tamperedLeafSlots: ReceiptLeafSlot[] = [];
    const effectiveLeafHashes: string[] = [];

    for (let i = 0; i < 8; i++) {
      const expectedSlot = RECEIPT_LEAF_SLOTS[i]!;
      const leaf = receipt.leaves[i];
      if (!leaf || leaf.index !== i || leaf.slot !== expectedSlot) {
        return {
          valid: false,
          signatureValid: false,
          merkleRootValid: false,
          signingMessageValid: false,
          receiptCode: receipt.receiptCode,
          merkleRootHex: receipt.merkleRootHex,
          computedMerkleRootHex: "",
          disclosedLeafCount: verifiedLeafSlots.length,
          redactedLeafSlots,
          verifiedLeafSlots,
          tamperedLeafSlots: [expectedSlot],
          summary: emptySummary,
          errorCode: "INVALID_LEAF_ORDER",
          errorMessage: `Leaf slot at index ${i} must be "${expectedSlot}".`,
        };
      }

      if (leaf.redacted) {
        if (!/^0x[0-9a-fA-F]{64}$/.test(leaf.leafHashHex)) {
          tamperedLeafSlots.push(expectedSlot);
          effectiveLeafHashes.push("0x" + "0".repeat(64));
        } else {
          redactedLeafSlots.push(expectedSlot);
          effectiveLeafHashes.push(leaf.leafHashHex.toLowerCase());
        }
      } else {
        if (!leaf.claim || !leaf.leafSaltHex) {
          tamperedLeafSlots.push(expectedSlot);
          effectiveLeafHashes.push("0x" + "0".repeat(64));
        } else {
          const recomputedHash = computeReceiptLeafHashHex({
            slot: expectedSlot,
            leafSaltHex: leaf.leafSaltHex,
            claim: leaf.claim as never,
          });
          effectiveLeafHashes.push(recomputedHash);
          if (recomputedHash.toLowerCase() === leaf.leafHashHex.toLowerCase()) {
            verifiedLeafSlots.push(expectedSlot);
          } else {
            tamperedLeafSlots.push(expectedSlot);
          }
        }
      }
    }

    const tree = buildEightLeafMerkleTree(effectiveLeafHashes);
    const merkleRootValid =
      tamperedLeafSlots.length === 0 &&
      tree.rootHex.toLowerCase() === receipt.merkleRootHex.toLowerCase();

    const expectedSigningMessage = buildReceiptSigningMessage({
      receiptCode: receipt.receiptCode,
      merkleRootHex: receipt.merkleRootHex,
      issuerKeyId: receipt.signature?.issuerKeyId ?? "",
    });

    const signingMessageValid =
      receipt.signature?.signingMessage === expectedSigningMessage;

    let signatureValid = false;
    try {
      const cleanSig = (receipt.signature?.signatureHex ?? "").trim().replace(/^0x/i, "");
      const cleanPub = (receipt.signature?.issuerPublicKeyHex ?? "")
        .trim()
        .replace(/^0x/i, "");
      if (cleanSig.length === 128 && cleanPub.length === 64 && signingMessageValid) {
        signatureValid = ed25519.verify(
          hexToBytes(cleanSig),
          utf8ToBytes(expectedSigningMessage),
          hexToBytes(cleanPub)
        );
      }
    } catch {
      signatureValid = false;
    }

    const issuerKeyMatchesServer = options?.expectedIssuerPublicKeyHex
      ? receipt.signature?.issuerPublicKeyHex?.toLowerCase() ===
        options.expectedIssuerPublicKeyHex.toLowerCase()
      : undefined;

    const hw = receipt.leaves[2].claim;
    const tel = receipt.leaves[4].claim;
    const set = receipt.leaves[5].claim;
    const att = receipt.leaves[6].claim;

    const summary = {
      provider: hw ? hw.provider : null,
      gpuSpec: hw ? `${hw.gpuCount}x ${hw.gpuModel} (${hw.vramPerGpuGb} GB)` : null,
      activeGpuHours: tel ? tel.activeGpuHours : null,
      totalUsd: set ? set.totalUsd : null,
      paymentAsset: set ? set.paymentAsset : null,
      txHash: set ? set.txHash : null,
      enclaveMode: att ? att.enclaveMode : null,
    };

    const allValid =
      merkleRootValid &&
      signingMessageValid &&
      signatureValid &&
      (issuerKeyMatchesServer === undefined || issuerKeyMatchesServer);

    if (!allValid) {
      let errorCode = "VERIFICATION_FAILED";
      let errorMessage = "Receipt cryptographic verification failed.";
      if (tamperedLeafSlots.length > 0) {
        errorCode = "LEAF_TAMPERED";
        errorMessage = `Tampered leaf payload detected in: ${tamperedLeafSlots.join(", ")}.`;
      } else if (!merkleRootValid) {
        errorCode = "MERKLE_ROOT_MISMATCH";
        errorMessage = "Recomputed 8-leaf SHA-256 Merkle root does not match signed root.";
      } else if (!signatureValid) {
        errorCode = "INVALID_ED25519_SIGNATURE";
        errorMessage = "Ed25519 signature failed verification against issuer public key.";
      } else if (issuerKeyMatchesServer === false) {
        errorCode = "UNTRUSTED_ISSUER_KEY";
        errorMessage = "Signature is mathematically valid, but issuer key does not match Veyoph authority.";
      }

      return {
        valid: false,
        signatureValid,
        merkleRootValid,
        signingMessageValid,
        issuerKeyMatchesServer,
        receiptCode: receipt.receiptCode,
        merkleRootHex: receipt.merkleRootHex,
        computedMerkleRootHex: tree.rootHex,
        disclosedLeafCount: verifiedLeafSlots.length,
        redactedLeafSlots,
        verifiedLeafSlots,
        tamperedLeafSlots,
        summary,
        errorCode,
        errorMessage,
      };
    }

    return {
      valid: true,
      signatureValid: true,
      merkleRootValid: true,
      signingMessageValid: true,
      issuerKeyMatchesServer,
      receiptCode: receipt.receiptCode,
      merkleRootHex: receipt.merkleRootHex,
      computedMerkleRootHex: tree.rootHex,
      disclosedLeafCount: verifiedLeafSlots.length,
      redactedLeafSlots,
      verifiedLeafSlots,
      tamperedLeafSlots: [],
      summary,
    };
  } catch (err) {
    return {
      valid: false,
      signatureValid: false,
      merkleRootValid: false,
      signingMessageValid: false,
      receiptCode: String(receipt?.receiptCode ?? ""),
      merkleRootHex: String(receipt?.merkleRootHex ?? ""),
      computedMerkleRootHex: "",
      disclosedLeafCount: 0,
      redactedLeafSlots: [],
      verifiedLeafSlots: [],
      tamperedLeafSlots: [],
      summary: emptySummary,
      errorCode: "RECEIPT_PARSE_ERROR",
      errorMessage: err instanceof Error ? err.message : "Failed to parse receipt.",
    };
  }
}
