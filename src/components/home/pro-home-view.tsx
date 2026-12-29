"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  Calculator,
  CheckCircle2,
  Clock,
  Cpu,
  KeyRound,
  Layers,
  Lock,
  Network,
  ShieldCheck,
} from "lucide-react";
import { CopyContractButton } from "@/components/token/copy-contract-button";
import { EcosystemStackSection } from "@/components/ecosystem/ecosystem-stack-section";
import type { MarketDataset } from "@/lib/providers/market-service";
import {
  ALL_PROVIDER_IDS,
  formatProductCategory,
  formatProviderName,
  PROVIDER_CATALOG,
  type NormalizedGpuOffer,
} from "@/lib/providers/types";
import { resolveLiveTokenConfig } from "@/lib/token";

function selectPreviewOffers(offers: NormalizedGpuOffer[]): NormalizedGpuOffer[] {
  const available = offers.filter((o) => o.availability_status !== "unavailable");
  const picked: NormalizedGpuOffer[] = [];
  const usedIds = new Set<string>();

  for (const providerId of ALL_PROVIDER_IDS) {
    const providerMatch = available.find(
      (o) =>
        o.provider === providerId &&
        !usedIds.has(o.id) &&
        o.vram_per_gpu_gb >= 24,
    );
    if (providerMatch) {
      picked.push(providerMatch);
      usedIds.add(providerMatch.id);
    }
  }

  const targetModels = [
    "H200",
    "H100 SXM",
    "H100",
    "MI300X",
    "A100 SXM",
    "L40S",
    "RTX 6000 Ada",
    "RTX 4090",
  ];

  for (const model of targetModels) {
    if (picked.length >= 8) break;
    const match = available.find(
      (o) =>
        !usedIds.has(o.id) &&
        o.gpu_model.toLowerCase() === model.toLowerCase(),
    );
    if (match) {
      picked.push(match);
      usedIds.add(match.id);
    }
  }

  for (const offer of available) {
    if (picked.length >= 8) break;
    if (!usedIds.has(offer.id)) {
      picked.push(offer);
      usedIds.add(offer.id);
    }
  }

  return picked.sort((a, b) => a.price_per_gpu_usd - b.price_per_gpu_usd);
}

function formatUtcTimestamp(iso: string | null): string {
  if (!iso) return "Synchronizing";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Synchronizing";
  return `${d.toISOString().slice(0, 19).replace("T", " ")} UTC`;
}

const ARCHITECTURE_TIERS = [
  {
    tier: "Blackwell & Hopper Frontier",
    models: "B200 · H200 · H100 SXM / PCIe",
    vram: "80 GB to 192 GB HBM3 / HBM3e",
    workloads: "70B to 405B FP8 inference, multi-node pre-training, high-concurrency serving",
    query: "H100",
  },
  {
    tier: "High-Memory Instinct & Ampere",
    models: "MI300X · A100 SXM / PCIe",
    vram: "80 GB to 192 GB HBM2e / HBM3",
    workloads: "Long-context 32k to 128k KV caches, BF16 full-parameter fine-tuning",
    query: "A100",
  },
  {
    tier: "Enterprise Ada Workstation",
    models: "L40S · RTX 6000 Ada · RTX A6000 · A40",
    vram: "48 GB GDDR6 / ECC",
    workloads: "14B to 32B BF16 inference, Flux / diffusion LoRA training, multimodal pipelines",
    query: "L40S",
  },
  {
    tier: "High-Efficiency Prosumer & Inference",
    models: "RTX 5090 · RTX 4090 · L4 · RTX A5000",
    vram: "24 GB to 32 GB GDDR6X / GDDR7",
    workloads: "7B to 14B quantized serving, batch image/video generation, rapid prototyping",
    query: "RTX 4090",
  },
];

function SectionHead({
  index,
  label,
  title,
  tone = "dark",
  children,
}: {
  index: string;
  label: string;
  title: string;
  tone?: "dark" | "emerald";
  children?: React.ReactNode;
}) {
  const onEmerald = tone === "emerald";
  return (
    <div
      className={`grid gap-6 border-t pt-8 lg:grid-cols-12 ${
        onEmerald ? "border-[#E5E9E4]/25" : "border-[#26382D]"
      }`}
    >
      <div className="lg:col-span-2">
        <div
          className={`font-display text-7xl font-semibold leading-none tracking-[-0.05em] lg:text-8xl ${
            onEmerald ? "engraved-numeral-bone" : "engraved-numeral"
          }`}
        >
          {index}
        </div>
        <div
          className={`mt-2 font-mono text-[10px] uppercase tracking-[0.22em] ${
            onEmerald ? "text-[#E5E9E4]/70" : "text-[#65736A]"
          }`}
        >
          Plate {index} / Solana
        </div>
      </div>
      <div className="lg:col-span-6">
        <div
          className={`font-mono text-[11px] uppercase tracking-[0.2em] ${
            onEmerald ? "text-[#E5E9E4]" : "text-[#51B67C]"
          }`}
        >
          {label}
        </div>
        <h2 className="mt-2 font-display text-3xl font-semibold uppercase leading-[0.95] tracking-[-0.03em] text-[#E5E9E4] sm:text-4xl">
          {title}
        </h2>
      </div>
      {children && (
        <div className="flex items-end lg:col-span-4 lg:justify-end">
          {children}
        </div>
      )}
    </div>
  );
}

export function ProHomeView({ market }: { market: MarketDataset }) {
  const liveToken = resolveLiveTokenConfig();
  const previewOffers = selectPreviewOffers(market.offers);
  const providerMap = new Map(market.providers.map((p) => [p.provider, p]));

  const heroIndex = liveToken.isLaunched
    ? [
        { n: "01", href: "/market", title: "GPU Market", sub: "Multi-cloud index" },
        { n: "02", href: "/desk", title: "Private Desk", sub: "Encrypted budgets" },
        { n: "03", href: "/broker", title: "AI Broker", sub: "Hardware sizing" },
        { n: "04", href: "/stake", title: `${liveToken.ticker} Staking`, sub: "Per-second yield" },
        { n: "05", href: "/utility", title: "Utility", sub: "Execution architecture" },
        { n: "06", href: "/docs#agent-api", title: "Agent API", sub: "OpenAPI & MCP" },
      ]
    : [
        { n: "01", href: "/market", title: "GPU Market", sub: "Multi-cloud index" },
        { n: "02", href: "/desk", title: "Private Desk", sub: "Encrypted budgets" },
        { n: "03", href: "/broker", title: "AI Broker", sub: "Hardware sizing" },
        { n: "04", href: "/templates", title: "AI Stacks", sub: "1-Click SSH pods" },
        { n: "05", href: "/verify", title: "Verify", sub: "Ed25519 receipts" },
        { n: "06", href: "/docs#agent-api", title: "Agent API", sub: "OpenAPI & MCP" },
      ];

  const utilityModules = [
    {
      icon: Network,
      code: "UTILITY 01",
      title: "Multi-Cloud Normalization",
      body: "Unifies Vast.ai, Runpod, Cudo Compute, Vultr Cloud GPU, Akash Network, Lambda, Crusoe, Scaleway, Hyperstack, Massed Compute, Paperspace, Denvr, Verda, DigitalOcean, Boost Run, and Excess Supply into one strict schema.",
    },
    {
      icon: Calculator,
      code: "UTILITY 02",
      title: "Deterministic TCO Engine",
      body: "Computes exact GPU-hours, prorated persistent volume storage (730-hour billing month), network egress, and flat surcharges in pure backend code without LLM guesswork.",
    },
    {
      icon: Lock,
      code: "UTILITY 03",
      title: "Client-Sealed Budget Ceilings",
      body: "Seals Private Compute Desk maximum budgets in your browser via WebCrypto AES-256-GCM with a salted SHA-256 commitment so neither Veyoph operators nor suppliers see your reservation price.",
    },
    {
      icon: Cpu,
      code: "UTILITY 04",
      title: "Grounded AI Compute Broker",
      body: "Maps LLM parameter counts, quantization levels, and fine-tuning memory overhead onto live GPU offers under Private Session zero-persistence guarantees.",
    },
    {
      icon: Bot,
      code: "UTILITY 05",
      title: "Autonomous Agent API & MCP",
      body: "Serves schema-validated OpenAPI 3.1 endpoints, x402 Solana quotes, and a local JSON-RPC 2.0 MCP server so engineering agents discover capacity safely.",
    },
    {
      icon: KeyRound,
      code: "UTILITY 06",
      title: liveToken.isLaunched
        ? `Solana Mainnet & ${liveToken.ticker} Standing`
        : "Solana Mainnet & Anchor Escrow",
      body: liveToken.isLaunched
        ? `Authenticates workspaces gaslessly via Ed25519 SIWS on Solana Mainnet and verifies live on-chain ${liveToken.ticker} balances and staked tokens to unlock priority OTC sourcing, fee rebates, and expanded Agent API quotas.`
        : "Authenticates workspaces gaslessly via Ed25519 Sign-In With Solana (SIWS) and settles dedicated GPU leases in USDC, SOL, and NVDAx via the veyoph_compute_escrow Anchor program.",
    },
  ];

  const roadmapSummary = [
    {
      phase: "PHASE 01",
      state: "OPERATIONAL",
      live: true,
      title: "Multi-Cloud Index & TCO Engine",
      items: [
        "16 integrated GPU provider adapters across global AI clouds",
        "Confirmed host vs catalog starting separation",
        "Longitudinal PostgreSQL price snapshots & stale resilience",
      ],
    },
    {
      phase: "PHASE 02",
      state: "OPERATIONAL",
      live: true,
      title: "Ed25519 SIWS & Private Desk",
      items: [
        "Solana Mainnet gasless Ed25519 Sign-In With Solana (SIWS)",
        "AES-256-GCM Private Compute Desk with SHA-256 commitments",
        "AI Broker Private Session + Read-Only Agent API & MCP",
      ],
    },
    {
      phase: "PHASE 03",
      state: "OPERATIONAL",
      live: true,
      title: "Provisioning & Solana Escrow",
      items: [
        "Direct Vast.ai & Vultr crypto SSH instance provisioning",
        "Sealed supplier bidding portal without operator relay",
        "Solana Mainnet Anchor escrow (USDC, SOL, NVDAx) + x402",
      ],
    },
    {
      phase: "PHASE 04",
      state: "2/4 LIVE",
      live: true,
      title: "ZK Solvability & Signed Receipts",
      items: [
        "LIVE: Cryptographic ZK budget solvability proofs (/desk & /suppliers)",
        "LIVE: Ed25519 + SHA-256 Merkle compute execution receipts (/verify)",
        "IN SPEC: Nvidia H100/B200 TEE attestation & checkpoint failover",
      ],
    },
  ];

  const faqItems = [
    {
      q: "How do users rent and pay for GPU compute through Veyoph today?",
      a: `Veyoph supports direct non-custodial acquisition paths with zero human intermediary bottleneck. On the GPU Market (/market), you can rent Vast.ai and Vultr Cloud GPU machines directly with USDC, SOL, or NVDAx${liveToken.isLaunched ? `, plus ${liveToken.ticker},` : ""} on Solana Mainnet for instant SSH access, or compare normalized offers across all 16 clouds. On the Private Compute Desk (/desk), you seal your budget ceiling in-browser via WebCrypto AES-256-GCM and receive verified live multi-cloud quotes.`,
    },
    {
      q: "Why does Veyoph separate Confirmed Offers from Catalog Starting Rates?",
      a: "Different clouds expose fundamentally different pricing primitives. Vast.ai, Cudo Compute, and Akash Network report live rentable inventory or exact minimum VM bundles, whereas Runpod's public catalog reports baseline pod starting tiers. Mixing them without explicit labels misleads buyers. Veyoph tags every offer's exact precision and excludes per-second serverless inference from hourly VM tables.",
    },
    {
      q: "How are Private Compute Desk budgets and workload notes protected?",
      a: "By default, your browser seals your maximum budget ceiling and private technical notes locally using WebCrypto AES-256-GCM before submission and transmits only a salted SHA-256 commitment plus client-sealed ciphertext. The 256-bit key stays in your browser (never sent to Veyoph), keeping both Veyoph operators and external suppliers blind to your ceiling, while PostgreSQL adds an extra server-side AES-256-GCM envelope at rest.",
    },
    {
      q: "How does Solana wallet authentication and non-custodial escrow work?",
      a: "Wallet sign-in uses off-chain Ed25519 Sign-In With Solana (SIWS) signatures in Phantom, Solflare, or Backpack with zero gas fees. Dedicated GPU leases settle atomically on Solana Mainnet with Solscan transaction verification and deterministic Ed25519 execution receipts.",
    },
    {
      q: "Can autonomous AI agents accidentally spend funds through the Agent API?",
      a: "Read-only discovery endpoints (/api/v1/agent/models, /offers, /calculate, /status) and the stdio MCP server cannot spend funds or mutate user state. Programmatic container execution (/api/v1/agent/execute) requires explicit x402 on-chain Solana payment verification per lease.",
    },
    {
      q: "What happens if an upstream GPU cloud API rate-limits or goes offline?",
      a: "Provider synchronization runs independently per adapter. If one upstream API returns HTTP 429 or times out, Veyoph preserves its last verified snapshot in PostgreSQL, marks affected records as stale with their exact observation timestamp, and continues serving fresh inventory from all healthy providers.",
    },
  ];

  return (
    <div className="bg-[#060907]">
      {/* HERO */}
      <section className="relative isolate overflow-hidden border-b border-[#26382D]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/brand/hero-snake.svg"
          alt=""
          aria-hidden="true"
          className="absolute inset-0 -z-20 h-full w-full object-cover object-[72%_center]"
          width={2400}
          height={1350}
        />
        <div aria-hidden="true" className="hero-veil absolute inset-0 -z-10" />
        <div
          aria-hidden="true"
          className="hero-grain pointer-events-none absolute inset-0 -z-10"
        />

        <div className="relative mx-auto flex min-h-[calc(100svh-4.5rem)] max-w-7xl flex-col px-4 pb-6 pt-8 sm:px-6 lg:px-8">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-4 right-4 -z-10 grid grid-cols-6 sm:left-6 sm:right-6 lg:left-8 lg:right-8 lg:grid-cols-12"
          >
            {Array.from({ length: 12 }, (_, i) => (
              <span
                key={i}
                className={`border-l border-[#E5E9E4]/[0.045] last:border-r ${
                  i >= 6 ? "hidden lg:block" : ""
                }`}
              />
            ))}
          </div>

          <div className="flex items-start justify-between gap-6 font-mono text-[11px] uppercase tracking-[0.18em]">
            <div>
              <div className="text-[#E5E9E4]">Private Compute Infrastructure</div>
              <div className="mt-1 text-[#8F9D93]">Plate 01 / Solana Mainnet</div>
            </div>
            <div className="text-right">
              <div className="text-[#E5E9E4]">
                #Providers {market.summary.connectedProviders}/
                {market.summary.totalProviders}
              </div>
              <div className="mt-1 hidden text-[#8F9D93] sm:block">
                {formatUtcTimestamp(market.summary.lastSyncedAt)}
              </div>
            </div>
          </div>

          <div
            aria-hidden="true"
            className="absolute left-0 top-1/2 hidden -translate-y-1/2 items-center gap-3 font-mono text-[10px] uppercase tracking-[0.3em] text-[#8F9D93] xl:flex xl:flex-col"
          >
            <span className="h-10 w-px bg-[#8F9D93]/40" />
            <span className="vertical-label">Private access</span>
            <span className="h-10 w-px bg-[#8F9D93]/40" />
          </div>

          <div className="flex flex-1 flex-col justify-center py-10 md:py-12">
            <div className="max-w-4xl">
              <div className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#51B67C]">
                01 / Confidential GPU access on Solana
              </div>

              <h1 className="mt-5 font-display text-[clamp(2.9rem,7vw,6.75rem)] font-semibold uppercase leading-[0.86] tracking-[-0.045em] text-[#E5E9E4]">
                Power without
                <br />
                exposure.
              </h1>

              <nav
                aria-label="Hero sections"
                className="mt-7 flex flex-wrap items-center gap-5 font-mono text-[11px] uppercase tracking-[0.18em]"
              >
                <Link
                  href="/market"
                  className="border-b border-[#E5E9E4] pb-0.5 text-[#E5E9E4]"
                >
                  Search
                </Link>
                <Link
                  href="/desk"
                  className="text-[#8F9D93] transition-colors hover:text-[#E5E9E4]"
                >
                  Request
                </Link>
                {liveToken.isLaunched ? (
                  <Link
                    href="/stake"
                    className="text-[#8F9D93] transition-colors hover:text-[#E5E9E4]"
                  >
                    Stake
                  </Link>
                ) : (
                  <Link
                    href="/templates"
                    className="text-[#8F9D93] transition-colors hover:text-[#E5E9E4]"
                  >
                    Stacks
                  </Link>
                )}
                <Link
                  href="/broker"
                  className="text-[#8F9D93] transition-colors hover:text-[#E5E9E4]"
                >
                  Explain
                </Link>
              </nav>

              <p className="mt-6 max-w-md text-base leading-relaxed text-[#8F9D93]">
                Discover GPU resources across {market.summary.totalProviders}{" "}
                connected clouds, settle dedicated SSH leases on Solana Mainnet,
                and request private clusters. Built for humans and autonomous
                intelligence.
              </p>

              {/* VEYOPH_HERO_CTA_START */}
              {liveToken.isLaunched && liveToken.ca ? (
                <>
                  <div className="mt-8 flex flex-wrap items-center gap-3">
                    <a
                      href={liveToken.buyUrl}
                      target="_blank"
                      rel="noopener"
                      className="inline-flex items-center gap-2 rounded-[2px] border border-[#51B67C] bg-[#16834B] px-5 py-3 font-mono text-xs font-semibold uppercase tracking-wider text-[#060907] transition-colors hover:bg-[#51B67C]"
                    >
                      {liveToken.buyLabel}
                      <ArrowUpRight className="h-4 w-4" />
                    </a>
                    <Link
                      href="/market"
                      className="inline-flex items-center gap-2 rounded-[2px] border border-[#16834B] bg-[#0C120E]/90 px-5 py-3 font-mono text-xs font-medium uppercase tracking-wider text-[#E5E9E4] transition-colors hover:border-[#51B67C] hover:text-[#51B67C]"
                    >
                      Explore GPU Market
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                    <Link
                      href="/stake"
                      className="inline-flex items-center gap-2 rounded-[2px] border border-[#E5E9E4]/25 bg-[#060907]/60 px-5 py-3 font-mono text-xs font-medium uppercase tracking-wider text-[#E5E9E4] transition-colors hover:border-[#16834B]"
                    >
                      {liveToken.ticker} Staking
                    </Link>
                  </div>

                  <div className="mt-4 flex w-fit max-w-full flex-wrap items-center gap-2.5 rounded-[2px] border border-[#26382D] bg-[#060907]/90 px-3.5 py-2.5 backdrop-blur-sm">
                    <span className="inline-flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#51B67C]">
                      <span className="h-1.5 w-1.5 bg-[#51B67C]" aria-hidden="true" />
                      {liveToken.ticker} Mint
                    </span>
                    <span className="raw-ca select-all break-all font-mono text-xs text-[#E5E9E4]">
                      {liveToken.ca}
                    </span>
                    <CopyContractButton contractAddress={liveToken.ca} />
                    <a
                      href={liveToken.explorerUrl}
                      target="_blank"
                      rel="noopener"
                      className="inline-flex items-center gap-1 rounded-[2px] border border-[#26382D] bg-[#0C120E] px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-[#8F9D93] transition-colors hover:border-[#51B67C] hover:text-[#51B67C]"
                    >
                      Solscan
                      <ArrowUpRight className="h-3 w-3" />
                    </a>
                  </div>
                </>
              ) : (
                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <Link
                    href="/market"
                    className="inline-flex items-center gap-2 rounded-[2px] border border-[#51B67C] bg-[#16834B] px-5 py-3 font-mono text-xs font-semibold uppercase tracking-wider text-[#060907] transition-colors hover:bg-[#51B67C]"
                  >
                    Explore GPU Market
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link
                    href="/templates"
                    className="inline-flex items-center gap-2 rounded-[2px] border border-[#16834B] bg-[#0C120E]/90 px-5 py-3 font-mono text-xs font-medium uppercase tracking-wider text-[#E5E9E4] transition-colors hover:border-[#51B67C] hover:text-[#51B67C]"
                  >
                    1-Click AI Stacks
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link
                    href="/desk"
                    className="inline-flex items-center gap-2 rounded-[2px] border border-[#E5E9E4]/25 bg-[#060907]/60 px-5 py-3 font-mono text-xs font-medium uppercase tracking-wider text-[#E5E9E4] transition-colors hover:border-[#16834B]"
                  >
                    Private Compute Desk
                  </Link>
                </div>
              )}
              {/* VEYOPH_HERO_CTA_END */}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-6 gap-y-7 border-t border-[#E5E9E4]/15 pt-6 sm:grid-cols-3 lg:grid-cols-6">
            {heroIndex.map((item) => (
              <Link key={item.n} href={item.href} className="group block">
                <div className="font-display text-2xl font-semibold tabular-nums text-[#E5E9E4]">
                  {item.n}
                </div>
                <div className="mt-3 font-mono text-[11px] uppercase tracking-[0.16em] text-[#E5E9E4] transition-colors group-hover:text-[#51B67C]">
                  {item.title}
                </div>
                <div className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-[#8F9D93]">
                  {item.sub}
                </div>
              </Link>
            ))}
          </div>

          <div className="mt-7 flex flex-wrap items-center justify-between gap-3 font-mono text-[11px] tracking-[0.18em] text-[#8F9D93]">
            <span>
              <span className="text-[#E5E9E4]">Veyoph</span> | Power without
              exposure
            </span>
            <span className="uppercase text-[#65736A]">Solana Mainnet · USDC · SOL · NVDAx</span>
          </div>
        </div>
      </section>

      <div aria-hidden="true" className="guilloche-band" />
      <div aria-hidden="true" className="microprint-rule" />

      {/* 01 / CONNECTED COMPUTE NETWORKS */}
      <section className="surface-obsidian-glow relative isolate overflow-hidden">
        <div
          aria-hidden="true"
          className="ornament ornament-field inset-y-0 right-0 w-full opacity-70 lg:w-3/4"
        />
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <SectionHead
            index="01"
            label="Multi-Provider Infrastructure"
            title="Sixteen Integrated GPU Networks. One Normalized Schema."
          >
            <div className="flex items-center gap-2 font-mono text-xs text-[#8F9D93]">
              <Clock className="h-3.5 w-3.5 text-[#51B67C]" />
              <span>Sync: {formatUtcTimestamp(market.summary.lastSyncedAt)}</span>
            </div>
          </SectionHead>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {ALL_PROVIDER_IDS.map((id) => {
              const meta = PROVIDER_CATALOG[id];
              const liveStatus = providerMap.get(id);
              const isHealthy = liveStatus?.status === "healthy";
              const isOptionalKey = meta.requiresApiKeyForCatalog && !liveStatus;

              return (
                <div
                  key={id}
                  className="plate-corners plate-card flex flex-col justify-between rounded-[2px] border border-[#26382D] p-5 transition-colors hover:border-[#16834B]"
                >
                  <div>
                    <div className="flex items-center justify-between border-b border-[#26382D] pb-3">
                      <span className="font-display text-lg font-semibold text-[#E5E9E4]">
                        {meta.displayName}
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider">
                        <span
                          className={`h-2 w-2 ${
                            isHealthy
                              ? "bg-[#51B67C]"
                              : isOptionalKey
                                ? "bg-[#65736A]"
                                : "bg-[#CB6363]"
                          }`}
                        />
                        <span
                          className={
                            isHealthy
                              ? "text-[#51B67C]"
                              : isOptionalKey
                                ? "text-[#8F9D93]"
                                : "text-[#CB6363]"
                          }
                        >
                          {isHealthy
                            ? "LIVE FEED"
                            : isOptionalKey
                              ? "API KEY OPTIONAL"
                              : (liveStatus?.status ?? "SYNCING").toUpperCase()}
                        </span>
                      </span>
                    </div>

                    <p className="mt-3 text-xs leading-relaxed text-[#8F9D93]">
                      {meta.networkModel}
                    </p>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-[#26382D] pt-3 font-mono text-[11px]">
                    <span className="text-[#E5E9E4] tabular-nums">
                      {liveStatus
                        ? `${liveStatus.offer_count} active offers`
                        : "Activates via provider key"}
                    </span>
                    <Link
                      href="/market"
                      className="inline-flex items-center gap-1 text-[#51B67C] hover:underline"
                    >
                      Inspect
                      <ArrowUpRight className="h-3 w-3" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <div aria-hidden="true" className="microprint-rule-emerald" />

      {/* 02 / LIVE MARKET PREVIEW TERMINAL */}
      <section className="surface-emerald relative isolate overflow-hidden py-20">
        <div
          aria-hidden="true"
          className="ornament ornament-circuit inset-0 opacity-45"
        />
        <div
          aria-hidden="true"
          className="ornament ornament-lathe -right-56 -top-56 hidden h-[720px] w-[720px] opacity-40 lg:block"
        />
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHead
            index="02"
            tone="emerald"
            label="Global Compute. One View."
            title="Live Normalized GPU Index"
          >
            <Link
              href="/market"
              className="inline-flex items-center gap-2 rounded-[2px] border border-[#E5E9E4] bg-[#E5E9E4] px-4 py-2.5 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[#060907] transition-colors hover:bg-transparent hover:text-[#E5E9E4]"
            >
              Open Full Terminal ({market.summary.totalOffers})
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </SectionHead>

          <div className="mt-10 overflow-x-auto border border-[#146B45] bg-[#060907] shadow-[0_0_0_6px_rgba(6,9,7,0.35)]">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[#26382D] bg-[#0C120E] font-mono text-[11px] uppercase tracking-[0.14em] text-[#65736A]">
                  <th className="px-5 py-3.5">GPU Architecture</th>
                  <th className="px-5 py-3.5">VRAM</th>
                  <th className="px-5 py-3.5">Provider</th>
                  <th className="px-5 py-3.5">Category &amp; Precision</th>
                  <th className="px-5 py-3.5">Region</th>
                  <th className="px-5 py-3.5">Rate / GPU / hr</th>
                  <th className="px-5 py-3.5 text-right">Route</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#26382D] text-sm">
                {previewOffers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-5 py-8 text-center font-mono text-xs text-[#8F9D93]"
                    >
                      Provider feeds synchronizing. Open the GPU Market terminal
                      to inspect live offers.
                    </td>
                  </tr>
                ) : (
                  previewOffers.map((offer) => (
                    <tr
                      key={offer.id}
                      className="transition-colors hover:bg-[#0C120E]"
                    >
                      <td className="px-5 py-4 font-display font-medium text-[#E5E9E4]">
                        {offer.gpu_model}
                        {offer.gpu_count > 1 && (
                          <span className="ml-2 border border-[#26382D] px-1.5 py-0.5 font-mono text-[10px] text-[#8F9D93]">
                            {offer.gpu_count}x
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-4 font-mono text-xs text-[#E5E9E4] tabular-nums">
                        {offer.vram_per_gpu_gb} GB
                      </td>
                      <td className="px-5 py-4 font-mono text-xs text-[#E5E9E4]">
                        {formatProviderName(offer.provider)}
                      </td>
                      <td className="px-5 py-4 font-mono text-xs text-[#8F9D93]">
                        <span>{formatProductCategory(offer.product_category)}</span>
                        <span className="text-[#65736A]">
                          {" "}
                          ·{" "}
                          {offer.price_precision === "confirmed_offer"
                            ? "Confirmed"
                            : "Catalog"}
                        </span>
                      </td>
                      <td className="px-5 py-4 font-mono text-xs text-[#8F9D93]">
                        {offer.region}
                      </td>
                      <td className="px-5 py-4 font-mono text-sm font-semibold text-[#51B67C] tabular-nums">
                        ${offer.price_per_gpu_usd.toFixed(2)}
                      </td>
                      <td className="px-5 py-4 text-right">
                        <a
                          href={offer.source_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-xs uppercase tracking-wider text-[#E5E9E4] hover:text-[#51B67C]"
                        >
                          Provider
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </a>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 03 / DUAL EXECUTION FLOW */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <SectionHead
          index="03"
          label="Execution Mechanics"
          title="Two Operational Paths to Acquire Compute"
        />

        <div className="mt-12 grid border border-[#26382D] lg:grid-cols-2">
          <div className="surface-carbon-hatch flex flex-col justify-between p-8">
            <div>
              <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#51B67C]">
                PATH A · PUBLIC TERMINAL ROUTING
              </div>
              <h3 className="mt-3 font-display text-2xl font-semibold text-[#E5E9E4]">
                Instant Non-Custodial Deployment
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-[#8F9D93]">
                Compare live GPU inventory across all connected clouds, rent
                Vast.ai and Vultr servers directly with Solana crypto, or deploy
                on the upstream provider console with zero deposit custody.
              </p>

              <div className="mt-6 space-y-3 border-t border-[#26382D] pt-5 font-mono text-xs">
                <div className="flex justify-between text-[#8F9D93]">
                  <span>Authentication Required</span>
                  <span className="text-[#E5E9E4]">None for Discovery</span>
                </div>
                <div className="flex justify-between text-[#8F9D93]">
                  <span>Crypto Settlement</span>
                  <span className="text-[#51B67C]">
                    USDC · SOL · NVDAx{liveToken.isLaunched ? ` · ${liveToken.ticker}` : ""}
                  </span>
                </div>
                <div className="flex justify-between text-[#8F9D93]">
                  <span>Target Workloads</span>
                  <span className="text-[#E5E9E4]">1x to 8x On-Demand GPUs</span>
                </div>
              </div>
            </div>

            <div className="mt-8">
              <Link
                href="/market"
                className="inline-flex items-center gap-2 rounded-[2px] border border-[#26382D] bg-[#0C120E] px-5 py-3 font-mono text-xs uppercase tracking-wider text-[#E5E9E4] hover:border-[#16834B]"
              >
                Browse Live Offers
                <ArrowRight className="h-3.5 w-3.5 text-[#51B67C]" />
              </Link>
            </div>
          </div>

          <div className="surface-emerald relative isolate flex flex-col justify-between overflow-hidden border-t border-[#146B45] p-8 lg:border-t-0 lg:border-l">
            <div
              aria-hidden="true"
              className="ornament ornament-lathe -bottom-48 -right-48 h-[560px] w-[560px] opacity-55"
            />
            <div>
              <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#E5E9E4]">
                PATH B · CONFIDENTIAL OTC DESK
              </div>
              <h3 className="mt-3 font-display text-2xl font-semibold text-[#E5E9E4]">
                Encrypted Multi-Node Procurement
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-[#E5E9E4]/80">
                Submit structured cluster orders directly inside Veyoph using
                gasless Solana SIWS. Maximum budgets are sealed in your browser
                with WebCrypto AES-256-GCM + SHA-256 commitments while the
                autonomous engine immediately attaches verified multi-cloud
                quotes and API deploy commands to your Dashboard.
              </p>

              <div className="mt-6 space-y-3 border-t border-[#E5E9E4]/20 pt-5 font-mono text-xs">
                <div className="flex justify-between text-[#E5E9E4]/70">
                  <span>Authentication</span>
                  <span className="text-[#E5E9E4]">Gasless Ed25519 SIWS (Solana)</span>
                </div>
                <div className="flex justify-between text-[#E5E9E4]/70">
                  <span>Budget Confidentiality</span>
                  <span className="font-semibold text-[#E5E9E4]">
                    Client WebCrypto + SHA-256
                  </span>
                </div>
                <div className="flex justify-between text-[#E5E9E4]/70">
                  <span>Supplier Bidding</span>
                  <span className="font-semibold text-[#E5E9E4]">
                    Zero-Knowledge Solvability Verified
                  </span>
                </div>
                <div className="flex justify-between text-[#E5E9E4]/70">
                  <span>Target Workloads</span>
                  <span className="text-[#E5E9E4]">
                    Reserved Clusters &amp; Custom SLAs
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-8">
              <Link
                href="/desk"
                className="inline-flex items-center gap-2 rounded-[2px] border border-[#E5E9E4] bg-[#E5E9E4] px-5 py-3 font-mono text-xs font-semibold uppercase tracking-wider text-[#060907] transition-colors hover:bg-transparent hover:text-[#E5E9E4]"
              >
                Open Private Compute Desk
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 04 / CORE PLATFORM UTILITY GRID */}
      <div aria-hidden="true" className="microprint-rule" />

      <section className="surface-carbon-hatch relative isolate overflow-hidden py-20">
        <div
          aria-hidden="true"
          className="ornament ornament-engraving inset-y-0 right-0 w-full opacity-35 lg:w-2/3"
        />
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHead
            index="04"
            label="Infrastructure Utility"
            title="Engineered for Teams, Institutions, and Autonomous Agents"
          >
            <Link
              href={liveToken.isLaunched ? "/utility" : "/docs"}
              className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.16em] text-[#51B67C] hover:text-[#E5E9E4]"
            >
              {liveToken.isLaunched
                ? "Full Utility Specification"
                : "Architecture & API Docs"}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </SectionHead>

          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {utilityModules.map((mod) => {
              const Icon = mod.icon;
              return (
                <div
                  key={mod.code}
                  className="plate-corners plate-card-obsidian rounded-[2px] border border-[#26382D] p-6 transition-colors hover:border-[#16834B]"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] uppercase tracking-widest text-[#51B67C]">
                      {mod.code}
                    </span>
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-[2px] border border-[#146B45] bg-[#0C442C]">
                      <Icon className="h-4 w-4 text-[#E5E9E4]" />
                    </span>
                  </div>
                  <h3 className="mt-4 font-display text-lg font-semibold text-[#E5E9E4]">
                    {mod.title}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-[#8F9D93]">
                    {mod.body}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 05 / HARDWARE ARCHITECTURE */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <SectionHead
          index="05"
          label="Silicon Reference"
          title="Indexed GPU Tiers & AI Workload Alignment"
        >
          <Link
            href="/broker"
            className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.16em] text-[#51B67C] hover:text-[#E5E9E4]"
          >
            Run Custom Workload Sizing
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </SectionHead>

        <div className="mt-10 grid gap-4 lg:grid-cols-12">
          <figure className="surface-emerald-deep relative isolate flex min-h-[380px] flex-col justify-between overflow-hidden rounded-[2px] border border-[#146B45] p-5 lg:col-span-5">
            <div
              aria-hidden="true"
              className="ornament ornament-die inset-4 opacity-95"
            />
            <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.2em]">
              <span className="text-[#E5E9E4]">Specimen · GPU Die</span>
              <span className="text-[#E5E9E4]/60">Intaglio 05</span>
            </div>
            <figcaption className="flex items-end justify-between gap-4 border-t border-[#E5E9E4]/20 pt-3 font-mono text-[10px] uppercase tracking-[0.18em] text-[#E5E9E4]/70">
              <span>HBM stacks · SM array · bond pads</span>
              <span className="text-[#E5E9E4]">Solana Mainnet</span>
            </figcaption>
          </figure>

          <div className="grid gap-4 md:grid-cols-2 lg:col-span-7">
            {ARCHITECTURE_TIERS.map((row) => (
              <div
                key={row.tier}
                className="plate-corners plate-card flex flex-col justify-between rounded-[2px] border border-[#26382D] p-6"
              >
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-widest text-[#51B67C]">
                    {row.vram}
                  </div>
                  <h3 className="mt-1.5 font-display text-xl font-semibold text-[#E5E9E4]">
                    {row.tier}
                  </h3>
                  <div className="mt-1 font-mono text-xs text-[#E5E9E4]">
                    {row.models}
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-[#8F9D93]">
                    {row.workloads}
                  </p>
                </div>
                <div className="mt-5 border-t border-[#26382D] pt-3">
                  <Link
                    href="/market"
                    className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-[#51B67C] hover:text-[#E5E9E4]"
                  >
                    Compare {row.query} Rates
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 06 / CRYPTOGRAPHIC PRIVACY CONTROLS */}
      <section className="surface-emerald-deep relative isolate overflow-hidden border-t border-[#146B45] py-20">
        <div
          aria-hidden="true"
          className="guilloche-rosette pointer-events-none absolute -right-56 top-1/2 -z-10 h-[900px] w-[900px] -translate-y-1/2 opacity-70"
        />
        <div
          aria-hidden="true"
          className="ornament ornament-seal right-6 top-10 hidden h-[300px] w-[300px] opacity-90 xl:block"
        />
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHead
            index="06"
            tone="emerald"
            label="Your Workload Is Your Business."
            title="Cryptographic Privacy & Security Controls"
          >
            <Link
              href="/privacy"
              className="inline-flex items-center gap-2 whitespace-nowrap bg-[#060907]/70 px-3 py-2 font-mono text-xs uppercase tracking-[0.16em] text-[#E5E9E4]/80 hover:text-[#E5E9E4]"
            >
              Full Privacy Policy
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </SectionHead>

          <div className="mt-10 grid gap-6 lg:grid-cols-3">
            <div className="plate-corners plate-card-obsidian rounded-[2px] border border-[#146B45]/60 p-6">
              <ShieldCheck className="h-4 w-4 text-[#51B67C]" />
              <h3 className="mt-4 font-display text-lg font-semibold text-[#E5E9E4]">
                Client-Sealed Field Encryption
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#8F9D93]">
                Private Desk budgets are sealed in-browser via WebCrypto
                AES-256-GCM with salted SHA-256 commitments (operator &amp;
                supplier blind), then wrapped at rest with HKDF-derived server
                AES-256-GCM and record-bound AAD.
              </p>
            </div>

            <div className="plate-corners plate-card-obsidian rounded-[2px] border border-[#146B45]/60 p-6">
              <Layers className="h-4 w-4 text-[#51B67C]" />
              <h3 className="mt-4 font-display text-lg font-semibold text-[#E5E9E4]">
                Zero-Persistence Broker Sessions
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#8F9D93]">
                AI Compute Broker Private Session mode stores zero prompts in
                PostgreSQL, redacts raw payloads from server logs, and strips
                wallet identifiers before any optional external LLM synthesis.
              </p>
            </div>

            <div className="plate-corners plate-card-obsidian rounded-[2px] border border-[#146B45]/60 p-6">
              <CheckCircle2 className="h-4 w-4 text-[#51B67C]" />
              <h3 className="mt-4 font-display text-lg font-semibold text-[#E5E9E4]">
                Replay-Proof Wallet Isolation
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#8F9D93]">
                Row Level Security (RLS) revokes anonymous table access. Every
                private mutation verifies HTTP-only HMAC session cookies,
                double-submit CSRF headers, and explicit Solana Base58 ownership.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 07 / ROADMAP */}
      <section className="surface-obsidian-glow relative isolate overflow-hidden">
        <div
          aria-hidden="true"
          className="ornament ornament-lathe -right-40 -top-72 hidden h-[680px] w-[680px] opacity-45 md:block"
        />
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <SectionHead
            index="07"
            label="Protocol Evolution"
            title="Four-Stage Infrastructure Roadmap"
          >
            <Link
              href="/roadmap"
              className="inline-flex items-center gap-2 rounded-[2px] border border-[#16834B] bg-[#0C442C] px-4 py-2.5 font-mono text-xs uppercase tracking-[0.14em] text-[#E5E9E4] hover:bg-[#16834B]"
            >
              Detailed Roadmap
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </SectionHead>

          <div className="mt-10">
            <div aria-hidden="true" className="relative hidden h-24 lg:block">
              <div className="guilloche-band absolute inset-0 !bg-transparent" />
              <div className="absolute inset-0 grid grid-cols-4 gap-4">
                {roadmapSummary.map((col) => (
                  <div key={col.phase} className="flex items-center gap-3 pl-5">
                    <span
                      className={`h-3.5 w-3.5 rotate-45 border ${
                        col.live
                          ? "border-[#51B67C] bg-[#51B67C]"
                          : "border-[#8F9D93] bg-[#060907]"
                      }`}
                    />
                    <span className="bg-[#060907] px-1.5 font-mono text-[10px] uppercase tracking-[0.2em] text-[#E5E9E4]">
                      {col.phase}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <div className="relative grid gap-4 sm:grid-cols-2 lg:mt-4 lg:grid-cols-4">
              {roadmapSummary.map((col) => (
                <div
                  key={col.phase}
                  className={`plate-corners flex flex-col justify-between overflow-hidden rounded-[2px] border ${
                    col.live
                      ? "border-[#16834B] plate-card"
                      : "border-[#26382D] plate-card-obsidian"
                  }`}
                >
                  <div>
                    <div
                      className={`flex items-center justify-between px-5 py-3 font-mono text-[10px] uppercase tracking-widest ${
                        col.live
                          ? "surface-emerald text-[#E5E9E4]"
                          : "border-b border-[#26382D] bg-[#060907] text-[#8F9D93]"
                      }`}
                    >
                      <span
                        className={col.live ? "font-semibold" : "text-[#51B67C]"}
                      >
                        {col.phase}
                      </span>
                      <span>{col.state}</span>
                    </div>
                    <div className="px-5 pb-5">
                      <h3 className="mt-4 font-display text-lg font-semibold text-[#E5E9E4]">
                        {col.title}
                      </h3>
                      <ul className="mt-3 space-y-2 text-xs leading-relaxed text-[#8F9D93]">
                        {col.items.map((it) => (
                          <li key={it} className="flex items-start gap-2">
                            <span
                              className={`mt-1.5 h-1.5 w-1.5 shrink-0 ${
                                col.live ? "bg-[#51B67C]" : "bg-[#65736A]"
                              }`}
                            />
                            <span>{it}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <EcosystemStackSection />
        </div>
      </section>

      {/* 08 / TECHNICAL FAQ */}
      <div aria-hidden="true" className="microprint-rule" />

      <section className="surface-carbon-hatch relative isolate overflow-hidden pb-40 pt-20 sm:pb-52">
        <div
          aria-hidden="true"
          className="engraved-wordmark pointer-events-none absolute inset-x-0 -bottom-6 -z-10 select-none text-center font-display text-[clamp(7rem,24vw,22rem)] font-semibold"
        >
          Veyoph
        </div>
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHead
            index="08"
            label="Operational Clarity"
            title="Frequently Asked Technical Questions"
          />

          <div className="mt-10 grid gap-5 md:grid-cols-2">
            {faqItems.map((faq) => (
              <div
                key={faq.q}
                className="plate-corners plate-card-obsidian rounded-[2px] border border-[#26382D] p-6"
              >
                <h3 className="font-display text-base font-semibold text-[#E5E9E4]">
                  {faq.q}
                </h3>
                <p className="mt-2.5 text-xs leading-relaxed text-[#8F9D93]">
                  {faq.a}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
