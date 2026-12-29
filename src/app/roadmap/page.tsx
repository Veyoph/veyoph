import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Cpu,
  Lock,
  Milestone,
  Shield,
} from "lucide-react";
import { VEYOPH_COMPUTE_ESCROW_PROGRAM_ID } from "@/lib/solana";
import { resolveLiveTokenConfig } from "@/lib/token";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Infrastructure Roadmap · Solana Compute Settlement & ZK Enclaves | Veyoph",
  description:
    "Four-stage engineering delivery roadmap for Veyoph across 16-cloud GPU normalization, Ed25519 SIWS, Anchor compute escrow on Solana Mainnet, and hardware-attested Confidential Computing.",
  alternates: {
    canonical: "https://veyoph.fun/roadmap",
  },
};

const ARCHITECTURAL_INVARIANTS = [
  {
    icon: Shield,
    title: "Operational Honesty Over Synthetic Metrics",
    body: "Veyoph never backfills synthetic historical price charts, never mixes per-second serverless inference into hourly VM tables, and explicitly labels stale provider snapshots.",
  },
  {
    icon: Lock,
    title: "Minimized Data Retention by Default",
    body: "AI Broker Private Sessions persist zero prompt logs. Closed or cancelled Private Compute Desk requests expire automatically on a 90-day retention schedule or delete immediately on user command.",
  },
  {
    icon: Cpu,
    title: "Payment-Gated Autonomous Execution",
    body: "Discovery endpoints remain read-only while autonomous node execution (POST /api/v1/agent/execute) requires explicit on-chain Solana x402 settlement receipts and hard maxSpendUsd ceilings.",
  },
];

export default function RoadmapPage() {
  const liveToken = resolveLiveTokenConfig();
  const railLabel = liveToken.isLaunched
    ? `${liveToken.ticker}, USDC, SOL, and NVDAx`
    : "USDC, SOL, and NVDAx";

  const phases = [
    {
      phase: "PHASE 01",
      status: "OPERATIONAL",
      statusStyle: "border-[#16834B] bg-[#0C442C]/60 text-[#51B67C]",
      window: "Foundation Layer · Live",
      title: "16-Cloud GPU Index & Deterministic Cost Engine",
      summary:
        "Real-time ingestion, schema normalization, longitudinal price snapshot persistence, and deterministic TCO calculation across global GPU providers.",
      deliverables: [
        "Live adapters for Vast.ai, Runpod, Cudo Compute, Vultr Cloud GPU, Akash Network, Lambda, Crusoe, Scaleway, Hyperstack, Massed Compute, Paperspace, Denvr, Verda, DigitalOcean, Boost Run, and Shadeform.",
        "Canonical hardware normalization across Nvidia Blackwell, Hopper, Ada, Ampere, and AMD Instinct architectures.",
        "Strict separation of confirmed host offers, catalog pod starting rates, bare metal clusters, decentralized leases, and interruptible spot nodes.",
        "PostgreSQL longitudinal snapshot storage with stale-data preservation during upstream API rate limits.",
        "Deterministic compute calculator modeling GPU-hours, 730-hour prorated persistent storage, network egress, and ancillary fees.",
      ],
    },
    {
      phase: "PHASE 02",
      status: "OPERATIONAL",
      statusStyle: "border-[#16834B] bg-[#0C442C]/60 text-[#51B67C]",
      window: "Confidentiality & Agent Layer · Live",
      title: "Solana Ed25519 SIWS, Encrypted Desk & Read-Only Agent API",
      summary:
        "Cryptographic Solana wallet authentication, field-encrypted OTC compute procurement, grounded AI hardware sizing, and structured autonomous agent interfaces.",
      deliverables: [
        "Native Solana Mainnet wallet integration supporting Phantom, Solflare, and Backpack with live RPC SPL balance resolution.",
        "Gasless Ed25519 Sign-In With Solana (SIWS) with replay-proof single-use PostgreSQL nonces and HMAC-signed HTTP-only session cookies.",
        "Autonomous Non-Custodial Compute Desk with client-side WebCrypto AES-256-GCM budget sealing and instant multi-cloud quote matching.",
        "Isolated User Dashboard with local Zero-Knowledge cap verification and executable provider API provisioning commands.",
        "AI Compute Broker Private Session mode plus tiered Read-Only Agent API v1 (X-Veyoph-Wallet up to 600 RPM) and stdio MCP server.",
      ],
    },
    {
      phase: "PHASE 03",
      status: "OPERATIONAL",
      statusStyle: "border-[#16834B] bg-[#0C442C]/60 text-[#51B67C]",
      window: "Execution & Settlement Layer · Live",
      title: "Direct SSH Provisioning, Supplier Portal & Solana Mainnet Settlement",
      summary:
        "Programmable Solana Mainnet compute settlement, zero-leakage supplier sealed bidding, automated SSH container orchestration, and HTTP 402 (x402) autonomous agent execution.",
      deliverables: [
        `Automated Ed25519 SSH key injection and one-click GPU instance orchestration settled purely in ${railLabel} on Solana Mainnet.`,
        "Cryptographic Sealed-Bid Supplier Portal (/suppliers) allowing SIWS-verified operators to submit SHA-256 + Ed25519 signed quotes against anonymized RFQs with 0 bytes of buyer ceiling exposed.",
        `Programmable Anchor compute escrow program (veyoph_compute_escrow at ${VEYOPH_COMPUTE_ESCROW_PROGRAM_ID}) with separated operator role, hard 30-minute provisioning timeout cut-offs, permissionless buyer self-refunds, and elapsed-time-bounded pro-rata settlement.`,
        "HTTP 402 (x402) payment-gated autonomous execution endpoints (POST /api/v1/agent/execute) enabling AI agents to provision bounded GPU nodes under strict maxSpendUsd wallet caps.",
      ],
    },
    {
      phase: "PHASE 04",
      status: "IN PROGRESS · 2/4 LIVE",
      statusStyle: "border-[#51B67C] bg-[#0C442C]/50 text-[#51B67C]",
      window: "Verifiable Confidential Compute · Active Rollout",
      title: "ZK Solvability, Cryptographic Compute Receipts & Hardware Enclaves",
      summary:
        "Extending mathematical privacy and verifiability across buyer funding proofs, signed workload execution receipts, and hardware-attested GPU memory.",
      deliverables: [
        "LIVE: Zero-knowledge budget solvability proofs (secp256k1 Pedersen commitments + 32-bit Borromean Schnorr rings + blinded Solana liquidity attestations) on /desk, /suppliers, and /verify.",
        "LIVE: Cryptographic compute receipts (8-leaf SHA-256 Merkle tree + Ed25519 signature + selective leaf redaction) binding container digests, GPU-hours, and Solana Mainnet settlements.",
        "IN SPECIFICATION: Remote attestation verification for Nvidia H100, H200, and Blackwell Confidential Computing (CC) Trusted Execution Environments paired with AMD SEV-SNP / Intel TDX hosts.",
        "IN SPECIFICATION: Policy-driven multi-cloud failover routing for long-running distributed checkpoints across sovereign regions.",
      ],
    },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="page-masthead border-b border-[#146B45] pb-12">
        <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-[#51B67C]">
          <Milestone className="h-3.5 w-3.5" />
          Engineering Delivery &amp; Protocol Evolution
        </div>
        <h1 className="mt-3 font-display text-4xl font-semibold tracking-[-0.03em] text-[#E5E9E4] sm:text-5xl">
          Infrastructure Roadmap
        </h1>
        <p className="mt-3 max-w-3xl text-base leading-relaxed text-[#8F9D93]">
          Veyoph is engineered in four disciplined stages: starting with live
          multi-cloud price normalization and encrypted procurement workflows
          that operate today, and advancing toward programmable Solana Mainnet
          Anchor settlement and hardware-attested Confidential Computing.
        </p>
      </div>

      {/* Timeline Grid */}
      <div className="mt-12 space-y-8">
        {phases.map((item) => {
          const isLive =
            item.status === "OPERATIONAL" ||
            item.status.startsWith("IN PROGRESS");
          return (
            <section
              key={item.phase}
              className={`rounded-[2px] border p-6 sm:p-8 ${
                isLive
                  ? "border-[#16834B]/70 bg-[#0C120E]"
                  : "border-[#26382D] bg-[#0C120E]"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#26382D] pb-5">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-mono text-sm font-semibold tracking-widest text-[#51B67C]">
                    {item.phase}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-1 font-mono text-[10px] uppercase tracking-widest ${item.statusStyle}`}
                  >
                    {isLive ? (
                      <CheckCircle2 className="h-3 w-3 text-[#51B67C]" />
                    ) : (
                      <Clock className="h-3 w-3 text-[#8F9D93]" />
                    )}
                    {item.status}
                  </span>
                </div>
                <span className="font-mono text-xs text-[#65736A]">
                  {item.window}
                </span>
              </div>

              <div className="mt-6 grid gap-6 lg:grid-cols-12">
                <div className="lg:col-span-5">
                  <h2 className="font-display text-2xl font-semibold leading-tight text-[#E5E9E4]">
                    {item.title}
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-[#8F9D93]">
                    {item.summary}
                  </p>
                </div>

                <div className="lg:col-span-7">
                  <div className="font-mono text-[10px] uppercase tracking-widest text-[#65736A]">
                    Engineering Deliverables &amp; Scope
                  </div>
                  <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-[#E5E9E4]">
                    {item.deliverables.map((d) => (
                      <li
                        key={d}
                        className="flex items-start gap-2.5 rounded-[2px] border border-[#26382D] bg-[#060907] p-3"
                      >
                        <span
                          className={`mt-1 h-1.5 w-1.5 shrink-0 ${
                            isLive ? "bg-[#51B67C]" : "bg-[#65736A]"
                          }`}
                        />
                        <span className="text-[#8F9D93]">{d}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </section>
          );
        })}
      </div>

      {/* Architectural Invariants */}
      <section className="mt-16 border-t border-[#26382D] pt-14">
        <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#51B67C]">
          Engineering Invariants
        </div>
        <h2 className="mt-2 font-display text-3xl font-semibold tracking-[-0.02em] text-[#E5E9E4]">
          Security Principles Across Every Release
        </h2>

        <div className="mt-8 grid gap-6 md:grid-cols-3">
          {ARCHITECTURAL_INVARIANTS.map((inv) => {
            const Icon = inv.icon;
            return (
              <div
                key={inv.title}
                className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-6"
              >
                <Icon className="h-4 w-4 text-[#51B67C]" />
                <h3 className="mt-4 font-display text-lg font-semibold text-[#E5E9E4]">
                  {inv.title}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-[#8F9D93]">
                  {inv.body}
                </p>
              </div>
            );
          })}
        </div>

        <div className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-[2px] border border-[#26382D] bg-[#0C120E] p-6">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-widest text-[#51B67C]">
              Live Infrastructure
            </div>
            <div className="mt-1 font-display text-xl font-semibold text-[#E5E9E4]">
              Explore Operational Phase 01, Phase 02, Phase 03 &amp; Phase 04
              Modules Today
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/market"
              className="inline-flex items-center gap-2 rounded-[2px] border border-[#16834B] bg-[#16834B] px-4 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#060907] hover:bg-[#51B67C]"
            >
              Open GPU Market
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              href="/verify"
              className="inline-flex items-center gap-2 rounded-[2px] border border-[#16834B] bg-[#0C442C] px-4 py-2.5 font-mono text-xs uppercase tracking-wider text-[#E5E9E4] hover:bg-[#16834B] hover:text-[#060907]"
            >
              Phase 04 ZK &amp; Receipt Verifier
            </Link>
            <Link
              href="/suppliers"
              className="inline-flex items-center gap-2 rounded-[2px] border border-[#26382D] bg-[#060907] px-4 py-2.5 font-mono text-xs uppercase tracking-wider text-[#E5E9E4] hover:border-[#16834B]"
            >
              Supplier Portal
            </Link>
            {liveToken.isLaunched && (
              <Link
                href="/utility"
                className="inline-flex items-center gap-2 rounded-[2px] border border-[#26382D] bg-[#060907] px-4 py-2.5 font-mono text-xs uppercase tracking-wider text-[#E5E9E4] hover:border-[#16834B]"
              >
                Review Platform Utility
              </Link>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
