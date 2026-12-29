"use client";

import React from "react";
import { Cpu } from "lucide-react";
import { BrokerChatThread } from "@/components/broker/broker-chat-thread";
import { useUiMode } from "@/components/providers/ui-mode-provider";
import { resolveLiveTokenConfig } from "@/lib/token";

export default function AiBrokerPage() {
  const { isLite } = useUiMode();
  const liveToken = resolveLiveTokenConfig();

  if (isLite) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
        <div className="mx-auto max-w-xl text-center">
          <h1 className="font-display text-4xl font-semibold tracking-[-0.03em] text-[#E5E9E4] sm:text-5xl">
            AI GPU Helper
          </h1>
          <p className="mt-4 text-lg leading-relaxed text-[#9AA89E]">
            Tell the assistant what AI model or task you want to run and rent a
            matching GPU right inside chat on Solana.
          </p>
        </div>

        <div className="mt-10 overflow-hidden rounded-2xl border border-[#1E3327] bg-[#080E0A]">
          <BrokerChatThread />
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="page-masthead border-b border-[#146B45] pb-8">
        <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-[#51B67C]">
          <Cpu className="h-3.5 w-3.5" />
          In-Chat Hardware Sizing &amp; Pure-Crypto Solana Checkout
        </div>
        <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight text-[#E5E9E4]">
          AI Compute Broker Chat
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#8F9D93]">
          Size AI models, compare live multi-cloud rates, and rent Vast.ai or
          Vultr GPU instances directly inside the chat thread using{" "}
          {liveToken.isLaunched
            ? `USDC, SOL, NVDAx, or ${liveToken.ticker}`
            : "USDC, SOL, or NVDAx"}{" "}
          on Solana Mainnet with browser-generated Ed25519 SSH keys.
        </p>
      </div>

      <div className="mt-6">
        <BrokerChatThread />
      </div>
    </div>
  );
}
