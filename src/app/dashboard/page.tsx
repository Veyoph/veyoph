"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Check,
  Coins,
  Copy,
  FileCheck2,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Trash2,
  Wallet,
  XCircle,
} from "lucide-react";
import {
  useAuthSession,
  useSolanaWallet,
} from "@/components/providers/app-providers";
import { ReceiptInspectorModal } from "@/components/receipts/receipt-inspector-modal";
import { ActiveRentalsPanel } from "@/components/rentals/active-rentals-panel";
import { unsealDeskBudgetClientSide } from "@/lib/client-crypto";
import type { SavedOfferBundleRow } from "@/lib/db/repository";
import { formatProviderName } from "@/lib/providers/types";
import type { VastRentalView } from "@/lib/rentals/service";
import type { DecryptedComputeRequestView } from "@/lib/requests/service";
import { resolveLiveTokenConfig } from "@/lib/token";
import {
  formatBpsPercent,
  formatTokenAmount,
  getTierSpecById,
} from "@/lib/token-utility";

type TabId = "requests" | "rentals" | "saved" | "privacy";

function statusBadgeStyle(status: string): string {
  switch (status) {
    case "offer_received":
    case "accepted":
      return "border-[#16834B] bg-[#0C442C]/60 text-[#51B67C]";
    case "submitted":
    case "under_review":
      return "border-[#26382D] bg-[#101B14] text-[#E5E9E4]";
    case "cancelled":
    case "closed":
      return "border-[#26382D] bg-[#060907] text-[#65736A]";
    default:
      return "border-[#26382D] text-[#8F9D93]";
  }
}

export default function DashboardPage() {
  const liveToken = resolveLiveTokenConfig();
  const wallet = useSolanaWallet();
  const auth = useAuthSession();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<TabId>("requests");
  const [copied, setCopied] = useState(false);
  const [copiedAgentHeader, setCopiedAgentHeader] = useState(false);
  const [copiedDeployId, setCopiedDeployId] = useState<string | null>(null);
  const [hideBudget, setHideBudget] = useState(true);
  const [shareMinSpecs, setShareMinSpecs] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [receiptModalUrl, setReceiptModalUrl] = useState<string | null>(null);
  const [unsealedBudgets, setUnsealedBudgets] = useState<
    Record<
      string,
      {
        unsealed: boolean;
        maxBudgetUsd: number | null;
        technicalRequirements: string | null;
        commitmentVerified: boolean;
      }
    >
  >({});

  useEffect(() => {
    setHideBudget(auth.privacyDefaults.hideMaxBudget);
    setShareMinSpecs(auth.privacyDefaults.shareMinimumSpecsOnly);
  }, [auth.privacyDefaults]);

  const requestsQuery = useQuery<{ requests: DecryptedComputeRequestView[] }>({
    queryKey: ["user-requests", auth.walletAddress],
    queryFn: async () => {
      const res = await fetch("/api/requests", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load requests");
      return res.json();
    },
    enabled: auth.authenticated,
  });

  useEffect(() => {
    const items = requestsQuery.data?.requests ?? [];
    if (!auth.walletAddress || items.length === 0) return;

    let cancelled = false;
    void (async () => {
      const next: Record<
        string,
        {
          unsealed: boolean;
          maxBudgetUsd: number | null;
          technicalRequirements: string | null;
          commitmentVerified: boolean;
        }
      > = {};

      for (const req of items) {
        if (
          req.budgetMode === "client_sealed" &&
          req.budgetCommitment &&
          req.clientSealedBudget
        ) {
          const res = await unsealDeskBudgetClientSide({
            walletAddress: auth.walletAddress!,
            budgetCommitment: req.budgetCommitment,
            clientSealedBudget: req.clientSealedBudget,
            clientSealedTechNotes: req.clientSealedTechNotes,
          });
          next[req.id] = {
            unsealed: res.unsealed,
            maxBudgetUsd: res.maxBudgetUsd,
            technicalRequirements: res.technicalRequirements,
            commitmentVerified: res.commitmentVerified,
          };
        }
      }

      if (!cancelled) {
        setUnsealedBudgets(next);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [auth.walletAddress, requestsQuery.data?.requests]);

  const savedQuery = useQuery<{ items: SavedOfferBundleRow[] }>({
    queryKey: ["saved-offers", auth.walletAddress],
    queryFn: async () => {
      const res = await fetch("/api/saved-offers", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load saved offers");
      return res.json();
    },
    enabled: auth.authenticated,
  });

  const vastRentalsQuery = useQuery<{ rentals: VastRentalView[] }>({
    queryKey: ["user-vast-rentals", auth.walletAddress],
    queryFn: async () => {
      const res = await fetch("/api/rentals", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load crypto rentals");
      return res.json();
    },
    enabled: auth.authenticated,
  });

  const handleMutateRequest = async (
    requestId: string,
    action: "cancel" | "accept_offer" | "delete",
    offerId?: string,
  ) => {
    if (!auth.csrfToken) return;
    setStatusMessage(null);

    const res = await fetch(`/api/requests/${requestId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-veyoph-csrf": auth.csrfToken,
      },
      credentials: "include",
      body: JSON.stringify({ action, offerId }),
    });

    const data = await res.json();
    if (!res.ok) {
      setStatusMessage(
        data?.error?.message || "Action could not be completed.",
      );
      return;
    }

    await queryClient.invalidateQueries({ queryKey: ["user-requests"] });
    if (action === "delete") {
      setStatusMessage("Request permanently deleted from Veyoph storage.");
    } else if (action === "cancel") {
      setStatusMessage("Request cancelled.");
    } else if (action === "accept_offer") {
      setStatusMessage(
        "Offer marked accepted. Proceed to the verified provider link.",
      );
    }
  };

  const handleRemoveSaved = async (offerId: string) => {
    if (!auth.csrfToken) return;
    const res = await fetch(
      `/api/saved-offers?offerId=${encodeURIComponent(offerId)}`,
      {
        method: "DELETE",
        headers: { "x-veyoph-csrf": auth.csrfToken },
        credentials: "include",
      },
    );
    if (res.ok) {
      await queryClient.invalidateQueries({ queryKey: ["saved-offers"] });
    }
  };

  const handleSavePrivacyDefaults = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.csrfToken) return;
    setStatusMessage(null);

    const res = await fetch("/api/account/privacy", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-veyoph-csrf": auth.csrfToken,
      },
      credentials: "include",
      body: JSON.stringify({
        hideMaxBudget: hideBudget,
        shareMinimumSpecsOnly: shareMinSpecs,
      }),
    });

    if (res.ok) {
      await auth.refreshSession();
      setStatusMessage("Default privacy controls updated.");
    } else {
      setStatusMessage("Unable to update privacy controls.");
    }
  };

  const handleCopyWallet = async () => {
    if (!auth.walletAddress) return;
    await navigator.clipboard.writeText(auth.walletAddress);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleCopyAgentHeader = async () => {
    if (!auth.walletAddress) return;
    await navigator.clipboard.writeText(
      `X-Veyoph-Wallet: ${auth.walletAddress}`,
    );
    setCopiedAgentHeader(true);
    setTimeout(() => setCopiedAgentHeader(false), 1800);
  };

  if (!auth.authenticated) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-8">
          <div className="font-mono text-xs uppercase tracking-widest text-[#51B67C]">
            Authenticated Workspace
          </div>
          <h1 className="mt-2 font-display text-3xl font-semibold text-[#E5E9E4]">
            Sign In to View Your Dashboard
          </h1>
          <p className="mt-2 text-sm text-[#8F9D93]">
            Personal compute requests, Solana crypto SSH nodes, and saved offers
            are strictly isolated to your authenticated Ed25519 SIWS wallet
            session.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            {!wallet.isConnected ? (
              <button
                type="button"
                onClick={wallet.openConnectModal}
                className="inline-flex items-center gap-2 rounded-[2px] border border-[#16834B] bg-[#16834B] px-5 py-2.5 font-mono text-xs font-medium uppercase text-[#060907] hover:bg-[#51B67C]"
              >
                <Wallet className="h-4 w-4" />
                Connect Solana Wallet
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void auth.signIn()}
                disabled={auth.isSigningIn}
                className="inline-flex items-center gap-2 rounded-[2px] border border-[#16834B] bg-[#16834B] px-5 py-2.5 font-mono text-xs font-medium uppercase text-[#060907] hover:bg-[#51B67C]"
              >
                <KeyRound className="h-4 w-4" />
                {auth.isSigningIn ? "Signing..." : "Sign In with Solana"}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const requests = requestsQuery.data?.requests ?? [];
  const savedItems = savedQuery.data?.items ?? [];
  const vastRentals = vastRentalsQuery.data?.rentals ?? [];

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-[#26382D] pb-6 sm:flex-row sm:items-end">
        <div>
          <div className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#51B67C]">
            Client Terminal · Solana Mainnet
          </div>
          <h1 className="mt-2 font-display text-3xl font-semibold text-[#E5E9E4]">
            User Dashboard
          </h1>
        </div>

        <Link
          href="/desk"
          className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#16834B] bg-[#16834B] px-4 py-2.5 font-mono text-xs font-medium uppercase tracking-wider text-[#060907] hover:bg-[#51B67C]"
        >
          <Plus className="h-3.5 w-3.5" />
          New Private Request
        </Link>
      </div>

      {/* Standing & Session Quota Strip */}
      {liveToken.isLaunched ? (
        <div className="mt-6 rounded-[2px] border border-[#146B45] bg-[#08110C] p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-[2px] border border-[#16834B] bg-[#0C442C]/70 text-[#51B67C]">
                <Coins className="h-4 w-4" />
              </div>
              <div>
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#51B67C]">
                  {auth.tokenStanding &&
                  auth.tokenStanding.stakedBalanceTokens > 0
                    ? "Total Standing (Wallet + Staked) · Solana Mainnet"
                    : `Verified ${liveToken.ticker} Standing · Solana Mainnet`}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 font-display text-lg font-semibold text-[#E5E9E4]">
                  <span className="tabular-nums">
                    {auth.tokenStanding?.balanceFormatted ?? "0"}{" "}
                    {liveToken.ticker}
                  </span>
                  <span className="rounded-[2px] border border-[#16834B] bg-[#0C442C]/60 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[#51B67C]">
                    {auth.tokenStanding?.tier.code ?? "TIER 00"} ·{" "}
                    {auth.tokenStanding?.tier.label ?? "Open Access"}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/stake"
                className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#16834B] bg-[#0C442C] px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#E5E9E4] transition-colors hover:bg-[#16834B] hover:text-[#060907]"
              >
                <Coins className="h-3.5 w-3.5 text-[#51B67C]" />
                Stake {liveToken.ticker}
              </Link>
              <button
                type="button"
                onClick={() => void auth.refreshTokenStanding()}
                className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#26382D] bg-[#0C120E] px-3 py-2 font-mono text-[11px] uppercase tracking-wider text-[#8F9D93] hover:border-[#51B67C] hover:text-[#E5E9E4]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Sync Balance
              </button>
              <button
                type="button"
                onClick={() => void handleCopyAgentHeader()}
                className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#26382D] bg-[#0C120E] px-3 py-2 font-mono text-[11px] uppercase tracking-wider text-[#E5E9E4] hover:border-[#51B67C]"
              >
                {copiedAgentHeader ? (
                  <Check className="h-3.5 w-3.5 text-[#51B67C]" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-[#51B67C]" />
                )}
                {copiedAgentHeader ? "Header Copied" : "Copy Agent Header"}
              </button>
              {liveToken.buyUrl && (
                <a
                  href={liveToken.buyUrl}
                  target="_blank"
                  rel="noopener"
                  className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#51B67C] bg-[#16834B] px-3.5 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#060907] hover:bg-[#51B67C]"
                >
                  {liveToken.buyLabel}
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          </div>

          <div className="mt-4 grid gap-3 border-t border-[#146B45]/50 pt-4 font-mono text-xs sm:grid-cols-4">
            <div>
              <span className="text-[10px] uppercase tracking-wider text-[#65736A]">
                OTC Desk Priority &amp; Fee
              </span>
              <div className="mt-0.5 text-[#E5E9E4]">
                {auth.tokenStanding?.tier.deskQueueLabel ?? "Standard Queue"} ·{" "}
                <span className="text-[#51B67C]">
                  {formatBpsPercent(auth.tokenStanding?.tier.deskFeeBps ?? 100)}
                </span>
              </div>
            </div>
            <div>
              <span className="text-[10px] uppercase tracking-wider text-[#65736A]">
                AI Broker Quota
              </span>
              <div className="mt-0.5 text-[#E5E9E4] tabular-nums">
                {auth.tokenStanding?.tier.brokerLimit15m ?? 30} queries / 15m
              </div>
            </div>
            <div>
              <span className="text-[10px] uppercase tracking-wider text-[#65736A]">
                Agent API Throughput
              </span>
              <div className="mt-0.5 text-[#E5E9E4] tabular-nums">
                {auth.tokenStanding?.tier.agentReadRpm ?? 60} req/min
              </div>
            </div>
            <div>
              <span className="text-[10px] uppercase tracking-wider text-[#65736A]">
                Next Tier Progress
              </span>
              <div className="mt-1 text-[10px] text-[#8F9D93] tabular-nums">
                {auth.tokenStanding?.nextTier
                  ? `${formatTokenAmount(auth.tokenStanding.tokensToNextTier)} ${liveToken.ticker} to ${auth.tokenStanding.nextTier.label}`
                  : "Institutional Clearing Unlocked"}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-[2px] border border-[#146B45] bg-[#08110C] p-5 font-mono text-xs">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#51B67C]">
              Solana Mainnet Workspace
            </div>
            <div className="mt-1 text-sm text-[#E5E9E4]">
              {auth.walletAddress}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyAgentHeader()}
            className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#26382D] bg-[#0C120E] px-3 py-2 text-[11px] uppercase tracking-wider text-[#E5E9E4] hover:border-[#51B67C]"
          >
            {copiedAgentHeader ? (
              <Check className="h-3.5 w-3.5 text-[#51B67C]" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-[#51B67C]" />
            )}
            {copiedAgentHeader ? "Header Copied" : "Copy X-Veyoph-Wallet Header"}
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="mt-6 flex flex-wrap gap-2 border-b border-[#26382D] pb-3 font-mono text-xs">
        <button
          type="button"
          onClick={() => setActiveTab("requests")}
          className={`rounded-[2px] px-3.5 py-2 uppercase tracking-wider ${
            activeTab === "requests"
              ? "border border-[#16834B] bg-[#101B14] text-[#51B67C]"
              : "border border-transparent text-[#8F9D93] hover:text-[#E5E9E4]"
          }`}
        >
          My Requests ({requests.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("rentals")}
          className={`rounded-[2px] px-3.5 py-2 uppercase tracking-wider ${
            activeTab === "rentals"
              ? "border border-[#16834B] bg-[#101B14] text-[#51B67C]"
              : "border border-transparent text-[#8F9D93] hover:text-[#E5E9E4]"
          }`}
        >
          Solana Crypto Nodes ({vastRentals.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("saved")}
          className={`rounded-[2px] px-3.5 py-2 uppercase tracking-wider ${
            activeTab === "saved"
              ? "border border-[#16834B] bg-[#101B14] text-[#51B67C]"
              : "border border-transparent text-[#8F9D93] hover:text-[#E5E9E4]"
          }`}
        >
          Saved GPU Offers ({savedItems.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("privacy")}
          className={`rounded-[2px] px-3.5 py-2 uppercase tracking-wider ${
            activeTab === "privacy"
              ? "border border-[#16834B] bg-[#101B14] text-[#51B67C]"
              : "border border-transparent text-[#8F9D93] hover:text-[#E5E9E4]"
          }`}
        >
          Account and Privacy
        </button>
      </div>

      {statusMessage && (
        <div className="mt-4 flex items-center justify-between rounded-[2px] border border-[#16834B] bg-[#101B14] px-4 py-2.5 text-xs text-[#E5E9E4]">
          <span>{statusMessage}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="font-mono text-[11px] uppercase text-[#8F9D93]"
          >
            Dismiss
          </button>
        </div>
      )}

      {activeTab === "rentals" && (
        <div className="mt-6">
          <ActiveRentalsPanel />
        </div>
      )}

      {activeTab === "requests" && (
        <div className="mt-6 space-y-4">
          {requestsQuery.isLoading ? (
            <div className="py-10 text-center font-mono text-xs text-[#8F9D93]">
              Loading encrypted requests...
            </div>
          ) : requests.length === 0 ? (
            <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-8 text-center">
              <p className="font-mono text-sm text-[#E5E9E4]">
                No private compute requests submitted yet.
              </p>
              <Link
                href="/desk"
                className="mt-4 inline-block rounded-[2px] border border-[#16834B] bg-[#0C442C] px-4 py-2 font-mono text-xs uppercase text-[#E5E9E4] hover:bg-[#16834B]"
              >
                Create First Request
              </Link>
            </div>
          ) : (
            requests.map((req) => {
              const canCancel =
                req.status !== "cancelled" && req.status !== "closed";
              const canDelete = req.status !== "accepted";
              const localBudgetCap =
                req.budgetMode === "client_sealed"
                  ? (unsealedBudgets[req.id]?.maxBudgetUsd ?? null)
                  : req.maxBudgetUsd;

              return (
                <div
                  key={req.id}
                  className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#26382D] pb-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-mono text-sm font-semibold text-[#E5E9E4]">
                          {req.requestCode}
                        </span>
                        <span
                          className={`rounded-[2px] border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider ${statusBadgeStyle(
                            req.status,
                          )}`}
                        >
                          {req.status.replace("_", " ")}
                        </span>
                        <span className="rounded-[2px] border border-[#146B45] bg-[#08110C] px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[#51B67C]">
                          {getTierSpecById(req.holderTier).deskQueueLabel} ·{" "}
                          {req.settlementAsset === "SPL"
                            ? liveToken.ticker || "SPL"
                            : req.settlementAsset}{" "}
                          · {formatBpsPercent(req.deskFeeBps)} fee
                        </span>
                        {req.zkSolvabilityVerified && req.zkFloorUsd !== null && (
                          <span className="inline-flex items-center gap-1 rounded-[2px] border border-[#51B67C] bg-[#0C442C]/60 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[#E5E9E4]">
                            <ShieldCheck className="h-3 w-3 text-[#51B67C]" />
                            ZK Solvency &gt;= ${req.zkFloorUsd.toFixed(0)}
                            {req.zkLiquidityAttested ? " · Chain Attested" : ""}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-sm text-[#E5E9E4]">
                        {req.gpuCount}x {req.preferredGpuModel} · &gt;=
                        {req.minVramGb} GB VRAM · {req.rentalDurationHours}h ·
                        Start {req.preferredStartDate}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setReceiptModalUrl(`/api/requests/${req.id}/receipt`)
                        }
                        className="inline-flex items-center gap-1 rounded-[2px] border border-[#16834B] bg-[#0C442C] px-3 py-1.5 font-mono text-[11px] text-[#E5E9E4] hover:bg-[#16834B] hover:text-[#060907]"
                      >
                        <FileCheck2 className="h-3.5 w-3.5" />
                        Signed Receipt
                      </button>
                      {canCancel && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleMutateRequest(req.id, "cancel")
                          }
                          className="inline-flex items-center gap-1 rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-1.5 font-mono text-[11px] text-[#8F9D93] hover:border-[#CB6363] hover:text-[#CB6363]"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Cancel
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleMutateRequest(req.id, "delete")
                          }
                          className="inline-flex items-center gap-1 rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-1.5 font-mono text-[11px] text-[#CB6363] hover:border-[#CB6363]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 grid gap-4 font-mono text-xs sm:grid-cols-3">
                    <div>
                      <span className="text-[#65736A]">
                        Your Encrypted Max Budget
                      </span>
                      <div className="mt-0.5 text-[#E5E9E4] tabular-nums">
                        {req.budgetMode === "client_sealed" ? (
                          unsealedBudgets[req.id]?.unsealed &&
                          unsealedBudgets[req.id]?.maxBudgetUsd !== null ? (
                            <>
                              $
                              {unsealedBudgets[req.id]!.maxBudgetUsd!.toFixed(
                                2,
                              )}{" "}
                              USD
                              <span className="ml-1.5 text-[10px] text-[#51B67C]">
                                (Client-Sealed · Operator Blind)
                              </span>
                            </>
                          ) : (
                            <>
                              Commitment{" "}
                              {req.budgetCommitment
                                ? `${req.budgetCommitment.slice(0, 12)}...${req.budgetCommitment.slice(-6)}`
                                : "Sealed"}
                            </>
                          )
                        ) : req.maxBudgetUsd !== null ? (
                          `$${req.maxBudgetUsd.toFixed(2)} USD`
                        ) : (
                          "Encrypted"
                        )}
                      </div>
                    </div>
                    <div>
                      <span className="text-[#65736A]">Region / Workload</span>
                      <div className="mt-0.5 text-[#8F9D93]">
                        {req.regionPreference || "Any region"} ·{" "}
                        {req.workloadCategory || "Private"}
                      </div>
                    </div>
                    <div>
                      <span className="text-[#65736A]">Submitted</span>
                      <div className="mt-0.5 text-[#8F9D93] tabular-nums">
                        {new Date(req.createdAt)
                          .toISOString()
                          .slice(0, 16)
                          .replace("T", " ")}{" "}
                        UTC
                      </div>
                    </div>
                  </div>

                  {req.offers.length > 0 && (
                    <div className="mt-5 border-t border-[#26382D] pt-4">
                      <div className="font-mono text-[11px] uppercase tracking-widest text-[#51B67C]">
                        Autonomous Multi-Cloud Quotes ({req.offers.length})
                      </div>
                      <div className="mt-3 space-y-2.5">
                        {req.offers.map((offer) => {
                          const withinCap =
                            localBudgetCap !== null
                              ? offer.totalEstimatedCostUsd <= localBudgetCap
                              : null;

                          return (
                            <div
                              key={offer.id}
                              className="rounded-[2px] border border-[#16834B]/50 bg-[#060907] p-3.5"
                            >
                              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                                <div>
                                  <div className="flex flex-wrap items-center gap-2 font-medium text-[#E5E9E4]">
                                    <span>
                                      {offer.gpuCount}x {offer.gpuModel} (
                                      {offer.vramPerGpuGb} GB) via{" "}
                                      {offer.provider}
                                    </span>
                                    {withinCap !== null && (
                                      <span
                                        className={`rounded-[2px] border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider ${
                                          withinCap
                                            ? "border-[#16834B] bg-[#0C442C]/60 text-[#51B67C]"
                                            : "border-[#CB6363]/70 bg-[#180d0d] text-[#CB6363]"
                                        }`}
                                      >
                                        {withinCap
                                          ? "Within Sealed Cap"
                                          : "Above Sealed Cap"}
                                      </span>
                                    )}
                                  </div>
                                  <div className="mt-0.5 font-mono text-xs text-[#51B67C] tabular-nums">
                                    ${offer.hourlyPriceUsd.toFixed(2)}/hr ·
                                    Estimated Total $
                                    {offer.totalEstimatedCostUsd.toFixed(2)} ·{" "}
                                    {offer.region}
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void navigator.clipboard.writeText(
                                        offer.provisioningCommand,
                                      );
                                      setCopiedDeployId(offer.id);
                                      setTimeout(
                                        () => setCopiedDeployId(null),
                                        2000,
                                      );
                                    }}
                                    className="inline-flex items-center gap-1 rounded-[2px] border border-[#26382D] bg-[#0C120E] px-3 py-1.5 font-mono text-[11px] uppercase text-[#E5E9E4] hover:border-[#51B67C]"
                                  >
                                    {copiedDeployId === offer.id ? (
                                      <Check className="h-3.5 w-3.5 text-[#51B67C]" />
                                    ) : (
                                      <Terminal className="h-3.5 w-3.5 text-[#51B67C]" />
                                    )}
                                    {copiedDeployId === offer.id
                                      ? "Copied"
                                      : "Copy API Deploy"}
                                  </button>
                                  {offer.status === "active" &&
                                    req.status !== "accepted" && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void handleMutateRequest(
                                            req.id,
                                            "accept_offer",
                                            offer.id,
                                          )
                                        }
                                        className="rounded-[2px] border border-[#16834B] bg-[#0C442C] px-3 py-1.5 font-mono text-xs uppercase text-[#E5E9E4] hover:bg-[#16834B]"
                                      >
                                        Accept Quote
                                      </button>
                                    )}
                                  <a
                                    href={offer.verifiedSourceUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 rounded-[2px] border border-[#16834B] bg-[#16834B] px-3 py-1.5 font-mono text-xs font-medium uppercase text-[#060907] hover:bg-[#51B67C]"
                                  >
                                    Open Provider
                                    <ArrowUpRight className="h-3.5 w-3.5" />
                                  </a>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {activeTab === "saved" && (
        <div className="mt-6 space-y-3">
          {savedQuery.isLoading ? (
            <div className="py-10 text-center font-mono text-xs text-[#8F9D93]">
              Loading saved GPU offers...
            </div>
          ) : savedItems.length === 0 ? (
            <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-8 text-center">
              <p className="font-mono text-sm text-[#E5E9E4]">
                No saved GPU offers yet.
              </p>
              <Link
                href="/market"
                className="mt-4 inline-block rounded-[2px] border border-[#16834B] bg-[#0C442C] px-4 py-2 font-mono text-xs uppercase text-[#E5E9E4]"
              >
                Explore GPU Market
              </Link>
            </div>
          ) : (
            savedItems.map((entry) => {
              const offer = entry.live_offer ?? entry.saved.offer_snapshot;
              const stillLive = Boolean(entry.live_offer);
              return (
                <div
                  key={entry.saved.id}
                  className="flex flex-col justify-between gap-4 rounded-[2px] border border-[#26382D] bg-[#0C120E] p-4 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex items-center gap-2 font-medium text-[#E5E9E4]">
                      <span>
                        {offer.gpu_count}x {offer.gpu_model} (
                        {offer.vram_per_gpu_gb} GB)
                      </span>
                      <span className="font-mono text-xs text-[#8F9D93]">
                        · {formatProviderName(offer.provider)}
                      </span>
                      {!stillLive && (
                        <span className="border border-[#CB6363]/50 px-1.5 py-0.5 font-mono text-[10px] uppercase text-[#CB6363]">
                          Snapshot Only
                        </span>
                      )}
                    </div>
                    <div className="mt-1 font-mono text-xs text-[#51B67C] tabular-nums">
                      ${offer.price_per_gpu_usd.toFixed(2)}/GPU/hr ·{" "}
                      {offer.region}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <a
                      href={offer.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-[2px] border border-[#16834B] bg-[#0C442C] px-3 py-1.5 font-mono text-xs uppercase text-[#E5E9E4] hover:bg-[#16834B]"
                    >
                      Open Provider
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        void handleRemoveSaved(entry.saved.offer_id)
                      }
                      className="rounded-[2px] border border-[#26382D] bg-[#060907] p-2 text-[#8F9D93] hover:border-[#CB6363] hover:text-[#CB6363]"
                      aria-label="Remove saved offer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {activeTab === "privacy" && (
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-6">
            <h2 className="font-mono text-xs uppercase tracking-widest text-[#51B67C]">
              Authenticated Solana Identity
            </h2>
            <div className="mt-4 break-all rounded-[2px] border border-[#26382D] bg-[#060907] p-3.5 font-mono text-xs text-[#E5E9E4]">
              {auth.walletAddress}
            </div>
            <div className="mt-3 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={handleCopyWallet}
                className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#26382D] bg-[#101B14] px-3.5 py-2 font-mono text-xs text-[#E5E9E4] hover:border-[#16834B]"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-[#51B67C]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copied ? "Copied" : "Copy Solana Address"}
              </button>

              <button
                type="button"
                onClick={() => void auth.signOut()}
                className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#CB6363]/60 bg-[#060907] px-3.5 py-2 font-mono text-xs text-[#CB6363] hover:bg-[#170d0d]"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>

            <div className="mt-5 border-t border-[#26382D] pt-4 text-xs leading-relaxed text-[#65736A]">
              Data Retention Policy: Closed or cancelled private compute
              requests automatically expire after 90 days, or can be deleted
              immediately from My Requests. SIWS nonces expire after 10 minutes
              and are purged within 24 hours.
            </div>
          </div>

          <form
            onSubmit={handleSavePrivacyDefaults}
            className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-6"
          >
            <h2 className="font-mono text-xs uppercase tracking-widest text-[#51B67C]">
              Default Procurement Privacy Settings
            </h2>
            <div className="mt-4 space-y-4">
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={hideBudget}
                  onChange={(e) => setHideBudget(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#16834B]"
                />
                <span className="text-xs text-[#E5E9E4]">
                  <strong>
                    Seal maximum budget client-side by default (Zero-Knowledge)
                  </strong>
                  <span className="mt-0.5 block text-[#8F9D93]">
                    Encrypts budgets in your browser with WebCrypto AES-256-GCM
                    and SHA-256 commitments so neither operators nor suppliers
                    see your ceiling.
                  </span>
                </span>
              </label>

              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={shareMinSpecs}
                  onChange={(e) => setShareMinSpecs(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#16834B]"
                />
                <span className="text-xs text-[#E5E9E4]">
                  <strong>Share only minimum hardware specs by default</strong>
                  <span className="mt-0.5 block text-[#8F9D93]">
                    Keeps workload categories and technical notes internal
                    unless explicitly authorized.
                  </span>
                </span>
              </label>
            </div>

            <button
              type="submit"
              className="mt-6 rounded-[2px] border border-[#16834B] bg-[#16834B] px-4 py-2.5 font-mono text-xs font-medium uppercase text-[#060907] hover:bg-[#51B67C]"
            >
              Save Default Settings
            </button>
          </form>
        </div>
      )}

      <ReceiptInspectorModal
        endpointUrl={receiptModalUrl}
        onClose={() => setReceiptModalUrl(null)}
      />
    </div>
  );
}
