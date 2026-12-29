import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Layers } from "lucide-react";
import { TemplatesTerminal } from "@/components/templates/templates-terminal";
import { CopyContractButton } from "@/components/token/copy-contract-button";
import { getMarketData } from "@/lib/providers/market-service";
import {
  getStackModelChoiceById,
  type AiTemplateCategory,
  type StackModelChoiceId,
} from "@/lib/rentals/ai-templates";
import { resolveLiveTokenConfig } from "@/lib/token";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const liveToken = resolveLiveTokenConfig();
  const railLabel = liveToken.isLaunched
    ? `${liveToken.ticker}, USDC, SOL, or NVDAx`
    : "USDC, SOL, or NVDAx";
  return {
    title: "1-Click AI GPU Templates · vLLM, Ollama, ComfyUI & Unsloth | Veyoph",
    description: `Deploy ready-to-use private OpenAI APIs (vLLM & SGLang), Ollama + Open WebUI workspaces, ComfyUI + Flux.1 visual studios, and JupyterLab + Unsloth LoRA fine-tuning nodes in 1 click with ${railLabel} on Solana Mainnet.`,
    alternates: {
      canonical: "https://veyoph.fun/templates",
    },
    openGraph: {
      title:
        "1-Click AI GPU Templates · vLLM, Ollama, ComfyUI & Unsloth | Veyoph",
      description:
        "Boot ready-to-run private LLM endpoints, chat UIs, Flux.1 image studios, and LoRA fine-tuning notebooks on Vast.ai and Vultr Cloud GPU settled via Solana Mainnet escrow.",
      url: "https://veyoph.fun/templates",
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
      title:
        "1-Click AI GPU Templates · vLLM, Ollama, ComfyUI & Unsloth | Veyoph",
      description:
        "Boot ready-to-run private LLM endpoints, chat UIs, Flux.1 image studios, and LoRA fine-tuning notebooks on Vast.ai and Vultr Cloud GPU settled via Solana Mainnet escrow.",
      images: ["/brand/og-card-v2.png"],
    },
  };
}

const VALID_CATEGORIES = new Set<string>([
  "all",
  "openai_api",
  "chat_ui",
  "image_gen",
  "finetune",
  "base_cuda",
]);

export default async function TemplatesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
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

  const directOffers = marketDataset.offers.filter(
    (o) => o.provider === "vast" || o.provider === "vultr"
  );

  const rawCategory =
    typeof resolvedParams.category === "string"
      ? resolvedParams.category.trim().toLowerCase()
      : "all";
  const initialCategory: AiTemplateCategory | "all" = VALID_CATEGORIES.has(
    rawCategory
  )
    ? (rawCategory as AiTemplateCategory | "all")
    : "all";

  const rawModel =
    typeof resolvedParams.model === "string" ? resolvedParams.model : "auto";
  const initialModelId: StackModelChoiceId =
    getStackModelChoiceById(rawModel).id;

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      {/* Server-Rendered Masthead */}
      <div className="page-masthead border-b border-[#146B45] pb-10">
        <div className="inline-flex items-center gap-2 font-mono text-[11px] tracking-[0.16em] text-[#51B67C]">
          <Layers className="h-3.5 w-3.5" />
          1-Click AI Stacks · Zero Manual Environment Setup
        </div>
        <h1 className="mt-3 font-display text-4xl font-semibold tracking-[-0.03em] text-[#E5E9E4] sm:text-5xl">
          Ready-to-Run AI GPU Templates
        </h1>
        <p className="mt-3 max-w-3xl text-base leading-relaxed text-[#8F9D93]">
          Launch a preconfigured{" "}
          <strong className="text-[#E5E9E4]">vLLM OpenAI API endpoint</strong>,{" "}
          <strong className="text-[#E5E9E4]">Ollama + Open WebUI</strong>{" "}
          private chat workspace,{" "}
          <strong className="text-[#E5E9E4]">ComfyUI + Flux.1</strong> studio,
          or{" "}
          <strong className="text-[#E5E9E4]">JupyterLab + Unsloth LoRA</strong>{" "}
          fine-tuning server on{" "}
          <strong className="text-[#E5E9E4]">Vast.ai</strong> and{" "}
          <strong className="text-[#E5E9E4]">Vultr Cloud GPU</strong> in one
          click using{" "}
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
              Solana Mainnet Escrow · Automated SSH &amp; Bearer API Key
              Bootstrap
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
              href="/benchmarks"
              className="rounded-[2px] border border-[#26382D] bg-[#0C120E] px-3 py-1.5 text-[11px] text-[#E5E9E4] hover:border-[#51B67C]"
            >
              GPU Benchmarks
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

      <TemplatesTerminal
        directOffers={directOffers}
        initialCategory={initialCategory}
        initialModelId={initialModelId}
      />
    </div>
  );
}
