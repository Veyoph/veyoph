import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  Calculator,
  Coins,
  Cpu,
  KeyRound,
  Layers,
  Lock,
  Network,
  ShieldCheck,
  Terminal,
  Vote,
} from "lucide-react";
import { GovernanceTerminal } from "@/components/governance/governance-terminal";
import { CopyContractButton } from "@/components/token/copy-contract-button";
import { TokenUtilityInspector } from "@/components/token/token-utility-inspector";
import { UtilityModeWrapper } from "@/components/token/utility-mode-wrapper";
import { EcosystemStackSection } from "@/components/ecosystem/ecosystem-stack-section";
import { TreasuryTransparencySection } from "@/components/utility/treasury-transparency-section";
import { getServerSession } from "@/lib/auth/siwe";
import { getGovernanceOverview } from "@/lib/governance/service";
import { getMarketData } from "@/lib/providers/market-service";
import { PROVIDER_CATALOG } from "@/lib/providers/types";
import { solscanAccountUrl, VEYOPH_STAKING_PROGRAM_ID } from "@/lib/solana";
import { resolveLiveTokenConfig } from "@/lib/token";
import { formatBpsPercent, formatTokenAmount, VEYOPH_TIERS } from "@/lib/token-utility";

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
    title: `Platform & ${live.ticker} Utility | Veyoph on Solana`,
    description: `Verified ${live.ticker} compute tiers on Solana Mainnet: OTC queue priority, up to 100% Desk fee rebates, per-second staking, and expanded Agent API throughput.`,
  };
}

const NORMALIZATION_CATEGORIES = [
  {
    category: "dedicated_instance",
    label: "Dedicated Machine",
    providers: "Vast.ai",
    precision: "Confirmed Offer",
    characteristics:
      "Individual verified host bundles with reported reliability scores, exact CPU/RAM ratios, storage surcharges, and bandwidth pricing.",
  },
  {
    category: "secure_pod",
    label: "Secure Pod",
    providers: "Runpod",
    precision: "Catalog Starting",
    characteristics:
      "Managed containerized pods deployed inside Tier-3/Tier-4 enterprise data centers with persistent volume attachment.",
  },
  {
    category: "community_pod",
    label: "Community Pod",
    providers: "Runpod",
    precision: "Catalog Starting",
    characteristics:
      "Distributed peer-hosted GPU containers offering lower hourly entry rates for stateless inference and batch jobs.",
  },
  {
    category: "cloud_vm",
    label: "Cloud GPU VM",
    providers:
      "Cudo Compute, Vultr, Lambda, Crusoe, Scaleway, Hyperstack, Massed Compute, Paperspace, Denvr, Verda, DigitalOcean",
    precision: "Confirmed / Catalog",
    characteristics:
      "Full virtual machines with dedicated GPU passthrough, guaranteed vCPU/RAM allocations, public IPv4 routing, and OS-level root SSH.",
  },
  {
    category: "bare_metal",
    label: "Bare Metal Cluster",
    providers: "Vultr Cloud GPU, Crusoe, Boost Run",
    precision: "Confirmed / Catalog",
    characteristics:
      "Single-tenant multi-GPU physical servers (such as 8x H100 or 8x B200 HGX nodes) with zero hypervisor virtualization overhead.",
  },
  {
    category: "decentralized_lease",
    label: "Compute Lease",
    providers: "Akash Network",
    precision: "Confirmed Offer",
    characteristics:
      "Permissionless reverse-auction container leases priced in USD/hr with live cluster unit availability telemetry.",
  },
  {
    category: "interruptible_spot",
    label: "Interruptible / Spot",
    providers: "Vast.ai, Vultr, Excess Supply",
    precision: "Confirmed Offer",
    characteristics:
      "Preemptible or bid-based capacity isolated from default dedicated searches so mission-critical training runs never accidentally select spot nodes.",
  },
];

export default async function UtilityPage() {
  const liveToken = resolveLiveTokenConfig();
  if (!liveToken.isLaunched || !liveToken.ca) {
    redirect("/market");
  }

  const session = await getServerSession().catch(() => null);

  const [market, governanceOverview] = await Promise.all([
    getMarketData({
      availability: "available_only",
      productCategory: "all_dedicated",
      limit: 150,
    }),
    getGovernanceOverview({
      viewerWallet: session?.walletAddress ?? null,
      isAdmin: session?.isAdmin ?? false,
    }),
  ]);

  const actorPillars = [
    {
      code: "ACTOR 01",
      icon: Cpu,
      title: "AI Engineering & Research Teams",
      subtitle: "Multi-cloud discovery, hardware sizing, and TCO precision",
      points: [
        "Compare normalized $/GPU/hr rates across Vast.ai, Runpod, Cudo Compute, Vultr, Akash Network, Lambda, Crusoe, Scaleway, Hyperstack, Massed Compute, Paperspace, Denvr, Verda, DigitalOcean, Boost Run, and Excess Supply in one terminal.",
        "Eliminate pricing distortion: confirmed rentable host offers are strictly separated from catalog pod starting rates and interruptible spot capacity.",
        "Model full run budgets deterministically including GPU-hours, prorated persistent storage (730h billing month), and network egress.",
        `Scale AI Compute Broker workload evaluations from 30 up to 300 queries per 15m window through verified on-chain ${liveToken.ticker} standing.`,
      ],
      ctaLabel: "Open GPU Market",
      ctaHref: "/market",
    },
    {
      code: "ACTOR 02",
      icon: Lock,
      title: "Confidential & Institutional Buyers",
      subtitle: `Sealed ceiling budgets, priority sourcing, and ${liveToken.ticker} fee rebates`,
      points: [
        "Authenticate via gasless Ed25519 Sign-In With Solana (SIWS) without email registration or password databases.",
        "Seal maximum budget ceilings and confidential technical notes client-side in your browser using WebCrypto AES-256-GCM and salted SHA-256 commitments, wrapped at rest in server AES-256-GCM.",
        `Unlock Priority Batch, Dedicated Sourcing, or Direct Allocation queues and up to 100% OTC coordination fee waivers with ${liveToken.ticker}.`,
        `Select ${liveToken.ticker}, USDC, SOL, or direct USD settlement rails and receive verified HTTPS quotes inside an isolated personal dashboard.`,
      ],
      ctaLabel: "Open Private Desk",
      ctaHref: "/desk",
    },
    {
      code: "ACTOR 03",
      icon: Bot,
      title: "Autonomous AI Agents & Harnesses",
      subtitle: "Deterministic market intelligence & x402 execution via REST & MCP",
      points: [
        "Query structured JSON endpoints (/api/v1/agent/models, /offers, /calculate, /status) documented by an OpenAPI 3.1 schema.",
        `Supply X-Veyoph-Wallet headers backed by on-chain ${liveToken.ticker} on Solana Mainnet to scale throughput from 60 up to 600 req/min (900 req/min on /calculate).`,
        "Attach local LLM agents in Cursor, Claude Desktop, or custom Python/Node runners via the included JSON-RPC 2.0 stdio MCP server.",
        "Enforce strict non-custodial safety: discovery endpoints cannot spend funds, while /execute requires verified on-chain Solana x402 settlement.",
      ],
      ctaLabel: "Agent API Reference",
      ctaHref: "/docs#agent-api",
    },
  ];

  return (
    <UtilityModeWrapper governanceOverview={governanceOverview}>
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        {/* Page Header */}
        <div className="page-masthead border-b border-[#146B45] pb-12">
          <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-[#51B67C]">
            <Layers className="h-3.5 w-3.5" />
            Infrastructure Capabilities &amp; {liveToken.ticker} Token Mechanics
          </div>
          <h1 className="mt-3 font-display text-4xl font-semibold tracking-[-0.03em] text-[#E5E9E4] sm:text-5xl">
            Platform &amp; {liveToken.ticker} Utility
          </h1>
          <p className="mt-3 max-w-3xl text-base leading-relaxed text-[#8F9D93]">
            Veyoph operates as a privacy-first intelligence, normalization, and
            confidential procurement layer above fragmented GPU clouds. Baseline
            market discovery remains open and non-custodial, while{" "}
            <strong className="text-[#E5E9E4]">{liveToken.ticker}</strong> on
            Solana Mainnet powers verified OTC queue priority, coordination fee
            rebates, ecosystem settlement discounts, and autonomous agent
            throughput scaling.
          </p>

          {/* Live Telemetry Strip */}
          <div className="mt-8 grid grid-cols-2 gap-4 rounded-[2px] border border-[#26382D] bg-[#0C120E] p-4 sm:grid-cols-4">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-[#65736A]">
                Integrated Providers
              </div>
              <div className="mt-1 font-mono text-lg font-semibold text-[#E5E9E4] tabular-nums">
                {Object.keys(PROVIDER_CATALOG).length} Clouds{" "}
                <span className="text-xs font-normal text-[#51B67C]">
                  ({market.summary.connectedProviders} live)
                </span>
              </div>
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-[#65736A]">
                Indexed Offers
              </div>
              <div className="mt-1 font-mono text-lg font-semibold text-[#51B67C] tabular-nums">
                {market.summary.totalOffers}
              </div>
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-[#65736A]">
                GPU Architectures
              </div>
              <div className="mt-1 font-mono text-lg font-semibold text-[#E5E9E4] tabular-nums">
                {market.availableModels.length} Models
              </div>
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-[#65736A]">
                Ecosystem Token &amp; Chain
              </div>
              <div className="mt-1 font-mono text-sm font-semibold text-[#51B67C]">
                {liveToken.ticker} · Solana Mainnet
              </div>
            </div>
          </div>
        </div>

        {/* 01 / Token Utility, Contract Plate, Live Inspector & Tier Schedule */}
        <section id="token-standing" className="mt-14 scroll-mt-24">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
            <div>
              <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-[#51B67C]">
                <Coins className="h-3.5 w-3.5" />
                01 / {liveToken.ticker} Tokenomics &amp; On-Chain Standing
              </div>
              <h2 className="mt-2 font-display text-3xl font-semibold tracking-[-0.02em] text-[#E5E9E4]">
                Verified Compute Standing on Solana Mainnet
              </h2>
              <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#8F9D93]">
                Every authenticated session, Private Compute Desk order, AI
                Broker query, and Agent API call resolves live SPL token account
                balances directly against Solana Mainnet RPC across both your
                wallet and the{" "}
                <Link href="/stake" className="text-[#51B67C] underline">
                  Veyoph Staking Vault
                </Link>{" "}
                (1,000,000,000 <strong className="text-[#E5E9E4]">{liveToken.ticker}</strong>{" "}
                fixed supply, 6 decimals). Staked{" "}
                <strong className="text-[#E5E9E4]">{liveToken.ticker}</strong>{" "}
                counts 100% toward all platform tiers while earning continuous
                per-second rewards. Settling Desk orders in{" "}
                <strong className="text-[#51B67C]">{liveToken.ticker}</strong>{" "}
                grants an additional 0.15% fee rebate on top of holder tier
                standing.
              </p>
            </div>
          </div>

          <div className="mt-6">
            {/* VEYOPH_UTILITY_TOKEN_START */}
            <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-5 sm:col-span-2">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <div className="inline-flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-widest text-[#51B67C]">
                    <span className="h-1.5 w-1.5 bg-[#51B67C]" aria-hidden="true" />
                    {liveToken.ticker} · Solana Mainnet (SPL)
                  </div>
                  <div className="mt-1 font-display text-lg font-semibold text-[#E5E9E4]">
                    Official Veyoph Ecosystem SPL Mint
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <a
                    href={liveToken.buyUrl}
                    target="_blank"
                    rel="noopener"
                    className="inline-flex items-center gap-2 rounded-[2px] border border-[#51B67C] bg-[#16834B] px-4 py-2 font-mono text-xs font-semibold uppercase tracking-wider text-[#060907] transition-colors hover:bg-[#51B67C]"
                  >
                    {liveToken.buyLabel}
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                  <a
                    href={liveToken.explorerUrl}
                    target="_blank"
                    rel="noopener"
                    className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#26382D] bg-[#060907] px-3.5 py-2 font-mono text-xs uppercase tracking-wider text-[#E5E9E4] transition-colors hover:border-[#51B67C] hover:text-[#51B67C]"
                  >
                    Solscan
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-[#26382D] pt-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono text-[10px] uppercase tracking-widest text-[#65736A]">
                    SPL Mint (CA)
                  </span>
                  <span className="raw-ca select-all break-all font-mono text-xs text-[#E5E9E4]">
                    {liveToken.ca}
                  </span>
                </div>
                <CopyContractButton contractAddress={liveToken.ca} />
              </div>
            </div>
            {/* VEYOPH_UTILITY_TOKEN_END */}

            {/* On-Chain Staking Vault Callout */}
            <div className="mt-4 rounded-[2px] border border-[#16834B] bg-[#08110C] p-5">
              <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                <div>
                  <div className="inline-flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#51B67C]">
                    <Coins className="h-3.5 w-3.5" />
                    On-Chain {liveToken.ticker} Staking · Zero Lockup · Full Tier Preservation
                  </div>
                  <div className="mt-1 font-display text-lg font-semibold text-[#E5E9E4]">
                    Stake {liveToken.ticker} on Solana Mainnet Without Losing Desk Fee Rebates or API Quotas
                  </div>
                  <p className="mt-1.5 max-w-3xl text-xs leading-relaxed text-[#8F9D93]">
                    Continuous per-second rewards distributed through the
                    non-custodial Anchor staking program. Withdraw anytime with
                    zero penalty while your combined{" "}
                    <code className="text-[#51B67C]">Wallet + Staked</code>{" "}
                    balance unlocks up to <strong className="text-[#E5E9E4]">0.00%</strong>{" "}
                    Desk fees and <strong className="text-[#E5E9E4]">600 RPM</strong>{" "}
                    Agent API throughput.
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                  <Link
                    href="/stake"
                    className="inline-flex items-center gap-2 rounded-[2px] border border-[#51B67C] bg-[#16834B] px-4 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#060907] transition-colors hover:bg-[#51B67C]"
                  >
                    Open Staking Terminal
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <a
                    href={solscanAccountUrl(VEYOPH_STAKING_PROGRAM_ID)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#26382D] bg-[#060907] px-3.5 py-2.5 font-mono text-xs uppercase tracking-wider text-[#E5E9E4] transition-colors hover:border-[#51B67C] hover:text-[#51B67C]"
                  >
                    Staking Program
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            </div>
          </div>

          <TokenUtilityInspector
            buyUrl={liveToken.buyUrl}
            contractAddress={liveToken.ca}
          />

          {/* 4-Tier Schedule Matrix */}
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {VEYOPH_TIERS.map((tier) => {
              const isHighlighted =
                tier.id === "priority" || tier.id === "institutional";
              return (
                <div
                  key={tier.id}
                  className={`plate-corners flex flex-col justify-between rounded-[2px] border p-5 ${
                    isHighlighted
                      ? "border-[#16834B] plate-card"
                      : "border-[#26382D] bg-[#0C120E]"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between border-b border-[#26382D] pb-3 font-mono text-[10px] uppercase tracking-widest">
                      <span className="text-[#51B67C]">{tier.code}</span>
                      <span className="text-[#8F9D93]">
                        {tier.supplySharePct} supply
                      </span>
                    </div>

                    <h3 className="mt-3.5 font-display text-xl font-semibold text-[#E5E9E4]">
                      {tier.label}
                    </h3>
                    <div className="mt-1 font-mono text-sm font-semibold text-[#51B67C] tabular-nums">
                      {tier.minTokens === 0
                        ? `0 ${liveToken.ticker} (Baseline)`
                        : `${formatTokenAmount(tier.minTokens)}+ ${liveToken.ticker}`}
                    </div>

                    <div className="mt-4 space-y-1.5 rounded-[2px] border border-[#26382D] bg-[#060907] p-3 font-mono text-[11px]">
                      <div className="flex justify-between">
                        <span className="text-[#65736A]">Desk Queue</span>
                        <span className="text-[#E5E9E4]">{tier.deskQueueLabel}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#65736A]">OTC Base Fee</span>
                        <span className="text-[#51B67C] tabular-nums">
                          {formatBpsPercent(tier.deskFeeBps)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#65736A]">AI Broker</span>
                        <span className="text-[#E5E9E4] tabular-nums">
                          {tier.brokerLimit15m} / 15m
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#65736A]">Agent API</span>
                        <span className="text-[#E5E9E4] tabular-nums">
                          {tier.agentReadRpm} RPM
                        </span>
                      </div>
                    </div>

                    <ul className="mt-4 space-y-2 text-xs leading-relaxed text-[#8F9D93]">
                      {tier.perks.map((perk) => (
                        <li key={perk} className="flex items-start gap-2">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 bg-[#51B67C]" />
                          <span>{perk}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 02 / Live On-Chain Holder Governance */}
        <section id="governance" className="mt-16 scroll-mt-24 border-t border-[#26382D] pt-14">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
            <div>
              <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-[#51B67C]">
                <Vote className="h-3.5 w-3.5" />
                02 / On-Chain Holder Governance
              </div>
              <h2 className="mt-2 font-display text-3xl font-semibold tracking-[-0.02em] text-[#E5E9E4]">
                Gasless Ed25519 Voting (Wallet + Staked {liveToken.ticker})
              </h2>
              <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#8F9D93]">
                Every <strong className="text-[#E5E9E4]">{liveToken.ticker}</strong>{" "}
                token carries <strong className="text-[#51B67C]">1 vote</strong>{" "}
                across protocol proposals, combining 100% of your liquid wallet
                balance with 100% of staked tokens. Ballots are signed gaslessly
                via Ed25519 and re-synced live against Solana Mainnet RPC so
                transferred tokens cannot vote twice.
              </p>
            </div>
            <Link
              href="/vote"
              className="inline-flex shrink-0 items-center gap-2 rounded-[2px] border border-[#51B67C] bg-[#0C442C] px-4 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#E5E9E4] transition-colors hover:bg-[#16834B]"
            >
              Full Governance Terminal
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <GovernanceTerminal initialOverview={governanceOverview} compact />
        </section>

        {/* 03 / Utility by Actor */}
        <section className="mt-16 border-t border-[#26382D] pt-14">
          <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#51B67C]">
            03 / Multi-Actor Utility
          </div>
          <h2 className="mt-2 font-display text-3xl font-semibold tracking-[-0.02em] text-[#E5E9E4]">
            Concrete Value Across Three Operational Roles
          </h2>

          <div className="mt-8 grid gap-6 lg:grid-cols-3">
            {actorPillars.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div
                  key={pillar.code}
                  className="flex flex-col justify-between rounded-[2px] border border-[#26382D] bg-[#0C120E] p-6"
                >
                  <div>
                    <div className="flex items-center justify-between border-b border-[#26382D] pb-4">
                      <span className="font-mono text-[11px] uppercase tracking-widest text-[#51B67C]">
                        {pillar.code}
                      </span>
                      <Icon className="h-4 w-4 text-[#51B67C]" />
                    </div>
                    <h3 className="mt-4 font-display text-xl font-semibold text-[#E5E9E4]">
                      {pillar.title}
                    </h3>
                    <p className="mt-1 font-mono text-xs text-[#65736A]">
                      {pillar.subtitle}
                    </p>
                    <ul className="mt-5 space-y-3 text-xs leading-relaxed text-[#8F9D93]">
                      {pillar.points.map((pt) => (
                        <li key={pt} className="flex items-start gap-2">
                          <span className="mt-1 h-1.5 w-1.5 shrink-0 bg-[#51B67C]" />
                          <span>{pt}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-6 border-t border-[#26382D] pt-4">
                    <Link
                      href={pillar.ctaHref}
                      className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-[#51B67C] hover:text-[#E5E9E4]"
                    >
                      {pillar.ctaLabel}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 04 / Dual Execution Model */}
        <section className="mt-16 border-t border-[#26382D] pt-14">
          <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#51B67C]">
            04 / Procurement Execution Architecture
          </div>
          <h2 className="mt-2 font-display text-3xl font-semibold tracking-[-0.02em] text-[#E5E9E4]">
            How Users Acquire Compute Through Veyoph
          </h2>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#8F9D93]">
            Veyoph provides two complementary execution paths depending on
            whether your team needs immediate self-serve deployment or
            confidential multi-GPU cluster sourcing.
          </p>

          <div className="mt-8 grid gap-6 lg:grid-cols-2">
            {/* Path A */}
            <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-6">
              <div className="flex items-center justify-between">
                <span className="rounded-[2px] border border-[#16834B] bg-[#0C442C]/50 px-2.5 py-1 font-mono text-[10px] uppercase tracking-widest text-[#51B67C]">
                  Track A · Instant Self-Serve Routing
                </span>
                <Network className="h-4 w-4 text-[#51B67C]" />
              </div>
              <h3 className="mt-4 font-display text-2xl font-semibold text-[#E5E9E4]">
                Non-Custodial Direct Provider &amp; Crypto Execution
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#8F9D93]">
                Designed for on-demand single-GPU and 1x to 8x node deployments
                where speed and zero custodial balance risk are paramount.
              </p>

              <ol className="mt-5 space-y-3 border-t border-[#26382D] pt-4 font-mono text-xs text-[#E5E9E4]">
                <li className="flex gap-3">
                  <span className="text-[#51B67C]">01.</span>
                  <span className="text-[#8F9D93]">
                    Filter live normalized inventory across 16 clouds including
                    Vast.ai, Runpod, Cudo Compute, Vultr, Akash Network, Lambda,
                    Crusoe, and Scaleway.
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="text-[#51B67C]">02.</span>
                  <span className="text-[#8F9D93]">
                    Load any offer into the Deterministic Compute Calculator to
                    verify exact GPU-hours, storage proration, and egress costs.
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="text-[#51B67C]">03.</span>
                  <span className="text-[#8F9D93]">
                    Settle Vast.ai or Vultr SSH nodes directly on Solana Mainnet
                    in USDC, SOL, NVDAx, or {liveToken.ticker}, or open the
                    verified upstream provider console directly.
                  </span>
                </li>
              </ol>

              <div className="mt-6">
                <Link
                  href="/market"
                  className="inline-flex items-center gap-2 rounded-[2px] border border-[#16834B] bg-[#0C442C] px-4 py-2.5 font-mono text-xs uppercase tracking-wider text-[#E5E9E4] hover:bg-[#16834B]"
                >
                  Launch Market Terminal
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>

            {/* Path B */}
            <div className="rounded-[2px] border border-[#16834B] bg-[#0C120E] p-6">
              <div className="flex items-center justify-between">
                <span className="rounded-[2px] border border-[#16834B] bg-[#16834B] px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-widest text-[#060907]">
                  Track B · Confidential OTC Procurement
                </span>
                <ShieldCheck className="h-4 w-4 text-[#51B67C]" />
              </div>
              <h3 className="mt-4 font-display text-2xl font-semibold text-[#E5E9E4]">
                Private Compute Desk Order Execution
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#8F9D93]">
                Built for reserved multi-node clusters, custom durations, and
                teams that cannot broadcast target budgets or model architectures
                on public order books.
              </p>

              <ol className="mt-5 space-y-3 border-t border-[#26382D] pt-4 font-mono text-xs text-[#E5E9E4]">
                <li className="flex gap-3">
                  <span className="text-[#51B67C]">01.</span>
                  <span className="text-[#8F9D93]">
                    Sign in gaslessly via Ed25519 SIWS on Solana, select your
                    settlement rail (<strong className="text-[#51B67C]">{liveToken.ticker}</strong>,
                    USDC, SOL, or USD), and submit encrypted specs on{" "}
                    <strong className="text-[#E5E9E4]">/desk</strong>.
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="text-[#51B67C]">02.</span>
                  <span className="text-[#8F9D93]">
                    Veyoph verifies your on-chain{" "}
                    <strong className="text-[#E5E9E4]">{liveToken.ticker}</strong>{" "}
                    tier automatically, locks in your OTC fee rebate (down to
                    0.00%), and routes the order without exposing your budget
                    ceiling.
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="text-[#51B67C]">03.</span>
                  <span className="text-[#8F9D93]">
                    Review and accept verified quotes inside{" "}
                    <strong className="text-[#E5E9E4]">/dashboard</strong> to
                    proceed to the locked allocation link.
                  </span>
                </li>
              </ol>

              <div className="mt-6">
                <Link
                  href="/desk"
                  className="inline-flex items-center gap-2 rounded-[2px] border border-[#16834B] bg-[#16834B] px-4 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#060907] hover:bg-[#51B67C]"
                >
                  Submit Confidential Request
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* 05 / Normalization Taxonomy Table */}
        <section className="mt-16 border-t border-[#26382D] pt-14">
          <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#51B67C]">
            05 / Data Integrity &amp; Schema Taxonomy
          </div>
          <h2 className="mt-2 font-display text-3xl font-semibold tracking-[-0.02em] text-[#E5E9E4]">
            Unified Multi-Cloud Offer Classification
          </h2>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#8F9D93]">
            Raw cloud APIs expose incompatible units: GiB vs MB VRAM, bare GPU
            hourly rates without mandatory host RAM, per-second serverless
            endpoints, and preemptible spot bids. Veyoph normalizes every record
            into seven explicit categories before indexing.
          </p>

          <div className="mt-6 overflow-x-auto rounded-[2px] border border-[#26382D] bg-[#060907]">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#26382D] bg-[#101B14] font-mono text-[10px] uppercase tracking-wider text-[#8F9D93]">
                  <th className="px-4 py-3">Category Key</th>
                  <th className="px-4 py-3">Classification</th>
                  <th className="px-4 py-3">Active Providers</th>
                  <th className="px-4 py-3">Price Precision</th>
                  <th className="px-4 py-3">Normalization Standard</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#26382D]">
                {NORMALIZATION_CATEGORIES.map((row) => (
                  <tr key={row.category} className="hover:bg-[#0C120E]">
                    <td className="px-4 py-3.5 font-mono text-[#51B67C]">
                      {row.category}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-[#E5E9E4]">
                      {row.label}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-[#8F9D93]">
                      {row.providers}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-[#E5E9E4]">
                      {row.precision}
                    </td>
                    <td className="px-4 py-3.5 leading-relaxed text-[#8F9D93]">
                      {row.characteristics}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* 06 / Solana Mainnet Ecosystem Alignment & Deterministic Tools */}
        <section className="mt-16 border-t border-[#26382D] pt-14">
          <div className="grid gap-8 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-[#51B67C]">
                <KeyRound className="h-3.5 w-3.5" />
                06 / Solana Mainnet Settlement Architecture
              </div>
              <h2 className="mt-2 font-display text-3xl font-semibold tracking-[-0.02em] text-[#E5E9E4]">
                Cryptographic Identity &amp; Programmable Escrow
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#8F9D93]">
                Veyoph integrates natively with{" "}
                <strong className="text-[#E5E9E4]">Solana Mainnet</strong>.
                Wallet sessions are established off-chain via Ed25519 Sign-In
                With Solana, consuming single-use server nonces in PostgreSQL
                and issuing HMAC-signed HTTP-only cookies while verifying live{" "}
                <strong className="text-[#51B67C]">{liveToken.ticker}</strong>{" "}
                SPL token balances against Solana RPC.
              </p>
              <p className="mt-3 text-sm leading-relaxed text-[#8F9D93]">
                As detailed on our{" "}
                <Link href="/roadmap" className="text-[#51B67C] underline">
                  Roadmap
                </Link>
                , this identity and{" "}
                <strong className="text-[#E5E9E4]">{liveToken.ticker}</strong>{" "}
                standing layer powers Anchor compute escrow leases and{" "}
                <code className="text-[#E5E9E4]">x402</code> autonomous agent
                settlement on Solana Mainnet.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:col-span-6">
              <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-5">
                <Calculator className="h-4 w-4 text-[#51B67C]" />
                <h3 className="mt-3 font-display text-lg font-semibold text-[#E5E9E4]">
                  Deterministic Cost Math
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-[#8F9D93]">
                  LLMs never estimate financial totals on Veyoph. Every cost and
                  OTC fee rebate breakdown in the Market, Desk, Broker, and
                  Agent API runs through audited TypeScript arithmetic.
                </p>
              </div>

              <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-5">
                <Terminal className="h-4 w-4 text-[#51B67C]" />
                <h3 className="mt-3 font-display text-lg font-semibold text-[#E5E9E4]">
                  OpenAPI 3.1 + Holder Headers
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-[#8F9D93]">
                  Autonomous agents pass{" "}
                  <code className="text-[#E5E9E4]">X-Veyoph-Wallet</code>{" "}
                  headers to verify on-chain {liveToken.ticker} tiers and scale
                  read-only API quotas up to 600 req/min (900 req/min on
                  /calculate).
                </p>
              </div>

              <div className="rounded-[2px] border border-[#16834B] bg-[#08110C] p-5 sm:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-widest text-[#51B67C]">
                      Next Step
                    </div>
                    <div className="mt-1 font-display text-lg font-semibold text-[#E5E9E4]">
                      Inspect Anchor Compute Escrow &amp; Settlement Milestones
                    </div>
                  </div>
                  <Link
                    href="/roadmap"
                    className="inline-flex items-center gap-2 rounded-[2px] border border-[#16834B] bg-[#16834B] px-4 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#060907] hover:bg-[#51B67C]"
                  >
                    View Infrastructure Roadmap
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
          <EcosystemStackSection />
          <TreasuryTransparencySection />
        </section>
      </div>
    </UtilityModeWrapper>
  );
}
