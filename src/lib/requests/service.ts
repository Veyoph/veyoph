import { z } from "zod";
import {
  decryptSensitiveField,
  encryptSensitiveField,
  generateRequestCode,
} from "@/lib/crypto";
import {
  getRepository,
  type RequestBundleRow,
  type RequestStatus,
  type StoredRequestEventRow,
  type StoredRequestOfferRow,
} from "@/lib/db/repository";
import { getServerConfig } from "@/lib/env";
import {
  buildNonCustodialDeployCommand,
  matchLiveOffersForDeskRequest,
} from "@/lib/requests/autonomous-matcher";
import {
  computeEffectiveDeskFee,
  getWalletTokenStanding,
  SETTLEMENT_ASSETS,
  type HolderTierId,
  type SettlementAsset,
} from "@/lib/token-utility";
import {
  verifyZkBudgetSolvabilityProof,
  ZK_RANGE_BITS,
  ZK_SOLVABILITY_SCHEME,
  type ZkSolvabilityProofV1,
} from "@/lib/zk/solvability";
import {
  issueBlindedLiquidityAttestationIfSolvent,
  verifyServerLiquidityAttestation,
} from "@/lib/zk/wallet-liquidity";

export class InvalidZkSolvabilityProofError extends Error {
  public readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "InvalidZkSolvabilityProofError";
    this.code = code;
  }
}

const ZkSolvabilityProofInputSchema = z.object({
  scheme: z.literal(ZK_SOLVABILITY_SCHEME),
  version: z.literal(1),
  chainId: z.number().int().positive(),
  floorUsd: z.number().positive().max(10_000_000),
  floorCents: z.number().int().positive().max(1_000_000_000),
  rangeBits: z.literal(ZK_RANGE_BITS),
  scopeContext: z.string().min(1).max(160),
  generatorHHex: z.string().regex(/^0x0[23][0-9a-fA-F]{64}$/),
  pedersenCommitmentHex: z.string().regex(/^0x0[23][0-9a-fA-F]{64}$/),
  excessCommitmentHex: z.string().regex(/^(0x0[23][0-9a-fA-F]{64}|0x00|00)$/),
  bitCommitmentsHex: z
    .array(z.string().regex(/^0x0[23][0-9a-fA-F]{64}$/))
    .length(ZK_RANGE_BITS),
  borromeanRings: z
    .array(
      z.object({
        e0: z.string().regex(/^[0-9a-fA-F]{64}$/),
        s0: z.string().regex(/^[0-9a-fA-F]{64}$/),
        s1: z.string().regex(/^[0-9a-fA-F]{64}$/),
      })
    )
    .length(ZK_RANGE_BITS),
  proofDigestHex: z.string().regex(/^0x[0-9a-fA-F]{64}$/),
  createdAt: z.string().min(10).max(64),
  liquidityAttestation: z
    .object({
      scheme: z.literal("veyoph-liquidity-attestation-ed25519-v1"),
      chainId: z.number().int().positive(),
      floorUsd: z.number().positive(),
      floorCents: z.number().int().positive(),
      pedersenCommitmentHex: z.string().regex(/^0x0[23][0-9a-fA-F]{64}$/),
      assetsEvaluated: z.array(z.enum(["USDC", "SOL", "SPL", "STAKED_SPL"])),
      attestedAt: z.string(),
      expiresAt: z.string(),
      issuerKeyId: z.string(),
      issuerPublicKeyHex: z.string(),
      signatureHex: z.string(),
    })
    .nullable()
    .default(null),
});

export const WORKLOAD_CATEGORIES = [
  "LLM Inference",
  "Model Fine-Tuning / LoRA",
  "Pre-training / Multi-Node",
  "Image / Video Generation",
  "Embeddings / Batch Processing",
  "Scientific / Quantitative Compute",
  "Unspecified / Private",
] as const;

export const CreateComputeRequestSchema = z
  .object({
    preferredGpuModel: z.string().trim().min(2).max(80).default("Any compatible GPU"),
    gpuCount: z.number().int().min(1).max(512),
    minVramGb: z.number().int().min(4).max(2048),
    rentalDurationHours: z.number().int().min(1).max(8760),
    maxBudgetUsd: z.number().positive().max(10_000_000).optional(),
    budgetCommitment: z
      .string()
      .trim()
      .regex(
        /^0x[a-fA-F0-9]{64}$/,
        "budgetCommitment must be a 32-byte 0x-prefixed SHA-256 hex digest."
      )
      .optional(),
    clientSealedBudget: z
      .string()
      .trim()
      .min(24)
      .max(4096)
      .refine(
        (s) => s.startsWith("cseal:v1:"),
        "clientSealedBudget must use the cseal:v1: WebCrypto AES-256-GCM envelope."
      )
      .optional(),
    clientSealedTechNotes: z
      .string()
      .trim()
      .min(24)
      .max(8192)
      .refine(
        (s) => s.startsWith("cseal:v1:"),
        "clientSealedTechNotes must use the cseal:v1: WebCrypto AES-256-GCM envelope."
      )
      .optional(),
    preferredStartDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Preferred start date must be YYYY-MM-DD."),
    regionPreference: z.string().trim().max(80).optional().default(""),
    workloadCategory: z.string().trim().max(80).optional().default(""),
    technicalRequirements: z.string().trim().max(1500).optional().default(""),
    settlementAsset: z.enum(SETTLEMENT_ASSETS).optional().default("USDC"),
    hideMaxBudget: z.boolean().default(true),
    shareMinimumSpecsOnly: z.boolean().default(true),
    zkSolvabilityProof: ZkSolvabilityProofInputSchema.optional(),
  })
  .superRefine((val, ctx) => {
    const hasClientSeal = Boolean(val.budgetCommitment && val.clientSealedBudget);
    const hasPlainBudget =
      typeof val.maxBudgetUsd === "number" && Number.isFinite(val.maxBudgetUsd);

    if (!hasClientSeal && !hasPlainBudget) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["budgetCommitment"],
        message:
          "Provide either zero-knowledge client-sealed budget fields (budgetCommitment and clientSealedBudget) or maxBudgetUsd.",
      });
    }

    if (Boolean(val.budgetCommitment) !== Boolean(val.clientSealedBudget)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["clientSealedBudget"],
        message:
          "budgetCommitment and clientSealedBudget must both be supplied together.",
      });
    }
  });

export type CreateComputeRequestInput = z.input<typeof CreateComputeRequestSchema>;

export const UserMutateRequestSchema = z.object({
  action: z.enum(["cancel", "accept_offer", "delete"]),
  offerId: z.string().uuid().optional(),
});

export const AdminUpdateStatusSchema = z.object({
  status: z.enum([
    "submitted",
    "under_review",
    "offer_received",
    "accepted",
    "closed",
    "cancelled",
  ]),
  summary: z.string().trim().max(300).optional().default(""),
});

export const AdminAttachOfferSchema = z.object({
  provider: z.string().trim().min(2).max(60),
  gpuModel: z.string().trim().min(2).max(80),
  gpuCount: z.number().int().min(1).max(512),
  vramPerGpuGb: z.number().positive().max(2048),
  hourlyPriceUsd: z.number().positive().max(100_000),
  totalEstimatedCostUsd: z.number().positive().max(50_000_000),
  region: z.string().trim().min(2).max(80),
  verifiedSourceUrl: z
    .string()
    .url()
    .refine(
      (u) => u.startsWith("https://"),
      "Verified provider source URL must use HTTPS."
    ),
  operatorNotes: z.string().trim().max(800).optional().default(""),
});

export interface DecryptedComputeRequestView {
  id: string;
  requestCode: string;
  ownerWallet?: string;
  preferredGpuModel: string;
  gpuCount: number;
  minVramGb: number;
  rentalDurationHours: number;
  budgetMode: "client_sealed" | "server_encrypted";
  maxBudgetUsd: number | null;
  budgetCommitment: string | null;
  clientSealedBudget: string | null;
  clientSealedTechNotes: string | null;
  preferredStartDate: string;
  regionPreference: string | null;
  workloadCategory: string | null;
  technicalRequirements: string | null;
  hideMaxBudget: boolean;
  shareMinimumSpecsOnly: boolean;
  settlementAsset: SettlementAsset;
  holderTier: HolderTierId;
  verifiedSplBalance: number;
  deskFeeBps: number;
  zkSolvabilityVerified: boolean;
  zkFloorUsd: number | null;
  zkLiquidityAttested: boolean;
  zkPedersenCommitment: string | null;
  zkSolvabilityProof: ZkSolvabilityProofV1 | null;
  authorizedSupplierFields: string[];
  currency: string;
  status: RequestStatus;
  createdAt: string;
  updatedAt: string;
  retentionExpiresAt: string;
  offers: Array<{
    id: string;
    provider: string;
    gpuModel: string;
    gpuCount: number;
    vramPerGpuGb: number;
    hourlyPriceUsd: number;
    totalEstimatedCostUsd: number;
    region: string;
    verifiedSourceUrl: string;
    providerDisclosedFields: string[];
    operatorNotes: string | null;
    provisioningCommand: string;
    autonomousMatched: boolean;
    status: "active" | "accepted" | "declined" | "expired";
    createdAt: string;
  }>;
  events: Array<{
    id: string;
    actorType: "owner" | "admin" | "system";
    eventType: string;
    previousStatus: string | null;
    newStatus: string | null;
    summary: string;
    createdAt: string;
  }>;
}

export function computeAuthorizedSupplierFields(options: {
  hideMaxBudget: boolean;
  shareMinimumSpecsOnly: boolean;
  hasRegion: boolean;
  hasWorkload: boolean;
  hasTechnicalRequirements: boolean;
}): string[] {
  const fields = [
    "preferred_gpu_model",
    "gpu_count",
    "min_vram_gb",
    "rental_duration_hours",
    "preferred_start_date",
  ];
  if (options.hasRegion) {
    fields.push("region_preference");
  }
  if (!options.hideMaxBudget) {
    fields.push("max_budget_usd");
  }
  if (!options.shareMinimumSpecsOnly) {
    if (options.hasWorkload) fields.push("workload_category");
    if (options.hasTechnicalRequirements) fields.push("technical_requirements");
  }
  return fields;
}

function hydrateRequestBundle(
  bundle: RequestBundleRow,
  encryptionKey: string,
  includeOwnerWallet: boolean
): DecryptedComputeRequestView {
  const row = bundle.request;

  let budgetMode: "client_sealed" | "server_encrypted" = "server_encrypted";
  let maxBudgetUsd: number | null = null;
  let budgetCommitment: string | null = null;
  let clientSealedBudget: string | null = null;

  try {
    const rawBudget = decryptSensitiveField(
      row.max_budget_encrypted,
      encryptionKey,
      `veyoph:budget:${row.user_id}`
    );
    if (rawBudget.startsWith('{"mode":"client_sealed_v1"')) {
      const parsedEnvelope = JSON.parse(rawBudget) as {
        mode: string;
        commitment?: string;
        clientSealedBudget?: string;
      };
      budgetMode = "client_sealed";
      maxBudgetUsd = null;
      budgetCommitment = parsedEnvelope.commitment ?? null;
      clientSealedBudget = includeOwnerWallet
        ? null
        : (parsedEnvelope.clientSealedBudget ?? null);
    } else {
      const parsed = Number(rawBudget);
      maxBudgetUsd = Number.isFinite(parsed) ? parsed : null;
    }
  } catch {
    maxBudgetUsd = null;
  }

  let technicalRequirements: string | null = null;
  let clientSealedTechNotes: string | null = null;
  if (row.technical_requirements_encrypted) {
    try {
      const rawTech = decryptSensitiveField(
        row.technical_requirements_encrypted,
        encryptionKey,
        `veyoph:tech:${row.user_id}`
      );
      if (rawTech.startsWith('{"mode":"client_sealed_v1"')) {
        const parsedTech = JSON.parse(rawTech) as {
          mode: string;
          clientSealedTechNotes?: string;
        };
        technicalRequirements = null;
        clientSealedTechNotes = includeOwnerWallet
          ? null
          : (parsedTech.clientSealedTechNotes ?? null);
      } else {
        technicalRequirements = rawTech;
      }
    } catch {
      technicalRequirements = null;
    }
  }

  const authorizedSupplierFields = computeAuthorizedSupplierFields({
    hideMaxBudget: row.hide_max_budget,
    shareMinimumSpecsOnly: row.share_minimum_specs_only,
    hasRegion: Boolean(row.region_preference),
    hasWorkload: Boolean(row.workload_category),
    hasTechnicalRequirements: Boolean(
      technicalRequirements || clientSealedTechNotes
    ),
  });

  return {
    id: row.id,
    requestCode: row.request_code,
    ...(includeOwnerWallet && bundle.owner_wallet
      ? { ownerWallet: bundle.owner_wallet }
      : {}),
    preferredGpuModel: row.preferred_gpu_model,
    gpuCount: row.gpu_count,
    minVramGb: row.min_vram_gb,
    rentalDurationHours: row.rental_duration_hours,
    budgetMode,
    maxBudgetUsd,
    budgetCommitment,
    clientSealedBudget,
    clientSealedTechNotes,
    preferredStartDate: row.preferred_start_date,
    regionPreference: row.region_preference,
    workloadCategory: row.workload_category,
    technicalRequirements,
    hideMaxBudget: row.hide_max_budget,
    shareMinimumSpecsOnly: row.share_minimum_specs_only,
    settlementAsset: row.settlement_asset ?? "USDC",
    holderTier: row.holder_tier ?? "open",
    verifiedSplBalance:
      row.verified_spl_balance !== undefined ? Number(row.verified_spl_balance) : 0,
    deskFeeBps: row.desk_fee_bps !== undefined ? Number(row.desk_fee_bps) : 100,
    zkSolvabilityVerified: Boolean(row.zk_solvability_proof && row.zk_floor_usd),
    zkFloorUsd:
      row.zk_floor_usd !== null && row.zk_floor_usd !== undefined
        ? Number(row.zk_floor_usd)
        : null,
    zkLiquidityAttested: Boolean(row.zk_liquidity_attested),
    zkPedersenCommitment: row.zk_solvability_proof?.pedersenCommitmentHex ?? null,
    zkSolvabilityProof: row.zk_solvability_proof ?? null,
    authorizedSupplierFields,
    currency: row.currency,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    retentionExpiresAt: row.retention_expires_at,
    offers: (bundle.offers ?? []).map((offer) => {
      let rawNotes: string | null = null;
      if (offer.operator_notes_encrypted) {
        try {
          rawNotes = decryptSensitiveField(
            offer.operator_notes_encrypted,
            encryptionKey,
            `veyoph:offer-note:${row.id}`
          );
        } catch {
          rawNotes = null;
        }
      }

      let notes: string | null = rawNotes;
      let provisioningCommand: string | null = null;
      if (rawNotes && rawNotes.includes(" | CLI: ")) {
        const sepIdx = rawNotes.indexOf(" | CLI: ");
        notes = rawNotes.slice(0, sepIdx);
        provisioningCommand = rawNotes.slice(sepIdx + " | CLI: ".length).trim();
      }
      if (!provisioningCommand) {
        provisioningCommand = buildNonCustodialDeployCommand({
          provider: offer.provider,
          gpuModel: offer.gpu_model,
          gpuCount: offer.gpu_count,
          region: offer.region,
        });
      }

      const autonomousMatched =
        offer.created_by_admin_wallet === "autonomous-engine:v1" ||
        Boolean(rawNotes?.startsWith("Autonomous match"));

      return {
        id: offer.id,
        provider: offer.provider,
        gpuModel: offer.gpu_model,
        gpuCount: offer.gpu_count,
        vramPerGpuGb: Number(offer.vram_per_gpu_gb),
        hourlyPriceUsd: Number(offer.hourly_price_usd),
        totalEstimatedCostUsd: Number(offer.total_estimated_cost_usd),
        region: offer.region,
        verifiedSourceUrl: offer.verified_source_url,
        providerDisclosedFields: Array.isArray(offer.provider_disclosed_fields)
          ? offer.provider_disclosed_fields
          : [],
        operatorNotes: notes,
        provisioningCommand,
        autonomousMatched,
        status: offer.status,
        createdAt: offer.created_at,
      };
    }),
    events: (bundle.events ?? []).map((ev) => ({
      id: ev.id,
      actorType: ev.actor_type,
      eventType: ev.event_type,
      previousStatus: ev.previous_status,
      newStatus: ev.new_status,
      summary: ev.summary,
      createdAt: ev.created_at,
    })),
  };
}

export async function createPrivateComputeRequest(
  userId: string,
  rawInput: CreateComputeRequestInput,
  options?: { walletAddress?: string }
): Promise<DecryptedComputeRequestView> {
  const cfg = getServerConfig();
  if (!cfg.capabilities.databaseConfigured) {
    throw new Error("Database is not configured.");
  }
  if (!cfg.capabilities.encryptionConfigured) {
    throw new Error("FIELD_ENCRYPTION_KEY is not configured for private request storage.");
  }

  const input = CreateComputeRequestSchema.parse(rawInput);
  const requestCode = generateRequestCode();
  const settlementAsset: SettlementAsset = input.settlementAsset ?? "USDC";
  const isClientSealed = Boolean(input.budgetCommitment && input.clientSealedBudget);

  const standing = options?.walletAddress
    ? await getWalletTokenStanding(options.walletAddress)
    : null;
  const holderTier: HolderTierId = standing?.tier.id ?? "open";
  const verifiedSplBalance = standing
    ? Math.round(standing.balanceTokens * 10_000) / 10_000
    : 0;
  const feeCalc = computeEffectiveDeskFee({
    tierId: holderTier,
    settlementAsset,
    budgetUsd: isClientSealed ? null : (input.maxBudgetUsd ?? null),
  });

  const budgetPlainEnvelope = isClientSealed
    ? JSON.stringify({
        mode: "client_sealed_v1",
        commitment: input.budgetCommitment!.toLowerCase(),
        clientSealedBudget: input.clientSealedBudget!,
      })
    : String(input.maxBudgetUsd);

  const maxBudgetEncrypted = encryptSensitiveField(
    budgetPlainEnvelope,
    cfg.fieldEncryptionKey,
    `veyoph:budget:${userId}`
  );

  let technicalRequirementsEncrypted: string | null = null;
  if (input.clientSealedTechNotes) {
    technicalRequirementsEncrypted = encryptSensitiveField(
      JSON.stringify({
        mode: "client_sealed_v1",
        clientSealedTechNotes: input.clientSealedTechNotes,
      }),
      cfg.fieldEncryptionKey,
      `veyoph:tech:${userId}`
    );
  } else if (input.technicalRequirements) {
    technicalRequirementsEncrypted = encryptSensitiveField(
      input.technicalRequirements,
      cfg.fieldEncryptionKey,
      `veyoph:tech:${userId}`
    );
  }

  let verifiedZkProof: ZkSolvabilityProofV1 | null = null;
  let verifiedZkFloorUsd: number | null = null;
  let zkLiquidityAttested = false;

  if (input.zkSolvabilityProof) {
    const incomingProof: ZkSolvabilityProofV1 = {
      ...input.zkSolvabilityProof,
      liquidityAttestation: input.zkSolvabilityProof.liquidityAttestation ?? null,
    };

    const zkCheck = verifyZkBudgetSolvabilityProof(incomingProof, {
      verifyAttestationFn: verifyServerLiquidityAttestation,
    });
    if (!zkCheck.valid || !zkCheck.rangeProofValid) {
      throw new InvalidZkSolvabilityProofError(
        zkCheck.errorCode || "ZK_PROOF_INVALID",
        zkCheck.errorMessage || "Zero-Knowledge Budget Solvability Proof failed cryptographic verification."
      );
    }

    verifiedZkFloorUsd = incomingProof.floorUsd;
    let finalAttestation =
      zkCheck.onChainLiquidityAttested && incomingProof.liquidityAttestation
        ? incomingProof.liquidityAttestation
        : null;

    if (!finalAttestation && options?.walletAddress) {
      const attRes = await issueBlindedLiquidityAttestationIfSolvent({
        walletAddress: options.walletAddress,
        pedersenCommitmentHex: incomingProof.pedersenCommitmentHex,
        floorUsd: incomingProof.floorUsd,
      });
      if (attRes.eligible && attRes.attestation) {
        finalAttestation = attRes.attestation;
      }
    }

    zkLiquidityAttested = Boolean(finalAttestation);
    verifiedZkProof = {
      ...incomingProof,
      liquidityAttestation: finalAttestation,
    };
  }

  const repo = getRepository();
  const created = await repo.createComputeRequest({
    userId,
    requestCode,
    preferredGpuModel: input.preferredGpuModel,
    gpuCount: input.gpuCount,
    minVramGb: input.minVramGb,
    rentalDurationHours: input.rentalDurationHours,
    preferredStartDate: input.preferredStartDate,
    regionPreference: input.regionPreference || null,
    workloadCategory: input.workloadCategory || null,
    hideMaxBudget: input.hideMaxBudget,
    shareMinimumSpecsOnly: input.shareMinimumSpecsOnly,
    maxBudgetEncrypted,
    technicalRequirementsEncrypted,
    settlementAsset,
    holderTier,
    verifiedSplBalance,
    deskFeeBps: feeCalc.effectiveFeeBps,
    zkSolvabilityProof: verifiedZkProof,
    zkFloorUsd: verifiedZkFloorUsd,
    zkLiquidityAttested,
  });

  const attachedOffers: StoredRequestOfferRow[] = [];
  const events: StoredRequestEventRow[] = [
    {
      id: `${created.id}-init`,
      request_id: created.id,
      actor_type: "owner",
      event_type: "request_submitted",
      previous_status: null,
      new_status: "submitted",
      summary:
        "Private compute request sealed and routed through the autonomous multi-cloud matching engine.",
      created_at: created.created_at,
    },
  ];

  let finalStatus: RequestStatus = created.status;
  try {
    const liveOffers = await repo.getMarketOffers();
    if (liveOffers.length > 0) {
      const matchedQuotes = matchLiveOffersForDeskRequest(
        liveOffers,
        {
          preferredGpuModel: input.preferredGpuModel,
          gpuCount: input.gpuCount,
          minVramGb: input.minVramGb,
          rentalDurationHours: input.rentalDurationHours,
          regionPreference: input.regionPreference || null,
          workloadCategory: input.workloadCategory || null,
          disclosedMaxBudgetUsd: isClientSealed
            ? null
            : (input.maxBudgetUsd ?? null),
        },
        3
      );

      if (matchedQuotes.length > 0) {
        const disclosedFields = computeAuthorizedSupplierFields({
          hideMaxBudget: input.hideMaxBudget,
          shareMinimumSpecsOnly: input.shareMinimumSpecsOnly,
          hasRegion: Boolean(input.regionPreference),
          hasWorkload: Boolean(input.workloadCategory),
          hasTechnicalRequirements: Boolean(
            input.technicalRequirements || input.clientSealedTechNotes
          ),
        });

        for (const quote of matchedQuotes) {
          const encryptedMatchNote = encryptSensitiveField(
            quote.matchNote,
            cfg.fieldEncryptionKey,
            `veyoph:offer-note:${created.id}`
          );
          const attached = await repo.adminAttachOffer({
            requestId: created.id,
            adminWallet: "autonomous-engine:v1",
            provider: quote.providerDisplayName,
            gpuModel: quote.gpuModel,
            gpuCount: quote.gpuCount,
            vramPerGpuGb: quote.vramPerGpuGb,
            hourlyPriceUsd: quote.hourlyPriceUsd,
            totalEstimatedCostUsd: quote.totalEstimatedCostUsd,
            region: quote.region,
            verifiedSourceUrl: quote.verifiedSourceUrl,
            disclosedFields,
            operatorNotesEncrypted: encryptedMatchNote,
          });
          if (attached.ok && attached.offer) {
            attachedOffers.push(attached.offer);
          }
        }

        if (attachedOffers.length > 0) {
          finalStatus = "offer_received";
          events.push({
            id: `${created.id}-matched`,
            request_id: created.id,
            actor_type: "system",
            event_type: "autonomous_quotes_matched",
            previous_status: "submitted",
            new_status: "offer_received",
            summary: `Autonomous matching engine attached ${attachedOffers.length} verified live multi-cloud quotes.`,
            created_at: new Date().toISOString(),
          });
        }
      }
    }
  } catch {
    // Preserve base request record even if live market snapshot read fails transiently
  }

  return hydrateRequestBundle(
    {
      request: { ...created, status: finalStatus },
      offers: attachedOffers,
      events,
    },
    cfg.fieldEncryptionKey,
    false
  );
}

export async function listOwnedComputeRequests(
  userId: string
): Promise<DecryptedComputeRequestView[]> {
  const cfg = getServerConfig();
  const repo = getRepository();
  const rows = await repo.listUserRequests(userId);
  return rows.map((b) => hydrateRequestBundle(b, cfg.fieldEncryptionKey, false));
}

export async function adminListAllComputeRequests(): Promise<
  DecryptedComputeRequestView[]
> {
  const cfg = getServerConfig();
  const repo = getRepository();
  const rows = await repo.adminListRequests();
  return rows.map((b) => hydrateRequestBundle(b, cfg.fieldEncryptionKey, true));
}

export async function adminAttachVerifiedOffer(params: {
  requestId: string;
  adminWallet: string;
  input: z.infer<typeof AdminAttachOfferSchema>;
}): Promise<{ ok: boolean; code?: string }> {
  const cfg = getServerConfig();
  const repo = getRepository();
  const parsed = AdminAttachOfferSchema.parse(params.input);

  const allRequests = await repo.adminListRequests();
  const target = allRequests.find((r) => r.request.id === params.requestId);
  if (!target) {
    return { ok: false, code: "NOT_FOUND" };
  }

  const disclosedFields = computeAuthorizedSupplierFields({
    hideMaxBudget: target.request.hide_max_budget,
    shareMinimumSpecsOnly: target.request.share_minimum_specs_only,
    hasRegion: Boolean(target.request.region_preference),
    hasWorkload: Boolean(target.request.workload_category),
    hasTechnicalRequirements: Boolean(target.request.technical_requirements_encrypted),
  });

  const encryptedNotes = parsed.operatorNotes
    ? encryptSensitiveField(
        parsed.operatorNotes,
        cfg.fieldEncryptionKey,
        `veyoph:offer-note:${params.requestId}`
      )
    : null;

  const result = await repo.adminAttachOffer({
    requestId: params.requestId,
    adminWallet: params.adminWallet,
    provider: parsed.provider,
    gpuModel: parsed.gpuModel,
    gpuCount: parsed.gpuCount,
    vramPerGpuGb: parsed.vramPerGpuGb,
    hourlyPriceUsd: parsed.hourlyPriceUsd,
    totalEstimatedCostUsd: parsed.totalEstimatedCostUsd,
    region: parsed.region,
    verifiedSourceUrl: parsed.verifiedSourceUrl,
    disclosedFields,
    operatorNotesEncrypted: encryptedNotes,
  });

  return { ok: result.ok, code: result.code };
}
