"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Loader2,
  Lock,
  Plus,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  useAuthSession,
  useSolanaWallet,
} from "@/components/providers/app-providers";
import type { PaidVastPaymentAsset } from "@/lib/db/repository";
import type {
  VastRentalExtensionQuoteView,
  VastRentalView,
} from "@/lib/rentals/service";
import { isValidSolanaTxSignature } from "@/lib/solana";
import { resolveLiveTokenConfig } from "@/lib/token";
import { formatBpsPercent } from "@/lib/token-utility";

const PRESET_HOURS = [1, 2, 6, 12, 24, 72] as const;

function formatRemainingWindow(leaseExpiresAt: string | null): string {
  if (!leaseExpiresAt) return "Active";
  const diffMs = Date.parse(leaseExpiresAt) - Date.now();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return "Expiring";
  const totalMins = Math.max(1, Math.floor(diffMs / 60_000));
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return hrs > 0 ? `${hrs}h ${mins}m remaining` : `${mins}m remaining`;
}

function formatUtcStamp(iso: string | null): string {
  if (!iso) return "Pending";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

export interface ExtendRentalModalProps {
  rental: VastRentalView | null;
  onClose: () => void;
  onExtended: (updatedRental: VastRentalView) => void;
}

export function ExtendRentalModal({
  rental,
  onClose,
  onExtended,
}: ExtendRentalModalProps) {
  const liveToken = resolveLiveTokenConfig();
  const auth = useAuthSession();
  const wallet = useSolanaWallet();

  const paymentOptions = useMemo(() => {
    const base: Array<{
      asset: PaidVastPaymentAsset;
      symbol: string;
      tag: string;
      highlight?: boolean;
    }> = [
      {
        asset: "USDC",
        symbol: "USDC",
        tag: "SPL Stablecoin",
      },
      {
        asset: "SOL",
        symbol: "SOL",
        tag: "Native Solana",
      },
      {
        asset: "NVDA",
        symbol: "NVDAx",
        tag: "Tokenized stock",
      },
    ];
    if (liveToken.isLaunched && liveToken.ticker) {
      base.unshift({
        asset: "SPL",
        symbol: liveToken.ticker,
        tag: "-0.15% extra rebate",
        highlight: true,
      });
    }
    return base;
  }, [liveToken.isLaunched, liveToken.ticker]);

  const [addedHours, setAddedHours] = useState<number>(2);
  const [paymentAsset, setPaymentAsset] =
    useState<PaidVastPaymentAsset>("USDC");
  const [quote, setQuote] = useState<VastRentalExtensionQuoteView | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [paying, setPaying] = useState(false);
  const [stageLabel, setStageLabel] = useState("Signing Solana Extension...");
  const [manualTxHash, setManualTxHash] = useState("");
  const [showManualTx, setShowManualTx] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [appliedResult, setAppliedResult] = useState<{
    extension: VastRentalExtensionQuoteView;
    rental: VastRentalView;
  } | null>(null);

  useEffect(() => {
    if (!rental) return;
    const defaultAsset: PaidVastPaymentAsset =
      rental.paymentAsset === "USDC" ||
      rental.paymentAsset === "SOL" ||
      rental.paymentAsset === "NVDA" ||
      (rental.paymentAsset === "SPL" && liveToken.isLaunched)
        ? rental.paymentAsset
        : liveToken.isLaunched
          ? "SPL"
          : "USDC";
    setPaymentAsset(defaultAsset);
    setAddedHours(2);
    setQuote(null);
    setErrorMsg(null);
    setManualTxHash("");
    setShowManualTx(false);
    setAppliedResult(null);
  }, [rental, liveToken.isLaunched]);

  useEffect(() => {
    if (!rental || !auth.csrfToken || appliedResult) return;

    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        setQuoting(true);
        setErrorMsg(null);
        try {
          const res = await fetch(`/api/rentals/${rental.id}/extend`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-veyoph-csrf": auth.csrfToken!,
            },
            credentials: "include",
            body: JSON.stringify({
              action: "quote",
              addedHours,
              paymentAsset,
            }),
          });
          const json = await res.json();
          if (cancelled) return;
          if (!res.ok) {
            setQuote(null);
            setErrorMsg(
              json?.error?.message || "Unable to quote GPU lease extension.",
            );
            return;
          }
          setQuote(json.quote as VastRentalExtensionQuoteView);
        } catch {
          if (!cancelled) {
            setErrorMsg("Network error while quoting lease extension.");
          }
        } finally {
          if (!cancelled) {
            setQuoting(false);
          }
        }
      })();
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [rental, addedHours, paymentAsset, auth.csrfToken, appliedResult]);

  if (!rental) return null;

  const maxAddableHours = Math.min(168, Math.max(1, 720 - rental.durationHours));

  const confirmExtensionTxWithBackend = async (
    extensionId: string,
    txHash: string,
  ) => {
    if (!auth.csrfToken) {
      throw new Error("Active Solana SIWS session required.");
    }
    const res = await fetch(`/api/rentals/${rental.id}/extend`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-veyoph-csrf": auth.csrfToken,
      },
      credentials: "include",
      body: JSON.stringify({
        action: "confirm_payment",
        extensionId,
        txHash,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      throw new Error(
        json?.error?.message ||
          "Unable to verify extension payment on Solana Mainnet.",
      );
    }
    const result = json as {
      extension: VastRentalExtensionQuoteView;
      rental: VastRentalView;
    };
    setAppliedResult(result);
    onExtended(result.rental);
  };

  const handleSignAndExtend = async () => {
    if (!quote) return;
    setErrorMsg(null);
    setPaying(true);
    setStageLabel("Signing Solana Extension...");

    try {
      const txSignature = await wallet.sendSolanaPayment({
        asset: quote.paymentAsset as PaidVastPaymentAsset,
        recipient: quote.treasuryWallet,
        amountAtomic: BigInt(quote.paymentAmountRaw),
        tokenMint: quote.paymentTokenAddress || null,
        decimals: quote.paymentDecimals,
      });

      setManualTxHash(txSignature);
      setStageLabel("Verifying on Solana & Extending Lease...");
      await confirmExtensionTxWithBackend(quote.id, txSignature);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Solana wallet transaction was cancelled or failed.",
      );
    } finally {
      setPaying(false);
    }
  };

  const handleManualVerify = async () => {
    if (!quote || !manualTxHash.trim()) return;
    setErrorMsg(null);
    setPaying(true);
    setStageLabel("Verifying Solana Signature...");
    try {
      await confirmExtensionTxWithBackend(quote.id, manualTxHash.trim());
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Unable to verify Solana transaction signature.",
      );
    } finally {
      setPaying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Extend Live GPU Lease"
    >
      <div className="relative max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-[2px] border border-[#16834B] bg-[#080E0B] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-[#1E3326] pb-4">
          <div>
            <div className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#51B67C]">
              <Clock className="h-3.5 w-3.5" />
              Zero-Downtime Lease Top-Up · Solana Mainnet
            </div>
            <h2 className="mt-1 font-display text-xl font-semibold text-[#E5E9E4]">
              Extend {rental.gpuCount}x {rental.gpuModel} ({rental.rentalCode})
            </h2>
            <p className="mt-1 font-mono text-xs text-[#8F9D93]">
              {rental.providerLabel}
              {rental.vastInstanceId ? ` #${rental.vastInstanceId}` : ""} ·{" "}
              {formatRemainingWindow(rental.leaseExpiresAt)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-1.5 text-[#8F9D93] hover:border-[#51B67C] hover:text-[#E5E9E4]"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {appliedResult ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-[2px] border border-[#16834B] bg-[#0B1E14] p-4">
              <div className="flex items-center gap-2 font-display text-base font-semibold text-[#51B67C]">
                <CheckCircle2 className="h-5 w-5" />
                Lease Extended by +{appliedResult.extension.addedHours}h Without Reboot
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#C5CEC8]">
                Your running SSH container, loaded VRAM weights, and{" "}
                {appliedResult.rental.diskGb} GB disk stayed live. Total lease
                window is now{" "}
                <strong className="text-[#E5E9E4]">
                  {appliedResult.rental.durationHours}h
                </strong>{" "}
                ending{" "}
                <strong className="text-[#51B67C]">
                  {formatUtcStamp(appliedResult.rental.leaseExpiresAt)}
                </strong>
                .
              </p>
              {appliedResult.extension.explorerTxUrl && (
                <a
                  href={appliedResult.extension.explorerTxUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 inline-flex items-center gap-1 font-mono text-xs text-[#51B67C] hover:underline"
                >
                  View Solscan Receipt (
                  {appliedResult.extension.txHash?.slice(0, 10)}...)
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-[2px] border border-[#16834B] bg-[#51B67C] px-5 py-2 font-mono text-xs font-semibold uppercase tracking-wider text-[#060907] hover:bg-[#66CE90]"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-5">
            <div className="rounded-[2px] border border-[#1D3B2A] bg-[#0B1510] px-3.5 py-2.5 text-xs leading-relaxed text-[#B6C5BC]">
              <ShieldCheck className="mr-1.5 inline h-3.5 w-3.5 text-[#51B67C]" />
              {rental.isFreeTrial ? (
                <>
                  <strong className="text-[#E5E9E4]">
                    Upgrade Free Trial in place:
                  </strong>{" "}
                  convert this live trial box into a paid Solana lease with zero
                  reboot. Your SSH port, loaded models, and disk remain intact.
                </>
              ) : (
                <>
                  <strong className="text-[#E5E9E4]">
                    Zero container restart:
                  </strong>{" "}
                  extending pushes out the automated expiry clock while keeping
                  your live SSH session, loaded VRAM weights, and NVMe disk
                  running.
                </>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between font-mono text-xs">
                <span className="uppercase tracking-wider text-[#8F9D93]">
                  01 · Add Hours
                </span>
                <span className="text-[#65736A]">
                  Rate: ${rental.hourlyPriceUsd.toFixed(2)}/hr · Max +{maxAddableHours}h
                </span>
              </div>
              <div className="mt-2 grid grid-cols-6 gap-2">
                {PRESET_HOURS.map((hrs) => {
                  const disabled = hrs > maxAddableHours;
                  const active = addedHours === hrs;
                  return (
                    <button
                      key={hrs}
                      type="button"
                      disabled={disabled || paying}
                      onClick={() => setAddedHours(hrs)}
                      className={`rounded-[2px] border py-2 font-mono text-xs font-semibold transition ${
                        active
                          ? "border-[#51B67C] bg-[#133824] text-[#51B67C]"
                          : "border-[#26382D] bg-[#0C120E] text-[#E5E9E4] hover:border-[#51B67C]/60"
                      } disabled:cursor-not-allowed disabled:opacity-40`}
                    >
                      +{hrs}h
                    </button>
                  );
                })}
              </div>
              <div className="mt-2 flex items-center gap-2 font-mono text-xs">
                <label htmlFor="custom-extend-hours" className="text-[#8F9D93]">
                  Custom hours:
                </label>
                <input
                  id="custom-extend-hours"
                  type="number"
                  min={1}
                  max={maxAddableHours}
                  value={addedHours}
                  disabled={paying}
                  onChange={(e) => {
                    const v = Math.max(
                      1,
                      Math.min(maxAddableHours, Number(e.target.value) || 1),
                    );
                    setAddedHours(v);
                  }}
                  className="w-24 rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1 text-xs text-[#E5E9E4] focus:border-[#51B67C] focus:outline-none"
                />
                <span className="text-[#65736A]">
                  ({rental.durationHours}h current &rarr;{" "}
                  {rental.durationHours + addedHours}h total)
                </span>
              </div>
            </div>

            <div>
              <div className="font-mono text-xs uppercase tracking-wider text-[#8F9D93]">
                02 · Settlement Asset (Solana Mainnet)
              </div>
              <div
                className={`mt-2 grid grid-cols-2 gap-2 ${
                  paymentOptions.length === 4 ? "sm:grid-cols-4" : "sm:grid-cols-3"
                }`}
              >
                {paymentOptions.map((opt) => {
                  const active = paymentAsset === opt.asset;
                  return (
                    <button
                      key={opt.asset}
                      type="button"
                      disabled={paying}
                      onClick={() => setPaymentAsset(opt.asset)}
                      className={`rounded-[2px] border px-3 py-2 text-left transition ${
                        active
                          ? "border-[#51B67C] bg-[#123322]"
                          : "border-[#26382D] bg-[#0C120E] hover:border-[#51B67C]/60"
                      }`}
                    >
                      <div className="font-mono text-xs font-semibold text-[#E5E9E4]">
                        {opt.symbol}
                      </div>
                      <div
                        className={`mt-0.5 font-mono text-[10px] ${
                          opt.highlight ? "text-[#51B67C]" : "text-[#8F9D93]"
                        }`}
                      >
                        {opt.tag}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-[2px] border border-[#26382D] bg-[#060907] p-4 font-mono text-xs">
              {quoting ? (
                <div className="flex items-center gap-2 text-[#8F9D93]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#51B67C]" />
                  Calculating live Solana extension quote...
                </div>
              ) : quote ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[#8F9D93]">
                    <span>Current Expiry</span>
                    <span className="text-[#E5E9E4]">
                      {formatUtcStamp(quote.currentLeaseExpiresAt)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[#8F9D93]">
                    <span>New Expiry (+{quote.addedHours}h)</span>
                    <span className="font-semibold text-[#51B67C]">
                      {formatUtcStamp(quote.projectedLeaseExpiresAt)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[#8F9D93]">
                    <span>
                      Platform Fee ({quote.holderTier} tier
                      {quote.paymentAsset === "SPL" ? " · -0.15% rebate" : ""})
                    </span>
                    <span className="text-[#E5E9E4]">
                      {formatBpsPercent(quote.platformFeeBps)} ($
                      {quote.platformFeeUsd.toFixed(2)})
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-[#1D2D23] pt-2 text-sm">
                    <span className="font-semibold text-[#E5E9E4]">
                      Extension Total
                    </span>
                    <span className="font-semibold text-[#51B67C]">
                      {quote.paymentAmountFormatted} {quote.paymentSymbol} ($
                      {quote.totalUsd.toFixed(2)})
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-1 text-[11px] text-[#65736A]">
                    <span className="inline-flex items-center gap-1">
                      <Lock className="h-3 w-3 text-[#51B67C]" />
                      Veyoph Compute Escrow · Solana
                    </span>
                    <span>Code: {quote.extensionCode}</span>
                  </div>
                </div>
              ) : (
                <div className="text-[#8F9D93]">
                  Select hours and asset to generate a quote.
                </div>
              )}
            </div>

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-[2px] border border-[#CB6363]/70 bg-[#1B0D0D] p-3 font-mono text-xs text-[#F2B8B8]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#CB6363]" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setShowManualTx((v) => !v)}
                className="font-mono text-[11px] text-[#8F9D93] hover:text-[#51B67C] hover:underline"
              >
                {showManualTx
                  ? "Hide manual signature input"
                  : "Already sent tx? Verify Solscan signature manually"}
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={paying}
                  className="rounded-[2px] border border-[#26382D] bg-[#0C120E] px-4 py-2 font-mono text-xs text-[#8F9D93] hover:text-[#E5E9E4]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!quote || quoting || paying}
                  onClick={() => void handleSignAndExtend()}
                  className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#16834B] bg-[#51B67C] px-4 py-2 font-mono text-xs font-semibold uppercase tracking-wider text-[#060907] hover:bg-[#66CE90] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {paying ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      {stageLabel}
                    </>
                  ) : (
                    <>
                      <Plus className="h-3.5 w-3.5" />
                      Sign &amp; Extend +{addedHours}h
                    </>
                  )}
                </button>
              </div>
            </div>

            {showManualTx && quote && (
              <div className="flex items-center gap-2 border-t border-[#1D2D23] pt-3">
                <input
                  type="text"
                  placeholder="Base58 Solana transaction signature..."
                  value={manualTxHash}
                  onChange={(e) => setManualTxHash(e.target.value)}
                  className="flex-1 rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-1.5 font-mono text-xs text-[#E5E9E4] focus:border-[#51B67C] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={
                    paying || !isValidSolanaTxSignature(manualTxHash.trim())
                  }
                  onClick={() => void handleManualVerify()}
                  className="rounded-[2px] border border-[#16834B] bg-[#0C442C] px-3 py-1.5 font-mono text-xs text-[#E5E9E4] hover:bg-[#16834B] hover:text-[#060907] disabled:opacity-50"
                >
                  Verify Tx
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
