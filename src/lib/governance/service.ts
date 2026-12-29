import { createHash } from "node:crypto";
import { z } from "zod";
import { verifySolanaMessageSignature } from "@/lib/crypto/solana-ed25519";
import { getPublicConfig } from "@/lib/env";
import {
  getGovernanceStore,
  type GovernanceBalanceUpdateItem,
  type GovernanceCategory,
  type GovernanceProposalStatus,
  type StoredGovernanceProposalRow,
  type StoredGovernanceVoteRow,
} from "@/lib/governance/store";
import {
  isValidSolanaAddress,
  shortenSolanaAddress,
  SOLANA_MAINNET_CHAIN_ID,
  SOLANA_NETWORK_NAME,
} from "@/lib/solana";
import { resolveLiveTokenConfig } from "@/lib/token";
import {
  DEFAULT_STAKING_CONTRACT_ADDRESS,
  formatTokenAmount,
  getWalletTokenStanding,
  type HolderTierId,
  type WalletTokenStanding,
} from "@/lib/token-utility";

export type { GovernanceCategory };

export const MIN_TOKENS_TO_PROPOSE = 1_000_000;
const SYNC_COOLDOWN_MS = 45_000;
let lastBalanceSyncMs = 0;

export function resetGovernanceBalanceSyncThrottleForTesting(): void {
  lastBalanceSyncMs = 0;
}

export class GovernanceError extends Error {
  public readonly code: string;
  public readonly statusCode: number;

  constructor(code: string, message: string, statusCode = 400) {
    super(message);
    this.name = "GovernanceError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export const CastGovernanceVoteSchema = z.object({
  proposalId: z.string().uuid("Invalid proposal identifier."),
  optionId: z.string().trim().min(1).max(80),
  signedMessage: z.string().max(2400).optional(),
  signature: z
    .string()
    .trim()
    .min(64, "Invalid Ed25519 Solana ballot signature.")
    .max(200)
    .optional(),
});

export const CreateGovernanceProposalSchema = z.object({
  title: z.string().trim().min(8).max(110),
  summary: z.string().trim().min(20).max(600),
  category: z.enum(["Infrastructure", "Tokenomics", "Treasury", "Community"]),
  durationDays: z.number().int().min(2).max(14).default(7),
  quorumTokens: z
    .number()
    .min(1_000_000)
    .max(100_000_000)
    .default(10_000_000),
  options: z
    .array(
      z.object({
        label: z.string().trim().min(2).max(70),
        description: z.string().trim().min(4).max(180),
      })
    )
    .min(2)
    .max(4),
});

export interface GovernanceOptionTally {
  id: string;
  label: string;
  description: string;
  votingPowerTokens: number;
  votingPowerFormatted: string;
  walletVotesTokens: number;
  stakedVotesTokens: number;
  voterCount: number;
  sharePct: number;
  isLeading: boolean;
}

export interface GovernanceVoteReceipt {
  id: string;
  proposalId: string;
  walletAddress: string;
  walletShort: string;
  optionId: string;
  optionLabel: string;
  walletBalanceTokens: number;
  walletBalanceFormatted: string;
  stakedBalanceTokens: number;
  stakedBalanceFormatted: string;
  votingPowerTokens: number;
  votingPowerFormatted: string;
  stakedSharePct: number;
  holderTier: HolderTierId;
  ballotHash: string;
  walletSigned: boolean;
  verifiedAt: string;
}

export interface GovernanceProposalView {
  id: string;
  proposalCode: string;
  slug: string;
  title: string;
  summary: string;
  category: GovernanceCategory;
  status: GovernanceProposalStatus;
  quorumTokens: number;
  quorumFormatted: string;
  quorumProgressPct: number;
  quorumReached: boolean;
  minTokensToVote: number;
  totalVotesTokens: number;
  totalVotesFormatted: string;
  totalWalletVotesTokens: number;
  totalStakedVotesTokens: number;
  stakedShareOfVotesPct: number;
  voterCount: number;
  authorWallet: string;
  authorWalletShort: string;
  authorTier: HolderTierId;
  startsAt: string;
  endsAt: string;
  remainingSeconds: number;
  options: GovernanceOptionTally[];
  recentVotes: GovernanceVoteReceipt[];
  viewerVote: GovernanceVoteReceipt | null;
}

export interface GovernanceOverviewResponse {
  object: "governance_overview";
  chainId: number;
  networkName: string;
  tokenAddress: string;
  stakingContractAddress: string;
  minTokensToPropose: number;
  summary: {
    activeProposals: number;
    totalProposals: number;
    uniqueVoters: number;
    totalVotingPowerCastTokens: number;
    totalVotingPowerCastFormatted: string;
    stakedVotingPowerCastTokens: number;
    stakedSharePct: number;
  };
  viewerStanding: WalletTokenStanding | null;
  canViewerPropose: boolean;
  proposals: GovernanceProposalView[];
  syncedAt: string;
}

export interface GovernanceActor {
  userId: string;
  walletAddress: string;
  isAdmin?: boolean;
}

function slugifyTitle(title: string): string {
  const cleaned = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 42);
  return cleaned || "governance-proposal";
}

export function buildGovernanceBallotMessage(params: {
  proposalCode: string;
  optionId: string;
  optionLabel: string;
  walletAddress: string;
  issuedAt: string;
}): string {
  const liveToken = resolveLiveTokenConfig();
  const unit = liveToken.ticker || "SPL";
  return [
    "Veyoph Governance Ballot",
    "Network: Solana Mainnet",
    `Proposal: ${params.proposalCode}`,
    `Choice: ${params.optionLabel} (${params.optionId})`,
    `Voter: ${params.walletAddress.trim()}`,
    `Weight Rule: 100% Liquid Wallet + 100% Staked ${unit}`,
    `Issued At: ${params.issuedAt}`,
  ].join("\n");
}

function computeBallotCommitmentHash(params: {
  proposalId: string;
  walletAddress: string;
  optionId: string;
  votingPowerWei: string;
  signatureOrProof: string;
}): string {
  const digest = createHash("sha256")
    .update(
      [
        "veyoph-ballot-v1",
        params.proposalId.toLowerCase(),
        params.walletAddress.trim(),
        params.optionId,
        params.votingPowerWei,
        params.signatureOrProof,
      ].join("|")
    )
    .digest("hex");
  return `0x${digest}`;
}

export async function syncActiveProposalVoterBalances(options?: {
  force?: boolean;
}): Promise<number> {
  const now = Date.now();
  if (!options?.force && now - lastBalanceSyncMs < SYNC_COOLDOWN_MS) {
    return 0;
  }
  lastBalanceSyncMs = now;

  const store = getGovernanceStore();
  const { proposals, votes } = await store.listGovernanceData();
  const activeIds = new Set(
    proposals
      .filter((p) => p.status === "active" && new Date(p.ends_at).getTime() > now)
      .map((p) => p.id)
  );

  if (activeIds.size === 0) return 0;

  const activeVotes = votes.filter((v) => activeIds.has(v.proposal_id));
  if (activeVotes.length === 0) return 0;

  const uniqueWallets = Array.from(
    new Set(activeVotes.map((v) => v.wallet_address.trim()))
  ).slice(0, 60);

  const standingsByWallet = new Map<string, WalletTokenStanding>();
  const batchSize = 8;

  for (let i = 0; i < uniqueWallets.length; i += batchSize) {
    const chunk = uniqueWallets.slice(i, i + batchSize);
    const results = await Promise.all(
      chunk.map(async (wallet) => {
        try {
          const st = await getWalletTokenStanding(wallet, {
            bypassCache: Boolean(options?.force),
          });
          return [wallet, st] as const;
        } catch {
          return null;
        }
      })
    );
    for (const item of results) {
      if (item && item[1].source !== "fallback") {
        standingsByWallet.set(item[0], item[1]);
      } else if (item && process.env.NODE_ENV === "test") {
        standingsByWallet.set(item[0], item[1]);
      }
    }
  }

  const updates: GovernanceBalanceUpdateItem[] = [];
  for (const vote of activeVotes) {
    const fresh = standingsByWallet.get(vote.wallet_address.trim());
    if (!fresh) continue;

    if (
      fresh.balanceWei !== vote.voting_power_wei ||
      fresh.walletBalanceWei !== vote.wallet_balance_wei ||
      fresh.stakedBalanceWei !== vote.staked_balance_wei
    ) {
      updates.push({
        vote_id: vote.id,
        wallet_balance_wei: fresh.walletBalanceWei,
        staked_balance_wei: fresh.stakedBalanceWei,
        voting_power_wei: fresh.balanceWei,
        wallet_balance_tokens: fresh.walletBalanceTokens,
        staked_balance_tokens: fresh.stakedBalanceTokens,
        voting_power_tokens: fresh.balanceTokens,
        holder_tier: fresh.tier.id,
      });
    }
  }

  if (updates.length === 0) return 0;
  return store.syncVoteBalances(updates);
}

function buildProposalView(
  proposal: StoredGovernanceProposalRow,
  proposalVotes: StoredGovernanceVoteRow[],
  viewerWallet: string | null,
  nowMs: number
): GovernanceProposalView {
  const optionLabelMap = new Map(
    proposal.options.map((o) => [o.id, o.label] as const)
  );

  let totalVotesTokens = 0;
  let totalWalletVotesTokens = 0;
  let totalStakedVotesTokens = 0;

  for (const v of proposalVotes) {
    totalVotesTokens += v.voting_power_tokens;
    totalWalletVotesTokens += v.wallet_balance_tokens;
    totalStakedVotesTokens += v.staked_balance_tokens;
  }

  const rawTallies = proposal.options.map((opt) => {
    const matching = proposalVotes.filter((v) => v.option_id === opt.id);
    const votingPowerTokens = matching.reduce(
      (acc, v) => acc + v.voting_power_tokens,
      0
    );
    const walletVotesTokens = matching.reduce(
      (acc, v) => acc + v.wallet_balance_tokens,
      0
    );
    const stakedVotesTokens = matching.reduce(
      (acc, v) => acc + v.staked_balance_tokens,
      0
    );
    const sharePct =
      totalVotesTokens > 0
        ? Math.round((votingPowerTokens / totalVotesTokens) * 1000) / 10
        : 0;

    return {
      id: opt.id,
      label: opt.label,
      description: opt.description,
      votingPowerTokens,
      votingPowerFormatted: formatTokenAmount(votingPowerTokens),
      walletVotesTokens,
      stakedVotesTokens,
      voterCount: matching.length,
      sharePct,
      isLeading: false,
    };
  });

  const maxPower = Math.max(0, ...rawTallies.map((t) => t.votingPowerTokens));
  const options: GovernanceOptionTally[] = rawTallies.map((t) => ({
    ...t,
    isLeading: maxPower > 0 && t.votingPowerTokens === maxPower,
  }));

  const mapReceipt = (v: StoredGovernanceVoteRow): GovernanceVoteReceipt => {
    const stakedSharePct =
      v.voting_power_tokens > 0
        ? Math.round((v.staked_balance_tokens / v.voting_power_tokens) * 100)
        : 0;
    return {
      id: v.id,
      proposalId: v.proposal_id,
      walletAddress: v.wallet_address,
      walletShort: shortenSolanaAddress(v.wallet_address),
      optionId: v.option_id,
      optionLabel: optionLabelMap.get(v.option_id) || v.option_id,
      walletBalanceTokens: v.wallet_balance_tokens,
      walletBalanceFormatted: formatTokenAmount(v.wallet_balance_tokens),
      stakedBalanceTokens: v.staked_balance_tokens,
      stakedBalanceFormatted: formatTokenAmount(v.staked_balance_tokens),
      votingPowerTokens: v.voting_power_tokens,
      votingPowerFormatted: formatTokenAmount(v.voting_power_tokens),
      stakedSharePct,
      holderTier: v.holder_tier,
      ballotHash: v.ballot_hash,
      walletSigned: v.wallet_signed,
      verifiedAt: v.verified_at,
    };
  };

  const sortedVotes = [...proposalVotes].sort(
    (a, b) => b.voting_power_tokens - a.voting_power_tokens
  );
  const recentVotes = sortedVotes.slice(0, 12).map(mapReceipt);
  const viewerRaw = viewerWallet
    ? proposalVotes.find((v) => v.wallet_address === viewerWallet)
    : undefined;

  const quorumProgressPct =
    proposal.quorum_tokens > 0
      ? Math.min(100, Math.round((totalVotesTokens / proposal.quorum_tokens) * 1000) / 10)
      : 100;
  const endsMs = new Date(proposal.ends_at).getTime();
  const remainingSeconds = Math.max(0, Math.floor((endsMs - nowMs) / 1000));
  const stakedShareOfVotesPct =
    totalVotesTokens > 0
      ? Math.round((totalStakedVotesTokens / totalVotesTokens) * 100)
      : 0;

  return {
    id: proposal.id,
    proposalCode: proposal.proposal_code,
    slug: proposal.slug,
    title: proposal.title,
    summary: proposal.summary,
    category: proposal.category,
    status: proposal.status,
    quorumTokens: proposal.quorum_tokens,
    quorumFormatted: formatTokenAmount(proposal.quorum_tokens),
    quorumProgressPct,
    quorumReached: totalVotesTokens >= proposal.quorum_tokens,
    minTokensToVote: proposal.min_tokens_to_vote,
    totalVotesTokens,
    totalVotesFormatted: formatTokenAmount(totalVotesTokens),
    totalWalletVotesTokens,
    totalStakedVotesTokens,
    stakedShareOfVotesPct,
    voterCount: proposalVotes.filter((v) => v.voting_power_tokens > 0).length,
    authorWallet: proposal.author_wallet,
    authorWalletShort: shortenSolanaAddress(proposal.author_wallet),
    authorTier: proposal.author_tier,
    startsAt: proposal.starts_at,
    endsAt: proposal.ends_at,
    remainingSeconds,
    options,
    recentVotes,
    viewerVote: viewerRaw ? mapReceipt(viewerRaw) : null,
  };
}

export async function getGovernanceOverview(options?: {
  viewerWallet?: string | null;
  isAdmin?: boolean;
  syncBalances?: boolean;
}): Promise<GovernanceOverviewResponse> {
  if (options?.syncBalances !== false) {
    await syncActiveProposalVoterBalances().catch(() => 0);
  }

  const store = getGovernanceStore();
  const { proposals, votes } = await store.listGovernanceData();
  const liveToken = resolveLiveTokenConfig();
  const pubCfg = getPublicConfig();

  const cleanViewer =
    options?.viewerWallet && isValidSolanaAddress(options.viewerWallet)
      ? options.viewerWallet.trim()
      : null;

  const viewerStanding = cleanViewer
    ? await getWalletTokenStanding(cleanViewer)
    : null;

  const nowMs = Date.now();
  const votesByProposal = new Map<string, StoredGovernanceVoteRow[]>();
  for (const v of votes) {
    const list = votesByProposal.get(v.proposal_id) ?? [];
    list.push(v);
    votesByProposal.set(v.proposal_id, list);
  }

  const proposalViews = proposals.map((p) =>
    buildProposalView(p, votesByProposal.get(p.id) ?? [], cleanViewer, nowMs)
  );

  const nonZeroVotes = votes.filter((v) => v.voting_power_tokens > 0);
  const uniqueVoterSet = new Set(nonZeroVotes.map((v) => v.wallet_address));
  const totalVotingPowerCastTokens = nonZeroVotes.reduce(
    (acc, v) => acc + v.voting_power_tokens,
    0
  );
  const stakedVotingPowerCastTokens = nonZeroVotes.reduce(
    (acc, v) => acc + v.staked_balance_tokens,
    0
  );
  const stakedSharePct =
    totalVotingPowerCastTokens > 0
      ? Math.round((stakedVotingPowerCastTokens / totalVotingPowerCastTokens) * 100)
      : 0;

  const canViewerPropose = Boolean(
    options?.isAdmin ||
      (viewerStanding && viewerStanding.balanceTokens >= MIN_TOKENS_TO_PROPOSE)
  );

  return {
    object: "governance_overview",
    chainId: SOLANA_MAINNET_CHAIN_ID,
    networkName: SOLANA_NETWORK_NAME,
    tokenAddress: liveToken.ca,
    stakingContractAddress:
      pubCfg.stakingContract || DEFAULT_STAKING_CONTRACT_ADDRESS,
    minTokensToPropose: MIN_TOKENS_TO_PROPOSE,
    summary: {
      activeProposals: proposalViews.filter((p) => p.status === "active").length,
      totalProposals: proposalViews.length,
      uniqueVoters: uniqueVoterSet.size,
      totalVotingPowerCastTokens,
      totalVotingPowerCastFormatted: formatTokenAmount(totalVotingPowerCastTokens),
      stakedVotingPowerCastTokens,
      stakedSharePct,
    },
    viewerStanding,
    canViewerPropose,
    proposals: proposalViews,
    syncedAt: new Date(nowMs).toISOString(),
  };
}

export async function castGovernanceVote(
  actor: GovernanceActor,
  rawBody: unknown
): Promise<{
  vote: GovernanceVoteReceipt;
  standing: WalletTokenStanding;
  overview: GovernanceOverviewResponse;
}> {
  const parsed = CastGovernanceVoteSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new GovernanceError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message || "Invalid governance vote payload.",
      400
    );
  }

  const { proposalId, optionId, signedMessage, signature } = parsed.data;
  const cleanWallet = actor.walletAddress.trim();
  const liveToken = resolveLiveTokenConfig();
  const unit = liveToken.ticker || "SPL";

  const store = getGovernanceStore();
  const { proposals } = await store.listGovernanceData();
  const proposal = proposals.find((p) => p.id === proposalId);

  if (!proposal) {
    throw new GovernanceError(
      "PROPOSAL_NOT_FOUND",
      "Governance proposal does not exist.",
      404
    );
  }

  if (proposal.status !== "active" || new Date(proposal.ends_at).getTime() <= Date.now()) {
    throw new GovernanceError(
      "PROPOSAL_CLOSED",
      "Voting window for this proposal has already closed.",
      400
    );
  }

  const chosenOption = proposal.options.find((o) => o.id === optionId);
  if (!chosenOption) {
    throw new GovernanceError(
      "INVALID_OPTION",
      "Selected option does not belong to this proposal.",
      400
    );
  }

  if (signature) {
    if (!signedMessage) {
      throw new GovernanceError(
        "MISSING_SIGNED_MESSAGE",
        "Signed ballot message text is required when providing a wallet signature.",
        400
      );
    }

    if (
      !signedMessage.includes(`Proposal: ${proposal.proposal_code}`) ||
      !signedMessage.includes(`(${optionId})`) ||
      !signedMessage.includes(`Voter: ${cleanWallet}`)
    ) {
      throw new GovernanceError(
        "BALLOT_MESSAGE_MISMATCH",
        "Signed ballot payload does not match the selected proposal, option, or wallet.",
        400
      );
    }

    const sigValid = verifySolanaMessageSignature({
      address: cleanWallet,
      message: signedMessage,
      signature,
    });

    if (!sigValid) {
      throw new GovernanceError(
        "INVALID_BALLOT_SIGNATURE",
        "Cryptographic Ed25519 Solana ballot signature verification failed.",
        401
      );
    }
  }

  const standing = await getWalletTokenStanding(cleanWallet, {
    bypassCache: true,
  });

  if (standing.balanceTokens < proposal.min_tokens_to_vote) {
    throw new GovernanceError(
      "INSUFFICIENT_BALANCE",
      `At least ${formatTokenAmount(proposal.min_tokens_to_vote)} ${unit} on Solana Mainnet is required to vote.`,
      403
    );
  }

  const ballotHash = computeBallotCommitmentHash({
    proposalId: proposal.id,
    walletAddress: cleanWallet,
    optionId,
    votingPowerWei: standing.balanceWei,
    signatureOrProof: signature || `siws:${actor.userId}`,
  });

  const castResult = await store.castVote({
    proposalId: proposal.id,
    userId: actor.userId,
    walletAddress: cleanWallet,
    optionId,
    walletBalanceWei: standing.walletBalanceWei,
    stakedBalanceWei: standing.stakedBalanceWei,
    votingPowerWei: standing.balanceWei,
    walletBalanceTokens: standing.walletBalanceTokens,
    stakedBalanceTokens: standing.stakedBalanceTokens,
    votingPowerTokens: standing.balanceTokens,
    holderTier: standing.tier.id,
    ballotHash,
    signedMessage: signedMessage ?? null,
    signature: signature ?? null,
  });

  if (!castResult.ok || !castResult.vote) {
    throw new GovernanceError(
      castResult.code || "VOTE_REJECTED",
      `Vote could not be recorded (${castResult.code || "UNKNOWN"}).`,
      400
    );
  }

  await syncActiveProposalVoterBalances({ force: true }).catch(() => 0);

  const overview = await getGovernanceOverview({
    viewerWallet: cleanWallet,
    isAdmin: actor.isAdmin,
    syncBalances: false,
  });

  const updatedProp = overview.proposals.find((p) => p.id === proposal.id);
  const receipt = updatedProp?.viewerVote ?? {
    id: castResult.vote.id,
    proposalId: proposal.id,
    walletAddress: cleanWallet,
    walletShort: shortenSolanaAddress(cleanWallet),
    optionId,
    optionLabel: chosenOption.label,
    walletBalanceTokens: standing.walletBalanceTokens,
    walletBalanceFormatted: standing.walletBalanceFormatted,
    stakedBalanceTokens: standing.stakedBalanceTokens,
    stakedBalanceFormatted: standing.stakedBalanceFormatted,
    votingPowerTokens: standing.balanceTokens,
    votingPowerFormatted: standing.balanceFormatted,
    stakedSharePct:
      standing.balanceTokens > 0
        ? Math.round((standing.stakedBalanceTokens / standing.balanceTokens) * 100)
        : 0,
    holderTier: standing.tier.id,
    ballotHash,
    walletSigned: Boolean(signature),
    verifiedAt: castResult.vote.verified_at,
  };

  return {
    vote: receipt,
    standing,
    overview,
  };
}

export async function createGovernanceProposal(
  actor: GovernanceActor,
  rawBody: unknown
): Promise<{
  proposal: GovernanceProposalView;
  overview: GovernanceOverviewResponse;
}> {
  const parsed = CreateGovernanceProposalSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new GovernanceError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message || "Invalid proposal parameters.",
      400
    );
  }

  const cleanWallet = actor.walletAddress.trim();
  const liveToken = resolveLiveTokenConfig();
  const unit = liveToken.ticker || "SPL";
  const standing = await getWalletTokenStanding(cleanWallet, {
    bypassCache: true,
  });

  if (!actor.isAdmin && standing.balanceTokens < MIN_TOKENS_TO_PROPOSE) {
    throw new GovernanceError(
      "INSUFFICIENT_PROPOSAL_STANDING",
      `Creating a new proposal requires at least ${formatTokenAmount(MIN_TOKENS_TO_PROPOSE)} ${unit} on Solana Mainnet.`,
      403
    );
  }

  const seenLabels = new Set<string>();
  const normalizedOptions = parsed.data.options.map((opt, idx) => {
    const keyLower = opt.label.toLowerCase();
    if (seenLabels.has(keyLower)) {
      throw new GovernanceError(
        "DUPLICATE_OPTION",
        "Each ballot option must have a distinct label.",
        400
      );
    }
    seenLabels.add(keyLower);
    const cleanId =
      opt.label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 28) || `opt_${idx + 1}`;
    return {
      id: `${cleanId}_${idx + 1}`,
      label: opt.label,
      description: opt.description,
    };
  });

  const store = getGovernanceStore();
  const created = await store.createProposal({
    slug: slugifyTitle(parsed.data.title),
    title: parsed.data.title,
    summary: parsed.data.summary,
    category: parsed.data.category,
    options: normalizedOptions,
    quorumTokens: parsed.data.quorumTokens,
    minTokensToVote: 1,
    authorWallet: cleanWallet,
    authorTier: standing.tier.id,
    durationHours: parsed.data.durationDays * 24,
  });

  if (!created.ok || !created.proposal) {
    throw new GovernanceError(
      created.code || "PROPOSAL_CREATE_FAILED",
      "Unable to publish governance proposal.",
      400
    );
  }

  const overview = await getGovernanceOverview({
    viewerWallet: cleanWallet,
    isAdmin: actor.isAdmin,
    syncBalances: false,
  });

  const view = overview.proposals.find((p) => p.id === created.proposal!.id);
  if (!view) {
    throw new GovernanceError(
      "PROPOSAL_LOAD_FAILED",
      "Proposal created but failed to hydrate overview.",
      500
    );
  }

  return {
    proposal: view,
    overview,
  };
}
