"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Coins,
  KeyRound,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Vote,
  X,
} from "lucide-react";
import {
  useAuthSession,
  useSolanaWallet,
} from "@/components/providers/app-providers";
import { useUiMode } from "@/components/providers/ui-mode-provider";
import type {
  GovernanceCategory,
  GovernanceOverviewResponse,
  GovernanceProposalView,
} from "@/lib/governance/service";
import { isValidSolanaAddress, solscanAccountUrl } from "@/lib/solana";
import { resolveLiveTokenConfig } from "@/lib/token";
import { formatTokenAmount, type WalletTokenStanding } from "@/lib/token-utility";

function buildClientBallotMessage(params: {
  proposalCode: string;
  optionId: string;
  optionLabel: string;
  walletAddress: string;
  issuedAt: string;
  tokenUnit: string;
}): string {
  return [
    "Veyoph Governance Ballot",
    "Network: Solana Mainnet",
    `Proposal: ${params.proposalCode}`,
    `Choice: ${params.optionLabel} (${params.optionId})`,
    `Voter: ${params.walletAddress.trim()}`,
    `Weight Rule: 100% Liquid Wallet + 100% Staked ${params.tokenUnit}`,
    `Issued At: ${params.issuedAt}`,
  ].join("\n");
}

function formatRemainingWindow(seconds: number, status: string): string {
  if (status === "executed") return "Executed & Live";
  if (status !== "active" || seconds <= 0) return "Closed";
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d}d ${h}h left`;
  if (h > 0) return `${h}h ${m}m left`;
  return `${Math.max(1, m)}m left`;
}

export function GovernanceTerminal({
  initialOverview,
  compact = false,
}: {
  initialOverview: GovernanceOverviewResponse;
  compact?: boolean;
}) {
  const { isLite } = useUiMode();
  const auth = useAuthSession();
  const wallet = useSolanaWallet();
  const liveToken = resolveLiveTokenConfig();
  const tokenUnit = liveToken.ticker || "SPL";

  const [overview, setOverview] =
    useState<GovernanceOverviewResponse>(initialOverview);
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>(
    () => {
      const init: Record<string, string> = {};
      for (const p of initialOverview.proposals) {
        if (p.viewerVote) {
          init[p.id] = p.viewerVote.optionId;
        }
      }
      return init;
    }
  );
  const [expandedLedgers, setExpandedLedgers] = useState<Record<string, boolean>>(
    {}
  );
  const [submittingProposalId, setSubmittingProposalId] = useState<string | null>(
    null
  );
  const [syncingBalances, setSyncingBalances] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<{
    tone: "ok" | "err";
    text: string;
  } | null>(null);

  /* Optional public wallet lookup for non-connected visitors */
  const [lookupInput, setLookupInput] = useState("");
  const [lookupStanding, setLookupStanding] =
    useState<WalletTokenStanding | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [showLookupBar, setShowLookupBar] = useState(false);

  /* Create Proposal Modal State */
  const [proposeOpen, setProposeOpen] = useState(false);
  const [propTitle, setPropTitle] = useState("");
  const [propSummary, setPropSummary] = useState("");
  const [propCategory, setPropCategory] =
    useState<GovernanceCategory>("Infrastructure");
  const [propDurationDays, setPropDurationDays] = useState(7);
  const [propOptions, setPropOptions] = useState([
    { label: "", description: "" },
    { label: "", description: "" },
  ]);
  const [creatingProposal, setCreatingProposal] = useState(false);

  const activeStanding =
    auth.tokenStanding ?? overview.viewerStanding ?? lookupStanding;

  const canCreateProposal = useMemo(() => {
    if (!auth.authenticated) return false;
    if (auth.isAdmin) return true;
    const tokens =
      auth.tokenStanding?.balanceTokens ??
      overview.viewerStanding?.balanceTokens ??
      0;
    return tokens >= overview.minTokensToPropose;
  }, [
    auth.authenticated,
    auth.isAdmin,
    auth.tokenStanding?.balanceTokens,
    overview.minTokensToPropose,
    overview.viewerStanding?.balanceTokens,
  ]);

  const refreshOverview = useCallback(
    async (forceSync = false) => {
      if (forceSync) setSyncingBalances(true);
      try {
        const walletParam =
          auth.walletAddress || wallet.address
            ? `wallet=${encodeURIComponent(auth.walletAddress || wallet.address || "")}`
            : "";
        const syncParam = forceSync ? "sync=1" : "";
        const qs = [walletParam, syncParam].filter(Boolean).join("&");
        const res = await fetch(`/api/governance${qs ? `?${qs}` : ""}`, {
          method: "GET",
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as GovernanceOverviewResponse;
        setOverview(data);
        setSelectedOptions((prev) => {
          const next = { ...prev };
          for (const p of data.proposals) {
            if (p.viewerVote && !next[p.id]) {
              next[p.id] = p.viewerVote.optionId;
            }
          }
          return next;
        });
      } finally {
        if (forceSync) setSyncingBalances(false);
      }
    },
    [wallet.address, auth.walletAddress]
  );

  useEffect(() => {
    if (auth.authenticated || wallet.address) {
      void refreshOverview(false);
    }
  }, [auth.authenticated, wallet.address, refreshOverview]);

  const handleWalletLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = lookupInput.trim();
    if (!isValidSolanaAddress(clean)) {
      setBannerMessage({
        tone: "err",
        text: "Enter a valid Base58 Solana wallet address to check voting power.",
      });
      return;
    }
    setLookupLoading(true);
    setBannerMessage(null);
    try {
      const res = await fetch(
        `/api/governance?wallet=${encodeURIComponent(clean)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const data = (await res.json()) as GovernanceOverviewResponse;
        setOverview(data);
        if (data.viewerStanding) {
          setLookupStanding(data.viewerStanding);
        }
      }
    } finally {
      setLookupLoading(false);
    }
  };

  const handleCastVote = async (proposal: GovernanceProposalView) => {
    setBannerMessage(null);

    if (!wallet.isConnected) {
      wallet.openConnectModal();
      return;
    }
    if (!auth.authenticated || !auth.csrfToken || !auth.walletAddress) {
      await auth.signIn();
      return;
    }

    const chosenOptionId =
      selectedOptions[proposal.id] ?? proposal.viewerVote?.optionId;
    if (!chosenOptionId) {
      setBannerMessage({
        tone: "err",
        text: `Select an option on ${proposal.proposalCode} before signing your ballot.`,
      });
      return;
    }

    const chosenOpt = proposal.options.find((o) => o.id === chosenOptionId);
    if (!chosenOpt) return;

    setSubmittingProposalId(proposal.id);
    try {
      const issuedAt = new Date().toISOString();
      const ballotMessage = buildClientBallotMessage({
        proposalCode: proposal.proposalCode,
        optionId: chosenOpt.id,
        optionLabel: chosenOpt.label,
        walletAddress: auth.walletAddress,
        issuedAt,
        tokenUnit,
      });

      const signature = await wallet.signMessageUtf8(ballotMessage);

      const res = await fetch("/api/governance/vote", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-veyoph-csrf": auth.csrfToken,
        },
        body: JSON.stringify({
          proposalId: proposal.id,
          optionId: chosenOpt.id,
          signedMessage: ballotMessage,
          signature,
        }),
      });

      const payload = (await res.json()) as {
        ok?: boolean;
        error?: { message?: string };
        vote?: { votingPowerFormatted: string; optionLabel: string };
        overview?: GovernanceOverviewResponse;
      };

      if (!res.ok || !payload.ok) {
        setBannerMessage({
          tone: "err",
          text:
            payload.error?.message ||
            `Could not record your vote. Verify your ${tokenUnit} balance on Solana Mainnet.`,
        });
        return;
      }

      if (payload.overview) {
        setOverview(payload.overview);
      } else {
        await refreshOverview(false);
      }
      await auth.refreshTokenStanding();

      setBannerMessage({
        tone: "ok",
        text: `Verified ballot recorded on ${proposal.proposalCode}: ${payload.vote?.votingPowerFormatted ?? ""} ${tokenUnit} (Wallet + Staked) for "${chosenOpt.label}".`,
      });
    } catch (err) {
      const msg =
        err instanceof Error && err.message.toLowerCase().includes("reject")
          ? "Ballot signature was cancelled in your wallet."
          : "Unable to sign or submit ballot. Please try again.";
      setBannerMessage({ tone: "err", text: msg });
    } finally {
      setSubmittingProposalId(null);
    }
  };

  const handleCreateProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.authenticated || !auth.csrfToken) return;

    const validOptions = propOptions.filter(
      (o) => o.label.trim().length >= 2 && o.description.trim().length >= 4
    );
    if (validOptions.length < 2) {
      setBannerMessage({
        tone: "err",
        text: "Provide at least 2 ballot options with short descriptions.",
      });
      return;
    }

    setCreatingProposal(true);
    setBannerMessage(null);
    try {
      const res = await fetch("/api/governance", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-veyoph-csrf": auth.csrfToken,
        },
        body: JSON.stringify({
          title: propTitle.trim(),
          summary: propSummary.trim(),
          category: propCategory,
          durationDays: propDurationDays,
          quorumTokens: 10_000_000,
          options: validOptions,
        }),
      });

      const payload = (await res.json()) as {
        ok?: boolean;
        error?: { message?: string };
        proposal?: GovernanceProposalView;
        overview?: GovernanceOverviewResponse;
      };

      if (!res.ok || !payload.ok) {
        setBannerMessage({
          tone: "err",
          text:
            payload.error?.message ||
            `Failed to publish proposal. Ensure at least 1,000,000 ${tokenUnit} standing.`,
        });
        return;
      }

      if (payload.overview) {
        setOverview(payload.overview);
      } else {
        await refreshOverview(false);
      }

      setProposeOpen(false);
      setPropTitle("");
      setPropSummary("");
      setPropOptions([
        { label: "", description: "" },
        { label: "", description: "" },
      ]);
      setBannerMessage({
        tone: "ok",
        text: `Published ${payload.proposal?.proposalCode ?? "new proposal"} live on Solana governance.`,
      });
    } finally {
      setCreatingProposal(false);
    }
  };

  const visibleProposals = compact
    ? overview.proposals.slice(0, 2)
    : overview.proposals;

  const radiusCard = isLite ? "rounded-2xl" : "rounded-[2px]";
  const radiusBtn = isLite ? "rounded-xl" : "rounded-[2px]";

  return (
    <div className={compact ? "mt-6" : "mt-10"}>
      {/* 1. Live Voting Power & Staking Verification Card */}
      <div
        className={`${radiusCard} border ${
          isLite
            ? "border-[#213E2E] bg-[#0A130E] p-6 sm:p-8"
            : "border-[#16834B] bg-[#08110C] p-6"
        }`}
      >
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div>
            <div className="inline-flex items-center gap-2 font-mono text-[11px] tracking-[0.16em] text-[#51B67C]">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>1 {tokenUnit} = 1 Vote · Liquid Wallet + Staked Vault</span>
            </div>

            {activeStanding ? (
              <div className="mt-3">
                <div className="flex flex-wrap items-baseline gap-3">
                  <span className="font-display text-3xl font-semibold text-[#E5E9E4] tabular-nums sm:text-4xl">
                    {activeStanding.balanceFormatted} {tokenUnit}
                  </span>
                  <span
                    className={`${
                      isLite ? "rounded-full" : "rounded-[2px]"
                    } border border-[#16834B] bg-[#0C442C]/70 px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#51B67C]`}
                  >
                    {activeStanding.tier.shortLabel}
                  </span>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 font-mono text-xs text-[#8F9D93]">
                  <span>
                    Wallet:{" "}
                    <strong className="text-[#E5E9E4] tabular-nums">
                      {activeStanding.walletBalanceFormatted} {tokenUnit}
                    </strong>
                  </span>
                  <span className="text-[#26382D]">|</span>
                  <span>
                    Staked:{" "}
                    <strong className="text-[#51B67C] tabular-nums">
                      {activeStanding.stakedBalanceFormatted} {tokenUnit}
                    </strong>{" "}
                    (100% counted)
                  </span>
                </div>
              </div>
            ) : (
              <div className="mt-2">
                <h3 className="font-display text-xl font-semibold text-[#E5E9E4] sm:text-2xl">
                  Gasless Ed25519 Holder Voting
                </h3>
                <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[#8F9D93]">
                  Connect Phantom, Solflare, or Backpack on Solana Mainnet to
                  sign ballots with zero gas fees. Both liquid wallet SPL
                  balances and tokens staked inside the{" "}
                  <Link href="/stake" className="text-[#51B67C] hover:underline">
                    Veyoph Staking Vault
                  </Link>{" "}
                  count 100% toward your voting weight.
                </p>
              </div>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            {!wallet.isConnected ? (
              <button
                type="button"
                onClick={() => wallet.openConnectModal()}
                className={`${radiusBtn} inline-flex items-center gap-2 bg-[#51B67C] px-5 py-3 text-xs font-semibold uppercase tracking-wider text-[#060907] transition-colors hover:bg-[#62C58C]`}
              >
                Connect Wallet
              </button>
            ) : !auth.authenticated ? (
              <button
                type="button"
                onClick={() => void auth.signIn()}
                disabled={auth.isSigningIn}
                className={`${radiusBtn} inline-flex items-center gap-2 bg-[#51B67C] px-5 py-3 text-xs font-semibold uppercase tracking-wider text-[#060907] transition-colors hover:bg-[#62C58C] disabled:opacity-60`}
              >
                <KeyRound className="h-3.5 w-3.5" />
                {auth.isSigningIn ? "Verifying..." : "Sign In (Gasless SIWS)"}
              </button>
            ) : canCreateProposal && !compact ? (
              <button
                type="button"
                onClick={() => setProposeOpen(true)}
                className={`${radiusBtn} inline-flex items-center gap-2 bg-[#51B67C] px-4 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#060907] transition-colors hover:bg-[#62C58C]`}
              >
                <Plus className="h-3.5 w-3.5" />
                New Proposal
              </button>
            ) : null}

            {!compact && (
              <button
                type="button"
                onClick={() => setShowLookupBar((v) => !v)}
                className={`${radiusBtn} inline-flex items-center gap-1.5 border border-[#26382D] bg-[#060907] px-3.5 py-2.5 font-mono text-xs text-[#9AA89E] transition-colors hover:border-[#51B67C] hover:text-[#E5E9E4]`}
              >
                <Search className="h-3.5 w-3.5 text-[#51B67C]" />
                Check Any Wallet
              </button>
            )}

            <button
              type="button"
              onClick={() => void refreshOverview(true)}
              disabled={syncingBalances}
              title={`Re-verify live Wallet + Staked ${tokenUnit} balances on Solana Mainnet`}
              className={`${radiusBtn} inline-flex items-center gap-1.5 border border-[#26382D] bg-[#060907] px-3.5 py-2.5 font-mono text-xs text-[#9AA89E] transition-colors hover:border-[#51B67C] hover:text-[#E5E9E4] disabled:opacity-60`}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-[#51B67C] ${
                  syncingBalances ? "animate-spin" : ""
                }`}
              />
              {syncingBalances ? "Syncing RPC..." : "Sync Balances"}
            </button>
          </div>
        </div>

        {/* Optional Public Wallet Standing Inspector */}
        {showLookupBar && !compact && (
          <form
            onSubmit={(e) => void handleWalletLookup(e)}
            className="mt-5 flex flex-col gap-2.5 border-t border-[#1D3326] pt-4 sm:flex-row"
          >
            <input
              type="text"
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
              placeholder="Paste any Base58 Solana wallet address to inspect Wallet + Staked voting power..."
              className={`${radiusBtn} flex-1 border border-[#26382D] bg-[#060907] px-3.5 py-2.5 font-mono text-xs text-[#E5E9E4] placeholder-[#65736A] focus:border-[#51B67C] focus:outline-none`}
            />
            <button
              type="submit"
              disabled={lookupLoading}
              className={`${radiusBtn} bg-[#16834B] px-5 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#E5E9E4] hover:bg-[#51B67C] hover:text-[#060907] disabled:opacity-60`}
            >
              {lookupLoading ? "Checking..." : "Verify Weight"}
            </button>
          </form>
        )}
      </div>

      {/* 2. Pro Telemetry Strip (Full Page Mode) */}
      {!compact && !isLite && (
        <div className="mt-5 grid grid-cols-2 gap-3 rounded-[2px] border border-[#26382D] bg-[#0C120E] p-4 sm:grid-cols-4">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-wider text-[#65736A]">
              Active Proposals
            </div>
            <div className="mt-1 font-mono text-lg font-semibold text-[#51B67C] tabular-nums">
              {overview.summary.activeProposals}{" "}
              <span className="text-xs font-normal text-[#8F9D93]">
                / {overview.summary.totalProposals} total
              </span>
            </div>
          </div>
          <div>
            <div className="font-mono text-[10px] uppercase tracking-wider text-[#65736A]">
              Verified Votes Cast
            </div>
            <div className="mt-1 font-mono text-lg font-semibold text-[#E5E9E4] tabular-nums">
              {overview.summary.totalVotingPowerCastFormatted} {tokenUnit}
            </div>
          </div>
          <div>
            <div className="font-mono text-[10px] uppercase tracking-wider text-[#65736A]">
              Staked Share of Votes
            </div>
            <div className="mt-1 font-mono text-lg font-semibold text-[#51B67C] tabular-nums">
              {overview.summary.stakedSharePct}%{" "}
              <span className="text-xs font-normal text-[#8F9D93]">
                ({overview.summary.uniqueVoters} wallets)
              </span>
            </div>
          </div>
          <div>
            <div className="font-mono text-[10px] uppercase tracking-wider text-[#65736A]">
              Proposal Threshold
            </div>
            <div className="mt-1 font-mono text-sm font-semibold text-[#E5E9E4] tabular-nums">
              {formatTokenAmount(overview.minTokensToPropose)}+ {tokenUnit}
            </div>
          </div>
        </div>
      )}

      {/* Status / Receipt Banner */}
      {bannerMessage && (
        <div
          className={`mt-5 flex items-start justify-between gap-3 ${radiusBtn} border px-4 py-3 text-xs ${
            bannerMessage.tone === "ok"
              ? "border-[#16834B] bg-[#0B1C13] text-[#B7E4C9]"
              : "border-[#CB6363]/60 bg-[#1A0E0E] text-[#F2B8B8]"
          }`}
        >
          <div className="flex items-center gap-2">
            {bannerMessage.tone === "ok" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#51B67C]" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#CB6363]" />
            )}
            <span>{bannerMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBannerMessage(null)}
            className="text-[#8F9D93] hover:text-[#E5E9E4]"
            aria-label="Dismiss notification"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 3. Proposals List */}
      <div className="mt-6 space-y-6">
        {visibleProposals.map((proposal) => {
          const pickedOptionId =
            selectedOptions[proposal.id] ?? proposal.viewerVote?.optionId ?? "";
          const isSubmitting = submittingProposalId === proposal.id;
          const isActive =
            proposal.status === "active" && proposal.remainingSeconds > 0;
          const hasChangedChoice =
            Boolean(pickedOptionId) &&
            pickedOptionId !== proposal.viewerVote?.optionId;
          const ledgerOpen = Boolean(expandedLedgers[proposal.id]);

          return (
            <article
              key={proposal.id}
              className={`${radiusCard} border transition-colors ${
                isLite
                  ? "border-[#1A2B21] bg-[#0A110D] p-6 sm:p-8"
                  : "plate-corners border-[#26382D] bg-[#0C120E] p-6"
              }`}
            >
              {/* Proposal Top Meta Row */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span
                    className={`${
                      isLite ? "rounded-full" : "rounded-[2px]"
                    } border border-[#16834B] bg-[#0C442C]/60 px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#51B67C]`}
                  >
                    {proposal.proposalCode}
                  </span>
                  <span
                    className={`${
                      isLite ? "rounded-full" : "rounded-[2px]"
                    } border border-[#26382D] bg-[#060907] px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[#8F9D93]`}
                  >
                    {proposal.category}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider ${
                      isActive || proposal.status === "executed"
                        ? "text-[#51B67C]"
                        : "text-[#8F9D93]"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        isActive || proposal.status === "executed"
                          ? "bg-[#51B67C]"
                          : "bg-[#65736A]"
                      }`}
                    />
                    {isActive
                      ? "Active"
                      : proposal.status === "executed"
                        ? "Executed"
                        : proposal.status}
                  </span>
                  {proposal.status === "executed" &&
                    proposal.options.find((o) => o.isLeading) && (
                      <span
                        className={`${
                          isLite ? "rounded-full" : "rounded-[2px]"
                        } inline-flex items-center gap-1 border border-[#51B67C]/60 bg-[#0C442C]/80 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#E5E9E4]`}
                      >
                        <CheckCircle2 className="h-3 w-3 text-[#51B67C]" />
                        Winner:{" "}
                        {proposal.options.find((o) => o.isLeading)?.label} (
                        {proposal.options
                          .find((o) => o.isLeading)
                          ?.sharePct.toFixed(1)}
                        %)
                      </span>
                    )}
                </div>

                <div className="flex items-center gap-3 font-mono text-xs text-[#8F9D93]">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-[#51B67C]" />
                    {formatRemainingWindow(
                      proposal.remainingSeconds,
                      proposal.status
                    )}
                  </span>
                  {proposal.viewerVote && (
                    <span
                      className={`${
                        isLite ? "rounded-full" : "rounded-[2px]"
                      } bg-[#122D1F] px-2.5 py-0.5 text-[11px] font-semibold text-[#51B67C]`}
                    >
                      Voted · {proposal.viewerVote.votingPowerFormatted}{" "}
                      {tokenUnit}
                    </span>
                  )}
                </div>
              </div>

              {/* Title & Summary */}
              <h3 className="mt-4 font-display text-2xl font-semibold tracking-[-0.02em] text-[#E5E9E4]">
                {proposal.title}
              </h3>
              <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#9AA89E]">
                {proposal.summary}
              </p>

              {/* Interactive Options + Live Weight Progress Bars */}
              <div className="mt-6 space-y-3">
                {proposal.options.map((opt) => {
                  const isSelected = pickedOptionId === opt.id;
                  const isViewerCurrentVote =
                    proposal.viewerVote?.optionId === opt.id;

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={!isActive}
                      onClick={() =>
                        setSelectedOptions((prev) => ({
                          ...prev,
                          [proposal.id]: opt.id,
                        }))
                      }
                      className={`relative block w-full overflow-hidden border text-left transition-all ${radiusBtn} ${
                        isSelected
                          ? "border-[#51B67C] bg-[#0E1E15]"
                          : "border-[#1F3126] bg-[#070C09] hover:border-[#345943]"
                      } ${!isActive ? "cursor-default" : "cursor-pointer"}`}
                    >
                      <div
                        aria-hidden="true"
                        style={{
                          width: `${Math.max(0, Math.min(100, opt.sharePct))}%`,
                        }}
                        className={`pointer-events-none absolute inset-y-0 left-0 transition-all duration-500 ${
                          opt.isLeading
                            ? "bg-[#16834B]/25"
                            : "bg-[#16834B]/12"
                        }`}
                      />

                      <div className="relative flex flex-col justify-between gap-2 px-4 py-3.5 sm:flex-row sm:items-center">
                        <div className="flex items-start gap-3">
                          <span
                            className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                              isSelected
                                ? "border-[#51B67C] bg-[#51B67C]"
                                : "border-[#4A5D51] bg-transparent"
                            }`}
                          >
                            {isSelected && (
                              <span className="h-1.5 w-1.5 rounded-full bg-[#060907]" />
                            )}
                          </span>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-display text-base font-semibold text-[#E5E9E4]">
                                {opt.label}
                              </span>
                              {proposal.status === "executed" &&
                                opt.isLeading && (
                                  <span className="rounded bg-[#16834B] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#060907]">
                                    Winner · Live in Market
                                  </span>
                                )}
                              {isViewerCurrentVote && (
                                <span className="rounded bg-[#51B67C]/20 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[#51B67C]">
                                  Your Ballot
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs text-[#8F9D93]">
                              {opt.description}
                            </p>
                          </div>
                        </div>

                        <div className="pl-7 text-left font-mono sm:pl-0 sm:text-right">
                          <div className="text-sm font-semibold text-[#E5E9E4] tabular-nums">
                            {opt.sharePct.toFixed(1)}%
                          </div>
                          <div className="text-[11px] text-[#8F9D93] tabular-nums">
                            {opt.votingPowerFormatted} {tokenUnit} ·{" "}
                            {opt.voterCount}{" "}
                            {opt.voterCount === 1 ? "voter" : "voters"}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Quorum Bar + Action Footer */}
              <div className="mt-6 flex flex-col justify-between gap-4 border-t border-[#1D2D23] pt-5 sm:flex-row sm:items-center">
                <div className="flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[#8F9D93]">
                    <span>
                      Total:{" "}
                      <strong className="text-[#E5E9E4] tabular-nums">
                        {proposal.totalVotesFormatted} {tokenUnit}
                      </strong>{" "}
                      ({proposal.stakedShareOfVotesPct}% from Staking Vault)
                    </span>
                    <span className="tabular-nums">
                      Quorum: {proposal.quorumProgressPct}% of{" "}
                      {proposal.quorumFormatted} {tokenUnit}
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full max-w-md overflow-hidden rounded-full bg-[#131F18]">
                    <div
                      style={{ width: `${proposal.quorumProgressPct}%` }}
                      className="h-full bg-[#51B67C] transition-all duration-500"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {!compact && proposal.recentVotes.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedLedgers((prev) => ({
                          ...prev,
                          [proposal.id]: !prev[proposal.id],
                        }))
                      }
                      className={`${radiusBtn} inline-flex items-center gap-1.5 border border-[#26382D] bg-[#060907] px-3.5 py-2.5 font-mono text-xs text-[#9AA89E] hover:border-[#51B67C] hover:text-[#E5E9E4]`}
                    >
                      <span>Ballots ({proposal.voterCount})</span>
                      {ledgerOpen ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}

                  {isActive && (
                    <button
                      type="button"
                      disabled={
                        isSubmitting ||
                        (auth.authenticated &&
                          Boolean(proposal.viewerVote) &&
                          !hasChangedChoice)
                      }
                      onClick={() => void handleCastVote(proposal)}
                      className={`${radiusBtn} inline-flex items-center gap-2 bg-[#51B67C] px-5 py-2.5 text-xs font-semibold uppercase tracking-wider text-[#060907] transition-colors hover:bg-[#62C58C] disabled:cursor-not-allowed disabled:opacity-50`}
                    >
                      <Vote className="h-3.5 w-3.5" />
                      {!wallet.isConnected
                        ? "Connect to Vote"
                        : !auth.authenticated
                          ? "Sign In to Vote"
                          : isSubmitting
                            ? "Signing Ballot..."
                            : proposal.viewerVote
                              ? hasChangedChoice
                                ? "Update Signed Vote"
                                : "Ballot Recorded"
                              : "Sign & Cast Vote"}
                    </button>
                  )}
                </div>
              </div>

              {/* Expandable Cryptographic Voter Ledger */}
              {!compact && ledgerOpen && proposal.recentVotes.length > 0 && (
                <div className="mt-5 overflow-x-auto border-t border-[#1D2D23] pt-4">
                  <div className="mb-2.5 font-mono text-[10px] uppercase tracking-widest text-[#51B67C]">
                    Verified On-Chain Ballot Receipts (Live Wallet + Staked Sync)
                  </div>
                  <table className="w-full border-collapse text-left font-mono text-xs">
                    <thead>
                      <tr className="border-b border-[#1D2D23] text-[10px] uppercase tracking-wider text-[#65736A]">
                        <th className="py-2 pr-3">Voter</th>
                        <th className="px-3 py-2">Choice</th>
                        <th className="px-3 py-2">Liquid Wallet</th>
                        <th className="px-3 py-2">Staked</th>
                        <th className="px-3 py-2">Total Weight</th>
                        <th className="py-2 pl-3 text-right">Receipt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#16221B]">
                      {proposal.recentVotes.map((v) => (
                        <tr key={v.id} className="text-[#9AA89E]">
                          <td className="py-2.5 pr-3 text-[#E5E9E4]">
                            <a
                              href={solscanAccountUrl(v.walletAddress)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 hover:text-[#51B67C]"
                            >
                              {v.walletShort}
                              <ArrowUpRight className="h-3 w-3" />
                            </a>
                          </td>
                          <td className="px-3 py-2.5 text-[#E5E9E4]">
                            {v.optionLabel}
                          </td>
                          <td className="px-3 py-2.5 tabular-nums">
                            {v.walletBalanceFormatted}
                          </td>
                          <td className="px-3 py-2.5 text-[#51B67C] tabular-nums">
                            {v.stakedBalanceFormatted}
                          </td>
                          <td className="px-3 py-2.5 font-semibold text-[#E5E9E4] tabular-nums">
                            {v.votingPowerFormatted} {tokenUnit}
                          </td>
                          <td className="py-2.5 pl-3 text-right text-[11px] text-[#65736A]">
                            <span title={v.ballotHash}>
                              {v.walletSigned ? "Ed25519 " : "SIWS "}
                              {v.ballotHash.slice(0, 10)}...
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </article>
          );
        })}
      </div>

      {/* Compact Footer CTA when embedded inside /utility */}
      {compact && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
          <p className="text-xs text-[#8F9D93]">
            {overview.proposals.length > visibleProposals.length
              ? `Showing ${visibleProposals.length} of ${overview.proposals.length} proposals. `
              : ""}
            Inspect full cryptographic ballot receipts and verify any wallet on
            the dedicated voting page.
          </p>
          <Link
            href="/vote"
            className={`${radiusBtn} inline-flex items-center gap-2 border border-[#51B67C] bg-[#16834B] px-5 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#060907] transition-colors hover:bg-[#51B67C]`}
          >
            {overview.proposals.length > 1
              ? `Open All Proposals (${overview.proposals.length})`
              : "Open Voting Terminal"}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      {/* 4. Create Proposal Modal (1M+ Priority / Institutional Standing) */}
      {proposeOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Create Governance Proposal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <div
            className={`max-h-[90vh] w-full max-w-2xl overflow-y-auto border border-[#26382D] bg-[#0A110D] p-6 shadow-2xl sm:p-8 ${radiusCard}`}
          >
            <div className="flex items-center justify-between border-b border-[#1E3125] pb-4">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-widest text-[#51B67C]">
                  Priority &amp; Institutional Governance
                </div>
                <h2 className="mt-1 font-display text-2xl font-semibold text-[#E5E9E4]">
                  Publish New {tokenUnit} Proposal
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setProposeOpen(false)}
                className="p-1 text-[#8F9D93] hover:text-[#E5E9E4]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleCreateProposal(e)}
              className="mt-5 space-y-4"
            >
              <div>
                <label className="block font-mono text-xs uppercase tracking-wider text-[#9AA89E]">
                  Proposal Title
                </label>
                <input
                  type="text"
                  required
                  minLength={8}
                  maxLength={110}
                  value={propTitle}
                  onChange={(e) => setPropTitle(e.target.value)}
                  placeholder="e.g. Add Nvidia B200 Bare-Metal Cluster Preset"
                  className={`mt-1.5 w-full border border-[#26382D] bg-[#060907] px-3.5 py-2.5 text-sm text-[#E5E9E4] focus:border-[#51B67C] focus:outline-none ${radiusBtn}`}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block font-mono text-xs uppercase tracking-wider text-[#9AA89E]">
                    Category
                  </label>
                  <select
                    value={propCategory}
                    onChange={(e) =>
                      setPropCategory(e.target.value as GovernanceCategory)
                    }
                    className={`mt-1.5 w-full border border-[#26382D] bg-[#060907] px-3.5 py-2.5 text-sm text-[#E5E9E4] focus:border-[#51B67C] focus:outline-none ${radiusBtn}`}
                  >
                    <option value="Infrastructure">Infrastructure</option>
                    <option value="Tokenomics">Tokenomics</option>
                    <option value="Treasury">Treasury</option>
                    <option value="Community">Community</option>
                  </select>
                </div>

                <div>
                  <label className="block font-mono text-xs uppercase tracking-wider text-[#9AA89E]">
                    Voting Window (Days)
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={14}
                    value={propDurationDays}
                    onChange={(e) =>
                      setPropDurationDays(Number(e.target.value) || 7)
                    }
                    className={`mt-1.5 w-full border border-[#26382D] bg-[#060907] px-3.5 py-2.5 font-mono text-sm text-[#E5E9E4] focus:border-[#51B67C] focus:outline-none ${radiusBtn}`}
                  />
                </div>
              </div>

              <div>
                <label className="block font-mono text-xs uppercase tracking-wider text-[#9AA89E]">
                  Context &amp; Specification
                </label>
                <textarea
                  required
                  minLength={20}
                  maxLength={600}
                  rows={3}
                  value={propSummary}
                  onChange={(e) => setPropSummary(e.target.value)}
                  placeholder="Describe what changes if this proposal reaches quorum..."
                  className={`mt-1.5 w-full border border-[#26382D] bg-[#060907] px-3.5 py-2.5 text-sm text-[#E5E9E4] focus:border-[#51B67C] focus:outline-none ${radiusBtn}`}
                />
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs uppercase tracking-wider text-[#9AA89E]">
                    Ballot Options (2 to 4)
                  </span>
                  {propOptions.length < 4 && (
                    <button
                      type="button"
                      onClick={() =>
                        setPropOptions((prev) => [
                          ...prev,
                          { label: "", description: "" },
                        ])
                      }
                      className="font-mono text-xs text-[#51B67C] hover:underline"
                    >
                      + Add Option
                    </button>
                  )}
                </div>

                {propOptions.map((opt, idx) => (
                  <div
                    key={idx}
                    className={`grid gap-2.5 border border-[#1E3125] bg-[#060907] p-3 sm:grid-cols-2 ${radiusBtn}`}
                  >
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={70}
                      value={opt.label}
                      onChange={(e) =>
                        setPropOptions((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, label: e.target.value } : item
                          )
                        )
                      }
                      placeholder={`Option ${idx + 1} title`}
                      className="border border-[#26382D] bg-[#0A110D] px-3 py-2 text-xs text-[#E5E9E4] focus:border-[#51B67C] focus:outline-none"
                    />
                    <input
                      type="text"
                      required
                      minLength={4}
                      maxLength={180}
                      value={opt.description}
                      onChange={(e) =>
                        setPropOptions((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, description: e.target.value }
                              : item
                          )
                        )
                      }
                      placeholder="Short rationale"
                      className="border border-[#26382D] bg-[#0A110D] px-3 py-2 text-xs text-[#E5E9E4] focus:border-[#51B67C] focus:outline-none"
                    />
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-[#1E3125] pt-4">
                <button
                  type="button"
                  onClick={() => setProposeOpen(false)}
                  className={`border border-[#26382D] px-4 py-2.5 font-mono text-xs text-[#8F9D93] hover:text-[#E5E9E4] ${radiusBtn}`}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingProposal}
                  className={`inline-flex items-center gap-2 bg-[#51B67C] px-5 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#060907] hover:bg-[#62C58C] disabled:opacity-60 ${radiusBtn}`}
                >
                  <Coins className="h-3.5 w-3.5" />
                  {creatingProposal ? "Publishing..." : "Publish Proposal"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
