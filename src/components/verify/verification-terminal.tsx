"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  FileCheck2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { AuthorityKeyDescriptor } from "@/lib/crypto/signing-authority";
import {
  RECEIPT_LEAF_SLOTS,
  redactComputeReceiptLeaves,
  type VeyophComputeReceiptV1,
  type ReceiptLeafSlot,
  verifyComputeReceiptV1,
} from "@/lib/receipts/compute-receipt";
import { SOLANA_MAINNET_CHAIN_ID } from "@/lib/solana";
import {
  generateZkBudgetSolvabilityProof,
  type ZkSolvabilityProofV1,
  verifyZkBudgetSolvabilityProof,
} from "@/lib/zk/solvability";

interface VerificationTerminalProps {
  initialSampleReceipt: VeyophComputeReceiptV1;
  receiptAuthority: AuthorityKeyDescriptor;
  initialSampleZkProof: ZkSolvabilityProofV1;
  liquidityAuthority: AuthorityKeyDescriptor;
  generatorHHex: string;
  generatorHCounter: number;
}

export function VerificationTerminal({
  initialSampleReceipt,
  receiptAuthority,
  initialSampleZkProof,
  liquidityAuthority,
  generatorHHex,
  generatorHCounter,
}: VerificationTerminalProps) {
  const [activeTab, setActiveTab] = useState<"receipts" | "zk">("receipts");

  /* Tab 1: Compute Receipt Verifier state */
  const [receiptText, setReceiptText] = useState<string>(() =>
    JSON.stringify(initialSampleReceipt, null, 2)
  );
  const [copiedReceipt, setCopiedReceipt] = useState(false);

  const parsedReceiptState = useMemo(() => {
    try {
      const obj = JSON.parse(receiptText) as VeyophComputeReceiptV1;
      const result = verifyComputeReceiptV1(obj, {
        expectedIssuerPublicKeyHex: receiptAuthority.publicKeyHex,
      });
      return { parsed: obj, result, parseError: null as string | null };
    } catch (err) {
      return {
        parsed: null,
        result: null,
        parseError: err instanceof Error ? err.message : "Malformed JSON input.",
      };
    }
  }, [receiptText, receiptAuthority.publicKeyHex]);

  const handleToggleReceiptLeafRedaction = (slot: ReceiptLeafSlot) => {
    if (!parsedReceiptState.parsed) return;
    const current = parsedReceiptState.parsed;
    const idx = RECEIPT_LEAF_SLOTS.indexOf(slot);
    if (idx < 0) return;

    const targetLeaf = current.leaves[idx];
    if (!targetLeaf) return;

    if (targetLeaf.redacted) {
      /* Restore from initialSampleReceipt if matching receiptCode, otherwise keep */
      if (current.receiptCode === initialSampleReceipt.receiptCode) {
        const restoredLeaves = current.leaves.map((l, i) =>
          i === idx ? initialSampleReceipt.leaves[i]! : l
        ) as VeyophComputeReceiptV1["leaves"];
        setReceiptText(
          JSON.stringify({ ...current, leaves: restoredLeaves }, null, 2)
        );
      }
      return;
    }

    const redacted = redactComputeReceiptLeaves(current, [slot]);
    setReceiptText(JSON.stringify(redacted, null, 2));
  };

  const handleSimulateReceiptTamper = () => {
    if (!parsedReceiptState.parsed) return;
    const clone = JSON.parse(
      JSON.stringify(parsedReceiptState.parsed)
    ) as VeyophComputeReceiptV1;
    if (clone.leaves[5]?.claim) {
      clone.leaves[5].claim.totalUsd = Number(
        (clone.leaves[5].claim.totalUsd + 100).toFixed(2)
      );
    } else if (clone.leaves[2]?.claim) {
      clone.leaves[2].claim.gpuCount += 4;
    } else {
      clone.merkleRootHex =
        "0x" + "f".repeat(64);
    }
    setReceiptText(JSON.stringify(clone, null, 2));
  };

  /* Tab 2: ZK Budget Solvability Prover + Verifier state */
  const [proverSecretCeilingUsd, setProverSecretCeilingUsd] = useState<string>("14500");
  const [proverPublicFloorUsd, setProverPublicFloorUsd] = useState<string>("6000");
  const [proverScope, setProverScope] = useState<string>("REQ-2026-DEMO");
  const [proverError, setProverError] = useState<string | null>(null);
  const [lastProveElapsedMs, setLastProveElapsedMs] = useState<number | null>(null);

  const [zkProofText, setZkProofText] = useState<string>(() =>
    JSON.stringify(initialSampleZkProof, null, 2)
  );
  const [copiedZk, setCopiedZk] = useState(false);

  const parsedZkState = useMemo(() => {
    try {
      const obj = JSON.parse(zkProofText) as ZkSolvabilityProofV1;
      const result = verifyZkBudgetSolvabilityProof(obj);
      return { parsed: obj, result, parseError: null as string | null };
    } catch (err) {
      return {
        parsed: null,
        result: null,
        parseError: err instanceof Error ? err.message : "Malformed JSON input.",
      };
    }
  }, [zkProofText]);

  const handleGenerateZkProofInBrowser = (e: React.FormEvent) => {
    e.preventDefault();
    setProverError(null);
    try {
      const ceiling = Number(proverSecretCeilingUsd);
      const floor = Number(proverPublicFloorUsd);
      const t0 = performance.now();
      const bundle = generateZkBudgetSolvabilityProof({
        maxBudgetUsd: ceiling,
        floorUsd: floor,
        scopeContext: proverScope,
        chainId: SOLANA_MAINNET_CHAIN_ID,
      });
      const elapsed = Math.round((performance.now() - t0) * 10) / 10;
      setLastProveElapsedMs(elapsed);
      setZkProofText(JSON.stringify(bundle.proof, null, 2));
    } catch (err) {
      setProverError(
        err instanceof Error ? err.message : "Failed to generate ZK solvability proof."
      );
    }
  };

  const handleSimulateZkTamper = () => {
    if (!parsedZkState.parsed) return;
    const clone = JSON.parse(
      JSON.stringify(parsedZkState.parsed)
    ) as ZkSolvabilityProofV1;
    clone.floorUsd = clone.floorUsd + 5000;
    clone.floorCents = clone.floorCents + 500_000;
    setZkProofText(JSON.stringify(clone, null, 2));
  };

  return (
    <div className="mt-10 space-y-6">
      {/* Mode Switcher */}
      <div className="flex flex-wrap gap-2 border-b border-[#26382D] pb-4 font-mono text-xs">
        <button
          type="button"
          onClick={() => setActiveTab("receipts")}
          className={`inline-flex items-center gap-2 rounded-[2px] border px-4 py-2.5 uppercase tracking-wider transition-colors ${
            activeTab === "receipts"
              ? "border-[#16834B] bg-[#0C442C]/70 font-semibold text-[#51B67C]"
              : "border-[#26382D] bg-[#0C120E] text-[#8F9D93] hover:text-[#E5E9E4]"
          }`}
        >
          <FileCheck2 className="h-3.5 w-3.5" />
          01 / Compute Receipt Verifier (Ed25519 + Merkle)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("zk")}
          className={`inline-flex items-center gap-2 rounded-[2px] border px-4 py-2.5 uppercase tracking-wider transition-colors ${
            activeTab === "zk"
              ? "border-[#16834B] bg-[#0C442C]/70 font-semibold text-[#51B67C]"
              : "border-[#26382D] bg-[#0C120E] text-[#8F9D93] hover:text-[#E5E9E4]"
          }`}
        >
          <Lock className="h-3.5 w-3.5" />
          02 / ZK Budget Solvability Prover &amp; Verifier (secp256k1)
        </button>
      </div>

      {/* TAB 1: COMPUTE RECEIPTS */}
      {activeTab === "receipts" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-6">
            <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[#51B67C]">
                  Receipt JSON Input (Paste or Edit Any Field)
                </span>
                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                  <button
                    type="button"
                    onClick={handleSimulateReceiptTamper}
                    className="rounded-[2px] border border-[#CB6363]/60 bg-[#180d0d] px-2.5 py-1 text-[#E5A4A4] hover:border-[#CB6363]"
                  >
                    Simulate Tamper (+$100)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setReceiptText(JSON.stringify(initialSampleReceipt, null, 2))
                    }
                    className="inline-flex items-center gap-1 rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1 text-[#E5E9E4] hover:border-[#51B67C]"
                  >
                    <RefreshCw className="h-3 w-3 text-[#51B67C]" />
                    Reset Reference
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(receiptText);
                      setCopiedReceipt(true);
                      setTimeout(() => setCopiedReceipt(false), 2000);
                    }}
                    className="inline-flex items-center gap-1 rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1 text-[#E5E9E4] hover:border-[#51B67C]"
                  >
                    {copiedReceipt ? (
                      <Check className="h-3 w-3 text-[#51B67C]" />
                    ) : (
                      <Copy className="h-3 w-3 text-[#51B67C]" />
                    )}
                    {copiedReceipt ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>

              <textarea
                rows={20}
                spellCheck={false}
                aria-label="Compute Receipt JSON payload"
                value={receiptText}
                onChange={(e) => setReceiptText(e.target.value)}
                className="mt-3 w-full rounded-[2px] border border-[#26382D] bg-[#060907] p-3 font-mono text-[11px] leading-relaxed text-[#E5E9E4] focus:border-[#51B67C] focus:outline-none"
              />
            </div>

            <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-4 font-mono text-xs">
              <div className="text-[10px] uppercase tracking-widest text-[#65736A]">
                Active Veyoph Ed25519 Receipt Authority
              </div>
              <div className="mt-1 text-[#E5E9E4]">Key ID: {receiptAuthority.keyId}</div>
              <div className="mt-1 break-all text-[#51B67C]">
                Public Key: {receiptAuthority.publicKeyHex}
              </div>
            </div>
          </div>

          <div className="space-y-4 lg:col-span-6">
            {parsedReceiptState.parseError ? (
              <div className="rounded-[2px] border border-[#CB6363] bg-[#180d0d] p-5 font-mono text-xs text-[#E5A4A4]">
                JSON Parse Error: {parsedReceiptState.parseError}
              </div>
            ) : parsedReceiptState.result && parsedReceiptState.parsed ? (
              <>
                <div
                  className={`rounded-[2px] border p-5 ${
                    parsedReceiptState.result.valid
                      ? "border-[#16834B] bg-[#08130D]"
                      : "border-[#CB6363] bg-[#180d0d]"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    {parsedReceiptState.result.valid ? (
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#51B67C]" />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#CB6363]" />
                    )}
                    <div>
                      <h2
                        className={`font-display text-xl font-semibold ${
                          parsedReceiptState.result.valid
                            ? "text-[#51B67C]"
                            : "text-[#E5A4A4]"
                        }`}
                      >
                        {parsedReceiptState.result.valid
                          ? "Cryptographic Compute Receipt Verified"
                          : `Verification Failed (${parsedReceiptState.result.errorCode})`}
                      </h2>
                      <p className="mt-1 text-xs leading-relaxed text-[#E5E9E4]">
                        {parsedReceiptState.result.valid
                          ? `All ${parsedReceiptState.result.disclosedLeafCount} disclosed leaf claims hash deterministically into the signed 8-leaf SHA-256 Merkle root, and the Ed25519 signature matches the Veyoph authority key.`
                          : parsedReceiptState.result.errorMessage}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[#26382D] pt-4 font-mono text-xs sm:grid-cols-3">
                    <div>
                      <span className="text-[10px] uppercase text-[#65736A]">
                        Ed25519 Signature
                      </span>
                      <div
                        className={
                          parsedReceiptState.result.signatureValid
                            ? "text-[#51B67C]"
                            : "text-[#CB6363]"
                        }
                      >
                        {parsedReceiptState.result.signatureValid ? "VALID" : "INVALID"}
                      </div>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase text-[#65736A]">
                        8-Leaf Merkle Root
                      </span>
                      <div
                        className={
                          parsedReceiptState.result.merkleRootValid
                            ? "text-[#51B67C]"
                            : "text-[#CB6363]"
                        }
                      >
                        {parsedReceiptState.result.merkleRootValid ? "MATCHED" : "MISMATCH"}
                      </div>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase text-[#65736A]">
                        Selective Disclosure
                      </span>
                      <div className="text-[#E5E9E4]">
                        {parsedReceiptState.result.disclosedLeafCount}/8 open ·{" "}
                        {parsedReceiptState.result.redactedLeafSlots.length} redacted
                      </div>
                    </div>
                  </div>
                </div>

                {/* 8 Merkle Leaves Inspector */}
                <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[#E5E9E4]">
                      8-Leaf SHA-256 Merkle Tree (Click Leaf to Redact / Restore)
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#8F9D93]">
                    Redacting a leaf strips its plaintext JSON while preserving its salted
                    32-byte digest so third-party auditors can still verify the root and
                    Ed25519 signature.
                  </p>

                  <div className="mt-3 space-y-2">
                    {RECEIPT_LEAF_SLOTS.map((slot, idx) => {
                      const leaf = parsedReceiptState.parsed!.leaves[idx];
                      const isTampered =
                        parsedReceiptState.result!.tamperedLeafSlots.includes(slot);
                      const isRedacted = Boolean(leaf?.redacted);

                      return (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => handleToggleReceiptLeafRedaction(slot)}
                          className={`flex w-full items-start justify-between gap-3 rounded-[2px] border p-3 text-left font-mono text-xs transition-colors ${
                            isTampered
                              ? "border-[#CB6363] bg-[#180d0d] text-[#E5A4A4]"
                              : isRedacted
                                ? "border-[#26382D] bg-[#060907] text-[#8F9D93]"
                                : "border-[#1d2e24] bg-[#08100B] text-[#E5E9E4] hover:border-[#51B67C]"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold uppercase text-[#51B67C]">
                                Leaf #{idx} · {slot}
                              </span>
                              {isTampered && (
                                <span className="rounded-[2px] border border-[#CB6363] px-1.5 py-0.5 text-[10px] uppercase text-[#CB6363]">
                                  Tampered Payload
                                </span>
                              )}
                              {isRedacted && (
                                <span className="rounded-[2px] border border-[#26382D] px-1.5 py-0.5 text-[10px] uppercase text-[#8F9D93]">
                                  Redacted (Hash Preserved)
                                </span>
                              )}
                            </div>
                            <div className="mt-1 break-all text-[11px] text-[#8F9D93]">
                              {isRedacted
                                ? `SHA-256: ${leaf?.leafHashHex}`
                                : JSON.stringify(leaf?.claim)}
                            </div>
                          </div>
                          {isRedacted ? (
                            <EyeOff className="mt-0.5 h-4 w-4 shrink-0 text-[#65736A]" />
                          ) : (
                            <Eye className="mt-0.5 h-4 w-4 shrink-0 text-[#51B67C]" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}

      {/* TAB 2: ZK BUDGET SOLVABILITY PROOFS */}
      {activeTab === "zk" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-6">
            {/* In-Browser Prover */}
            <form
              onSubmit={handleGenerateZkProofInBrowser}
              className="rounded-[2px] border border-[#16834B] bg-[#0C120E] p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#51B67C]">
                  <Sparkles className="h-3.5 w-3.5" />
                  Client-Side secp256k1 ZK Range Prover
                </div>
                {lastProveElapsedMs !== null && (
                  <span className="font-mono text-[11px] text-[#51B67C] tabular-nums">
                    Proven in {lastProveElapsedMs} ms (0 bytes leaked)
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-[#8F9D93]">
                Generates a Pedersen commitment C_B = B*G + r*H and 32 Borromean 2-ring
                Schnorr OR-proofs proving B &gt;= Floor without placing B anywhere in the
                proof payload.
              </p>

              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block font-mono text-[10px] uppercase text-[#8F9D93]">
                    Secret Ceiling B (USD)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    value={proverSecretCeilingUsd}
                    onChange={(e) => setProverSecretCeilingUsd(e.target.value)}
                    className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-2 font-mono text-xs text-[#E5E9E4] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] uppercase text-[#8F9D93]">
                    Public Floor T (USD)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    value={proverPublicFloorUsd}
                    onChange={(e) => setProverPublicFloorUsd(e.target.value)}
                    className="mt-1 w-full rounded-[2px] border border-[#16834B] bg-[#060907] px-3 py-2 font-mono text-xs text-[#51B67C] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] uppercase text-[#8F9D93]">
                    Scope Binding
                  </label>
                  <input
                    type="text"
                    required
                    value={proverScope}
                    onChange={(e) => setProverScope(e.target.value)}
                    className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-2 font-mono text-xs text-[#E5E9E4]"
                  />
                </div>
              </div>

              {proverError && (
                <div className="mt-3 rounded-[2px] border border-[#CB6363]/70 bg-[#180d0d] p-2.5 font-mono text-xs text-[#E5A4A4]">
                  {proverError}
                </div>
              )}

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#16834B] bg-[#16834B] px-4 py-2 font-mono text-xs font-semibold uppercase text-[#060907] hover:bg-[#51B67C]"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Generate ZK Range Proof in Browser
                </button>
                <button
                  type="button"
                  onClick={handleSimulateZkTamper}
                  className="rounded-[2px] border border-[#CB6363]/60 bg-[#180d0d] px-3 py-2 font-mono text-[11px] text-[#E5A4A4] hover:border-[#CB6363]"
                >
                  Simulate Floor Forgery (+$5,000)
                </button>
              </div>
            </form>

            {/* Raw Proof JSON */}
            <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[#E5E9E4]">
                  ZkSolvabilityProofV1 Payload
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(zkProofText);
                    setCopiedZk(true);
                    setTimeout(() => setCopiedZk(false), 2000);
                  }}
                  className="inline-flex items-center gap-1 rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1 font-mono text-[11px] text-[#E5E9E4] hover:border-[#51B67C]"
                >
                  {copiedZk ? (
                    <Check className="h-3 w-3 text-[#51B67C]" />
                  ) : (
                    <Copy className="h-3 w-3 text-[#51B67C]" />
                  )}
                  {copiedZk ? "Copied" : "Copy Proof"}
                </button>
              </div>
              <textarea
                rows={14}
                spellCheck={false}
                aria-label="ZK Solvability Proof JSON"
                value={zkProofText}
                onChange={(e) => setZkProofText(e.target.value)}
                className="mt-3 w-full rounded-[2px] border border-[#26382D] bg-[#060907] p-3 font-mono text-[11px] leading-relaxed text-[#E5E9E4] focus:border-[#51B67C] focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-4 lg:col-span-6">
            {parsedZkState.parseError ? (
              <div className="rounded-[2px] border border-[#CB6363] bg-[#180d0d] p-5 font-mono text-xs text-[#E5A4A4]">
                JSON Parse Error: {parsedZkState.parseError}
              </div>
            ) : parsedZkState.result ? (
              <div
                className={`rounded-[2px] border p-5 ${
                  parsedZkState.result.valid
                    ? "border-[#16834B] bg-[#08130D]"
                    : "border-[#CB6363] bg-[#180d0d]"
                }`}
              >
                <div className="flex items-start gap-3">
                  {parsedZkState.result.valid ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#51B67C]" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#CB6363]" />
                  )}
                  <div>
                    <h2
                      className={`font-display text-xl font-semibold ${
                        parsedZkState.result.valid ? "text-[#51B67C]" : "text-[#E5A4A4]"
                      }`}
                    >
                      {parsedZkState.result.valid
                        ? `ZK Solvability Proven: Hidden Ceiling >= $${parsedZkState.result.floorUsd.toLocaleString("en-US", { minimumFractionDigits: 2 })}`
                        : `ZK Proof Rejected (${parsedZkState.result.errorCode})`}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-[#E5E9E4]">
                      {parsedZkState.result.valid
                        ? "All 32 secp256k1 Borromean 2-ring bit proofs and the homomorphic Pedersen sum check out mathematically. Exact buyer ceiling remains information-theoretically hidden."
                        : parsedZkState.result.errorMessage}
                    </p>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[#26382D] pt-4 font-mono text-xs">
                  <div>
                    <span className="text-[10px] uppercase text-[#65736A]">
                      NUMS Generator H (Counter #{generatorHCounter})
                    </span>
                    <div
                      className={
                        parsedZkState.result.generatorHValid
                          ? "text-[#51B67C]"
                          : "text-[#CB6363]"
                      }
                    >
                      {parsedZkState.result.generatorHValid ? "VERIFIED" : "INVALID"}
                    </div>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase text-[#65736A]">
                      Borromean Bit Rings
                    </span>
                    <div className="text-[#E5E9E4] tabular-nums">
                      {parsedZkState.result.bitRingsVerified} / 32 verified
                    </div>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase text-[#65736A]">
                      Homomorphic Sum (sum 2^i C_i == C_B - T*G)
                    </span>
                    <div
                      className={
                        parsedZkState.result.homomorphicSumValid
                          ? "text-[#51B67C]"
                          : "text-[#CB6363]"
                      }
                    >
                      {parsedZkState.result.homomorphicSumValid ? "EQUAL" : "FAILED"}
                    </div>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase text-[#65736A]">
                      On-Chain Liquidity Attestation
                    </span>
                    <div className="text-[#E5E9E4]">
                      {parsedZkState.result.onChainLiquidityAttested
                        ? "ATTESTED (Ed25519)"
                        : "Range-Only (Standalone)"}
                    </div>
                  </div>
                </div>

                <div className="mt-4 space-y-2 border-t border-[#26382D] pt-4 font-mono text-[11px]">
                  <div>
                    <span className="text-[#65736A]">Pedersen Commitment C_B:</span>
                    <div className="break-all text-[#51B67C]">
                      {parsedZkState.result.pedersenCommitmentHex}
                    </div>
                  </div>
                  <div>
                    <span className="text-[#65736A]">Canonical Generator H:</span>
                    <div className="break-all text-[#8F9D93]">{generatorHHex}</div>
                  </div>
                  <div>
                    <span className="text-[#65736A]">
                      Liquidity Attestation Authority ({liquidityAuthority.keyId}):
                    </span>
                    <div className="break-all text-[#8F9D93]">
                      {liquidityAuthority.publicKeyHex}
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
