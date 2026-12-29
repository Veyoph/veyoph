import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Cpu } from "lucide-react";
import { ModelSizerTerminal } from "@/components/size/model-sizer-terminal";
import { CopyContractButton } from "@/components/token/copy-contract-button";
import { getMarketData } from "@/lib/providers/market-service";
import {
  calculateModelVram,
  parseSizerSearchParams,
  selectBalancedSizerOfferPool,
} from "@/lib/sizing/llm-sizer";
import { resolveLiveTokenConfig } from "@/lib/token";

export const dynamic = "force-dynamic";

type SearchParamsPromise = Promise<
  Record<string, string | string[] | undefined>
>;

export async function generateMetadata({
  searchParams,
}: {
  searchParams: SearchParamsPromise;
}): Promise<Metadata> {
  const resolved = await searchParams;
  const liveToken = resolveLiveTokenConfig();
  const hasModelParam =
    typeof resolved.model === "string" && resolved.model.length > 0;
  const input = parseSizerSearchParams(resolved);
  const breakdown = calculateModelVram(input);
  const railLabel = liveToken.isLaunched
    ? `${liveToken.ticker}, USDC, SOL, or NVDAx`
    : "USDC, SOL, or NVDAx";

  const title = hasModelParam
    ? `${breakdown.preset.label} (${breakdown.totalRequiredVramGb} GB VRAM) · AI Model Sizer | Veyoph`
    : "Interactive AI Model Sizer & Live GPU Matcher | Veyoph";

  const description = hasModelParam
    ? `Deterministic VRAM breakdown for ${breakdown.preset.label} (${breakdown.quantization.toUpperCase()}, ${Math.round(breakdown.contextTokens / 1024)}K context): ${breakdown.weightsGb} GB weights + ${breakdown.kvCacheGb} GB cache = ${breakdown.totalRequiredVramGb} GB recommended VRAM. Compare live 16-cloud GPU TCO and rent with ${railLabel} on Solana Mainnet.`
    : `Calculate exact LLM, MoE, and Diffusion VRAM requirements (model weights, GQA KV cache, training states, and safety headroom) and match live GPU offers across 16 clouds with 1-click ${railLabel} crypto checkout on Solana Mainnet.`;

  return {
    title,
    description,
    alternates: {
      canonical: "https://veyoph.fun/size",
    },
    openGraph: {
      title,
      description,
      url: "https://veyoph.fun/size",
      siteName: "Veyoph",
      type: "website",
      images: [
        {
          url: "/brand/og-card-v2.png",
          width: 1200,
          height: 630,
          alt: "Veyoph Private GPU Cloud on Solana",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: ["/brand/og-card-v2.png"],
    },
  };
}

export default async function ModelSizerPage({
  searchParams,
}: {
  searchParams: SearchParamsPromise;
}) {
  const liveToken = resolveLiveTokenConfig();
  const [resolvedParams, fullDataset] = await Promise.all([
    searchParams,
    getMarketData({
      availability: "available_only",
      productCategory: "all_dedicated",
      sortBy: "price_per_gpu_asc",
      limit: 1500,
    }),
  ]);

  const initialDataset = {
    ...fullDataset,
    offers: selectBalancedSizerOfferPool(fullDataset.offers, 350),
  };

  const initialInput = parseSizerSearchParams(resolvedParams);

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      {/* Server-Rendered Masthead */}
      <div className="page-masthead border-b border-[#146B45] pb-10">
        <div className="inline-flex items-center gap-2 font-mono text-[11px] tracking-[0.16em] text-[#51B67C]">
          <Cpu className="h-3.5 w-3.5" />
          Deterministic GQA VRAM Engine · Live 16-Cloud GPU Matcher
        </div>
        <h1 className="mt-3 font-display text-4xl font-semibold tracking-[-0.03em] text-[#E5E9E4] sm:text-5xl">
          Interactive AI Model Sizer &amp; Live GPU Matcher
        </h1>
        <p className="mt-3 max-w-3xl text-base leading-relaxed text-[#8F9D93]">
          Size open-weight LLMs, Mixture-of-Experts clusters, and Diffusion
          pipelines using{" "}
          <strong className="text-[#E5E9E4]">
            deterministic GQA KV-cache and training memory math
          </strong>
          , compare live multi-cloud TCO across 16 GPU networks, and boot
          matched <strong className="text-[#E5E9E4]">Vast.ai</strong> or{" "}
          <strong className="text-[#E5E9E4]">Vultr Cloud GPU</strong> nodes in
          one click with{" "}
          <strong className="text-[#E5E9E4]">
            {liveToken.isLaunched
              ? `${liveToken.ticker}, USDC, SOL, or NVDAx`
              : "USDC, SOL, or NVDAx"}
          </strong>{" "}
          on <strong className="text-[#E5E9E4]">Solana Mainnet</strong>.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-[2px] border border-[#146B45] bg-[#08110C] px-4 py-3 font-mono text-xs">
          {liveToken.isLaunched && liveToken.ca ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] tracking-wide text-[#51B67C]">
                {liveToken.ticker} Ecosystem Mint (Solana Mainnet):
              </span>
              <code className="break-all text-[#E5E9E4]">{liveToken.ca}</code>
              <CopyContractButton contractAddress={liveToken.ca} />
            </div>
          ) : (
            <div className="text-[11px] tracking-wide text-[#51B67C]">
              Solana Mainnet Compute Escrow · USDC, SOL &amp; NVDAx Instant
              Provisioning
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/benchmarks"
              className="rounded-[2px] border border-[#26382D] bg-[#0C120E] px-3 py-1.5 text-[11px] text-[#E5E9E4] hover:border-[#51B67C]"
            >
              GPU Benchmarks
            </Link>
            <Link
              href="/templates"
              className="rounded-[2px] border border-[#26382D] bg-[#0C120E] px-3 py-1.5 text-[11px] text-[#E5E9E4] hover:border-[#51B67C]"
            >
              1-Click Templates
            </Link>
            {liveToken.isLaunched && liveToken.buyUrl && (
              <a
                href={liveToken.buyUrl}
                target="_blank"
                rel="noopener"
                className="inline-flex items-center gap-1 rounded-[2px] border border-[#51B67C] bg-[#16834B] px-3 py-1.5 text-[11px] font-semibold text-[#060907] hover:bg-[#51B67C]"
              >
                {liveToken.buyLabel}
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </div>
      </div>

      <ModelSizerTerminal
        initialDataset={initialDataset}
        initialInput={initialInput}
      />
    </div>
  );
}
