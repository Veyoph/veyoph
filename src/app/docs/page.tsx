import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, BookOpen, Lock, Shield, Terminal } from "lucide-react";
import { EcosystemStackSection } from "@/components/ecosystem/ecosystem-stack-section";
import {
  VEYOPH_CONTRACTS_PUBLIC_URL,
  VEYOPH_GITHUB_ORG_URL,
  VEYOPH_GITHUB_REPO_URL,
  VEYOPH_STAKING_CONTRACT_CODE_URL,
} from "@/lib/repo-links";
import {
  DEFAULT_VEYOPH_TREASURY_WALLET,
  SOLANA_NVDAX_MINT,
  SOLANA_USDC_MINT,
  VEYOPH_COMPUTE_ESCROW_OPERATOR,
  VEYOPH_COMPUTE_ESCROW_PROGRAM_ID,
  VEYOPH_STAKING_PROGRAM_ID,
  VEYOPH_STAKING_VAULT_PDA,
} from "@/lib/solana";
import { resolveLiveTokenConfig } from "@/lib/token";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Documentation · Solana Compute Escrow, Agent API & x402 | Veyoph",
  description:
    "Technical specification for Veyoph 16-cloud GPU normalization, Solana Mainnet Anchor compute escrow, Ed25519 SIWS authentication, x402 agent provisioning, and cryptographic receipts.",
  alternates: {
    canonical: "https://veyoph.fun/docs",
  },
};

export default function DocsPage() {
  const liveToken = resolveLiveTokenConfig();
  const railListLabel = liveToken.isLaunched
    ? `${liveToken.ticker}, NVDAx, USDC, or SOL`
    : "USDC, SOL, or NVDAx";

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="page-masthead border-b border-[#146B45] pb-10">
        <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-[#51B67C]">
          <BookOpen className="h-3.5 w-3.5" />
          Technical Specification &amp; Developer Reference
        </div>
        <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight text-[#E5E9E4]">
          Documentation
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#8F9D93]">
          Reference guide for the Veyoph Agent API, 16-cloud provider
          normalization, Solana Mainnet Anchor programs, role separation, and
          cryptographic verification boundaries.
        </p>

        <div className="mt-5 flex flex-wrap gap-3 font-mono text-xs">
          <a
            href="/api/v1/openapi.json"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#16834B] bg-[#0C442C] px-3.5 py-2 text-[#E5E9E4] hover:bg-[#16834B]"
          >
            OpenAPI 3.1 Specification (JSON)
            <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
          <a
            href={VEYOPH_GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#26382D] bg-[#0C120E] px-3.5 py-2 text-[#E5E9E4] hover:border-[#51B67C]"
          >
            GitHub (Veyoph/veyoph)
            <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
          <a
            href={VEYOPH_GITHUB_ORG_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#26382D] bg-[#0C120E] px-3.5 py-2 text-[#8F9D93] hover:border-[#51B67C] hover:text-[#E5E9E4]"
          >
            Org (@Veyoph)
            <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
          <Link
            href="/changelog"
            className="rounded-[2px] border border-[#26382D] bg-[#0C120E] px-3.5 py-2 text-[#E5E9E4] hover:border-[#51B67C]"
          >
            Changelog &amp; Releases
          </Link>
          <a
            href="#providers"
            className="rounded-[2px] border border-[#26382D] bg-[#0C120E] px-3.5 py-2 text-[#8F9D93] hover:text-[#E5E9E4]"
          >
            Provider Adapters (16)
          </a>
          <a
            href="#agent-api"
            className="rounded-[2px] border border-[#26382D] bg-[#0C120E] px-3.5 py-2 text-[#8F9D93] hover:text-[#E5E9E4]"
          >
            Agent API &amp; x402
          </a>
          <a
            href="#trust-model"
            className="rounded-[2px] border border-[#26382D] bg-[#0C120E] px-3.5 py-2 text-[#51B67C] hover:text-[#E5E9E4]"
          >
            Anchor Programs &amp; Trust Model
          </a>
          <a
            href="#privacy-model"
            className="rounded-[2px] border border-[#26382D] bg-[#0C120E] px-3.5 py-2 text-[#8F9D93] hover:text-[#E5E9E4]"
          >
            Security Boundaries
          </a>
        </div>
      </div>

      {/* 1. Architecture & Data Normalization */}
      <section id="providers" className="mt-10 border-b border-[#26382D] pb-10">
        <div className="font-mono text-xs uppercase tracking-widest text-[#51B67C]">
          01 / Multi-Cloud Adapters &amp; Data Normalization
        </div>
        <h2 className="mt-2 font-display text-2xl font-semibold text-[#E5E9E4]">
          Comparable Market Data Without Mixed Categories
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-[#8F9D93]">
          Veyoph ingests GPU inventory from documented external provider APIs,
          normalizes hardware specifications into a unified schema, caches
          synchronized snapshots in PostgreSQL, and records genuine longitudinal
          price observations over time.
        </p>

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-5">
            <div className="font-mono text-xs font-semibold text-[#E5E9E4]">
              Vast.ai Adapter · Direct Solana Checkout
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#8F9D93]">
              Queries verified, rentable on-demand machine bundles via{" "}
              <code className="text-[#E5E9E4]">POST /api/v0/bundles/</code>.
              Carries{" "}
              <code className="text-[#51B67C]">confirmed_offer</code> precision
              and <code className="text-[#51B67C]">dedicated_instance</code>{" "}
              classification, with direct 1-click SSH provisioning settled on
              Solana Mainnet.
            </p>
          </div>

          <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-5">
            <div className="font-mono text-xs font-semibold text-[#E5E9E4]">
              Runpod Adapter
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#8F9D93]">
              Uses{" "}
              <code className="text-[#E5E9E4]">
                GET https://api.runpod.io/v2/catalog/gpus
              </code>{" "}
              with <code className="text-[#E5E9E4]">RUNPOD_API_KEY</code> or
              public GraphQL <code className="text-[#E5E9E4]">gpuTypes</code>.
              Pod catalog starting rates are labeled{" "}
              <code className="text-[#51B67C]">catalog_starting</code> across{" "}
              <code className="text-[#51B67C]">secure_pod</code> and{" "}
              <code className="text-[#51B67C]">community_pod</code>.
            </p>
          </div>

          <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-5">
            <div className="font-mono text-xs font-semibold text-[#E5E9E4]">
              Cudo Compute Adapter
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#8F9D93]">
              Queries{" "}
              <code className="text-[#E5E9E4]">
                GET /v1/vms/machine-types
              </code>{" "}
              and <code className="text-[#E5E9E4]">/v1/vms/gpu-models</code>.
              Computes runnable 1-GPU VM hourly rates (GPU + minimum required
              vCPU + RAM + public IPv4) and free datacenter GPU stock across EU
              and North America.
            </p>
          </div>

          <div className="rounded-[2px] border border-[#16834B]/70 bg-[#0C120E] p-5">
            <div className="font-mono text-xs font-semibold text-[#E5E9E4]">
              Vultr Cloud GPU Adapter · Direct Solana Checkout
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#8F9D93]">
              Ingests{" "}
              <code className="text-[#E5E9E4]">GET /v2/plans</code> and{" "}
              <code className="text-[#E5E9E4]">/v2/plans-metal</code>, filtering
              full-GPU <code className="text-[#51B67C]">cloud_vm</code> plans
              and multi-GPU <code className="text-[#51B67C]">bare_metal</code>{" "}
              clusters while mapping global IATA datacenter codes, with direct
              Solana Mainnet crypto SSH provisioning via{" "}
              <code className="text-[#E5E9E4]">POST /v2/instances</code> and{" "}
              <code className="text-[#E5E9E4]">/v2/bare-metals</code>.
            </p>
          </div>

          <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-5">
            <div className="font-mono text-xs font-semibold text-[#E5E9E4]">
              Akash Network Adapter
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#8F9D93]">
              Queries{" "}
              <code className="text-[#E5E9E4]">
                GET https://console-api.akash.network/v1/gpu-prices
              </code>{" "}
              for live <code className="text-[#51B67C]">decentralized_lease</code>{" "}
              USD/hr market medians and real-time free vs total cluster unit
              counts.
            </p>
          </div>

          <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-5">
            <div className="font-mono text-xs font-semibold text-[#E5E9E4]">
              Lambda Cloud Adapter
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#8F9D93]">
              Queries{" "}
              <code className="text-[#E5E9E4]">
                GET https://cloud.lambda.com/api/v1/instance-types
              </code>{" "}
              when <code className="text-[#E5E9E4]">LAMBDA_API_KEY</code> is
              configured, with automatic public regional availability indexing
              when omitted.
            </p>
          </div>

          <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-5">
            <div className="font-mono text-xs font-semibold text-[#E5E9E4]">
              Crusoe Cloud Adapter
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#8F9D93]">
              Indexes live clean-energy AI cluster capacity and on-demand
              regional rates across North American facilities, linking directly
              to <code className="text-[#E5E9E4]">console.crusoecloud.com</code>.
            </p>
          </div>

          <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-5">
            <div className="font-mono text-xs font-semibold text-[#E5E9E4]">
              Scaleway Sovereign Adapter
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#8F9D93]">
              Indexes live European Sovereign AI GPU instances (H100, L40S, L4)
              across Paris and Warsaw zones with direct deep links to{" "}
              <code className="text-[#E5E9E4]">scaleway.com</code>.
            </p>
          </div>

          <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-5">
            <div className="font-mono text-xs font-semibold text-[#E5E9E4]">
              Hyperstack &amp; Massed Compute Adapters
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#8F9D93]">
              Indexes live API-first prepaid GPU virtual machines (H100, A100,
              L40, RTX A6000, RTX A4000) across Montreal, Oslo, and US Midwest
              data centers.
            </p>
          </div>

          <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-5">
            <div className="font-mono text-xs font-semibold text-[#E5E9E4]">
              Paperspace &amp; Denvr Cloud Adapters
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#8F9D93]">
              Indexes managed Linux SSH GPU machines on{" "}
              <code className="text-[#E5E9E4]">paperspace.com</code> and North
              American A100 SXM &amp; Gaudi 2 clusters on{" "}
              <code className="text-[#E5E9E4]">denvrdata.com</code>.
            </p>
          </div>

          <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-5">
            <div className="font-mono text-xs font-semibold text-[#E5E9E4]">
              Verda Cloud &amp; DigitalOcean GPU Adapters
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#8F9D93]">
              Indexes Nordic 100% renewable Blackwell B200, B300, H200, and RTX
              Pro 6000 clusters on <code className="text-[#E5E9E4]">verda.com</code>{" "}
              alongside global H200, H100, and Ada GPU Droplets on{" "}
              <code className="text-[#E5E9E4]">digitalocean.com</code>.
            </p>
          </div>

          <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-5">
            <div className="font-mono text-xs font-semibold text-[#E5E9E4]">
              Boost Run &amp; Shadeform Excess Adapters
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#8F9D93]">
              Indexes high-density US Hopper &amp; Ada clusters on{" "}
              <code className="text-[#E5E9E4]">boostrun.com</code> and verified
              datacenter excess Blackwell B200, B300, RTX Pro 6000, and RTX 5090
              supply via <code className="text-[#E5E9E4]">shadeform.ai</code>.
            </p>
          </div>
        </div>
      </section>

      {/* 2. Autonomous Agent API & x402 Execution */}
      <section id="agent-api" className="mt-10 border-b border-[#26382D] pb-10">
        <div className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-[#51B67C]">
          <Terminal className="h-3.5 w-3.5" />
          02 / Autonomous Agent API &amp; HTTP 402 (x402) Execution
        </div>
        <h2 className="mt-2 font-display text-2xl font-semibold text-[#E5E9E4]">
          Structured Discovery, Payment-Gated Execution &amp; Stateless Verification
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[#8F9D93]">
          Autonomous agents can discover GPU models, filter live normalized
          offers across all 16 connected clouds, verify synchronization
          freshness, and run deterministic rental calculations without
          authentication. Supplying{" "}
          <code className="text-[#E5E9E4]">X-Veyoph-Wallet</code> with a Solana
          Mainnet Base58 wallet scales read limits from 60 up to 600 req/min
          (and <code className="text-[#E5E9E4]">/calculate</code> up to 900
          req/min). Payment-gated GPU provisioning via{" "}
          <code className="text-[#E5E9E4]">POST /api/v1/agent/execute</code>{" "}
          never accesses caller private keys: the agent broadcasts its own
          bounded Solana Mainnet transfer or Anchor escrow deposit and submits
          the Base58 transaction signature via{" "}
          <code className="text-[#E5E9E4]">X-Payment</code>.
        </p>

        <div className="mt-6 space-y-6">
          <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <code className="font-mono text-xs font-semibold text-[#51B67C]">
                GET /api/v1/agent/models · GET /api/v1/agent/models/history
              </code>
              <span className="font-mono text-[11px] text-[#65736A]">
                Rate limit: 60 to 600 req / min
              </span>
            </div>
            <p className="mt-2 text-xs text-[#8F9D93]">
              Lists distinct normalized GPU models currently observed across
              connected providers alongside genuine recorded 15-minute, 1-hour,
              and 1-day longitudinal USD/GPU min, median, and max price buckets
              with zero synthetic backfill.
            </p>
            <pre className="mt-3 overflow-x-auto rounded-[2px] border border-[#26382D] bg-[#060907] p-3 font-mono text-xs text-[#E5E9E4]">
              {`curl -s "https://veyoph.fun/api/v1/agent/models"
curl -s "https://veyoph.fun/api/v1/agent/models/history?model=H100&window=24h&interval=15m"`}
            </pre>
          </div>

          <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <code className="font-mono text-xs font-semibold text-[#51B67C]">
                GET /api/v1/agent/offers · POST /api/v1/agent/calculate
              </code>
              <span className="font-mono text-[11px] text-[#65736A]">
                Rate limit: up to 900 req / min
              </span>
            </div>
            <p className="mt-2 text-xs text-[#8F9D93]">
              Paginated search across all normalized offers across 16 providers
              plus deterministic TCO calculations factoring GPU-hours, prorated
              730-hour storage, and network egress.
            </p>
            <pre className="mt-3 overflow-x-auto rounded-[2px] border border-[#26382D] bg-[#060907] p-3 font-mono text-xs text-[#E5E9E4]">
              {`curl -s "https://veyoph.fun/api/v1/agent/offers?model=H100&sort=price_asc&offset=0&limit=50"`}
            </pre>
          </div>

          <div className="rounded-[2px] border border-[#16834B]/70 bg-[#0C120E] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <code className="font-mono text-xs font-semibold text-[#51B67C]">
                GET /api/v1/agent/nvda-index · GET /api/v1/agent/spreads
              </code>
              <span className="font-mono text-[11px] text-[#51B67C]">
                Live Arbitrage &amp; NVDAx Silicon Index
              </span>
            </div>
            <p className="mt-2 text-xs text-[#8F9D93]">
              Returns tokenized Nvidia SPL (<code>NVDAx</code>,{" "}
              <code>{SOLANA_NVDAX_MINT}</code>) purchasing power in GPU hours
              alongside real-time per-GPU floor, median, and ceiling spreads
              across all 16 connected clouds for Nvidia B200, H200, H100 80GB,
              A100 80GB, L40S 48GB, RTX 5090, RTX 4090, and RTX 3090.
            </p>
            <pre className="mt-3 overflow-x-auto rounded-[2px] border border-[#26382D] bg-[#060907] p-3 font-mono text-xs text-[#E5E9E4]">
              {`curl -s "https://veyoph.fun/api/v1/agent/nvda-index"
curl -s "https://veyoph.fun/api/v1/agent/spreads?hours=24"`}
            </pre>
          </div>

          <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <code className="font-mono text-xs font-semibold text-[#51B67C]">
                POST /api/v1/agent/execute (HTTP 402 / x402)
              </code>
              <span className="font-mono text-[11px] text-[#51B67C]">
                Solana Mainnet Settlement
              </span>
            </div>
            <p className="mt-2 text-xs text-[#8F9D93]">
              Step 1 returns <code>HTTP 402 Payment Required</code> with an
              exact Solana Mainnet quote in {railListLabel} bounded by caller{" "}
              <code>maxSpendUsd</code>. Step 2 verifies the caller-broadcast{" "}
              <code>X-Payment</code> Solana Base58 signature or{" "}
              <code>veyoph_compute_escrow</code> deposit on-chain and provisions
              a dedicated SSH GPU container. Pass any public Docker Hub, Nvidia
              NGC, or GHCR container image in <code>dockerImage</code> plus any{" "}
              <code>hfRepo</code> (<code>owner/repo</code>) to auto-stage Hugging
              Face weights into{" "}
              <code>/workspace/models/&lt;owner&gt;/&lt;repo&gt;</code> at boot
              via Rust <code>hf_transfer</code>. Active leases can be extended
              in place with zero downtime via{" "}
              <code>POST /api/v1/agent/rentals/&#123;id&#125;/extend</code>.
            </p>
          </div>

          <div className="rounded-[2px] border border-[#16834B]/70 bg-[#0C120E] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <code className="font-mono text-xs font-semibold text-[#51B67C]">
                POST /api/v1/receipts/verify · POST /api/v1/zk/verify
              </code>
              <span className="font-mono text-[11px] text-[#51B67C]">
                Public &amp; Offline Cryptographic Verification
              </span>
            </div>
            <p className="mt-2 text-xs text-[#8F9D93]">
              Verify Ed25519 + 8-leaf SHA-256 Merkle Cryptographic Compute
              Receipts (including selectively redacted receipts) and secp256k1
              Pedersen + 32-bit Borromean Schnorr OR-ring Zero-Knowledge Budget
              Solvability Proofs either via API or interactively on{" "}
              <Link href="/verify" className="text-[#51B67C] underline">
                /verify
              </Link>
              .
            </p>
            <pre className="mt-3 overflow-x-auto rounded-[2px] border border-[#26382D] bg-[#060907] p-3 font-mono text-xs text-[#E5E9E4]">
              {`curl -s "https://veyoph.fun/api/v1/receipts/verify?sample=1"
curl -s "https://veyoph.fun/api/v1/zk/verify?sample=1"`}
            </pre>
          </div>
        </div>
      </section>

      {/* 3. Solana Mainnet & SIWS Authentication */}
      <section
        id="solana-mainnet"
        className="mt-10 border-b border-[#26382D] pb-10"
      >
        <div className="font-mono text-xs tracking-widest text-[#51B67C]">
          03 / Solana Mainnet &amp; SIWS Authentication
        </div>
        <h2 className="mt-2 font-display text-2xl font-semibold text-[#E5E9E4]">
          Gasless Ed25519 Session Verification
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[#8F9D93]">
          Veyoph connects natively to Phantom, Solflare, and Backpack on Solana
          Mainnet. Authentication uses Ed25519 Sign-In With Solana (SIWS) with
          single-use PostgreSQL nonces and HTTP-only HMAC-signed session
          cookies. Zero SOL gas fees or token approvals are requested during
          sign-in.
        </p>

        <div className="mt-5 font-mono text-xs">
          <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-4">
            <div className="font-semibold text-[#E5E9E4]">
              Solana Mainnet Parameters
            </div>
            <ul className="mt-2 space-y-1 text-[#8F9D93]">
              <li>· Network: Solana Mainnet (Cluster ID 101)</li>
              <li>· Native Gas Token: SOL (9 decimals)</li>
              <li>· USDC SPL Mint: {SOLANA_USDC_MINT} (6 decimals)</li>
              <li>· NVDAx SPL Mint: {SOLANA_NVDAX_MINT} (8 decimals)</li>
              <li>· Explorer: https://solscan.io</li>
              {liveToken.isLaunched && liveToken.ca && (
                <li>
                  · Official {liveToken.ticker} SPL Mint:{" "}
                  <span className="text-[#E5E9E4]">{liveToken.ca}</span>
                </li>
              )}
              <li>
                · Agent Throughput Header:{" "}
                <code className="text-[#51B67C]">
                  X-Veyoph-Wallet: &lt;Base58Pubkey&gt;
                </code>
              </li>
            </ul>
          </div>
        </div>
        <EcosystemStackSection compact />
      </section>

      {/* 4. Anchor Programs, Role Separation & Trust Model */}
      <section
        id="trust-model"
        className="mt-10 border-b border-[#26382D] pb-10"
      >
        <div className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-[#51B67C]">
          <Lock className="h-3.5 w-3.5" />
          04 / Anchor Programs, Role Separation &amp; Trust Architecture
        </div>
        <h2 className="mt-2 font-display text-2xl font-semibold text-[#E5E9E4]">
          Solana Program Registry &amp; Custody Invariants
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[#8F9D93]">
          Veyoph separates on-chain escrow custody from operational SSH
          orchestration. Full Rust Anchor source code lives in{" "}
          <code className="text-[#E5E9E4]">
            programs/veyoph-compute-escrow/src/lib.rs
          </code>{" "}
          inside{" "}
          <a
            href={VEYOPH_GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#51B67C] underline"
          >
            Veyoph/veyoph
          </a>
          .
        </p>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-5">
            <div className="font-mono text-xs font-semibold text-[#51B67C]">
              veyoph_compute_escrow &amp; Separated Roles
            </div>
            <ul className="mt-3 space-y-2 font-mono text-[11px] leading-relaxed text-[#8F9D93]">
              <li>
                · Compute Escrow Program:{" "}
                <a
                  href={VEYOPH_CONTRACTS_PUBLIC_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="break-all text-[#E5E9E4] underline hover:text-[#51B67C]"
                >
                  {VEYOPH_COMPUTE_ESCROW_PROGRAM_ID}
                </a>
              </li>
              <li>
                · Provisioning Operator:{" "}
                <span className="break-all text-[#E5E9E4]">
                  {VEYOPH_COMPUTE_ESCROW_OPERATOR}
                </span>
              </li>
              <li>
                · Protocol Treasury:{" "}
                <span className="break-all text-[#E5E9E4]">
                  {DEFAULT_VEYOPH_TREASURY_WALLET}
                </span>
              </li>
            </ul>
            <p className="mt-3 text-xs leading-relaxed text-[#8F9D93]">
              Enforces a hard 30-minute{" "}
              <code className="text-[#E5E9E4]">PROVISION_TIMEOUT</code> cut-off
              so buyers can permissionlessly reclaim 100% of locked lamports or
              SPL tokens via{" "}
              <code className="text-[#51B67C]">claim_expired_lock_refund</code>{" "}
              if upstream provisioning times out, and bounds{" "}
              <code className="text-[#E5E9E4]">settle_pro_rata</code> strictly
              by elapsed Solana clock seconds.
            </p>
          </div>

          <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-5">
            <div className="font-mono text-xs font-semibold text-[#51B67C]">
              Program Vault Architecture &amp; Offline Proofs
            </div>
            <ul className="mt-3 space-y-2 font-mono text-[11px] leading-relaxed text-[#8F9D93]">
              <li>
                · Staking Program ID:{" "}
                <a
                  href={VEYOPH_STAKING_CONTRACT_CODE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="break-all text-[#E5E9E4] underline hover:text-[#51B67C]"
                >
                  {VEYOPH_STAKING_PROGRAM_ID}
                </a>
              </li>
              <li>
                · Deterministic Vault PDA:{" "}
                <span className="break-all text-[#E5E9E4]">
                  {VEYOPH_STAKING_VAULT_PDA}
                </span>
              </li>
            </ul>
            <p className="mt-3 text-xs leading-relaxed text-[#8F9D93]">
              Client-side WebCrypto <code className="text-[#E5E9E4]">AES-256-GCM</code>{" "}
              budget sealing, <code className="text-[#E5E9E4]">secp256k1</code>{" "}
              ZK Solvability Proofs, and{" "}
              <code className="text-[#E5E9E4]">Ed25519</code> Merkle Compute
              Receipts are independently verifiable without trusting the Veyoph
              application worker.
            </p>
          </div>
        </div>
      </section>

      {/* 5. Security Boundaries */}
      <section id="privacy-model" className="mt-10">
        <div className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-[#51B67C]">
          <Shield className="h-3.5 w-3.5" />
          05 / Security Boundaries &amp; Execution Scope
        </div>
        <h2 className="mt-2 font-display text-2xl font-semibold text-[#E5E9E4]">
          Operational Honesty
        </h2>

        <div className="mt-4 space-y-3 text-sm leading-relaxed text-[#8F9D93]">
          <p>
            <strong className="text-[#E5E9E4]">Pseudonymity vs Anonymity:</strong>{" "}
            Solana wallet sign-in is pseudonymous. Any public ledger activity
            associated with your Base58 address remains visible on Solscan and
            other Solana explorers.
          </p>
          <p>
            <strong className="text-[#E5E9E4]">Cloud Host Visibility:</strong>{" "}
            Standard GPU instances rented through Vast.ai, Runpod, Cudo Compute,
            Vultr, Akash Network, or desk quotes do not provide hardware-level
            Trusted Execution Environments (TEEs) unless explicitly contracted
            and verified through hardware attestation.
          </p>
        </div>

        <div className="mt-6 flex flex-wrap gap-3 font-mono text-xs">
          <Link
            href="/verify"
            className="rounded-[2px] border border-[#16834B] bg-[#0C442C] px-4 py-2 text-[#E5E9E4] hover:bg-[#16834B] hover:text-[#060907]"
          >
            Cryptographic Verifier (/verify)
          </Link>
          {liveToken.isLaunched && (
            <>
              <Link
                href="/stake"
                className="rounded-[2px] border border-[#26382D] bg-[#0C120E] px-4 py-2 text-[#E5E9E4] hover:border-[#16834B]"
              >
                {liveToken.ticker} Staking (/stake)
              </Link>
              <Link
                href="/utility"
                className="rounded-[2px] border border-[#26382D] bg-[#0C120E] px-4 py-2 text-[#E5E9E4] hover:border-[#16834B]"
              >
                Explore Platform Utility
              </Link>
            </>
          )}
          <Link
            href="/roadmap"
            className="rounded-[2px] border border-[#26382D] bg-[#0C120E] px-4 py-2 text-[#E5E9E4] hover:border-[#16834B]"
          >
            View Roadmap
          </Link>
          <Link
            href="/changelog"
            className="rounded-[2px] border border-[#26382D] bg-[#0C120E] px-4 py-2 text-[#E5E9E4] hover:border-[#16834B]"
          >
            View Changelog
          </Link>
        </div>
      </section>
    </div>
  );
}
