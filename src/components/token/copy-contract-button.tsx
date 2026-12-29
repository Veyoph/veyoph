"use client";

import React, { useState } from "react";
import { Check, Copy } from "lucide-react";
import { TOKEN_CA } from "@/lib/token";

export function CopyContractButton({
  contractAddress,
  fallbackAddress,
  className = "",
}: {
  contractAddress?: string;
  fallbackAddress?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const winCfg =
      typeof window !== "undefined"
        ? (window as unknown as { __VEYOPH_TOKEN__?: { ca?: string } })
            .__VEYOPH_TOKEN__?.ca
        : undefined;
    const value = (
      contractAddress ||
      winCfg ||
      TOKEN_CA ||
      fallbackAddress ||
      ""
    ).trim();
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in non-secure context
    }
  };

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      className={`inline-flex items-center gap-1.5 rounded-[2px] border border-[#26382D] bg-[#101B14] px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-[#E5E9E4] transition-colors hover:border-[#51B67C] hover:text-[#51B67C] ${className}`}
      aria-label="Copy token mint address"
    >
      {copied ? (
        <Check className="h-3 w-3 text-[#51B67C]" />
      ) : (
        <Copy className="h-3 w-3 text-[#8F9D93]" />
      )}
      <span>{copied ? "Copied" : "Copy CA"}</span>
    </button>
  );
}
