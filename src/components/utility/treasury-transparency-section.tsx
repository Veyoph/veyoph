import React from "react";
import { ArrowUpRight, CheckCircle2, ShieldCheck, Wallet } from "lucide-react";
import {
  shortenSolanaAddress,
  VEYOPH_COMPUTE_ESCROW_PROGRAM_ID,
  VEYOPH_STAKING_PROGRAM_ID,
} from "@/lib/solana";
import { OPEN_MARKET_BUYBACK_LEDGER } from "@/lib/staking/constants";
import { resolveLiveTokenConfig } from "@/lib/token";
import {
  CREATOR_FEE_ALLOCATION_BUCKETS,
  ON_CHAIN_ADDRESS_DISCLOSURES,
} from "@/lib/treasury/ledger";

export function TreasuryTransparencySection() {
  const liveToken = resolveLiveTokenConfig();
  const tokenUnit = liveToken.ticker || "SPL";

  return (
    <section
      id="treasury"
      className="mt-12 scroll-mt-24 rounded-[2px] border border-[#146B45] bg-[#060907] p-6 sm:p-8"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#26382D] pb-5">
        <div>
          <div className="inline-flex items-center gap-2 font-mono text-[11px] tracking-[0.14em] text-[#51B67C]">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>On-Chain Custody &amp; Creator Fee Transparency</span>
          </div>
          <h2 className="mt-1.5 font-display text-2xl font-semibold text-[#E5E9E4]">
            Public Treasury, Anchor Programs &amp; LP Fee Breakdown
          </h2>
          <p className="mt-2 max-w-3xl text-xs leading-relaxed text-[#8F9D93]">
            100% of user staked {tokenUnit} is held inside the deterministic
            Anchor staking vault program (
            <code className="text-[#51B67C]">
              {shortenSolanaAddress(VEYOPH_STAKING_PROGRAM_ID)}
            </code>
            ), never in an operator hot wallet. Standard 1-click GPU rentals
            settle through{" "}
            <code className="text-[#E5E9E4]">veyoph_compute_escrow</code> (
            <code className="text-[#51B67C]">
              {shortenSolanaAddress(VEYOPH_COMPUTE_ESCROW_PROGRAM_ID)}
            </code>
            ) on Solana Mainnet. Creator LP trading fees are allocated to
            protocol engineering, Vast.ai and Vultr GPU cloud liquidity pools,
            and open-market {tokenUnit} buybacks.
          </p>
        </div>

        <a
          href="/api/v1/treasury"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#146B45] bg-[#101B14] px-3.5 py-2 font-mono text-xs text-[#E5E9E4] transition-colors hover:bg-[#146B45]"
        >
          <span>JSON Feed (/api/v1/treasury)</span>
          <ArrowUpRight className="h-3.5 w-3.5 text-[#51B67C]" />
        </a>
      </div>

      {/* 1. Creator LP Fee Allocation Breakdown */}
      <div className="mt-6">
        <div className="mb-3 flex items-center gap-2 font-mono text-xs font-semibold text-[#E5E9E4]">
          <Wallet className="h-3.5 w-3.5 text-[#51B67C]" />
          <span>Creator LP Trading Fee &amp; Treasury Allocation</span>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          {CREATOR_FEE_ALLOCATION_BUCKETS.map((bucket) => (
            <div
              key={bucket.id}
              className="flex flex-col justify-between rounded-[2px] border border-[#26382D] bg-[#101B14] p-4"
            >
              <div>
                <div className="font-mono text-[11px] text-[#51B67C]">
                  {bucket.status}
                </div>
                <div className="mt-1 font-display text-sm font-semibold text-[#E5E9E4]">
                  {bucket.title}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[#8F9D93]">
                  {bucket.summary}
                </p>
              </div>
              <div className="mt-3 border-t border-[#26382D] pt-2.5 font-mono text-[11px] text-[#8F9D93]">
                {bucket.verifiableProof}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 2. Verified Anchor Programs vs Operational Wallets */}
      <div className="mt-7">
        <div className="mb-3 flex items-center gap-2 font-mono text-xs font-semibold text-[#E5E9E4]">
          <CheckCircle2 className="h-3.5 w-3.5 text-[#51B67C]" />
          <span>
            Verified Anchor Programs vs. Operational Wallets (Solana Mainnet)
          </span>
        </div>

        <div className="overflow-x-auto rounded-[2px] border border-[#26382D] bg-[#0C120E]">
          <table className="w-full border-collapse text-left font-mono text-xs">
            <thead>
              <tr className="border-b border-[#26382D] bg-[#101B14] text-[11px] text-[#8F9D93]">
                <th className="px-4 py-3 font-normal">Role &amp; Label</th>
                <th className="px-4 py-3 font-normal">Type</th>
                <th className="px-4 py-3 font-normal">Address</th>
                <th className="px-4 py-3 font-normal">Custody Scope</th>
                <th className="px-4 py-3 text-right font-normal">Verify</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1D2B22]">
              {ON_CHAIN_ADDRESS_DISCLOSURES.map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-3.5 font-semibold text-[#E5E9E4]">
                    {item.label}
                  </td>
                  <td className="px-4 py-3.5">
                    {item.entityKind === "verified_program" ? (
                      <span className="inline-flex rounded-[2px] border border-[#146B45] bg-[#101B14] px-2 py-0.5 text-[11px] text-[#51B67C]">
                        Anchor Program
                      </span>
                    ) : (
                      <span className="inline-flex rounded-[2px] border border-[#26382D] bg-[#060907] px-2 py-0.5 text-[11px] text-[#8F9D93]">
                        Operational Wallet (0 user stake)
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-[11px] text-[#E5E9E4]">
                    {item.address}
                  </td>
                  <td className="max-w-sm px-4 py-3.5 font-sans text-xs leading-relaxed text-[#8F9D93]">
                    {item.custodySummary}
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    <a
                      href={item.explorerUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#51B67C] hover:underline"
                    >
                      <span>Solscan</span>
                      <ArrowUpRight className="h-3 w-3" />
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. Verifiable On-Chain Buyback Ledger (rendered once executed) */}
      {OPEN_MARKET_BUYBACK_LEDGER.length > 0 && (
        <div className="mt-6 rounded-[2px] border border-[#26382D] bg-[#101B14] p-4">
          <div className="mb-2.5 font-mono text-xs font-semibold text-[#E5E9E4]">
            Executed On-Chain Buybacks Funded From Treasury
          </div>
          <div className="divide-y divide-[#26382D] font-mono text-xs">
            {OPEN_MARKET_BUYBACK_LEDGER.map((tx) => (
              <div
                key={tx.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
              >
                <div>
                  <span className="text-[#51B67C]">{tx.label}</span>
                  <span className="ml-2 text-[#8F9D93]">
                    ({tx.displayTimestampUtc})
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-semibold text-[#E5E9E4]">
                    {tx.amountFormatted} {tokenUnit}
                  </span>
                  <a
                    href={tx.explorerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#51B67C] hover:underline"
                  >
                    <span>
                      {tx.txHash.slice(0, 10)}...{tx.txHash.slice(-6)}
                    </span>
                    <ArrowUpRight className="h-3 w-3" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
