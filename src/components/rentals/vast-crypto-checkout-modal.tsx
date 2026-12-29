"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  Download,
  FileCheck2,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
  Terminal,
  Wallet,
  X,
} from "lucide-react";
import {
  useAuthSession,
  useSolanaWallet,
} from "@/components/providers/app-providers";
import type {
  PaidVastPaymentAsset,
  VastPaymentAsset,
  VastRuntype,
} from "@/lib/db/repository";
import type { NormalizedGpuOffer } from "@/lib/providers/types";
import {
  AI_STACK_TEMPLATES,
  buildTemplateImageUri,
  getAiTemplateById,
  POPULAR_CUSTOM_DOCKER_IMAGES,
  POPULAR_HF_REPOS,
  STACK_MODEL_CHOICES,
  validateCustomDockerImageRef,
  validateHuggingFaceRepoId,
  type AiTemplateId,
  type StackModelChoiceId,
} from "@/lib/rentals/ai-templates";
import type { FreeTrialCheckoutConfig, VastRentalView } from "@/lib/rentals/service";
import { isValidSolanaTxSignature } from "@/lib/solana";
import { generateEd25519SshKeypairInBrowser } from "@/lib/ssh-keygen";
import { resolveLiveTokenConfig } from "@/lib/token";
import { formatBpsPercent } from "@/lib/token-utility";

interface CheckoutConfigResponse {
  ok: boolean;
  chainId: number;
  networkName: string;
  treasuryWallet: string;
  provisioningPoolReady: boolean;
  vastPoolReady?: boolean;
  vultrPoolReady?: boolean;
  freeTrial?: FreeTrialCheckoutConfig;
  imagePresets: Array<{
    id: string;
    label: string;
    image: string;
    defaultRuntype: VastRuntype;
    description: string;
  }>;
  vultrImagePresets?: Array<{
    id: string;
    label: string;
    image: string;
    osId: number;
    defaultRuntype: VastRuntype;
    description: string;
  }>;
  paymentAssets: Array<{
    asset: PaidVastPaymentAsset;
    symbol: string;
    label: string;
    tokenAddress: string;
    decimals: number;
    isNative: boolean;
    extraFeeRebateBps: number;
    spotUsd: number | null;
    available: boolean;
  }>;
  standing: {
    tierId: string;
    tierLabel: string;
    balanceFormatted: string;
    baseFeeBps: number;
  } | null;
}

const DURATION_PRESETS = [1, 2, 4, 8, 12, 24, 72] as const;

export function VastCryptoCheckoutModal({
  offer,
  onClose,
  onProvisioned,
  initialDurationHours,
  initialPaymentAsset,
  initialDiskGb,
  initialTemplateId,
  initialModelChoiceId,
  initialHfRepo,
}: {
  offer: NormalizedGpuOffer | null;
  onClose: () => void;
  onProvisioned?: (rental: VastRentalView) => void;
  initialDurationHours?: number;
  initialPaymentAsset?: VastPaymentAsset;
  initialDiskGb?: number;
  initialTemplateId?: AiTemplateId;
  initialModelChoiceId?: StackModelChoiceId;
  initialHfRepo?: string;
}) {
  const liveToken = resolveLiveTokenConfig();
  const auth = useAuthSession();
  const wallet = useSolanaWallet();

  const [config, setConfig] = useState<CheckoutConfigResponse | null>(null);
  const [loadingConfig, setLoadingConfig] = useState(false);

  const [dockerImage, setDockerImage] = useState(
    "pytorch/pytorch:2.5.1-cuda12.4-cudnn9-devel",
  );
  const [selectedTemplateId, setSelectedTemplateId] = useState<
    AiTemplateId | "custom"
  >(initialTemplateId ?? "pytorch-ssh");
  const [selectedModelId, setSelectedModelId] = useState<StackModelChoiceId>(
    initialModelChoiceId ?? "auto",
  );
  const [customHfRepo, setCustomHfRepo] = useState<string>(initialHfRepo ?? "");
  const [showCustomHfInput, setShowCustomHfInput] = useState<boolean>(
    Boolean(initialHfRepo),
  );
  const [runtype, setRuntype] = useState<VastRuntype>("ssh_direct");
  const [diskGb, setDiskGb] = useState<number>(80);
  const [durationHours, setDurationHours] = useState<number>(2);
  const [paymentAsset, setPaymentAsset] =
    useState<PaidVastPaymentAsset>("USDC");
  const [useFreeTrial, setUseFreeTrial] = useState<boolean>(false);
  const [bootingTrial, setBootingTrial] = useState<boolean>(false);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  const [sshPublicKey, setSshPublicKey] = useState("");
  const [generatedPrivatePem, setGeneratedPrivatePem] = useState<string | null>(
    null,
  );
  const [downloadedPem, setDownloadedPem] = useState(false);
  const [generatingKey, setGeneratingKey] = useState(false);

  const [quote, setQuote] = useState<VastRentalView | null>(null);
  const [creatingQuote, setCreatingQuote] = useState(false);
  const [payingOnChain, setPayingOnChain] = useState(false);
  const [payingStageLabel, setPayingStageLabel] = useState(
    "Verifying & Provisioning...",
  );
  const [manualTxHash, setManualTxHash] = useState("");
  const [showManualTx, setShowManualTx] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [copiedStackField, setCopiedStackField] = useState<string | null>(null);

  const visibleAssetIds = useMemo<PaidVastPaymentAsset[]>(
    () =>
      liveToken.isLaunched
        ? ["USDC", "SOL", "SPL", "NVDA"]
        : ["USDC", "SOL", "NVDA"],
    [liveToken.isLaunched],
  );

  useEffect(() => {
    if (!offer) return;
    setQuote(null);
    setErrorMsg(null);
    setLoadingConfig(true);

    const startTplId = initialTemplateId ?? "pytorch-ssh";
    const startTpl = getAiTemplateById(startTplId);
    const startModelId =
      initialModelChoiceId ?? startTpl?.defaultModelId ?? "auto";
    setSelectedTemplateId(startTplId);
    setSelectedModelId(startModelId);
    setCustomHfRepo(initialHfRepo ?? "");
    setShowCustomHfInput(Boolean(initialHfRepo));

    const minTplDisk = startTpl?.recommendedDiskGb ?? 80;
    const isUnderOneDollar = offer.hourly_price_usd <= 1.0;

    if (offer.provider === "vultr") {
      setDockerImage(
        startTplId === "pytorch-ssh"
          ? "vultr-os:1743:cuda12.4"
          : buildTemplateImageUri(startTplId, startModelId),
      );
      setRuntype("ssh_direct");
      setDiskGb(
        Math.max(
          20,
          Math.min(
            16000,
            Math.round(initialDiskGb ?? offer.disk_space_gb ?? 260),
          ),
        ),
      );
    } else {
      setDockerImage(
        startTplId === "pytorch-ssh"
          ? "pytorch/pytorch:2.5.1-cuda12.4-cudnn9-devel"
          : buildTemplateImageUri(startTplId, startModelId),
      );
      setRuntype("ssh_direct");
      const defaultVastDisk = isUnderOneDollar
        ? Math.min(100, minTplDisk)
        : minTplDisk;
      setDiskGb(
        Math.max(
          20,
          Math.min(2000, Math.round(initialDiskGb ?? defaultVastDisk)),
        ),
      );
    }
    if (
      typeof initialDurationHours === "number" &&
      Number.isFinite(initialDurationHours) &&
      initialDurationHours >= 1
    ) {
      setDurationHours(Math.min(720, Math.round(initialDurationHours)));
    } else if (isUnderOneDollar) {
      setDurationHours(1);
    } else {
      setDurationHours(2);
    }
    setUseFreeTrial(false);
    if (
      initialPaymentAsset &&
      initialPaymentAsset !== "FREE" &&
      (initialPaymentAsset !== "SPL" || liveToken.isLaunched)
    ) {
      setPaymentAsset(initialPaymentAsset);
    } else {
      setPaymentAsset("USDC");
    }

    const params = new URLSearchParams();
    params.set("provider", offer.provider);
    if (auth.walletAddress) {
      params.set("wallet", auth.walletAddress);
    }
    fetch(`/api/rentals/config?${params.toString()}`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: CheckoutConfigResponse | null) => {
        if (data?.ok) {
          setConfig(data);
          if (
            isUnderOneDollar &&
            (!initialPaymentAsset || initialPaymentAsset === "FREE") &&
            data.freeTrial?.enabled &&
            data.freeTrial.eligible &&
            (initialDurationHours === undefined || initialDurationHours === 1)
          ) {
            setUseFreeTrial(true);
            setDurationHours(1);
            if (offer.provider === "vast") {
              setDiskGb((prev) => Math.min(100, prev));
            }
          }
        }
      })
      .catch(() => null)
      .finally(() => setLoadingConfig(false));
  }, [
    offer,
    auth.walletAddress,
    auth.authenticated,
    initialDurationHours,
    initialPaymentAsset,
    initialDiskGb,
    initialTemplateId,
    initialModelChoiceId,
    initialHfRepo,
    liveToken.isLaunched,
  ]);

  /* 1-second countdown ticker while instance is active */
  useEffect(() => {
    if (!quote || !quote.leaseExpiresAt) return;
    const t = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, [quote]);

  // Poll instance status automatically while provisioning
  useEffect(() => {
    if (
      !quote ||
      (quote.status !== "provisioning" && quote.status !== "payment_verified")
    ) {
      return;
    }

    const timer = setInterval(() => {
      fetch(`/api/rentals/${quote.id}`, { credentials: "include" })
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { rental?: VastRentalView } | null) => {
          if (data?.rental) {
            setQuote(data.rental);
          }
        })
        .catch(() => null);
    }, 6_000);

    return () => clearInterval(timer);
  }, [quote]);

  const estimatedPreview = useMemo(() => {
    if (!offer) return null;
    const isVultrOffer = offer.provider === "vultr";
    const computeUsd = offer.hourly_price_usd * durationHours;
    const storageMonthlyRate = isVultrOffer
      ? 0
      : (offer.storage_cost_per_gb_month_usd ?? 0.15);
    const storageUsd = diskGb * storageMonthlyRate * (durationHours / 730);
    const subtotalUsd = Math.max(0.05, computeUsd + storageUsd);

    const baseBps =
      config?.standing?.baseFeeBps ??
      auth.tokenStanding?.tier.deskFeeBps ??
      100;
    const extraRebate =
      paymentAsset === "SPL" && liveToken.isLaunched ? 15 : 0;
    const effectiveBps = Math.max(0, baseBps - extraRebate);
    const feeUsd = subtotalUsd * (effectiveBps / 10_000);
    const totalUsd = subtotalUsd + feeUsd;

    const selectedAssetMeta = config?.paymentAssets.find(
      (a) => a.asset === paymentAsset,
    );
    const spot =
      selectedAssetMeta?.spotUsd ?? (paymentAsset === "USDC" ? 1 : null);
    const tokenEst = spot && spot > 0 ? totalUsd / spot : null;

    return {
      subtotalUsd,
      effectiveBps,
      feeUsd,
      totalUsd,
      spot,
      tokenEst,
      symbol:
        selectedAssetMeta?.symbol ??
        (paymentAsset === "NVDA"
          ? "NVDAx"
          : paymentAsset === "SPL"
            ? liveToken.ticker || "SPL"
            : paymentAsset),
    };
  }, [
    offer,
    durationHours,
    diskGb,
    paymentAsset,
    config,
    auth.tokenStanding,
    liveToken.isLaunched,
    liveToken.ticker,
  ]);

  if (!offer) return null;

  const isVultr = offer.provider === "vultr";
  const providerDisplay = isVultr ? "Vultr Cloud GPU" : "Vast.ai";
  const pemFilename = isVultr
    ? "veyoph-vultr-ed25519.pem"
    : "veyoph-vast-ed25519.pem";

  const handleGenerateBrowserSshKey = async () => {
    setErrorMsg(null);
    setGeneratingKey(true);
    try {
      const kp = await generateEd25519SshKeypairInBrowser(
        isVultr ? "veyoph-vultr" : "veyoph-vast",
      );
      setSshPublicKey(kp.publicKeyOpenSsh);
      setGeneratedPrivatePem(kp.privateKeyPem);
      setDownloadedPem(false);

      const blob = new Blob([kp.privateKeyPem], {
        type: "application/x-pem-file",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = pemFilename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setDownloadedPem(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Unable to generate Ed25519 key in this browser. Paste an existing ssh-ed25519 public key.",
      );
    } finally {
      setGeneratingKey(false);
    }
  };

  const handleDownloadPemAgain = () => {
    if (!generatedPrivatePem) return;
    const blob = new Blob([generatedPrivatePem], {
      type: "application/x-pem-file",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = pemFilename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setDownloadedPem(true);
  };

  const handleLockQuote = async () => {
    if (!auth.authenticated || !auth.csrfToken) {
      setErrorMsg("Complete gasless Solana SIWS sign-in first.");
      return;
    }
    if (!sshPublicKey.trim()) {
      setErrorMsg(
        "Paste your SSH public key or click Generate Ed25519 Key in Browser.",
      );
      return;
    }

    const trimmedHf = customHfRepo.trim();
    if (trimmedHf) {
      const hfCheck = validateHuggingFaceRepoId(trimmedHf);
      if (!hfCheck.valid) {
        setErrorMsg(
          hfCheck.error || "Invalid Hugging Face repository (use owner/repo).",
        );
        return;
      }
    }
    if (selectedTemplateId === "custom") {
      const imgCheck = validateCustomDockerImageRef(dockerImage);
      if (!imgCheck.valid) {
        setErrorMsg(
          imgCheck.error || "Invalid custom Docker container image reference.",
        );
        return;
      }
    }

    setErrorMsg(null);
    setCreatingQuote(true);
    try {
      const res = await fetch("/api/rentals", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-veyoph-csrf": auth.csrfToken,
        },
        credentials: "include",
        body: JSON.stringify({
          offerId: offer.id,
          vastAskId: offer.provider_offer_id,
          dockerImage,
          ...(trimmedHf ? { hfRepo: trimmedHf } : {}),
          runtype,
          diskGb,
          durationHours,
          paymentAsset,
          sshPublicKey: sshPublicKey.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(
          json?.error?.message || "Unable to create Solana crypto quote.",
        );
        return;
      }
      setQuote(json.rental as VastRentalView);
    } catch {
      setErrorMsg("Network error while creating crypto rental quote.");
    } finally {
      setCreatingQuote(false);
    }
  };

  const handleClaimFreeTrial = async () => {
    if (!auth.authenticated || !auth.csrfToken) {
      setErrorMsg("Complete gasless Solana SIWS sign-in first.");
      return;
    }
    if (!sshPublicKey.trim()) {
      setErrorMsg(
        "Paste your SSH public key or click Generate Ed25519 Key in Browser first.",
      );
      return;
    }

    const trimmedHf = customHfRepo.trim();
    if (trimmedHf) {
      const hfCheck = validateHuggingFaceRepoId(trimmedHf);
      if (!hfCheck.valid) {
        setErrorMsg(
          hfCheck.error || "Invalid Hugging Face repository (use owner/repo).",
        );
        return;
      }
    }
    if (selectedTemplateId === "custom") {
      const imgCheck = validateCustomDockerImageRef(dockerImage);
      if (!imgCheck.valid) {
        setErrorMsg(
          imgCheck.error || "Invalid custom Docker container image reference.",
        );
        return;
      }
    }

    setErrorMsg(null);
    setBootingTrial(true);
    try {
      const effectiveTrialDisk = isVultr ? diskGb : Math.min(100, diskGb);
      const res = await fetch("/api/rentals/trial", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-veyoph-csrf": auth.csrfToken,
        },
        credentials: "include",
        body: JSON.stringify({
          offerId: offer.id,
          vastAskId: offer.provider_offer_id,
          dockerImage,
          ...(trimmedHf ? { hfRepo: trimmedHf } : {}),
          runtype,
          diskGb: effectiveTrialDisk,
          durationHours: 1,
          sshPublicKey: sshPublicKey.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(
          json?.error?.message || "Unable to boot Free GPU Trial.",
        );
        if (
          json?.error?.code === "FREE_TRIAL_ALREADY_CLAIMED" ||
          json?.error?.code === "FREE_TRIAL_DAILY_CAP_REACHED" ||
          json?.error?.code === "ANTI_SYBIL_GATE_FAILED"
        ) {
          setUseFreeTrial(false);
        }
        return;
      }
      const provisioned = json.rental as VastRentalView;
      setQuote(provisioned);
      onProvisioned?.(provisioned);
    } catch {
      setErrorMsg("Network error while booting Free GPU Trial.");
    } finally {
      setBootingTrial(false);
    }
  };

  const confirmTxHashWithBackend = async (rentalId: string, txHash: string) => {
    if (!auth.csrfToken) return;
    const res = await fetch(`/api/rentals/${rentalId}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-veyoph-csrf": auth.csrfToken,
      },
      credentials: "include",
      body: JSON.stringify({
        action: "confirm_payment",
        txHash,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      throw new Error(
        json?.error?.message || "Failed to confirm Solana payment.",
      );
    }
    const updated = json.rental as VastRentalView;
    setQuote(updated);
    onProvisioned?.(updated);
  };

  const handleSignAndPayCrypto = async () => {
    if (!quote) return;
    setErrorMsg(null);
    setPayingOnChain(true);
    setPayingStageLabel("Signing Solana Settlement...");

    try {
      const txSignature = await wallet.sendSolanaPayment({
        asset: quote.paymentAsset as PaidVastPaymentAsset,
        recipient: quote.treasuryWallet,
        amountAtomic: BigInt(quote.paymentAmountRaw),
        tokenMint: quote.paymentTokenAddress || null,
        decimals: quote.paymentDecimals,
      });

      setManualTxHash(txSignature);
      setPayingStageLabel("Verifying on Solana & Booting GPU...");
      await confirmTxHashWithBackend(quote.id, txSignature);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Solana wallet transaction was cancelled or failed.",
      );
    } finally {
      setPayingOnChain(false);
    }
  };

  const handleConfirmManualTx = async () => {
    if (!quote || !manualTxHash.trim()) return;
    setErrorMsg(null);
    setPayingOnChain(true);
    try {
      await confirmTxHashWithBackend(quote.id, manualTxHash.trim());
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Unable to verify Solana transaction signature.",
      );
    } finally {
      setPayingOnChain(false);
    }
  };

  const isProvisionedOrPaid =
    quote &&
    (quote.status === "provisioning" ||
      quote.status === "running" ||
      quote.status === "payment_verified" ||
      quote.status === "failed_credit_owed");

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="vast-crypto-checkout-title"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/85 p-4"
    >
      <div className="my-8 w-full max-w-2xl rounded-[2px] border border-[#16834B] bg-[#0C120E] shadow-2xl">
        {/* Top Bar */}
        <div className="flex items-center justify-between border-b border-[#26382D] bg-[#101B14] px-5 py-4">
          <div>
            <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.14em] text-[#51B67C]">
              <Coins className="h-3.5 w-3.5" />
              Direct Crypto Checkout · Solana Mainnet
            </div>
            <h3
              id="vast-crypto-checkout-title"
              className="mt-1 font-display text-lg font-semibold text-[#E5E9E4]"
            >
              Rent {offer.gpu_count}x {offer.gpu_model} ({offer.vram_per_gpu_gb}{" "}
              GB VRAM) on {providerDisplay}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close crypto checkout modal"
            className="rounded-[2px] border border-[#26382D] p-1.5 text-[#8F9D93] hover:text-[#E5E9E4]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-5">
          {/* Hardware Summary Strip */}
          <div className="grid grid-cols-2 gap-3 rounded-[2px] border border-[#26382D] bg-[#060907] p-3.5 font-mono text-xs sm:grid-cols-4">
            <div>
              <span className="text-[10px] uppercase text-[#65736A]">
                {isVultr ? "Vultr Plan ID" : "Host Ask ID"}
              </span>
              <div className="mt-0.5 truncate text-[#E5E9E4]">
                {isVultr ? offer.provider_offer_id : `#${offer.provider_offer_id}`}
              </div>
            </div>
            <div>
              <span className="text-[10px] uppercase text-[#65736A]">
                Hourly Rate
              </span>
              <div className="mt-0.5 text-[#51B67C]">
                ${offer.hourly_price_usd.toFixed(3)}/hr
              </div>
            </div>
            <div>
              <span className="text-[10px] uppercase text-[#65736A]">
                Region
              </span>
              <div className="mt-0.5 truncate text-[#E5E9E4]">
                {offer.region}
              </div>
            </div>
            <div>
              <span className="text-[10px] uppercase text-[#65736A]">
                Platform Fee
              </span>
              <div className="mt-0.5 text-[#51B67C]">
                {estimatedPreview
                  ? formatBpsPercent(estimatedPreview.effectiveBps)
                  : "1.00%"}
              </div>
            </div>
          </div>

          {!auth.authenticated ? (
            <div className="rounded-[2px] border border-[#26382D] bg-[#060907] p-5">
              <div className="font-mono text-xs uppercase tracking-wider text-[#51B67C]">
                Step 01 · Solana Wallet Session Required
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#8F9D93]">
                Connect Phantom, Solflare, or Backpack and sign a gasless Ed25519
                SIWS message on Solana Mainnet so your {providerDisplay} SSH
                credentials and instance controls remain cryptographically
                isolated to your wallet.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                {!wallet.isConnected ? (
                  <button
                    type="button"
                    onClick={wallet.openConnectModal}
                    className="inline-flex items-center gap-2 rounded-[2px] border border-[#16834B] bg-[#16834B] px-4 py-2 font-mono text-xs font-semibold uppercase tracking-wider text-[#060907] hover:bg-[#51B67C]"
                  >
                    <Wallet className="h-3.5 w-3.5" />
                    Connect Solana Wallet
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void auth.signIn()}
                    disabled={auth.isSigningIn}
                    className="inline-flex items-center gap-2 rounded-[2px] border border-[#16834B] bg-[#16834B] px-4 py-2 font-mono text-xs font-semibold uppercase tracking-wider text-[#060907] hover:bg-[#51B67C] disabled:opacity-60"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    {auth.isSigningIn
                      ? "Signing SIWS..."
                      : "Sign In with Solana (Gasless)"}
                  </button>
                )}
              </div>
            </div>
          ) : isProvisionedOrPaid && quote ? (
            /* STEP 03: LIVE INSTANCE PROVISIONED */
            <div className="space-y-4 rounded-[2px] border border-[#16834B] bg-[#060907] p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-mono text-xs tracking-wider text-[#51B67C]">
                  <CheckCircle2 className="h-4 w-4" />
                  {quote.status === "running"
                    ? `${quote.providerLabel} ${quote.isFreeTrial ? "Free Trial " : ""}Instance Running · SSH Ready`
                    : quote.status === "failed_credit_owed"
                      ? "Payment Verified · Host Retry Required"
                      : quote.isFreeTrial
                        ? `Free Trial Active ($0.00) · Booting ${quote.providerLabel} Node`
                        : `Solana Payment Verified · Booting ${quote.providerLabel} Node`}
                </div>
                <span className="font-mono text-xs text-[#8F9D93]">
                  {quote.rentalCode}
                </span>
              </div>

              <div className="grid gap-3 rounded-[2px] border border-[#26382D] bg-[#0C120E] p-3.5 font-mono text-xs sm:grid-cols-3">
                <div>
                  <span className="text-[10px] uppercase text-[#65736A]">
                    {quote.provider === "vultr" ? "Instance ID" : "Host Instance ID"}
                  </span>
                  <div className="mt-0.5 truncate text-[#E5E9E4]">
                    {quote.vastInstanceId
                      ? quote.provider === "vultr"
                        ? quote.vastInstanceId
                        : `#${quote.vastInstanceId}`
                      : "Pending"}
                  </div>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-[#65736A]">
                    Container State
                  </span>
                  <div className="mt-0.5 flex items-center gap-1.5 uppercase text-[#51B67C]">
                    {quote.status === "provisioning" && (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    )}
                    {quote.vastActualStatus || quote.status}
                  </div>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-[#65736A]">
                    {quote.isFreeTrial ? "Auto-Stop Timer" : "Prepaid Lease Ends"}
                  </span>
                  <div className="mt-0.5 flex items-center gap-1 text-[#E5E9E4] tabular-nums">
                    <Clock className="h-3 w-3 text-[#51B67C]" />
                    {(() => {
                      if (!quote.leaseExpiresAt) {
                        return `${quote.durationHours}h from boot`;
                      }
                      const remSecs = Math.max(
                        0,
                        Math.floor(
                          (Date.parse(quote.leaseExpiresAt) - nowTick) / 1000,
                        ),
                      );
                      const mins = Math.floor(remSecs / 60);
                      const secs = remSecs % 60;
                      if (quote.isFreeTrial) {
                        return remSecs > 0
                          ? `${mins}m ${String(secs).padStart(2, "0")}s left`
                          : "Trial window ended";
                      }
                      return `${quote.leaseExpiresAt.slice(0, 16).replace("T", " ")} UTC`;
                    })()}
                  </div>
                </div>
              </div>

              {quote.sshCommand ? (
                <div className="rounded-[2px] border border-[#16834B] bg-[#08130D] p-4 font-mono text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] uppercase tracking-wider text-[#51B67C]">
                      Direct SSH Connection Command
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const portFlag =
                          quote.sshPort && quote.sshPort !== 22
                            ? ` -p ${quote.sshPort}`
                            : "";
                        const cmd = generatedPrivatePem
                          ? `ssh -i ${pemFilename} root@${quote.sshHost}${portFlag}`
                          : quote.sshCommand!;
                        void navigator.clipboard.writeText(cmd);
                        setCopiedCmd(true);
                        setTimeout(() => setCopiedCmd(false), 2000);
                      }}
                      className="inline-flex items-center gap-1 rounded-[2px] border border-[#16834B] bg-[#0C442C] px-2.5 py-1 text-[11px] text-[#E5E9E4] hover:bg-[#16834B]"
                    >
                      {copiedCmd ? (
                        <Check className="h-3 w-3 text-[#51B67C]" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      {copiedCmd ? "Copied" : "Copy SSH"}
                    </button>
                  </div>
                  <div className="mt-2 overflow-x-auto rounded-[2px] bg-[#060907] p-2.5 text-[#E5E9E4]">
                    {generatedPrivatePem
                      ? `ssh -i ${pemFilename} root@${quote.sshHost}${quote.sshPort && quote.sshPort !== 22 ? ` -p ${quote.sshPort}` : ""}`
                      : quote.sshCommand}
                  </div>
                </div>
              ) : (
                <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-3.5 font-mono text-xs text-[#8F9D93]">
                  {quote.statusReason ||
                    "Pulling container & starting your selected AI stack (typically 45 to 120 seconds). SSH and private service URLs populate automatically."}
                </div>
              )}

              {/* HUGGING FACE AUTO-PULL STAGING STATUS */}
              {quote.modelLocalDir && quote.hfRepo && (
                <div className="space-y-1.5 rounded-[2px] border border-[#1E4730] bg-[#07110B] p-3.5 font-mono text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[#51B67C]">
                      Hugging Face Auto-Pull · {quote.hfRepo}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(quote.modelLocalDir!);
                        setCopiedStackField("hfdir");
                        setTimeout(() => setCopiedStackField(null), 1800);
                      }}
                      className="text-[11px] text-[#51B67C] hover:underline"
                    >
                      {copiedStackField === "hfdir" ? "Copied Path" : "Copy Path"}
                    </button>
                  </div>
                  <div className="overflow-x-auto rounded-[2px] bg-[#050806] px-2.5 py-1.5 text-[#E5E9E4]">
                    {quote.modelLocalDir}
                  </div>
                  <div className="text-[10px] text-[#8F9D93]">
                    Background Rust hf_transfer progress: tail -f /workspace/veyoph-hf-pull.log
                  </div>
                </div>
              )}

              {/* 1-CLICK AI STACK SERVICE ENDPOINT & PRIVATE TUNNEL */}
              {quote.templateSession && quote.templateSession.servicePort && (
                <div className="space-y-3 rounded-[2px] border border-[#51B67C]/60 bg-[#07110B] p-4 font-mono text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#193324] pb-2.5">
                    <div>
                      <div className="text-[11px] font-semibold text-[#51B67C]">
                        {quote.templateSession.templateName} ·{" "}
                        {quote.templateSession.badge}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#8F9D93]">
                        Model: {quote.templateSession.modelLabel}
                      </div>
                    </div>
                    <span className="rounded-[2px] border border-[#1E4730] bg-[#0D2116] px-2 py-0.5 text-[10px] text-[#9CC5AE]">
                      Logs: {quote.templateSession.logTailCommand}
                    </span>
                  </div>

                  {quote.templateSession.publicServiceUrl && (
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[10px] text-[#8F9D93]">
                        <span>Direct Authenticated Service URL</span>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(
                              quote.templateSession!.publicServiceUrl!,
                            );
                            setCopiedStackField("pub");
                            setTimeout(() => setCopiedStackField(null), 1800);
                          }}
                          className="text-[#51B67C] hover:underline"
                        >
                          {copiedStackField === "pub" ? "Copied" : "Copy URL"}
                        </button>
                      </div>
                      <div className="mt-1 overflow-x-auto rounded-[2px] border border-[#1B3325] bg-[#060907] p-2 text-[#51B67C]">
                        {quote.templateSession.publicServiceUrl}
                      </div>
                    </div>
                  )}

                  {quote.templateSession.sshTunnelCommand && (
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[10px] text-[#8F9D93]">
                        <span>
                          Encrypted Localhost Tunnel (Opens{" "}
                          {quote.templateSession.localServiceUrl})
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const rawTunnel =
                              quote.templateSession!.sshTunnelCommand!;
                            const cmd = generatedPrivatePem
                              ? rawTunnel.replace(
                                  /^ssh /,
                                  `ssh -i ${pemFilename} `,
                                )
                              : rawTunnel;
                            void navigator.clipboard.writeText(cmd);
                            setCopiedStackField("tunnel");
                            setTimeout(() => setCopiedStackField(null), 1800);
                          }}
                          className="text-[#51B67C] hover:underline"
                        >
                          {copiedStackField === "tunnel"
                            ? "Copied Tunnel"
                            : "Copy Tunnel"}
                        </button>
                      </div>
                      <div className="mt-1 overflow-x-auto rounded-[2px] bg-[#060907] p-2 text-[#E5E9E4]">
                        {generatedPrivatePem
                          ? quote.templateSession.sshTunnelCommand.replace(
                              /^ssh /,
                              `ssh -i ${pemFilename} `,
                            )
                          : quote.templateSession.sshTunnelCommand}
                      </div>
                    </div>
                  )}

                  {quote.templateSession.apiKey && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[#1B3325] bg-[#060907] px-3 py-2">
                      <div className="truncate">
                        <span className="text-[10px] text-[#8F9D93]">
                          Private Bearer / Token Key:{" "}
                        </span>
                        <span className="text-[#E5E9E4]">
                          {quote.templateSession.apiKey}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(
                            quote.templateSession!.apiKey!,
                          );
                          setCopiedStackField("key");
                          setTimeout(() => setCopiedStackField(null), 1800);
                        }}
                        className="shrink-0 text-[11px] text-[#51B67C] hover:underline"
                      >
                        {copiedStackField === "key" ? "Copied" : "Copy Key"}
                      </button>
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between gap-2 text-[10px] text-[#8F9D93]">
                      <span>{quote.templateSession.quickstartTitle}</span>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(
                            quote.templateSession!.quickstartSnippet,
                          );
                          setCopiedStackField("snippet");
                          setTimeout(() => setCopiedStackField(null), 1800);
                        }}
                        className="text-[#51B67C] hover:underline"
                      >
                        {copiedStackField === "snippet"
                          ? "Copied Code"
                          : "Copy Snippet"}
                      </button>
                    </div>
                    <pre className="mt-1 overflow-x-auto rounded-[2px] bg-[#050806] p-2.5 text-[11px] leading-relaxed text-[#C5CEC8]">
                      {quote.templateSession.quickstartSnippet}
                    </pre>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                {quote.explorerTxUrl ? (
                  <a
                    href={quote.explorerTxUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-xs text-[#51B67C] hover:underline"
                  >
                    Verified Tx on Solscan
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                ) : (
                  <a
                    href={`/api/rentals/${quote.id}/receipt`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-mono text-xs text-[#7EF0AE] hover:underline"
                  >
                    <FileCheck2 className="h-3.5 w-3.5" />
                    Cryptographic Compute Receipt (JSON)
                    <ArrowUpRight className="h-3 w-3" />
                  </a>
                )}
                <div className="flex items-center gap-2.5">
                  <Link
                    href="/dashboard"
                    onClick={onClose}
                    className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#16834B] bg-[#16834B] px-4 py-2 font-mono text-xs font-semibold uppercase tracking-wider text-[#060907] hover:bg-[#51B67C]"
                  >
                    <Server className="h-3.5 w-3.5" />
                    Manage in Dashboard
                  </Link>
                </div>
              </div>
            </div>
          ) : !quote ? (
            /* STEP 01: CONFIGURE 1-CLICK AI STACK, MODEL, DURATION, CRYPTO ASSET & SSH KEY */
            <div className="space-y-4">
              {offer.hourly_price_usd <= 1.0 && config?.freeTrial?.enabled && (
                <div className="rounded-[2px] border border-[#2B6E47] bg-[#08150E] p-3.5">
                  {config.freeTrial.eligible ? (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-[#7EF0AE]">
                          <Sparkles className="h-3.5 w-3.5 text-[#51E08E]" />
                          <span>Free GPU Trial Eligible ($0.00)</span>
                        </div>
                        <p className="mt-0.5 font-mono text-[11px] text-[#9BB0A3]">
                          Full root SSH, 1-click AI templates, and signed Compute
                          Receipt with zero on-chain payment (1 per wallet).
                        </p>
                      </div>
                      <div className="inline-flex rounded-[2px] border border-[#26382D] bg-[#060907] p-0.5 font-mono text-[11px]">
                        <button
                          type="button"
                          onClick={() => {
                            setUseFreeTrial(true);
                            setDurationHours(1);
                            if (!isVultr) {
                              setDiskGb((prev) => Math.min(100, prev));
                            }
                          }}
                          className={`rounded-[2px] px-3 py-1.5 font-semibold transition-colors ${
                            useFreeTrial
                              ? "bg-[#51B67C] text-[#060907]"
                              : "text-[#8F9D93] hover:text-[#E5E9E4]"
                          }`}
                        >
                          Free Trial ($0.00)
                        </button>
                        <button
                          type="button"
                          onClick={() => setUseFreeTrial(false)}
                          className={`rounded-[2px] px-3 py-1.5 font-semibold transition-colors ${
                            !useFreeTrial
                              ? "bg-[#16834B] text-[#060907]"
                              : "text-[#8F9D93] hover:text-[#E5E9E4]"
                          }`}
                        >
                          Crypto Lease
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[#9BB0A3]">
                      <span>
                        <strong className="text-[#E5C07B]">Free Trial:</strong>{" "}
                        {config.freeTrial.reasonIfIneligible ||
                          "Unavailable for this session; standard Solana crypto checkout is active."}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* 1-Click Ready AI Stack Templates */}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="font-mono text-[11px] tracking-wider text-[#51B67C]">
                    {selectedTemplateId === "custom"
                      ? "Custom Docker / OS Image"
                      : "1-Click AI Stack Template"}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedTemplateId === "custom") {
                        setSelectedTemplateId("pytorch-ssh");
                        setDockerImage(
                          isVultr
                            ? "vultr-os:1743:cuda12.4"
                            : "pytorch/pytorch:2.5.1-cuda12.4-cudnn9-devel",
                        );
                      } else {
                        setSelectedTemplateId("custom");
                        setDockerImage(
                          isVultr
                            ? "vultr-os:1743:cuda12.4"
                            : "pytorch/pytorch:2.5.1-cuda12.4-cudnn9-devel",
                        );
                      }
                    }}
                    className="font-mono text-[11px] text-[#8F9D93] underline hover:text-[#E5E9E4]"
                  >
                    {selectedTemplateId === "custom"
                      ? "Use 1-Click AI Templates"
                      : "Custom Docker / Image"}
                  </button>
                </div>

                {selectedTemplateId !== "custom" ? (
                  <div className="mt-2 space-y-3">
                    <div className="grid gap-2 sm:grid-cols-3">
                      {AI_STACK_TEMPLATES.map((tpl) => {
                        const active = selectedTemplateId === tpl.id;
                        const fitsVram = offer.total_vram_gb >= tpl.minVramGb;
                        return (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => {
                              setSelectedTemplateId(tpl.id);
                              const nextModel = tpl.supportsModelPicker
                                ? selectedModelId
                                : tpl.defaultModelId;
                              setSelectedModelId(nextModel);
                              setDockerImage(
                                tpl.id === "pytorch-ssh" && !customHfRepo.trim()
                                  ? isVultr
                                    ? "vultr-os:1743:cuda12.4"
                                    : "pytorch/pytorch:2.5.1-cuda12.4-cudnn9-devel"
                                  : buildTemplateImageUri(tpl.id, nextModel),
                              );
                              if (!isVultr) {
                                setDiskGb((prev) => {
                                  const nextDisk = Math.max(
                                    prev,
                                    tpl.recommendedDiskGb,
                                  );
                                  return useFreeTrial
                                    ? Math.min(100, nextDisk)
                                    : nextDisk;
                                });
                              }
                            }}
                            className={`rounded-[2px] border p-2.5 text-left transition-colors ${
                              active
                                ? "border-[#51B67C] bg-[#0D2116]"
                                : "border-[#26382D] bg-[#060907] hover:border-[#365543]"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 font-mono text-[10px]">
                              <span className="text-[#51B67C]">{tpl.badge}</span>
                              {!fitsVram && (
                                <span className="text-[#E5C07B]">
                                  {tpl.minVramGb}G+
                                </span>
                              )}
                            </div>
                            <div className="mt-1 font-sans text-xs font-semibold text-[#E5E9E4]">
                              {tpl.shortName}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {(() => {
                      const activeTpl = getAiTemplateById(selectedTemplateId);
                      if (!activeTpl) return null;
                      const hfValidation = customHfRepo.trim()
                        ? validateHuggingFaceRepoId(customHfRepo)
                        : null;
                      return (
                        <div className="space-y-2.5 rounded-[2px] border border-[#1E3326] bg-[#070D0A] p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                            <span className="text-[#C5CEC8]">
                              Deliverable:{" "}
                              <strong className="text-[#51B67C]">
                                {activeTpl.deliverableLabel}
                              </strong>
                            </span>
                            <span className="text-[#6E8075]">
                              Boot: {activeTpl.readyTimeEstimate}
                            </span>
                          </div>

                          {activeTpl.supportsModelPicker && !showCustomHfInput && (
                            <div>
                              <div className="flex items-center justify-between gap-2">
                                <label
                                  htmlFor="checkout-template-model"
                                  className="block font-mono text-[10px] tracking-wider text-[#8F9D93]"
                                >
                                  Preloaded Open Model Checkpoint
                                </label>
                                <button
                                  type="button"
                                  onClick={() => setShowCustomHfInput(true)}
                                  className="font-mono text-[10px] text-[#51B67C] hover:underline"
                                >
                                  Paste any Hugging Face repo
                                </button>
                              </div>
                              <select
                                id="checkout-template-model"
                                value={selectedModelId}
                                onChange={(e) => {
                                  const nextM = e.target
                                    .value as StackModelChoiceId;
                                  setSelectedModelId(nextM);
                                  setDockerImage(
                                    buildTemplateImageUri(activeTpl.id, nextM),
                                  );
                                  const modelMeta = STACK_MODEL_CHOICES.find(
                                    (m) => m.id === nextM,
                                  );
                                  if (!isVultr && modelMeta) {
                                    setDiskGb((prev) => {
                                      const nextDisk = Math.max(
                                        prev,
                                        modelMeta.recommendedDiskGb,
                                      );
                                      return useFreeTrial
                                        ? Math.min(100, nextDisk)
                                        : nextDisk;
                                    });
                                  }
                                }}
                                className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1.5 font-mono text-xs text-[#E5E9E4]"
                              >
                                {STACK_MODEL_CHOICES.filter(
                                  (m) => m.id !== "flux-1-dev",
                                ).map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.label}
                                    {m.id !== "auto"
                                      ? ` (min ${m.minVramGb} GB VRAM)`
                                      : ""}
                                    {m.minVramGb > offer.total_vram_gb
                                      ? " [Exceeds Node VRAM]"
                                      : ""}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}

                          {!activeTpl.supportsModelPicker && !showCustomHfInput && (
                            <div className="flex items-center justify-between gap-2 pt-0.5 font-mono text-[11px]">
                              <span className="text-[#8F9D93]">
                                Optional: auto-stage weights from Hugging Face at boot
                              </span>
                              <button
                                type="button"
                                onClick={() => setShowCustomHfInput(true)}
                                className="text-[#51B67C] hover:underline"
                              >
                                + Auto-Pull Hugging Face Repo
                              </button>
                            </div>
                          )}

                          {showCustomHfInput && (
                            <div className="space-y-2 border-t border-[#18291F] pt-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <label
                                  htmlFor="checkout-custom-hf-repo"
                                  className="font-mono text-[10px] tracking-wider text-[#51B67C]"
                                >
                                  Hugging Face Model Auto-Pull (owner/repo or URL)
                                </label>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCustomHfRepo("");
                                    setShowCustomHfInput(false);
                                    setDockerImage(
                                      activeTpl.id === "pytorch-ssh"
                                        ? isVultr
                                          ? "vultr-os:1743:cuda12.4"
                                          : "pytorch/pytorch:2.5.1-cuda12.4-cudnn9-devel"
                                        : buildTemplateImageUri(
                                            activeTpl.id,
                                            selectedModelId,
                                          ),
                                    );
                                  }}
                                  className="font-mono text-[10px] text-[#8F9D93] hover:text-[#E5E9E4]"
                                >
                                  Clear / Use Presets
                                </button>
                              </div>
                              <input
                                id="checkout-custom-hf-repo"
                                type="text"
                                value={customHfRepo}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setCustomHfRepo(val);
                                  setDockerImage(
                                    activeTpl.id === "pytorch-ssh" && !val.trim()
                                      ? isVultr
                                        ? "vultr-os:1743:cuda12.4"
                                        : "pytorch/pytorch:2.5.1-cuda12.4-cudnn9-devel"
                                      : buildTemplateImageUri(
                                          activeTpl.id,
                                          selectedModelId,
                                        ),
                                  );
                                }}
                                placeholder="Qwen/Qwen2.5-Coder-32B-Instruct-AWQ"
                                className="w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1.5 font-mono text-xs text-[#E5E9E4] placeholder:text-[#4F5D54]"
                              />
                              <div className="flex flex-wrap gap-1.5">
                                {POPULAR_HF_REPOS.map((item) => (
                                  <button
                                    key={item.repo}
                                    type="button"
                                    onClick={() => {
                                      setCustomHfRepo(item.repo);
                                      setDockerImage(
                                        buildTemplateImageUri(
                                          activeTpl.id,
                                          selectedModelId,
                                        ),
                                      );
                                    }}
                                    className={`rounded-[2px] border px-2 py-0.5 font-mono text-[10px] transition-colors ${
                                      hfValidation?.repoId === item.repo
                                        ? "border-[#51B67C] bg-[#0D2116] text-[#51B67C]"
                                        : "border-[#223429] bg-[#060907] text-[#9BB0A3] hover:border-[#51B67C]"
                                    }`}
                                  >
                                    {item.label}
                                  </button>
                                ))}
                              </div>
                              {hfValidation && (
                                <div
                                  className={`font-mono text-[10px] ${
                                    hfValidation.valid
                                      ? "text-[#51B67C]"
                                      : "text-[#E5C07B]"
                                  }`}
                                >
                                  {hfValidation.valid
                                    ? `Stages via Rust hf_transfer into ${hfValidation.modelDir}`
                                    : hfValidation.error}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                ) : (
                  <div className="mt-2 space-y-3 rounded-[2px] border border-[#1E3326] bg-[#070D0A] p-3">
                    {isVultr ? (
                      <div>
                        <label className="block font-mono text-[10px] tracking-wider text-[#8F9D93]">
                          Vultr OS Preset or Custom Docker Container Pull
                        </label>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {(config?.vultrImagePresets ?? [
                            {
                              id: "vultr_ubuntu22_cuda124",
                              label: "Ubuntu 22.04 · Nvidia CUDA 12.4",
                              image: "vultr-os:1743:cuda12.4",
                            },
                          ]).map((preset) => (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => setDockerImage(preset.image)}
                              className={`rounded-[2px] border px-2 py-1 font-mono text-[10px] transition-colors ${
                                dockerImage === preset.image
                                  ? "border-[#51B67C] bg-[#0D2116] text-[#51B67C]"
                                  : "border-[#223429] bg-[#060907] text-[#C5CEC8] hover:border-[#51B67C]"
                              }`}
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div>
                        <label className="block font-mono text-[10px] tracking-wider text-[#8F9D93]">
                          Quick-Pick or Custom Public Docker Image (Docker Hub, NGC, GHCR)
                        </label>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {POPULAR_CUSTOM_DOCKER_IMAGES.map((opt) => (
                            <button
                              key={opt.image}
                              type="button"
                              onClick={() => setDockerImage(opt.image)}
                              className={`rounded-[2px] border px-2 py-1 font-mono text-[10px] transition-colors ${
                                dockerImage === opt.image
                                  ? "border-[#51B67C] bg-[#0D2116] text-[#51B67C]"
                                  : "border-[#223429] bg-[#060907] text-[#C5CEC8] hover:border-[#51B67C]"
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="checkout-custom-docker-input"
                        className="block font-mono text-[10px] tracking-wider text-[#8F9D93]"
                      >
                        Container / OS Image Reference
                      </label>
                      <input
                        id="checkout-custom-docker-input"
                        type="text"
                        value={dockerImage}
                        onChange={(e) => setDockerImage(e.target.value)}
                        placeholder="nvcr.io/nvidia/pytorch:24.10-py3"
                        className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-1.5 font-mono text-xs text-[#E5E9E4] placeholder:text-[#4F5D54]"
                      />
                    </div>

                    <div className="border-t border-[#18291F] pt-2.5">
                      <label
                        htmlFor="checkout-custom-mode-hf"
                        className="block font-mono text-[10px] tracking-wider text-[#51B67C]"
                      >
                        Optional Hugging Face Model Auto-Pull (owner/repo)
                      </label>
                      <input
                        id="checkout-custom-mode-hf"
                        type="text"
                        value={customHfRepo}
                        onChange={(e) => setCustomHfRepo(e.target.value)}
                        placeholder="deepseek-ai/DeepSeek-R1-Distill-Qwen-14B"
                        className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-1.5 font-mono text-xs text-[#E5E9E4] placeholder:text-[#4F5D54]"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]">
                  {isVultr
                    ? `Access Mode & Included NVMe (${diskGb} GB)`
                    : `Access Mode & NVMe Disk (${diskGb} GB)`}
                </label>
                {isVultr ? (
                  <div className="mt-1.5 flex items-center justify-between rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-2 font-mono text-xs text-[#E5E9E4]">
                    <span>Direct Root SSH (Port 22)</span>
                    <span className="text-[#51B67C]">{diskGb} GB NVMe ($0 extra)</span>
                  </div>
                ) : (
                  <div className="mt-1.5 flex items-center gap-2">
                    <select
                      value={runtype}
                      onChange={(e) => setRuntype(e.target.value as VastRuntype)}
                      className="w-1/2 rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-2 font-mono text-xs text-[#E5E9E4]"
                    >
                      <option value="ssh_direct">Direct SSH (Port 22)</option>
                      <option value="jupyter_direct">SSH + JupyterLab</option>
                      <option value="ssh">Proxy SSH</option>
                    </select>
                    <input
                      type="number"
                      min={20}
                      max={useFreeTrial ? 100 : 500}
                      step={10}
                      value={useFreeTrial ? Math.min(100, diskGb) : diskGb}
                      onChange={(e) =>
                        setDiskGb(
                          Math.max(
                            20,
                            Math.min(
                              useFreeTrial ? 100 : 500,
                              Number(e.target.value) || 80,
                            ),
                          ),
                        )
                      }
                      className="w-1/2 rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-2 font-mono text-xs text-[#E5E9E4]"
                      aria-label="Disk size in GB"
                    />
                  </div>
                )}
              </div>

              {useFreeTrial && config?.freeTrial?.eligible ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[#26382D] bg-[#060907] px-3.5 py-2.5 font-mono text-xs text-[#9BB0A3]">
                  <span>
                    Duration locked to <strong className="text-[#E5E9E4]">Free Trial</strong>{" "}
                    (up to 100 GB NVMe · auto-destroys at trial end)
                  </span>
                  <button
                    type="button"
                    onClick={() => setUseFreeTrial(false)}
                    className="text-[11px] text-[#51B67C] underline hover:text-[#7EF0AE]"
                  >
                    Need 2h to 72h? Use Crypto
                  </button>
                </div>
              ) : (
                <>
                  {/* Rental Duration */}
                  <div>
                    <label className="block font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]">
                      Prepaid Rental Duration (Auto-Terminates at Expiry)
                    </label>
                    <div className="mt-1.5 flex flex-wrap gap-2">
                      {DURATION_PRESETS.map((hrs) => (
                        <button
                          key={hrs}
                          type="button"
                          onClick={() => setDurationHours(hrs)}
                          className={`rounded-[2px] border px-3 py-1.5 font-mono text-xs transition-colors ${
                            durationHours === hrs
                              ? "border-[#51B67C] bg-[#0C442C] text-[#E5E9E4]"
                              : "border-[#26382D] bg-[#060907] text-[#8F9D93] hover:text-[#E5E9E4]"
                          }`}
                        >
                          {hrs}h
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Crypto Asset Selection on Solana Mainnet */}
                  <div>
                    <label className="block font-mono text-[11px] tracking-wider text-[#8F9D93]">
                      Crypto Payment Asset · Solana Mainnet
                    </label>
                    <div
                      className={`mt-1.5 grid gap-2 ${
                        visibleAssetIds.length === 4
                          ? "sm:grid-cols-4"
                          : "sm:grid-cols-3"
                      }`}
                    >
                      {visibleAssetIds.map((assetId) => {
                        const meta = config?.paymentAssets.find(
                          (a) => a.asset === assetId,
                        );
                        const isAvailable =
                          assetId === "USDC" ? true : (meta?.available ?? true);
                        const selected = paymentAsset === assetId;
                        const displaySymbol =
                          assetId === "SPL"
                            ? liveToken.ticker || "SPL"
                            : assetId === "NVDA"
                              ? "NVDAx"
                              : assetId;

                        return (
                          <button
                            key={assetId}
                            type="button"
                            disabled={!isAvailable && !loadingConfig}
                            onClick={() => setPaymentAsset(assetId)}
                            className={`rounded-[2px] border p-2.5 text-left font-mono transition-colors ${
                              selected
                                ? "border-[#51B67C] bg-[#0C442C]/50 text-[#E5E9E4]"
                                : "border-[#26382D] bg-[#060907] text-[#8F9D93] hover:border-[#16834B]"
                            } disabled:cursor-not-allowed disabled:opacity-45`}
                          >
                            <div className="flex items-center justify-between gap-1 text-xs font-semibold text-[#E5E9E4]">
                              <span>{displaySymbol}</span>
                              {assetId === "SPL" && (
                                <span className="text-[10px] text-[#51B67C]">
                                  -0.15% FEE
                                </span>
                              )}
                              {assetId === "NVDA" && (
                                <span className="text-[9px] text-[#8F9D93]">
                                  xStock SPL
                                </span>
                              )}
                            </div>
                            <div className="mt-1 text-[10px] text-[#8F9D93] tabular-nums">
                              {assetId === "USDC"
                                ? "1.00 USD Stable"
                                : meta?.spotUsd
                                  ? `$${meta.spotUsd < 0.01 ? meta.spotUsd.toFixed(6) : meta.spotUsd.toFixed(2)} spot`
                                  : loadingConfig
                                    ? "Loading spot..."
                                    : "Live Oracle"}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}

              {/* Zero-Knowledge SSH Key Setup */}
              <div className="rounded-[2px] border border-[#26382D] bg-[#060907] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="vast-ssh-pubkey"
                    className="font-mono text-[11px] uppercase tracking-wider text-[#E5E9E4]"
                  >
                    SSH Public Key (ssh-ed25519 / ssh-rsa)
                  </label>
                  <div className="flex items-center gap-2">
                    {generatedPrivatePem && (
                      <button
                        type="button"
                        onClick={handleDownloadPemAgain}
                        className="inline-flex items-center gap-1 rounded-[2px] border border-[#16834B] bg-[#0C442C] px-2.5 py-1 font-mono text-[10px] uppercase text-[#E5E9E4] hover:bg-[#16834B]"
                      >
                        <Download className="h-3 w-3" />
                        {downloadedPem ? "Save .pem Again" : "Download .pem"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleGenerateBrowserSshKey()}
                      disabled={generatingKey}
                      className="inline-flex items-center gap-1 rounded-[2px] border border-[#51B67C] bg-[#101B14] px-2.5 py-1 font-mono text-[10px] uppercase text-[#51B67C] hover:bg-[#0C442C] hover:text-[#E5E9E4]"
                    >
                      <KeyRound className="h-3 w-3" />
                      {generatingKey
                        ? "Generating..."
                        : "Generate Ed25519 Key in Browser"}
                    </button>
                  </div>
                </div>

                <textarea
                  id="vast-ssh-pubkey"
                  rows={2}
                  value={sshPublicKey}
                  onChange={(e) => setSshPublicKey(e.target.value)}
                  placeholder="ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI... user@host"
                  className="mt-2 w-full rounded-[2px] border border-[#26382D] bg-[#0C120E] p-2.5 font-mono text-xs text-[#E5E9E4] placeholder:text-[#65736A]"
                />
                <p className="mt-1.5 text-[11px] text-[#65736A]">
                  Zero-knowledge key hygiene: private keys generated in browser
                  download directly to your machine and never touch Veyoph
                  servers.
                </p>
              </div>

              {/* Estimated Total Strip */}
              {useFreeTrial && config?.freeTrial?.eligible && offer.hourly_price_usd <= 1.0 ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[2px] border border-[#328A59] bg-[#091A11] px-4 py-3.5 font-mono text-xs">
                  <div>
                    <div className="text-[10px] uppercase text-[#7EF0AE]">
                      Free GPU Trial ({isVultr ? diskGb : Math.min(100, diskGb)} GB NVMe · Zero On-Chain Tx)
                    </div>
                    <div className="mt-0.5 text-sm font-semibold text-[#E5E9E4] tabular-nums">
                      $0.00 USD{" "}
                      <span className="ml-1.5 text-xs font-normal text-[#8F9D93] line-through">
                        ${offer.hourly_price_usd.toFixed(2)}
                      </span>
                      <span className="ml-2 text-[#51E08E]">
                        Covered by Veyoph Pool
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleClaimFreeTrial()}
                    disabled={bootingTrial}
                    className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#7EF0AE] bg-[#51B67C] px-4 py-2.5 font-mono text-xs font-semibold tracking-wide text-[#060907] hover:bg-[#66CB91] disabled:opacity-60"
                  >
                    {bootingTrial ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Booting Free Trial...
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5" />
                        Boot Free Trial ($0.00)
                      </>
                    )}
                  </button>
                </div>
              ) : (
                estimatedPreview && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-[2px] border border-[#146B45] bg-[#08130D] px-4 py-3 font-mono text-xs">
                    <div>
                      <div className="text-[10px] uppercase text-[#8F9D93]">
                        Estimated Total ({durationHours}h compute + {diskGb} GB disk)
                      </div>
                      <div className="mt-0.5 text-sm font-semibold text-[#E5E9E4] tabular-nums">
                        ${estimatedPreview.totalUsd.toFixed(2)} USD
                        {estimatedPreview.tokenEst !== null && (
                          <span className="ml-2 text-[#51B67C]">
                            (~
                            {estimatedPreview.tokenEst >= 100
                              ? estimatedPreview.tokenEst.toLocaleString("en-US", {
                                  maximumFractionDigits: 2,
                                })
                              : estimatedPreview.tokenEst.toFixed(5)}{" "}
                            {estimatedPreview.symbol})
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleLockQuote()}
                      disabled={creatingQuote}
                      className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#51B67C] bg-[#16834B] px-4 py-2 font-mono text-xs font-semibold uppercase tracking-wider text-[#060907] hover:bg-[#51B67C] disabled:opacity-60"
                    >
                      {creatingQuote ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Locking Quote...
                        </>
                      ) : (
                        <>
                          <Lock className="h-3.5 w-3.5" />
                          Lock Crypto Quote
                        </>
                      )}
                    </button>
                  </div>
                )
              )}
            </div>
          ) : (
            /* STEP 02: LOCKED QUOTE & ON-CHAIN SOLANA PAYMENT */
            <div className="space-y-4">
              <div className="rounded-[2px] border border-[#16834B] bg-[#060907] p-4 font-mono text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#26382D] pb-3">
                  <span className="text-[11px] uppercase tracking-wider text-[#51B67C]">
                    Locked Quote {quote.rentalCode} · Solana Mainnet
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuote(null)}
                    className="inline-flex items-center gap-1 text-[11px] text-[#8F9D93] hover:text-[#E5E9E4]"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Edit Config
                  </button>
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div>
                    <span className="text-[10px] uppercase text-[#65736A]">
                      Exact Crypto Amount Due
                    </span>
                    <div className="mt-0.5 text-base font-semibold text-[#51B67C] tabular-nums">
                      {quote.paymentAmountFormatted} {quote.paymentSymbol}
                    </div>
                    <div className="text-[11px] text-[#8F9D93] tabular-nums">
                      (${quote.totalUsd.toFixed(4)} USD ·{" "}
                      {formatBpsPercent(quote.platformFeeBps)} fee)
                    </div>
                  </div>
                  <div>
                    <span className="text-[10px] tracking-wider text-[#65736A]">
                      Solana Settlement Recipient
                    </span>
                    <div className="mt-0.5 break-all text-[11px] text-[#E5E9E4]">
                      {quote.treasuryWallet}
                    </div>
                    {quote.escrowContract && (
                      <div className="mt-0.5 text-[10px] text-[#51B67C]">
                        Anchor Escrow Program: {quote.escrowContract.slice(0, 8)}...
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {quote.provisioningPoolReady ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 font-mono text-[11px] text-[#8F9D93]">
                      <ShieldCheck className="h-4 w-4 text-[#51B67C]" />
                      <span>
                        Instant automated {quote.providerLabel} GPU boot upon
                        Solana slot confirmation (~400ms).
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleSignAndPayCrypto()}
                      disabled={payingOnChain}
                      className="inline-flex items-center gap-2 rounded-[2px] border border-[#51B67C] bg-[#16834B] px-5 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#060907] hover:bg-[#51B67C] disabled:opacity-60"
                    >
                      {payingOnChain ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          {payingStageLabel}
                        </>
                      ) : (
                        <>
                          <Wallet className="h-4 w-4" />
                          Pay {quote.paymentAmountFormatted}{" "}
                          {quote.paymentSymbol} &amp; Boot GPU
                        </>
                      )}
                    </button>
                  </div>

                  <div className="border-t border-[#26382D] pt-2.5">
                    <button
                      type="button"
                      onClick={() => setShowManualTx((v) => !v)}
                      className="font-mono text-[11px] text-[#8F9D93] underline hover:text-[#E5E9E4]"
                    >
                      {showManualTx
                        ? "Hide manual Solana signature verification"
                        : "Sent from an external or agent wallet? Verify by Solscan signature"}
                    </button>

                    {showManualTx && (
                      <div className="mt-2 flex gap-2">
                        <input
                          type="text"
                          value={manualTxHash}
                          onChange={(e) => setManualTxHash(e.target.value)}
                          placeholder="Base58 Solana transaction signature..."
                          className="flex-1 rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-1.5 font-mono text-xs text-[#E5E9E4]"
                        />
                        <button
                          type="button"
                          onClick={() => void handleConfirmManualTx()}
                          disabled={
                            payingOnChain ||
                            !isValidSolanaTxSignature(manualTxHash.trim())
                          }
                          className="rounded-[2px] border border-[#16834B] bg-[#0C442C] px-3.5 py-1.5 font-mono text-xs uppercase text-[#E5E9E4] hover:bg-[#16834B] disabled:opacity-50"
                        >
                          Verify Tx
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3 rounded-[2px] border border-[#CB9A4B]/50 bg-[#171209] p-4 font-mono text-xs">
                  <div className="flex items-start gap-2 text-[#E5C07B]">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <div className="font-semibold uppercase">
                        Fund-Protection Guard · {quote.providerLabel} Pool Activation Pending
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-[#C7BDA8]">
                        Your crypto quote ({quote.paymentAmountFormatted}{" "}
                        {quote.paymentSymbol}) and encrypted SSH key are
                        verified, and on-chain wallet debit is protected until
                        the upstream {quote.providerLabel} master pool key (
                        {quote.provider === "vultr" ? "VULTR_API_KEY" : "VAST_API_KEY"}
                        ) is active. You can also deploy this exact plan
                        non-custodially right now via CLI:
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-[2px] border border-[#26382D] bg-[#060907] p-2.5">
                    <code className="overflow-x-auto text-[11px] text-[#E5E9E4]">
                      {quote.directCliFallback}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(
                          quote.directCliFallback,
                        );
                        setCopiedCmd(true);
                        setTimeout(() => setCopiedCmd(false), 2000);
                      }}
                      className="shrink-0 rounded-[2px] border border-[#16834B] bg-[#0C442C] px-2.5 py-1 text-[10px] uppercase text-[#E5E9E4]"
                    >
                      {copiedCmd ? "Copied" : "Copy CLI"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {errorMsg && (
            <div className="flex items-center gap-2 rounded-[2px] border border-[#CB6363] bg-[#1A0D0D] px-3.5 py-2.5 font-mono text-xs text-[#E5A4A4]">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#CB6363]" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#26382D] bg-[#060907] px-5 py-3 font-mono text-[11px] text-[#65736A]">
          <span className="inline-flex items-center gap-1.5">
            <Terminal className="h-3.5 w-3.5 text-[#51B67C]" />
            Solana Mainnet Settlement · Zero Fiat / KYC · Auto-Stop at Lease End
          </span>
          <a
            href={offer.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[#8F9D93] hover:text-[#E5E9E4]"
          >
            Inspect Plan on {providerDisplay}
            <ArrowUpRight className="h-3 w-3" />
          </a>
        </div>
      </div>
    </div>
  );
}
