import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Gauge } from "lucide-react";
import { BenchmarksTerminal } from "@/components/benchmarks/benchmarks-terminal";
import { CopyContractButton } from "@/components/token/copy-contract-button";
import {
  BENCHMARK_MODEL_PRESETS,
  parseBenchmarkSearchParams,
} from "@/lib/benchmarks/engine";
import { getMarketData } from "@/lib/providers/market-service";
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
  const hasModel =
    typeof resolved.model === "string" && resolved.model.length > 0;
  const input = parseBenchmarkSearchParams(resolved);
  const preset = BENCHMARK_MODEL_PRESETS.find((m) => m.id === input.modelId);

  const title =
    hasModel && preset
      ? `${preset.label} (${input.batchSize}x Batch) · GPU Speed & $/1M Tokens | Veyoph`
      : "Live GPU Inference Benchmarks · Tokens/sec & $/1M Tokens | Veyoph";

  const description =
    "Compare real-world LLM tokens/sec throughput and effective $/1M tokens across Nvidia H200, H100, A100, L40S, RTX 4090, and AMD MI300X using live GPU prices, then boot a private vLLM or Ollama endpoint in 60 seconds on Solana Mainnet.";

  return {
    title,
    description,
    alternates: {
      canonical: "https://veyoph.fun/benchmarks",
    },
    openGraph: {
      title,
      description,
      url: "https://veyoph.fun/benchmarks",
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

export default async function BenchmarksPage({
  searchParams,
}: {
  searchParams: SearchParamsPromise;
}) {
  const liveToken = resolveLiveTokenConfig();
  const [resolvedParams, marketDataset] = await Promise.all([
    searchParams,
    getMarketData({
      availability: "available_only",
      productCategory: "all_dedicated",
      sortBy: "price_per_gpu_asc",
      limit: 1500,
    }),
  ]);

  const initialInput = parseBenchmarkSearchParams(resolvedParams);

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      {/* Server-Rendered Masthead */}
      <div className="page-masthead border-b border-[#146B45] pb-10">
        <div className="inline-flex items-center gap-2 font-mono text-[11px] tracking-[0.16em] text-[#51B67C]">
          <Gauge className="h-3.5 w-3.5" />
          Roofline Throughput Engine · Live $/1M Tokens Economics
        </div>
        <h1 className="mt-3 font-display text-4xl font-semibold tracking-[-0.03em] text-[#E5E9E4] sm:text-5xl">
          Live GPU Speed &amp; $/1M Tokens Benchmarks
        </h1>
        <p className="mt-3 max-w-3xl text-base leading-relaxed text-[#8F9D93]">
          Estimate realistic single-user and batched{" "}
          <strong className="text-[#E5E9E4]">vLLM tokens/sec</strong> across{" "}
          <strong className="text-[#E5E9E4]">
            Nvidia H200, H100, A100, L40S, and RTX 4090
          </strong>
          , compare your effective{" "}
          <strong className="text-[#E5E9E4]">cost per 1M tokens</strong> against
          closed APIs using live multi-cloud rates, and launch the winning stack
          in 60 seconds with{" "}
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
              Solana Mainnet Settlement · Live 16-Cloud Throughput &amp; Cost
              Index
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/size"
              className="rounded-[2px] border border-[#26382D] bg-[#0C120E] px-3 py-1.5 text-[11px] text-[#E5E9E4] hover:border-[#51B67C]"
            >
              AI Model Sizer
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

      <BenchmarksTerminal
        offers={marketDataset.offers}
        initialInput={initialInput}
      />
    </div>
  );
}
