import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight } from "lucide-react";
import { StakingTerminal } from "@/components/staking/staking-terminal";
import { CopyContractButton } from "@/components/token/copy-contract-button";
import { getStakingSnapshot } from "@/lib/staking/service";
import { resolveLiveTokenConfig } from "@/lib/token";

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
    title: `${live.ticker} Staking & Vault | Veyoph on Solana`,
    description: `Flexible on-chain ${live.ticker} staking on Solana Mainnet with continuous per-second rewards, zero lockup, and 100% platform utility tier preservation.`,
  };
}

export default async function StakePage() {
  const live = resolveLiveTokenConfig();
  if (!live.isLaunched || !live.ca) {
    redirect("/market");
  }

  const initialSnapshot = await getStakingSnapshot();

  return (
    <div className="mx-auto max-w-4xl px-5 py-16 sm:px-8 lg:py-24">
      <header className="text-center">
        <div className="font-mono text-[11px] uppercase tracking-[0.24em] text-[#51B67C]">
          Solana Mainnet · Staking Vault
        </div>
        <h1 className="mt-4 font-display text-4xl font-semibold tracking-[-0.03em] text-[#E5E9E4] sm:text-5xl">
          {live.ticker} Staking
        </h1>
        <p className="mx-auto mt-4 max-w-lg text-base leading-relaxed text-[#8F9D93]">
          Continuous per-second rewards with zero lockup. Staked balances count
          100% toward your platform tier and{" "}
          <Link href="/vote" className="text-[#51B67C] hover:underline">
            {live.ticker} Governance
          </Link>{" "}
          voting weight.
        </p>
      </header>

      <StakingTerminal initialSnapshot={initialSnapshot} />

      <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-[8px] border border-[#16211A] bg-[#080C0A] px-6 py-4 font-mono text-xs text-[#65736A]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="uppercase tracking-wider text-[#7E8C82]">
            {live.ticker} Mint:
          </span>
          <span className="select-all break-all text-[#9AA89E]">{live.ca}</span>
          <CopyContractButton contractAddress={live.ca} />
        </div>

        <div className="flex items-center gap-4">
          <a
            href={live.buyUrl}
            target="_blank"
            rel="noopener"
            className="inline-flex items-center gap-1.5 text-[#51B67C] transition-colors hover:underline"
          >
            {live.buyLabel}
            <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
          <a
            href={live.explorerUrl}
            target="_blank"
            rel="noopener"
            className="inline-flex items-center gap-1.5 text-[#8F9D93] transition-colors hover:text-[#E5E9E4]"
          >
            Solscan
            <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
}
