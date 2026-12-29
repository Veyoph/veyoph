import { randomUUID } from "node:crypto";
import type {
  ConsumeNonceResult,
  VeyophRepository,
  RequestBundleRow,
  RequestStatus,
  SavedOfferBundleRow,
  SessionRecord,
  StoredComputeRequestRow,
  StoredRequestEventRow,
  StoredRequestOfferRow,
  CreateVastRentalQuoteInput,
  CreateVastRentalExtensionQuoteInput,
  ApplyVastRentalExtensionResult,
  ClaimFreeGpuTrialInput,
  ClaimFreeGpuTrialResult,
  FreeTrialStatusRow,
  StoredVastRentalRow,
  StoredVastRentalExtensionRow,
  VastRentalStatus,
  StoredSupplierProfileRow,
  StoredSupplierSealedBidRow,
  AnonymizedSupplierRfqRow,
  SupplierNetworkStats,
  SupplierDashboardBidItem,
  SupplierOrgType,
} from "@/lib/db/repository";
import { SOLANA_SYSTEM_PROGRAM_ID } from "@/lib/solana";
import {
  CORE_PUBLIC_PROVIDERS,
  type NormalizedGpuOffer,
  type PriceHistoryBucketRow,
  type PriceHistoryInterval,
  type PriceHistoryQueryResult,
  type PriceSnapshot,
  type ProviderId,
  type ProviderSyncStatus,
} from "@/lib/providers/types";
import type { ZkSolvabilityProofV1 } from "@/lib/zk/solvability";
import { queryPriceHistoryFromRows } from "@/lib/providers/price-history";

interface NonceRow {
  nonce: string;
  domain: string;
  uri: string;
  walletAddress: string | null;
  expiresAtIso: string;
  consumedAtIso: string | null;
}

interface UserRow {
  id: string;
  walletAddress: string;
  privacyHideBudget: boolean;
  privacyShareMinSpecs: boolean;
}

/**
 * Isolated in-memory repository used strictly inside automated Vitest tests.
 * Never imported by runtime application modules.
 */
export class InMemoryTestRepository implements VeyophRepository {
  public configured = true;
  public nonces = new Map<string, NonceRow>();
  public usersByWallet = new Map<string, UserRow>();
  public usersById = new Map<string, UserRow>();
  public sessionsByTokenHash = new Map<string, SessionRecord>();
  public dbAdmins = new Set<string>();
  public freeTrialClaims = new Map<
    string,
    {
      id: string;
      rental_id: string;
      user_id: string;
      wallet_address: string;
      ip_hash: string;
      ssh_pubkey_hash: string;
      cost_usd: number;
      claimed_at: string;
    }
  >();

  public offers = new Map<string, NormalizedGpuOffer>();
  public snapshots: PriceSnapshot[] = [];
  public priceHistoryBuckets = new Map<string, PriceHistoryBucketRow>();
  public providerStatuses = new Map<ProviderId, ProviderSyncStatus>(
    CORE_PUBLIC_PROVIDERS.map(
      (provider) => [
        provider,
        {
          provider,
          status: "unconfigured",
          auth_mode: "public_endpoint",
          offer_count: 0,
          last_attempted_at: null,
          last_succeeded_at: null,
          error_code: null,
          error_message: null,
          rate_limit_remaining: null,
          rate_limit_reset_at: null,
        },
      ]
    )
  );

  public requests = new Map<string, StoredComputeRequestRow>();
  public requestOffers = new Map<string, StoredRequestOfferRow[]>();
  public requestEvents = new Map<string, StoredRequestEventRow[]>();
  public vastRentals = new Map<string, StoredVastRentalRow>();
  public vastRentalExtensions = new Map<string, StoredVastRentalExtensionRow>();
  public supplierProfilesByUser = new Map<string, StoredSupplierProfileRow>();
  public supplierSealedBids = new Map<string, StoredSupplierSealedBidRow>();
  public savedOffers = new Map<
    string,
    Array<{ id: string; user_id: string; offer_id: string; offer_snapshot: NormalizedGpuOffer; created_at: string }>
  >();

  isConfigured(): boolean {
    return this.configured;
  }

  async issueNonce(params: {
    nonce: string;
    domain: string;
    uri: string;
    walletAddress: string | null;
    expiresAtIso: string;
    ipHash: string | null;
  }): Promise<void> {
    this.nonces.set(params.nonce, {
      nonce: params.nonce,
      domain: params.domain,
      uri: params.uri,
      walletAddress: params.walletAddress,
      expiresAtIso: params.expiresAtIso,
      consumedAtIso: null,
    });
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
    const record = this.nonces.get(params.nonce);
    if (!record) {
      return { ok: false, code: "NONCE_NOT_FOUND" };
    }
    if (record.consumedAtIso !== null) {
      return { ok: false, code: "NONCE_REPLAYED" };
    }
    if (Date.parse(record.expiresAtIso) <= Date.now()) {
      return { ok: false, code: "NONCE_EXPIRED" };
    }
    if (record.domain !== params.domain) {
      return { ok: false, code: "DOMAIN_MISMATCH" };
    }

    /* Atomically invalidate nonce */
    record.consumedAtIso = new Date().toISOString();

    const walletKey = params.walletAddress.trim();
    let user = this.usersByWallet.get(walletKey);
    if (!user) {
      user = {
        id: randomUUID(),
        walletAddress: walletKey,
        privacyHideBudget: true,
        privacyShareMinSpecs: true,
      };
      this.usersByWallet.set(walletKey, user);
      this.usersById.set(user.id, user);
    }

    const sessionId = randomUUID();
    const isDbAdmin = this.dbAdmins.has(walletKey);

    this.sessionsByTokenHash.set(params.tokenHash, {
      session_id: sessionId,
      user_id: user.id,
      wallet_address: walletKey,
      chain_id: params.chainId,
      csrf_token_hash: params.csrfTokenHash,
      expires_at: params.sessionExpiresAtIso,
      is_db_admin: isDbAdmin,
      privacy_hide_budget: user.privacyHideBudget,
      privacy_share_min_specs: user.privacyShareMinSpecs,
    });

    return {
      ok: true,
      session_id: sessionId,
      user_id: user.id,
      wallet_address: walletKey,
      chain_id: params.chainId,
      expires_at: params.sessionExpiresAtIso,
      is_db_admin: isDbAdmin,
      privacy_hide_budget: user.privacyHideBudget,
      privacy_share_min_specs: user.privacyShareMinSpecs,
    };
  }

  async getSession(tokenHash: string): Promise<SessionRecord | null> {
    const s = this.sessionsByTokenHash.get(tokenHash);
    if (!s) return null;
    if (Date.parse(s.expires_at) <= Date.now()) return null;
    return s;
  }

  async revokeSession(tokenHash: string): Promise<void> {
    this.sessionsByTokenHash.delete(tokenHash);
  }

  async updateUserPrivacy(params: {
    userId: string;
    hideBudget: boolean;
    shareMinSpecs: boolean;
  }): Promise<{ privacy_hide_budget: boolean; privacy_share_min_specs: boolean }> {
    const user = this.usersById.get(params.userId);
    if (!user) throw new Error("User not found");
    user.privacyHideBudget = params.hideBudget;
    user.privacyShareMinSpecs = params.shareMinSpecs;
    return {
      privacy_hide_budget: user.privacyHideBudget,
      privacy_share_min_specs: user.privacyShareMinSpecs,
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
    const nowIso = new Date().toISOString();
    const prev = this.providerStatuses.get(params.provider);

    if (params.status === "healthy") {
      /* Replace offers for this provider */
      for (const [id, offer] of this.offers.entries()) {
        if (offer.provider === params.provider) {
          this.offers.delete(id);
        }
      }
      for (const offer of params.offers) {
        this.offers.set(offer.id, { ...offer, is_stale: false });
      }
      this.snapshots.push(...params.snapshots);

      this.providerStatuses.set(params.provider, {
        provider: params.provider,
        status: "healthy",
        auth_mode: params.authMode,
        offer_count: params.offers.length,
        last_attempted_at: nowIso,
        last_succeeded_at: nowIso,
        error_code: null,
        error_message: null,
        rate_limit_remaining: params.rateLimitRemaining,
        rate_limit_reset_at: params.rateLimitResetAt,
      });
    } else {
      /* Mark last known snapshot for this provider stale rather than deleting */
      let preservedCount = 0;
      for (const [id, offer] of this.offers.entries()) {
        if (offer.provider === params.provider) {
          this.offers.set(id, { ...offer, is_stale: true });
          preservedCount += 1;
        }
      }
      this.providerStatuses.set(params.provider, {
        provider: params.provider,
        status: params.status,
        auth_mode: params.authMode,
        offer_count: preservedCount,
        last_attempted_at: nowIso,
        last_succeeded_at: prev?.last_succeeded_at ?? null,
        error_code: params.errorCode,
        error_message: params.errorMessage,
        rate_limit_remaining: params.rateLimitRemaining,
        rate_limit_reset_at: params.rateLimitResetAt,
      });
    }
  }

  async getMarketOffers(): Promise<NormalizedGpuOffer[]> {
    return Array.from(this.offers.values());
  }

  async getProviderSyncStatuses(): Promise<ProviderSyncStatus[]> {
    return Array.from(this.providerStatuses.values());
  }

  async getPriceSnapshots(gpuModel: string, limit = 90): Promise<PriceSnapshot[]> {
    return this.snapshots.filter((s) => s.gpu_model === gpuModel).slice(0, limit);
  }

  async recordPriceHistoryBucket(
    bucketAtIso: string,
    rows: PriceHistoryBucketRow[]
  ): Promise<void> {
    for (const row of rows) {
      const normalizedRow: PriceHistoryBucketRow = {
        ...row,
        bucket_at: bucketAtIso,
      };
      const key = `${normalizedRow.bucket_at}::${normalizedRow.gpu_model}::${normalizedRow.vram_per_gpu_gb}::${normalizedRow.category}`;
      this.priceHistoryBuckets.set(key, normalizedRow);
    }
  }

  async queryPriceHistory(params: {
    model: string;
    windowHours: number;
    interval: PriceHistoryInterval;
    category: string;
  }): Promise<PriceHistoryQueryResult> {
    return queryPriceHistoryFromRows(
      Array.from(this.priceHistoryBuckets.values()),
      params
    );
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
    const id = randomUUID();
    const now = new Date().toISOString();
    const row: StoredComputeRequestRow = {
      id,
      request_code: params.requestCode,
      user_id: params.userId,
      preferred_gpu_model: params.preferredGpuModel,
      gpu_count: params.gpuCount,
      min_vram_gb: params.minVramGb,
      rental_duration_hours: params.rentalDurationHours,
      preferred_start_date: params.preferredStartDate,
      region_preference: params.regionPreference,
      workload_category: params.workloadCategory,
      hide_max_budget: params.hideMaxBudget,
      share_minimum_specs_only: params.shareMinimumSpecsOnly,
      max_budget_encrypted: params.maxBudgetEncrypted,
      technical_requirements_encrypted: params.technicalRequirementsEncrypted,
      settlement_asset: params.settlementAsset ?? "USDC",
      holder_tier: params.holderTier ?? "open",
      verified_spl_balance: params.verifiedSplBalance ?? 0,
      desk_fee_bps: params.deskFeeBps ?? 100,
      zk_solvability_proof: params.zkSolvabilityProof ?? null,
      zk_floor_usd: params.zkFloorUsd ?? null,
      zk_liquidity_attested: Boolean(params.zkLiquidityAttested),
      currency: "USD",
      status: "submitted",
      created_at: now,
      updated_at: now,
      retention_expires_at: new Date(Date.now() + 90 * 86_400_000).toISOString(),
    };
    this.requests.set(id, row);
    this.requestOffers.set(id, []);
    this.requestEvents.set(id, []);
    return row;
  }

  async listUserRequests(userId: string): Promise<RequestBundleRow[]> {
    const out: RequestBundleRow[] = [];
    for (const req of this.requests.values()) {
      if (req.user_id === userId) {
        out.push({
          request: req,
          offers: this.requestOffers.get(req.id) ?? [],
          events: this.requestEvents.get(req.id) ?? [],
        });
      }
    }
    return out;
  }

  async mutateUserRequest(params: {
    userId: string;
    requestId: string;
    action: "cancel" | "accept_offer" | "delete";
    offerId?: string;
  }): Promise<{ ok: boolean; code?: string; status?: string; verified_source_url?: string }> {
    const req = this.requests.get(params.requestId);
    if (!req || req.user_id !== params.userId) {
      return { ok: false, code: "NOT_FOUND_OR_UNAUTHORIZED" };
    }

    if (params.action === "cancel") {
      if (req.status === "closed" || req.status === "cancelled") {
        return { ok: false, code: "INVALID_STATE_TRANSITION" };
      }
      req.status = "cancelled";
      return { ok: true, status: "cancelled" };
    }

    if (params.action === "delete") {
      if (
        req.status !== "submitted" &&
        req.status !== "cancelled" &&
        req.status !== "closed"
      ) {
        return { ok: false, code: "DELETE_REQUIRES_CANCEL_OR_CLOSED" };
      }
      this.requests.delete(params.requestId);
      this.requestOffers.delete(params.requestId);
      this.requestEvents.delete(params.requestId);
      return { ok: true, status: "deleted" };
    }

    if (params.action === "accept_offer") {
      const list = this.requestOffers.get(params.requestId) ?? [];
      const offer = list.find((o) => o.id === params.offerId && o.status === "active");
      if (!offer) return { ok: false, code: "OFFER_NOT_FOUND" };
      offer.status = "accepted";
      req.status = "accepted";
      return {
        ok: true,
        status: "accepted",
        verified_source_url: offer.verified_source_url,
      };
    }

    return { ok: false, code: "UNKNOWN_ACTION" };
  }

  async listSavedOffers(userId: string): Promise<SavedOfferBundleRow[]> {
    const list = this.savedOffers.get(userId) ?? [];
    return list.map((s) => ({
      saved: s,
      live_offer: this.offers.get(s.offer_id) ?? null,
    }));
  }

  async saveOffer(
    userId: string,
    offerId: string,
    snapshot: NormalizedGpuOffer
  ): Promise<void> {
    const list = this.savedOffers.get(userId) ?? [];
    const filtered = list.filter((i) => i.offer_id !== offerId);
    filtered.unshift({
      id: randomUUID(),
      user_id: userId,
      offer_id: offerId,
      offer_snapshot: snapshot,
      created_at: new Date().toISOString(),
    });
    this.savedOffers.set(userId, filtered);
  }

  async removeSavedOffer(userId: string, offerId: string): Promise<void> {
    const list = this.savedOffers.get(userId) ?? [];
    this.savedOffers.set(
      userId,
      list.filter((i) => i.offer_id !== offerId)
    );
  }

  async adminListRequests(): Promise<RequestBundleRow[]> {
    const rank = (tier?: string) =>
      tier === "institutional" ? 3 : tier === "priority" ? 2 : tier === "verified" ? 1 : 0;
    return Array.from(this.requests.values())
      .sort((a, b) => rank(b.holder_tier) - rank(a.holder_tier))
      .map((req) => ({
        request: req,
        owner_wallet: this.usersById.get(req.user_id)?.walletAddress,
        offers: this.requestOffers.get(req.id) ?? [],
        events: this.requestEvents.get(req.id) ?? [],
      }));
  }

  async adminUpdateRequestStatus(params: {
    requestId: string;
    adminWallet: string;
    newStatus: RequestStatus;
    summary: string;
  }): Promise<{ ok: boolean; code?: string }> {
    const req = this.requests.get(params.requestId);
    if (!req) return { ok: false, code: "NOT_FOUND" };
    req.status = params.newStatus;
    return { ok: true };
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
    const req = this.requests.get(params.requestId);
    if (!req) return { ok: false, code: "NOT_FOUND" };

    const offer: StoredRequestOfferRow = {
      id: randomUUID(),
      request_id: params.requestId,
      created_by_admin_wallet: params.adminWallet,
      provider: params.provider,
      gpu_model: params.gpuModel,
      gpu_count: params.gpuCount,
      vram_per_gpu_gb: params.vramPerGpuGb,
      hourly_price_usd: params.hourlyPriceUsd,
      total_estimated_cost_usd: params.totalEstimatedCostUsd,
      region: params.region,
      verified_source_url: params.verifiedSourceUrl,
      provider_disclosed_fields: params.disclosedFields,
      operator_notes_encrypted: params.operatorNotesEncrypted,
      status: "active",
      created_at: new Date().toISOString(),
    };

    const existing = this.requestOffers.get(params.requestId) ?? [];
    existing.push(offer);
    this.requestOffers.set(params.requestId, existing);
    req.status = "offer_received";

    return { ok: true, offer };
  }

  async createVastRentalQuote(params: CreateVastRentalQuoteInput): Promise<StoredVastRentalRow> {
    const nowIso = new Date().toISOString();
    const row: StoredVastRentalRow = {
      id: randomUUID(),
      rental_code: params.rentalCode,
      provider:
        params.offerId.startsWith("vultr:") || params.rentalCode.startsWith("VLT-")
          ? "vultr"
          : "vast",
      user_id: params.userId,
      wallet_address: params.walletAddress.trim(),
      offer_id: params.offerId,
      vast_ask_id: params.vastAskId,
      gpu_model: params.gpuModel,
      gpu_count: params.gpuCount,
      vram_per_gpu_gb: params.vramPerGpuGb,
      region: params.region,
      docker_image: params.dockerImage,
      runtype: params.runtype,
      disk_gb: params.diskGb,
      duration_hours: params.durationHours,
      ssh_public_key_encrypted: params.sshPublicKeyEncrypted,
      hourly_price_usd: params.hourlyPriceUsd,
      base_compute_usd: params.baseComputeUsd,
      storage_cost_usd: params.storageCostUsd,
      platform_fee_bps: params.platformFeeBps,
      platform_fee_usd: params.platformFeeUsd,
      total_usd: params.totalUsd,
      holder_tier: params.holderTier,
      chain_id: params.chainId,
      payment_asset: params.paymentAsset,
      payment_token_address: params.paymentTokenAddress.trim(),
      payment_decimals: params.paymentDecimals,
      token_spot_usd: params.tokenSpotUsd,
      payment_amount_raw: params.paymentAmountRaw,
      payment_amount_formatted: params.paymentAmountFormatted,
      treasury_wallet: params.treasuryWallet.trim(),
      quote_expires_at: params.quoteExpiresAtIso,
      tx_hash: null,
      tx_block_number: null,
      paid_at: null,
      vast_instance_id: null,
      vast_actual_status: null,
      ssh_host: null,
      ssh_port: null,
      jupyter_url: null,
      status: "quoted",
      status_reason: null,
      lease_starts_at: null,
      lease_expires_at: null,
      terminated_at: null,
      created_at: nowIso,
      updated_at: nowIso,
    };
    this.vastRentals.set(row.id, row);
    return row;
  }

  async getVastRentalForOwner(
    userId: string,
    rentalId: string
  ): Promise<StoredVastRentalRow | null> {
    const row = this.vastRentals.get(rentalId);
    if (!row || row.user_id !== userId) return null;
    return { ...row };
  }

  async listUserVastRentals(userId: string): Promise<StoredVastRentalRow[]> {
    return Array.from(this.vastRentals.values())
      .filter((r) => r.user_id === userId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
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
    const normTx = params.txHash.trim();
    const row = this.vastRentals.get(params.rentalId);
    if (!row || row.user_id !== params.userId) {
      return { ok: false, code: "NOT_FOUND" };
    }
    if (row.tx_hash !== null) {
      if (row.tx_hash === normTx) {
        return { ok: true, already_claimed: true, rental: { ...row } };
      }
      return { ok: false, code: "RENTAL_ALREADY_BOUND_TO_DIFFERENT_TX" };
    }
    for (const existing of this.vastRentals.values()) {
      if (existing.tx_hash === normTx) {
        return { ok: false, code: "TX_ALREADY_USED" };
      }
    }
    for (const existingExt of this.vastRentalExtensions.values()) {
      if (existingExt.tx_hash === normTx) {
        return { ok: false, code: "TX_ALREADY_USED" };
      }
    }
    row.tx_hash = normTx;
    row.tx_block_number = params.blockNumber;
    row.paid_at = new Date().toISOString();
    row.status = "payment_verified";
    row.updated_at = row.paid_at;
    return { ok: true, already_claimed: false, rental: { ...row } };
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
    const row = this.vastRentals.get(params.rentalId);
    if (!row) return null;
    row.status = params.status;
    if (params.vastInstanceId !== undefined && params.vastInstanceId !== null) {
      row.vast_instance_id = params.vastInstanceId;
    }
    if (params.vastActualStatus !== undefined && params.vastActualStatus !== null) {
      row.vast_actual_status = params.vastActualStatus;
    }
    if (params.sshHost !== undefined && params.sshHost !== null) {
      row.ssh_host = params.sshHost;
    }
    if (params.sshPort !== undefined && params.sshPort !== null) {
      row.ssh_port = params.sshPort;
    }
    if (params.jupyterUrl !== undefined && params.jupyterUrl !== null) {
      row.jupyter_url = params.jupyterUrl;
    }
    row.status_reason = params.statusReason ?? null;
    if (params.leaseStartsAtIso !== undefined && params.leaseStartsAtIso !== null) {
      row.lease_starts_at = params.leaseStartsAtIso;
    }
    if (params.leaseExpiresAtIso !== undefined && params.leaseExpiresAtIso !== null) {
      row.lease_expires_at = params.leaseExpiresAtIso;
    }
    if (params.terminatedAtIso !== undefined && params.terminatedAtIso !== null) {
      row.terminated_at = params.terminatedAtIso;
    }
    row.updated_at = new Date().toISOString();
    return { ...row };
  }

  async listDueVastRentalsForExpiry(): Promise<StoredVastRentalRow[]> {
    const nowMs = Date.now();
    return Array.from(this.vastRentals.values()).filter(
      (r) =>
        (r.status === "provisioning" || r.status === "running" || r.status === "stopped") &&
        r.lease_expires_at !== null &&
        Date.parse(r.lease_expires_at) <= nowMs
    );
  }

  async getFreeTrialStatus(params: {
    userId?: string | null;
    walletAddress?: string | null;
    ipHash?: string | null;
    dailyCapUsd: number;
    maxConcurrent?: number;
  }): Promise<FreeTrialStatusRow> {
    const nowMs = Date.now();
    const utcDayStartMs = Date.UTC(
      new Date(nowMs).getUTCFullYear(),
      new Date(nowMs).getUTCMonth(),
      new Date(nowMs).getUTCDate()
    );
    const walletKey = params.walletAddress
      ? params.walletAddress.trim()
      : null;
    const maxConc = params.maxConcurrent ?? 5;

    let dailySpentUsd = 0;
    let dailyClaimsCount = 0;
    let alreadyClaimedWallet = false;
    let alreadyClaimedUser = false;
    let alreadyClaimedIp = false;

    for (const c of this.freeTrialClaims.values()) {
      if (Date.parse(c.claimed_at) >= utcDayStartMs) {
        dailySpentUsd = Math.round((dailySpentUsd + c.cost_usd) * 10000) / 10000;
        dailyClaimsCount += 1;
      }
      if (walletKey && c.wallet_address === walletKey) {
        alreadyClaimedWallet = true;
      }
      if (params.userId && c.user_id === params.userId) {
        alreadyClaimedUser = true;
      }
      if (params.ipHash && c.ip_hash === params.ipHash) {
        alreadyClaimedIp = true;
      }
    }

    let activeGlobalTrials = 0;
    let activeUserTrials = 0;
    for (const r of this.vastRentals.values()) {
      if (
        r.is_free_trial &&
        (r.status === "payment_verified" ||
          r.status === "provisioning" ||
          r.status === "running" ||
          r.status === "stopped") &&
        (r.lease_expires_at === null || Date.parse(r.lease_expires_at) > nowMs)
      ) {
        activeGlobalTrials += 1;
        if (
          (params.userId && r.user_id === params.userId) ||
          (walletKey && r.wallet_address === walletKey)
        ) {
          activeUserTrials += 1;
        }
      }
    }

    return {
      alreadyClaimedWallet,
      alreadyClaimedUser,
      alreadyClaimedIp,
      dailySpentUsd,
      dailyClaimsCount,
      dailyCapUsd: params.dailyCapUsd,
      activeGlobalTrials,
      activeUserTrials,
      maxConcurrentTrials: maxConc,
    };
  }

  async claimFreeGpuTrial(
    params: ClaimFreeGpuTrialInput
  ): Promise<ClaimFreeGpuTrialResult> {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const walletKey = params.walletAddress.trim();
    const maxConc = params.maxConcurrent ?? 5;

    if (params.hourlyPriceUsd > 1.0 || params.costUsd > 1.0 || params.costUsd < 0) {
      return {
        ok: false,
        code: "TRIAL_PRICE_CAP_EXCEEDED",
        reason: "Free 1-hour GPU trial only supports offers up to $1.00/hr total cost.",
      };
    }

    for (const c of this.freeTrialClaims.values()) {
      if (c.user_id === params.userId) {
        return {
          ok: false,
          code: "FREE_TRIAL_ALREADY_CLAIMED",
          key: "user_id",
          reason: "This account has already claimed its one-time 1-hour free GPU trial.",
        };
      }
      if (c.wallet_address === walletKey) {
        return {
          ok: false,
          code: "FREE_TRIAL_ALREADY_CLAIMED",
          key: "wallet_address",
          reason: "This wallet has already claimed its one-time 1-hour free GPU trial.",
        };
      }
      if (c.ip_hash === params.ipHash) {
        return {
          ok: false,
          code: "FREE_TRIAL_ALREADY_CLAIMED",
          key: "ip_hash",
          reason: "A free 1-hour GPU trial has already been claimed from this network IP.",
        };
      }
      if (c.ssh_pubkey_hash === params.sshPubkeyHash) {
        return {
          ok: false,
          code: "FREE_TRIAL_ALREADY_CLAIMED",
          key: "ssh_pubkey_hash",
          reason: "This SSH public key has already been used for a free GPU trial.",
        };
      }
    }

    const status = await this.getFreeTrialStatus({
      userId: params.userId,
      walletAddress: walletKey,
      ipHash: params.ipHash,
      dailyCapUsd: params.dailyCapUsd,
      maxConcurrent: maxConc,
    });

    if (status.activeUserTrials >= 1) {
      return {
        ok: false,
        code: "FREE_TRIAL_ACTIVE_LIMIT",
        reason: "You already have an active free trial GPU instance running.",
      };
    }

    if (status.activeGlobalTrials >= maxConc) {
      return {
        ok: false,
        code: "FREE_TRIAL_CONCURRENCY_REACHED",
        reason: "All 5 concurrent free trial GPU slots are currently busy. Try again shortly or use instant crypto checkout.",
      };
    }

    if (status.dailySpentUsd + params.costUsd > params.dailyCapUsd + 1e-9) {
      return {
        ok: false,
        code: "FREE_TRIAL_DAILY_CAP_REACHED",
        dailySpentUsd: status.dailySpentUsd,
        reason: "Today's global Free GPU Trial budget has been reached. Use standard USDC or SOL checkout or try after 00:00 UTC.",
      };
    }

    const rentalId = randomUUID();
    const provider: "vast" | "vultr" =
      params.offerId.toLowerCase().startsWith("vultr:") ||
      params.offerId.toLowerCase().startsWith("vultr-") ||
      params.rentalCode.toUpperCase().startsWith("VLT-")
        ? "vultr"
        : "vast";

    const row: StoredVastRentalRow = {
      id: rentalId,
      rental_code: params.rentalCode,
      user_id: params.userId,
      wallet_address: walletKey,
      provider,
      is_free_trial: true,
      offer_id: params.offerId,
      vast_ask_id: params.vastAskId,
      gpu_model: params.gpuModel,
      gpu_count: params.gpuCount,
      vram_per_gpu_gb: params.vramPerGpuGb,
      region: params.region,
      docker_image: params.dockerImage,
      runtype: params.runtype,
      disk_gb: params.diskGb,
      duration_hours: 1,
      ssh_public_key_encrypted: params.sshPublicKeyEncrypted,
      hourly_price_usd: params.hourlyPriceUsd,
      base_compute_usd: params.baseComputeUsd,
      storage_cost_usd: params.storageCostUsd,
      platform_fee_bps: 0,
      platform_fee_usd: 0,
      total_usd: 0,
      holder_tier: params.holderTier,
      chain_id: params.chainId,
      payment_asset: "FREE",
      payment_token_address: SOLANA_SYSTEM_PROGRAM_ID,
      payment_decimals: 9,
      token_spot_usd: 0,
      payment_amount_raw: "0",
      payment_amount_formatted: "0.00",
      treasury_wallet: params.treasuryWallet.trim(),
      quote_expires_at: new Date(nowMs + 15 * 60_000).toISOString(),
      tx_hash: null,
      tx_block_number: null,
      paid_at: nowIso,
      vast_instance_id: null,
      vast_actual_status: null,
      ssh_host: null,
      ssh_port: null,
      jupyter_url: null,
      status: "payment_verified",
      status_reason: null,
      lease_starts_at: nowIso,
      lease_expires_at: new Date(nowMs + 3600_000).toISOString(),
      terminated_at: null,
      created_at: nowIso,
      updated_at: nowIso,
    };

    const claimId = randomUUID();
    this.vastRentals.set(rentalId, row);
    this.freeTrialClaims.set(claimId, {
      id: claimId,
      rental_id: rentalId,
      user_id: params.userId,
      wallet_address: walletKey,
      ip_hash: params.ipHash,
      ssh_pubkey_hash: params.sshPubkeyHash,
      cost_usd: params.costUsd,
      claimed_at: nowIso,
    });

    return {
      ok: true,
      claimId,
      rental: { ...row },
    };
  }

  async rollbackFreeGpuTrial(
    rentalId: string,
    reason?: string | null
  ): Promise<{ ok: boolean; rolledBack: boolean }> {
    let deleted = false;
    for (const [cid, claim] of this.freeTrialClaims.entries()) {
      if (claim.rental_id === rentalId) {
        this.freeTrialClaims.delete(cid);
        deleted = true;
      }
    }
    const rental = this.vastRentals.get(rentalId);
    if (rental && rental.is_free_trial) {
      if (!rental.vast_instance_id) {
        this.vastRentals.delete(rentalId);
      } else {
        rental.status = "terminated";
        rental.status_reason =
          reason || "Free trial rolled back after upstream allocation error.";
        rental.terminated_at = new Date().toISOString();
      }
    }
    return { ok: true, rolledBack: deleted };
  }

  async createVastRentalExtensionQuote(
    params: CreateVastRentalExtensionQuoteInput
  ): Promise<StoredVastRentalExtensionRow> {
    const nowIso = new Date().toISOString();
    const row: StoredVastRentalExtensionRow = {
      id: randomUUID(),
      extension_code: params.extensionCode,
      rental_id: params.rentalId,
      user_id: params.userId,
      wallet_address: params.walletAddress.trim(),
      added_hours: params.addedHours,
      hourly_price_usd: params.hourlyPriceUsd,
      base_compute_usd: params.baseComputeUsd,
      storage_cost_usd: params.storageCostUsd,
      platform_fee_bps: params.platformFeeBps,
      platform_fee_usd: params.platformFeeUsd,
      total_usd: params.totalUsd,
      holder_tier: params.holderTier,
      chain_id: params.chainId,
      payment_asset: params.paymentAsset,
      payment_token_address: params.paymentTokenAddress.trim(),
      payment_decimals: params.paymentDecimals,
      token_spot_usd: params.tokenSpotUsd,
      payment_amount_raw: params.paymentAmountRaw,
      payment_amount_formatted: params.paymentAmountFormatted,
      treasury_wallet: params.treasuryWallet.trim(),
      quote_expires_at: params.quoteExpiresAtIso,
      tx_hash: null,
      tx_block_number: null,
      paid_at: null,
      previous_lease_expires_at: null,
      new_lease_expires_at: null,
      status: "quoted",
      created_at: nowIso,
      updated_at: nowIso,
    };
    this.vastRentalExtensions.set(row.id, row);
    return { ...row };
  }

  async getVastRentalExtensionForOwner(
    userId: string,
    extensionId: string
  ): Promise<StoredVastRentalExtensionRow | null> {
    const row = this.vastRentalExtensions.get(extensionId);
    if (!row || row.user_id !== userId) return null;
    return { ...row };
  }

  async applyVastRentalExtension(params: {
    userId: string;
    extensionId: string;
    txHash: string;
    blockNumber: number;
  }): Promise<ApplyVastRentalExtensionResult> {
    const normTx = params.txHash.trim();
    const ext = this.vastRentalExtensions.get(params.extensionId);
    if (!ext || ext.user_id !== params.userId) {
      return { ok: false, code: "EXTENSION_NOT_FOUND" };
    }
    const rental = this.vastRentals.get(ext.rental_id);
    if (!rental || rental.user_id !== params.userId) {
      return { ok: false, code: "RENTAL_NOT_FOUND" };
    }

    if (ext.tx_hash !== null) {
      if (ext.tx_hash === normTx) {
        return {
          ok: true,
          already_applied: true,
          extension: { ...ext },
          rental: { ...rental },
        };
      }
      return { ok: false, code: "EXTENSION_ALREADY_BOUND_TO_DIFFERENT_TX" };
    }

    for (const r of this.vastRentals.values()) {
      if (r.tx_hash === normTx) {
        return { ok: false, code: "TX_ALREADY_USED" };
      }
    }
    for (const e of this.vastRentalExtensions.values()) {
      if (e.tx_hash === normTx) {
        return { ok: false, code: "TX_ALREADY_USED" };
      }
    }

    if (
      (rental.status !== "payment_verified" &&
        rental.status !== "provisioning" &&
        rental.status !== "running" &&
        rental.status !== "stopped") ||
      rental.terminated_at !== null ||
      !rental.vast_instance_id
    ) {
      return { ok: false, code: "RENTAL_NOT_ACTIVE" };
    }

    if (rental.duration_hours + ext.added_hours > 720) {
      return { ok: false, code: "MAX_LEASE_DURATION_EXCEEDED" };
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const existingExpMs = rental.lease_expires_at
      ? Date.parse(rental.lease_expires_at)
      : nowMs;
    const baseExpMs = Math.max(
      Number.isFinite(existingExpMs) ? existingExpMs : nowMs,
      nowMs
    );
    const prevExpIso = new Date(baseExpMs).toISOString();
    const newExpIso = new Date(baseExpMs + ext.added_hours * 3600_000).toISOString();

    const wasTrial = Boolean(rental.is_free_trial) || rental.payment_asset === "FREE";

    rental.duration_hours = rental.duration_hours + ext.added_hours;
    rental.extended_hours = (rental.extended_hours ?? 0) + ext.added_hours;
    rental.extensions_count = (rental.extensions_count ?? 0) + 1;
    rental.base_compute_usd =
      Math.round((rental.base_compute_usd + ext.base_compute_usd) * 10000) / 10000;
    rental.storage_cost_usd =
      Math.round((rental.storage_cost_usd + ext.storage_cost_usd) * 10000) / 10000;
    rental.platform_fee_usd =
      Math.round((rental.platform_fee_usd + ext.platform_fee_usd) * 10000) / 10000;
    rental.total_usd =
      Math.round((rental.total_usd + ext.total_usd) * 10000) / 10000;
    rental.is_free_trial = false;
    if (wasTrial) {
      rental.payment_asset = ext.payment_asset;
      rental.payment_token_address = ext.payment_token_address;
      rental.payment_decimals = ext.payment_decimals;
      rental.token_spot_usd = ext.token_spot_usd;
      rental.payment_amount_raw = ext.payment_amount_raw;
      rental.payment_amount_formatted = ext.payment_amount_formatted;
      rental.platform_fee_bps = ext.platform_fee_bps;
    }
    if (!rental.tx_hash) {
      rental.tx_hash = normTx;
      rental.tx_block_number = params.blockNumber;
      rental.paid_at = nowIso;
    }
    rental.lease_expires_at = newExpIso;
    rental.updated_at = nowIso;

    ext.tx_hash = normTx;
    ext.tx_block_number = params.blockNumber;
    ext.paid_at = nowIso;
    ext.previous_lease_expires_at = prevExpIso;
    ext.new_lease_expires_at = newExpIso;
    ext.status = "applied";
    ext.updated_at = nowIso;

    return {
      ok: true,
      already_applied: false,
      extension: { ...ext },
      rental: { ...rental },
    };
  }

  async ensureWalletUser(
    walletAddress: string
  ): Promise<{ userId: string; walletAddress: string }> {
    const clean = walletAddress.trim();
    let user = this.usersByWallet.get(clean);
    if (!user) {
      user = {
        id: randomUUID(),
        walletAddress: clean,
        privacyHideBudget: true,
        privacyShareMinSpecs: true,
      };
      this.usersByWallet.set(clean, user);
      this.usersById.set(user.id, user);
    }
    return { userId: user.id, walletAddress: user.walletAddress };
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
    const slug = params.supplierSlug.toLowerCase();
    for (const existing of this.supplierProfilesByUser.values()) {
      if (existing.supplier_slug === slug && existing.user_id !== params.userId) {
        return { ok: false, code: "SLUG_TAKEN" };
      }
    }
    const nowIso = new Date().toISOString();
    const prev = this.supplierProfilesByUser.get(params.userId);
    const profile: StoredSupplierProfileRow = {
      id: prev?.id ?? randomUUID(),
      user_id: params.userId,
      wallet_address: params.walletAddress.trim(),
      supplier_slug: slug,
      display_name: params.displayName,
      organization_type: params.organizationType,
      primary_regions: params.primaryRegions,
      hardware_models: params.hardwareModels,
      endpoint_url: params.endpointUrl,
      contact_handle_encrypted:
        params.contactHandleEncrypted ?? prev?.contact_handle_encrypted ?? null,
      verified_spl_tier: params.verifiedSplTier,
      status: "active",
      created_at: prev?.created_at ?? nowIso,
      updated_at: nowIso,
    };
    this.supplierProfilesByUser.set(params.userId, profile);
    return { ok: true, profile: { ...profile } };
  }

  async listAnonymizedRfqsForSuppliers(excludeUserId?: string | null): Promise<{
    rfqs: AnonymizedSupplierRfqRow[];
    stats: SupplierNetworkStats;
  }> {
    const openStatuses = new Set<RequestStatus>([
      "submitted",
      "under_review",
      "offer_received",
    ]);
    const allOpen = Array.from(this.requests.values()).filter((r) =>
      openStatuses.has(r.status)
    );
    const visible = allOpen
      .filter((r) => !excludeUserId || r.user_id !== excludeUserId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    const bidsArr = Array.from(this.supplierSealedBids.values());

    const rfqs: AnonymizedSupplierRfqRow[] = visible.map((cr) => ({
      id: cr.id,
      request_code: cr.request_code,
      preferred_gpu_model: cr.preferred_gpu_model,
      gpu_count: cr.gpu_count,
      min_vram_gb: cr.min_vram_gb,
      rental_duration_hours: cr.rental_duration_hours,
      preferred_start_date: cr.preferred_start_date,
      region_preference: cr.share_minimum_specs_only ? null : cr.region_preference,
      workload_category: cr.share_minimum_specs_only ? null : cr.workload_category,
      settlement_asset: cr.settlement_asset ?? "USDC",
      holder_tier: cr.holder_tier ?? "open",
      budget_sealed: true,
      zk_solvability_verified: Boolean(cr.zk_solvability_proof && cr.zk_floor_usd),
      zk_floor_usd: cr.zk_floor_usd ?? null,
      zk_liquidity_attested: Boolean(cr.zk_liquidity_attested),
      zk_pedersen_commitment: cr.zk_solvability_proof?.pedersenCommitmentHex ?? null,
      zk_proof: cr.zk_solvability_proof ?? null,
      status: cr.status,
      created_at: cr.created_at,
      sealed_bid_count: bidsArr.filter((b) => b.request_id === cr.id).length,
      total_offer_count: (this.requestOffers.get(cr.id) ?? []).length,
    }));

    return {
      rfqs,
      stats: {
        active_suppliers: Array.from(this.supplierProfilesByUser.values()).filter(
          (p) => p.status === "active"
        ).length,
        total_sealed_bids: bidsArr.length,
        open_rfqs: allOpen.length,
      },
    };
  }

  async getSupplierDashboard(userId: string): Promise<{
    profile: StoredSupplierProfileRow | null;
    bids: SupplierDashboardBidItem[];
  }> {
    const profile = this.supplierProfilesByUser.get(userId) ?? null;
    if (!profile) {
      return { profile: null, bids: [] };
    }
    const bids = Array.from(this.supplierSealedBids.values())
      .filter((b) => b.supplier_id === profile.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((bid) => {
        const req = this.requests.get(bid.request_id);
        const offers = this.requestOffers.get(bid.request_id) ?? [];
        const offer = offers.find((o) => o.id === bid.request_offer_id);
        return {
          bid: { ...bid },
          request_code: req?.request_code ?? "REQ-UNKNOWN",
          request_status: req?.status ?? "offer_received",
          offer_status: offer?.status ?? "active",
        };
      });
    return { profile: { ...profile }, bids };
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
    const supplier = this.supplierProfilesByUser.get(params.userId);
    if (!supplier || supplier.status !== "active") {
      return { ok: false, code: "SUPPLIER_NOT_REGISTERED" };
    }
    const req = this.requests.get(params.requestId);
    if (!req) return { ok: false, code: "REQUEST_NOT_FOUND" };
    if (req.user_id === params.userId) return { ok: false, code: "SELF_BID_PROHIBITED" };
    if (
      req.status !== "submitted" &&
      req.status !== "under_review" &&
      req.status !== "offer_received"
    ) {
      return { ok: false, code: "REQUEST_NOT_OPEN" };
    }
    for (const existing of this.supplierSealedBids.values()) {
      if (existing.request_id === req.id && existing.supplier_id === supplier.id) {
        return { ok: false, code: "BID_ALREADY_SUBMITTED" };
      }
    }

    const nowIso = new Date().toISOString();
    const offer: StoredRequestOfferRow = {
      id: randomUUID(),
      request_id: req.id,
      created_by_admin_wallet: supplier.wallet_address,
      provider: `supplier:${supplier.supplier_slug}`,
      gpu_model: params.gpuModel,
      gpu_count: params.gpuCount,
      vram_per_gpu_gb: params.vramPerGpuGb,
      hourly_price_usd: params.hourlyPriceUsd,
      total_estimated_cost_usd: params.totalEstimatedCostUsd,
      region: params.region,
      verified_source_url: params.provisioningUrl,
      provider_disclosed_fields: [
        "preferred_gpu_model",
        "gpu_count",
        "min_vram_gb",
        "rental_duration_hours",
      ],
      operator_notes_encrypted: params.buyerOfferNotesEncrypted,
      status: "active",
      created_at: nowIso,
    };
    const existingOffers = this.requestOffers.get(req.id) ?? [];
    existingOffers.push(offer);
    this.requestOffers.set(req.id, existingOffers);
    req.status = "offer_received";

    const bid: StoredSupplierSealedBidRow = {
      id: randomUUID(),
      bid_code: params.bidCode,
      request_id: req.id,
      request_offer_id: offer.id,
      supplier_id: supplier.id,
      supplier_wallet: supplier.wallet_address,
      gpu_model: params.gpuModel,
      gpu_count: params.gpuCount,
      vram_per_gpu_gb: params.vramPerGpuGb,
      interconnect: params.interconnect,
      sla_uptime_pct: params.slaUptimePct,
      hourly_price_usd: params.hourlyPriceUsd,
      total_estimated_cost_usd: params.totalEstimatedCostUsd,
      region: params.region,
      provisioning_url: params.provisioningUrl,
      commitment_hash: params.commitmentHash.toLowerCase(),
      bid_signature: params.bidSignature,
      delivery_notes_encrypted: params.deliveryNotesEncrypted,
      status: "submitted",
      created_at: nowIso,
      updated_at: nowIso,
    };
    this.supplierSealedBids.set(bid.id, bid);
    return { ok: true, bid, offerId: offer.id };
  }
}
