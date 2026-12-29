"use client";

import React from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { CopyContractButton } from "@/components/token/copy-contract-button";
import { useUiMode } from "@/components/providers/ui-mode-provider";
import {
  VEYOPH_ANCHOR_ESCROW_PUBLIC_URL,
  VEYOPH_GITHUB_ORG_URL,
  VEYOPH_GITHUB_REPO_URL,
  VEYOPH_MCP_PUBLIC_URL,
  VEYOPH_X_URL,
} from "@/lib/repo-links";
import { resolveLiveTokenConfig } from "@/lib/token";

export function Footer() {
  const { isLite, setUiMode } = useUiMode();
  const liveToken = resolveLiveTokenConfig();

  if (isLite) {
    return (
      <footer className="border-t border-[#16231B] bg-[#060907]">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-6 px-4 py-10 sm:flex-row sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/logo.svg"
              alt=""
              aria-hidden="true"
              width={22}
              height={22}
              className="h-[22px] w-[22px] rounded-[4px]"
            />
            <span className="font-display text-sm font-semibold tracking-[0.06em] text-[#E5E9E4]">
              Veyoph
            </span>
          </div>

          <nav
            aria-label="Footer Links"
            className="flex flex-wrap items-center justify-center gap-6 text-sm text-[#8F9D93]"
          >
            <Link href="/market" className="hover:text-[#E5E9E4]">
              Rent GPUs
            </Link>
            <Link href="/size" className="hover:text-[#E5E9E4]">
              Model Sizer
            </Link>
            <Link href="/benchmarks" className="hover:text-[#E5E9E4]">
              Benchmarks
            </Link>
            <Link href="/templates" className="hover:text-[#E5E9E4]">
              AI Templates
            </Link>
            {liveToken.isLaunched && (
              <>
                <Link href="/token" className="hover:text-[#E5E9E4]">
                  Token
                </Link>
                <Link href="/stake" className="hover:text-[#E5E9E4]">
                  Staking
                </Link>
                <Link href="/vote" className="hover:text-[#E5E9E4]">
                  Vote
                </Link>
                <Link href="/utility" className="hover:text-[#E5E9E4]">
                  Utility
                </Link>
              </>
            )}
            <Link href="/verify" className="hover:text-[#E5E9E4]">
              Verify
            </Link>
            <Link href="/broker" className="hover:text-[#E5E9E4]">
              AI Helper
            </Link>
            <Link href="/privacy" className="hover:text-[#E5E9E4]">
              Privacy
            </Link>
            <button
              type="button"
              onClick={() => setUiMode("pro")}
              className="text-[#51B67C] hover:underline"
            >
              Switch to Pro
            </button>
          </nav>

          <div className="flex items-center gap-4 text-sm text-[#8F9D93]">
            <a
              href={VEYOPH_X_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 hover:text-[#E5E9E4]"
            >
              X (@Veyoph)
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
            <a
              href={VEYOPH_GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 hover:text-[#E5E9E4]"
            >
              GitHub
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
        {liveToken.isLaunched && liveToken.ca ? (
          <div className="border-t border-[#16231B] bg-[#080D0A]">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 font-mono text-xs sm:px-6 lg:px-8">
              <div className="flex flex-wrap items-center gap-2 text-[#8F9D93]">
                <span className="text-[#5CE898]">{liveToken.ticker || "SPL"} CA:</span>
                <span data-raw-ca className="break-all text-[#E5E9E4]">
                  {liveToken.ca}
                </span>
                <CopyContractButton contractAddress={liveToken.ca} />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <a
                  href={liveToken.buyUrl}
                  target="_blank"
                  rel="noopener"
                  className="inline-flex items-center gap-1 text-[#5CE898] hover:underline"
                >
                  <span>{liveToken.buyLabel}</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
                <a
                  href={liveToken.explorerUrl}
                  target="_blank"
                  rel="noopener"
                  className="inline-flex items-center gap-1 text-[#8F9D93] hover:text-[#E5E9E4]"
                >
                  <span>Solscan</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          </div>
        ) : null}
      </footer>
    );
  }

  return (
    <footer className="surface-emerald-deep relative isolate overflow-hidden border-t border-[#146B45]">
      <div aria-hidden="true" className="guilloche-band !bg-transparent opacity-90" />
      <div aria-hidden="true" className="ornament ornament-field inset-0 opacity-40" />
      <div
        aria-hidden="true"
        className="ornament ornament-seal -bottom-24 -right-24 hidden h-[360px] w-[360px] opacity-35 lg:block"
      />
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-8 md:grid-cols-12">
          <div className="md:col-span-5">
            <div className="flex items-center gap-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/logo.svg"
                alt=""
                aria-hidden="true"
                width={22}
                height={22}
                className="h-[22px] w-[22px] rounded-[2px]"
              />
              <span className="font-display text-sm font-semibold tracking-[0.06em] text-[#E5E9E4]">
                Veyoph
              </span>
            </div>
            <p className="mt-3 max-w-md text-xs leading-relaxed text-[#8F9D93]">
              Private Compute Infrastructure on Solana Mainnet. Real-time discovery,
              deterministic cost analysis, 1-click AI stack provisioning, and
              confidential procurement across 16 global GPU clouds.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <a
                href={VEYOPH_GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#26382D] bg-[#0C120E] px-3 py-1.5 font-mono text-[11px] tracking-wider text-[#E5E9E4] transition-colors hover:border-[#51B67C] hover:text-[#51B67C]"
              >
                GitHub
                <ArrowUpRight className="h-3 w-3" />
              </a>
              <a
                href={VEYOPH_X_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#26382D] bg-[#0C120E] px-3 py-1.5 font-mono text-[11px] tracking-wider text-[#E5E9E4] transition-colors hover:border-[#51B67C] hover:text-[#51B67C]"
              >
                X (@Veyoph)
                <ArrowUpRight className="h-3 w-3" />
              </a>
              {liveToken.isLaunched && liveToken.buyUrl && (
                <>
                  <a
                    href={liveToken.buyUrl}
                    target="_blank"
                    rel="noopener"
                    className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#19A35B] bg-[#0C442C]/50 px-3 py-1.5 font-mono text-[11px] tracking-wider text-[#5CE898] transition-colors hover:border-[#5CE898]"
                  >
                    {liveToken.buyLabel}
                    <ArrowUpRight className="h-3 w-3" />
                  </a>
                  <a
                    href={liveToken.explorerUrl}
                    target="_blank"
                    rel="noopener"
                    className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#26382D] bg-[#0C120E] px-3 py-1.5 font-mono text-[11px] tracking-wider text-[#E5E9E4] transition-colors hover:border-[#51B67C] hover:text-[#51B67C]"
                  >
                    Solscan
                    <ArrowUpRight className="h-3 w-3" />
                  </a>
                </>
              )}
            </div>
            {liveToken.isLaunched && liveToken.ca ? (
              <div className="mt-4 flex flex-wrap items-center gap-2 rounded-[2px] border border-[#26382D] bg-[#080D0A] px-3 py-2 font-mono text-[11px]">
                <span className="text-[#5CE898]">{liveToken.ticker || "SPL"} CA:</span>
                <span data-raw-ca className="break-all text-[#E5E9E4]">
                  {liveToken.ca}
                </span>
                <CopyContractButton contractAddress={liveToken.ca} />
              </div>
            ) : null}
            <p className="mt-5 max-w-lg font-mono text-[11px] leading-relaxed text-[#65736A]">
              Independent infrastructure project built for Ed25519 Sign-In With
              Solana and non-custodial SPL settlement on Solana Mainnet. Veyoph is
              not affiliated with or operated by the Solana Foundation, Vast.ai,
              Runpod, Cudo Compute, Vultr, Akash Network, Lambda, Crusoe, Scaleway,
              Hyperstack, Massed Compute, Paperspace, or Denvr Dataworks.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-4 md:col-span-7">
            <div>
              <h3 className="font-mono text-[11px] uppercase tracking-widest text-[#65736A]">
                Platform
              </h3>
              <ul className="mt-3 space-y-2 text-xs text-[#8F9D93]">
                <li>
                  <Link href="/market" className="hover:text-[#E5E9E4]">
                    GPU Market
                  </Link>
                </li>
                <li>
                  <Link href="/size" className="hover:text-[#E5E9E4]">
                    AI Model Sizer
                  </Link>
                </li>
                <li>
                  <Link href="/benchmarks" className="hover:text-[#E5E9E4]">
                    GPU Benchmarks
                  </Link>
                </li>
                <li>
                  <Link href="/templates" className="hover:text-[#E5E9E4]">
                    1-Click AI Templates
                  </Link>
                </li>
                <li>
                  <Link href="/desk" className="hover:text-[#E5E9E4]">
                    Private Compute Desk
                  </Link>
                </li>
                <li>
                  <Link href="/suppliers" className="hover:text-[#E5E9E4]">
                    Supplier Portal
                  </Link>
                </li>
                <li>
                  <Link href="/verify" className="hover:text-[#E5E9E4]">
                    ZK & Receipt Verifier
                  </Link>
                </li>
                <li>
                  <Link href="/broker" className="hover:text-[#E5E9E4]">
                    AI Compute Broker
                  </Link>
                </li>
                {liveToken.isLaunched && (
                  <>
                    <li>
                      <Link href="/token" className="hover:text-[#E5E9E4]">
                        Token Overview
                      </Link>
                    </li>
                    <li>
                      <Link href="/stake" className="hover:text-[#E5E9E4]">
                        Token Staking
                      </Link>
                    </li>
                    <li>
                      <Link href="/vote" className="hover:text-[#E5E9E4]">
                        Governance Voting
                      </Link>
                    </li>
                    <li>
                      <Link href="/utility" className="hover:text-[#E5E9E4]">
                        Platform Utility
                      </Link>
                    </li>
                  </>
                )}
                <li>
                  <Link href="/roadmap" className="hover:text-[#E5E9E4]">
                    Roadmap
                  </Link>
                </li>
                <li>
                  <Link href="/dashboard" className="hover:text-[#E5E9E4]">
                    User Dashboard
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="font-mono text-[11px] uppercase tracking-widest text-[#65736A]">
                Developers
              </h3>
              <ul className="mt-3 space-y-2 text-xs text-[#8F9D93]">
                <li>
                  <Link href="/docs" className="hover:text-[#E5E9E4]">
                    Documentation
                  </Link>
                </li>
                <li>
                  <Link href="/changelog" className="hover:text-[#E5E9E4]">
                    Changelog
                  </Link>
                </li>
                <li>
                  <Link href="/docs#agent-api" className="hover:text-[#E5E9E4]">
                    Read-Only Agent API
                  </Link>
                </li>
                <li>
                  <a
                    href="/api/v1/openapi.json"
                    className="hover:text-[#E5E9E4]"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    OpenAPI 3.1 Spec
                  </a>
                </li>
                <li>
                  <a
                    href="/feed.xml"
                    className="hover:text-[#E5E9E4]"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Atom Release Feed
                  </a>
                </li>
                <li>
                  <a
                    href={VEYOPH_ANCHOR_ESCROW_PUBLIC_URL}
                    className="hover:text-[#E5E9E4]"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Anchor Escrow Program
                  </a>
                </li>
                <li>
                  <a
                    href={VEYOPH_MCP_PUBLIC_URL}
                    className="hover:text-[#E5E9E4]"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    MCP Agent Server
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="font-mono text-[11px] uppercase tracking-widest text-[#65736A]">
                Community
              </h3>
              <ul className="mt-3 space-y-2 text-xs text-[#8F9D93]">
                <li>
                  <a
                    href={VEYOPH_GITHUB_ORG_URL}
                    className="hover:text-[#E5E9E4]"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    GitHub (Veyoph)
                  </a>
                </li>
                <li>
                  <a
                    href={VEYOPH_X_URL}
                    className="hover:text-[#E5E9E4]"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    X (@Veyoph)
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="font-mono text-[11px] uppercase tracking-widest text-[#65736A]">
                Legal & Specs
              </h3>
              <ul className="mt-3 space-y-2 text-xs text-[#8F9D93]">
                {liveToken.isLaunched && (
                  <li>
                    <Link href="/vote" className="text-[#51B67C] hover:text-[#E5E9E4]">
                      Governance Voting
                    </Link>
                  </li>
                )}
                <li>
                  <Link href="/privacy" className="hover:text-[#E5E9E4]">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link href="/terms" className="hover:text-[#E5E9E4]">
                    Terms of Use
                  </Link>
                </li>
                <li>
                  <a
                    href="/.well-known/security.txt"
                    className="hover:text-[#E5E9E4]"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    security.txt
                  </a>
                </li>
                <li>
                  <a
                    href="/llms.txt"
                    className="hover:text-[#E5E9E4]"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    llms.txt
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-col justify-between gap-3 border-t border-[#26382D] pt-6 sm:flex-row sm:items-center">
          <span className="font-mono text-[11px] text-[#65736A]">
            Veyoph · Private GPU Infrastructure on Solana
          </span>
          <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] text-[#65736A]">
            <a
              href={VEYOPH_GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#E5E9E4]"
            >
              GitHub
            </a>
            <span>·</span>
            <a
              href={VEYOPH_X_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#E5E9E4]"
            >
              @Veyoph
            </a>
            <span>·</span>
            <span>Solana Mainnet · Read-Only Agent API v1</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
