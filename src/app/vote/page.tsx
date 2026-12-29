import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight, Coins } from "lucide-react";
import { GovernanceTerminal } from "@/components/governance/governance-terminal";
import { CopyContractButton } from "@/components/token/copy-contract-button";
import { getServerSession } from "@/lib/auth/siwe";
import { getGovernanceOverview } from "@/lib/governance/service";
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
    title: `${live.ticker} Governance & Voting | Veyoph on Solana`,
    description: `Gasless Ed25519 signed holder governance on Solana Mainnet. Vote on GPU cloud integrations, staking epochs, and fee routing with 100% of your liquid wallet and staked ${live.ticker} balance.`,
  };
}

export default async function VotePage() {
  const live = resolveLiveTokenConfig();
  if (!live.isLaunched || !live.ca) {
    redirect("/market");
  }

  const session = await getServerSession().catch(() => null);
  const initialOverview = await getGovernanceOverview({
    viewerWallet: session?.walletAddress ?? null,
    isAdmin: session?.isAdmin ?? false,
  });

  return (
    <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
      <header className="text-center">
        <div className="font-mono text-[11px] uppercase tracking-[0.24em] text-[#51B67C]">
          Solana Mainnet · Holder Governance
        </div>
        <h1 className="mt-4 font-display text-4xl font-semibold tracking-[-0.03em] text-[#E5E9E4] sm:text-5xl">
          {live.ticker} Governance
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-[#8F9D93]">
          Shape GPU provider priorities, staking vault epochs, and fee mechanics
          with gasless Ed25519 ballots. Both your wallet balance and{" "}
          <Link href="/stake" className="text-[#51B67C] hover:underline">
            staked {live.ticker}
          </Link>{" "}
          count 100% toward voting weight and re-sync live on-chain.
        </p>
      </header>

      <GovernanceTerminal initialOverview={initialOverview} />

      <div className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-[8px] border border-[#16211A] bg-[#080C0A] px-6 py-4 font-mono text-xs text-[#65736A]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 uppercase tracking-wider text-[#7E8C82]">
            <Coins className="h-3.5 w-3.5 text-[#51B67C]" />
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
