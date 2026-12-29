"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  Loader2,
  ShieldAlert,
  X,
} from "lucide-react";
import {
  RECEIPT_LEAF_SLOTS,
  redactComputeReceiptLeaves,
  type VeyophComputeReceiptV1,
  type ReceiptLeafSlot,
  verifyComputeReceiptV1,
} from "@/lib/receipts/compute-receipt";

interface ReceiptInspectorModalProps {
  endpointUrl: string | null;
  titleLabel?: string;
  onClose: () => void;
}

export function ReceiptInspectorModal({
  endpointUrl,
  titleLabel,
  onClose,
}: ReceiptInspectorModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [discloseWallet, setDiscloseWallet] = useState(false);
  const [baseReceipt, setBaseReceipt] = useState<VeyophComputeReceiptV1 | null>(null);
  const [redactedSlots, setRedactedSlots] = useState<ReceiptLeafSlot[]>([]);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!endpointUrl) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    const sep = endpointUrl.includes("?") ? "&" : "?";
    const fullUrl = `${endpointUrl}${sep}discloseWallet=${discloseWallet ? "1" : "0"}`;

    void (async () => {
      try {
        const res = await fetch(fullUrl, { credentials: "include" });
        const json = await res.json();
        if (cancelled) return;
        if (!res.ok || !json?.receipt) {
          setError(json?.error?.message || "Failed to issue signed compute receipt.");
          setBaseReceipt(null);
          return;
        }
        setBaseReceipt(json.receipt as VeyophComputeReceiptV1);
      } catch {
        if (!cancelled) {
          setError("Network error while fetching signed compute receipt.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [endpointUrl, discloseWallet]);

  const activeReceipt = useMemo(() => {
    if (!baseReceipt) return null;
    if (redactedSlots.length === 0) return baseReceipt;
    return redactComputeReceiptLeaves(baseReceipt, redactedSlots);
  }, [baseReceipt, redactedSlots]);

  const verification = useMemo(() => {
    if (!activeReceipt) return null;
    return verifyComputeReceiptV1(activeReceipt);
  }, [activeReceipt]);

  if (!endpointUrl) return null;

  const toggleRedactSlot = (slot: ReceiptLeafSlot) => {
    setRedactedSlots((prev) =>
      prev.includes(slot) ? prev.filter((s) => s !== slot) : [...prev, slot]
    );
  };

  const handleCopyJson = () => {
    if (!activeReceipt) return;
    void navigator.clipboard.writeText(JSON.stringify(activeReceipt, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadJson = () => {
    if (!activeReceipt) return;
    const blob = new Blob([JSON.stringify(activeReceipt, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeReceipt.receiptCode.toLowerCase()}.veyoph-receipt.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Cryptographic Compute Receipt"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
    >
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-[2px] border border-[#16834B] bg-[#0C120E] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#26382D] bg-[#101B14] px-5 py-3.5">
          <div>
            <div className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-widest text-[#51B67C]">
              <FileCheck2 className="h-3.5 w-3.5" />
              PHASE 04 · CRYPTOGRAPHIC COMPUTE RECEIPT V1
            </div>
            <h3 className="mt-0.5 font-display text-lg font-semibold text-[#E5E9E4]">
              {titleLabel || activeReceipt?.receiptCode || "Signed Execution & Procurement Receipt"}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt modal"
            className="rounded-[2px] border border-[#26382D] p-1.5 text-[#8F9D93] hover:text-[#E5E9E4]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5">
          {loading ? (
            <div className="flex items-center justify-center py-12 font-mono text-xs text-[#8F9D93]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#51B67C]" />
              Signing 8-leaf SHA-256 Merkle receipt with Ed25519...
            </div>
          ) : error ? (
            <div className="rounded-[2px] border border-[#CB6363]/70 bg-[#170d0d] p-4 font-mono text-xs text-[#E5A4A4]">
              {error}
            </div>
          ) : activeReceipt && verification ? (
            <div className="space-y-4">
              {/* Verification Banner */}
              <div
                className={`flex flex-wrap items-center justify-between gap-3 rounded-[2px] border p-3.5 font-mono text-xs ${
                  verification.valid
                    ? "border-[#16834B] bg-[#08130D] text-[#E5E9E4]"
                    : "border-[#CB6363] bg-[#180d0d] text-[#E5A4A4]"
                }`}
              >
                <div className="flex items-center gap-2">
                  {verification.valid ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#51B67C]" />
                  ) : (
                    <ShieldAlert className="h-4 w-4 shrink-0 text-[#CB6363]" />
                  )}
                  <div>
                    <div className="font-semibold text-[#51B67C]">
                      {verification.valid
                        ? "Ed25519 Signature & 8-Leaf SHA-256 Merkle Root Verified in Browser"
                        : verification.errorMessage}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#8F9D93]">
                      Receipt {activeReceipt.receiptCode} · {verification.disclosedLeafCount}/8 leaves
                      disclosed
                      {verification.redactedLeafSlots.length > 0
                        ? ` (${verification.redactedLeafSlots.length} selectively redacted)`
                        : ""}
                    </div>
                  </div>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2 rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1.5 text-[11px] text-[#E5E9E4]">
                  <input
                    type="checkbox"
                    checked={discloseWallet}
                    onChange={(e) => setDiscloseWallet(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#16834B]"
                  />
                  Include Plaintext Wallet in Buyer Leaf
                </label>
              </div>

              {/* Root & Authority Metadata */}
              <div className="grid gap-3 rounded-[2px] border border-[#26382D] bg-[#060907] p-3.5 font-mono text-xs sm:grid-cols-2">
                <div>
                  <span className="text-[10px] uppercase text-[#65736A]">
                    8-Leaf SHA-256 Merkle Root
                  </span>
                  <div className="mt-0.5 break-all text-[#51B67C]">
                    {activeReceipt.merkleRootHex}
                  </div>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-[#65736A]">
                    Ed25519 Authority Key ({activeReceipt.signature.issuerKeyId})
                  </span>
                  <div className="mt-0.5 break-all text-[#E5E9E4]">
                    {activeReceipt.signature.issuerPublicKeyHex}
                  </div>
                </div>
              </div>

              {/* Selective Disclosure Leaf Controls */}
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-widest text-[#8F9D93]">
                    Selective Disclosure Leaves (Click Any Leaf to Redact Before Sharing)
                  </span>
                  {redactedSlots.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setRedactedSlots([])}
                      className="font-mono text-[11px] text-[#51B67C] hover:underline"
                    >
                      Restore All Leaves
                    </button>
                  )}
                </div>

                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {RECEIPT_LEAF_SLOTS.map((slot, idx) => {
                    const leaf = activeReceipt.leaves[idx]!;
                    const isRedacted = leaf.redacted;
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => toggleRedactSlot(slot)}
                        className={`flex items-start justify-between gap-2 rounded-[2px] border p-2.5 text-left font-mono text-xs transition-colors ${
                          isRedacted
                            ? "border-[#26382D] bg-[#060907] text-[#65736A]"
                            : "border-[#1c2e24] bg-[#0A110D] text-[#E5E9E4] hover:border-[#16834B]"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] uppercase text-[#51B67C]">
                              #{idx} {slot}
                            </span>
                            {isRedacted && (
                              <span className="rounded-[2px] border border-[#26382D] px-1.5 py-0.2 text-[9px] uppercase text-[#8F9D93]">
                                Hash-Only Redacted
                              </span>
                            )}
                          </div>
                          <div className="mt-1 truncate text-[11px] text-[#8F9D93]">
                            {isRedacted
                              ? `Leaf hash ${leaf.leafHashHex.slice(0, 18)}...`
                              : JSON.stringify(leaf.claim)}
                          </div>
                        </div>
                        {isRedacted ? (
                          <EyeOff className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#65736A]" />
                        ) : (
                          <Eye className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#51B67C]" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Actions */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#26382D] pt-4">
                <Link
                  href="/verify"
                  onClick={onClose}
                  className="inline-flex items-center gap-1 font-mono text-xs text-[#51B67C] hover:underline"
                >
                  Open Public /verify Inspector
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyJson}
                    className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#26382D] bg-[#060907] px-3.5 py-2 font-mono text-xs text-[#E5E9E4] hover:border-[#51B67C]"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-[#51B67C]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5 text-[#51B67C]" />
                    )}
                    {copied ? "Receipt JSON Copied" : "Copy Signed JSON"}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadJson}
                    className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#16834B] bg-[#16834B] px-4 py-2 font-mono text-xs font-semibold uppercase text-[#060907] hover:bg-[#51B67C]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download .json
                  </button>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
