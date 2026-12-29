"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  EyeOff,
  FileCheck2,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Terminal,
  Wallet,
} from "lucide-react";
import {
  useAuthSession,
  useSolanaWallet,
} from "@/components/providers/app-providers";
import { ReceiptInspectorModal } from "@/components/receipts/receipt-inspector-modal";
import { VastCryptoCheckoutModal } from "@/components/rentals/vast-crypto-checkout-modal";
import { sealDeskBudgetClientSide } from "@/lib/client-crypto";
import type { NormalizedGpuOffer } from "@/lib/providers/types";
import type { DecryptedComputeRequestView } from "@/lib/requests/service";
import { resolveLiveTokenConfig } from "@/lib/token";
import {
  computeEffectiveDeskFee,
  formatBpsPercent,
  formatTokenAmount,
  SETTLEMENT_ASSET_META,
  SETTLEMENT_ASSETS,
  type HolderTierId,
  type SettlementAsset,
} from "@/lib/token-utility";
import {
  generateZkBudgetSolvabilityProof,
  saveZkOpeningLocally,
} from "@/lib/zk/solvability";

const GPU_CHOICES = [
  "Any compatible GPU",
  "H100 SXM",
  "H100 PCIe",
  "H200",
  "A100 SXM",
  "A100 PCIe",
  "L40S",
  "RTX 6000 Ada",
  "RTX A6000",
  "RTX 5090",
  "RTX 4090",
  "MI300X",
];

const WORKLOAD_CHOICES = [
  "",
  "LLM Inference",
  "Model Fine-Tuning / LoRA",
  "Pre-training / Multi-Node",
  "Image / Video Generation",
  "Embeddings / Batch Processing",
  "Scientific / Quantitative Compute",
  "Unspecified / Private",
];

type CreatedReceipt = DecryptedComputeRequestView;

export default function PrivateComputeDeskPage() {
  const liveToken = resolveLiveTokenConfig();
  const wallet = useSolanaWallet();
  const auth = useAuthSession();

  const availableSettlementAssets = useMemo(
    () => SETTLEMENT_ASSETS.filter((a) => a !== "SPL" || liveToken.isLaunched),
    [liveToken.isLaunched],
  );

  const tomorrowIso = useMemo(() => {
    const d = new Date(Date.now() + 86_400_000);
    return d.toISOString().slice(0, 10);
  }, []);

  const [preferredGpuModel, setPreferredGpuModel] =
    useState("Any compatible GPU");
  const [gpuCount, setGpuCount] = useState<number>(4);
  const [minVramGb, setMinVramGb] = useState<number>(80);
  const [rentalDurationHours, setRentalDurationHours] = useState<number>(72);
  const [maxBudgetUsd, setMaxBudgetUsd] = useState<string>("950");
  const [preferredStartDate, setPreferredStartDate] =
    useState<string>(tomorrowIso);
  const [regionPreference, setRegionPreference] = useState<string>("");
  const [settlementAsset, setSettlementAsset] = useState<SettlementAsset>(() =>
    liveToken.isLaunched ? "SPL" : "USDC",
  );

  const [showOptional, setShowOptional] = useState<boolean>(true);
  const [workloadCategory, setWorkloadCategory] = useState<string>("");
  const [technicalRequirements, setTechnicalRequirements] =
    useState<string>("");

  const [hideMaxBudget, setHideMaxBudget] = useState<boolean>(true);
  const [shareMinimumSpecsOnly, setShareMinimumSpecsOnly] =
    useState<boolean>(true);
  const [enableZkSolvability, setEnableZkSolvability] = useState<boolean>(true);
  const [zkFloorUsd, setZkFloorUsd] = useState<string>("500");
  const [walletLiquidUsd, setWalletLiquidUsd] = useState<number | null>(null);
  const [receiptModalUrl, setReceiptModalUrl] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [cryptoDeskOffer, setCryptoDeskOffer] =
    useState<NormalizedGpuOffer | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<CreatedReceipt | null>(null);
  const [lastRecoveryKeyB64, setLastRecoveryKeyB64] = useState<string | null>(
    null,
  );
  const [copiedRecoveryKey, setCopiedRecoveryKey] = useState<boolean>(false);
  const [copiedCmdId, setCopiedCmdId] = useState<string | null>(null);

  useEffect(() => {
    setHideMaxBudget(auth.privacyDefaults.hideMaxBudget);
    setShareMinimumSpecsOnly(auth.privacyDefaults.shareMinimumSpecsOnly);
  }, [auth.privacyDefaults]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const qGpu = sp.get("gpu");
    const qVram = Number(sp.get("vram"));
    const qCount = Number(sp.get("count"));
    const qHours = Number(sp.get("hours"));
    const qBudget = Number(sp.get("budget"));
    const qWorkload = sp.get("workload");
    const qNotes = sp.get("notes");

    if (qGpu && GPU_CHOICES.includes(qGpu)) {
      setPreferredGpuModel(qGpu);
    }
    if (Number.isFinite(qVram) && qVram >= 8) {
      setMinVramGb(Math.min(2048, Math.ceil(qVram)));
    }
    if (Number.isFinite(qCount) && qCount >= 1) {
      setGpuCount(Math.min(64, Math.round(qCount)));
    }
    if (Number.isFinite(qHours) && qHours >= 1) {
      setRentalDurationHours(Math.min(720, Math.round(qHours)));
    }
    if (Number.isFinite(qBudget) && qBudget > 0) {
      setMaxBudgetUsd(String(Math.max(10, Math.ceil(qBudget * 1.15))));
    }
    if (qWorkload && WORKLOAD_CHOICES.includes(qWorkload)) {
      setWorkloadCategory(qWorkload);
    }
    if (qNotes) {
      setTechnicalRequirements(qNotes);
      setShowOptional(true);
    }
  }, []);

  useEffect(() => {
    if (!auth.authenticated) {
      setWalletLiquidUsd(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/zk/liquidity", { credentials: "include" });
        if (!res.ok || cancelled) return;
        const json = await res.json();
        if (!cancelled && typeof json?.liquidity?.totalLiquidUsd === "number") {
          setWalletLiquidUsd(json.liquidity.totalLiquidUsd);
        }
      } catch {
        /* Ignore liquidity preview fetch failure */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [auth.authenticated, auth.walletAddress]);

  const activeTierId: HolderTierId = auth.tokenStanding?.tier.id ?? "open";
  const parsedBudgetPreview = useMemo(() => {
    const n = Number(maxBudgetUsd);
    return Number.isFinite(n) && n > 0 ? n : null;
  }, [maxBudgetUsd]);

  const feePreview = useMemo(
    () =>
      computeEffectiveDeskFee({
        tierId: activeTierId,
        settlementAsset,
        budgetUsd: parsedBudgetPreview,
      }),
    [activeTierId, parsedBudgetPreview, settlementAsset],
  );

  const supplierDisclosurePreview = useMemo(() => {
    const list = [
      `GPU: ${preferredGpuModel}`,
      `Count: ${gpuCount}x`,
      `Min VRAM: ${minVramGb} GB`,
      `Duration: ${rentalDurationHours}h`,
      `Start: ${preferredStartDate}`,
    ];
    if (regionPreference.trim()) {
      list.push(`Region: ${regionPreference.trim()}`);
    }
    if (!hideMaxBudget && maxBudgetUsd) {
      list.push(`Max Budget: $${maxBudgetUsd}`);
    } else if (hideMaxBudget && enableZkSolvability && zkFloorUsd) {
      list.push(`ZK Solvency Floor: >= $${zkFloorUsd} (Ceiling Hidden)`);
    }
    if (!shareMinimumSpecsOnly) {
      if (workloadCategory) list.push(`Workload: ${workloadCategory}`);
      if (technicalRequirements.trim()) list.push("Technical Notes");
    }
    return list;
  }, [
    gpuCount,
    hideMaxBudget,
    maxBudgetUsd,
    minVramGb,
    preferredGpuModel,
    preferredStartDate,
    regionPreference,
    rentalDurationHours,
    shareMinimumSpecsOnly,
    technicalRequirements,
    workloadCategory,
    enableZkSolvability,
    zkFloorUsd,
  ]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.authenticated || !auth.csrfToken || !auth.walletAddress) {
      setErrorMessage(
        "Sign in with your Solana wallet before submitting a request.",
      );
      return;
    }

    const parsedBudget = Number(maxBudgetUsd);
    if (!Number.isFinite(parsedBudget) || parsedBudget <= 0) {
      setErrorMessage("Enter a positive maximum budget in USD.");
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    setLastRecoveryKeyB64(null);

    try {
      let requestPayload: Record<string, unknown>;

      if (hideMaxBudget) {
        let zkProofPayload = undefined;
        if (enableZkSolvability) {
          const parsedFloor = Number(zkFloorUsd);
          if (!Number.isFinite(parsedFloor) || parsedFloor <= 0) {
            setErrorMessage(
              "Enter a positive public ZK solvability floor in USD.",
            );
            setSubmitting(false);
            return;
          }
          if (parsedFloor > parsedBudget) {
            setErrorMessage(
              `Public ZK solvability floor ($${parsedFloor.toFixed(2)}) cannot exceed your sealed maximum budget ($${parsedBudget.toFixed(2)}).`,
            );
            setSubmitting(false);
            return;
          }
          const zkBundle = generateZkBudgetSolvabilityProof({
            maxBudgetUsd: parsedBudget,
            floorUsd: parsedFloor,
            scopeContext: "veyoph-private-desk",
            chainId: 101,
          });
          saveZkOpeningLocally(
            auth.walletAddress,
            zkBundle.proof.pedersenCommitmentHex,
            zkBundle.secretOpening,
          );
          zkProofPayload = zkBundle.proof;
        }

        const sealed = await sealDeskBudgetClientSide({
          walletAddress: auth.walletAddress,
          maxBudgetUsd: parsedBudget,
          technicalRequirements,
          sealTechnicalNotes: shareMinimumSpecsOnly,
        });
        setLastRecoveryKeyB64(sealed.recoveryKeyB64);

        requestPayload = {
          preferredGpuModel,
          gpuCount: Number(gpuCount),
          minVramGb: Number(minVramGb),
          rentalDurationHours: Number(rentalDurationHours),
          budgetCommitment: sealed.budgetCommitment,
          clientSealedBudget: sealed.clientSealedBudget,
          ...(sealed.clientSealedTechNotes
            ? { clientSealedTechNotes: sealed.clientSealedTechNotes }
            : { technicalRequirements }),
          ...(zkProofPayload ? { zkSolvabilityProof: zkProofPayload } : {}),
          preferredStartDate,
          regionPreference,
          workloadCategory,
          settlementAsset,
          hideMaxBudget: true,
          shareMinimumSpecsOnly,
        };
      } else {
        requestPayload = {
          preferredGpuModel,
          gpuCount: Number(gpuCount),
          minVramGb: Number(minVramGb),
          rentalDurationHours: Number(rentalDurationHours),
          maxBudgetUsd: parsedBudget,
          preferredStartDate,
          regionPreference,
          workloadCategory,
          technicalRequirements,
          settlementAsset,
          hideMaxBudget: false,
          shareMinimumSpecsOnly,
        };
      }

      const res = await fetch("/api/requests", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-veyoph-csrf": auth.csrfToken,
        },
        credentials: "include",
        body: JSON.stringify(requestPayload),
      });

      const json = await res.json();
      if (!res.ok) {
        setErrorMessage(
          json?.error?.message || "Failed to submit private compute request.",
        );
        return;
      }

      setReceipt(json.request as CreatedReceipt);
    } catch {
      setErrorMessage("Network error while submitting compute request.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="page-masthead border-b border-[#146B45] pb-10">
        <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-[#51B67C]">
          <Lock className="h-3.5 w-3.5" />
          Confidential Procurement Module · Solana Mainnet
        </div>
        <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight text-[#E5E9E4]">
          Private Compute Desk
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#8F9D93]">
          Submit non-public GPU procurement requests without broadcasting your
          commercial ceiling or workload profile to public order books.
        </p>

        <div className="mt-5 rounded-[2px] border border-[#26382D] bg-[#0C120E] p-4 text-xs leading-relaxed text-[#8F9D93]">
          <strong className="font-mono uppercase text-[#E5E9E4]">
            Autonomous Non-Custodial Engine:
          </strong>{" "}
          Private Compute Desk requests execute 100% algorithmically with zero
          human intermediary bottleneck. Your browser seals your budget ceiling
          via WebCrypto AES-256-GCM + SHA-256 commitment while the deterministic
          matching engine immediately attaches the top verified live GPU quotes
          across 16 clouds with ready-to-run API provisioning commands. Never
          upload model weights, datasets, or private keys.
        </div>
      </div>

      {/* Standing & Settlement Summary Strip */}
      {liveToken.isLaunched ? (
        <div className="mt-6 rounded-[2px] border border-[#146B45] bg-[#08110C] p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-[2px] border border-[#16834B] bg-[#0C442C]/60 text-[#51B67C]">
                <Coins className="h-4 w-4" />
              </div>
              <div>
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#51B67C]">
                  {liveToken.ticker} Procurement Standing · Solana Mainnet
                </div>
                <div className="mt-0.5 font-display text-lg font-semibold text-[#E5E9E4]">
                  {auth.tokenStanding ? (
                    <>
                      {auth.tokenStanding.balanceFormatted} {liveToken.ticker} ·{" "}
                      <span className="text-[#51B67C]">
                        {auth.tokenStanding.tier.label}
                      </span>
                    </>
                  ) : (
                    `Open Access · Connect Solana Wallet to Verify ${liveToken.ticker} Rebates`
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {auth.tokenStanding && (
                <button
                  type="button"
                  onClick={() => void auth.refreshTokenStanding()}
                  className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#26382D] bg-[#0C120E] px-3 py-2 font-mono text-[11px] uppercase tracking-wider text-[#8F9D93] hover:border-[#51B67C] hover:text-[#E5E9E4]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Refresh Balance
                </button>
              )}
              {liveToken.buyUrl && (
                <a
                  href={liveToken.buyUrl}
                  target="_blank"
                  rel="noopener"
                  className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#51B67C] bg-[#16834B] px-3.5 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#060907] hover:bg-[#51B67C]"
                >
                  {liveToken.buyLabel}
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              )}
              <Link
                href="/utility#token-standing"
                className="rounded-[2px] border border-[#26382D] bg-[#0C120E] px-3 py-2 font-mono text-[11px] uppercase tracking-wider text-[#E5E9E4] hover:border-[#16834B]"
              >
                Tier Schedule
              </Link>
            </div>
          </div>

          <div className="mt-4 grid gap-3 border-t border-[#146B45]/50 pt-4 font-mono text-xs sm:grid-cols-4">
            <div>
              <span className="text-[10px] uppercase tracking-wider text-[#65736A]">
                Routing Tier
              </span>
              <div className="mt-0.5 text-[#E5E9E4]">
                {auth.tokenStanding?.tier.deskQueueLabel ?? "Standard Routing"}
              </div>
            </div>
            <div>
              <span className="text-[10px] uppercase tracking-wider text-[#65736A]">
                Effective OTC Fee
              </span>
              <div className="mt-0.5 text-[#51B67C] tabular-nums">
                {formatBpsPercent(feePreview.effectiveFeeBps)}
              </div>
            </div>
            <div>
              <span className="text-[10px] uppercase tracking-wider text-[#65736A]">
                Settlement Rail
              </span>
              <div className="mt-0.5 text-[#E5E9E4]">
                {SETTLEMENT_ASSET_META[settlementAsset].shortLabel} ·{" "}
                {SETTLEMENT_ASSET_META[settlementAsset].networkLabel}
              </div>
            </div>
            <div>
              <span className="text-[10px] uppercase tracking-wider text-[#65736A]">
                Next Tier Unlock
              </span>
              <div className="mt-0.5 text-[#8F9D93] tabular-nums">
                {auth.tokenStanding?.nextTier
                  ? `+${formatTokenAmount(auth.tokenStanding.tokensToNextTier)} ${liveToken.ticker} -> ${auth.tokenStanding.nextTier.label}`
                  : auth.tokenStanding
                    ? "Maximum Tier Active (0% Fee)"
                    : `100,000 ${liveToken.ticker} -> Verified Holder`}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-6 grid gap-3 rounded-[2px] border border-[#146B45] bg-[#08110C] p-4 font-mono text-xs sm:grid-cols-3">
          <div>
            <span className="text-[10px] uppercase tracking-wider text-[#65736A]">
              Settlement Network
            </span>
            <div className="mt-0.5 text-[#51B67C]">
              Solana Mainnet (USDC · SOL · USD)
            </div>
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-wider text-[#65736A]">
              OTC Coordination Fee
            </span>
            <div className="mt-0.5 text-[#E5E9E4] tabular-nums">
              {formatBpsPercent(feePreview.effectiveFeeBps)}
            </div>
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-wider text-[#65736A]">
              Privacy Architecture
            </span>
            <div className="mt-0.5 text-[#51B67C]">
              AES-256-GCM + ZK Solvency Proof
            </div>
          </div>
        </div>
      )}

      {/* Authentication Gate */}
      {auth.authenticated && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-[2px] border border-[#16834B] bg-[#091811] px-4 py-3 font-mono text-xs text-[#E5E9E4]">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#51B67C]" />
            <span className="font-semibold uppercase tracking-wider text-[#51B67C]">
              Authenticated Solana SIWS Session Active
            </span>
            <span className="text-[#8F9D93]">
              · Signed in as {auth.walletAddress}
            </span>
          </div>
          <span className="text-[11px] text-[#51B67C]">
            {hideMaxBudget
              ? "Client-Side WebCrypto AES-256-GCM Sealing Enabled"
              : "Opt-In Budget Disclosure Mode"}
          </span>
        </div>
      )}

      {!auth.authenticated ? (
        <div className="mt-8 rounded-[2px] border border-[#26382D] bg-[#0C120E] p-8">
          <div className="font-mono text-xs uppercase tracking-widest text-[#51B67C]">
            Step 01 / Solana Wallet Authentication Required
          </div>
          <h2 className="mt-2 font-display text-2xl font-semibold text-[#E5E9E4]">
            Verify Wallet Ownership via Sign-In With Solana
          </h2>
          <p className="mt-2 max-w-xl text-sm text-[#8F9D93]">
            Private requests are cryptographically isolated to your authenticated
            Solana wallet account. Sign a gasless off-chain Ed25519 SIWS message
            in Phantom, Solflare, or Backpack to establish a verified session.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            {!wallet.isConnected ? (
              <button
                type="button"
                onClick={wallet.openConnectModal}
                className="inline-flex items-center gap-2 rounded-[2px] border border-[#16834B] bg-[#16834B] px-5 py-2.5 font-mono text-xs font-medium uppercase tracking-wider text-[#060907] hover:bg-[#51B67C]"
              >
                <Wallet className="h-4 w-4" />
                Connect Solana Wallet
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void auth.signIn()}
                disabled={auth.isSigningIn}
                className="inline-flex items-center gap-2 rounded-[2px] border border-[#16834B] bg-[#16834B] px-5 py-2.5 font-mono text-xs font-medium uppercase tracking-wider text-[#060907] hover:bg-[#51B67C] disabled:opacity-60"
              >
                <KeyRound className="h-4 w-4" />
                {auth.isSigningIn
                  ? "Awaiting Signature..."
                  : "Sign In with Solana (Gasless)"}
              </button>
            )}

            <Link
              href="/market"
              className="rounded-[2px] border border-[#26382D] bg-[#060907] px-4 py-2.5 font-mono text-xs uppercase tracking-wider text-[#8F9D93] hover:text-[#E5E9E4]"
            >
              Browse Public Market Instead
            </Link>
          </div>
        </div>
      ) : receipt ? (
        <div className="mt-8 rounded-[2px] border border-[#16834B] bg-[#0C120E] p-8">
          <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-[#51B67C]">
            <CheckCircle2 className="h-4 w-4" />
            Private Request Recorded
          </div>

          <h2 className="mt-3 font-display text-2xl font-semibold text-[#E5E9E4]">
            Reference {receipt.requestCode}
          </h2>
          <p className="mt-1 font-mono text-xs text-[#65736A]">
            Internal Request UUID: {receipt.id}
          </p>

          <div className="mt-6 grid gap-4 rounded-[2px] border border-[#26382D] bg-[#060907] p-4 font-mono text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <span className="text-[#65736A]">Status &amp; Queue</span>
              <div className="mt-1 uppercase text-[#51B67C]">
                {receipt.status} · {receipt.holderTier}
              </div>
            </div>
            <div>
              <span className="text-[#65736A]">Hardware Specification</span>
              <div className="mt-1 text-[#E5E9E4]">
                {receipt.gpuCount}x {receipt.preferredGpuModel} (&gt;=
                {receipt.minVramGb} GB VRAM)
              </div>
            </div>
            <div>
              <span className="text-[#65736A]">
                Settlement &amp; Locked OTC Fee
              </span>
              <div className="mt-1 text-[#E5E9E4] tabular-nums">
                {receipt.settlementAsset === "SPL"
                  ? liveToken.ticker || "SPL"
                  : receipt.settlementAsset}{" "}
                ·{" "}
                <span className="text-[#51B67C]">
                  {formatBpsPercent(receipt.deskFeeBps)}
                </span>
              </div>
            </div>
            <div>
              <span className="text-[#65736A]">Budget Protection</span>
              <div className="mt-1 text-[#E5E9E4]">
                {receipt.budgetMode === "client_sealed"
                  ? "Client-Sealed WebCrypto AES-256-GCM (Zero-Knowledge)"
                  : "Server AES-256-GCM Envelope (Disclosable)"}
              </div>
            </div>
          </div>

          {receipt.budgetCommitment && (
            <div className="mt-4 rounded-[2px] border border-[#146B45] bg-[#060907] p-4 font-mono text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] uppercase tracking-wider text-[#51B67C]">
                  Zero-Knowledge Salted SHA-256 Budget Commitment
                </span>
                {lastRecoveryKeyB64 && (
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(lastRecoveryKeyB64);
                      setCopiedRecoveryKey(true);
                      setTimeout(() => setCopiedRecoveryKey(false), 2000);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#26382D] bg-[#0C120E] px-2.5 py-1 text-[10px] uppercase tracking-wider text-[#E5E9E4] hover:border-[#51B67C]"
                  >
                    {copiedRecoveryKey ? (
                      <Check className="h-3 w-3 text-[#51B67C]" />
                    ) : (
                      <Copy className="h-3 w-3 text-[#51B67C]" />
                    )}
                    {copiedRecoveryKey
                      ? "Recovery Key Copied"
                      : "Copy Local Recovery Key"}
                  </button>
                )}
              </div>
              <div className="mt-1.5 break-all text-[#E5E9E4]">
                {receipt.budgetCommitment}
              </div>
              <p className="mt-1.5 text-[11px] text-[#8F9D93]">
                Plaintext budget was never transmitted to Veyoph servers. Your
                256-bit decryption key is stored locally in this browser for
                instant client-side quote cap verification.
              </p>
            </div>
          )}

          {receipt.zkSolvabilityVerified && receipt.zkFloorUsd !== null && (
            <div className="mt-3 rounded-[2px] border border-[#16834B] bg-[#08130D] p-4 font-mono text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#51B67C]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  ZK Budget Solvability Proven (&gt;= $
                  {receipt.zkFloorUsd.toFixed(2)} USD)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setReceiptModalUrl(`/api/requests/${receipt.id}/receipt`)
                  }
                  className="inline-flex items-center gap-1 rounded-[2px] border border-[#16834B] bg-[#0C442C] px-2.5 py-1 text-[10px] uppercase text-[#E5E9E4] hover:bg-[#16834B] hover:text-[#060907]"
                >
                  <FileCheck2 className="h-3 w-3" />
                  Signed Compute Receipt
                </button>
              </div>
              <div className="mt-1.5 break-all text-[11px] text-[#E5E9E4]">
                Pedersen C_B: {receipt.zkPedersenCommitment}
              </div>
              <div className="mt-1 text-[11px] text-[#8F9D93]">
                {receipt.zkLiquidityAttested
                  ? "Ed25519 Blinded Solana Mainnet Liquidity Attestation attached (wallet address & ceiling stripped)."
                  : "32-bit Borromean range proof verified; suppliers can verify your floor mathematically with 0 ceiling bytes."}
              </div>
            </div>
          )}

          {receipt.offers && receipt.offers.length > 0 && (
            <div className="mt-6 rounded-[2px] border border-[#16834B] bg-[#060907] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-mono text-xs font-semibold uppercase tracking-wider text-[#51B67C]">
                  Instant Autonomous Multi-Cloud Quotes ({receipt.offers.length})
                </div>
                <span className="font-mono text-[10px] uppercase tracking-wider text-[#8F9D93]">
                  0% Non-Custodial Direct Provisioning
                </span>
              </div>

              <div className="mt-4 space-y-3">
                {receipt.offers.map((offer) => {
                  const withinCap =
                    parsedBudgetPreview !== null
                      ? offer.totalEstimatedCostUsd <= parsedBudgetPreview
                      : null;
                  const deltaUsd =
                    parsedBudgetPreview !== null
                      ? Math.abs(
                          parsedBudgetPreview - offer.totalEstimatedCostUsd,
                        )
                      : null;

                  return (
                    <div
                      key={offer.id}
                      className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-4"
                    >
                      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-[#E5E9E4]">
                              {offer.gpuCount}x {offer.gpuModel} (
                              {offer.vramPerGpuGb} GB) via {offer.provider}
                            </span>
                            {withinCap !== null && (
                              <span
                                className={`rounded-[2px] border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider ${
                                  withinCap
                                    ? "border-[#16834B] bg-[#0C442C]/60 text-[#51B67C]"
                                    : "border-[#CB6363]/70 bg-[#180d0d] text-[#CB6363]"
                                }`}
                              >
                                {withinCap
                                  ? `Within Sealed Cap ($${deltaUsd!.toFixed(2)} headroom)`
                                  : `Above Sealed Cap (+$${deltaUsd!.toFixed(2)})`}
                              </span>
                            )}
                          </div>
                          <div className="mt-1 font-mono text-xs text-[#51B67C] tabular-nums">
                            ${offer.hourlyPriceUsd.toFixed(2)}/hr · Total Run TCO $
                            {offer.totalEstimatedCostUsd.toFixed(2)} USD ·{" "}
                            {offer.region}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {(() => {
                            const provLower = offer.provider.toLowerCase();
                            const askMatch = provLower.includes("vast")
                              ? offer.provisioningCommand.match(/\/asks\/(\d+)\//)
                              : null;
                            const vultrMatch = provLower.includes("vultr")
                              ? offer.provisioningCommand.match(
                                  /"plan":"((?:vcg|vbm)-[a-z0-9-]+)"/,
                                )
                              : null;
                            if (!askMatch && !vultrMatch) return null;
                            const isVultrDesk = Boolean(vultrMatch);
                            const providerOfferId = isVultrDesk
                              ? (vultrMatch?.[1] ?? "")
                              : (askMatch?.[1] ?? "");
                            if (!providerOfferId) return null;
                            return (
                              <button
                                type="button"
                                onClick={() =>
                                  setCryptoDeskOffer({
                                    id: isVultrDesk
                                      ? `vultr:${providerOfferId}`
                                      : `vast-${providerOfferId}`,
                                    provider: isVultrDesk ? "vultr" : "vast",
                                    provider_offer_id: providerOfferId,
                                    gpu_model: offer.gpuModel,
                                    gpu_raw_name: offer.gpuModel,
                                    manufacturer: "NVIDIA",
                                    gpu_count: offer.gpuCount,
                                    vram_per_gpu_gb: offer.vramPerGpuGb,
                                    total_vram_gb:
                                      offer.vramPerGpuGb * offer.gpuCount,
                                    hourly_price_usd: offer.hourlyPriceUsd,
                                    price_per_gpu_usd:
                                      offer.hourlyPriceUsd /
                                      Math.max(1, offer.gpuCount),
                                    currency: "USD",
                                    product_category: isVultrDesk
                                      ? providerOfferId.startsWith("vbm-")
                                        ? "bare_metal"
                                        : "cloud_vm"
                                      : "dedicated_instance",
                                    price_precision: "confirmed_offer",
                                    region: offer.region,
                                    country_code: null,
                                    availability_status: "available",
                                    reliability_score: 0.99,
                                    cpu_cores: null,
                                    system_ram_gb: null,
                                    disk_space_gb: isVultrDesk ? 260 : null,
                                    cuda_version: null,
                                    storage_cost_per_gb_month_usd: isVultrDesk
                                      ? 0
                                      : 0.15,
                                    storage_hourly_usd: null,
                                    egress_cost_per_gb_usd: null,
                                    ingress_cost_per_gb_usd: null,
                                    source_url: offer.verifiedSourceUrl,
                                    fetched_at: new Date().toISOString(),
                                    is_stale: false,
                                  })
                                }
                                className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#51B67C] bg-[#16834B] px-3 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#060907] hover:bg-[#51B67C]"
                              >
                                <Coins className="h-3.5 w-3.5" />
                                Rent Crypto
                              </button>
                            );
                          })()}
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard.writeText(
                                offer.provisioningCommand,
                              );
                              setCopiedCmdId(offer.id);
                              setTimeout(() => setCopiedCmdId(null), 2000);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider text-[#E5E9E4] hover:border-[#51B67C]"
                          >
                            {copiedCmdId === offer.id ? (
                              <Check className="h-3.5 w-3.5 text-[#51B67C]" />
                            ) : (
                              <Terminal className="h-3.5 w-3.5 text-[#51B67C]" />
                            )}
                            {copiedCmdId === offer.id
                              ? "Command Copied"
                              : "Copy API Deploy"}
                          </button>
                          <a
                            href={offer.verifiedSourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-[2px] border border-[#16834B] bg-[#0C442C] px-3 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#E5E9E4] hover:bg-[#16834B]"
                          >
                            Open Provider
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </a>
                        </div>
                      </div>

                      <pre className="mt-3 overflow-x-auto rounded-[2px] border border-[#1a2820] bg-[#060907] p-2.5 font-mono text-[11px] text-[#8F9D93]">
                        {offer.provisioningCommand}
                      </pre>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              href="/dashboard"
              className="rounded-[2px] border border-[#16834B] bg-[#16834B] px-5 py-2.5 font-mono text-xs font-medium uppercase tracking-wider text-[#060907] hover:bg-[#51B67C]"
            >
              Track Request in Dashboard
            </Link>
            <button
              type="button"
              onClick={() =>
                setReceiptModalUrl(`/api/requests/${receipt.id}/receipt`)
              }
              className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#16834B] bg-[#0C442C] px-4 py-2.5 font-mono text-xs uppercase tracking-wider text-[#E5E9E4] hover:bg-[#16834B] hover:text-[#060907]"
            >
              <FileCheck2 className="h-3.5 w-3.5" />
              Signed Compute Receipt (.json)
            </button>
            <button
              type="button"
              onClick={() => setReceipt(null)}
              className="rounded-[2px] border border-[#26382D] bg-[#060907] px-4 py-2.5 font-mono text-xs uppercase tracking-wider text-[#E5E9E4] hover:border-[#16834B]"
            >
              Submit Another Request
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-8 grid gap-8 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-8">
            {errorMessage && (
              <div className="flex items-center gap-2 rounded-[2px] border border-[#CB6363] bg-[#180d0d] p-3.5 text-xs text-[#CB6363]">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-6">
              <h2 className="font-mono text-xs uppercase tracking-widest text-[#51B67C]">
                01 / Hardware &amp; Commercial Parameters
              </h2>

              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="desk-gpu-model"
                    className="block font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]"
                  >
                    Preferred GPU Model *
                  </label>
                  <select
                    id="desk-gpu-model"
                    value={preferredGpuModel}
                    onChange={(e) => setPreferredGpuModel(e.target.value)}
                    className="mt-1.5 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-2.5 font-mono text-xs text-[#E5E9E4]"
                  >
                    {GPU_CHOICES.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="desk-gpu-count"
                    className="block font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]"
                  >
                    Number of GPUs *
                  </label>
                  <input
                    id="desk-gpu-count"
                    type="number"
                    required
                    min={1}
                    max={512}
                    value={gpuCount}
                    onChange={(e) => setGpuCount(Number(e.target.value))}
                    className="mt-1.5 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-2.5 font-mono text-xs text-[#E5E9E4] tabular-nums"
                  />
                </div>

                <div>
                  <label
                    htmlFor="desk-min-vram"
                    className="block font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]"
                  >
                    Minimum VRAM per GPU (GB) *
                  </label>
                  <input
                    id="desk-min-vram"
                    type="number"
                    required
                    min={4}
                    max={2048}
                    value={minVramGb}
                    onChange={(e) => setMinVramGb(Number(e.target.value))}
                    className="mt-1.5 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-2.5 font-mono text-xs text-[#E5E9E4] tabular-nums"
                  />
                </div>

                <div>
                  <label
                    htmlFor="desk-duration"
                    className="block font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]"
                  >
                    Rental Duration (Hours) *
                  </label>
                  <input
                    id="desk-duration"
                    type="number"
                    required
                    min={1}
                    max={8760}
                    value={rentalDurationHours}
                    onChange={(e) =>
                      setRentalDurationHours(Number(e.target.value))
                    }
                    className="mt-1.5 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-2.5 font-mono text-xs text-[#E5E9E4] tabular-nums"
                  />
                </div>

                <div>
                  <label
                    htmlFor="desk-budget"
                    className="block font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]"
                  >
                    Maximum Total Budget (USD) *
                  </label>
                  <input
                    id="desk-budget"
                    type="number"
                    required
                    min={1}
                    step="0.01"
                    value={maxBudgetUsd}
                    onChange={(e) => setMaxBudgetUsd(e.target.value)}
                    className="mt-1.5 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-2.5 font-mono text-xs text-[#E5E9E4] tabular-nums"
                  />
                  <span className="mt-1 block font-mono text-[10px] text-[#65736A]">
                    {hideMaxBudget
                      ? "Sealed in browser via WebCrypto AES-256-GCM + SHA-256 commitment. Plaintext never sent to Veyoph."
                      : "Opt-in disclosure selected: encrypted at rest with server AES-256-GCM."}
                  </span>
                </div>

                <div>
                  <label
                    htmlFor="desk-start-date"
                    className="block font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]"
                  >
                    Preferred Start Date *
                  </label>
                  <input
                    id="desk-start-date"
                    type="date"
                    required
                    value={preferredStartDate}
                    onChange={(e) => setPreferredStartDate(e.target.value)}
                    className="mt-1.5 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-2.5 font-mono text-xs text-[#E5E9E4]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="desk-region"
                    className="block font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]"
                  >
                    Region Preference (Optional)
                  </label>
                  <input
                    id="desk-region"
                    type="text"
                    placeholder="e.g. North America, EU-North, US-East, or Any"
                    value={regionPreference}
                    onChange={(e) => setRegionPreference(e.target.value)}
                    className="mt-1.5 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-2.5 font-mono text-xs text-[#E5E9E4] placeholder:text-[#65736A]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="desk-settlement"
                    className="block font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]"
                  >
                    Preferred Settlement Rail *
                  </label>
                  <select
                    id="desk-settlement"
                    value={settlementAsset}
                    onChange={(e) =>
                      setSettlementAsset(e.target.value as SettlementAsset)
                    }
                    className="mt-1.5 w-full rounded-[2px] border border-[#146B45] bg-[#060907] px-3 py-2.5 font-mono text-xs text-[#E5E9E4]"
                  >
                    {availableSettlementAssets.map((asset) => (
                      <option key={asset} value={asset}>
                        {SETTLEMENT_ASSET_META[asset].label}
                      </option>
                    ))}
                  </select>
                  <span className="mt-1 block font-mono text-[10px] text-[#51B67C] tabular-nums">
                    Effective OTC coordination fee:{" "}
                    {formatBpsPercent(feePreview.effectiveFeeBps)}
                  </span>
                </div>
              </div>

              <div className="mt-5 border-t border-[#26382D] pt-4">
                <button
                  type="button"
                  onClick={() => setShowOptional((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 font-mono text-xs text-[#51B67C] hover:underline"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  {showOptional
                    ? "Hide Optional Workload & Technical Context"
                    : "Add Optional Workload & Interconnect Context"}
                </button>

                {showOptional && (
                  <div className="mt-4 space-y-4">
                    <div>
                      <label
                        htmlFor="desk-workload"
                        className="block font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]"
                      >
                        General Workload Category
                      </label>
                      <select
                        id="desk-workload"
                        value={workloadCategory}
                        onChange={(e) => setWorkloadCategory(e.target.value)}
                        className="mt-1.5 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-2 font-mono text-xs text-[#E5E9E4]"
                      >
                        {WORKLOAD_CHOICES.map((w) => (
                          <option key={w || "none"} value={w}>
                            {w || "Select optional category"}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="desk-tech-notes"
                        className="block font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]"
                      >
                        Additional Technical Requirements (Encrypted)
                      </label>
                      <textarea
                        id="desk-tech-notes"
                        rows={3}
                        maxLength={1500}
                        placeholder="e.g. NVLink required, >= 1 TB NVMe scratch disk, CUDA 12.4+. Do not include API keys, datasets, or confidential source code."
                        value={technicalRequirements}
                        onChange={(e) =>
                          setTechnicalRequirements(e.target.value)
                        }
                        className="mt-1.5 w-full rounded-[2px] border border-[#26382D] bg-[#060907] p-3 font-mono text-xs text-[#E5E9E4] placeholder:text-[#65736A]"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right Column */}
          <div className="space-y-6 lg:col-span-4">
            <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-5">
              <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-[#51B67C]">
                <EyeOff className="h-4 w-4" />
                02 / Disclosure Controls
              </div>

              <div className="mt-4 space-y-4">
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    checked={hideMaxBudget}
                    onChange={(e) => setHideMaxBudget(e.target.checked)}
                    className="mt-1 h-4 w-4 accent-[#16834B]"
                  />
                  <span className="text-xs leading-relaxed text-[#E5E9E4]">
                    <strong>
                      Seal maximum budget client-side (Zero-Knowledge)
                    </strong>
                    <span className="mt-0.5 block text-[#8F9D93]">
                      Default enabled. Encrypts your budget in the browser with
                      WebCrypto AES-256-GCM and sends only a salted SHA-256
                      commitment so neither Veyoph operators nor suppliers see
                      your ceiling.
                    </span>
                  </span>
                </label>

                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    checked={shareMinimumSpecsOnly}
                    onChange={(e) =>
                      setShareMinimumSpecsOnly(e.target.checked)
                    }
                    className="mt-1 h-4 w-4 accent-[#16834B]"
                  />
                  <span className="text-xs leading-relaxed text-[#E5E9E4]">
                    <strong>Share only minimum technical specs</strong>
                    <span className="mt-0.5 block text-[#8F9D93]">
                      Withholds workload category and custom notes from supplier
                      quotes.
                    </span>
                  </span>
                </label>

                {hideMaxBudget && (
                  <div className="rounded-[2px] border border-[#146B45] bg-[#060907] p-3.5">
                    <label className="flex cursor-pointer items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={enableZkSolvability}
                        onChange={(e) =>
                          setEnableZkSolvability(e.target.checked)
                        }
                        className="mt-0.5 h-4 w-4 accent-[#16834B]"
                      />
                      <span className="text-xs leading-relaxed text-[#E5E9E4]">
                        <strong className="text-[#51B67C]">
                          Attach ZK Budget Solvability Proof
                        </strong>
                        <span className="mt-0.5 block text-[11px] text-[#8F9D93]">
                          Proves to datacenter suppliers in{" "}
                          <Link
                            href="/suppliers"
                            className="text-[#51B67C] underline"
                          >
                            /suppliers
                          </Link>{" "}
                          that your hidden ceiling meets a minimum USD floor via
                          Pedersen commitments + 32 Borromean bit rings with 0
                          ceiling bytes leaked.
                        </span>
                      </span>
                    </label>

                    {enableZkSolvability && (
                      <div className="mt-3 border-t border-[#146B45]/50 pt-3">
                        <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#8F9D93]">
                          <label htmlFor="desk-zk-floor">
                            Public Solvency Floor (USD)
                          </label>
                          {parsedBudgetPreview && parsedBudgetPreview > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setZkFloorUsd(
                                  String(
                                    Math.max(
                                      1,
                                      Math.floor(parsedBudgetPreview * 0.7),
                                    ),
                                  ),
                                )
                              }
                              className="text-[#51B67C] hover:underline"
                            >
                              Set 70% Floor
                            </button>
                          )}
                        </div>
                        <input
                          id="desk-zk-floor"
                          type="number"
                          min={1}
                          step="1"
                          value={zkFloorUsd}
                          onChange={(e) => setZkFloorUsd(e.target.value)}
                          className="mt-1 w-full rounded-[2px] border border-[#16834B] bg-[#0C120E] px-2.5 py-1.5 font-mono text-xs text-[#51B67C] tabular-nums"
                        />
                        {walletLiquidUsd !== null && (
                          <div className="mt-1.5 font-mono text-[10px] text-[#8F9D93] tabular-nums">
                            Solana Wallet Liquidity: $
                            {walletLiquidUsd.toFixed(2)} USD
                            {walletLiquidUsd >= Number(zkFloorUsd || 0)
                              ? " · Eligible for Ed25519 Attestation"
                              : " · Range-only proof"}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="mt-5 border-t border-[#26382D] pt-4">
                <div className="font-mono text-[10px] uppercase tracking-widest text-[#65736A]">
                  Authorized Supplier Disclosure Preview
                </div>
                <ul className="mt-2 space-y-1 font-mono text-[11px] text-[#8F9D93]">
                  {supplierDisclosurePreview.map((item) => (
                    <li key={item}>· {item}</li>
                  ))}
                </ul>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-[2px] border border-[#16834B] bg-[#16834B] px-5 py-3.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#060907] transition-colors hover:bg-[#51B67C] disabled:opacity-60"
            >
              {submitting
                ? "Encrypting & Submitting..."
                : "Submit Private Compute Request"}
            </button>
          </div>
        </form>
      )}

      <VastCryptoCheckoutModal
        offer={cryptoDeskOffer}
        onClose={() => setCryptoDeskOffer(null)}
      />

      <ReceiptInspectorModal
        endpointUrl={receiptModalUrl}
        onClose={() => setReceiptModalUrl(null)}
      />
    </div>
  );
}
