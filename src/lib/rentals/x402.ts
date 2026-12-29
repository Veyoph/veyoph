import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { getRepository } from "@/lib/db/repository";
import { getServerConfig } from "@/lib/env";
import {
  confirmVastCryptoPaymentAndProvision,
  confirmVastRentalExtensionPayment,
  createVastCryptoQuote,
  createVastRentalExtensionQuote,
  destroyUserVastRental,
  refreshUserVastRental,
  VastRentalError,
  type VastRentalExtensionQuoteView,
  type VastRentalView,
} from "@/lib/rentals/service";
import { buildSolanaLeaseTxPreview } from "@/lib/rentals/tx-preview";
import { VAST_IMAGE_PRESETS } from "@/lib/rentals/vast-provisioner";
import {
  isValidSolanaAddress,
  isValidSolanaTxSignature,
} from "@/lib/solana";

export const AgentX402QuoteRequestSchema = z.object({
  walletAddress: z
    .string()
    .trim()
    .refine((v) => isValidSolanaAddress(v), "Valid Base58 Solana wallet address required.")
    .optional(),
  offerId: z.string().trim().min(3).max(160).optional(),
  provider: z.enum(["vast", "vultr"]).optional(),
  gpuModel: z.string().trim().min(2).max(80).optional(),
  gpuCount: z.number().int().min(1).max(16).default(1),
  minVramGb: z.number().min(4).max(2048).optional(),
  durationHours: z.number().int().min(1).max(168).default(2),
  diskGb: z.number().int().min(20).max(500).default(80),
  dockerImage: z
    .string()
    .trim()
    .min(3)
    .max(340)
    .default(VAST_IMAGE_PRESETS[0]!.image),
  hfRepo: z.string().trim().max(260).optional(),
  runtype: z.enum(["ssh_direct", "ssh", "jupyter_direct"]).default("ssh_direct"),
  paymentAsset: z.enum(["USDC", "SOL", "SPL", "NVDA"]).default("USDC"),
  sshPublicKey: z.string().trim().min(40).max(1200),
  maxSpendUsd: z.number().positive().max(50_000).default(25),
});

export const AgentX402SettlementSchema = z.object({
  quoteId: z.string().uuid("quoteId must be the UUID returned in the HTTP 402 challenge."),
  txHash: z
    .string()
    .trim()
    .refine(
      (v) => isValidSolanaTxSignature(v),
      "txHash must be a valid 64-byte Base58 Solana transaction signature."
    ),
  payer: z
    .string()
    .trim()
    .refine((v) => isValidSolanaAddress(v))
    .optional(),
});

export interface ParsedXPaymentHeader {
  quoteId: string;
  txHash: string;
  payer?: string;
}

export function parseXPaymentHeader(rawHeader: string | null): ParsedXPaymentHeader | null {
  if (!rawHeader || !rawHeader.trim()) return null;
  const trimmed = rawHeader.trim();

  if (trimmed.startsWith("{")) {
    try {
      const parsed = AgentX402SettlementSchema.safeParse(JSON.parse(trimmed));
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }

  if (trimmed.includes("quoteId=") && trimmed.includes("txHash=")) {
    const kv: Record<string, string> = {};
    for (const part of trimmed.split(/[;,]/)) {
      const eq = part.indexOf("=");
      if (eq > 0) {
        const k = part.slice(0, eq).trim();
        const v = part.slice(eq + 1).trim().replace(/^"|"$/g, "");
        kv[k] = v;
      }
    }
    const parsed = AgentX402SettlementSchema.safeParse(kv);
    return parsed.success ? parsed.data : null;
  }

  try {
    const decoded = Buffer.from(trimmed, "base64").toString("utf8");
    const parsed = AgentX402SettlementSchema.safeParse(JSON.parse(decoded));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function getSigningKey(): string {
  const cfg = getServerConfig();
  if (!cfg.sessionSigningSecret || cfg.sessionSigningSecret.length < 32) {
    throw new VastRentalError(
      "SIGNING_SECRET_UNCONFIGURED",
      "SESSION_SIGNING_SECRET is required to mint x402 rental capability tokens.",
      503
    );
  }
  return cfg.sessionSigningSecret;
}

export function issueAgentRentalAccessToken(params: {
  userId: string;
  walletAddress: string;
  rentalId: string;
  expiresAtMs?: number;
}): string {
  const secret = getSigningKey();
  const exp = params.expiresAtMs ?? Date.now() + 7 * 24 * 3600 * 1000;
  const payloadObj = {
    v: 1,
    uid: params.userId,
    wal: params.walletAddress.trim(),
    rid: params.rentalId,
    exp,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), "utf8").toString("base64url");
  const sig = createHmac("sha256", secret)
    .update(`veyoph-x402-token:${payloadB64}`)
    .digest("base64url");
  return `veyoph_x402_${payloadB64}.${sig}`;
}

export function verifyAgentRentalAccessToken(
  rawToken: string | null,
  expectedRentalId: string
): { userId: string; walletAddress: string } | null {
  if (!rawToken) return null;
  const clean = rawToken.replace(/^Bearer\s+/i, "").trim();
  if (!clean.startsWith("veyoph_x402_")) return null;

  const withoutPrefix = clean.slice("veyoph_x402_".length);
  const dotIdx = withoutPrefix.indexOf(".");
  if (dotIdx <= 0) return null;

  const payloadB64 = withoutPrefix.slice(0, dotIdx);
  const providedSig = withoutPrefix.slice(dotIdx + 1);

  let secret: string;
  try {
    secret = getSigningKey();
  } catch {
    return null;
  }

  const expectedSig = createHmac("sha256", secret)
    .update(`veyoph-x402-token:${payloadB64}`)
    .digest("base64url");

  const bufA = Buffer.from(providedSig, "utf8");
  const bufB = Buffer.from(expectedSig, "utf8");
  if (bufA.length !== bufB.length || !timingSafeEqual(bufA, bufB)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8")
    ) as {
      v?: number;
      uid?: string;
      wal?: string;
      rid?: string;
      exp?: number;
    };
    if (
      parsed.v !== 1 ||
      !parsed.uid ||
      !parsed.wal ||
      parsed.rid !== expectedRentalId ||
      typeof parsed.exp !== "number" ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return {
      userId: parsed.uid,
      walletAddress: parsed.wal,
    };
  } catch {
    return null;
  }
}

export function buildX402ChallengePayload(
  quote: VastRentalView,
  buyerWallet?: string | null
) {
  const accepts: Array<Record<string, unknown>> = [];
  const txPreview = buildSolanaLeaseTxPreview(quote, buyerWallet);

  if (quote.escrowContract) {
    accepts.push({
      scheme: "veyoph-solana-escrow-lock",
      network: "solana-mainnet",
      chainId: quote.chainId,
      escrowProgram: quote.escrowContract,
      leaseId: quote.escrowLeaseId,
      supplier: quote.treasuryWallet,
      durationSeconds: quote.durationHours * 3600,
      feeBps: quote.platformFeeBps,
      asset: quote.paymentAsset,
      tokenMint: quote.paymentTokenAddress,
      maxAmountRequired: quote.paymentAmountRaw,
      amountFormatted: quote.paymentAmountFormatted,
      quoteId: quote.id,
      expiresAt: quote.quoteExpiresAt,
    });
  }

  accepts.push({
    scheme: "solana-transfer",
    network: "solana-mainnet",
    chainId: quote.chainId,
    asset: quote.paymentAsset,
    symbol: quote.paymentSymbol,
    tokenMint: quote.paymentTokenAddress,
    decimals: quote.paymentDecimals,
    isNative: quote.isNativePayment,
    recipient: quote.treasuryWallet,
    maxAmountRequired: quote.paymentAmountRaw,
    amountFormatted: quote.paymentAmountFormatted,
    quoteId: quote.id,
    rentalCode: quote.rentalCode,
    expiresAt: quote.quoteExpiresAt,
  });

  return {
    object: "x402_payment_required",
    x402Version: 1,
    error: "PAYMENT_REQUIRED",
    message:
      "Broadcast the exact payment on Solana Mainnet from your agent wallet, then retry POST /api/v1/agent/execute with X-Payment header containing base64 JSON {\"quoteId\",\"txHash\"}.",
    quote: {
      id: quote.id,
      rentalCode: quote.rentalCode,
      offerId: quote.offerId,
      gpuModel: quote.gpuModel,
      gpuCount: quote.gpuCount,
      vramPerGpuGb: quote.vramPerGpuGb,
      region: quote.region,
      durationHours: quote.durationHours,
      diskGb: quote.diskGb,
      dockerImage: quote.dockerImage,
      resolvedContainerImage: quote.resolvedContainerImage ?? quote.dockerImage,
      hfRepo: quote.hfRepo ?? null,
      modelLocalDir: quote.modelLocalDir ?? null,
      hourlyPriceUsd: quote.hourlyPriceUsd,
      platformFeeBps: quote.platformFeeBps,
      totalUsd: quote.totalUsd,
      holderTier: quote.holderTier,
      paymentAsset: quote.paymentAsset,
      paymentAmountRaw: quote.paymentAmountRaw,
      paymentAmountFormatted: quote.paymentAmountFormatted,
      treasuryWallet: quote.treasuryWallet,
      escrowContract: quote.escrowContract,
      escrowLeaseId: quote.escrowLeaseId,
      quoteExpiresAt: quote.quoteExpiresAt,
    },
    accepts,
    ...(txPreview ? { txPreview } : {}),
    settlementInstructions: {
      headerName: "X-Payment",
      exampleJson: {
        quoteId: quote.id,
        txHash: "<base58-solana-transaction-signature>",
      },
    },
  };
}

export async function handleAgentX402Execution(params: {
  walletHeader: string | null;
  xPaymentHeader: string | null;
  rawBody: unknown;
}): Promise<{
  status: number;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}> {
  const repo = getRepository();
  const bodyObj =
    params.rawBody && typeof params.rawBody === "object"
      ? (params.rawBody as Record<string, unknown>)
      : {};

  const headerPayment = parseXPaymentHeader(params.xPaymentHeader);
  const bodyPaymentParsed = bodyObj.payment
    ? AgentX402SettlementSchema.safeParse(bodyObj.payment)
    : AgentX402SettlementSchema.safeParse(bodyObj);

  const settlement: ParsedXPaymentHeader | null =
    headerPayment ?? (bodyPaymentParsed.success ? bodyPaymentParsed.data : null);

  if (settlement) {
    const candidateWallet = (
      settlement.payer ||
      params.walletHeader ||
      (typeof bodyObj.walletAddress === "string" ? bodyObj.walletAddress : "")
    ).trim();

    if (!isValidSolanaAddress(candidateWallet)) {
      throw new VastRentalError(
        "MISSING_AGENT_WALLET",
        "Pass X-Veyoph-Wallet header matching the Solana payer wallet that created the quote.",
        400
      );
    }

    const actor = await repo.ensureWalletUser(candidateWallet);
    const provisioned = await confirmVastCryptoPaymentAndProvision(
      actor,
      settlement.quoteId,
      { txHash: settlement.txHash }
    );

    const expiryMs = provisioned.leaseExpiresAt
      ? Date.parse(provisioned.leaseExpiresAt) + 24 * 3600 * 1000
      : Date.now() + 7 * 24 * 3600 * 1000;

    const rentalAccessToken = issueAgentRentalAccessToken({
      userId: actor.userId,
      walletAddress: actor.walletAddress,
      rentalId: provisioned.id,
      expiresAtMs: expiryMs,
    });

    return {
      status: 200,
      headers: {
        "X-Payment-Verified": "true",
        "X-Payment-Tx-Hash": provisioned.txHash || settlement.txHash.trim(),
        "X-Veyoph-Rental-Id": provisioned.id,
      },
      body: {
        object: "x402_execution_receipt",
        settled: true,
        rental: provisioned,
        credentials: {
          rentalAccessToken,
          pollEndpoint: `/api/v1/agent/rentals/${provisioned.id}`,
          authorizationHeader: `Bearer ${rentalAccessToken}`,
        },
      },
    };
  }

  const parsedQuoteReq = AgentX402QuoteRequestSchema.safeParse(bodyObj);
  if (!parsedQuoteReq.success) {
    throw new VastRentalError(
      "VALIDATION_ERROR",
      parsedQuoteReq.error.issues[0]?.message || "Invalid agent execution parameters.",
      400
    );
  }
  const input = parsedQuoteReq.data;

  const resolvedWallet = (input.walletAddress || params.walletHeader || "").trim();
  if (!isValidSolanaAddress(resolvedWallet)) {
    throw new VastRentalError(
      "MISSING_AGENT_WALLET",
      "Autonomous agents must supply X-Veyoph-Wallet (Base58 Solana address) or walletAddress in request body.",
      400
    );
  }

  let resolvedOfferId = input.offerId;
  if (!resolvedOfferId) {
    if (!input.gpuModel) {
      throw new VastRentalError(
        "MISSING_OFFER_OR_GPU_MODEL",
        "Provide either offerId (from GET /api/v1/agent/offers) or gpuModel (e.g. RTX 4090, A100, H100) for automatic host selection.",
        404
      );
    }

    const needle = input.gpuModel.toLowerCase();
    const allOffers = await repo.getMarketOffers();
    const matchingDirect = allOffers
      .filter(
        (o) =>
          (o.provider === "vast" || o.provider === "vultr") &&
          (!input.provider || o.provider === input.provider) &&
          o.availability_status !== "unavailable" &&
          (o.gpu_model.toLowerCase().includes(needle) ||
            o.gpu_raw_name.toLowerCase().includes(needle)) &&
          o.gpu_count >= input.gpuCount &&
          (!input.minVramGb || o.vram_per_gpu_gb >= input.minVramGb)
      )
      .sort((a, b) => a.hourly_price_usd - b.hourly_price_usd);

    if (matchingDirect.length === 0) {
      throw new VastRentalError(
        "NO_MATCHING_VAST_HOST",
        `No live Vast.ai or Vultr Cloud GPU offer currently matches ${input.gpuCount}x ${input.gpuModel}. Query GET /api/v1/agent/offers to inspect live inventory.`,
        404
      );
    }
    resolvedOfferId = matchingDirect[0]!.id;
  }

  const actor = await repo.ensureWalletUser(resolvedWallet);
  const quote = await createVastCryptoQuote(actor, {
    offerId: resolvedOfferId,
    dockerImage: input.dockerImage,
    hfRepo: input.hfRepo,
    runtype: input.runtype,
    diskGb: input.diskGb,
    durationHours: input.durationHours,
    paymentAsset: input.paymentAsset,
    sshPublicKey: input.sshPublicKey,
  });

  if (quote.totalUsd > input.maxSpendUsd) {
    throw new VastRentalError(
      "SPEND_CAP_EXCEEDED",
      `Quoted lease total $${quote.totalUsd.toFixed(4)} USD exceeds agent maxSpendUsd ceiling ($${input.maxSpendUsd.toFixed(2)} USD). Lower durationHours or raise maxSpendUsd.`,
      400
    );
  }

  const challenge = buildX402ChallengePayload(quote, resolvedWallet);
  const wwwAuth = `x402 chainId="${quote.chainId}", asset="${quote.paymentAsset}", token="${quote.paymentTokenAddress}", recipient="${quote.treasuryWallet}", amount="${quote.paymentAmountRaw}", quoteId="${quote.id}"`;

  return {
    status: 402,
    headers: {
      "WWW-Authenticate": wwwAuth,
      "X-Payment-Version": "x402-v1",
      "X-Payment-Chain-Id": String(quote.chainId),
      "X-Payment-Quote-Id": quote.id,
      "X-Payment-Expires-At": quote.quoteExpiresAt,
    },
    body: challenge,
  };
}

export async function getAgentX402RentalStatus(params: {
  rentalId: string;
  authorizationHeader: string | null;
}): Promise<VastRentalView> {
  const verified = verifyAgentRentalAccessToken(
    params.authorizationHeader,
    params.rentalId
  );
  if (!verified) {
    throw new VastRentalError(
      "UNAUTHORIZED_RENTAL_TOKEN",
      "Pass Authorization: Bearer <rentalAccessToken> returned in your x402 execution receipt.",
      401
    );
  }
  return refreshUserVastRental(verified, params.rentalId);
}

export async function terminateAgentX402Rental(params: {
  rentalId: string;
  authorizationHeader: string | null;
}): Promise<VastRentalView> {
  const verified = verifyAgentRentalAccessToken(
    params.authorizationHeader,
    params.rentalId
  );
  if (!verified) {
    throw new VastRentalError(
      "UNAUTHORIZED_RENTAL_TOKEN",
      "Pass Authorization: Bearer <rentalAccessToken> returned in your x402 execution receipt.",
      401
    );
  }
  return destroyUserVastRental(verified, params.rentalId);
}

export function verifyAgentRentalBearerOrThrow(params: {
  rentalId: string;
  authorizationHeader: string | null;
}): { userId: string; walletAddress: string } {
  const verified = verifyAgentRentalAccessToken(
    params.authorizationHeader,
    params.rentalId
  );
  if (!verified) {
    throw new VastRentalError(
      "UNAUTHORIZED_RENTAL_TOKEN",
      "Pass Authorization: Bearer <rentalAccessToken> returned in your x402 execution receipt.",
      401
    );
  }
  return verified;
}

export const AgentX402ExtensionRequestSchema = z.object({
  addedHours: z.number().int().min(1).max(168).default(2),
  paymentAsset: z.enum(["USDC", "SOL", "SPL", "NVDA"]).default("USDC"),
  maxSpendUsd: z.number().positive().max(50_000).default(25),
});

export function buildX402ExtensionChallengePayload(
  extQuote: VastRentalExtensionQuoteView,
  buyerWallet?: string | null
) {
  const accepts: Array<Record<string, unknown>> = [];
  const txPreview = buildSolanaLeaseTxPreview(extQuote, buyerWallet);

  if (extQuote.escrowContract) {
    accepts.push({
      scheme: "veyoph-solana-escrow-lock",
      network: "solana-mainnet",
      chainId: extQuote.chainId,
      escrowProgram: extQuote.escrowContract,
      leaseId: extQuote.escrowLeaseId,
      supplier: extQuote.treasuryWallet,
      durationSeconds: extQuote.addedHours * 3600,
      feeBps: extQuote.platformFeeBps,
      asset: extQuote.paymentAsset,
      tokenMint: extQuote.paymentTokenAddress,
      maxAmountRequired: extQuote.paymentAmountRaw,
      amountFormatted: extQuote.paymentAmountFormatted,
      quoteId: extQuote.id,
      extensionCode: extQuote.extensionCode,
      expiresAt: extQuote.quoteExpiresAt,
    });
  }

  accepts.push({
    scheme: "solana-transfer",
    network: "solana-mainnet",
    chainId: extQuote.chainId,
    asset: extQuote.paymentAsset,
    symbol: extQuote.paymentSymbol,
    tokenMint: extQuote.paymentTokenAddress,
    decimals: extQuote.paymentDecimals,
    isNative: extQuote.isNativePayment,
    recipient: extQuote.treasuryWallet,
    maxAmountRequired: extQuote.paymentAmountRaw,
    amountFormatted: extQuote.paymentAmountFormatted,
    quoteId: extQuote.id,
    extensionCode: extQuote.extensionCode,
    expiresAt: extQuote.quoteExpiresAt,
  });

  return {
    object: "x402_extension_payment_required",
    x402Version: 1,
    error: "PAYMENT_REQUIRED",
    message: `Broadcast the exact extension payment on Solana Mainnet from your agent wallet, then retry POST /api/v1/agent/rentals/${extQuote.rentalId}/extend with X-Payment header containing base64 JSON {"quoteId","txHash"}.`,
    quote: {
      id: extQuote.id,
      extensionCode: extQuote.extensionCode,
      rentalId: extQuote.rentalId,
      rentalCode: extQuote.rentalCode,
      gpuModel: extQuote.gpuModel,
      gpuCount: extQuote.gpuCount,
      vramPerGpuGb: extQuote.vramPerGpuGb,
      region: extQuote.region,
      addedHours: extQuote.addedHours,
      currentDurationHours: extQuote.currentDurationHours,
      projectedTotalHours: extQuote.projectedTotalHours,
      currentLeaseExpiresAt: extQuote.currentLeaseExpiresAt,
      projectedLeaseExpiresAt: extQuote.projectedLeaseExpiresAt,
      hourlyPriceUsd: extQuote.hourlyPriceUsd,
      platformFeeBps: extQuote.platformFeeBps,
      totalUsd: extQuote.totalUsd,
      holderTier: extQuote.holderTier,
      paymentAsset: extQuote.paymentAsset,
      paymentAmountRaw: extQuote.paymentAmountRaw,
      paymentAmountFormatted: extQuote.paymentAmountFormatted,
      treasuryWallet: extQuote.treasuryWallet,
      escrowContract: extQuote.escrowContract,
      escrowLeaseId: extQuote.escrowLeaseId,
      quoteExpiresAt: extQuote.quoteExpiresAt,
    },
    accepts,
    ...(txPreview ? { txPreview } : {}),
    settlementInstructions: {
      headerName: "X-Payment",
      exampleJson: {
        quoteId: extQuote.id,
        txHash: "<base58-solana-transaction-signature>",
      },
    },
  };
}

export async function handleAgentX402RentalExtension(params: {
  rentalId: string;
  authorizationHeader: string | null;
  xPaymentHeader: string | null;
  rawBody: unknown;
}): Promise<{
  status: number;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}> {
  const actor = verifyAgentRentalBearerOrThrow({
    rentalId: params.rentalId,
    authorizationHeader: params.authorizationHeader,
  });

  const bodyObj =
    params.rawBody && typeof params.rawBody === "object"
      ? (params.rawBody as Record<string, unknown>)
      : {};

  const normalizedBodySettlementCandidate =
    typeof bodyObj.extensionId === "string" && typeof bodyObj.txHash === "string"
      ? { quoteId: bodyObj.extensionId, txHash: bodyObj.txHash }
      : bodyObj.payment ?? bodyObj;

  const headerPayment = parseXPaymentHeader(params.xPaymentHeader);
  const bodyPaymentParsed = AgentX402SettlementSchema.safeParse(
    normalizedBodySettlementCandidate
  );

  const settlement: ParsedXPaymentHeader | null =
    headerPayment ?? (bodyPaymentParsed.success ? bodyPaymentParsed.data : null);

  if (settlement) {
    const applied = await confirmVastRentalExtensionPayment(
      actor,
      params.rentalId,
      {
        extensionId: settlement.quoteId,
        txHash: settlement.txHash,
      }
    );

    const expiryMs = applied.rental.leaseExpiresAt
      ? Date.parse(applied.rental.leaseExpiresAt) + 24 * 3600 * 1000
      : Date.now() + 7 * 24 * 3600 * 1000;

    const refreshedAccessToken = issueAgentRentalAccessToken({
      userId: actor.userId,
      walletAddress: actor.walletAddress,
      rentalId: applied.rental.id,
      expiresAtMs: expiryMs,
    });

    return {
      status: 200,
      headers: {
        "X-Payment-Verified": "true",
        "X-Payment-Tx-Hash":
          applied.extension.txHash || settlement.txHash.trim(),
        "X-Veyoph-Rental-Id": applied.rental.id,
        "X-Veyoph-Extension-Id": applied.extension.id,
      },
      body: {
        object: "x402_extension_receipt",
        settled: true,
        extension: applied.extension,
        rental: applied.rental,
        credentials: {
          rentalAccessToken: refreshedAccessToken,
          pollEndpoint: `/api/v1/agent/rentals/${applied.rental.id}`,
          extendEndpoint: `/api/v1/agent/rentals/${applied.rental.id}/extend`,
          authorizationHeader: `Bearer ${refreshedAccessToken}`,
        },
      },
    };
  }

  const parsedReq = AgentX402ExtensionRequestSchema.safeParse(bodyObj);
  if (!parsedReq.success) {
    throw new VastRentalError(
      "VALIDATION_ERROR",
      parsedReq.error.issues[0]?.message ||
        "Invalid agent lease extension parameters.",
      400
    );
  }
  const input = parsedReq.data;

  const extQuote = await createVastRentalExtensionQuote(
    actor,
    params.rentalId,
    {
      addedHours: input.addedHours,
      paymentAsset: input.paymentAsset,
    }
  );

  if (extQuote.totalUsd > input.maxSpendUsd) {
    throw new VastRentalError(
      "SPEND_CAP_EXCEEDED",
      `Quoted extension total $${extQuote.totalUsd.toFixed(4)} USD exceeds agent maxSpendUsd ceiling ($${input.maxSpendUsd.toFixed(2)} USD). Lower addedHours or raise maxSpendUsd.`,
      400
    );
  }

  const challenge = buildX402ExtensionChallengePayload(
    extQuote,
    actor.walletAddress
  );
  const wwwAuth = `x402 chainId="${extQuote.chainId}", asset="${extQuote.paymentAsset}", token="${extQuote.paymentTokenAddress}", recipient="${extQuote.treasuryWallet}", amount="${extQuote.paymentAmountRaw}", quoteId="${extQuote.id}"`;

  return {
    status: 402,
    headers: {
      "WWW-Authenticate": wwwAuth,
      "X-Payment-Version": "x402-v1",
      "X-Payment-Chain-Id": String(extQuote.chainId),
      "X-Payment-Quote-Id": extQuote.id,
      "X-Payment-Expires-At": extQuote.quoteExpiresAt,
    },
    body: challenge,
  };
}
