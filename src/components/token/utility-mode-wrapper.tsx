"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Coins, Vote } from "lucide-react";
import { GovernanceTerminal } from "@/components/governance/governance-terminal";
import { useAuthSession } from "@/components/providers/app-providers";
import { useUiMode } from "@/components/providers/ui-mode-provider";
import { CopyContractButton } from "@/components/token/copy-contract-button";
import type { GovernanceOverviewResponse } from "@/lib/governance/service";
import { resolveLiveTokenConfig } from "@/lib/token";
import {
  formatBpsPercent,
  formatTokenAmount,
  VEYOPH_TIERS,
} from "@/lib/token-utility";

export function UtilityModeWrapper({
  children,
  governanceOverview,
}: {
  children: React.ReactNode;
  governanceOverview?: GovernanceOverviewResponse;
}) {
  const { isLite, setUiMode } = useUiMode();
  const auth = useAuthSession();
  const liveToken = resolveLiveTokenConfig();
  const tokenUnit = liveToken.ticker || "SPL";

  if (!isLite) {
    return <>{children}</>;
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
      {/* Clean Centered Header */}
      <div className="mx-auto max-w-2xl text-center">
        <h1 className="font-display text-4xl font-semibold tracking-[-0.03em] text-[#E5E9E4] sm:text-5xl">
          {tokenUnit} Tiers &amp; Discounts
        </h1>
        <p className="mt-4 text-lg leading-relaxed text-[#9AA89E]">
          Hold or stake {tokenUnit} on Solana Mainnet to automatically lower
          your platform fees. Both liquid wallet and staked tokens count 100%.
        </p>
      </div>

      {/* Connected Wallet Standing Banner (if signed in) */}
      {auth.tokenStanding && (
        <div className="mx-auto mt-10 flex max-w-2xl flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#244A35] bg-[#0B1710] px-6 py-5">
          <div>
            <div className="text-sm text-[#8F9D93]">Your Verified Balance</div>
            <div className="mt-1 font-display text-2xl font-semibold text-[#E5E9E4] tabular-nums">
              {auth.tokenStanding.balanceFormatted} {tokenUnit}
            </div>
          </div>
          <div className="rounded-xl bg-[#132B1E] px-4 py-2 text-sm font-semibold text-[#51B67C]">
            {auth.tokenStanding.tier.label} ·{" "}
            {formatBpsPercent(auth.tokenStanding.tier.deskFeeBps)} Fee
          </div>
        </div>
      )}

      {/* 4 Clean Spacious Tier Cards */}
      <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {VEYOPH_TIERS.map((tier) => {
          const isCurrent = auth.tokenStanding?.tier.id === tier.id;
          return (
            <div
              key={tier.id}
              className={`flex flex-col justify-between rounded-2xl border p-6 ${
                isCurrent
                  ? "border-[#51B67C] bg-[#0C1A12]"
                  : "border-[#1A2B21] bg-[#0A110D]"
              }`}
            >
              <div>
                <div className="text-sm font-medium text-[#8F9D93]">
                  {tier.minTokens === 0
                    ? `0 ${tokenUnit}`
                    : `${formatTokenAmount(tier.minTokens)}+ ${tokenUnit}`}
                </div>
                <h2 className="mt-1.5 font-display text-xl font-semibold text-[#E5E9E4]">
                  {tier.shortLabel}
                </h2>

                <div className="mt-6">
                  <div className="font-display text-3xl font-semibold text-[#51B67C] tabular-nums">
                    {formatBpsPercent(tier.deskFeeBps)}
                  </div>
                  <div className="mt-1 text-xs text-[#8F9D93]">
                    Platform fee ({tier.feeRebatePct}% off)
                  </div>
                </div>
              </div>

              <div className="mt-6 border-t border-[#16241C] pt-4 text-xs text-[#9AA89E]">
                {tier.deskQueueLabel}
              </div>
            </div>
          );
        })}
      </div>

      {/* Contract & Buy / Stake Card */}
      {liveToken.isLaunched && liveToken.ca && (
        <div className="mt-14 rounded-2xl border border-[#213E2E] bg-[#0A140E] p-8 sm:p-10">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#E5E9E4]">
                Get or Stake {tokenUnit}
              </h2>
              <p className="mt-2 max-w-lg text-sm leading-relaxed text-[#9AA89E]">
                Pay directly in {tokenUnit} on GPU rentals for an extra 0.15%
                fee discount, or stake with zero lockup on Solana Mainnet.
              </p>
              <div className="mt-5 flex w-fit max-w-full flex-wrap items-center gap-3 rounded-xl border border-[#1D3326] bg-[#060907] px-4 py-2.5">
                <span className="select-all break-all font-mono text-xs text-[#E5E9E4] sm:text-sm">
                  {liveToken.ca}
                </span>
                <CopyContractButton contractAddress={liveToken.ca} />
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-3">
              {liveToken.buyUrl && (
                <a
                  href={liveToken.buyUrl}
                  target="_blank"
                  rel="noopener"
                  className="inline-flex items-center gap-2 rounded-xl bg-[#51B67C] px-6 py-3.5 text-sm font-semibold text-[#060907] transition-colors hover:bg-[#62C58C]"
                >
                  {liveToken.buyLabel}
                  <ArrowUpRight className="h-4 w-4" />
                </a>
              )}
              <Link
                href="/stake"
                className="inline-flex items-center gap-2 rounded-xl border border-[#264232] bg-[#070E0A] px-6 py-3.5 text-sm font-medium text-[#E5E9E4] transition-colors hover:border-[#51B67C]"
              >
                <Coins className="h-4 w-4 text-[#51B67C]" />
                Stake {tokenUnit}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Live Holder Governance Preview in Lite /utility */}
      {governanceOverview && (
        <section id="governance" className="mt-14 scroll-mt-24">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-[#51B67C]">
                <Vote className="h-4 w-4" />
                Holder Governance
              </div>
              <h2 className="mt-1 font-display text-3xl font-semibold text-[#E5E9E4]">
                Vote with Your Wallet + Staked {tokenUnit}
              </h2>
            </div>
            <Link
              href="/vote"
              className="inline-flex items-center gap-2 rounded-xl border border-[#264232] bg-[#070E0A] px-4 py-2.5 text-sm font-medium text-[#51B67C] transition-colors hover:border-[#51B67C]"
            >
              Open Full Voting Page
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <GovernanceTerminal initialOverview={governanceOverview} compact />
        </section>
      )}

      <div className="mt-10 text-center text-sm text-[#65736A]">
        Looking for full architectural docs, TCO formulas, and Agent API specs?{" "}
        <button
          type="button"
          onClick={() => setUiMode("pro")}
          className="font-medium text-[#51B67C] hover:underline"
        >
          Switch to Pro
        </button>
      </div>
    </div>
  );
}
