"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Coins,
  Cpu,
  ExternalLink,
  Layers,
  Lock,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { CopyContractButton } from "@/components/token/copy-contract-button";
import { useUiMode } from "@/components/providers/ui-mode-provider";
import type { MarketDataset } from "@/lib/providers/market-service";
import { formatProviderName, type NormalizedGpuOffer } from "@/lib/providers/types";
import type { StakingSnapshotResponse } from "@/lib/staking/service";
import { resolveLiveTokenConfig } from "@/lib/token";

function pickLiteFeaturedOffers(offers: NormalizedGpuOffer[]): NormalizedGpuOffer[] {
  const targetFamilies = ["H100", "H200", "B200", "RTX 4090", "A100", "L40S"];
  const picked: NormalizedGpuOffer[] = [];
  const usedIds = new Set<string>();

  for (const family of targetFamilies) {
    const match = offers.find(
      (o) =>
        o.gpu_model.toLowerCase().includes(family.toLowerCase()) &&
        o.availability_status !== "unavailable" &&
        !usedIds.has(o.id),
    );
    if (match) {
      picked.push(match);
      usedIds.add(match.id);
    }
  }

  for (const offer of offers) {
    if (picked.length >= 6) break;
    if (!usedIds.has(offer.id) && offer.availability_status !== "unavailable") {
      picked.push(offer);
      usedIds.add(offer.id);
    }
  }

  return picked.slice(0, 6);
}

export function LiteHomeView({
  market,
  stakingSnapshot,
}: {
  market: MarketDataset;
  stakingSnapshot: StakingSnapshotResponse;
}) {
  const { setUiMode } = useUiMode();
  const liveToken = resolveLiveTokenConfig();
  const featured = pickLiteFeaturedOffers(market.offers);
  const directCryptoCount = market.offers.filter(
    (o) => o.provider === "vast" || o.provider === "vultr",
  ).length;
  const lowestPrice =
    market.offers.length > 0
      ? Math.min(...market.offers.map((o) => o.price_per_gpu_usd))
      : null;
  const aprLabel =
    stakingSnapshot.headlineAprPct > 0
      ? `${stakingSnapshot.headlineAprPct.toFixed(0)}% APR`
      : "Live Vault";

  return (
    <div className="bg-[#060907]">
      {/* Clean Atmospheric Hero */}
      <section className="relative overflow-hidden border-b border-[#1D2B22]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-70"
          style={{
            backgroundImage: "url('/brand/hero-snake.svg')",
            backgroundPosition: "72% 45%",
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "linear-gradient(90deg, rgba(6,9,7,0.97) 0%, rgba(6,9,7,0.92) 48%, rgba(6,9,7,0.62) 78%, rgba(6,9,7,0.88) 100%)",
          }}
        />

        <div className="relative z-10 mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-24">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#2C4736] bg-[#0F1B14]/90 px-3.5 py-1 text-xs font-medium text-[#51B67C]">
              <span className="h-2 w-2 rounded-full bg-[#51B67C]" />
              Solana Mainnet · {market.summary.totalOffers.toLocaleString()} live GPUs across{" "}
              {market.summary.connectedProviders} clouds
            </span>
            {liveToken.isLaunched ? (
              <Link
                href="/stake"
                className="inline-flex items-center gap-1.5 rounded-full border border-[#51B67C]/50 bg-[#51B67C]/15 px-3 py-1 text-xs font-semibold text-[#51B67C] transition-colors hover:bg-[#51B67C]/25"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {liveToken.ticker} Staking Live · {aprLabel}
              </Link>
            ) : (
              <Link
                href="/templates"
                className="inline-flex items-center gap-1.5 rounded-full border border-[#51B67C]/50 bg-[#51B67C]/15 px-3 py-1 text-xs font-semibold text-[#51B67C] transition-colors hover:bg-[#51B67C]/25"
              >
                <Sparkles className="h-3.5 w-3.5" />
                1-Click AI Stacks · Dedicated SSH
              </Link>
            )}
          </div>

          <h1 className="mt-6 max-w-3xl font-display text-4xl font-semibold leading-[1.08] tracking-[-0.03em] text-[#E5E9E4] sm:text-5xl lg:text-6xl">
            Rent AI GPUs privately with Solana crypto.
          </h1>

          <p className="mt-5 max-w-2xl text-base leading-relaxed text-[#9AA89E] sm:text-lg">
            Compare live GPU prices across {market.summary.connectedProviders} clouds in one
            screen, rent dedicated instances directly with{" "}
            <span className="font-medium text-[#E5E9E4]">
              USDC, SOL{liveToken.isLaunched ? `, ${liveToken.ticker},` : ""} or NVDAx
            </span>{" "}
            from your Solana wallet, and start with a{" "}
            <span className="font-medium text-[#51B67C]">free 5-minute GPU trial</span>.
          </p>

          {/* Primary Actions */}
          <div className="mt-8 flex flex-wrap items-center gap-3.5">
            <Link
              href="/market"
              className="inline-flex items-center gap-2 rounded-[6px] bg-[#51B67C] px-6 py-3.5 text-sm font-semibold text-[#060907] shadow-[0_0_24px_rgba(81,182,124,0.25)] transition-colors hover:bg-[#66C78E]"
            >
              Browse Live GPUs
              <ArrowRight className="h-4 w-4" />
            </Link>
            {liveToken.isLaunched && liveToken.ca ? (
              <>
                <Link
                  href="/stake"
                  className="inline-flex items-center gap-2 rounded-[6px] border border-[#51B67C]/60 bg-[#0F2418] px-5 py-3.5 text-sm font-semibold text-[#E5E9E4] transition-colors hover:border-[#51B67C] hover:bg-[#143020]"
                >
                  <Coins className="h-4 w-4 text-[#51B67C]" />
                  Stake {liveToken.ticker} ({aprLabel})
                </Link>
                <a
                  href={liveToken.buyUrl}
                  target="_blank"
                  rel="noopener"
                  className="inline-flex items-center gap-2 rounded-[6px] border border-[#2C4736] bg-[#0B120E] px-5 py-3.5 text-sm font-semibold text-[#51B67C] transition-colors hover:border-[#51B67C] hover:bg-[#101C14]"
                >
                  {liveToken.buyLabel}
                  <ArrowUpRight className="h-4 w-4" />
                </a>
              </>
            ) : (
              <>
                <Link
                  href="/templates"
                  className="inline-flex items-center gap-2 rounded-[6px] border border-[#51B67C]/60 bg-[#0F2418] px-5 py-3.5 text-sm font-semibold text-[#E5E9E4] transition-colors hover:border-[#51B67C] hover:bg-[#143020]"
                >
                  <Layers className="h-4 w-4 text-[#51B67C]" />
                  1-Click AI Templates
                </Link>
                <Link
                  href="/desk"
                  className="inline-flex items-center gap-2 rounded-[6px] border border-[#2C4736] bg-[#0B120E] px-5 py-3.5 text-sm font-semibold text-[#51B67C] transition-colors hover:border-[#51B67C] hover:bg-[#101C14]"
                >
                  <Lock className="h-4 w-4" />
                  Private Compute Desk
                </Link>
              </>
            )}
            <Link
              href="/broker"
              className="inline-flex items-center gap-2 rounded-[6px] border border-[#26382D] bg-[#0B120E] px-5 py-3.5 text-sm font-medium text-[#D5DDD7] transition-colors hover:border-[#51B67C] hover:text-[#E5E9E4]"
            >
              <MessageSquare className="h-4 w-4 text-[#51B67C]" />
              Ask AI GPU Helper
            </Link>
          </div>

          {liveToken.isLaunched && liveToken.ca ? (
            <div className="mt-7 flex flex-wrap items-center gap-2.5 rounded-[6px] border border-[#1E2E24] bg-[#0A100D]/90 px-4 py-2.5 text-xs text-[#8F9D93]">
              <span className="font-semibold text-[#51B67C]">{liveToken.ticker} Mint:</span>
              <span className="raw-ca select-all break-all font-mono text-[11px] text-[#D5DDD7]">
                {liveToken.ca}
              </span>
              <CopyContractButton contractAddress={liveToken.ca} />
              <a
                href={liveToken.explorerUrl}
                target="_blank"
                rel="noopener"
                className="inline-flex items-center gap-1 font-mono text-[11px] text-[#8F9D93] hover:text-[#51B67C]"
              >
                Solscan
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          ) : null}

          {/* Quick Trust Strip */}
          <div className="mt-8 grid max-w-3xl grid-cols-2 gap-4 border-t border-[#1D2B22] pt-6 sm:grid-cols-4">
            <div>
              <div className="text-xs text-[#8F9D93]">Lowest GPU right now</div>
              <div className="mt-1 font-mono text-lg font-semibold text-[#51B67C]">
                {lowestPrice !== null ? `$${lowestPrice.toFixed(2)}/hr` : "Live"}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#8F9D93]">Instant crypto GPUs</div>
              <div className="mt-1 font-mono text-lg font-semibold text-[#E5E9E4]">
                {directCryptoCount > 0 ? `${directCryptoCount}+ nodes` : "Live"}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#8F9D93]">Free trial</div>
              <div className="mt-1 font-mono text-lg font-semibold text-[#E5E9E4]">
                5 min SSH
              </div>
            </div>
            <div>
              <div className="text-xs text-[#8F9D93]">Settlement rail</div>
              <div className="mt-1 font-mono text-lg font-semibold text-[#51B67C]">
                Solana Mainnet
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Three Clear Pillars */}
      <section className="border-b border-[#1D2B22] py-14 sm:py-16">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="grid gap-5 md:grid-cols-3">
            <Link
              href="/market"
              className="group rounded-[8px] border border-[#223328] bg-[#0B110E] p-6 transition-colors hover:border-[#51B67C]"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-[6px] border border-[#2A4234] bg-[#101C14] text-[#51B67C]">
                <Zap className="h-5 w-5" />
              </div>
              <h2 className="mt-4 font-display text-lg font-semibold text-[#E5E9E4]">
                1. Rent GPUs Directly with Crypto
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#8F9D93]">
                Pick any live Vast.ai or Vultr GPU, pay with USDC, SOL
                {liveToken.isLaunched ? `, ${liveToken.ticker},` : ""} or NVDAx on Solana, or
                claim a 5-minute free trial with real SSH access in ~60 seconds.
              </p>
              <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#51B67C]">
                Open GPU Market
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </div>
            </Link>

            {liveToken.isLaunched ? (
              <Link
                href="/stake"
                className="group rounded-[8px] border border-[#223328] bg-[#0B110E] p-6 transition-colors hover:border-[#51B67C]"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-[6px] border border-[#2A4234] bg-[#101C14] text-[#51B67C]">
                    <Coins className="h-5 w-5" />
                  </div>
                  <span className="rounded-full border border-[#51B67C]/40 bg-[#51B67C]/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#51B67C]">
                    {aprLabel}
                  </span>
                </div>
                <h2 className="mt-4 font-display text-lg font-semibold text-[#E5E9E4]">
                  2. Stake {liveToken.ticker}, Zero Lockup
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#8F9D93]">
                  Earn continuous per-second {liveToken.ticker} rewards on Solana Mainnet,
                  withdraw anytime, and keep 100% of your platform fee discounts and voting weight.
                </p>
                <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#51B67C]">
                  Open Staking Vault
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </div>
              </Link>
            ) : (
              <Link
                href="/templates"
                className="group rounded-[8px] border border-[#223328] bg-[#0B110E] p-6 transition-colors hover:border-[#51B67C]"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-[6px] border border-[#2A4234] bg-[#101C14] text-[#51B67C]">
                    <Layers className="h-5 w-5" />
                  </div>
                  <span className="rounded-full border border-[#51B67C]/40 bg-[#51B67C]/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#51B67C]">
                    vLLM · ComfyUI
                  </span>
                </div>
                <h2 className="mt-4 font-display text-lg font-semibold text-[#E5E9E4]">
                  2. Launch 1-Click AI Stacks
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#8F9D93]">
                  Boot pre-configured vLLM OpenAI servers, Ollama + WebUI, ComfyUI Flux studios,
                  or Unsloth fine-tuning labs with non-custodial client-side SSH keys.
                </p>
                <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#51B67C]">
                  Browse AI Templates
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </div>
              </Link>
            )}

            <Link
              href="/broker"
              className="group rounded-[8px] border border-[#223328] bg-[#0B110E] p-6 transition-colors hover:border-[#51B67C]"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-[6px] border border-[#2A4234] bg-[#101C14] text-[#51B67C]">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <h2 className="mt-4 font-display text-lg font-semibold text-[#E5E9E4]">
                3. Not Sure Which GPU? Ask AI
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#8F9D93]">
                Tell our AI helper your model (Llama 70B, DeepSeek, Flux, training) and budget.
                It sizes VRAM and lets you rent right inside chat with zero-retention privacy.
              </p>
              <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#51B67C]">
                Chat with AI Helper
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </div>
            </Link>
          </div>
        </div>
      </section>

      {/* Popular GPUs Ready Right Now */}
      <section className="border-b border-[#1D2B22] py-14 sm:py-16">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-[#51B67C]">
                Live Inventory
              </div>
              <h2 className="mt-1 font-display text-2xl font-semibold tracking-[-0.02em] text-[#E5E9E4] sm:text-3xl">
                Popular GPUs Available Right Now
              </h2>
              <p className="mt-1.5 text-sm text-[#8F9D93]">
                Real-time prices across {market.summary.connectedProviders} cloud providers. No
                markup surprises.
              </p>
            </div>
            <Link
              href="/market"
              className="inline-flex items-center gap-1.5 rounded-[6px] border border-[#26382D] bg-[#0B120E] px-4 py-2 text-xs font-semibold text-[#E5E9E4] transition-colors hover:border-[#51B67C] hover:text-[#51B67C]"
            >
              See all {market.summary.totalOffers.toLocaleString()} GPUs
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {featured.map((offer) => {
              const isDirectCrypto =
                offer.provider === "vast" || offer.provider === "vultr";
              return (
                <Link
                  key={offer.id}
                  href={`/market?q=${encodeURIComponent(offer.gpu_model)}`}
                  className="group flex flex-col justify-between rounded-[8px] border border-[#223328] bg-[#0B110E] p-5 transition-colors hover:border-[#51B67C]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8F9D93]">
                        <Cpu className="h-3.5 w-3.5 text-[#51B67C]" />
                        {formatProviderName(offer.provider)}
                      </span>
                      {isDirectCrypto ? (
                        <span className="rounded-full border border-[#51B67C]/40 bg-[#51B67C]/10 px-2.5 py-0.5 text-[10px] font-semibold text-[#51B67C]">
                          Direct Crypto + Trial
                        </span>
                      ) : (
                        <span className="rounded-full border border-[#26382D] bg-[#101813] px-2.5 py-0.5 text-[10px] font-medium text-[#8F9D93]">
                          Live Quote
                        </span>
                      )}
                    </div>

                    <div className="mt-3 font-display text-lg font-semibold text-[#E5E9E4]">
                      {offer.gpu_count}x {offer.gpu_model}
                    </div>
                    <div className="mt-1 text-xs text-[#8F9D93]">
                      {offer.total_vram_gb} GB VRAM · {offer.region}
                    </div>
                  </div>

                  <div className="mt-5 flex items-baseline justify-between border-t border-[#1B2820] pt-3.5">
                    <div>
                      <span className="font-mono text-xl font-semibold text-[#51B67C]">
                        ${offer.price_per_gpu_usd.toFixed(2)}
                      </span>
                      <span className="ml-1 text-xs text-[#8F9D93]">/ GPU / hr</span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#D5DDD7] group-hover:text-[#51B67C]">
                      Rent
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* Power Tools Callout */}
      <section className="py-12">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="flex flex-col items-start justify-between gap-5 rounded-[8px] border border-[#223328] bg-[#0B110E] p-6 sm:flex-row sm:items-center">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-[#51B67C]">
                Need deeper analytics?
              </div>
              <h3 className="mt-1 font-display text-lg font-semibold text-[#E5E9E4]">
                Switch to Pro Mode anytime for orderbooks, spreads, VRAM sizer, x402 agent APIs, and Ed25519 receipts.
              </h3>
              <p className="mt-1 text-xs text-[#8F9D93]">
                Lite Mode keeps things clean and fast. Pro Mode unlocks every institutional desk tool in one click.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setUiMode("pro")}
                className="inline-flex items-center gap-1.5 rounded-[6px] border border-[#2C4736] bg-[#146B45] px-3.5 py-2 text-xs font-semibold text-[#F4F7F5] hover:bg-[#198255]"
              >
                Switch to Pro Mode
              </button>
              <Link
                href="/templates"
                className="inline-flex items-center gap-1.5 rounded-[6px] border border-[#26382D] bg-[#101813] px-3.5 py-2 text-xs font-medium text-[#D5DDD7] hover:border-[#51B67C] hover:text-[#E5E9E4]"
              >
                1-Click AI Templates
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
