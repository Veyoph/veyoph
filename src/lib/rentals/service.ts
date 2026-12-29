import { randomBytes } from "node:crypto";
import { z } from "zod";
import { calculateComputeCost } from "@/lib/calculator";
import { decryptSensitiveField, encryptSensitiveField } from "@/lib/crypto";
import {
  getRepository,
  type PaidVastPaymentAsset,
  type StoredVastRentalExtensionRow,
  type StoredVastRentalRow,
  type VastPaymentAsset,
  type VastRentalExtensionStatus,
  type VastRentalStatus,
  type VastRuntype,
} from "@/lib/db/repository";
import { getServerConfig } from "@/lib/env";
import { fetchVastOffers } from "@/lib/providers/vast";
import { buildNonCustodialDeployCommand } from "@/lib/requests/autonomous-matcher";
import {
  AI_STACK_TEMPLATES,
  buildRentalTemplateSessionView,
  deriveRentalStackApiKey,
  inspectRentalBootSpec,
  normalizeRentalBootSpec,
  POPULAR_CUSTOM_DOCKER_IMAGES,
  POPULAR_HF_REPOS,
  STACK_MODEL_CHOICES,
  type RentalTemplateSessionView,
} from "@/lib/rentals/ai-templates";
import { verifySolanaRentalPayment } from "@/lib/rentals/chain-verifier";
import { isValidSolanaTxSignature, solscanTxUrl } from "@/lib/solana";
import { computeRentalLeaseId } from "@/lib/rentals/escrow-abi";
import {
  confirmEscrowDeliveryBestEffort,
  refundEscrowLeaseBestEffort,
} from "@/lib/rentals/escrow-operator";
import {
  convertUsdToTokenAmount,
  fetchSolanaPaymentSpotPrices,
  getSolanaPaymentAssets,
  SOLANA_CHAIN_ID,
} from "@/lib/rentals/spot-oracle";
import {
  getVastGatewayAdapter,
  validateSshPublicKey,
  VAST_IMAGE_PRESETS,
} from "@/lib/rentals/vast-provisioner";
import {
  getVultrGatewayAdapter,
  probeVultrPoolHealth,
  VULTR_IMAGE_PRESETS,
} from "@/lib/rentals/vultr-provisioner";
import {
  FREE_TRIAL_DURATION_HOURS,
  FREE_TRIAL_MAX_CONCURRENT_NODES,
  FREE_TRIAL_MAX_DISK_GB_VAST,
  FREE_TRIAL_MAX_HOURLY_USD,
  FREE_TRIAL_MAX_TOTAL_COST_USD,
  hashTrialClientIp,
  hashTrialSshPublicKey,
  type TrialSybilQualification,
  verifyFreeTrialAntiSybilStanding,
} from "@/lib/rentals/free-trial-sybil";
import { computeEffectiveDeskFee, getWalletTokenStanding } from "@/lib/token-utility";

export interface RentalOwnerActor {
  userId: string;
  walletAddress: string;
}

export type DirectCryptoProvider = "vast" | "vultr";

export const DIRECT_CRYPTO_PROVIDERS: readonly DirectCryptoProvider[] = [
  "vast",
  "vultr",
] as const;

export function isDirectCryptoProvider(
  provider: string
): provider is DirectCryptoProvider {
  return provider === "vast" || provider === "vultr";
}

export function resolveRentalProvider(row: {
  provider?: string | null;
  offer_id: string;
  rental_code?: string | null;
}): DirectCryptoProvider {
  if (row.provider === "vultr") return "vultr";
  if (row.offer_id.toLowerCase().startsWith("vultr:")) return "vultr";
  if ((row.rental_code || "").toUpperCase().startsWith("VLT-")) return "vultr";
  return "vast";
}

export function formatDirectCryptoProviderLabel(
  provider: DirectCryptoProvider
): "Vast.ai" | "Vultr Cloud GPU" {
  return provider === "vultr" ? "Vultr Cloud GPU" : "Vast.ai";
}

const SSH_KEY_AAD = "veyoph-vast-ssh-pubkey";
const QUOTE_TTL_MS = 10 * 60 * 1000;

export const CreateVastRentalQuoteSchema = z.object({
  offerId: z.string().min(3).max(160),
  vastAskId: z.string().trim().min(1).max(80).optional(),
  dockerImage: z
    .string()
    .trim()
    .min(3)
    .max(340)
    .default(VAST_IMAGE_PRESETS[0]!.image),
  hfRepo: z.string().trim().max(260).optional(),
  runtype: z
    .enum(["ssh_direct", "ssh", "jupyter_direct"])
    .default("ssh_direct"),
  diskGb: z.number().int().min(16).max(16000).default(80),
  durationHours: z.number().int().min(1).max(168).default(2),
  paymentAsset: z.enum(["USDC", "SOL", "SPL", "NVDA"]).default("USDC"),
  sshPublicKey: z.string().min(40).max(1200),
});

export const ConfirmVastRentalPaymentSchema = z.object({
  txHash: z
    .string()
    .trim()
    .refine((v) => isValidSolanaTxSignature(v), "Expected a valid Base58 Solana transaction signature."),
});

export const MAX_TOTAL_RENTAL_DURATION_HOURS = 720;

export const CreateVastRentalExtensionQuoteSchema = z.object({
  addedHours: z.number().int().min(1).max(168).default(2),
  paymentAsset: z.enum(["USDC", "SOL", "SPL", "NVDA"]).default("USDC"),
});

export const ConfirmVastRentalExtensionSchema = z.object({
  extensionId: z.string().uuid("Invalid extension quote identifier."),
  txHash: z
    .string()
    .trim()
    .refine((v) => isValidSolanaTxSignature(v), "Expected a valid Base58 Solana transaction signature."),
});

export const CreateFreeTrialRentalSchema = z.object({
  offerId: z.string().min(3).max(160),
  vastAskId: z.string().trim().min(1).max(80).optional(),
  dockerImage: z
    .string()
    .trim()
    .min(3)
    .max(340)
    .default(VAST_IMAGE_PRESETS[0]!.image),
  hfRepo: z.string().trim().max(260).optional(),
  runtype: z
    .enum(["ssh_direct", "ssh", "jupyter_direct"])
    .default("ssh_direct"),
  diskGb: z.number().int().min(16).max(16000).default(80),
  durationHours: z.number().int().default(1),
  sshPublicKey: z.string().min(40).max(1200),
});

export interface FreeTrialCheckoutConfig {
  enabled: boolean;
  eligible: boolean;
  reasonCode: string | null;
  reasonIfIneligible: string | null;
  maxHourlyUsd: number;
  maxDiskGbVast: number;
  dailyCapUsd: number;
  dailyRemainingUsd: number;
  dailyRemainingSlots: number;
  activeGlobalTrials: number;
  maxConcurrentTrials: number;
  qualifiedBy: TrialSybilQualification | null;
}

export interface VastRentalView {
  id: string;
  rentalCode: string;
  walletAddress: string;
  provider: DirectCryptoProvider;
  providerLabel: "Vast.ai" | "Vultr Cloud GPU";
  isFreeTrial: boolean;
  extensionsCount: number;
  extendedHours: number;
  offerId: string;
  vastAskId: string;
  gpuModel: string;
  gpuCount: number;
  vramPerGpuGb: number;
  region: string;
  dockerImage: string;
  resolvedContainerImage?: string;
  hfRepo?: string | null;
  modelLocalDir?: string | null;
  runtype: VastRuntype;
  diskGb: number;
  durationHours: number;
  hourlyPriceUsd: number;
  baseComputeUsd: number;
  storageCostUsd: number;
  platformFeeBps: number;
  platformFeeUsd: number;
  totalUsd: number;
  holderTier: StoredVastRentalRow["holder_tier"];
  chainId: number;
  paymentAsset: VastPaymentAsset;
  paymentSymbol: string;
  paymentTokenAddress: string;
  paymentDecimals: number;
  isNativePayment: boolean;
  tokenSpotUsd: number;
  paymentAmountRaw: string;
  paymentAmountFormatted: string;
  treasuryWallet: string;
  escrowContract: string | null;
  escrowLeaseId: `0x${string}`;
  quoteExpiresAt: string;
  txHash: string | null;
  explorerTxUrl: string | null;
  paidAt: string | null;
  vastInstanceId: string | null;
  vastActualStatus: string | null;
  sshHost: string | null;
  sshPort: number | null;
  sshCommand: string | null;
  jupyterUrl: string | null;
  templateSession: RentalTemplateSessionView | null;
  status: VastRentalStatus;
  statusReason: string | null;
  leaseStartsAt: string | null;
  leaseExpiresAt: string | null;
  terminatedAt: string | null;
  createdAt: string;
  provisioningPoolReady: boolean;
  directCliFallback: string;
}

export class VastRentalError extends Error {
  public readonly code: string;
  public readonly statusCode: number;

  constructor(code: string, message: string, statusCode = 400) {
    super(message);
    this.name = "VastRentalError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

function generateRentalCode(provider: DirectCryptoProvider): string {
  const prefix = provider === "vultr" ? "VLT" : "VRN";
  return `${prefix}-${randomBytes(3).toString("hex").toUpperCase()}`;
}

function isProviderPoolReady(
  provider: DirectCryptoProvider,
  cfg = getServerConfig()
): boolean {
  return provider === "vultr"
    ? cfg.capabilities.vultrAuthenticated
    : cfg.capabilities.vastAuthenticated;
}

export function mapStoredRentalToView(
  row: StoredVastRentalRow,
  provisioningPoolReadyOverride?: boolean
): VastRentalView {
  const cfg = getServerConfig();
  const provider = resolveRentalProvider(row);
  const providerLabel = formatDirectCryptoProviderLabel(provider);
  const poolReady =
    provisioningPoolReadyOverride !== undefined
      ? provisioningPoolReadyOverride
      : isProviderPoolReady(provider, cfg);

  const assets = getSolanaPaymentAssets();
  const isFreeTrial =
    Boolean(row.is_free_trial) || row.payment_asset === "FREE";
  const assetSpec =
    row.payment_asset === "FREE"
      ? null
      : (assets[row.payment_asset] ?? assets.USDC);
  const sshCommand =
    row.ssh_host && row.ssh_port
      ? row.ssh_port === 22
        ? `ssh root@${row.ssh_host}`
        : `ssh root@${row.ssh_host} -p ${row.ssh_port}`
      : null;

  const bootSpec = inspectRentalBootSpec(row.docker_image);
  const templateSession = buildRentalTemplateSessionView({
    dockerImage: row.docker_image,
    rentalCode: row.rental_code,
    provider,
    gpuCount: row.gpu_count,
    vramPerGpuGb: row.vram_per_gpu_gb,
    sshHost: row.ssh_host,
    sshPort: row.ssh_port,
    mappedExternalUrl: row.jupyter_url,
    secretKeyMaterial: cfg.fieldEncryptionKey,
  });

  return {
    id: row.id,
    rentalCode: row.rental_code,
    walletAddress: row.wallet_address,
    provider,
    providerLabel,
    isFreeTrial,
    extensionsCount: row.extensions_count ?? 0,
    extendedHours: row.extended_hours ?? 0,
    offerId: row.offer_id,
    vastAskId: row.vast_ask_id,
    gpuModel: row.gpu_model,
    gpuCount: row.gpu_count,
    vramPerGpuGb: row.vram_per_gpu_gb,
    region: row.region,
    dockerImage: row.docker_image,
    resolvedContainerImage: bootSpec.resolvedContainerImage,
    hfRepo: bootSpec.hfRepo ?? templateSession?.resolvedModelRepo ?? null,
    modelLocalDir: bootSpec.modelLocalDir,
    runtype: row.runtype,
    diskGb: row.disk_gb,
    durationHours: row.duration_hours,
    hourlyPriceUsd: row.hourly_price_usd,
    baseComputeUsd: row.base_compute_usd,
    storageCostUsd: row.storage_cost_usd,
    platformFeeBps: row.platform_fee_bps,
    platformFeeUsd: row.platform_fee_usd,
    totalUsd: row.total_usd,
    holderTier: row.holder_tier,
    chainId: row.chain_id,
    paymentAsset: row.payment_asset,
    paymentSymbol: isFreeTrial ? "FREE" : assetSpec!.symbol,
    paymentTokenAddress: row.payment_token_address,
    paymentDecimals: row.payment_decimals,
    isNativePayment: isFreeTrial ? false : assetSpec!.isNative,
    tokenSpotUsd: row.token_spot_usd,
    paymentAmountRaw: row.payment_amount_raw,
    paymentAmountFormatted: row.payment_amount_formatted,
    treasuryWallet: row.treasury_wallet,
    escrowContract: cfg.escrowContract || null,
    escrowLeaseId: computeRentalLeaseId(row.rental_code),
    quoteExpiresAt: row.quote_expires_at,
    txHash: row.tx_hash,
    explorerTxUrl: row.tx_hash
      ? solscanTxUrl(row.tx_hash)
      : null,
    paidAt: row.paid_at,
    vastInstanceId: row.vast_instance_id,
    vastActualStatus: row.vast_actual_status,
    sshHost: row.ssh_host,
    sshPort: row.ssh_port,
    sshCommand,
    jupyterUrl: row.jupyter_url,
    templateSession,
    status: row.status,
    statusReason: row.status_reason,
    leaseStartsAt: row.lease_starts_at,
    leaseExpiresAt: row.lease_expires_at,
    terminatedAt: row.terminated_at,
    createdAt: row.created_at,
    provisioningPoolReady: poolReady,
    directCliFallback: buildNonCustodialDeployCommand({
      provider,
      providerOfferId: row.vast_ask_id,
      gpuModel: row.gpu_model,
      gpuCount: row.gpu_count,
      region: row.region,
    }),
  };
}

export async function getVastCryptoCheckoutConfig(
  walletAddress?: string | null,
  providerHint?: string | null,
  context?: {
    userId?: string | null;
    clientIp?: string | null;
  }
) {
  const cfg = getServerConfig();
  const repo = getRepository();
  const assets = getSolanaPaymentAssets();
  const [spotPrices, standing] = await Promise.all([
    fetchSolanaPaymentSpotPrices(),
    walletAddress ? getWalletTokenStanding(walletAddress) : Promise.resolve(null),
  ]);

  const targetProvider: DirectCryptoProvider =
    providerHint === "vultr" ? "vultr" : "vast";

  const vultrHealth =
    cfg.capabilities.vultrAuthenticated && targetProvider === "vultr"
      ? await probeVultrPoolHealth(cfg.vultrApiKey)
      : null;

  const effectiveVultrReady = cfg.capabilities.vultrAuthenticated
    ? vultrHealth
      ? vultrHealth.ready
      : true
    : false;

  const targetPoolReady =
    targetProvider === "vultr"
      ? effectiveVultrReady
      : cfg.capabilities.vastAuthenticated;

  const ipHash = context?.clientIp ? hashTrialClientIp(context.clientIp) : null;
  const trialStatus = repo.isConfigured()
    ? await repo
        .getFreeTrialStatus({
          userId: context?.userId ?? null,
          walletAddress: walletAddress ?? null,
          ipHash,
          dailyCapUsd: cfg.freeTrialDailyCapUsd,
          maxConcurrent: FREE_TRIAL_MAX_CONCURRENT_NODES,
        })
        .catch(() => null)
    : null;

  const dailySpentUsd = trialStatus?.dailySpentUsd ?? 0;
  const activeGlobalTrials = trialStatus?.activeGlobalTrials ?? 0;
  const dailyRemainingUsd = Math.max(
    0,
    Math.round((cfg.freeTrialDailyCapUsd - dailySpentUsd) * 10000) / 10000
  );
  const concurrencySlotsLeft = Math.max(
    0,
    FREE_TRIAL_MAX_CONCURRENT_NODES - activeGlobalTrials
  );
  const budgetSlotsLeft =
    dailyRemainingUsd <= 0
      ? 0
      : Math.max(1, Math.floor(dailyRemainingUsd / FREE_TRIAL_MAX_HOURLY_USD));
  const dailyRemainingSlots = cfg.freeTrialEnabled
    ? Math.min(concurrencySlotsLeft, budgetSlotsLeft)
    : 0;

  let freeTrial: FreeTrialCheckoutConfig;
  if (!cfg.freeTrialEnabled) {
    freeTrial = {
      enabled: false,
      eligible: false,
      reasonCode: "FREE_TRIAL_DISABLED",
      reasonIfIneligible: "Free 1-hour GPU trial is currently paused.",
      maxHourlyUsd: FREE_TRIAL_MAX_HOURLY_USD,
      maxDiskGbVast: FREE_TRIAL_MAX_DISK_GB_VAST,
      dailyCapUsd: cfg.freeTrialDailyCapUsd,
      dailyRemainingUsd: 0,
      dailyRemainingSlots: 0,
      activeGlobalTrials,
      maxConcurrentTrials: FREE_TRIAL_MAX_CONCURRENT_NODES,
      qualifiedBy: null,
    };
  } else if (!targetPoolReady) {
    freeTrial = {
      enabled: true,
      eligible: false,
      reasonCode: "POOL_UNAVAILABLE",
      reasonIfIneligible:
        "Upstream automated provisioning pool is temporarily unavailable for this provider.",
      maxHourlyUsd: FREE_TRIAL_MAX_HOURLY_USD,
      maxDiskGbVast: FREE_TRIAL_MAX_DISK_GB_VAST,
      dailyCapUsd: cfg.freeTrialDailyCapUsd,
      dailyRemainingUsd,
      dailyRemainingSlots,
      activeGlobalTrials,
      maxConcurrentTrials: FREE_TRIAL_MAX_CONCURRENT_NODES,
      qualifiedBy: null,
    };
  } else if (trialStatus?.alreadyClaimedUser || trialStatus?.alreadyClaimedWallet) {
    freeTrial = {
      enabled: true,
      eligible: false,
      reasonCode: "FREE_TRIAL_ALREADY_CLAIMED",
      reasonIfIneligible:
        "Your wallet has already used its one-time 1-hour free GPU trial.",
      maxHourlyUsd: FREE_TRIAL_MAX_HOURLY_USD,
      maxDiskGbVast: FREE_TRIAL_MAX_DISK_GB_VAST,
      dailyCapUsd: cfg.freeTrialDailyCapUsd,
      dailyRemainingUsd,
      dailyRemainingSlots,
      activeGlobalTrials,
      maxConcurrentTrials: FREE_TRIAL_MAX_CONCURRENT_NODES,
      qualifiedBy: null,
    };
  } else if (trialStatus?.alreadyClaimedIp) {
    freeTrial = {
      enabled: true,
      eligible: false,
      reasonCode: "FREE_TRIAL_ALREADY_CLAIMED",
      reasonIfIneligible:
        "A free 1-hour GPU trial has already been claimed from this network.",
      maxHourlyUsd: FREE_TRIAL_MAX_HOURLY_USD,
      maxDiskGbVast: FREE_TRIAL_MAX_DISK_GB_VAST,
      dailyCapUsd: cfg.freeTrialDailyCapUsd,
      dailyRemainingUsd,
      dailyRemainingSlots,
      activeGlobalTrials,
      maxConcurrentTrials: FREE_TRIAL_MAX_CONCURRENT_NODES,
      qualifiedBy: null,
    };
  } else if ((trialStatus?.activeUserTrials ?? 0) >= 1) {
    freeTrial = {
      enabled: true,
      eligible: false,
      reasonCode: "FREE_TRIAL_ACTIVE_LIMIT",
      reasonIfIneligible: "You already have an active free trial GPU instance running.",
      maxHourlyUsd: FREE_TRIAL_MAX_HOURLY_USD,
      maxDiskGbVast: FREE_TRIAL_MAX_DISK_GB_VAST,
      dailyCapUsd: cfg.freeTrialDailyCapUsd,
      dailyRemainingUsd,
      dailyRemainingSlots,
      activeGlobalTrials,
      maxConcurrentTrials: FREE_TRIAL_MAX_CONCURRENT_NODES,
      qualifiedBy: null,
    };
  } else if (dailyRemainingUsd <= 0) {
    freeTrial = {
      enabled: true,
      eligible: false,
      reasonCode: "FREE_TRIAL_DAILY_CAP_REACHED",
      reasonIfIneligible:
        "Today's global Free GPU Trial budget has been reached. Standard USDC, SOL, and NVDAx checkout remains open.",
      maxHourlyUsd: FREE_TRIAL_MAX_HOURLY_USD,
      maxDiskGbVast: FREE_TRIAL_MAX_DISK_GB_VAST,
      dailyCapUsd: cfg.freeTrialDailyCapUsd,
      dailyRemainingUsd: 0,
      dailyRemainingSlots: 0,
      activeGlobalTrials,
      maxConcurrentTrials: FREE_TRIAL_MAX_CONCURRENT_NODES,
      qualifiedBy: null,
    };
  } else if (activeGlobalTrials >= FREE_TRIAL_MAX_CONCURRENT_NODES) {
    freeTrial = {
      enabled: true,
      eligible: false,
      reasonCode: "FREE_TRIAL_CONCURRENCY_REACHED",
      reasonIfIneligible:
        "All 5 concurrent free trial GPU slots are currently busy. Try again shortly or use instant crypto checkout.",
      maxHourlyUsd: FREE_TRIAL_MAX_HOURLY_USD,
      maxDiskGbVast: FREE_TRIAL_MAX_DISK_GB_VAST,
      dailyCapUsd: cfg.freeTrialDailyCapUsd,
      dailyRemainingUsd,
      dailyRemainingSlots: 0,
      activeGlobalTrials,
      maxConcurrentTrials: FREE_TRIAL_MAX_CONCURRENT_NODES,
      qualifiedBy: null,
    };
  } else if (!walletAddress) {
    freeTrial = {
      enabled: true,
      eligible: false,
      reasonCode: "WALLET_REQUIRED",
      reasonIfIneligible:
        "Connect your Solana wallet (Phantom, Solflare, or Backpack) and sign in (gasless Ed25519 SIWS) to unlock your 1-hour Free GPU Trial.",
      maxHourlyUsd: FREE_TRIAL_MAX_HOURLY_USD,
      maxDiskGbVast: FREE_TRIAL_MAX_DISK_GB_VAST,
      dailyCapUsd: cfg.freeTrialDailyCapUsd,
      dailyRemainingUsd,
      dailyRemainingSlots,
      activeGlobalTrials,
      maxConcurrentTrials: FREE_TRIAL_MAX_CONCURRENT_NODES,
      qualifiedBy: null,
    };
  } else {
    const sybil = await verifyFreeTrialAntiSybilStanding(walletAddress, standing);
    freeTrial = {
      enabled: true,
      eligible: sybil.passed,
      reasonCode: sybil.passed ? null : "ANTI_SYBIL_GATE_FAILED",
      reasonIfIneligible: sybil.reasonIfFailed,
      maxHourlyUsd: FREE_TRIAL_MAX_HOURLY_USD,
      maxDiskGbVast: FREE_TRIAL_MAX_DISK_GB_VAST,
      dailyCapUsd: cfg.freeTrialDailyCapUsd,
      dailyRemainingUsd,
      dailyRemainingSlots,
      activeGlobalTrials,
      maxConcurrentTrials: FREE_TRIAL_MAX_CONCURRENT_NODES,
      qualifiedBy: sybil.qualifiedBy,
    };
  }

  return {
    chainId: SOLANA_CHAIN_ID,
    networkName: "Solana Mainnet",
    treasuryWallet: cfg.treasuryWallet,
    escrowContract: cfg.escrowContract || null,
    supportedProviders: DIRECT_CRYPTO_PROVIDERS,
    vastPoolReady: cfg.capabilities.vastAuthenticated,
    vultrPoolReady: effectiveVultrReady,
    vultrPoolStatus: vultrHealth?.status ?? (cfg.capabilities.vultrAuthenticated ? "ready" : "unconfigured"),
    vultrAvailableCreditUsd: vultrHealth?.availableCreditUsd ?? null,
    provisioningPoolReady: targetPoolReady,
    freeTrial,
    imagePresets: VAST_IMAGE_PRESETS,
    vultrImagePresets: VULTR_IMAGE_PRESETS,
    aiTemplates: AI_STACK_TEMPLATES,
    templateModelChoices: STACK_MODEL_CHOICES,
    popularHfRepos: POPULAR_HF_REPOS,
    popularCustomDockerImages: POPULAR_CUSTOM_DOCKER_IMAGES,
    paymentAssets: Object.values(assets).filter((spec) => spec.enabled).map((spec) => {
      const price = spotPrices[spec.asset];
      return {
        ...spec,
        spotUsd: price,
        available: typeof price === "number" && Number.isFinite(price) && price > 0,
      };
    }),
    spotFetchedAt: spotPrices.fetchedAt,
    spotSource: spotPrices.source,
    standing: standing
      ? {
          tierId: standing.tier.id,
          tierLabel: standing.tier.label,
          balanceFormatted: standing.balanceFormatted,
          baseFeeBps: standing.tier.deskFeeBps,
        }
      : null,
  };
}

export async function createVastCryptoQuote(
  actor: RentalOwnerActor,
  rawInput: unknown
): Promise<VastRentalView> {
  const parsed = CreateVastRentalQuoteSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new VastRentalError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message || "Invalid crypto rental parameters.",
      400
    );
  }
  const input = parsed.data;

  const sshCheck = validateSshPublicKey(input.sshPublicKey);
  if (!sshCheck.valid || !sshCheck.normalized) {
    throw new VastRentalError(
      "INVALID_SSH_KEY",
      sshCheck.error || "Invalid SSH public key.",
      400
    );
  }

  const cfg = getServerConfig();
  if (!cfg.capabilities.encryptionConfigured) {
    throw new VastRentalError(
      "ENCRYPTION_UNCONFIGURED",
      "Server field encryption is not configured.",
      503
    );
  }

  const repo = getRepository();
  const allOffers = await repo.getMarketOffers();

  const directOffers = allOffers.filter(
    (o) =>
      isDirectCryptoProvider(o.provider) &&
      o.availability_status !== "unavailable"
  );

  const requestedOfferTail =
    input.vastAskId || input.offerId.split(":").pop() || "";

  const matchedOffer =
    directOffers.find((o) => o.id === input.offerId) ||
    (requestedOfferTail
      ? directOffers.find((o) => o.provider_offer_id === requestedOfferTail)
      : undefined);

  if (!matchedOffer || !isDirectCryptoProvider(matchedOffer.provider)) {
    throw new VastRentalError(
      "OFFER_UNAVAILABLE",
      "Selected Vast.ai or Vultr Cloud GPU offer is no longer available in the live index. Refresh the market table and select an active GPU offer.",
      404
    );
  }

  const provider: DirectCryptoProvider = matchedOffer.provider;
  const providerOfferId = matchedOffer.provider_offer_id.trim();

  if (provider === "vast" && !/^\d+$/.test(providerOfferId)) {
    throw new VastRentalError(
      "INVALID_OFFER_ASK_ID",
      "Vast.ai offer is missing a numeric ask contract ID.",
      400
    );
  }
  if (provider === "vultr" && !/^[a-zA-Z0-9_-]{3,80}$/.test(providerOfferId)) {
    throw new VastRentalError(
      "INVALID_VULTR_PLAN_ID",
      "Vultr Cloud GPU offer is missing a valid plan identifier.",
      400
    );
  }

  const [spotPrices, standing] = await Promise.all([
    fetchSolanaPaymentSpotPrices(),
    getWalletTokenStanding(actor.walletAddress),
  ]);

  const assets = getSolanaPaymentAssets();
  const assetSpec = assets[input.paymentAsset];
  if (!assetSpec.enabled) {
    throw new VastRentalError(
      "ASSET_NOT_AVAILABLE",
      "Selected SPL settlement token is not yet active on Solana Mainnet. Choose USDC, SOL, or NVDAx.",
      400
    );
  }
  const tokenSpotUsd = spotPrices[input.paymentAsset];

  if (typeof tokenSpotUsd !== "number" || !Number.isFinite(tokenSpotUsd) || tokenSpotUsd <= 0) {
    throw new VastRentalError(
      "SPOT_PRICE_UNAVAILABLE",
      `Live Solana Mainnet spot price for ${assetSpec.symbol} is temporarily unavailable. Select USDC or SOL.`,
      503
    );
  }

  /* On Vultr Cloud GPU & Bare Metal, NVMe disk is included in the plan hourly price */
  const effectiveDiskGb =
    provider === "vultr"
      ? Math.max(20, Math.min(16000, matchedOffer.disk_space_gb ?? input.diskGb))
      : Math.max(20, Math.min(500, input.diskGb));

  const storageRatePerGbMonth =
    matchedOffer.storage_cost_per_gb_month_usd ??
    (provider === "vultr" ? 0 : 0.15);

  const tco = calculateComputeCost({
    gpuModel: matchedOffer.gpu_model,
    gpuCount: matchedOffer.gpu_count,
    durationHours: input.durationHours,
    hourlyPricePerGpuUsd: matchedOffer.price_per_gpu_usd,
    storageGb: effectiveDiskGb,
    storageCostPerGbMonthUsd: storageRatePerGbMonth,
    egressGb: 0,
    egressCostPerGbUsd: 0,
    additionalFlatFeesUsd: 0,
    priceFetchedAt: matchedOffer.fetched_at,
  });

  const subtotalUsd = Math.max(0.05, tco.estimatedTotalCostUsd);
  const feeSchedule = computeEffectiveDeskFee({
    tierId: standing.tier.id,
    settlementAsset: input.paymentAsset,
    budgetUsd: subtotalUsd,
  });

  const platformFeeUsd = feeSchedule.effectiveFeeUsd ?? 0;
  const totalUsd = Math.round((subtotalUsd + platformFeeUsd) * 10000) / 10000;

  const converted = convertUsdToTokenAmount({
    totalUsd,
    tokenSpotUsd,
    decimals: assetSpec.decimals,
  });

  const encryptedSshKey = encryptSensitiveField(
    sshCheck.normalized,
    cfg.fieldEncryptionKey,
    SSH_KEY_AAD
  );

  const bootCheck = normalizeRentalBootSpec({
    dockerImage: input.dockerImage,
    hfRepo: input.hfRepo,
    provider,
    defaultVastImage: VAST_IMAGE_PRESETS[0]!.image,
    defaultVultrImage: VULTR_IMAGE_PRESETS[0]!.image,
  });
  if (!bootCheck.valid || !bootCheck.storedDockerImage) {
    throw new VastRentalError(
      "INVALID_BOOT_IMAGE",
      bootCheck.error || "Invalid container image or Hugging Face repository.",
      400
    );
  }

  const effectiveImage = bootCheck.storedDockerImage;

  const quoteExpiresAtIso = new Date(Date.now() + QUOTE_TTL_MS).toISOString();

  const stored = await repo.createVastRentalQuote({
    rentalCode: generateRentalCode(provider),
    userId: actor.userId,
    walletAddress: actor.walletAddress,
    offerId: matchedOffer.id,
    vastAskId: providerOfferId,
    gpuModel: matchedOffer.gpu_model,
    gpuCount: matchedOffer.gpu_count,
    vramPerGpuGb: matchedOffer.vram_per_gpu_gb,
    region: matchedOffer.region,
    dockerImage: effectiveImage,
    runtype: provider === "vultr" ? "ssh_direct" : input.runtype,
    diskGb: effectiveDiskGb,
    durationHours: input.durationHours,
    sshPublicKeyEncrypted: encryptedSshKey,
    hourlyPriceUsd: matchedOffer.hourly_price_usd,
    baseComputeUsd: tco.estimatedComputeCostUsd,
    storageCostUsd: tco.estimatedStorageCostUsd,
    platformFeeBps: feeSchedule.effectiveFeeBps,
    platformFeeUsd,
    totalUsd,
    holderTier: standing.tier.id,
    chainId: SOLANA_CHAIN_ID,
    paymentAsset: input.paymentAsset,
    paymentTokenAddress: assetSpec.tokenAddress,
    paymentDecimals: assetSpec.decimals,
    tokenSpotUsd,
    paymentAmountRaw: converted.amountRaw,
    paymentAmountFormatted: converted.amountFormatted,
    treasuryWallet: cfg.treasuryWallet,
    quoteExpiresAtIso,
  });

  let poolReadyForQuote = isProviderPoolReady(provider, cfg);
  if (provider === "vultr" && poolReadyForQuote) {
    const health = await probeVultrPoolHealth(cfg.vultrApiKey);
    if (
      !health.ready ||
      (health.availableCreditUsd !== null &&
        tco.estimatedComputeCostUsd > health.availableCreditUsd)
    ) {
      poolReadyForQuote = false;
    }
  }

  return mapStoredRentalToView(stored, poolReadyForQuote);
}

export async function confirmVastCryptoPaymentAndProvision(
  actor: RentalOwnerActor,
  rentalId: string,
  rawBody: unknown
): Promise<VastRentalView> {
  const parsed = ConfirmVastRentalPaymentSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new VastRentalError(
      "INVALID_TX_HASH",
      parsed.error.issues[0]?.message || "Invalid transaction hash.",
      400
    );
  }

  const cfg = getServerConfig();
  const repo = getRepository();
  const existing = await repo.getVastRentalForOwner(actor.userId, rentalId);
  if (!existing) {
    throw new VastRentalError("NOT_FOUND", "Rental quote not found.", 404);
  }
  if (existing.is_free_trial || existing.payment_asset === "FREE") {
    throw new VastRentalError(
      "FREE_TRIAL_NO_ONCHAIN_PAYMENT",
      "Free 1-hour GPU trial instances do not require an on-chain payment transaction.",
      400
    );
  }

  const provider = resolveRentalProvider(existing);
  const providerLabel = formatDirectCryptoProviderLabel(provider);

  if (!isProviderPoolReady(provider, cfg)) {
    throw new VastRentalError(
      provider === "vultr"
        ? "VULTR_POOL_NOT_CONFIGURED"
        : "VAST_POOL_NOT_CONFIGURED",
      provider === "vultr"
        ? "Upstream Vultr automated provisioning key (VULTR_API_KEY) is not active yet. On-chain settlement is paused to protect user funds."
        : "Upstream Vast.ai automated provisioning key (VAST_API_KEY) is not active yet. On-chain settlement is paused to protect user funds.",
      503
    );
  }

  const cleanTx = parsed.data.txHash.trim();

  // Idempotent return if already provisioned with the same txHash
  if (
    existing.tx_hash === cleanTx &&
    existing.vast_instance_id &&
    (existing.status === "provisioning" || existing.status === "running")
  ) {
    return refreshUserVastRental(actor, rentalId);
  }

  if (existing.status === "quoted" && Date.parse(existing.quote_expires_at) < Date.now() - 5 * 60_000) {
    throw new VastRentalError(
      "QUOTE_EXPIRED",
      "This crypto payment quote has expired. Generate a fresh quote before paying.",
      409
    );
  }

  // 1. Cryptographically verify on-chain receipt on Solana Mainnet
  const verification = await verifySolanaRentalPayment({
    txHash: cleanTx,
    expectedPayerWallet: existing.wallet_address,
    expectedTreasuryWallet: existing.treasury_wallet,
    expectedEscrowContract: cfg.escrowContract || null,
    expectedRentalCode: existing.rental_code,
    paymentAsset: existing.payment_asset,
    expectedTokenAddress: existing.payment_token_address,
    expectedAmountRaw: BigInt(existing.payment_amount_raw),
  });

  if (!verification.verified) {
    throw new VastRentalError(
      verification.code || "PAYMENT_VERIFICATION_FAILED",
      verification.message || "Unable to verify payment on Solana Mainnet.",
      400
    );
  }

  // 2. Atomically claim txHash in database (prevents replay across rentals)
  const claimed = await repo.claimVastRentalTx({
    userId: actor.userId,
    rentalId: existing.id,
    txHash: cleanTx,
    blockNumber: verification.blockNumber ?? 0,
  });

  if (!claimed.ok || !claimed.rental) {
    const code = claimed.code || "CLAIM_FAILED";
    const msg =
      code === "TX_ALREADY_USED"
        ? "This transaction hash has already been redeemed for another GPU rental."
        : "Unable to bind transaction hash to this rental.";
    throw new VastRentalError(code, msg, 409);
  }

  // 3. Decrypt user's SSH public key in memory and provision upstream instance
  const sshPublicKey = decryptSensitiveField(
    existing.ssh_public_key_encrypted,
    cfg.fieldEncryptionKey,
    SSH_KEY_AAD
  );

  const stackApiKey = deriveRentalStackApiKey(
    existing.rental_code,
    cfg.fieldEncryptionKey
  );

  if (provider === "vultr") {
    const vultrAdapter = getVultrGatewayAdapter();
    const isBareMetal =
      existing.offer_id.includes(":bare_metal:") ||
      existing.vast_ask_id.startsWith("vbm-");

    const provRes = await vultrAdapter.provisionInstance({
      apiKey: cfg.vultrApiKey,
      planId: existing.vast_ask_id,
      isBareMetal,
      regionLabel: existing.region,
      imageRef: existing.docker_image,
      sshPublicKey,
      rentalCode: existing.rental_code,
      gpuCount: existing.gpu_count,
      vramPerGpuGb: existing.vram_per_gpu_gb,
      stackApiKey,
    });

    if (!provRes.ok || !provRes.instanceId) {
      if (verification.settlementMode === "escrow") {
        await refundEscrowLeaseBestEffort({
          rentalCode: existing.rental_code,
          reason: "VULTR_ALLOCATION_UNAVAILABLE",
        });
      }
      const failedRow = await repo.updateVastRentalInstance({
        rentalId: existing.id,
        status: "failed_credit_owed",
        statusReason: `Verified on-chain payment (${cleanTx.slice(0, 10)}...), but ${providerLabel} allocation failed: ${provRes.errorMessage || "Plan temporarily out of stock in region"}. Full credit recorded for retry/refund.`,
      });
      return mapStoredRentalToView(failedRow ?? claimed.rental, true);
    }

    if (verification.settlementMode === "escrow") {
      await confirmEscrowDeliveryBestEffort({
        rentalCode: existing.rental_code,
        providerInstanceRef: `vultr:${provRes.instanceId}`,
      });
    }

    const startsAtMs = Date.now();
    const startsAtIso = new Date(startsAtMs).toISOString();
    const expiresAtIso = new Date(
      startsAtMs + existing.duration_hours * 3600 * 1000
    ).toISOString();

    const initialInspect = await vultrAdapter.inspectInstance({
      apiKey: cfg.vultrApiKey,
      instanceId: provRes.instanceId,
    });

    const nextStatus: VastRentalStatus =
      initialInspect.actualStatus === "running" && initialInspect.sshHost
        ? "running"
        : "provisioning";

    const updated = await repo.updateVastRentalInstance({
      rentalId: existing.id,
      status: nextStatus,
      vastInstanceId: provRes.instanceId,
      vastActualStatus: initialInspect.actualStatus ?? "installingbooting",
      sshHost: initialInspect.sshHost,
      sshPort: initialInspect.sshPort,
      jupyterUrl: null,
      statusReason: null,
      leaseStartsAtIso: startsAtIso,
      leaseExpiresAtIso: expiresAtIso,
    });

    return mapStoredRentalToView(updated ?? claimed.rental, true);
  }

  /* Vast.ai provisioning path with automatic equivalent-host fallback */
  const vastAdapter = getVastGatewayAdapter();
  const allOffers = await repo.getMarketOffers();
  const fallbackAsks = allOffers
    .filter(
      (o) =>
        o.provider === "vast" &&
        o.availability_status !== "unavailable" &&
        o.provider_offer_id !== existing.vast_ask_id &&
        o.gpu_model.toLowerCase() === existing.gpu_model.toLowerCase() &&
        o.gpu_count >= existing.gpu_count &&
        o.vram_per_gpu_gb >= existing.vram_per_gpu_gb &&
        o.hourly_price_usd <= existing.hourly_price_usd * 1.08 &&
        /^\d+$/.test(o.provider_offer_id)
    )
    .sort((a, b) => a.hourly_price_usd - b.hourly_price_usd)
    .slice(0, 2)
    .map((o) => o.provider_offer_id);

  const triedAsks = new Set<string>();
  const askCandidates = [existing.vast_ask_id, ...fallbackAsks];
  let provisionedId: string | null = null;
  let lastVastError = "Host offer became unavailable.";

  for (const candidateAskId of askCandidates) {
    if (triedAsks.has(candidateAskId)) continue;
    triedAsks.add(candidateAskId);

    const res = await vastAdapter.provisionInstance({
      apiKey: cfg.vastApiKey,
      vastAskId: candidateAskId,
      dockerImage: existing.docker_image,
      diskGb: existing.disk_gb,
      runtype: existing.runtype,
      sshPublicKey,
      rentalCode: existing.rental_code,
      gpuCount: existing.gpu_count,
      vramPerGpuGb: existing.vram_per_gpu_gb,
      stackApiKey,
    });
    if (res.ok && res.instanceId) {
      provisionedId = res.instanceId;
      break;
    }
    if (res.errorMessage) {
      lastVastError = res.errorMessage;
    }
  }

  /* Live on-demand catalog fallback if cached asks were rented seconds earlier */
  if (!provisionedId && !process.env.VITEST) {
    try {
      const liveCatalog = await fetchVastOffers({
        supabaseUrl: cfg.supabaseUrl,
        timeoutMs: 8_000,
      });
      if (liveCatalog.status === "healthy" && liveCatalog.offers.length > 0) {
        const liveFallbacks = liveCatalog.offers
          .filter(
            (o) =>
              o.availability_status !== "unavailable" &&
              !triedAsks.has(o.provider_offer_id) &&
              o.gpu_model.toLowerCase() === existing.gpu_model.toLowerCase() &&
              o.gpu_count >= existing.gpu_count &&
              o.vram_per_gpu_gb >= existing.vram_per_gpu_gb &&
              o.hourly_price_usd <= existing.hourly_price_usd * 1.1 &&
              /^\d+$/.test(o.provider_offer_id)
          )
          .sort((a, b) => a.hourly_price_usd - b.hourly_price_usd)
          .slice(0, 3)
          .map((o) => o.provider_offer_id);

        for (const liveAskId of liveFallbacks) {
          triedAsks.add(liveAskId);
          const res = await vastAdapter.provisionInstance({
            apiKey: cfg.vastApiKey,
            vastAskId: liveAskId,
            dockerImage: existing.docker_image,
            diskGb: existing.disk_gb,
            runtype: existing.runtype,
            sshPublicKey,
            rentalCode: existing.rental_code,
            gpuCount: existing.gpu_count,
            vramPerGpuGb: existing.vram_per_gpu_gb,
            stackApiKey,
          });
          if (res.ok && res.instanceId) {
            provisionedId = res.instanceId;
            break;
          }
          if (res.errorMessage) {
            lastVastError = res.errorMessage;
          }
        }
      }
    } catch {
      // Preserve lastVastError from initial provisioning attempts
    }
  }

  if (!provisionedId) {
    if (verification.settlementMode === "escrow") {
      await refundEscrowLeaseBestEffort({
        rentalCode: existing.rental_code,
        reason: "VAST_ALLOCATION_UNAVAILABLE",
      });
    }
    const failedRow = await repo.updateVastRentalInstance({
      rentalId: existing.id,
      status: "failed_credit_owed",
      statusReason: `Verified on-chain payment (${cleanTx.slice(0, 10)}...), but Vast.ai host allocation failed: ${lastVastError}. Full credit recorded for retry/refund.`,
    });
    return mapStoredRentalToView(failedRow ?? claimed.rental, true);
  }

  if (verification.settlementMode === "escrow") {
    await confirmEscrowDeliveryBestEffort({
      rentalCode: existing.rental_code,
      providerInstanceRef: `vast:${provisionedId}`,
    });
  }

  const startsAtMs = Date.now();
  const startsAtIso = new Date(startsAtMs).toISOString();
  const expiresAtIso = new Date(
    startsAtMs + existing.duration_hours * 3600 * 1000
  ).toISOString();

  const initialInspect = await vastAdapter.inspectInstance({
    apiKey: cfg.vastApiKey,
    instanceId: provisionedId,
  });

  const nextStatus: VastRentalStatus =
    initialInspect.actualStatus === "running" && initialInspect.sshHost
      ? "running"
      : "provisioning";

  const updated = await repo.updateVastRentalInstance({
    rentalId: existing.id,
    status: nextStatus,
    vastInstanceId: provisionedId,
    vastActualStatus: initialInspect.actualStatus ?? "loading",
    sshHost: initialInspect.sshHost,
    sshPort: initialInspect.sshPort,
    jupyterUrl: initialInspect.jupyterUrl,
    statusReason: null,
    leaseStartsAtIso: startsAtIso,
    leaseExpiresAtIso: expiresAtIso,
  });

  return mapStoredRentalToView(updated ?? claimed.rental, true);
}

export async function refreshUserVastRental(
  actor: RentalOwnerActor,
  rentalId: string
): Promise<VastRentalView> {
  const cfg = getServerConfig();
  const repo = getRepository();
  const row = await repo.getVastRentalForOwner(actor.userId, rentalId);
  if (!row) {
    throw new VastRentalError("NOT_FOUND", "Rental record not found.", 404);
  }

  const provider = resolveRentalProvider(row);
  const poolReady = isProviderPoolReady(provider, cfg);

  if (
    !row.vast_instance_id ||
    !poolReady ||
    row.status === "terminated" ||
    row.status === "expired" ||
    row.status === "quoted" ||
    row.status === "failed_credit_owed"
  ) {
    return mapStoredRentalToView(row, poolReady);
  }

  // Enforce prepaid duration ceiling on refresh as well
  if (row.lease_expires_at && Date.parse(row.lease_expires_at) <= Date.now()) {
    if (provider === "vultr") {
      await getVultrGatewayAdapter().destroyInstance({
        apiKey: cfg.vultrApiKey,
        instanceId: row.vast_instance_id,
        rentalCode: row.rental_code,
      });
    } else {
      await getVastGatewayAdapter().destroyInstance({
        apiKey: cfg.vastApiKey,
        instanceId: row.vast_instance_id,
      });
    }
    const expiredRow = await repo.updateVastRentalInstance({
      rentalId: row.id,
      status: "expired",
      vastActualStatus: "terminated",
      statusReason: row.is_free_trial
        ? "1-hour Free GPU Trial window completed; GPU instance destroyed automatically."
        : "Prepaid crypto rental window completed; GPU instance destroyed automatically.",
      terminatedAtIso: new Date().toISOString(),
    });
    return mapStoredRentalToView(expiredRow ?? row, true);
  }

  const inspected =
    provider === "vultr"
      ? await getVultrGatewayAdapter().inspectInstance({
          apiKey: cfg.vultrApiKey,
          instanceId: row.vast_instance_id,
        })
      : await getVastGatewayAdapter().inspectInstance({
          apiKey: cfg.vastApiKey,
          instanceId: row.vast_instance_id,
        });

  if (!inspected.ok) {
    return mapStoredRentalToView(row, true);
  }

  let mappedStatus: VastRentalStatus = row.status;
  if (inspected.actualStatus === "running") {
    mappedStatus = "running";
  } else if (inspected.actualStatus === "stopped" || inspected.actualStatus === "exited") {
    mappedStatus = "stopped";
  } else if (inspected.actualStatus === "terminated") {
    mappedStatus = "terminated";
  } else {
    mappedStatus = "provisioning";
  }

  const updated = await repo.updateVastRentalInstance({
    rentalId: row.id,
    status: mappedStatus,
    vastActualStatus: inspected.actualStatus,
    sshHost: inspected.sshHost ?? row.ssh_host,
    sshPort: inspected.sshPort ?? row.ssh_port,
    jupyterUrl: inspected.jupyterUrl ?? row.jupyter_url,
    statusReason: row.status_reason,
  });

  return mapStoredRentalToView(updated ?? row, true);
}

export async function destroyUserVastRental(
  actor: RentalOwnerActor,
  rentalId: string
): Promise<VastRentalView> {
  const cfg = getServerConfig();
  const repo = getRepository();
  const row = await repo.getVastRentalForOwner(actor.userId, rentalId);
  if (!row) {
    throw new VastRentalError("NOT_FOUND", "Rental record not found.", 404);
  }

  const provider = resolveRentalProvider(row);
  const poolReady = isProviderPoolReady(provider, cfg);

  if (row.vast_instance_id && poolReady) {
    const res =
      provider === "vultr"
        ? await getVultrGatewayAdapter().destroyInstance({
            apiKey: cfg.vultrApiKey,
            instanceId: row.vast_instance_id,
            rentalCode: row.rental_code,
          })
        : await getVastGatewayAdapter().destroyInstance({
            apiKey: cfg.vastApiKey,
            instanceId: row.vast_instance_id,
          });
    if (!res.ok) {
      throw new VastRentalError(
        provider === "vultr" ? "VULTR_DESTROY_FAILED" : "VAST_DESTROY_FAILED",
        res.errorMessage ||
          `Unable to terminate ${formatDirectCryptoProviderLabel(provider)} instance.`,
        502
      );
    }
  }

  const updated = await repo.updateVastRentalInstance({
    rentalId: row.id,
    status: "terminated",
    vastActualStatus: "terminated",
    statusReason: "Terminated by wallet owner.",
    terminatedAtIso: new Date().toISOString(),
  });

  return mapStoredRentalToView(updated ?? row, poolReady);
}

export async function listUserVastRentalViews(
  actor: RentalOwnerActor
): Promise<VastRentalView[]> {
  const cfg = getServerConfig();
  const repo = getRepository();
  const rows = await repo.listUserVastRentals(actor.userId);
  return rows.map((r) =>
    mapStoredRentalToView(r, isProviderPoolReady(resolveRentalProvider(r), cfg))
  );
}

export async function getOwnedVastRentalRawRow(
  actor: RentalOwnerActor,
  rentalId: string
): Promise<StoredVastRentalRow> {
  const repo = getRepository();
  const row = await repo.getVastRentalForOwner(actor.userId, rentalId);
  if (!row) {
    throw new VastRentalError("NOT_FOUND", "Rental record not found.", 404);
  }
  return row;
}

export async function terminateExpiredVastRentals(): Promise<{
  checked: number;
  terminated: number;
}> {
  const cfg = getServerConfig();
  if (
    !cfg.capabilities.databaseConfigured ||
    (!cfg.capabilities.vastAuthenticated && !cfg.capabilities.vultrAuthenticated)
  ) {
    return { checked: 0, terminated: 0 };
  }

  const repo = getRepository();
  const dueRows = await repo.listDueVastRentalsForExpiry();
  if (dueRows.length === 0) {
    return { checked: 0, terminated: 0 };
  }

  let terminated = 0;

  for (const row of dueRows) {
    if (!row.vast_instance_id) continue;
    const provider = resolveRentalProvider(row);
    if (!isProviderPoolReady(provider, cfg)) continue;

    const res =
      provider === "vultr"
        ? await getVultrGatewayAdapter().destroyInstance({
            apiKey: cfg.vultrApiKey,
            instanceId: row.vast_instance_id,
            rentalCode: row.rental_code,
          })
        : await getVastGatewayAdapter().destroyInstance({
            apiKey: cfg.vastApiKey,
            instanceId: row.vast_instance_id,
          });

    if (res.ok) {
      await repo.updateVastRentalInstance({
        rentalId: row.id,
        status: "expired",
        vastActualStatus: "terminated",
        statusReason: row.is_free_trial
          ? "1-hour Free GPU Trial expired; destroyed by automated 5-minute Cron enforcer."
          : "Prepaid crypto lease expired; destroyed by automated Cron enforcer.",
        terminatedAtIso: new Date().toISOString(),
      });
      terminated += 1;
    }
  }

  return { checked: dueRows.length, terminated };
}

export async function claimAndProvisionFreeVastRental(
  actor: RentalOwnerActor,
  rawInput: unknown,
  clientIp: string
): Promise<VastRentalView> {
  const parsed = CreateFreeTrialRentalSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new VastRentalError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message || "Invalid free GPU trial parameters.",
      400
    );
  }
  const input = parsed.data;

  if (input.durationHours !== FREE_TRIAL_DURATION_HOURS) {
    throw new VastRentalError(
      "TRIAL_DURATION_EXCEEDED",
      "Free GPU Trial is strictly limited to 1 hour (durationHours = 1).",
      400
    );
  }

  const cfg = getServerConfig();
  if (!cfg.freeTrialEnabled) {
    throw new VastRentalError(
      "FREE_TRIAL_DISABLED",
      "Free 1-hour GPU trial is currently disabled. Use standard USDC, SOL, or NVDAx checkout.",
      403
    );
  }

  if (!cfg.capabilities.encryptionConfigured) {
    throw new VastRentalError(
      "ENCRYPTION_UNCONFIGURED",
      "Server field encryption is not configured.",
      503
    );
  }

  const sshCheck = validateSshPublicKey(input.sshPublicKey);
  if (!sshCheck.valid || !sshCheck.normalized) {
    throw new VastRentalError(
      "INVALID_SSH_KEY",
      sshCheck.error || "Invalid SSH public key.",
      400
    );
  }

  const repo = getRepository();
  const allOffers = await repo.getMarketOffers();
  const directOffers = allOffers.filter(
    (o) =>
      isDirectCryptoProvider(o.provider) &&
      o.availability_status !== "unavailable"
  );

  const requestedOfferTail =
    input.vastAskId || input.offerId.split(":").pop() || "";

  const matchedOffer =
    directOffers.find((o) => o.id === input.offerId) ||
    (requestedOfferTail
      ? directOffers.find((o) => o.provider_offer_id === requestedOfferTail)
      : undefined);

  if (!matchedOffer || !isDirectCryptoProvider(matchedOffer.provider)) {
    throw new VastRentalError(
      "OFFER_UNAVAILABLE",
      "Selected Vast.ai or Vultr Cloud GPU offer is no longer available in the live index. Pick another GPU offer.",
      404
    );
  }

  const provider: DirectCryptoProvider = matchedOffer.provider;
  const providerLabel = formatDirectCryptoProviderLabel(provider);
  const providerOfferId = matchedOffer.provider_offer_id.trim();

  if (provider === "vast" && !/^\d+$/.test(providerOfferId)) {
    throw new VastRentalError(
      "INVALID_OFFER_ASK_ID",
      "Vast.ai offer is missing a numeric ask contract ID.",
      400
    );
  }
  if (provider === "vultr" && !/^[a-zA-Z0-9_-]{3,80}$/.test(providerOfferId)) {
    throw new VastRentalError(
      "INVALID_VULTR_PLAN_ID",
      "Vultr Cloud GPU offer is missing a valid plan identifier.",
      400
    );
  }

  if (matchedOffer.hourly_price_usd > FREE_TRIAL_MAX_HOURLY_USD + 1e-9) {
    throw new VastRentalError(
      "TRIAL_PRICE_CAP_EXCEEDED",
      `Free 1-hour GPU trial supports offers up to $${FREE_TRIAL_MAX_HOURLY_USD.toFixed(2)}/hr (selected offer is $${matchedOffer.hourly_price_usd.toFixed(2)}/hr).`,
      400
    );
  }

  if (provider === "vast" && input.diskGb > FREE_TRIAL_MAX_DISK_GB_VAST) {
    throw new VastRentalError(
      "TRIAL_DISK_CAP_EXCEEDED",
      `Free 1-hour GPU trial supports up to ${FREE_TRIAL_MAX_DISK_GB_VAST} GB container disk on Vast.ai.`,
      400
    );
  }

  const effectiveDiskGb =
    provider === "vultr"
      ? Math.max(20, Math.min(16000, matchedOffer.disk_space_gb ?? input.diskGb))
      : Math.max(20, Math.min(FREE_TRIAL_MAX_DISK_GB_VAST, input.diskGb));

  const storageRatePerGbMonth =
    matchedOffer.storage_cost_per_gb_month_usd ??
    (provider === "vultr" ? 0 : 0.15);

  const tco = calculateComputeCost({
    gpuModel: matchedOffer.gpu_model,
    gpuCount: matchedOffer.gpu_count,
    durationHours: FREE_TRIAL_DURATION_HOURS,
    hourlyPricePerGpuUsd: matchedOffer.price_per_gpu_usd,
    storageGb: effectiveDiskGb,
    storageCostPerGbMonthUsd: storageRatePerGbMonth,
    egressGb: 0,
    egressCostPerGbUsd: 0,
    additionalFlatFeesUsd: 0,
    priceFetchedAt: matchedOffer.fetched_at,
  });

  const costUsd =
    Math.round(
      (tco.estimatedComputeCostUsd + tco.estimatedStorageCostUsd) * 10000
    ) / 10000;

  if (costUsd > FREE_TRIAL_MAX_TOTAL_COST_USD + 1e-9) {
    throw new VastRentalError(
      "TRIAL_PRICE_CAP_EXCEEDED",
      `Total 1-hour compute + storage cost ($${costUsd.toFixed(2)}) exceeds the $${FREE_TRIAL_MAX_TOTAL_COST_USD.toFixed(2)} Free Trial cap. Reduce disk size or pick a lower-priced GPU.`,
      400
    );
  }

  if (!isProviderPoolReady(provider, cfg)) {
    throw new VastRentalError(
      provider === "vultr"
        ? "VULTR_POOL_NOT_CONFIGURED"
        : "VAST_POOL_NOT_CONFIGURED",
      `${providerLabel} automated provisioning pool is currently offline.`,
      503
    );
  }

  if (provider === "vultr") {
    const vultrHealth = await probeVultrPoolHealth(cfg.vultrApiKey);
    if (
      !vultrHealth.ready ||
      (vultrHealth.availableCreditUsd !== null &&
        costUsd > vultrHealth.availableCreditUsd)
    ) {
      throw new VastRentalError(
        "VULTR_POOL_DEPLETED",
        "Vultr Cloud GPU pool capacity is temporarily unavailable. Pick a Vast.ai Free Trial GPU or try again later.",
        503
      );
    }
  }

  /* On-chain Anti-Sybil Gate (>= 100,000 SPL OR >= 1 USDC OR >= 0.0005 ETH on Solana Mainnet) */
  const sybil = await verifyFreeTrialAntiSybilStanding(actor.walletAddress);
  if (!sybil.passed) {
    throw new VastRentalError(
      "ANTI_SYBIL_GATE_FAILED",
      sybil.reasonIfFailed ||
        "Wallet does not meet Solana Mainnet Anti-Sybil requirements for the Free 1-Hour GPU Trial.",
      403
    );
  }

  const encryptedSshKey = encryptSensitiveField(
    sshCheck.normalized,
    cfg.fieldEncryptionKey,
    SSH_KEY_AAD
  );

  const bootCheck = normalizeRentalBootSpec({
    dockerImage: input.dockerImage,
    hfRepo: input.hfRepo,
    provider,
    defaultVastImage: VAST_IMAGE_PRESETS[0]!.image,
    defaultVultrImage: VULTR_IMAGE_PRESETS[0]!.image,
  });
  if (!bootCheck.valid || !bootCheck.storedDockerImage) {
    throw new VastRentalError(
      "INVALID_BOOT_IMAGE",
      bootCheck.error || "Invalid container image or Hugging Face repository.",
      400
    );
  }

  const effectiveImage = bootCheck.storedDockerImage;

  const ipHash = hashTrialClientIp(clientIp);
  const sshPubkeyHash = hashTrialSshPublicKey(sshCheck.normalized);
  const rentalCode = generateRentalCode(provider);

  const claimed = await repo.claimFreeGpuTrial({
    rentalCode,
    userId: actor.userId,
    walletAddress: actor.walletAddress,
    ipHash,
    sshPubkeyHash,
    offerId: matchedOffer.id,
    vastAskId: providerOfferId,
    gpuModel: matchedOffer.gpu_model,
    gpuCount: matchedOffer.gpu_count,
    vramPerGpuGb: matchedOffer.vram_per_gpu_gb,
    region: matchedOffer.region,
    dockerImage: effectiveImage,
    runtype: provider === "vultr" ? "ssh_direct" : input.runtype,
    diskGb: effectiveDiskGb,
    sshPublicKeyEncrypted: encryptedSshKey,
    hourlyPriceUsd: matchedOffer.hourly_price_usd,
    baseComputeUsd: tco.estimatedComputeCostUsd,
    storageCostUsd: tco.estimatedStorageCostUsd,
    costUsd,
    holderTier: sybil.standing.tier.id,
    chainId: SOLANA_CHAIN_ID,
    treasuryWallet: cfg.treasuryWallet,
    dailyCapUsd: cfg.freeTrialDailyCapUsd,
    maxConcurrent: FREE_TRIAL_MAX_CONCURRENT_NODES,
  });

  if (!claimed.ok || !claimed.rental) {
    const code = claimed.code || "FREE_TRIAL_CLAIM_REJECTED";
    const status =
      code === "FREE_TRIAL_DAILY_CAP_REACHED" ||
      code === "FREE_TRIAL_CONCURRENCY_REACHED"
        ? 429
        : code === "FREE_TRIAL_ALREADY_CLAIMED" ||
            code === "FREE_TRIAL_ACTIVE_LIMIT"
          ? 409
          : 400;
    throw new VastRentalError(
      code,
      claimed.reason || "Unable to claim Free 1-Hour GPU Trial.",
      status
    );
  }

  const claimedRental = claimed.rental;
  const stackApiKey = deriveRentalStackApiKey(
    claimedRental.rental_code,
    cfg.fieldEncryptionKey
  );

  try {
    if (provider === "vultr") {
      const vultrAdapter = getVultrGatewayAdapter();
      const isBareMetal =
        claimedRental.offer_id.includes(":bare_metal:") ||
        claimedRental.vast_ask_id.startsWith("vbm-");

      const provRes = await vultrAdapter.provisionInstance({
        apiKey: cfg.vultrApiKey,
        planId: claimedRental.vast_ask_id,
        isBareMetal,
        regionLabel: claimedRental.region,
        imageRef: claimedRental.docker_image,
        sshPublicKey: sshCheck.normalized,
        rentalCode: claimedRental.rental_code,
        gpuCount: claimedRental.gpu_count,
        vramPerGpuGb: claimedRental.vram_per_gpu_gb,
        stackApiKey,
      });

      if (!provRes.ok || !provRes.instanceId) {
        await repo.rollbackFreeGpuTrial(
          claimedRental.id,
          provRes.errorMessage || "Vultr allocation failed"
        );
        throw new VastRentalError(
          "TRIAL_PROVISIONING_FAILED",
          `${providerLabel} could not allocate this instance (${provRes.errorMessage || "plan out of stock in region"}). Your 1-hour Free Trial was NOT consumed; pick another Free Trial GPU and retry.`,
          502
        );
      }

      const startsAtMs = Date.now();
      const startsAtIso = new Date(startsAtMs).toISOString();
      const expiresAtIso = new Date(startsAtMs + 3600 * 1000).toISOString();

      const initialInspect = await vultrAdapter.inspectInstance({
        apiKey: cfg.vultrApiKey,
        instanceId: provRes.instanceId,
      });

      const nextStatus: VastRentalStatus =
        initialInspect.actualStatus === "running" && initialInspect.sshHost
          ? "running"
          : "provisioning";

      const updated = await repo.updateVastRentalInstance({
        rentalId: claimedRental.id,
        status: nextStatus,
        vastInstanceId: provRes.instanceId,
        vastActualStatus: initialInspect.actualStatus ?? "installingbooting",
        sshHost: initialInspect.sshHost,
        sshPort: initialInspect.sshPort,
        jupyterUrl: null,
        statusReason: null,
        leaseStartsAtIso: startsAtIso,
        leaseExpiresAtIso: expiresAtIso,
      });

      return mapStoredRentalToView(updated ?? claimedRental, true);
    }

    /* Vast.ai provisioning with equivalent-host fallback strictly capped <= $1.00 total */
    const maxAllowedFallbackHourly = Math.max(
      0,
      Math.min(
        FREE_TRIAL_MAX_HOURLY_USD,
        FREE_TRIAL_MAX_TOTAL_COST_USD - tco.estimatedStorageCostUsd,
        claimedRental.hourly_price_usd * 1.08
      )
    );

    const vastAdapter = getVastGatewayAdapter();
    const fallbackAsks = allOffers
      .filter(
        (o) =>
          o.provider === "vast" &&
          o.availability_status !== "unavailable" &&
          o.provider_offer_id !== claimedRental.vast_ask_id &&
          o.gpu_model.toLowerCase() === claimedRental.gpu_model.toLowerCase() &&
          o.gpu_count >= claimedRental.gpu_count &&
          o.vram_per_gpu_gb >= claimedRental.vram_per_gpu_gb &&
          o.hourly_price_usd <= maxAllowedFallbackHourly + 1e-9 &&
          /^\d+$/.test(o.provider_offer_id)
      )
      .sort((a, b) => a.hourly_price_usd - b.hourly_price_usd)
      .slice(0, 2)
      .map((o) => o.provider_offer_id);

    const triedAsks = new Set<string>();
    const askCandidates = [claimedRental.vast_ask_id, ...fallbackAsks];
    let provisionedId: string | null = null;
    let lastVastError = "Host offer became unavailable.";

    for (const candidateAskId of askCandidates) {
      if (triedAsks.has(candidateAskId)) continue;
      triedAsks.add(candidateAskId);

      const res = await vastAdapter.provisionInstance({
        apiKey: cfg.vastApiKey,
        vastAskId: candidateAskId,
        dockerImage: claimedRental.docker_image,
        diskGb: claimedRental.disk_gb,
        runtype: claimedRental.runtype,
        sshPublicKey: sshCheck.normalized,
        rentalCode: claimedRental.rental_code,
        gpuCount: claimedRental.gpu_count,
        vramPerGpuGb: claimedRental.vram_per_gpu_gb,
        stackApiKey,
      });
      if (res.ok && res.instanceId) {
        provisionedId = res.instanceId;
        break;
      }
      if (res.errorMessage) {
        lastVastError = res.errorMessage;
      }
    }

    if (!provisionedId && !process.env.VITEST) {
      try {
        const liveCatalog = await fetchVastOffers({
          supabaseUrl: cfg.supabaseUrl,
          timeoutMs: 8_000,
        });
        if (liveCatalog.status === "healthy" && liveCatalog.offers.length > 0) {
          const liveFallbacks = liveCatalog.offers
            .filter(
              (o) =>
                o.availability_status !== "unavailable" &&
                !triedAsks.has(o.provider_offer_id) &&
                o.gpu_model.toLowerCase() === claimedRental.gpu_model.toLowerCase() &&
                o.gpu_count >= claimedRental.gpu_count &&
                o.vram_per_gpu_gb >= claimedRental.vram_per_gpu_gb &&
                o.hourly_price_usd <= maxAllowedFallbackHourly + 1e-9 &&
                /^\d+$/.test(o.provider_offer_id)
            )
            .sort((a, b) => a.hourly_price_usd - b.hourly_price_usd)
            .slice(0, 3)
            .map((o) => o.provider_offer_id);

          for (const liveAskId of liveFallbacks) {
            triedAsks.add(liveAskId);
            const res = await vastAdapter.provisionInstance({
              apiKey: cfg.vastApiKey,
              vastAskId: liveAskId,
              dockerImage: claimedRental.docker_image,
              diskGb: claimedRental.disk_gb,
              runtype: claimedRental.runtype,
              sshPublicKey: sshCheck.normalized,
              rentalCode: claimedRental.rental_code,
              gpuCount: claimedRental.gpu_count,
              vramPerGpuGb: claimedRental.vram_per_gpu_gb,
              stackApiKey,
            });
            if (res.ok && res.instanceId) {
              provisionedId = res.instanceId;
              break;
            }
            if (res.errorMessage) {
              lastVastError = res.errorMessage;
            }
          }
        }
      } catch {
        /* Preserve lastVastError */
      }
    }

    if (!provisionedId) {
      await repo.rollbackFreeGpuTrial(claimedRental.id, lastVastError);
      throw new VastRentalError(
        "TRIAL_PROVISIONING_FAILED",
        `Vast.ai host allocation failed (${lastVastError}). Your 1-hour Free Trial was NOT consumed; select another Free Trial GPU and retry.`,
        502
      );
    }

    const startsAtMs = Date.now();
    const startsAtIso = new Date(startsAtMs).toISOString();
    const expiresAtIso = new Date(startsAtMs + 3600 * 1000).toISOString();

    const initialInspect = await vastAdapter.inspectInstance({
      apiKey: cfg.vastApiKey,
      instanceId: provisionedId,
    });

    const nextStatus: VastRentalStatus =
      initialInspect.actualStatus === "running" && initialInspect.sshHost
        ? "running"
        : "provisioning";

    const updated = await repo.updateVastRentalInstance({
      rentalId: claimedRental.id,
      status: nextStatus,
      vastInstanceId: provisionedId,
      vastActualStatus: initialInspect.actualStatus ?? "loading",
      sshHost: initialInspect.sshHost,
      sshPort: initialInspect.sshPort,
      jupyterUrl: initialInspect.jupyterUrl,
      statusReason: null,
      leaseStartsAtIso: startsAtIso,
      leaseExpiresAtIso: expiresAtIso,
    });

    return mapStoredRentalToView(updated ?? claimedRental, true);
  } catch (err) {
    if (err instanceof VastRentalError) {
      throw err;
    }
    await repo
      .rollbackFreeGpuTrial(
        claimedRental.id,
        err instanceof Error ? err.message : "Unexpected upstream provisioning error"
      )
      .catch(() => null);
    throw new VastRentalError(
      "TRIAL_PROVISIONING_FAILED",
      "Unexpected upstream provisioning error. Your 1-hour Free Trial was NOT consumed; please retry.",
      502
    );
  }
}

export interface VastRentalExtensionQuoteView {
  id: string;
  extensionCode: string;
  rentalId: string;
  rentalCode: string;
  walletAddress: string;
  provider: DirectCryptoProvider;
  providerLabel: "Vast.ai" | "Vultr Cloud GPU";
  gpuModel: string;
  gpuCount: number;
  vramPerGpuGb: number;
  region: string;
  addedHours: number;
  durationHours: number;
  currentDurationHours: number;
  projectedTotalHours: number;
  currentLeaseExpiresAt: string | null;
  projectedLeaseExpiresAt: string;
  hourlyPriceUsd: number;
  baseComputeUsd: number;
  storageCostUsd: number;
  platformFeeBps: number;
  platformFeeUsd: number;
  totalUsd: number;
  holderTier: StoredVastRentalExtensionRow["holder_tier"];
  chainId: number;
  paymentAsset: PaidVastPaymentAsset;
  paymentSymbol: string;
  paymentTokenAddress: string;
  paymentDecimals: number;
  isNativePayment: boolean;
  tokenSpotUsd: number;
  paymentAmountRaw: string;
  paymentAmountFormatted: string;
  treasuryWallet: string;
  escrowContract: string | null;
  escrowLeaseId: `0x${string}`;
  quoteExpiresAt: string;
  txHash: string | null;
  explorerTxUrl: string | null;
  paidAt: string | null;
  previousLeaseExpiresAt: string | null;
  newLeaseExpiresAt: string | null;
  status: VastRentalExtensionStatus;
  createdAt: string;
}

function generateRentalExtensionCode(provider: DirectCryptoProvider): string {
  const prefix = provider === "vultr" ? "VLT" : "VRN";
  return `${prefix}-EXT-${randomBytes(3).toString("hex").toUpperCase()}`;
}

export function mapStoredExtensionToView(
  ext: StoredVastRentalExtensionRow,
  rental: StoredVastRentalRow
): VastRentalExtensionQuoteView {
  const cfg = getServerConfig();
  const provider = resolveRentalProvider(rental);
  const providerLabel = formatDirectCryptoProviderLabel(provider);
  const assets = getSolanaPaymentAssets();
  const assetSpec = assets[ext.payment_asset] ?? assets.USDC;

  const nowMs = Date.now();
  const existingExpMs = rental.lease_expires_at
    ? Date.parse(rental.lease_expires_at)
    : nowMs;
  const baseExpMs = Math.max(
    Number.isFinite(existingExpMs) ? existingExpMs : nowMs,
    nowMs
  );
  const projectedLeaseExpiresAt =
    ext.new_lease_expires_at ??
    new Date(baseExpMs + ext.added_hours * 3600_000).toISOString();

  return {
    id: ext.id,
    extensionCode: ext.extension_code,
    rentalId: ext.rental_id,
    rentalCode: rental.rental_code,
    walletAddress: ext.wallet_address,
    provider,
    providerLabel,
    gpuModel: rental.gpu_model,
    gpuCount: rental.gpu_count,
    vramPerGpuGb: rental.vram_per_gpu_gb,
    region: rental.region,
    addedHours: ext.added_hours,
    durationHours: ext.added_hours,
    currentDurationHours: rental.duration_hours,
    projectedTotalHours:
      ext.status === "applied"
        ? rental.duration_hours
        : rental.duration_hours + ext.added_hours,
    currentLeaseExpiresAt: rental.lease_expires_at,
    projectedLeaseExpiresAt,
    hourlyPriceUsd: ext.hourly_price_usd,
    baseComputeUsd: ext.base_compute_usd,
    storageCostUsd: ext.storage_cost_usd,
    platformFeeBps: ext.platform_fee_bps,
    platformFeeUsd: ext.platform_fee_usd,
    totalUsd: ext.total_usd,
    holderTier: ext.holder_tier,
    chainId: ext.chain_id,
    paymentAsset: ext.payment_asset,
    paymentSymbol: assetSpec.symbol,
    paymentTokenAddress: ext.payment_token_address,
    paymentDecimals: ext.payment_decimals,
    isNativePayment: assetSpec.isNative,
    tokenSpotUsd: ext.token_spot_usd,
    paymentAmountRaw: ext.payment_amount_raw,
    paymentAmountFormatted: ext.payment_amount_formatted,
    treasuryWallet: ext.treasury_wallet,
    escrowContract: cfg.escrowContract || null,
    escrowLeaseId: computeRentalLeaseId(ext.extension_code),
    quoteExpiresAt: ext.quote_expires_at,
    txHash: ext.tx_hash,
    explorerTxUrl: ext.tx_hash
      ? solscanTxUrl(ext.tx_hash)
      : null,
    paidAt: ext.paid_at,
    previousLeaseExpiresAt: ext.previous_lease_expires_at,
    newLeaseExpiresAt: ext.new_lease_expires_at,
    status: ext.status,
    createdAt: ext.created_at,
  };
}

function assertRentalEligibleForExtension(row: StoredVastRentalRow): void {
  if (
    (row.status !== "running" &&
      row.status !== "provisioning" &&
      row.status !== "payment_verified" &&
      row.status !== "stopped") ||
    row.terminated_at !== null ||
    !row.vast_instance_id
  ) {
    throw new VastRentalError(
      "RENTAL_NOT_ACTIVE",
      "Only active GPU instances can be extended in place. Boot a fresh instance from /market.",
      409
    );
  }

  if (row.lease_expires_at && Date.parse(row.lease_expires_at) <= Date.now()) {
    throw new VastRentalError(
      "RENTAL_LEASE_EXPIRED",
      "This GPU lease window has already elapsed and can no longer be extended in place.",
      409
    );
  }
}

export async function createVastRentalExtensionQuote(
  actor: RentalOwnerActor,
  rentalId: string,
  rawInput: unknown
): Promise<VastRentalExtensionQuoteView> {
  const parsed = CreateVastRentalExtensionQuoteSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new VastRentalError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message || "Invalid lease extension parameters.",
      400
    );
  }
  const input = parsed.data;

  const cfg = getServerConfig();
  const repo = getRepository();
  const rental = await repo.getVastRentalForOwner(actor.userId, rentalId);
  if (!rental) {
    throw new VastRentalError("NOT_FOUND", "Rental record not found.", 404);
  }

  assertRentalEligibleForExtension(rental);

  if (rental.duration_hours + input.addedHours > MAX_TOTAL_RENTAL_DURATION_HOURS) {
    throw new VastRentalError(
      "MAX_LEASE_DURATION_EXCEEDED",
      `Total lease duration cannot exceed ${MAX_TOTAL_RENTAL_DURATION_HOURS} hours (30 days). Current lease is ${rental.duration_hours}h.`,
      400
    );
  }

  const provider = resolveRentalProvider(rental);
  const providerLabel = formatDirectCryptoProviderLabel(provider);

  if (!isProviderPoolReady(provider, cfg)) {
    throw new VastRentalError(
      provider === "vultr"
        ? "VULTR_POOL_NOT_CONFIGURED"
        : "VAST_POOL_NOT_CONFIGURED",
      `${providerLabel} automated provisioning pool is temporarily unavailable.`,
      503
    );
  }

  const [spotPrices, standing] = await Promise.all([
    fetchSolanaPaymentSpotPrices(),
    getWalletTokenStanding(actor.walletAddress),
  ]);

  const assets = getSolanaPaymentAssets();
  const assetSpec = assets[input.paymentAsset];
  if (!assetSpec.enabled) {
    throw new VastRentalError(
      "ASSET_NOT_AVAILABLE",
      "Selected SPL settlement token is not yet active on Solana Mainnet. Choose USDC, SOL, or NVDAx.",
      400
    );
  }
  const tokenSpotUsd = spotPrices[input.paymentAsset];

  if (
    typeof tokenSpotUsd !== "number" ||
    !Number.isFinite(tokenSpotUsd) ||
    tokenSpotUsd <= 0
  ) {
    throw new VastRentalError(
      "SPOT_PRICE_UNAVAILABLE",
      `Live Solana Mainnet spot price for ${assetSpec.symbol} is temporarily unavailable. Select USDC or SOL.`,
      503
    );
  }

  const perGpuHourlyUsd =
    rental.hourly_price_usd / Math.max(1, rental.gpu_count);
  const storageRatePerGbMonth =
    provider === "vultr" || rental.storage_cost_usd === 0 ? 0 : 0.15;

  const tco = calculateComputeCost({
    gpuModel: rental.gpu_model,
    gpuCount: rental.gpu_count,
    durationHours: input.addedHours,
    hourlyPricePerGpuUsd: perGpuHourlyUsd,
    storageGb: rental.disk_gb,
    storageCostPerGbMonthUsd: storageRatePerGbMonth,
    egressGb: 0,
    egressCostPerGbUsd: 0,
    additionalFlatFeesUsd: 0,
    priceFetchedAt: new Date().toISOString(),
  });

  const subtotalUsd = Math.max(0.05, tco.estimatedTotalCostUsd);
  const feeSchedule = computeEffectiveDeskFee({
    tierId: standing.tier.id,
    settlementAsset: input.paymentAsset,
    budgetUsd: subtotalUsd,
  });

  const platformFeeUsd = feeSchedule.effectiveFeeUsd ?? 0;
  const totalUsd = Math.round((subtotalUsd + platformFeeUsd) * 10000) / 10000;

  const converted = convertUsdToTokenAmount({
    totalUsd,
    tokenSpotUsd,
    decimals: assetSpec.decimals,
  });

  const quoteExpiresAtIso = new Date(Date.now() + QUOTE_TTL_MS).toISOString();

  const storedExt = await repo.createVastRentalExtensionQuote({
    extensionCode: generateRentalExtensionCode(provider),
    rentalId: rental.id,
    userId: actor.userId,
    walletAddress: actor.walletAddress,
    addedHours: input.addedHours,
    hourlyPriceUsd: rental.hourly_price_usd,
    baseComputeUsd: tco.estimatedComputeCostUsd,
    storageCostUsd: tco.estimatedStorageCostUsd,
    platformFeeBps: feeSchedule.effectiveFeeBps,
    platformFeeUsd,
    totalUsd,
    holderTier: standing.tier.id,
    chainId: SOLANA_CHAIN_ID,
    paymentAsset: input.paymentAsset,
    paymentTokenAddress: assetSpec.tokenAddress,
    paymentDecimals: assetSpec.decimals,
    tokenSpotUsd,
    paymentAmountRaw: converted.amountRaw,
    paymentAmountFormatted: converted.amountFormatted,
    treasuryWallet: cfg.treasuryWallet,
    quoteExpiresAtIso,
  });

  return mapStoredExtensionToView(storedExt, rental);
}

export async function confirmVastRentalExtensionPayment(
  actor: RentalOwnerActor,
  rentalId: string,
  rawBody: unknown
): Promise<{
  extension: VastRentalExtensionQuoteView;
  rental: VastRentalView;
}> {
  const parsed = ConfirmVastRentalExtensionSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new VastRentalError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ||
        "Expected extensionId and a valid Base58 Solana transaction signature.",
      400
    );
  }

  const cfg = getServerConfig();
  const repo = getRepository();

  const [rental, existingExt] = await Promise.all([
    repo.getVastRentalForOwner(actor.userId, rentalId),
    repo.getVastRentalExtensionForOwner(actor.userId, parsed.data.extensionId),
  ]);

  if (!rental) {
    throw new VastRentalError("NOT_FOUND", "Rental record not found.", 404);
  }
  if (!existingExt || existingExt.rental_id !== rental.id) {
    throw new VastRentalError(
      "EXTENSION_NOT_FOUND",
      "Lease extension quote not found for this GPU instance.",
      404
    );
  }

  const cleanTx = parsed.data.txHash.trim();

  if (existingExt.status === "applied" && existingExt.tx_hash === cleanTx) {
    return {
      extension: mapStoredExtensionToView(existingExt, rental),
      rental: mapStoredRentalToView(
        rental,
        isProviderPoolReady(resolveRentalProvider(rental), cfg)
      ),
    };
  }

  if (
    existingExt.status === "quoted" &&
    Date.parse(existingExt.quote_expires_at) < Date.now() - 5 * 60_000
  ) {
    throw new VastRentalError(
      "QUOTE_EXPIRED",
      "This lease extension quote has expired. Generate a fresh quote before paying.",
      409
    );
  }

  const verification = await verifySolanaRentalPayment({
    txHash: cleanTx,
    expectedPayerWallet: existingExt.wallet_address,
    expectedTreasuryWallet: existingExt.treasury_wallet,
    expectedEscrowContract: cfg.escrowContract || null,
    expectedRentalCode: existingExt.extension_code,
    paymentAsset: existingExt.payment_asset,
    expectedTokenAddress: existingExt.payment_token_address,
    expectedAmountRaw: BigInt(existingExt.payment_amount_raw),
  });

  if (!verification.verified) {
    throw new VastRentalError(
      verification.code || "PAYMENT_VERIFICATION_FAILED",
      verification.message ||
        "Unable to verify extension payment on Solana Mainnet.",
      400
    );
  }

  const applied = await repo.applyVastRentalExtension({
    userId: actor.userId,
    extensionId: existingExt.id,
    txHash: cleanTx,
    blockNumber: verification.blockNumber ?? 0,
  });

  if (!applied.ok || !applied.rental || !applied.extension) {
    const code = applied.code || "EXTENSION_APPLY_FAILED";
    if (
      (code === "RENTAL_NOT_ACTIVE" || code === "MAX_LEASE_DURATION_EXCEEDED") &&
      verification.settlementMode === "escrow"
    ) {
      await refundEscrowLeaseBestEffort({
        rentalCode: existingExt.extension_code,
        reason: code,
      });
    }
    const message =
      code === "TX_ALREADY_USED"
        ? "This transaction hash has already been redeemed for another GPU rental or extension."
        : code === "RENTAL_NOT_ACTIVE"
          ? "The target GPU instance is no longer active. If settled via escrow, automatic refund was triggered."
          : code === "MAX_LEASE_DURATION_EXCEEDED"
            ? `Total lease duration cannot exceed ${MAX_TOTAL_RENTAL_DURATION_HOURS} hours.`
            : "Unable to apply lease extension.";
    throw new VastRentalError(code, message, 409);
  }

  const provider = resolveRentalProvider(applied.rental);

  if (
    verification.settlementMode === "escrow" &&
    applied.rental.vast_instance_id &&
    !applied.already_applied
  ) {
    await confirmEscrowDeliveryBestEffort({
      rentalCode: applied.extension.extension_code,
      providerInstanceRef: `${provider}:${applied.rental.vast_instance_id}`,
    });
  }

  return {
    extension: mapStoredExtensionToView(applied.extension, applied.rental),
    rental: mapStoredRentalToView(
      applied.rental,
      isProviderPoolReady(provider, cfg)
    ),
  };
}
