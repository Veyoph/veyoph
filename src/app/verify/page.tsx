import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, ShieldCheck } from "lucide-react";
import { CopyContractButton } from "@/components/token/copy-contract-button";
import { VerificationTerminal } from "@/components/verify/verification-terminal";
import { getAuthorityPublicKey } from "@/lib/crypto/signing-authority";
import { issueReferenceSampleComputeReceipt } from "@/lib/receipts/service";
import { SOLANA_MAINNET_CHAIN_ID } from "@/lib/solana";
import { resolveLiveTokenConfig } from "@/lib/token";
import {
  generateZkBudgetSolvabilityProof,
  getPedersenGeneratorH,
} from "@/lib/zk/solvability";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Cryptographic Verifier · Receipts & ZK Solvability | Veyoph",
  description:
    "Verify Ed25519 + 8-leaf SHA-256 Merkle Cryptographic Compute Receipts and secp256k1 Pedersen + Borromean Zero-Knowledge Budget Solvability Proofs on Solana Mainnet.",
};

export default function VerifyPage() {
  const liveToken = resolveLiveTokenConfig();
  const receiptAuthority = getAuthorityPublicKey("compute-receipt");
  const liquidityAuthority = getAuthorityPublicKey("liquidity-attestation");
  const sampleReceipt = issueReferenceSampleComputeReceipt();
  const genH = getPedersenGeneratorH();
  const sampleZkBundle = generateZkBudgetSolvabilityProof({
    maxBudgetUsd: 14_500,
    floorUsd: 6_000,
    scopeContext: "REQ-2026-REF404",
    chainId: SOLANA_MAINNET_CHAIN_ID,
  });

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      {/* Masthead */}
      <div className="page-masthead border-b border-[#146B45] pb-10">
        <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-[#51B67C]">
          <ShieldCheck className="h-3.5 w-3.5" />
          Phase 04 Live · Verifiable Confidential Compute
        </div>
        <h1 className="mt-3 font-display text-4xl font-semibold tracking-[-0.03em] text-[#E5E9E4] sm:text-5xl">
          Cryptographic Receipt &amp; ZK Solvability Verifier
        </h1>
        <p className="mt-3 max-w-3xl text-base leading-relaxed text-[#8F9D93]">
          Independently verify{" "}
          <strong className="text-[#E5E9E4]">
            Ed25519 + SHA-256 Merkle Compute Receipts
          </strong>{" "}
          (including selective leaf redaction for private audits) and generate
          or audit{" "}
          <strong className="text-[#E5E9E4]">
            secp256k1 Pedersen + Borromean Zero-Knowledge Budget Solvability
            Proofs
          </strong>{" "}
          entirely in your browser or via REST API.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-[2px] border border-[#146B45] bg-[#08110C] px-4 py-3 font-mono text-xs">
          {liveToken.isLaunched && liveToken.ca ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] uppercase tracking-wider text-[#51B67C]">
                {liveToken.ticker} Ecosystem Mint (Solana Mainnet):
              </span>
              <code className="break-all text-[#E5E9E4]">{liveToken.ca}</code>
              <CopyContractButton contractAddress={liveToken.ca} />
            </div>
          ) : (
            <div className="text-[11px] tracking-wide text-[#51B67C]">
              Ed25519 Signed 8-Leaf Merkle Receipts · Solana Mainnet Settlement
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/desk"
              className="rounded-[2px] border border-[#26382D] bg-[#0C120E] px-3 py-1.5 text-[11px] uppercase text-[#E5E9E4] hover:border-[#51B67C]"
            >
              Private Desk
            </Link>
            {liveToken.isLaunched && liveToken.buyUrl && (
              <a
                href={liveToken.buyUrl}
                target="_blank"
                rel="noopener"
                className="inline-flex items-center gap-1 rounded-[2px] border border-[#51B67C] bg-[#16834B] px-3 py-1.5 text-[11px] font-semibold uppercase text-[#060907] hover:bg-[#51B67C]"
              >
                {liveToken.buyLabel}
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </div>
      </div>

      <VerificationTerminal
        initialSampleReceipt={sampleReceipt}
        receiptAuthority={receiptAuthority}
        initialSampleZkProof={sampleZkBundle.proof}
        liquidityAuthority={liquidityAuthority}
        generatorHHex={genH.hex}
        generatorHCounter={genH.counter}
      />
    </div>
  );
}
