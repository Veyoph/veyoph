"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Bot, Sparkles, X } from "lucide-react";
import { BrokerChatThread } from "@/components/broker/broker-chat-thread";
import { useUiMode } from "@/components/providers/ui-mode-provider";

export function FloatingBrokerWidget() {
  const pathname = usePathname();
  const { isLite } = useUiMode();
  const [open, setOpen] = useState(false);

  if (pathname === "/broker") {
    return null;
  }

  return (
    <div className="fixed right-4 bottom-4 z-40">
      {open ? (
        <div
          className={`w-[calc(100vw-2rem)] max-w-lg border border-[#16834B] bg-[#060907] shadow-2xl ${
            isLite ? "overflow-hidden rounded-2xl" : "rounded-[2px]"
          }`}
        >
          <div className="flex items-center justify-between border-b border-[#26382D] bg-[#08130D] px-4 py-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#51B67C]">
              <Bot className="h-4 w-4" />
              <span>{isLite ? "AI GPU Helper" : "AI Broker · Rent Vast.ai & Vultr in Chat"}</span>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href="/broker"
                onClick={() => setOpen(false)}
                className="inline-flex items-center gap-1 rounded-md border border-[#26382D] bg-[#0C120E] px-2.5 py-1 text-xs text-[#E5E9E4] hover:border-[#51B67C]"
              >
                Full Chat
                <ArrowUpRight className="h-3 w-3" />
              </Link>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close AI Broker chat drawer"
                className="rounded-md border border-[#26382D] p-1 text-[#8F9D93] hover:text-[#E5E9E4]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <BrokerChatThread compact />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={
            isLite
              ? "inline-flex items-center gap-2 rounded-full border border-[#2C5E43] bg-[#0A1610] px-5 py-3 text-sm font-medium text-[#E5E9E4] shadow-xl transition-all hover:border-[#51B67C] hover:bg-[#0E2218]"
              : "inline-flex items-center gap-2 rounded-[2px] border border-[#51B67C] bg-[#08130D] px-4 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#E5E9E4] shadow-xl transition-colors hover:bg-[#0C442C]"
          }
        >
          <Sparkles className="h-4 w-4 text-[#51B67C]" />
          <span>{isLite ? "Ask AI · Rent GPU" : "AI Chat · Rent GPU Crypto"}</span>
        </button>
      )}
    </div>
  );
}
