import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getServerConfig } from "@/lib/env";
import { DEFAULT_VEYOPH_TREASURY_WALLET } from "@/lib/solana";
import type { HolderTierId } from "@/lib/token-utility";

export type GovernanceCategory =
  | "Infrastructure"
  | "Tokenomics"
  | "Treasury"
  | "Community";

export type GovernanceProposalStatus =
  | "active"
  | "closed"
  | "executed"
  | "cancelled";

export interface GovernanceOptionSpec {
  id: string;
  label: string;
  description: string;
}

export interface StoredGovernanceProposalRow {
  id: string;
  proposal_code: string;
  slug: string;
  title: string;
  summary: string;
  category: GovernanceCategory;
  options: GovernanceOptionSpec[];
  status: GovernanceProposalStatus;
  quorum_tokens: number;
  min_tokens_to_vote: number;
  author_wallet: string;
  author_tier: HolderTierId;
  starts_at: string;
  ends_at: string;
  created_at: string;
  updated_at: string;
}

export interface StoredGovernanceVoteRow {
  id: string;
  proposal_id: string;
  wallet_address: string;
  option_id: string;
  wallet_balance_wei: string;
  staked_balance_wei: string;
  voting_power_wei: string;
  wallet_balance_tokens: number;
  staked_balance_tokens: number;
  voting_power_tokens: number;
  holder_tier: HolderTierId;
  ballot_hash: string;
  wallet_signed: boolean;
  verified_at: string;
  created_at: string;
  updated_at: string;
}

export interface CastGovernanceVoteRecordInput {
  proposalId: string;
  userId: string | null;
  walletAddress: string;
  optionId: string;
  walletBalanceWei: string;
  stakedBalanceWei: string;
  votingPowerWei: string;
  walletBalanceTokens: number;
  stakedBalanceTokens: number;
  votingPowerTokens: number;
  holderTier: HolderTierId;
  ballotHash: string;
  signedMessage: string | null;
  signature: string | null;
}

export interface CreateGovernanceProposalRecordInput {
  slug: string;
  title: string;
  summary: string;
  category: GovernanceCategory;
  options: GovernanceOptionSpec[];
  quorumTokens: number;
  minTokensToVote: number;
  authorWallet: string;
  authorTier: HolderTierId;
  durationHours: number;
}

export interface GovernanceBalanceUpdateItem {
  vote_id: string;
  wallet_balance_wei: string;
  staked_balance_wei: string;
  voting_power_wei: string;
  wallet_balance_tokens: number;
  staked_balance_tokens: number;
  voting_power_tokens: number;
  holder_tier: HolderTierId;
}

export interface GovernanceStore {
  listGovernanceData(): Promise<{
    proposals: StoredGovernanceProposalRow[];
    votes: StoredGovernanceVoteRow[];
  }>;
  castVote(input: CastGovernanceVoteRecordInput): Promise<{
    ok: boolean;
    code?: string;
    vote?: StoredGovernanceVoteRow;
  }>;
  syncVoteBalances(updates: GovernanceBalanceUpdateItem[]): Promise<number>;
  createProposal(input: CreateGovernanceProposalRecordInput): Promise<{
    ok: boolean;
    code?: string;
    proposal?: StoredGovernanceProposalRow;
  }>;
}

function defaultSeedProposals(): StoredGovernanceProposalRow[] {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const plusDays = (days: number) =>
    new Date(now + days * 24 * 3600 * 1000).toISOString();

  return [
    {
      id: "00000000-0000-4000-8000-000000000101",
      proposal_code: "VIP-01",
      slug: "next-direct-crypto-checkout-vip-01",
      title: "Next Direct Solana Crypto Checkout Integration",
      summary:
        "Vast.ai and Vultr Cloud GPU direct crypto SSH checkout (USDC, SOL, and NVDAx on Solana Mainnet) is live today. Which indexed GPU provider should Veyoph wire next for instant in-app Solana provisioning?",
      category: "Infrastructure",
      options: [
        {
          id: "runpod",
          label: "Runpod",
          description:
            "Managed Secure and Community AI Pods with persistent network volumes",
        },
        {
          id: "akash",
          label: "Akash Network",
          description:
            "Permissionless decentralized container compute leases across global clusters",
        },
        {
          id: "cudo",
          label: "Cudo Compute",
          description:
            "Sovereign European and US virtual machines with dedicated GPU passthrough",
        },
        {
          id: "hyperstack",
          label: "Hyperstack",
          description:
            "High-density Nvidia H100 and L40S clusters with InfiniBand fabric",
        },
      ],
      status: "active",
      quorum_tokens: 10_000_000,
      min_tokens_to_vote: 1,
      author_wallet: DEFAULT_VEYOPH_TREASURY_WALLET,
      author_tier: "institutional",
      starts_at: nowIso,
      ends_at: plusDays(7),
      created_at: nowIso,
      updated_at: nowIso,
    },
  ];
}

export class InMemoryGovernanceStore implements GovernanceStore {
  private proposals: StoredGovernanceProposalRow[];
  private votes: StoredGovernanceVoteRow[] = [];

  constructor(initialProposals?: StoredGovernanceProposalRow[]) {
    this.proposals = initialProposals
      ? initialProposals.map((p) => ({ ...p, options: [...p.options] }))
      : defaultSeedProposals();
  }

  async listGovernanceData(): Promise<{
    proposals: StoredGovernanceProposalRow[];
    votes: StoredGovernanceVoteRow[];
  }> {
    const nowMs = Date.now();
    for (const p of this.proposals) {
      if (p.status === "active" && new Date(p.ends_at).getTime() <= nowMs) {
        p.status = "closed";
        p.updated_at = new Date(nowMs).toISOString();
      }
    }
    return {
      proposals: this.proposals.map((p) => ({ ...p, options: [...p.options] })),
      votes: [...this.votes].sort(
        (a, b) => b.voting_power_tokens - a.voting_power_tokens
      ),
    };
  }

  async castVote(input: CastGovernanceVoteRecordInput): Promise<{
    ok: boolean;
    code?: string;
    vote?: StoredGovernanceVoteRow;
  }> {
    const prop = this.proposals.find((p) => p.id === input.proposalId);
    if (!prop) {
      return { ok: false, code: "PROPOSAL_NOT_FOUND" };
    }
    if (prop.status !== "active" || new Date(prop.ends_at).getTime() <= Date.now()) {
      prop.status = "closed";
      return { ok: false, code: "PROPOSAL_CLOSED" };
    }
    if (!prop.options.some((o) => o.id === input.optionId)) {
      return { ok: false, code: "INVALID_OPTION" };
    }
    if (input.votingPowerTokens < prop.min_tokens_to_vote) {
      return { ok: false, code: "INSUFFICIENT_VOTING_POWER" };
    }

    const cleanWallet = input.walletAddress.trim();
    const nowIso = new Date().toISOString();
    const existing = this.votes.find(
      (v) => v.proposal_id === input.proposalId && v.wallet_address === cleanWallet
    );

    if (existing) {
      existing.option_id = input.optionId;
      existing.wallet_balance_wei = input.walletBalanceWei;
      existing.staked_balance_wei = input.stakedBalanceWei;
      existing.voting_power_wei = input.votingPowerWei;
      existing.wallet_balance_tokens = input.walletBalanceTokens;
      existing.staked_balance_tokens = input.stakedBalanceTokens;
      existing.voting_power_tokens = input.votingPowerTokens;
      existing.holder_tier = input.holderTier;
      existing.ballot_hash = input.ballotHash.toLowerCase();
      existing.wallet_signed = Boolean(input.signature && input.signature.length > 20);
      existing.verified_at = nowIso;
      existing.updated_at = nowIso;
      return { ok: true, vote: { ...existing } };
    }

    const created: StoredGovernanceVoteRow = {
      id: randomUUID(),
      proposal_id: input.proposalId,
      wallet_address: cleanWallet,
      option_id: input.optionId,
      wallet_balance_wei: input.walletBalanceWei,
      staked_balance_wei: input.stakedBalanceWei,
      voting_power_wei: input.votingPowerWei,
      wallet_balance_tokens: input.walletBalanceTokens,
      staked_balance_tokens: input.stakedBalanceTokens,
      voting_power_tokens: input.votingPowerTokens,
      holder_tier: input.holderTier,
      ballot_hash: input.ballotHash.toLowerCase(),
      wallet_signed: Boolean(input.signature && input.signature.length > 20),
      verified_at: nowIso,
      created_at: nowIso,
      updated_at: nowIso,
    };
    this.votes.push(created);
    return { ok: true, vote: { ...created } };
  }

  async syncVoteBalances(updates: GovernanceBalanceUpdateItem[]): Promise<number> {
    let count = 0;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    for (const upd of updates) {
      const vote = this.votes.find((v) => v.id === upd.vote_id);
      if (!vote) continue;
      const prop = this.proposals.find((p) => p.id === vote.proposal_id);
      if (!prop || prop.status !== "active" || new Date(prop.ends_at).getTime() <= nowMs) {
        continue;
      }
      vote.wallet_balance_wei = upd.wallet_balance_wei;
      vote.staked_balance_wei = upd.staked_balance_wei;
      vote.voting_power_wei = upd.voting_power_wei;
      vote.wallet_balance_tokens = upd.wallet_balance_tokens;
      vote.staked_balance_tokens = upd.staked_balance_tokens;
      vote.voting_power_tokens = upd.voting_power_tokens;
      vote.holder_tier = upd.holder_tier;
      vote.verified_at = nowIso;
      count += 1;
    }

    return count;
  }

  async createProposal(input: CreateGovernanceProposalRecordInput): Promise<{
    ok: boolean;
    code?: string;
    proposal?: StoredGovernanceProposalRow;
  }> {
    const nextNum = this.proposals.length + 1;
    const code = `VIP-${String(nextNum).padStart(2, "0")}`;
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const clampedHours = Math.max(24, Math.min(720, input.durationHours || 168));
    const endsIso = new Date(now + clampedHours * 3600 * 1000).toISOString();

    const created: StoredGovernanceProposalRow = {
      id: randomUUID(),
      proposal_code: code,
      slug: `${input.slug.toLowerCase()}-${code.toLowerCase()}`,
      title: input.title,
      summary: input.summary,
      category: input.category,
      options: input.options,
      status: "active",
      quorum_tokens: input.quorumTokens,
      min_tokens_to_vote: input.minTokensToVote,
      author_wallet: input.authorWallet.trim(),
      author_tier: input.authorTier,
      starts_at: nowIso,
      ends_at: endsIso,
      created_at: nowIso,
      updated_at: nowIso,
    };
    this.proposals.unshift(created);
    return { ok: true, proposal: { ...created } };
  }
}

function coerceProposalRow(raw: Record<string, unknown>): StoredGovernanceProposalRow {
  const rawOptions = Array.isArray(raw.options) ? raw.options : [];
  const options: GovernanceOptionSpec[] = rawOptions.map((o) => {
    const rec = (o ?? {}) as Record<string, unknown>;
    return {
      id: String(rec.id ?? ""),
      label: String(rec.label ?? ""),
      description: String(rec.description ?? ""),
    };
  });

  return {
    id: String(raw.id),
    proposal_code: String(raw.proposal_code),
    slug: String(raw.slug),
    title: String(raw.title),
    summary: String(raw.summary),
    category: (raw.category as GovernanceCategory) || "Infrastructure",
    options,
    status: (raw.status as GovernanceProposalStatus) || "active",
    quorum_tokens: Number(raw.quorum_tokens ?? 10_000_000),
    min_tokens_to_vote: Number(raw.min_tokens_to_vote ?? 1),
    author_wallet: String(raw.author_wallet ?? "").trim(),
    author_tier: (raw.author_tier as HolderTierId) || "institutional",
    starts_at: String(raw.starts_at),
    ends_at: String(raw.ends_at),
    created_at: String(raw.created_at),
    updated_at: String(raw.updated_at),
  };
}

function coerceVoteRow(raw: Record<string, unknown>): StoredGovernanceVoteRow {
  return {
    id: String(raw.id),
    proposal_id: String(raw.proposal_id),
    wallet_address: String(raw.wallet_address ?? "").trim(),
    option_id: String(raw.option_id),
    wallet_balance_wei: String(raw.wallet_balance_wei ?? "0"),
    staked_balance_wei: String(raw.staked_balance_wei ?? "0"),
    voting_power_wei: String(raw.voting_power_wei ?? "0"),
    wallet_balance_tokens: Number(raw.wallet_balance_tokens ?? 0),
    staked_balance_tokens: Number(raw.staked_balance_tokens ?? 0),
    voting_power_tokens: Number(raw.voting_power_tokens ?? 0),
    holder_tier: (raw.holder_tier as HolderTierId) || "open",
    ballot_hash: String(raw.ballot_hash ?? ""),
    wallet_signed: Boolean(
      raw.wallet_signed ?? (typeof raw.signature === "string" && raw.signature.length > 20)
    ),
    verified_at: String(raw.verified_at ?? raw.updated_at ?? new Date().toISOString()),
    created_at: String(raw.created_at ?? new Date().toISOString()),
    updated_at: String(raw.updated_at ?? new Date().toISOString()),
  };
}

class SupabaseGovernanceStore implements GovernanceStore {
  private client: SupabaseClient | null = null;
  private fallback = new InMemoryGovernanceStore();

  private getSupabase(): { client: SupabaseClient; gatewaySecret: string } | null {
    const cfg = getServerConfig();
    if (
      !cfg.supabaseUrl ||
      cfg.supabaseUrl.includes("example.supabase.co") ||
      !cfg.supabasePublishableKey ||
      !cfg.dbGatewaySecret
    ) {
      return null;
    }
    if (!this.client) {
      this.client = createClient(cfg.supabaseUrl, cfg.supabasePublishableKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      });
    }
    return { client: this.client, gatewaySecret: cfg.dbGatewaySecret };
  }

  async listGovernanceData(): Promise<{
    proposals: StoredGovernanceProposalRow[];
    votes: StoredGovernanceVoteRow[];
  }> {
    const sb = this.getSupabase();
    if (!sb) {
      return this.fallback.listGovernanceData();
    }

    const { data, error } = await sb.client.rpc("veyoph_list_governance_data", {
      p_secret: sb.gatewaySecret,
    });

    if (error || !data) {
      return this.fallback.listGovernanceData();
    }

    const payload = data as {
      proposals?: Array<Record<string, unknown>>;
      votes?: Array<Record<string, unknown>>;
    };

    return {
      proposals: (payload.proposals ?? []).map(coerceProposalRow),
      votes: (payload.votes ?? []).map(coerceVoteRow),
    };
  }

  async castVote(input: CastGovernanceVoteRecordInput): Promise<{
    ok: boolean;
    code?: string;
    vote?: StoredGovernanceVoteRow;
  }> {
    const sb = this.getSupabase();
    if (!sb) {
      return this.fallback.castVote(input);
    }

    const { data, error } = await sb.client.rpc("veyoph_cast_governance_vote", {
      p_secret: sb.gatewaySecret,
      p_proposal_id: input.proposalId,
      p_user_id: input.userId,
      p_wallet_address: input.walletAddress.trim(),
      p_option_id: input.optionId,
      p_wallet_balance_wei: input.walletBalanceWei,
      p_staked_balance_wei: input.stakedBalanceWei,
      p_voting_power_wei: input.votingPowerWei,
      p_wallet_balance_tokens: input.walletBalanceTokens,
      p_staked_balance_tokens: input.stakedBalanceTokens,
      p_voting_power_tokens: input.votingPowerTokens,
      p_holder_tier: input.holderTier,
      p_ballot_hash: input.ballotHash.toLowerCase(),
      p_signed_message: input.signedMessage ?? "",
      p_signature: input.signature ?? "",
    });

    if (error || !data) {
      throw new Error(error?.message || "Failed to record governance ballot.");
    }

    const payload = data as {
      ok: boolean;
      code?: string;
      vote?: Record<string, unknown>;
    };

    return {
      ok: Boolean(payload.ok),
      code: payload.code,
      vote: payload.vote ? coerceVoteRow(payload.vote) : undefined,
    };
  }

  async syncVoteBalances(updates: GovernanceBalanceUpdateItem[]): Promise<number> {
    if (updates.length === 0) return 0;
    const sb = this.getSupabase();
    if (!sb) {
      return this.fallback.syncVoteBalances(updates);
    }

    const { data, error } = await sb.client.rpc(
      "veyoph_sync_governance_vote_balances",
      {
        p_secret: sb.gatewaySecret,
        p_updates: updates,
      }
    );

    if (error || !data) {
      return 0;
    }

    const payload = data as { updated?: number };
    return Number(payload.updated ?? 0);
  }

  async createProposal(input: CreateGovernanceProposalRecordInput): Promise<{
    ok: boolean;
    code?: string;
    proposal?: StoredGovernanceProposalRow;
  }> {
    const sb = this.getSupabase();
    if (!sb) {
      return this.fallback.createProposal(input);
    }

    const { data, error } = await sb.client.rpc(
      "veyoph_create_governance_proposal",
      {
        p_secret: sb.gatewaySecret,
        p_slug: input.slug,
        p_title: input.title,
        p_summary: input.summary,
        p_category: input.category,
        p_options: input.options,
        p_quorum_tokens: input.quorumTokens,
        p_min_tokens_to_vote: input.minTokensToVote,
        p_author_wallet: input.authorWallet.trim(),
        p_author_tier: input.authorTier,
        p_duration_hours: input.durationHours,
      }
    );

    if (error || !data) {
      throw new Error(error?.message || "Failed to create governance proposal.");
    }

    const payload = data as {
      ok: boolean;
      code?: string;
      proposal?: Record<string, unknown>;
    };

    return {
      ok: Boolean(payload.ok),
      code: payload.code,
      proposal: payload.proposal ? coerceProposalRow(payload.proposal) : undefined,
    };
  }
}

let customStoreForTesting: GovernanceStore | null = null;
const defaultSupabaseStore = new SupabaseGovernanceStore();
let testMemoryStore = new InMemoryGovernanceStore();

export function getGovernanceStore(): GovernanceStore {
  if (customStoreForTesting) {
    return customStoreForTesting;
  }
  if (process.env.NODE_ENV === "test") {
    return testMemoryStore;
  }
  return defaultSupabaseStore;
}

export function setGovernanceStoreForTesting(store: GovernanceStore | null): void {
  customStoreForTesting = store;
  if (!store) {
    testMemoryStore = new InMemoryGovernanceStore();
  }
}
