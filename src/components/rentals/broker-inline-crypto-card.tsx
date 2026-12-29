"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Download,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Wallet,
} from "lucide-react";
import {
  useAuthSession,
  useSolanaWallet,
} from "@/components/providers/app-providers";
import type { BrokerMatchedOffer } from "@/lib/broker/service";
import type {
  PaidVastPaymentAsset,
  VastPaymentAsset,
  VastRuntype,
} from "@/lib/db/repository";
import type { VastRentalView } from "@/lib/rentals/service";
import { isValidSolanaTxSignature } from "@/lib/solana";
import { generateEd25519SshKeypairInBrowser } from "@/lib/ssh-keygen";
import { resolveLiveTokenConfig } from "@/lib/token";
import { formatBpsPercent } from "@/lib/token-utility";

interface InlineConfigResponse {
  ok: boolean;
  chainId: number;
  treasuryWallet: string;
  provisioningPoolReady: boolean;
  imagePresets: Array<{
    id: string;
    label: string;
    image: string;
    defaultRuntype: VastRuntype;
  }>;
  paymentAssets: Array<{
    asset: VastPaymentAsset;
    symbol: string;
    spotUsd: number | null;
    available: boolean;
    extraFeeRebateBps: number;
  }>;
  standing: {
    baseFeeBps: number;
  } | null;
}

const QUICK_HOURS = [1, 2, 4, 8, 12, 24, 72] as const;

export function BrokerInlineCryptoCard({
  offers,
  initialDurationHours = 2,
  initialAsset = "USDC",
  selectedOfferId,
  onSelectOfferId,
  onRentalUpdated,
}: {
  offers: BrokerMatchedOffer[];
  initialDurationHours?: number;
  initialAsset?: VastPaymentAsset;
  selectedOfferId?: string;
  onSelectOfferId?: (offerId: string) => void;
  onRentalUpdated?: (rental: VastRentalView) => void;
}) {
  const liveToken = resolveLiveTokenConfig();
  const auth = useAuthSession();
  const wallet = useSolanaWallet();

  const visibleAssets = useMemo<PaidVastPaymentAsset[]>(
    () =>
      liveToken.isLaunched
        ? ["USDC", "SOL", "SPL", "NVDA"]
        : ["USDC", "SOL", "NVDA"],
    [liveToken.isLaunched],
  );

  const [internalOfferId, setInternalOfferId] = useState<string>(
    offers[0]?.offerId ?? "",
  );
  const activeOfferId = selectedOfferId || internalOfferId;
  const activeOffer =
    offers.find((o) => o.offerId === activeOfferId) ?? offers[0] ?? null;

  const [config, setConfig] = useState<InlineConfigResponse | null>(null);
  const [dockerImage, setDockerImage] = useState(
    "pytorch/pytorch:2.5.1-cuda12.4-cudnn9-devel",
  );
  const [runtype, setRuntype] = useState<VastRuntype>("ssh_direct");
  const [diskGb, setDiskGb] = useState<number>(80);
  const [durationHours, setDurationHours] = useState<number>(() =>
    Math.max(1, Math.min(168, Math.round(initialDurationHours))),
  );
  const [paymentAsset, setPaymentAsset] = useState<VastPaymentAsset>(() =>
    initialAsset === "SPL" && !liveToken.isLaunched ? "USDC" : initialAsset,
  );

  const [sshPublicKey, setSshPublicKey] = useState<string>("");
  const [generatedPrivatePem, setGeneratedPrivatePem] = useState<string | null>(
    null,
  );
  const [showKeyInput, setShowKeyInput] = useState<boolean>(false);
  const [generatingKey, setGeneratingKey] = useState<boolean>(false);

  const [quote, setQuote] = useState<VastRentalView | null>(null);
  const [lockingQuote, setLockingQuote] = useState<boolean>(false);
  const [paying, setPaying] = useState<boolean>(false);
  const [destroying, setDestroying] = useState<boolean>(false);
  const [manualTxHash, setManualTxHash] = useState<string>("");
  const [showManualTx, setShowManualTx] = useState<boolean>(false);
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams();
    if (activeOffer?.provider) {
      params.set("provider", activeOffer.provider);
    }
    if (auth.walletAddress) {
      params.set("wallet", auth.walletAddress);
    }
    if (activeOffer?.provider === "vultr") {
      setDockerImage("vultr-os:1743:cuda12.4");
      setDiskGb(260);
    }
    fetch(`/api/rentals/config?${params.toString()}`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: InlineConfigResponse | null) => {
        if (d?.ok) setConfig(d);
      })
      .catch(() => null);
  }, [auth.walletAddress, activeOffer?.provider]);

  useEffect(() => {
    if (quote && quote.status === "quoted" && activeOffer) {
      if (quote.offerId !== activeOffer.offerId) {
        setQuote(null);
      }
    }
  }, [activeOffer, quote]);

  useEffect(() => {
    if (
      !quote ||
      (quote.status !== "provisioning" && quote.status !== "payment_verified")
    ) {
      return;
    }
    const id = setInterval(() => {
      fetch(`/api/rentals/${quote.id}`, { credentials: "include" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { rental?: VastRentalView } | null) => {
          if (d?.rental) {
            setQuote(d.rental);
            onRentalUpdated?.(d.rental);
          }
        })
        .catch(() => null);
    }, 6_000);
    return () => clearInterval(id);
  }, [quote, onRentalUpdated]);

  const estimate = useMemo(() => {
    if (!activeOffer) return null;
    const isVultrOffer = activeOffer.provider === "vultr";
    const computeUsd = activeOffer.hourlyPriceUsd * durationHours;
    const storageUsd = isVultrOffer ? 0 : diskGb * 0.15 * (durationHours / 730);
    const subtotalUsd = Math.max(0.05, computeUsd + storageUsd);
    const baseBps =
      config?.standing?.baseFeeBps ??
      auth.tokenStanding?.tier.deskFeeBps ??
      100;
    const effectiveBps = Math.max(
      0,
      baseBps - (paymentAsset === "SPL" && liveToken.isLaunched ? 15 : 0),
    );
    const totalUsd = subtotalUsd * (1 + effectiveBps / 10_000);
    const assetMeta = config?.paymentAssets.find(
      (a) => a.asset === paymentAsset,
    );
    const spot =
      assetMeta?.spotUsd ?? (paymentAsset === "USDC" ? 1.0 : null);
    const tokenAmount = spot && spot > 0 ? totalUsd / spot : null;
    return {
      totalUsd,
      effectiveBps,
      tokenAmount,
      symbol:
        assetMeta?.symbol ??
        (paymentAsset === "SPL"
          ? liveToken.ticker || "SPL"
          : paymentAsset === "NVDA"
            ? "NVDAx"
            : paymentAsset),
    };
  }, [
    activeOffer,
    durationHours,
    diskGb,
    paymentAsset,
    config,
    auth.tokenStanding,
    liveToken.isLaunched,
    liveToken.ticker,
  ]);

  if (!activeOffer) return null;

  const copyHelper = (key: string, val: string) => {
    void navigator.clipboard.writeText(val);
    setCopiedText(key);
    setTimeout(() => setCopiedText(null), 1800);
  };

  const downloadPemBlob = (pem: string) => {
    const blob = new Blob([pem], { type: "application/x-pem-file" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "veyoph-vast-ed25519.pem";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleGenerateKeyInChat = async () => {
    setErrorMsg(null);
    setGeneratingKey(true);
    try {
      const kp = await generateEd25519SshKeypairInBrowser("veyoph-broker-chat");
      setSshPublicKey(kp.publicKeyOpenSsh);
      setGeneratedPrivatePem(kp.privateKeyPem);
      downloadPemBlob(kp.privateKeyPem);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "WebCrypto Ed25519 not supported in this browser; paste an ssh-ed25519 public key.",
      );
      setShowKeyInput(true);
    } finally {
      setGeneratingKey(false);
    }
  };

  const handleLockQuoteInChat = async () => {
    if (!auth.authenticated || !auth.csrfToken) {
      setErrorMsg("Sign in with your Solana wallet first (gasless SIWS).");
      return;
    }

    let pubKeyToUse = sshPublicKey.trim();
    if (!pubKeyToUse) {
      try {
        setGeneratingKey(true);
        const kp = await generateEd25519SshKeypairInBrowser("veyoph-broker-chat");
        pubKeyToUse = kp.publicKeyOpenSsh;
        setSshPublicKey(kp.publicKeyOpenSsh);
        setGeneratedPrivatePem(kp.privateKeyPem);
        downloadPemBlob(kp.privateKeyPem);
      } catch {
        setShowKeyInput(true);
        setErrorMsg("Paste your ssh-ed25519 public key to lock quote.");
        setGeneratingKey(false);
        return;
      } finally {
        setGeneratingKey(false);
      }
    }

    setErrorMsg(null);
    setLockingQuote(true);
    try {
      const res = await fetch("/api/rentals", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-veyoph-csrf": auth.csrfToken,
        },
        credentials: "include",
        body: JSON.stringify({
          offerId: activeOffer.offerId,
          vastAskId: activeOffer.providerOfferId,
          dockerImage,
          runtype,
          diskGb,
          durationHours,
          paymentAsset,
          sshPublicKey: pubKeyToUse,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(
          json?.error?.message || "Failed to lock Solana crypto quote.",
        );
        return;
      }
      const created = json.rental as VastRentalView;
      setQuote(created);
      onRentalUpdated?.(created);
    } catch {
      setErrorMsg("Network error while locking quote.");
    } finally {
      setLockingQuote(false);
    }
  };

  const submitConfirmedTx = async (rentalId: string, txHash: string) => {
    if (!auth.csrfToken) return;
    const res = await fetch(`/api/rentals/${rentalId}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-veyoph-csrf": auth.csrfToken,
      },
      credentials: "include",
      body: JSON.stringify({ action: "confirm_payment", txHash }),
    });
    const json = await res.json();
    if (!res.ok) {
      throw new Error(
        json?.error?.message || "Unable to verify Solana Mainnet payment.",
      );
    }
    const updated = json.rental as VastRentalView;
    setQuote(updated);
    onRentalUpdated?.(updated);
  };

  const handlePayInChat = async () => {
    if (!quote) return;
    setErrorMsg(null);
    setPaying(true);
    try {
      const txSignature = await wallet.sendSolanaPayment({
        asset: quote.paymentAsset as PaidVastPaymentAsset,
        recipient: quote.treasuryWallet,
        amountAtomic: BigInt(quote.paymentAmountRaw),
        tokenMint: quote.paymentTokenAddress || null,
        decimals: quote.paymentDecimals,
      });
      setManualTxHash(txSignature);
      await submitConfirmedTx(quote.id, txSignature);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Solana wallet payment cancelled or failed.",
      );
    } finally {
      setPaying(false);
    }
  };

  const handleDestroyInChat = async () => {
    if (!quote || !auth.csrfToken) return;
    setDestroying(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/rentals/${quote.id}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-veyoph-csrf": auth.csrfToken,
        },
        credentials: "include",
        body: JSON.stringify({ action: "destroy" }),
      });
      const json = await res.json();
      if (res.ok && json.rental) {
        setQuote(json.rental as VastRentalView);
        onRentalUpdated?.(json.rental as VastRentalView);
      } else {
        setErrorMsg(json?.error?.message || "Unable to terminate instance.");
      }
    } finally {
      setDestroying(false);
    }
  };

  const isPaidState =
    quote &&
    (quote.status === "provisioning" ||
      quote.status === "running" ||
      quote.status === "payment_verified" ||
      quote.status === "failed_credit_owed" ||
      quote.status === "terminated");

  return (
    <div className="mt-4 rounded-[2px] border border-[#16834B] bg-[#07110B] p-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#146B45]/60 pb-2.5">
        <div className="flex items-center gap-2 font-mono text-[11px] font-semibold tracking-wider text-[#51B67C]">
          <Coins className="h-3.5 w-3.5" />
          In-Chat {activeOffer.provider === "vultr" ? "Vultr Cloud GPU" : "Vast.ai"} Crypto Checkout · Solana Mainnet
        </div>
        <span className="font-mono text-[10px] uppercase text-[#8F9D93]">
          Zero Fiat · Zero KYC · Direct SSH
        </span>
      </div>

      {/* Host Selector Pills */}
      {!isPaidState && offers.length > 1 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {offers.map((o) => {
            const active = o.offerId === activeOffer.offerId;
            return (
              <button
                key={o.offerId}
                type="button"
                onClick={() => {
                  setInternalOfferId(o.offerId);
                  onSelectOfferId?.(o.offerId);
                }}
                className={`rounded-[2px] border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                  active
                    ? "border-[#51B67C] bg-[#0C442C] text-[#E5E9E4]"
                    : "border-[#26382D] bg-[#060907] text-[#8F9D93] hover:text-[#E5E9E4]"
                }`}
              >
                {o.gpuCount}x {o.gpuModel} · ${o.hourlyPriceUsd.toFixed(2)}/h (
                {o.region})
              </button>
            );
          })}
        </div>
      )}

      {/* Paid / Provisioned / Running In-Chat Terminal State */}
      {isPaidState && quote ? (
        <div className="mt-3 space-y-3 font-mono text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-2">
            <div className="flex items-center gap-2 text-[#51B67C]">
              {quote.status === "provisioning" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              <span className="uppercase">
                {quote.rentalCode} · {quote.vastActualStatus || quote.status}
              </span>
            </div>
            {quote.vastInstanceId && (
              <span className="text-[11px] text-[#8F9D93]">
                Node #{quote.vastInstanceId}
              </span>
            )}
          </div>

          {quote.sshCommand ? (
            <div className="rounded-[2px] border border-[#16834B] bg-[#060907] p-3">
              <div className="flex items-center justify-between gap-2 text-[10px] uppercase text-[#51B67C]">
                <span>SSH Access Ready</span>
                <button
                  type="button"
                  onClick={() =>
                    copyHelper(
                      "ssh",
                      generatedPrivatePem
                        ? `ssh -i veyoph-vast-ed25519.pem root@${quote.sshHost} -p ${quote.sshPort}`
                        : quote.sshCommand!,
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-[2px] border border-[#16834B] bg-[#0C442C] px-2 py-0.5 text-[10px] text-[#E5E9E4]"
                >
                  {copiedText === "ssh" ? (
                    <Check className="h-3 w-3 text-[#51B67C]" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  {copiedText === "ssh" ? "Copied" : "Copy SSH"}
                </button>
              </div>
              <code className="mt-1.5 block overflow-x-auto text-xs text-[#E5E9E4]">
                {generatedPrivatePem
                  ? `ssh -i veyoph-vast-ed25519.pem root@${quote.sshHost} -p ${quote.sshPort}`
                  : quote.sshCommand}
              </code>
            </div>
          ) : (
            <div className="rounded-[2px] border border-[#26382D] bg-[#060907] p-3 text-[11px] text-[#8F9D93]">
              {quote.statusReason ||
                "Container image pulling on host. SSH host and port appear automatically."}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            {quote.explorerTxUrl ? (
              <a
                href={quote.explorerTxUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] text-[#51B67C] hover:underline"
              >
                Solscan Receipt
                <ArrowUpRight className="h-3 w-3" />
              </a>
            ) : (
              <span />
            )}

            {quote.status !== "terminated" && (
              <button
                type="button"
                onClick={() => void handleDestroyInChat()}
                disabled={destroying}
                className="inline-flex items-center gap-1 rounded-[2px] border border-[#CB6363]/70 bg-[#1A0D0D] px-2.5 py-1 text-[11px] uppercase text-[#E5A4A4] hover:border-[#CB6363]"
              >
                <Trash2 className="h-3 w-3" />
                {destroying ? "Stopping..." : "Destroy Node"}
              </button>
            )}
          </div>
        </div>
      ) : !quote ? (
        /* Step 1 Inline in Chat: Configure + Lock Quote */
        <div className="mt-3 space-y-3">
          <div className="grid gap-2.5 sm:grid-cols-12">
            <div className="sm:col-span-6">
              <label className="block font-mono text-[10px] uppercase text-[#8F9D93]">
                Docker Template
              </label>
              <select
                value={dockerImage}
                onChange={(e) => setDockerImage(e.target.value)}
                className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1.5 font-mono text-xs text-[#E5E9E4]"
              >
                {(config?.imagePresets ?? []).map((p) => (
                  <option key={p.id} value={p.image}>
                    {p.label}
                  </option>
                ))}
                {(!config?.imagePresets ||
                  config.imagePresets.length === 0) && (
                  <option value="pytorch/pytorch:2.5.1-cuda12.4-cudnn9-devel">
                    PyTorch 2.5 · CUDA 12.4 Devel
                  </option>
                )}
              </select>
            </div>

            <div className="sm:col-span-3">
              <label className="block font-mono text-[10px] uppercase text-[#8F9D93]">
                Mode
              </label>
              <select
                value={runtype}
                onChange={(e) => setRuntype(e.target.value as VastRuntype)}
                className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-2 py-1.5 font-mono text-xs text-[#E5E9E4]"
              >
                <option value="ssh_direct">Direct SSH</option>
                <option value="jupyter_direct">SSH + Jupyter</option>
              </select>
            </div>

            <div className="sm:col-span-3">
              <label className="block font-mono text-[10px] uppercase text-[#8F9D93]">
                NVMe Disk (GB)
              </label>
              <input
                type="number"
                min={20}
                max={500}
                step={10}
                value={diskGb}
                onChange={(e) =>
                  setDiskGb(
                    Math.max(20, Math.min(500, Number(e.target.value) || 80)),
                  )
                }
                className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1.5 font-mono text-xs text-[#E5E9E4]"
              />
            </div>
          </div>

          {/* Hours + Asset Row */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1">
              <span className="mr-1 font-mono text-[10px] uppercase text-[#8F9D93]">
                Lease:
              </span>
              {QUICK_HOURS.map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setDurationHours(h)}
                  className={`rounded-[2px] border px-2 py-1 font-mono text-[11px] ${
                    durationHours === h
                      ? "border-[#51B67C] bg-[#0C442C] text-[#E5E9E4]"
                      : "border-[#26382D] bg-[#060907] text-[#8F9D93]"
                  }`}
                >
                  {h}h
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {visibleAssets.map((a) => {
                const selected = paymentAsset === a;
                const label =
                  a === "SPL"
                    ? `${liveToken.ticker} (-0.15%)`
                    : a === "NVDA"
                      ? "NVDAx"
                      : a;
                return (
                  <button
                    key={a}
                    type="button"
                    onClick={() => setPaymentAsset(a)}
                    className={`rounded-[2px] border px-2.5 py-1 font-mono text-[11px] font-semibold ${
                      selected
                        ? "border-[#51B67C] bg-[#16834B] text-[#060907]"
                        : "border-[#26382D] bg-[#060907] text-[#E5E9E4] hover:border-[#16834B]"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* SSH Key Controls */}
          <div className="rounded-[2px] border border-[#26382D] bg-[#060907] p-2.5 font-mono text-[11px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[#8F9D93]">
                {sshPublicKey
                  ? "SSH Public Key Ready (Ed25519 / OpenSSH)"
                  : "SSH Key: Auto-generates .pem in browser on Lock if blank"}
              </span>
              <div className="flex items-center gap-1.5">
                {generatedPrivatePem && (
                  <button
                    type="button"
                    onClick={() => downloadPemBlob(generatedPrivatePem)}
                    className="inline-flex items-center gap-1 rounded-[2px] border border-[#16834B] bg-[#0C442C] px-2 py-0.5 text-[10px] uppercase text-[#E5E9E4]"
                  >
                    <Download className="h-3 w-3" />
                    .pem
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleGenerateKeyInChat()}
                  disabled={generatingKey}
                  className="inline-flex items-center gap-1 rounded-[2px] border border-[#26382D] bg-[#0C120E] px-2 py-0.5 text-[10px] uppercase text-[#51B67C] hover:border-[#51B67C]"
                >
                  <KeyRound className="h-3 w-3" />
                  {generatingKey ? "Keygen..." : "Generate .pem"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowKeyInput((v) => !v)}
                  className="text-[10px] uppercase text-[#8F9D93] underline hover:text-[#E5E9E4]"
                >
                  {showKeyInput ? "Hide Key" : "Paste Own Key"}
                </button>
              </div>
            </div>

            {showKeyInput && (
              <input
                type="text"
                value={sshPublicKey}
                onChange={(e) => setSshPublicKey(e.target.value)}
                placeholder="ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI... user@host"
                className="mt-2 w-full rounded-[2px] border border-[#26382D] bg-[#0C120E] px-2.5 py-1.5 text-xs text-[#E5E9E4]"
              />
            )}
          </div>

          {/* Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[2px] border border-[#146B45] bg-[#060907] px-3.5 py-2.5 font-mono text-xs">
            <div>
              <div className="text-[10px] uppercase text-[#8F9D93]">
                {activeOffer.gpuCount}x {activeOffer.gpuModel} · Host #
                {activeOffer.providerOfferId} · {durationHours}h (
                {estimate ? formatBpsPercent(estimate.effectiveBps) : "1.00%"}{" "}
                fee)
              </div>
              {estimate && (
                <div className="mt-0.5 font-semibold text-[#E5E9E4] tabular-nums">
                  ${estimate.totalUsd.toFixed(2)} USD
                  {estimate.tokenAmount !== null && (
                    <span className="ml-2 text-[#51B67C]">
                      (~
                      {estimate.tokenAmount >= 100
                        ? estimate.tokenAmount.toLocaleString("en-US", {
                            maximumFractionDigits: 1,
                          })
                        : estimate.tokenAmount.toFixed(5)}{" "}
                      {estimate.symbol})
                    </span>
                  )}
                </div>
              )}
            </div>

            {!auth.authenticated ? (
              !wallet.isConnected ? (
                <button
                  type="button"
                  onClick={wallet.openConnectModal}
                  className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#51B67C] bg-[#16834B] px-3.5 py-2 text-xs font-semibold uppercase text-[#060907] hover:bg-[#51B67C]"
                >
                  <Wallet className="h-3.5 w-3.5" />
                  Connect Solana Wallet
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void auth.signIn()}
                  disabled={auth.isSigningIn}
                  className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#51B67C] bg-[#16834B] px-3.5 py-2 text-xs font-semibold uppercase text-[#060907] hover:bg-[#51B67C]"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  {auth.isSigningIn ? "Signing..." : "Sign In (Gasless SIWS)"}
                </button>
              )
            ) : (
              <button
                type="button"
                onClick={() => void handleLockQuoteInChat()}
                disabled={lockingQuote}
                className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#51B67C] bg-[#16834B] px-4 py-2 text-xs font-semibold uppercase text-[#060907] hover:bg-[#51B67C] disabled:opacity-60"
              >
                {lockingQuote ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Locking...
                  </>
                ) : (
                  <>
                    <Lock className="h-3.5 w-3.5" />
                    Rent in Chat with Crypto
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      ) : (
        /* Step 2 Inline in Chat: Locked Quote -> Pay in Solana Wallet */
        <div className="mt-3 space-y-3 font-mono text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[#16834B] bg-[#060907] p-3">
            <div>
              <div className="text-[10px] uppercase text-[#51B67C]">
                Quote {quote.rentalCode} Locked · Pay on Solana Mainnet
              </div>
              <div className="mt-0.5 text-sm font-semibold text-[#E5E9E4] tabular-nums">
                {quote.paymentAmountFormatted} {quote.paymentSymbol}{" "}
                <span className="text-xs font-normal text-[#8F9D93]">
                  (${quote.totalUsd.toFixed(2)} USD · to{" "}
                  {quote.treasuryWallet.slice(0, 6)}...
                  {quote.treasuryWallet.slice(-4)})
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setQuote(null)}
              className="inline-flex items-center gap-1 text-[11px] text-[#8F9D93] hover:text-[#E5E9E4]"
            >
              <RefreshCw className="h-3 w-3" />
              Edit
            </button>
          </div>

          {quote.provisioningPoolReady ? (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] text-[#8F9D93]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#51B67C]" />
                  Boots container &amp; injects SSH key right inside this chat.
                </span>
                <button
                  type="button"
                  onClick={() => void handlePayInChat()}
                  disabled={paying}
                  className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#51B67C] bg-[#16834B] px-4 py-2 text-xs font-semibold uppercase text-[#060907] hover:bg-[#51B67C] disabled:opacity-60"
                >
                  {paying ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Confirming &amp; Booting...
                    </>
                  ) : (
                    <>
                      <Wallet className="h-3.5 w-3.5" />
                      Pay {quote.paymentAmountFormatted} {quote.paymentSymbol} &amp;
                      Boot
                    </>
                  )}
                </button>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => setShowManualTx((v) => !v)}
                  className="text-[10px] text-[#8F9D93] underline hover:text-[#E5E9E4]"
                >
                  {showManualTx
                    ? "Hide manual signature input"
                    : "Or verify an existing Solana signature"}
                </button>
                {showManualTx && (
                  <div className="mt-1.5 flex gap-2">
                    <input
                      type="text"
                      value={manualTxHash}
                      onChange={(e) => setManualTxHash(e.target.value)}
                      placeholder="Base58 Solana transaction signature..."
                      className="flex-1 rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1 text-xs text-[#E5E9E4]"
                    />
                    <button
                      type="button"
                      disabled={
                        paying || !isValidSolanaTxSignature(manualTxHash.trim())
                      }
                      onClick={async () => {
                        setPaying(true);
                        setErrorMsg(null);
                        try {
                          await submitConfirmedTx(
                            quote.id,
                            manualTxHash.trim(),
                          );
                        } catch (err) {
                          setErrorMsg(
                            err instanceof Error
                              ? err.message
                              : "Verification failed.",
                          );
                        } finally {
                          setPaying(false);
                        }
                      }}
                      className="rounded-[2px] border border-[#16834B] bg-[#0C442C] px-3 py-1 text-[11px] uppercase text-[#E5E9E4]"
                    >
                      Verify
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-[2px] border border-[#CB9A4B]/50 bg-[#171209] p-3 text-[11px] text-[#E5C07B]">
              <div className="font-semibold uppercase">
                Fund-Protection Guard · Pool Key Pending
              </div>
              <p className="mt-1 text-[#C7BDA8]">
                Quote {quote.rentalCode} ({quote.paymentAmountFormatted}{" "}
                {quote.paymentSymbol}) and your SSH key are locked. Wallet debit
                unlocks automatically as soon as{" "}
                {quote.provider === "vultr" ? "VULTR_API_KEY" : "VAST_API_KEY"}{" "}
                is active, or run direct CLI now:
              </p>
              <div className="mt-2 flex items-center justify-between gap-2 rounded-[2px] bg-[#060907] p-2">
                <code className="overflow-x-auto text-[10px] text-[#E5E9E4]">
                  {quote.directCliFallback}
                </code>
                <button
                  type="button"
                  onClick={() => copyHelper("cli", quote.directCliFallback)}
                  className="shrink-0 rounded-[2px] border border-[#16834B] bg-[#0C442C] px-2 py-0.5 text-[10px] uppercase text-[#E5E9E4]"
                >
                  {copiedText === "cli" ? "Copied" : "Copy CLI"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {errorMsg && (
        <div className="mt-2.5 flex items-center gap-1.5 rounded-[2px] border border-[#CB6363] bg-[#1A0D0D] px-3 py-2 font-mono text-[11px] text-[#E5A4A4]">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#CB6363]" />
          <span>{errorMsg}</span>
        </div>
      )}
    </div>
  );
}
