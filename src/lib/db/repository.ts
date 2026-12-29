import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getServerConfig } from "@/lib/env";
import {
  isProviderId,
  type NormalizedGpuOffer,
  type PriceHistoryBucketRow,
  type PriceHistoryInterval,
  type PriceHistoryQueryResult,
  type PriceSnapshot,
  type ProductCategory,
  type ProviderId,
  type ProviderSyncStatus,
} from "@/lib/providers/types";
import type { ZkSolvabilityProofV1 } from "@/lib/zk/solvability";

export type RequestStatus =
  | "submitted"
  | "under_review"
  | "offer_received"
  | "accepted"
  | "closed"
  | "cancelled";

export interface StoredComputeRequestRow {
  id: string;
  request_code: string;
  user_id: string;
  preferred_gpu_model: string;
  gpu_count: number;
  min_vram_gb: number;
  rental_duration_hours: number;
  preferred_start_date: string;
  region_preference: string | null;
  workload_category: string | null;
  hide_max_budget: boolean;
  share_minimum_specs_only: boolean;
  max_budget_encrypted: string;
  technical_requirements_encrypted: string | null;
  settlement_asset?: "USDC" | "SPL" | "SOL" | "USD";
  holder_tier?: "open" | "verified" | "priority" | "institutional";
  verified_spl_balance?: number;
  desk_fee_bps?: number;
  zk_solvability_proof?: ZkSolvabilityProofV1 | null;
  zk_floor_usd?: number | null;
  zk_liquidity_attested?: boolean;
  currency: string;
  status: RequestStatus;
  created_at: string;
  updated_at: string;
  retention_expires_at: string;
}

export interface StoredRequestOfferRow {
  id: string;
  request_id: string;
  created_by_admin_wallet?: string;
  provider: string;
  gpu_model: string;
  gpu_count: number;
  vram_per_gpu_gb: number;
  hourly_price_usd: number;
  total_estimated_cost_usd: number;
  region: string;
  verified_source_url: string;
  provider_disclosed_fields: string[];
  operator_notes_encrypted: string | null;
  status: "active" | "accepted" | "declined" | "expired";
  created_at: string;
}

export interface StoredRequestEventRow {
  id: string;
  request_id: string;
  actor_type: "owner" | "admin" | "system";
  event_type: string;
  previous_status: string | null;
  new_status: string | null;
  summary: string;
  created_at: string;
}

export interface RequestBundleRow {
  request: StoredComputeRequestRow;
  owner_wallet?: string;
  offers: StoredRequestOfferRow[];
  events: StoredRequestEventRow[];
}

export interface SavedOfferBundleRow {
  saved: {
    id: string;
    user_id: string;
    offer_id: string;
    offer_snapshot: NormalizedGpuOffer;
    created_at: string;
  };
  live_offer: NormalizedGpuOffer | null;
}

export interface SessionRecord {
  session_id: string;
  user_id: string;
  wallet_address: string;
  chain_id: number;
  csrf_token_hash: string;
  expires_at: string;
  is_db_admin: boolean;
  privacy_hide_budget: boolean;
  privacy_share_min_specs: boolean;
}

export interface ConsumeNonceResult {
  ok: boolean;
  code?: string;
  session_id?: string;
  user_id?: string;
  wallet_address?: string;
  chain_id?: number;
  expires_at?: string;
  is_db_admin?: boolean;
  privacy_hide_budget?: boolean;
  privacy_share_min_specs?: boolean;
}

export type VastRentalStatus =
  | "quoted"
  | "payment_verified"
  | "provisioning"
  | "running"
  | "stopped"
  | "terminated"
  | "expired"
  | "failed_credit_owed";

export type VastRuntype = "ssh_direct" | "ssh" | "jupyter_direct";

export type PaidVastPaymentAsset = "USDC" | "SOL" | "SPL" | "NVDA";
export type VastPaymentAsset = PaidVastPaymentAsset | "FREE";

export interface StoredVastRentalRow {
  id: string;
  rental_code: string;
  user_id: string;
  wallet_address: string;
  provider?: "vast" | "vultr";
  is_free_trial?: boolean;
  extensions_count?: number;
  extended_hours?: number;
  offer_id: string;
  vast_ask_id: string;
  gpu_model: string;
  gpu_count: number;
  vram_per_gpu_gb: number;
  region: string;
  docker_image: string;
  runtype: VastRuntype;
  disk_gb: number;
  duration_hours: number;
  ssh_public_key_encrypted: string;
  hourly_price_usd: number;
  base_compute_usd: number;
  storage_cost_usd: number;
  platform_fee_bps: number;
  platform_fee_usd: number;
  total_usd: number;
  holder_tier: "open" | "verified" | "priority" | "institutional";
  chain_id: number;
  payment_asset: VastPaymentAsset;
  payment_token_address: string;
  payment_decimals: number;
  token_spot_usd: number;
  payment_amount_raw: string;
  payment_amount_formatted: string;
  treasury_wallet: string;
  quote_expires_at: string;
  tx_hash: string | null;
  tx_block_number: number | null;
  paid_at: string | null;
  vast_instance_id: string | null;
  vast_actual_status: string | null;
  ssh_host: string | null;
  ssh_port: number | null;
  jupyter_url: string | null;
  status: VastRentalStatus;
  status_reason: string | null;
  lease_starts_at: string | null;
  lease_expires_at: string | null;
  terminated_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateVastRentalQuoteInput {
  rentalCode: string;
  userId: string;
  walletAddress: string;
  offerId: string;
  vastAskId: string;
  gpuModel: string;
  gpuCount: number;
  vramPerGpuGb: number;
  region: string;
  dockerImage: string;
  runtype: VastRuntype;
  diskGb: number;
  durationHours: number;
  sshPublicKeyEncrypted: string;
  hourlyPriceUsd: number;
  baseComputeUsd: number;
  storageCostUsd: number;
  platformFeeBps: number;
  platformFeeUsd: number;
  totalUsd: number;
  holderTier: "open" | "verified" | "priority" | "institutional";
  chainId: number;
  paymentAsset: VastPaymentAsset;
  paymentTokenAddress: string;
  paymentDecimals: number;
  tokenSpotUsd: number;
  paymentAmountRaw: string;
  paymentAmountFormatted: string;
  treasuryWallet: string;
  quoteExpiresAtIso: string;
}

export interface FreeTrialStatusRow {
  alreadyClaimedWallet: boolean;
  alreadyClaimedUser: boolean;
  alreadyClaimedIp: boolean;
  dailySpentUsd: number;
  dailyClaimsCount: number;
  dailyCapUsd: number;
  activeGlobalTrials: number;
  activeUserTrials: number;
  maxConcurrentTrials: number;
}

export interface ClaimFreeGpuTrialInput {
  rentalCode: string;
  userId: string;
  walletAddress: string;
  ipHash: string;
  sshPubkeyHash: string;
  offerId: string;
  vastAskId: string;
  gpuModel: string;
  gpuCount: number;
  vramPerGpuGb: number;
  region: string;
  dockerImage: string;
  runtype: VastRuntype;
  diskGb: number;
  sshPublicKeyEncrypted: string;
  hourlyPriceUsd: number;
  baseComputeUsd: number;
  storageCostUsd: number;
  costUsd: number;
  holderTier: "open" | "verified" | "priority" | "institutional";
  chainId: number;
  treasuryWallet: string;
  dailyCapUsd: number;
  maxConcurrent?: number;
}

export interface ClaimFreeGpuTrialResult {
  ok: boolean;
  code?: string;
  key?: string;
  reason?: string;
  claimId?: string;
  dailySpentUsd?: number;
  rental?: StoredVastRentalRow;
}

export type VastRentalExtensionStatus = "quoted" | "applied" | "expired";

export interface StoredVastRentalExtensionRow {
  id: string;
  extension_code: string;
  rental_id: string;
  user_id: string;
  wallet_address: string;
  added_hours: number;
  hourly_price_usd: number;
  base_compute_usd: number;
  storage_cost_usd: number;
  platform_fee_bps: number;
  platform_fee_usd: number;
  total_usd: number;
  holder_tier: "open" | "verified" | "priority" | "institutional";
  chain_id: number;
  payment_asset: PaidVastPaymentAsset;
  payment_token_address: string;
  payment_decimals: number;
  token_spot_usd: number;
  payment_amount_raw: string;
  payment_amount_formatted: string;
  treasury_wallet: string;
  quote_expires_at: string;
  tx_hash: string | null;
  tx_block_number: number | null;
  paid_at: string | null;
  previous_lease_expires_at: string | null;
  new_lease_expires_at: string | null;
  status: VastRentalExtensionStatus;
  created_at: string;
  updated_at: string;
}

export interface CreateVastRentalExtensionQuoteInput {
  extensionCode: string;
  rentalId: string;
  userId: string;
  walletAddress: string;
  addedHours: number;
  hourlyPriceUsd: number;
  baseComputeUsd: number;
  storageCostUsd: number;
  platformFeeBps: number;
  platformFeeUsd: number;
  totalUsd: number;
  holderTier: "open" | "verified" | "priority" | "institutional";
  chainId: number;
  paymentAsset: PaidVastPaymentAsset;
  paymentTokenAddress: string;
  paymentDecimals: number;
  tokenSpotUsd: number;
  paymentAmountRaw: string;
  paymentAmountFormatted: string;
  treasuryWallet: string;
  quoteExpiresAtIso: string;
}

export interface ApplyVastRentalExtensionResult {
  ok: boolean;
  code?: string;
  already_applied?: boolean;
  extension?: StoredVastRentalExtensionRow;
  rental?: StoredVastRentalRow;
}

export type SupplierOrgType =
  | "bare_metal_dc"
  | "neocloud_operator"
  | "enterprise_surplus"
  | "independent_cluster";

export interface StoredSupplierProfileRow {
  id: string;
  user_id: string;
  wallet_address: string;
  supplier_slug: string;
  display_name: string;
  organization_type: SupplierOrgType;
  primary_regions: string[];
  hardware_models: string[];
  endpoint_url: string;
  contact_handle_encrypted: string | null;
  verified_spl_tier: "open" | "verified" | "priority" | "institutional";
  status: "active" | "suspended";
  created_at: string;
  updated_at: string;
}

export interface StoredSupplierSealedBidRow {
  id: string;
  bid_code: string;
  request_id: string;
  request_offer_id: string | null;
  supplier_id: string;
  supplier_wallet: string;
  gpu_model: string;
  gpu_count: number;
  vram_per_gpu_gb: number;
  interconnect: string;
  sla_uptime_pct: number;
  hourly_price_usd: number;
  total_estimated_cost_usd: number;
  region: string;
  provisioning_url: string;
  commitment_hash: string;
  bid_signature: string | null;
  delivery_notes_encrypted: string | null;
  status: "submitted" | "accepted" | "declined" | "withdrawn";
  created_at: string;
  updated_at: string;
}

export interface AnonymizedSupplierRfqRow {
  id: string;
  request_code: string;
  preferred_gpu_model: string;
  gpu_count: number;
  min_vram_gb: number;
  rental_duration_hours: number;
  preferred_start_date: string;
  region_preference: string | null;
  workload_category: string | null;
  settlement_asset: "USDC" | "SPL" | "SOL" | "USD";
  holder_tier: "open" | "verified" | "priority" | "institutional";
  budget_sealed: boolean;
  zk_solvability_verified?: boolean;
  zk_floor_usd?: number | null;
  zk_liquidity_attested?: boolean;
  zk_pedersen_commitment?: string | null;
  zk_proof?: ZkSolvabilityProofV1 | null;
  status: RequestStatus;
  created_at: string;
  sealed_bid_count: number;
  total_offer_count: number;
}

export interface SupplierNetworkStats {
  active_suppliers: number;
  total_sealed_bids: number;
  open_rfqs: number;
}

export interface SupplierDashboardBidItem {
  bid: StoredSupplierSealedBidRow;
  request_code: string;
  request_status: RequestStatus;
  offer_status: "active" | "accepted" | "declined" | "expired";
}

export interface VeyophRepository {
  isConfigured(): boolean;
  issueNonce(params: {
    nonce: string;
    domain: string;
    uri: string;
    walletAddress: string | null;
    expiresAtIso: string;
    ipHash: string | null;
  }): Promise<void>;
  consumeNonceAndCreateSession(params: {
    nonce: string;
    domain: string;
    uri: string;
    walletAddress: string;
    chainId: number;
    tokenHash: string;
    csrfTokenHash: string;
    sessionExpiresAtIso: string;
  }): Promise<ConsumeNonceResult>;
  getSession(tokenHash: string): Promise<SessionRecord | null>;
  revokeSession(tokenHash: string): Promise<void>;
  updateUserPrivacy(params: {
    userId: string;
    hideBudget: boolean;
    shareMinSpecs: boolean;
  }): Promise<{ privacy_hide_budget: boolean; privacy_share_min_specs: boolean }>;
  recordProviderSync(params: {
    provider: ProviderId;
    status: ProviderSyncStatus["status"];
    authMode: ProviderSyncStatus["auth_mode"];
    errorCode: string | null;
    errorMessage: string | null;
    rateLimitRemaining: number | null;
    rateLimitResetAt: string | null;
    offers: NormalizedGpuOffer[];
    snapshots: PriceSnapshot[];
  }): Promise<void>;
  getMarketOffers(): Promise<NormalizedGpuOffer[]>;
  getProviderSyncStatuses(): Promise<ProviderSyncStatus[]>;
  getPriceSnapshots(gpuModel: string, limit?: number): Promise<PriceSnapshot[]>;
  recordPriceHistoryBucket(
    bucketAtIso: string,
    rows: PriceHistoryBucketRow[]
  ): Promise<void>;
  queryPriceHistory(params: {
    model: string;
    windowHours: number;
    interval: PriceHistoryInterval;
    category: string;
  }): Promise<PriceHistoryQueryResult>;
  createComputeRequest(params: {
    userId: string;
    requestCode: string;
    preferredGpuModel: string;
    gpuCount: number;
    minVramGb: number;
    rentalDurationHours: number;
    preferredStartDate: string;
    regionPreference: string | null;
    workloadCategory: string | null;
    hideMaxBudget: boolean;
    shareMinimumSpecsOnly: boolean;
    maxBudgetEncrypted: string;
    technicalRequirementsEncrypted: string | null;
    settlementAsset?: "USDC" | "SPL" | "SOL" | "USD";
    holderTier?: "open" | "verified" | "priority" | "institutional";
    verifiedSplBalance?: number;
    deskFeeBps?: number;
    zkSolvabilityProof?: ZkSolvabilityProofV1 | null;
    zkFloorUsd?: number | null;
    zkLiquidityAttested?: boolean;
  }): Promise<StoredComputeRequestRow>;
  listUserRequests(userId: string): Promise<RequestBundleRow[]>;
  mutateUserRequest(params: {
    userId: string;
    requestId: string;
    action: "cancel" | "accept_offer" | "delete";
    offerId?: string;
  }): Promise<{ ok: boolean; code?: string; status?: string; verified_source_url?: string }>;
  listSavedOffers(userId: string): Promise<SavedOfferBundleRow[]>;
  saveOffer(userId: string, offerId: string, snapshot: NormalizedGpuOffer): Promise<void>;
  removeSavedOffer(userId: string, offerId: string): Promise<void>;
  adminListRequests(): Promise<RequestBundleRow[]>;
  adminUpdateRequestStatus(params: {
    requestId: string;
    adminWallet: string;
    newStatus: RequestStatus;
    summary: string;
  }): Promise<{ ok: boolean; code?: string }>;
  adminAttachOffer(params: {
    requestId: string;
    adminWallet: string;
    provider: string;
    gpuModel: string;
    gpuCount: number;
    vramPerGpuGb: number;
    hourlyPriceUsd: number;
    totalEstimatedCostUsd: number;
    region: string;
    verifiedSourceUrl: string;
    disclosedFields: string[];
    operatorNotesEncrypted: string | null;
  }): Promise<{ ok: boolean; code?: string; offer?: StoredRequestOfferRow }>;
  createVastRentalQuote(params: CreateVastRentalQuoteInput): Promise<StoredVastRentalRow>;
  getVastRentalForOwner(userId: string, rentalId: string): Promise<StoredVastRentalRow | null>;
  listUserVastRentals(userId: string): Promise<StoredVastRentalRow[]>;
  claimVastRentalTx(params: {
    userId: string;
    rentalId: string;
    txHash: string;
    blockNumber: number;
  }): Promise<{
    ok: boolean;
    code?: string;
    already_claimed?: boolean;
    rental?: StoredVastRentalRow;
  }>;
  updateVastRentalInstance(params: {
    rentalId: string;
    status: VastRentalStatus;
    vastInstanceId?: string | null;
    vastActualStatus?: string | null;
    sshHost?: string | null;
    sshPort?: number | null;
    jupyterUrl?: string | null;
    statusReason?: string | null;
    leaseStartsAtIso?: string | null;
    leaseExpiresAtIso?: string | null;
    terminatedAtIso?: string | null;
  }): Promise<StoredVastRentalRow | null>;
  listDueVastRentalsForExpiry(): Promise<StoredVastRentalRow[]>;
  getFreeTrialStatus(params: {
    userId?: string | null;
    walletAddress?: string | null;
    ipHash?: string | null;
    dailyCapUsd: number;
    maxConcurrent?: number;
  }): Promise<FreeTrialStatusRow>;
  claimFreeGpuTrial(params: ClaimFreeGpuTrialInput): Promise<ClaimFreeGpuTrialResult>;
  rollbackFreeGpuTrial(rentalId: string, reason?: string | null): Promise<{
    ok: boolean;
    rolledBack: boolean;
  }>;
  createVastRentalExtensionQuote(
    params: CreateVastRentalExtensionQuoteInput
  ): Promise<StoredVastRentalExtensionRow>;
  getVastRentalExtensionForOwner(
    userId: string,
    extensionId: string
  ): Promise<StoredVastRentalExtensionRow | null>;
  applyVastRentalExtension(params: {
    userId: string;
    extensionId: string;
    txHash: string;
    blockNumber: number;
  }): Promise<ApplyVastRentalExtensionResult>;
  ensureWalletUser(walletAddress: string): Promise<{ userId: string; walletAddress: string }>;
  upsertSupplierProfile(params: {
    userId: string;
    walletAddress: string;
    supplierSlug: string;
    displayName: string;
    organizationType: SupplierOrgType;
    primaryRegions: string[];
    hardwareModels: string[];
    endpointUrl: string;
    contactHandleEncrypted: string | null;
    verifiedSplTier: "open" | "verified" | "priority" | "institutional";
  }): Promise<{ ok: boolean; code?: string; profile?: StoredSupplierProfileRow }>;
  listAnonymizedRfqsForSuppliers(excludeUserId?: string | null): Promise<{
    rfqs: AnonymizedSupplierRfqRow[];
    stats: SupplierNetworkStats;
  }>;
  getSupplierDashboard(userId: string): Promise<{
    profile: StoredSupplierProfileRow | null;
    bids: SupplierDashboardBidItem[];
  }>;
  submitSupplierSealedBid(params: {
    userId: string;
    bidCode: string;
    requestId: string;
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
    bidSignature: string | null;
    deliveryNotesEncrypted: string | null;
    buyerOfferNotesEncrypted: string | null;
  }): Promise<{
    ok: boolean;
    code?: string;
    bid?: StoredSupplierSealedBidRow;
    offerId?: string;
  }>;
}

function parseCategory(raw: unknown): ProductCategory {
  if (
    raw === "secure_pod" ||
    raw === "community_pod" ||
    raw === "cloud_vm" ||
    raw === "bare_metal" ||
    raw === "decentralized_lease" ||
    raw === "interruptible_spot"
  ) {
    return raw;
  }
  return "dedicated_instance";
}

function coerceNumberOffer(raw: Record<string, unknown>): NormalizedGpuOffer {
  return {
    id: String(raw.id),
    provider: isProviderId(raw.provider) ? raw.provider : "vast",
    provider_offer_id: String(raw.provider_offer_id),
    gpu_model: String(raw.gpu_model),
    gpu_raw_name: String(raw.gpu_raw_name),
    manufacturer:
      raw.manufacturer === "AMD"
        ? "AMD"
        : raw.manufacturer === "UNKNOWN"
          ? "UNKNOWN"
          : "NVIDIA",
    gpu_count: Number(raw.gpu_count),
    vram_per_gpu_gb: Number(raw.vram_per_gpu_gb),
    total_vram_gb: Number(raw.total_vram_gb),
    hourly_price_usd: Number(raw.hourly_price_usd),
    price_per_gpu_usd: Number(raw.price_per_gpu_usd),
    currency: "USD",
    price_precision:
      raw.price_precision === "catalog_starting"
        ? "catalog_starting"
        : "confirmed_offer",
    product_category: parseCategory(raw.product_category),
    region: String(raw.region),
    country_code: raw.country_code ? String(raw.country_code) : null,
    availability_status:
      raw.availability_status === "high" ||
      raw.availability_status === "medium" ||
      raw.availability_status === "low" ||
      raw.availability_status === "unavailable"
        ? raw.availability_status
        : "available",
    reliability_score:
      raw.reliability_score !== null && raw.reliability_score !== undefined
        ? Number(raw.reliability_score)
        : null,
    storage_cost_per_gb_month_usd:
      raw.storage_cost_per_gb_month_usd !== null &&
      raw.storage_cost_per_gb_month_usd !== undefined
        ? Number(raw.storage_cost_per_gb_month_usd)
        : null,
    storage_hourly_usd:
      raw.storage_hourly_usd !== null && raw.storage_hourly_usd !== undefined
        ? Number(raw.storage_hourly_usd)
        : null,
    egress_cost_per_gb_usd:
      raw.egress_cost_per_gb_usd !== null &&
      raw.egress_cost_per_gb_usd !== undefined
        ? Number(raw.egress_cost_per_gb_usd)
        : null,
    ingress_cost_per_gb_usd:
      raw.ingress_cost_per_gb_usd !== null &&
      raw.ingress_cost_per_gb_usd !== undefined
        ? Number(raw.ingress_cost_per_gb_usd)
        : null,
    cpu_cores:
      raw.cpu_cores !== null && raw.cpu_cores !== undefined
        ? Number(raw.cpu_cores)
        : null,
    system_ram_gb:
      raw.system_ram_gb !== null && raw.system_ram_gb !== undefined
        ? Number(raw.system_ram_gb)
        : null,
    disk_space_gb:
      raw.disk_space_gb !== null && raw.disk_space_gb !== undefined
        ? Number(raw.disk_space_gb)
        : null,
    cuda_version: raw.cuda_version ? String(raw.cuda_version) : null,
    source_url: String(raw.source_url),
    fetched_at: String(raw.fetched_at),
    is_stale: Boolean(raw.is_stale),
  };
}

class SupabaseVeyophRepository implements VeyophRepository {
  private client: SupabaseClient | null = null;

  private getClient(): { client: SupabaseClient; gatewaySecret: string } {
    const cfg = getServerConfig();
    if (!cfg.capabilities.databaseConfigured) {
      throw new Error(
        "Database is not configured. Provide NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY or VEYOPH_DB_GATEWAY_SECRET."
      );
    }

    if (!this.client) {
      const apiKey = cfg.supabaseServiceRoleKey || cfg.supabasePublishableKey;
      this.client = createClient(cfg.supabaseUrl, apiKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      });
    }

    return {
      client: this.client,
      gatewaySecret: cfg.dbGatewaySecret,
    };
  }

  isConfigured(): boolean {
    return getServerConfig().capabilities.databaseConfigured;
  }

  async issueNonce(params: {
    nonce: string;
    domain: string;
    uri: string;
    walletAddress: string | null;
    expiresAtIso: string;
    ipHash: string | null;
  }): Promise<void> {
    const { client, gatewaySecret } = this.getClient();
    const { error } = await client.rpc("veyoph_issue_nonce", {
      p_secret: gatewaySecret,
      p_nonce: params.nonce,
      p_domain: params.domain,
      p_uri: params.uri,
      p_wallet_address: params.walletAddress,
      p_expires_at: params.expiresAtIso,
      p_ip_hash: params.ipHash,
    });
    if (error) {
      throw new Error(`Failed to persist SIWS nonce: ${error.message}`);
    }
  }

  async consumeNonceAndCreateSession(params: {
    nonce: string;
    domain: string;
    uri: string;
    walletAddress: string;
    chainId: number;
    tokenHash: string;
    csrfTokenHash: string;
    sessionExpiresAtIso: string;
  }): Promise<ConsumeNonceResult> {
    const { client, gatewaySecret } = this.getClient();
    const { data, error } = await client.rpc(
      "veyoph_consume_nonce_and_create_session",
      {
        p_secret: gatewaySecret,
        p_nonce: params.nonce,
        p_domain: params.domain,
        p_uri: params.uri,
        p_wallet_address: params.walletAddress.trim(),
        p_chain_id: params.chainId,
        p_token_hash: params.tokenHash,
        p_csrf_token_hash: params.csrfTokenHash,
        p_session_expires_at: params.sessionExpiresAtIso,
      }
    );
    if (error) {
      throw new Error(`SIWS session transaction failed: ${error.message}`);
    }
    return data as ConsumeNonceResult;
  }

  async getSession(tokenHash: string): Promise<SessionRecord | null> {
    const { client, gatewaySecret } = this.getClient();
    const { data, error } = await client.rpc("veyoph_get_session", {
      p_secret: gatewaySecret,
      p_token_hash: tokenHash,
    });
    if (error || !data || !data.ok) {
      return null;
    }
    return {
      session_id: String(data.session_id),
      user_id: String(data.user_id),
      wallet_address: String(data.wallet_address),
      chain_id: Number(data.chain_id),
      csrf_token_hash: String(data.csrf_token_hash),
      expires_at: String(data.expires_at),
      is_db_admin: Boolean(data.is_db_admin),
      privacy_hide_budget: Boolean(data.privacy_hide_budget),
      privacy_share_min_specs: Boolean(data.privacy_share_min_specs),
    };
  }

  async revokeSession(tokenHash: string): Promise<void> {
    const { client, gatewaySecret } = this.getClient();
    await client.rpc("veyoph_revoke_session", {
      p_secret: gatewaySecret,
      p_token_hash: tokenHash,
    });
  }

  async updateUserPrivacy(params: {
    userId: string;
    hideBudget: boolean;
    shareMinSpecs: boolean;
  }): Promise<{ privacy_hide_budget: boolean; privacy_share_min_specs: boolean }> {
    const { client, gatewaySecret } = this.getClient();
    const { data, error } = await client.rpc("veyoph_update_user_privacy", {
      p_secret: gatewaySecret,
      p_user_id: params.userId,
      p_hide_budget: params.hideBudget,
      p_share_min_specs: params.shareMinSpecs,
    });
    if (error || !data?.ok) {
      throw new Error(error?.message || "Unable to update privacy preferences.");
    }
    return {
      privacy_hide_budget: Boolean(data.privacy_hide_budget),
      privacy_share_min_specs: Boolean(data.privacy_share_min_specs),
    };
  }

  async recordProviderSync(params: {
    provider: ProviderId;
    status: ProviderSyncStatus["status"];
    authMode: ProviderSyncStatus["auth_mode"];
    errorCode: string | null;
    errorMessage: string | null;
    rateLimitRemaining: number | null;
    rateLimitResetAt: string | null;
    offers: NormalizedGpuOffer[];
    snapshots: PriceSnapshot[];
  }): Promise<void> {
    const { client, gatewaySecret } = this.getClient();
    const { error } = await client.rpc("veyoph_record_provider_sync", {
      p_secret: gatewaySecret,
      p_provider: params.provider,
      p_status: params.status,
      p_auth_mode: params.authMode,
      p_error_code: params.errorCode,
      p_error_message: params.errorMessage,
      p_rate_remaining: params.rateLimitRemaining,
      p_rate_reset_at: params.rateLimitResetAt,
      p_offers: params.offers,
      p_snapshots: params.snapshots,
    });
    if (error) {
      throw new Error(`Failed to record provider sync: ${error.message}`);
    }
  }

  async getMarketOffers(): Promise<NormalizedGpuOffer[]> {
    const { client } = this.getClient();
    const { data, error } = await client
      .from("gpu_offers")
      .select("*")
      .order("price_per_gpu_usd", { ascending: true })
      .limit(600);

    if (error) {
      throw new Error(`Failed to query GPU offers: ${error.message}`);
    }
    return (data ?? []).map((row) => coerceNumberOffer(row as Record<string, unknown>));
  }

  async getProviderSyncStatuses(): Promise<ProviderSyncStatus[]> {
    const { client } = this.getClient();
    const { data, error } = await client
      .from("provider_sync_status")
      .select("*")
      .order("provider", { ascending: true });

    if (error) {
      throw new Error(`Failed to query provider sync status: ${error.message}`);
    }

    return (data ?? []).map((row) => ({
      provider: isProviderId(row.provider) ? row.provider : "vast",
      status: row.status as ProviderSyncStatus["status"],
      auth_mode: row.auth_mode as ProviderSyncStatus["auth_mode"],
      offer_count: Number(row.offer_count),
      last_attempted_at: row.last_attempted_at ?? null,
      last_succeeded_at: row.last_succeeded_at ?? null,
      error_code: row.error_code ?? null,
      error_message: row.error_message ?? null,
      rate_limit_remaining:
        row.rate_limit_remaining !== null && row.rate_limit_remaining !== undefined
          ? Number(row.rate_limit_remaining)
          : null,
      rate_limit_reset_at: row.rate_limit_reset_at ?? null,
    }));
  }

  async getPriceSnapshots(gpuModel: string, limit = 90): Promise<PriceSnapshot[]> {
    const { client } = this.getClient();
    const { data, error } = await client
      .from("gpu_price_snapshots")
      .select("*")
      .eq("gpu_model", gpuModel)
      .order("observed_at", { ascending: true })
      .limit(limit);

    if (error) {
      throw new Error(`Failed to query price snapshots: ${error.message}`);
    }

    return (data ?? []).map((row) => ({
      observed_at: String(row.observed_at),
      provider: isProviderId(row.provider) ? row.provider : "vast",
      gpu_model: String(row.gpu_model),
      product_category: parseCategory(row.product_category),
      vram_per_gpu_gb: Number(row.vram_per_gpu_gb),
      min_price_per_gpu_usd: Number(row.min_price_per_gpu_usd),
      median_price_per_gpu_usd: Number(row.median_price_per_gpu_usd),
      offer_count: Number(row.offer_count),
    }));
  }

  async recordPriceHistoryBucket(
    bucketAtIso: string,
    rows: PriceHistoryBucketRow[]
  ): Promise<void> {
    if (rows.length === 0) return;
    const { client, gatewaySecret } = this.getClient();
    const { error } = await client.rpc("veyoph_record_price_history_bucket", {
      p_secret: gatewaySecret,
      p_bucket_at: bucketAtIso,
      p_rows: rows,
    });
    if (error) {
      throw new Error(`Failed to record price history bucket: ${error.message}`);
    }
  }

  async queryPriceHistory(params: {
    model: string;
    windowHours: number;
    interval: PriceHistoryInterval;
    category: string;
  }): Promise<PriceHistoryQueryResult> {
    const { client } = this.getClient();
    const { data, error } = await client.rpc("veyoph_query_price_history", {
      p_model: params.model,
      p_window_hours: params.windowHours,
      p_interval: params.interval,
      p_category: params.category,
    });
    if (error || !data) {
      throw new Error(`Failed to query GPU price history: ${error?.message ?? "empty response"}`);
    }
    const payload = data as Partial<PriceHistoryQueryResult>;
    return {
      matched_models: Array.isArray(payload.matched_models)
        ? payload.matched_models.map(String)
        : [],
      first_recorded_at:
        typeof payload.first_recorded_at === "string"
          ? payload.first_recorded_at
          : null,
      coverage_hours: Number(payload.coverage_hours ?? 0),
      points: Array.isArray(payload.points)
        ? payload.points.map((pt) => ({
            t: String(pt.t),
            min: Number(pt.min),
            median: Number(pt.median),
            max: Number(pt.max),
            offers: Number(pt.offers),
            providers: Number(pt.providers),
          }))
        : [],
    };
  }

  async createComputeRequest(params: {
    userId: string;
    requestCode: string;
    preferredGpuModel: string;
    gpuCount: number;
    minVramGb: number;
    rentalDurationHours: number;
    preferredStartDate: string;
    regionPreference: string | null;
    workloadCategory: string | null;
    hideMaxBudget: boolean;
    shareMinimumSpecsOnly: boolean;
    maxBudgetEncrypted: string;
    technicalRequirementsEncrypted: string | null;
    settlementAsset?: "USDC" | "SPL" | "SOL" | "USD";
    holderTier?: "open" | "verified" | "priority" | "institutional";
    verifiedSplBalance?: number;
    deskFeeBps?: number;
    zkSolvabilityProof?: ZkSolvabilityProofV1 | null;
    zkFloorUsd?: number | null;
    zkLiquidityAttested?: boolean;
  }): Promise<StoredComputeRequestRow> {
    const { client, gatewaySecret } = this.getClient();
    const { data, error } = await client.rpc("veyoph_create_compute_request", {
      p_secret: gatewaySecret,
      p_user_id: params.userId,
      p_request_code: params.requestCode,
      p_preferred_gpu_model: params.preferredGpuModel,
      p_gpu_count: params.gpuCount,
      p_min_vram_gb: params.minVramGb,
      p_rental_duration_hours: params.rentalDurationHours,
      p_preferred_start_date: params.preferredStartDate,
      p_region_preference: params.regionPreference,
      p_workload_category: params.workloadCategory,
      p_hide_max_budget: params.hideMaxBudget,
      p_share_minimum_specs_only: params.shareMinimumSpecsOnly,
      p_max_budget_encrypted: params.maxBudgetEncrypted,
      p_technical_requirements_encrypted: params.technicalRequirementsEncrypted,
      p_settlement_asset: params.settlementAsset ?? "USDC",
      p_holder_tier: params.holderTier ?? "open",
      p_verified_spl_balance: params.verifiedSplBalance ?? 0,
      p_desk_fee_bps: params.deskFeeBps ?? 100,
      p_zk_solvability_proof: params.zkSolvabilityProof ?? null,
      p_zk_floor_usd: params.zkFloorUsd ?? null,
      p_zk_liquidity_attested: Boolean(params.zkLiquidityAttested),
    });
    if (error || !data) {
      throw new Error(error?.message || "Failed to persist compute request.");
    }
    return data as StoredComputeRequestRow;
  }

  async listUserRequests(userId: string): Promise<RequestBundleRow[]> {
    const { client, gatewaySecret } = this.getClient();
    const { data, error } = await client.rpc("veyoph_list_user_requests", {
      p_secret: gatewaySecret,
      p_user_id: userId,
    });
    if (error) {
      throw new Error(`Failed to fetch user requests: ${error.message}`);
    }
    return (data as RequestBundleRow[]) ?? [];
  }

  async mutateUserRequest(params: {
    userId: string;
    requestId: string;
    action: "cancel" | "accept_offer" | "delete";
    offerId?: string;
  }): Promise<{ ok: boolean; code?: string; status?: string; verified_source_url?: string }> {
    const { client, gatewaySecret } = this.getClient();
    const { data, error } = await client.rpc("veyoph_mutate_user_request", {
      p_secret: gatewaySecret,
      p_user_id: params.userId,
      p_request_id: params.requestId,
      p_action: params.action,
      p_offer_id: params.offerId ?? null,
    });
    if (error) {
      throw new Error(`Request mutation failed: ${error.message}`);
    }
    return data as { ok: boolean; code?: string; status?: string; verified_source_url?: string };
  }

  async listSavedOffers(userId: string): Promise<SavedOfferBundleRow[]> {
    const { client, gatewaySecret } = this.getClient();
    const { data, error } = await client.rpc("veyoph_manage_saved_offers", {
      p_secret: gatewaySecret,
      p_user_id: userId,
      p_action: "list",
    });
    if (error || !data?.ok) {
      throw new Error(error?.message || "Failed to fetch saved offers.");
    }
    return (data.items as SavedOfferBundleRow[]) ?? [];
  }

  async saveOffer(
    userId: string,
    offerId: string,
    snapshot: NormalizedGpuOffer
  ): Promise<void> {
    const { client, gatewaySecret } = this.getClient();
    const { error } = await client.rpc("veyoph_manage_saved_offers", {
      p_secret: gatewaySecret,
      p_user_id: userId,
      p_action: "save",
      p_offer_id: offerId,
      p_snapshot: snapshot,
    });
    if (error) {
      throw new Error(`Failed to save offer: ${error.message}`);
    }
  }

  async removeSavedOffer(userId: string, offerId: string): Promise<void> {
    const { client, gatewaySecret } = this.getClient();
    const { error } = await client.rpc("veyoph_manage_saved_offers", {
      p_secret: gatewaySecret,
      p_user_id: userId,
      p_action: "remove",
      p_offer_id: offerId,
    });
    if (error) {
      throw new Error(`Failed to remove saved offer: ${error.message}`);
    }
  }

  async adminListRequests(): Promise<RequestBundleRow[]> {
    const { client, gatewaySecret } = this.getClient();
    const { data, error } = await client.rpc("veyoph_admin_list_requests", {
      p_secret: gatewaySecret,
    });
    if (error) {
      throw new Error(`Admin request query failed: ${error.message}`);
    }
    return (data as RequestBundleRow[]) ?? [];
  }

  async adminUpdateRequestStatus(params: {
    requestId: string;
    adminWallet: string;
    newStatus: RequestStatus;
    summary: string;
  }): Promise<{ ok: boolean; code?: string }> {
    const { client, gatewaySecret } = this.getClient();
    const { data, error } = await client.rpc("veyoph_admin_update_request_status", {
      p_secret: gatewaySecret,
      p_request_id: params.requestId,
      p_admin_wallet: params.adminWallet.trim(),
      p_new_status: params.newStatus,
      p_summary: params.summary,
    });
    if (error) {
      throw new Error(`Admin status update failed: ${error.message}`);
    }
    return data as { ok: boolean; code?: string };
  }

  async adminAttachOffer(params: {
    requestId: string;
    adminWallet: string;
    provider: string;
    gpuModel: string;
    gpuCount: number;
    vramPerGpuGb: number;
    hourlyPriceUsd: number;
    totalEstimatedCostUsd: number;
    region: string;
    verifiedSourceUrl: string;
    disclosedFields: string[];
    operatorNotesEncrypted: string | null;
  }): Promise<{ ok: boolean; code?: string; offer?: StoredRequestOfferRow }> {
    const { client, gatewaySecret } = this.getClient();
    const { data, error } = await client.rpc("veyoph_admin_attach_offer", {
      p_secret: gatewaySecret,
      p_request_id: params.requestId,
      p_admin_wallet: params.adminWallet.trim(),
      p_provider: params.provider,
      p_gpu_model: params.gpuModel,
      p_gpu_count: params.gpuCount,
      p_vram_per_gpu_gb: params.vramPerGpuGb,
      p_hourly_price_usd: params.hourlyPriceUsd,
      p_total_estimated_cost_usd: params.totalEstimatedCostUsd,
      p_region: params.region,
      p_verified_source_url: params.verifiedSourceUrl,
      p_disclosed_fields: params.disclosedFields,
      p_operator_notes_encrypted: params.operatorNotesEncrypted,
    });
    if (error) {
      throw new Error(`Admin attach offer failed: ${error.message}`);
    }
    return data as { ok: boolean; code?: string; offer?: StoredRequestOfferRow };
  }

  private coerceVastRentalRow(raw: Record<string, unknown>): StoredVastRentalRow {
    const offerIdStr = String(raw.offer_id ?? "");
    const rentalCodeStr = String(raw.rental_code ?? "");
    return {
      id: String(raw.id),
      rental_code: rentalCodeStr,
      user_id: String(raw.user_id),
      wallet_address: String(raw.wallet_address),
      provider:
        raw.provider === "vultr" ||
        offerIdStr.toLowerCase().startsWith("vultr:") ||
        rentalCodeStr.toUpperCase().startsWith("VLT-")
          ? "vultr"
          : "vast",
      is_free_trial: Boolean(raw.is_free_trial) || raw.payment_asset === "FREE",
      extensions_count:
        raw.extensions_count !== null && raw.extensions_count !== undefined
          ? Number(raw.extensions_count)
          : 0,
      extended_hours:
        raw.extended_hours !== null && raw.extended_hours !== undefined
          ? Number(raw.extended_hours)
          : 0,
      offer_id: offerIdStr,
      vast_ask_id: String(raw.vast_ask_id),
      gpu_model: String(raw.gpu_model),
      gpu_count: Number(raw.gpu_count),
      vram_per_gpu_gb: Number(raw.vram_per_gpu_gb),
      region: String(raw.region),
      docker_image: String(raw.docker_image),
      runtype:
        raw.runtype === "ssh" || raw.runtype === "jupyter_direct"
          ? raw.runtype
          : "ssh_direct",
      disk_gb: Number(raw.disk_gb),
      duration_hours: Number(raw.duration_hours),
      ssh_public_key_encrypted: String(raw.ssh_public_key_encrypted),
      hourly_price_usd: Number(raw.hourly_price_usd),
      base_compute_usd: Number(raw.base_compute_usd),
      storage_cost_usd: Number(raw.storage_cost_usd),
      platform_fee_bps: Number(raw.platform_fee_bps),
      platform_fee_usd: Number(raw.platform_fee_usd),
      total_usd: Number(raw.total_usd),
      holder_tier:
        raw.holder_tier === "verified" ||
        raw.holder_tier === "priority" ||
        raw.holder_tier === "institutional"
          ? raw.holder_tier
          : "open",
      chain_id: Number(raw.chain_id ?? 101),
      payment_asset:
        raw.payment_asset === "SOL" ||
        raw.payment_asset === "SPL" ||
        raw.payment_asset === "NVDA" ||
        raw.payment_asset === "FREE"
          ? raw.payment_asset
          : "USDC",
      payment_token_address: String(raw.payment_token_address),
      payment_decimals: Number(raw.payment_decimals),
      token_spot_usd: Number(raw.token_spot_usd),
      payment_amount_raw: String(raw.payment_amount_raw),
      payment_amount_formatted: String(raw.payment_amount_formatted),
      treasury_wallet: String(raw.treasury_wallet),
      quote_expires_at: String(raw.quote_expires_at),
      tx_hash: raw.tx_hash ? String(raw.tx_hash) : null,
      tx_block_number:
        raw.tx_block_number !== null && raw.tx_block_number !== undefined
          ? Number(raw.tx_block_number)
          : null,
      paid_at: raw.paid_at ? String(raw.paid_at) : null,
      vast_instance_id: raw.vast_instance_id ? String(raw.vast_instance_id) : null,
      vast_actual_status: raw.vast_actual_status ? String(raw.vast_actual_status) : null,
      ssh_host: raw.ssh_host ? String(raw.ssh_host) : null,
      ssh_port:
        raw.ssh_port !== null && raw.ssh_port !== undefined
          ? Number(raw.ssh_port)
          : null,
      jupyter_url: raw.jupyter_url ? String(raw.jupyter_url) : null,
      status: (raw.status as VastRentalStatus) || "quoted",
      status_reason: raw.status_reason ? String(raw.status_reason) : null,
      lease_starts_at: raw.lease_starts_at ? String(raw.lease_starts_at) : null,
      lease_expires_at: raw.lease_expires_at ? String(raw.lease_expires_at) : null,
      terminated_at: raw.terminated_at ? String(raw.terminated_at) : null,
      created_at: String(raw.created_at),
      updated_at: String(raw.updated_at),
    };
  }

  async createVastRentalQuote(params: CreateVastRentalQuoteInput): Promise<StoredVastRentalRow> {
    const { client, gatewaySecret } = this.getClient();
    const { data, error } = await client.rpc("veyoph_create_vast_rental_quote", {
      p_secret: gatewaySecret,
      p_rental_code: params.rentalCode,
      p_user_id: params.userId,
      p_wallet_address: params.walletAddress.trim(),
      p_offer_id: params.offerId,
      p_vast_ask_id: params.vastAskId,
      p_gpu_model: params.gpuModel,
      p_gpu_count: params.gpuCount,
      p_vram_per_gpu_gb: params.vramPerGpuGb,
      p_region: params.region,
      p_docker_image: params.dockerImage,
      p_runtype: params.runtype,
      p_disk_gb: params.diskGb,
      p_duration_hours: params.durationHours,
      p_ssh_public_key_encrypted: params.sshPublicKeyEncrypted,
      p_hourly_price_usd: params.hourlyPriceUsd,
      p_base_compute_usd: params.baseComputeUsd,
      p_storage_cost_usd: params.storageCostUsd,
      p_platform_fee_bps: params.platformFeeBps,
      p_platform_fee_usd: params.platformFeeUsd,
      p_total_usd: params.totalUsd,
      p_holder_tier: params.holderTier,
      p_chain_id: params.chainId,
      p_payment_asset: params.paymentAsset,
      p_payment_token_address: params.paymentTokenAddress.trim(),
      p_payment_decimals: params.paymentDecimals,
      p_token_spot_usd: params.tokenSpotUsd,
      p_payment_amount_raw: params.paymentAmountRaw,
      p_payment_amount_formatted: params.paymentAmountFormatted,
      p_treasury_wallet: params.treasuryWallet.trim(),
      p_quote_expires_at: params.quoteExpiresAtIso,
    });
    if (error || !data) {
      throw new Error(error?.message || "Failed to persist Vast.ai rental quote.");
    }
    return this.coerceVastRentalRow(data as Record<string, unknown>);
  }

  async getVastRentalForOwner(
    userId: string,
    rentalId: string
  ): Promise<StoredVastRentalRow | null> {
    const { client, gatewaySecret } = this.getClient();
    const { data, error } = await client.rpc("veyoph_get_vast_rental_for_owner", {
      p_secret: gatewaySecret,
      p_user_id: userId,
      p_rental_id: rentalId,
    });
    if (error) {
      throw new Error(`Failed to fetch Vast.ai rental: ${error.message}`);
    }
    if (!data) return null;
    return this.coerceVastRentalRow(data as Record<string, unknown>);
  }

  async listUserVastRentals(userId: string): Promise<StoredVastRentalRow[]> {
    const { client, gatewaySecret } = this.getClient();
    const { data, error } = await client.rpc("veyoph_list_user_vast_rentals", {
      p_secret: gatewaySecret,
      p_user_id: userId,
    });
    if (error) {
      throw new Error(`Failed to list Vast.ai rentals: ${error.message}`);
    }
    return Array.isArray(data)
      ? data.map((r) => this.coerceVastRentalRow(r as Record<string, unknown>))
      : [];
  }

  async claimVastRentalTx(params: {
    userId: string;
    rentalId: string;
    txHash: string;
    blockNumber: number;
  }): Promise<{
    ok: boolean;
    code?: string;
    already_claimed?: boolean;
    rental?: StoredVastRentalRow;
  }> {
    const { client, gatewaySecret } = this.getClient();
    const { data, error } = await client.rpc("veyoph_claim_vast_rental_tx", {
      p_secret: gatewaySecret,
      p_user_id: params.userId,
      p_rental_id: params.rentalId,
      p_tx_hash: params.txHash.trim(),
      p_block_number: params.blockNumber,
    });
    if (error || !data) {
      throw new Error(error?.message || "Failed to claim Vast.ai rental transaction.");
    }
    const payload = data as {
      ok: boolean;
      code?: string;
      already_claimed?: boolean;
      rental?: Record<string, unknown>;
    };
    return {
      ok: Boolean(payload.ok),
      code: payload.code,
      already_claimed: payload.already_claimed,
      rental: payload.rental ? this.coerceVastRentalRow(payload.rental) : undefined,
    };
  }

  async updateVastRentalInstance(params: {
    rentalId: string;
    status: VastRentalStatus;
    vastInstanceId?: string | null;
    vastActualStatus?: string | null;
    sshHost?: string | null;
    sshPort?: number | null;
    jupyterUrl?: string | null;
    statusReason?: string | null;
    leaseStartsAtIso?: string | null;
    leaseExpiresAtIso?: string | null;
    terminatedAtIso?: string | null;
  }): Promise<StoredVastRentalRow | null> {
    const { client, gatewaySecret } = this.getClient();
    const { data, error } = await client.rpc("veyoph_update_vast_rental_instance", {
      p_secret: gatewaySecret,
      p_rental_id: params.rentalId,
      p_status: params.status,
      p_vast_instance_id: params.vastInstanceId ?? null,
      p_vast_actual_status: params.vastActualStatus ?? null,
      p_ssh_host: params.sshHost ?? null,
      p_ssh_port: params.sshPort ?? null,
      p_jupyter_url: params.jupyterUrl ?? null,
      p_status_reason: params.statusReason ?? null,
      p_lease_starts_at: params.leaseStartsAtIso ?? null,
      p_lease_expires_at: params.leaseExpiresAtIso ?? null,
      p_terminated_at: params.terminatedAtIso ?? null,
    });
    if (error) {
      throw new Error(`Failed to update Vast.ai rental instance: ${error.message}`);
    }
    if (!data) return null;
    return this.coerceVastRentalRow(data as Record<string, unknown>);
  }

  async listDueVastRentalsForExpiry(): Promise<StoredVastRentalRow[]> {
    const { client, gatewaySecret } = this.getClient();
    const { data, error } = await client.rpc("veyoph_list_due_vast_rentals_for_expiry", {
      p_secret: gatewaySecret,
    });
    if (error) {
      throw new Error(`Failed to query due Vast.ai rentals: ${error.message}`);
    }
    return Array.isArray(data)
      ? data.map((r) => this.coerceVastRentalRow(r as Record<string, unknown>))
      : [];
  }

  async getFreeTrialStatus(params: {
    userId?: string | null;
    walletAddress?: string | null;
    ipHash?: string | null;
    dailyCapUsd: number;
    maxConcurrent?: number;
  }): Promise<FreeTrialStatusRow> {
    const { client, gatewaySecret } = this.getClient();
    const { data, error } = await client.rpc("veyoph_get_free_trial_status", {
      p_secret: gatewaySecret,
      p_user_id: params.userId ?? null,
      p_wallet_address: params.walletAddress ? params.walletAddress.trim() : null,
      p_ip_hash: params.ipHash ?? null,
      p_daily_cap_usd: params.dailyCapUsd,
      p_max_concurrent: params.maxConcurrent ?? 5,
    });
    if (error || !data) {
      throw new Error(error?.message || "Failed to fetch free GPU trial status.");
    }
    const payload = data as Record<string, unknown>;
    return {
      alreadyClaimedWallet: Boolean(payload.already_claimed_wallet),
      alreadyClaimedUser: Boolean(payload.already_claimed_user),
      alreadyClaimedIp: Boolean(payload.already_claimed_ip),
      dailySpentUsd: Number(payload.daily_spent_usd ?? 0),
      dailyClaimsCount: Number(payload.daily_claims_count ?? 0),
      dailyCapUsd: Number(payload.daily_cap_usd ?? params.dailyCapUsd),
      activeGlobalTrials: Number(payload.active_global_trials ?? 0),
      activeUserTrials: Number(payload.active_user_trials ?? 0),
      maxConcurrentTrials: Number(payload.max_concurrent_trials ?? params.maxConcurrent ?? 5),
    };
  }

  async claimFreeGpuTrial(
    params: ClaimFreeGpuTrialInput
  ): Promise<ClaimFreeGpuTrialResult> {
    const { client, gatewaySecret } = this.getClient();
    const { data, error } = await client.rpc("veyoph_claim_free_gpu_trial", {
      p_secret: gatewaySecret,
      p_rental_code: params.rentalCode,
      p_user_id: params.userId,
      p_wallet_address: params.walletAddress.trim(),
      p_ip_hash: params.ipHash,
      p_ssh_pubkey_hash: params.sshPubkeyHash,
      p_offer_id: params.offerId,
      p_vast_ask_id: params.vastAskId,
      p_gpu_model: params.gpuModel,
      p_gpu_count: params.gpuCount,
      p_vram_per_gpu_gb: params.vramPerGpuGb,
      p_region: params.region,
      p_docker_image: params.dockerImage,
      p_runtype: params.runtype,
      p_disk_gb: params.diskGb,
      p_ssh_public_key_encrypted: params.sshPublicKeyEncrypted,
      p_hourly_price_usd: params.hourlyPriceUsd,
      p_base_compute_usd: params.baseComputeUsd,
      p_storage_cost_usd: params.storageCostUsd,
      p_cost_usd: params.costUsd,
      p_holder_tier: params.holderTier,
      p_chain_id: params.chainId,
      p_treasury_wallet: params.treasuryWallet.trim(),
      p_daily_cap_usd: params.dailyCapUsd,
      p_max_concurrent: params.maxConcurrent ?? 5,
    });
    if (error || !data) {
      throw new Error(error?.message || "Failed to execute free GPU trial claim.");
    }
    const payload = data as {
      ok: boolean;
      code?: string;
      key?: string;
      reason?: string;
      claim_id?: string;
      daily_spent_usd?: number;
      rental?: Record<string, unknown>;
    };
    return {
      ok: Boolean(payload.ok),
      code: payload.code,
      key: payload.key,
      reason: payload.reason,
      claimId: payload.claim_id,
      dailySpentUsd:
        payload.daily_spent_usd !== undefined
          ? Number(payload.daily_spent_usd)
          : undefined,
      rental: payload.rental ? this.coerceVastRentalRow(payload.rental) : undefined,
    };
  }

  async rollbackFreeGpuTrial(
    rentalId: string,
    reason?: string | null
  ): Promise<{ ok: boolean; rolledBack: boolean }> {
    const { client, gatewaySecret } = this.getClient();
    const { data, error } = await client.rpc("veyoph_rollback_free_gpu_trial", {
      p_secret: gatewaySecret,
      p_rental_id: rentalId,
      p_reason: reason ?? null,
    });
    if (error || !data) {
      throw new Error(error?.message || "Failed to roll back free GPU trial.");
    }
    const payload = data as { ok?: boolean; rolled_back?: boolean };
    return {
      ok: Boolean(payload.ok),
      rolledBack: Boolean(payload.rolled_back),
    };
  }

  private coerceVastRentalExtensionRow(
    raw: Record<string, unknown>
  ): StoredVastRentalExtensionRow {
    return {
      id: String(raw.id),
      extension_code: String(raw.extension_code),
      rental_id: String(raw.rental_id),
      user_id: String(raw.user_id),
      wallet_address: String(raw.wallet_address),
      added_hours: Number(raw.added_hours),
      hourly_price_usd: Number(raw.hourly_price_usd),
      base_compute_usd: Number(raw.base_compute_usd),
      storage_cost_usd: Number(raw.storage_cost_usd),
      platform_fee_bps: Number(raw.platform_fee_bps),
      platform_fee_usd: Number(raw.platform_fee_usd),
      total_usd: Number(raw.total_usd),
      holder_tier:
        raw.holder_tier === "verified" ||
        raw.holder_tier === "priority" ||
        raw.holder_tier === "institutional"
          ? raw.holder_tier
          : "open",
      chain_id: Number(raw.chain_id ?? 101),
      payment_asset:
        raw.payment_asset === "SOL" ||
        raw.payment_asset === "SPL" ||
        raw.payment_asset === "NVDA"
          ? raw.payment_asset
          : "USDC",
      payment_token_address: String(raw.payment_token_address),
      payment_decimals: Number(raw.payment_decimals),
      token_spot_usd: Number(raw.token_spot_usd),
      payment_amount_raw: String(raw.payment_amount_raw),
      payment_amount_formatted: String(raw.payment_amount_formatted),
      treasury_wallet: String(raw.treasury_wallet),
      quote_expires_at: String(raw.quote_expires_at),
      tx_hash: raw.tx_hash ? String(raw.tx_hash) : null,
      tx_block_number:
        raw.tx_block_number !== null && raw.tx_block_number !== undefined
          ? Number(raw.tx_block_number)
          : null,
      paid_at: raw.paid_at ? String(raw.paid_at) : null,
      previous_lease_expires_at: raw.previous_lease_expires_at
        ? String(raw.previous_lease_expires_at)
        : null,
      new_lease_expires_at: raw.new_lease_expires_at
        ? String(raw.new_lease_expires_at)
        : null,
      status:
        raw.status === "applied" || raw.status === "expired"
          ? raw.status
          : "quoted",
      created_at: String(raw.created_at),
      updated_at: String(raw.updated_at),
    };
  }

  async createVastRentalExtensionQuote(
    params: CreateVastRentalExtensionQuoteInput
  ): Promise<StoredVastRentalExtensionRow> {
    const { client, gatewaySecret } = this.getClient();
    const { data, error } = await client.rpc(
      "veyoph_create_vast_rental_extension_quote",
      {
        p_secret: gatewaySecret,
        p_extension_code: params.extensionCode,
        p_rental_id: params.rentalId,
        p_user_id: params.userId,
        p_wallet_address: params.walletAddress.trim(),
        p_added_hours: params.addedHours,
        p_hourly_price_usd: params.hourlyPriceUsd,
        p_base_compute_usd: params.baseComputeUsd,
        p_storage_cost_usd: params.storageCostUsd,
        p_platform_fee_bps: params.platformFeeBps,
        p_platform_fee_usd: params.platformFeeUsd,
        p_total_usd: params.totalUsd,
        p_holder_tier: params.holderTier,
        p_chain_id: params.chainId,
        p_payment_asset: params.paymentAsset,
        p_payment_token_address: params.paymentTokenAddress.trim(),
        p_payment_decimals: params.paymentDecimals,
        p_token_spot_usd: params.tokenSpotUsd,
        p_payment_amount_raw: params.paymentAmountRaw,
        p_payment_amount_formatted: params.paymentAmountFormatted,
        p_treasury_wallet: params.treasuryWallet.trim(),
        p_quote_expires_at: params.quoteExpiresAtIso,
      }
    );
    if (error || !data) {
      throw new Error(
        error?.message || "Failed to persist GPU lease extension quote."
      );
    }
    return this.coerceVastRentalExtensionRow(data as Record<string, unknown>);
  }

  async getVastRentalExtensionForOwner(
    userId: string,
    extensionId: string
  ): Promise<StoredVastRentalExtensionRow | null> {
    const { client, gatewaySecret } = this.getClient();
    const { data, error } = await client.rpc(
      "veyoph_get_vast_rental_extension_for_owner",
      {
        p_secret: gatewaySecret,
        p_user_id: userId,
        p_extension_id: extensionId,
      }
    );
    if (error) {
      throw new Error(`Failed to fetch rental extension: ${error.message}`);
    }
    if (!data) return null;
    return this.coerceVastRentalExtensionRow(data as Record<string, unknown>);
  }

  async applyVastRentalExtension(params: {
    userId: string;
    extensionId: string;
    txHash: string;
    blockNumber: number;
  }): Promise<ApplyVastRentalExtensionResult> {
    const { client, gatewaySecret } = this.getClient();
    const { data, error } = await client.rpc(
      "veyoph_apply_vast_rental_extension",
      {
        p_secret: gatewaySecret,
        p_user_id: params.userId,
        p_extension_id: params.extensionId,
        p_tx_hash: params.txHash.trim(),
        p_block_number: params.blockNumber,
      }
    );
    if (error || !data) {
      throw new Error(
        error?.message || "Failed to apply GPU lease extension."
      );
    }
    const payload = data as {
      ok: boolean;
      code?: string;
      already_applied?: boolean;
      extension?: Record<string, unknown>;
      rental?: Record<string, unknown>;
    };
    return {
      ok: Boolean(payload.ok),
      code: payload.code,
      already_applied: payload.already_applied,
      extension: payload.extension
        ? this.coerceVastRentalExtensionRow(payload.extension)
        : undefined,
      rental: payload.rental
        ? this.coerceVastRentalRow(payload.rental)
        : undefined,
    };
  }

  private coerceSupplierProfile(raw: Record<string, unknown>): StoredSupplierProfileRow {
    return {
      id: String(raw.id),
      user_id: String(raw.user_id),
      wallet_address: String(raw.wallet_address),
      supplier_slug: String(raw.supplier_slug),
      display_name: String(raw.display_name),
      organization_type: (raw.organization_type as SupplierOrgType) || "bare_metal_dc",
      primary_regions: Array.isArray(raw.primary_regions)
        ? raw.primary_regions.map(String)
        : [],
      hardware_models: Array.isArray(raw.hardware_models)
        ? raw.hardware_models.map(String)
        : [],
      endpoint_url: String(raw.endpoint_url),
      contact_handle_encrypted: raw.contact_handle_encrypted
        ? String(raw.contact_handle_encrypted)
        : null,
      verified_spl_tier:
        (raw.verified_spl_tier as StoredSupplierProfileRow["verified_spl_tier"]) || "open",
      status: raw.status === "suspended" ? "suspended" : "active",
      created_at: String(raw.created_at),
      updated_at: String(raw.updated_at),
    };
  }

  private coerceSupplierBid(raw: Record<string, unknown>): StoredSupplierSealedBidRow {
    return {
      id: String(raw.id),
      bid_code: String(raw.bid_code),
      request_id: String(raw.request_id),
      request_offer_id: raw.request_offer_id ? String(raw.request_offer_id) : null,
      supplier_id: String(raw.supplier_id),
      supplier_wallet: String(raw.supplier_wallet),
      gpu_model: String(raw.gpu_model),
      gpu_count: Number(raw.gpu_count),
      vram_per_gpu_gb: Number(raw.vram_per_gpu_gb),
      interconnect: String(raw.interconnect || "PCIe Gen5"),
      sla_uptime_pct: Number(raw.sla_uptime_pct ?? 99.9),
      hourly_price_usd: Number(raw.hourly_price_usd),
      total_estimated_cost_usd: Number(raw.total_estimated_cost_usd),
      region: String(raw.region),
      provisioning_url: String(raw.provisioning_url),
      commitment_hash: String(raw.commitment_hash),
      bid_signature: raw.bid_signature ? String(raw.bid_signature) : null,
      delivery_notes_encrypted: raw.delivery_notes_encrypted
        ? String(raw.delivery_notes_encrypted)
        : null,
      status:
        (raw.status as StoredSupplierSealedBidRow["status"]) || "submitted",
      created_at: String(raw.created_at),
      updated_at: String(raw.updated_at),
    };
  }

  async ensureWalletUser(
    walletAddress: string
  ): Promise<{ userId: string; walletAddress: string }> {
    const { client, gatewaySecret } = this.getClient();
    const { data, error } = await client.rpc("veyoph_ensure_wallet_user", {
      p_secret: gatewaySecret,
      p_wallet_address: walletAddress.trim(),
    });
    if (error || !data) {
      throw new Error(error?.message || "Failed to ensure wallet user record.");
    }
    const payload = data as { ok: boolean; user_id?: string; wallet_address?: string; code?: string };
    if (!payload.ok || !payload.user_id || !payload.wallet_address) {
      throw new Error(payload.code || "INVALID_WALLET");
    }
    return {
      userId: payload.user_id,
      walletAddress: payload.wallet_address,
    };
  }

  async upsertSupplierProfile(params: {
    userId: string;
    walletAddress: string;
    supplierSlug: string;
    displayName: string;
    organizationType: SupplierOrgType;
    primaryRegions: string[];
    hardwareModels: string[];
    endpointUrl: string;
    contactHandleEncrypted: string | null;
    verifiedSplTier: "open" | "verified" | "priority" | "institutional";
  }): Promise<{ ok: boolean; code?: string; profile?: StoredSupplierProfileRow }> {
    const { client, gatewaySecret } = this.getClient();
    const { data, error } = await client.rpc("veyoph_upsert_supplier_profile", {
      p_secret: gatewaySecret,
      p_user_id: params.userId,
      p_wallet_address: params.walletAddress.trim(),
      p_supplier_slug: params.supplierSlug.toLowerCase(),
      p_display_name: params.displayName,
      p_organization_type: params.organizationType,
      p_primary_regions: params.primaryRegions,
      p_hardware_models: params.hardwareModels,
      p_endpoint_url: params.endpointUrl,
      p_contact_handle_encrypted: params.contactHandleEncrypted,
      p_verified_spl_tier: params.verifiedSplTier,
    });
    if (error || !data) {
      throw new Error(error?.message || "Failed to upsert supplier profile.");
    }
    const payload = data as {
      ok: boolean;
      code?: string;
      profile?: Record<string, unknown>;
    };
    return {
      ok: Boolean(payload.ok),
      code: payload.code,
      profile: payload.profile ? this.coerceSupplierProfile(payload.profile) : undefined,
    };
  }

  async listAnonymizedRfqsForSuppliers(excludeUserId?: string | null): Promise<{
    rfqs: AnonymizedSupplierRfqRow[];
    stats: SupplierNetworkStats;
  }> {
    const { client, gatewaySecret } = this.getClient();
    const { data, error } = await client.rpc("veyoph_list_anonymized_rfqs_for_suppliers", {
      p_secret: gatewaySecret,
      p_exclude_user_id: excludeUserId ?? null,
    });
    if (error || !data) {
      throw new Error(error?.message || "Failed to list anonymized RFQs.");
    }
    const payload = data as {
      rfqs?: Array<Record<string, unknown>>;
      stats?: Record<string, unknown>;
    };
    const rfqs: AnonymizedSupplierRfqRow[] = Array.isArray(payload.rfqs)
      ? payload.rfqs.map((r) => ({
          id: String(r.id),
          request_code: String(r.request_code),
          preferred_gpu_model: String(r.preferred_gpu_model),
          gpu_count: Number(r.gpu_count),
          min_vram_gb: Number(r.min_vram_gb),
          rental_duration_hours: Number(r.rental_duration_hours),
          preferred_start_date: String(r.preferred_start_date),
          region_preference: r.region_preference ? String(r.region_preference) : null,
          workload_category: r.workload_category ? String(r.workload_category) : null,
          settlement_asset:
            (r.settlement_asset as AnonymizedSupplierRfqRow["settlement_asset"]) || "USDC",
          holder_tier:
            (r.holder_tier as AnonymizedSupplierRfqRow["holder_tier"]) || "open",
          budget_sealed: true,
          zk_solvability_verified: Boolean(r.zk_solvability_verified),
          zk_floor_usd:
            r.zk_floor_usd !== null && r.zk_floor_usd !== undefined
              ? Number(r.zk_floor_usd)
              : null,
          zk_liquidity_attested: Boolean(r.zk_liquidity_attested),
          zk_pedersen_commitment: r.zk_pedersen_commitment
            ? String(r.zk_pedersen_commitment)
            : null,
          zk_proof: (r.zk_proof as ZkSolvabilityProofV1 | null) ?? null,
          status: (r.status as RequestStatus) || "submitted",
          created_at: String(r.created_at),
          sealed_bid_count: Number(r.sealed_bid_count ?? 0),
          total_offer_count: Number(r.total_offer_count ?? 0),
        }))
      : [];
    const statsRaw = payload.stats ?? {};
    return {
      rfqs,
      stats: {
        active_suppliers: Number(statsRaw.active_suppliers ?? 0),
        total_sealed_bids: Number(statsRaw.total_sealed_bids ?? 0),
        open_rfqs: Number(statsRaw.open_rfqs ?? 0),
      },
    };
  }

  async getSupplierDashboard(userId: string): Promise<{
    profile: StoredSupplierProfileRow | null;
    bids: SupplierDashboardBidItem[];
  }> {
    const { client, gatewaySecret } = this.getClient();
    const { data, error } = await client.rpc("veyoph_get_supplier_dashboard", {
      p_secret: gatewaySecret,
      p_user_id: userId,
    });
    if (error || !data) {
      throw new Error(error?.message || "Failed to fetch supplier dashboard.");
    }
    const payload = data as {
      profile?: Record<string, unknown> | null;
      bids?: Array<Record<string, unknown>>;
    };
    return {
      profile: payload.profile ? this.coerceSupplierProfile(payload.profile) : null,
      bids: Array.isArray(payload.bids)
        ? payload.bids.map((item) => ({
            bid: this.coerceSupplierBid(item.bid as Record<string, unknown>),
            request_code: String(item.request_code),
            request_status: (item.request_status as RequestStatus) || "offer_received",
            offer_status:
              (item.offer_status as SupplierDashboardBidItem["offer_status"]) || "active",
          }))
        : [],
    };
  }

  async submitSupplierSealedBid(params: {
    userId: string;
    bidCode: string;
    requestId: string;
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
    bidSignature: string | null;
    deliveryNotesEncrypted: string | null;
    buyerOfferNotesEncrypted: string | null;
  }): Promise<{
    ok: boolean;
    code?: string;
    bid?: StoredSupplierSealedBidRow;
    offerId?: string;
  }> {
    const { client, gatewaySecret } = this.getClient();
    const { data, error } = await client.rpc("veyoph_submit_supplier_sealed_bid", {
      p_secret: gatewaySecret,
      p_user_id: params.userId,
      p_bid_code: params.bidCode,
      p_request_id: params.requestId,
      p_gpu_model: params.gpuModel,
      p_gpu_count: params.gpuCount,
      p_vram_per_gpu_gb: params.vramPerGpuGb,
      p_interconnect: params.interconnect,
      p_sla_uptime_pct: params.slaUptimePct,
      p_hourly_price_usd: params.hourlyPriceUsd,
      p_total_estimated_cost_usd: params.totalEstimatedCostUsd,
      p_region: params.region,
      p_provisioning_url: params.provisioningUrl,
      p_commitment_hash: params.commitmentHash.toLowerCase(),
      p_bid_signature: params.bidSignature,
      p_delivery_notes_encrypted: params.deliveryNotesEncrypted,
      p_buyer_offer_notes_encrypted: params.buyerOfferNotesEncrypted,
    });
    if (error || !data) {
      throw new Error(error?.message || "Failed to submit supplier sealed bid.");
    }
    const payload = data as {
      ok: boolean;
      code?: string;
      bid?: Record<string, unknown>;
      offer_id?: string;
    };
    return {
      ok: Boolean(payload.ok),
      code: payload.code,
      bid: payload.bid ? this.coerceSupplierBid(payload.bid) : undefined,
      offerId: payload.offer_id,
    };
  }
}

let activeRepository: VeyophRepository = new SupabaseVeyophRepository();

export function getRepository(): VeyophRepository {
  return activeRepository;
}

export function setRepositoryForTesting(repo: VeyophRepository): void {
  activeRepository = repo;
}

export function resetRepositoryToDefault(): void {
  activeRepository = new SupabaseVeyophRepository();
}
