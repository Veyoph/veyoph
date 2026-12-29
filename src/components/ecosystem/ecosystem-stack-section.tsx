import React from "react";
import { ArrowUpRight, Cpu, Lock, Network, ShieldCheck, Wallet } from "lucide-react";

interface EcosystemPartnerItem {
  name: string;
  role: string;
  href: string;
  linkLabel: string;
  summary: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ECOSYSTEM_PARTNERS: EcosystemPartnerItem[] = [
  {
    name: "Solana Mainnet",
    role: "Sub-Second Settlement Layer",
    href: "https://solana.com",
    linkLabel: "solana.com",
    summary:
      "400ms slot finality and sub-cent transaction fees powering non-custodial USDC, SOL, and NVDAx GPU escrow leases via the veyoph_compute_escrow Anchor program.",
    icon: ShieldCheck,
  },
  {
    name: "Phantom, Solflare & Backpack",
    role: "Ed25519 SIWS & SPL Wallets",
    href: "https://phantom.com",
    linkLabel: "phantom.com",
    summary:
      "Gasless off-chain Ed25519 Sign-In With Solana authentication and 1-click SPL Token TransferChecked settlement without custodial deposit balances.",
    icon: Wallet,
  },
  {
    name: "Moth",
    role: "Zero-Retention Private Inference",
    href: "https://runmoth.ai",
    linkLabel: "runmoth.ai",
    summary:
      "Confidential inference layer powering Private Session synthesis inside the Veyoph AI Compute Broker while stripping caller wallet identity.",
    icon: Lock,
  },
  {
    name: "NVDAx (Backed xStocks)",
    role: "Tokenized Silicon Pricing Index",
    href: "https://solscan.io/token/Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh",
    linkLabel: "Solscan NVDAx",
    summary:
      "Live SPL tokenized Nvidia equity index pricing 1 NVDAx in real-time H100, H200, B200, and RTX 4090 GPU compute hours on Solana Mainnet.",
    icon: Cpu,
  },
  {
    name: "x402 & MCP Agent Standard",
    role: "Autonomous Compute Execution",
    href: "https://veyoph.fun/api/v1/openapi.json",
    linkLabel: "OpenAPI 3.1",
    summary:
      "Machine-native HTTP 402 quote-to-SSH lifecycle and JSON-RPC 2.0 stdio MCP server enabling AI agents to size models and lease dedicated GPUs.",
    icon: Network,
  },
];

export function EcosystemStackSection({ compact = false }: { compact?: boolean }) {
  return (
    <div className={compact ? "mt-10" : "mt-14 border-t border-[#26382D] pt-12"}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#51B67C]">
            Solana Mainnet Compute Stack
          </div>
          <h3 className="mt-2 font-display text-2xl font-semibold tracking-[-0.02em] text-[#E5E9E4]">
            Composable Agent &amp; Settlement Infrastructure
          </h3>
          <p className="mt-2 max-w-2xl text-xs leading-relaxed text-[#8F9D93]">
            Veyoph integrates natively with Solana Mainnet wallets, SPL settlement rails, confidential inference, and x402 autonomous agent protocols.
          </p>
        </div>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {ECOSYSTEM_PARTNERS.map((partner) => {
          const Icon = partner.icon;
          return (
            <a
              key={partner.name}
              href={partner.href}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex flex-col justify-between rounded-[2px] border border-[#26382D] bg-[#0C120E] p-5 transition-colors hover:border-[#51B67C]"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-widest text-[#51B67C]">
                    {partner.role}
                  </span>
                  <Icon className="h-4 w-4 text-[#51B67C]" />
                </div>
                <div className="mt-3 font-display text-lg font-semibold text-[#E5E9E4]">
                  {partner.name}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[#8F9D93]">
                  {partner.summary}
                </p>
              </div>

              <div className="mt-4 inline-flex items-center gap-1.5 border-t border-[#26382D] pt-3 font-mono text-[11px] text-[#51B67C] group-hover:text-[#E5E9E4]">
                <span>{partner.linkLabel}</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </div>
            </a>
          );
        })}
      </div>
    </div>
  );
}
