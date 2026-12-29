import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { decryptSensitiveField, encryptSensitiveField } from "@/lib/crypto";
import { verifySolanaMessageSignature } from "@/lib/crypto/solana-ed25519";
import {
  getRepository,
  type AnonymizedSupplierRfqRow,
  type StoredSupplierProfileRow,
  type SupplierDashboardBidItem,
  type SupplierNetworkStats,
} from "@/lib/db/repository";
import { getServerConfig } from "@/lib/env";
import { getWalletTokenStanding } from "@/lib/token-utility";

const SUPPLIER_CONTACT_AAD = "veyoph:supplier-contact:v1";
const SUPPLIER_BID_NOTES_AAD_PREFIX = "veyoph:supplier-bid-note:";

export const UpsertSupplierProfileSchema = z.object({
  supplierSlug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$/,
      "Slug must be 3 to 48 lowercase alphanumeric characters or hyphens."
    ),
  displayName: z.string().trim().min(2).max(80),
  organizationType: z.enum([
    "bare_metal_dc",
    "neocloud_operator",
    "enterprise_surplus",
    "independent_cluster",
  ]),
  primaryRegions: z.array(z.string().trim().min(2).max(40)).min(1).max(12),
  hardwareModels: z.array(z.string().trim().min(2).max(60)).min(1).max(20),
  endpointUrl: z.string().trim().url().max(300),
  contactHandle: z.string().trim().max(120).optional().default(""),
});

export const SubmitSupplierSealedBidSchema = z.object({
  requestId: z.string().uuid(),
  gpuModel: z.string().trim().min(2).max(80),
  gpuCount: z.number().int().min(1).max(512),
  vramPerGpuGb: z.number().min(4).max(2048),
  interconnect: z.string().trim().min(2).max(60).default("PCIe Gen5"),
  slaUptimePct: z.number().min(90).max(100).default(99.9),
  hourlyPriceUsd: z.number().positive().max(100_000),
  durationHours: z.number().int().min(1).max(8760),
  region: z.string().trim().min(2).max(60),
  provisioningUrl: z.string().trim().url().max(300),
  commitmentHash: z
    .string()
    .trim()
    .regex(/^0x[a-fA-F0-9]{64}$/)
    .optional(),
  bidSalt: z.string().trim().min(8).max(128).optional(),
  signedMessage: z.string().max(2000).optional(),
  bidSignature: z
    .string()
    .trim()
    .min(64)
    .max(200)
    .optional(),
  deliveryNotes: z.string().trim().max(500).optional().default(""),
});

export class SupplierPortalError extends Error {
  public readonly code: string;
  public readonly statusCode: number;

  constructor(code: string, message: string, statusCode = 400) {
    super(message);
    this.name = "SupplierPortalError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export interface SupplierProfileView {
  id: string;
  walletAddress: string;
  supplierSlug: string;
  displayName: string;
  organizationType: StoredSupplierProfileRow["organization_type"];
  primaryRegions: string[];
  hardwareModels: string[];
  endpointUrl: string;
  contactHandle: string | null;
  verifiedSplTier: StoredSupplierProfileRow["verified_spl_tier"];
  status: StoredSupplierProfileRow["status"];
  createdAt: string;
}

export interface SupplierPortalOverview {
  rfqs: AnonymizedSupplierRfqRow[];
  stats: SupplierNetworkStats;
  profile: SupplierProfileView | null;
  bids: Array<{
    id: string;
    bidCode: string;
    requestId: string;
    requestCode: string;
    requestStatus: string;
    offerStatus: string;
    gpuModel: string;
    gpuCount: number;
    vramPerGpuGb: number;
    interconnect: string;
    slaUptimePct: number;
    hourlyPriceUsd: number;
    totalEstimatedCostUsd: number;
    region: string;
    provisioningUrl: string;
    commitmentHash: string;
    walletSigned: boolean;
    createdAt: string;
  }>;
}

function generateBidCode(): string {
  return `SBD-${randomBytes(3).toString("hex").toUpperCase()}`;
}

export function computeSealedBidCommitment(params: {
  supplierWallet: string;
  requestId: string;
  gpuModel: string;
  gpuCount: number;
  hourlyPriceUsd: number;
  totalEstimatedCostUsd: number;
  salt: string;
}): string {
  const canonical = JSON.stringify({
    v: 1,
    supplier: params.supplierWallet.trim(),
    requestId: params.requestId,
    gpuModel: params.gpuModel,
    gpuCount: params.gpuCount,
    hourlyPriceUsd: Number(params.hourlyPriceUsd.toFixed(6)),
    totalEstimatedCostUsd: Number(params.totalEstimatedCostUsd.toFixed(2)),
    salt: params.salt,
  });
  return `0x${createHash("sha256").update(canonical, "utf8").digest("hex")}`;
}

function mapProfileView(
  row: StoredSupplierProfileRow,
  encryptionKey: string
): SupplierProfileView {
  let contactHandle: string | null = null;
  if (row.contact_handle_encrypted && encryptionKey) {
    try {
      contactHandle = decryptSensitiveField(
        row.contact_handle_encrypted,
        encryptionKey,
        SUPPLIER_CONTACT_AAD
      );
    } catch {
      contactHandle = null;
    }
  }
  return {
    id: row.id,
    walletAddress: row.wallet_address,
    supplierSlug: row.supplier_slug,
    displayName: row.display_name,
    organizationType: row.organization_type,
    primaryRegions: row.primary_regions,
    hardwareModels: row.hardware_models,
    endpointUrl: row.endpoint_url,
    contactHandle,
    verifiedSplTier: row.verified_spl_tier,
    status: row.status,
    createdAt: row.created_at,
  };
}

function mapBidItem(item: SupplierDashboardBidItem) {
  return {
    id: item.bid.id,
    bidCode: item.bid.bid_code,
    requestId: item.bid.request_id,
    requestCode: item.request_code,
    requestStatus: item.request_status,
    offerStatus: item.offer_status,
    gpuModel: item.bid.gpu_model,
    gpuCount: item.bid.gpu_count,
    vramPerGpuGb: item.bid.vram_per_gpu_gb,
    interconnect: item.bid.interconnect,
    slaUptimePct: item.bid.sla_uptime_pct,
    hourlyPriceUsd: item.bid.hourly_price_usd,
    totalEstimatedCostUsd: item.bid.total_estimated_cost_usd,
    region: item.bid.region,
    provisioningUrl: item.bid.provisioning_url,
    commitmentHash: item.bid.commitment_hash,
    walletSigned: Boolean(item.bid.bid_signature),
    createdAt: item.bid.created_at,
  };
}

export async function getSupplierPortalOverview(actor?: {
  userId: string;
  walletAddress: string;
} | null): Promise<SupplierPortalOverview> {
  const cfg = getServerConfig();
  const repo = getRepository();

  if (!repo.isConfigured()) {
    return {
      rfqs: [],
      stats: { active_suppliers: 0, total_sealed_bids: 0, open_rfqs: 0 },
      profile: null,
      bids: [],
    };
  }

  const [rfqFeed, dashboard] = await Promise.all([
    repo.listAnonymizedRfqsForSuppliers(actor?.userId ?? null),
    actor
      ? repo.getSupplierDashboard(actor.userId)
      : Promise.resolve({ profile: null, bids: [] }),
  ]);

  return {
    rfqs: rfqFeed.rfqs,
    stats: rfqFeed.stats,
    profile: dashboard.profile
      ? mapProfileView(dashboard.profile, cfg.fieldEncryptionKey)
      : null,
    bids: dashboard.bids.map(mapBidItem),
  };
}

export async function registerOrUpdateSupplierProfile(
  actor: { userId: string; walletAddress: string },
  rawInput: unknown
): Promise<SupplierProfileView> {
  const parsed = UpsertSupplierProfileSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new SupplierPortalError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message || "Invalid supplier profile fields.",
      400
    );
  }
  const input = parsed.data;
  const cfg = getServerConfig();
  if (!cfg.capabilities.encryptionConfigured) {
    throw new SupplierPortalError(
      "ENCRYPTION_UNCONFIGURED",
      "Server field encryption is not configured.",
      503
    );
  }

  const standing = await getWalletTokenStanding(actor.walletAddress);
  const contactEncrypted = input.contactHandle
    ? encryptSensitiveField(
        input.contactHandle,
        cfg.fieldEncryptionKey,
        SUPPLIER_CONTACT_AAD
      )
    : null;

  const repo = getRepository();
  const res = await repo.upsertSupplierProfile({
    userId: actor.userId,
    walletAddress: actor.walletAddress.trim(),
    supplierSlug: input.supplierSlug,
    displayName: input.displayName,
    organizationType: input.organizationType,
    primaryRegions: input.primaryRegions,
    hardwareModels: input.hardwareModels,
    endpointUrl: input.endpointUrl,
    contactHandleEncrypted: contactEncrypted,
    verifiedSplTier: standing.tier.id,
  });

  if (!res.ok || !res.profile) {
    if (res.code === "SLUG_TAKEN") {
      throw new SupplierPortalError(
        "SLUG_TAKEN",
        "That supplier slug is already claimed by another verified operator.",
        409
      );
    }
    throw new SupplierPortalError(
      res.code || "PROFILE_UPSERT_FAILED",
      "Unable to save supplier profile.",
      400
    );
  }

  return mapProfileView(res.profile, cfg.fieldEncryptionKey);
}

export async function submitVerifiedSupplierSealedBid(
  actor: { userId: string; walletAddress: string },
  rawInput: unknown
) {
  const parsed = SubmitSupplierSealedBidSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new SupplierPortalError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message || "Invalid sealed bid payload.",
      400
    );
  }
  const input = parsed.data;
  const cfg = getServerConfig();
  if (!cfg.capabilities.encryptionConfigured) {
    throw new SupplierPortalError(
      "ENCRYPTION_UNCONFIGURED",
      "Server field encryption is not configured.",
      503
    );
  }

  const totalEstimatedCostUsd =
    Math.round(input.hourlyPriceUsd * input.durationHours * 100) / 100;

  const salt = input.bidSalt || randomBytes(16).toString("hex");
  const computedCommitment = computeSealedBidCommitment({
    supplierWallet: actor.walletAddress,
    requestId: input.requestId,
    gpuModel: input.gpuModel,
    gpuCount: input.gpuCount,
    hourlyPriceUsd: input.hourlyPriceUsd,
    totalEstimatedCostUsd,
    salt,
  });
  const commitmentHash = (input.commitmentHash || computedCommitment).toLowerCase();

  if (input.bidSignature && input.signedMessage) {
    const validSig = verifySolanaMessageSignature({
      address: actor.walletAddress.trim(),
      message: input.signedMessage,
      signature: input.bidSignature,
    });

    if (!validSig) {
      throw new SupplierPortalError(
        "INVALID_BID_SIGNATURE",
        "Cryptographic Ed25519 Solana signature verification failed for this sealed bid.",
        400
      );
    }
  }

  const bidCode = generateBidCode();
  const repo = getRepository();
  const dashboard = await repo.getSupplierDashboard(actor.userId);
  if (!dashboard.profile) {
    throw new SupplierPortalError(
      "SUPPLIER_NOT_REGISTERED",
      "Complete your Supplier Profile before submitting sealed hardware bids.",
      403
    );
  }

  const deliveryNotesEncrypted = input.deliveryNotes
    ? encryptSensitiveField(
        input.deliveryNotes,
        cfg.fieldEncryptionKey,
        `${SUPPLIER_BID_NOTES_AAD_PREFIX}${input.requestId}`
      )
    : null;

  const buyerSummaryParts = [
    `Sealed Supplier Bid ${bidCode} from ${dashboard.profile.display_name}`,
    `${input.interconnect}`,
    `${input.slaUptimePct.toFixed(2)}% SLA`,
    `Commitment ${commitmentHash.slice(0, 12)}...`,
  ];
  if (input.bidSignature) {
    buyerSummaryParts.push("Ed25519 Solana Wallet Signed");
  }
  if (input.deliveryNotes) {
    buyerSummaryParts.push(input.deliveryNotes);
  }

  const buyerOfferNotesEncrypted = encryptSensitiveField(
    buyerSummaryParts.join(" · "),
    cfg.fieldEncryptionKey,
    `veyoph:offer-note:${input.requestId}`
  );

  const submitted = await repo.submitSupplierSealedBid({
    userId: actor.userId,
    bidCode,
    requestId: input.requestId,
    gpuModel: input.gpuModel,
    gpuCount: input.gpuCount,
    vramPerGpuGb: input.vramPerGpuGb,
    interconnect: input.interconnect,
    slaUptimePct: input.slaUptimePct,
    hourlyPriceUsd: input.hourlyPriceUsd,
    totalEstimatedCostUsd,
    region: input.region,
    provisioningUrl: input.provisioningUrl,
    commitmentHash,
    bidSignature: input.bidSignature ?? null,
    deliveryNotesEncrypted,
    buyerOfferNotesEncrypted,
  });

  if (!submitted.ok || !submitted.bid) {
    const code = submitted.code || "BID_SUBMISSION_FAILED";
    const messages: Record<string, { msg: string; status: number }> = {
      SUPPLIER_NOT_REGISTERED: {
        msg: "Register your Supplier Profile first.",
        status: 403,
      },
      REQUEST_NOT_FOUND: {
        msg: "Target RFQ was not found.",
        status: 404,
      },
      SELF_BID_PROHIBITED: {
        msg: "Suppliers cannot submit bids on their own compute requests.",
        status: 403,
      },
      REQUEST_NOT_OPEN: {
        msg: "This RFQ is already closed or accepted.",
        status: 409,
      },
      BID_ALREADY_SUBMITTED: {
        msg: "Your supplier wallet has already submitted a sealed bid on this RFQ.",
        status: 409,
      },
    };
    const mapped = messages[code] ?? {
      msg: "Unable to submit sealed bid.",
      status: 400,
    };
    throw new SupplierPortalError(code, mapped.msg, mapped.status);
  }

  return {
    bidCode: submitted.bid.bid_code,
    offerId: submitted.offerId,
    commitmentHash: submitted.bid.commitment_hash,
    totalEstimatedCostUsd: submitted.bid.total_estimated_cost_usd,
    walletSigned: Boolean(submitted.bid.bid_signature),
    createdAt: submitted.bid.created_at,
  };
}
