import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight, ShieldCheck } from "lucide-react";
import { CopyContractButton } from "@/components/token/copy-contract-button";
import { resolveLiveTokenConfig } from "@/lib/token";
import { VEYOPH_TIERS, SPL_SETTLEMENT_REBATE_BPS, formatBpsPercent } from "@/lib/token-utility";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const live = resolveLiveTokenConfig();
  if (!live.isLaunched) {
    return {
      title: "Veyoph | Private GPU Infrastructure on Solana",
      robots: { index: false, follow: false },
    };
  }
  return {
    title: `${live.ticker || "Veyoph"} Token | Veyoph on Solana`,
    description: `Official Solana SPL token mint (${live.ca}) powering Veyoph GPU settlement rebates, holder tiers, staking, and governance.`,
  };
}

export default function TokenPage() {
  const live = resolveLiveTokenConfig();
  if (!live.isLaunched || !live.ca) {
    redirect("/market");
  }

  const inlineTokenConfig = JSON.stringify({
    ca: live.ca,
    ticker: live.ticker,
    buyUrl: live.buyUrl,
    explorerUrl: live.explorerUrl,
  });

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
      <script
        dangerouslySetInnerHTML={{
          __html: `window.__TOKEN__ = ${inlineTokenConfig}; window.__VEYOPH_TOKEN__ = ${inlineTokenConfig};`,
        }}
      />

      <div className="border border-[#26382D] bg-[#0B110D] p-6 sm:p-10">
        <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-[#5CE898]">
          <span className="border border-[#19A35B]/50 bg-[#0E2419] px-2.5 py-1 uppercase tracking-widest">
            Solana SPL Token
          </span>
          <span className="text-[#8F9D93]">6 Decimals · Non-Custodial Utility</span>
        </div>

        <h1 className="mt-4 font-display text-3xl font-bold tracking-tight text-[#E5E9E4] sm:text-4xl">
          {live.ticker} Ecosystem Token
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#9AA89E]">
          Deterministic on-chain standing across Veyoph GPU checkout, Private Compute
          Desk fee tiers, autonomous Agent API throughput, staking, and protocol
          governance on Solana Mainnet.
        </p>

        <div className="mt-6 border border-[#26382D] bg-[#060907] p-4 sm:p-5">
          <div className="font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]">
            Official Solana Mint Address
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-4">
            <span
              id="raw-ca"
              className="break-all font-mono text-sm font-medium text-[#5CE898] sm:text-base"
            >
              {live.ca}
            </span>
            <CopyContractButton contractAddress={live.ca} />
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <a
              href={live.buyUrl}
              target="_blank"
              rel="noopener"
              className="inline-flex items-center gap-2 border border-[#19A35B] bg-[#146B45] px-4 py-2.5 font-mono text-xs font-semibold text-[#E5E9E4] transition hover:bg-[#19A35B] hover:text-[#060907]"
            >
              <span>{live.buyLabel}</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
            <a
              href={live.explorerUrl}
              target="_blank"
              rel="noopener"
              className="inline-flex items-center gap-2 border border-[#26382D] bg-[#101B14] px-4 py-2.5 font-mono text-xs text-[#E5E9E4] transition hover:border-[#5CE898]"
            >
              <span>Verify on Solscan</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
            <Link
              href="/utility"
              className="inline-flex items-center gap-2 border border-[#26382D] bg-[#0C120E] px-4 py-2.5 font-mono text-xs text-[#9AA89E] transition hover:border-[#5CE898] hover:text-[#E5E9E4]"
            >
              <span>Inspect Holder Standing</span>
            </Link>
          </div>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {VEYOPH_TIERS.map((tier) => (
            <div
              key={tier.id}
              className="border border-[#26382D] bg-[#09100C] p-4"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[#5CE898]">
                  {tier.shortLabel}
                </span>
                <ShieldCheck className="h-4 w-4 text-[#51B67C]" />
              </div>
              <div className="mt-2 font-mono text-lg font-semibold text-[#E5E9E4]">
                {tier.minTokens === 0
                  ? "0+"
                  : `${tier.minTokens.toLocaleString("en-US")}+`}{" "}
                {live.ticker}
              </div>
              <div className="mt-2 space-y-1 font-mono text-xs text-[#8F9D93]">
                <div>Desk Fee: {formatBpsPercent(tier.deskFeeBps)}</div>
                <div>Agent Read: {tier.agentReadRpm} RPM</div>
                <div>Broker Quota: {tier.brokerLimit15m} / 15m</div>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-6 border-t border-[#1D2B22] pt-4 font-mono text-xs text-[#8F9D93]">
          Direct {live.ticker} GPU checkout applies an extra{" "}
          {formatBpsPercent(SPL_SETTLEMENT_REBATE_BPS)} settlement rebate on top of
          your active holder tier.
        </div>
      </div>
    </div>
  );
}
