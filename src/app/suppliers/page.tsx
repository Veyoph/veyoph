"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Cpu,
  EyeOff,
  FileSignature,
  Loader2,
  Lock,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";
import {
  useAuthSession,
  useSolanaWallet,
} from "@/components/providers/app-providers";
import type { AnonymizedSupplierRfqRow } from "@/lib/db/repository";
import type {
  SupplierPortalOverview,
  SupplierProfileView,
} from "@/lib/suppliers/service";
import { resolveLiveTokenConfig } from "@/lib/token";
import {
  verifyZkBudgetSolvabilityProof,
  type ZkSolvabilityVerificationResult,
} from "@/lib/zk/solvability";

const ORG_TYPE_LABELS: Record<
  SupplierProfileView["organizationType"],
  string
> = {
  bare_metal_dc: "Bare-Metal Datacenter",
  neocloud_operator: "Neocloud Operator",
  enterprise_surplus: "Enterprise Surplus Cluster",
  independent_cluster: "Independent GPU Operator",
};

const INTERCONNECT_PRESETS = [
  "NVLink 900 GB/s + InfiniBand NDR",
  "NVLink 600 GB/s + RoCEv2",
  "PCIe Gen5 x16",
  "PCIe Gen4 x16",
] as const;

async function sha256HexBrowser(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return (
    "0x" +
    Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
  );
}

export default function SupplierPortalPage() {
  const liveToken = resolveLiveTokenConfig();
  const wallet = useSolanaWallet();
  const auth = useAuthSession();

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<SupplierPortalOverview | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [slug, setSlug] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [orgType, setOrgType] =
    useState<SupplierProfileView["organizationType"]>("bare_metal_dc");
  const [regionsInput, setRegionsInput] = useState("US-East, EU-Central");
  const [hardwareInput, setHardwareInput] = useState(
    "H100 80GB, A100 80GB, RTX 4090",
  );
  const [endpointUrl, setEndpointUrl] = useState("https://");
  const [contactHandle, setContactHandle] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);

  const [selectedRfq, setSelectedRfq] =
    useState<AnonymizedSupplierRfqRow | null>(null);
  const [bidGpuModel, setBidGpuModel] = useState("");
  const [bidGpuCount, setBidGpuCount] = useState(1);
  const [bidVramGb, setBidVramGb] = useState(80);
  const [bidInterconnect, setBidInterconnect] = useState<string>(
    INTERCONNECT_PRESETS[2],
  );
  const [bidSlaPct, setBidSlaPct] = useState(99.95);
  const [bidHourlyUsd, setBidHourlyUsd] = useState("1.85");
  const [bidRegion, setBidRegion] = useState("US-East");
  const [bidProvisioningUrl, setBidProvisioningUrl] = useState("");
  const [bidNotes, setBidNotes] = useState("");
  const [bidSalt, setBidSalt] = useState("");
  const [liveCommitment, setLiveCommitment] = useState("0x...");
  const [signWithWallet, setSignWithWallet] = useState(true);
  const [submittingBid, setSubmittingBid] = useState(false);
  const [zkVerifyMap, setZkVerifyMap] = useState<
    Record<string, ZkSolvabilityVerificationResult>
  >({});

  function handleVerifyRfqZkProof(rfq: AnonymizedSupplierRfqRow) {
    if (!rfq.zk_proof) return;
    const res = verifyZkBudgetSolvabilityProof(rfq.zk_proof);
    setZkVerifyMap((prev) => ({ ...prev, [rfq.id]: res }));
  }

  const loadPortal = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/suppliers", {
        cache: "no-store",
        credentials: "include",
      });
      const json = (await res.json()) as SupplierPortalOverview & {
        ok?: boolean;
        error?: { message?: string };
      };
      if (!res.ok) {
        setErrorMsg(json.error?.message || "Unable to load Supplier Portal.");
        return;
      }
      setData(json);
      if (json.profile) {
        setSlug(json.profile.supplierSlug);
        setDisplayName(json.profile.displayName);
        setOrgType(json.profile.organizationType);
        setRegionsInput(json.profile.primaryRegions.join(", "));
        setHardwareInput(json.profile.hardwareModels.join(", "));
        setEndpointUrl(json.profile.endpointUrl);
        setContactHandle(json.profile.contactHandle || "");
      }
    } catch {
      setErrorMsg("Network error while loading Supplier Portal.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPortal();
  }, [loadPortal, auth.authenticated]);

  const openBidComposer = (rfq: AnonymizedSupplierRfqRow) => {
    setSelectedRfq(rfq);
    setBidGpuModel(
      rfq.preferred_gpu_model === "Any compatible GPU"
        ? "Nvidia H100 SXM"
        : rfq.preferred_gpu_model,
    );
    setBidGpuCount(rfq.gpu_count);
    setBidVramGb(Math.max(24, rfq.min_vram_gb));
    setBidRegion(rfq.region_preference || "US-East");
    setBidProvisioningUrl(data?.profile?.endpointUrl || "https://");
    const randomBytes = new Uint8Array(16);
    crypto.getRandomValues(randomBytes);
    setBidSalt(
      Array.from(randomBytes)
        .map((b) => b.toString(16).padStart(2, "0"))
        .join(""),
    );
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const parsedHourly = Number(bidHourlyUsd) || 0;
  const estimatedTotalUsd = useMemo(() => {
    if (!selectedRfq || parsedHourly <= 0) return 0;
    return (
      Math.round(parsedHourly * selectedRfq.rental_duration_hours * 100) / 100
    );
  }, [selectedRfq, parsedHourly]);

  useEffect(() => {
    if (!selectedRfq || !bidSalt || parsedHourly <= 0) {
      setLiveCommitment("0x" + "0".repeat(64));
      return;
    }
    const supplierAddr = (auth.walletAddress || wallet.address || "").trim();
    const canonical = JSON.stringify({
      v: 1,
      supplier: supplierAddr,
      requestId: selectedRfq.id,
      gpuModel: bidGpuModel.trim(),
      gpuCount: bidGpuCount,
      hourlyPriceUsd: Number(parsedHourly.toFixed(6)),
      totalEstimatedCostUsd: Number(estimatedTotalUsd.toFixed(2)),
      salt: bidSalt,
    });
    void sha256HexBrowser(canonical).then(setLiveCommitment);
  }, [
    selectedRfq,
    auth.walletAddress,
    wallet.address,
    bidGpuModel,
    bidGpuCount,
    parsedHourly,
    estimatedTotalUsd,
    bidSalt,
  ]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.csrfToken) return;
    setSavingProfile(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const primaryRegions = regionsInput
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const hardwareModels = hardwareInput
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await fetch("/api/suppliers", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-veyoph-csrf": auth.csrfToken,
        },
        credentials: "include",
        body: JSON.stringify({
          supplierSlug: slug.trim().toLowerCase(),
          displayName: displayName.trim(),
          organizationType: orgType,
          primaryRegions,
          hardwareModels,
          endpointUrl: endpointUrl.trim(),
          contactHandle: contactHandle.trim(),
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: { message?: string };
      };
      if (!res.ok) {
        setErrorMsg(json.error?.message || "Failed to save supplier profile.");
        return;
      }
      setEditingProfile(false);
      setSuccessMsg(
        "Supplier profile verified and active on Veyoph Sealed-Bid Desk.",
      );
      await loadPortal();
    } catch {
      setErrorMsg("Network error saving supplier profile.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSubmitSealedBid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRfq || !auth.csrfToken) return;
    setSubmittingBid(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      let signedMessage: string | undefined;
      let bidSignature: string | undefined;

      if (signWithWallet && wallet.isConnected) {
        signedMessage = [
          "Veyoph Cryptographic Sealed Hardware Bid",
          `RFQ: ${selectedRfq.request_code}`,
          `Spec: ${bidGpuCount}x ${bidGpuModel.trim()} (${bidVramGb} GB VRAM)`,
          `Rate: $${parsedHourly.toFixed(4)}/hr ($${estimatedTotalUsd.toFixed(2)} total)`,
          `Commitment: ${liveCommitment}`,
        ].join("\n");

        bidSignature = await wallet.signMessageUtf8(signedMessage);
      }

      const res = await fetch("/api/suppliers/bids", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-veyoph-csrf": auth.csrfToken,
        },
        credentials: "include",
        body: JSON.stringify({
          requestId: selectedRfq.id,
          gpuModel: bidGpuModel.trim(),
          gpuCount: Number(bidGpuCount),
          vramPerGpuGb: Number(bidVramGb),
          interconnect: bidInterconnect,
          slaUptimePct: Number(bidSlaPct),
          hourlyPriceUsd: parsedHourly,
          durationHours: selectedRfq.rental_duration_hours,
          region: bidRegion.trim(),
          provisioningUrl: bidProvisioningUrl.trim(),
          commitmentHash: liveCommitment,
          bidSalt,
          signedMessage,
          bidSignature,
          deliveryNotes: bidNotes.trim(),
        }),
      });

      const json = (await res.json()) as {
        ok?: boolean;
        bid?: { bidCode: string; commitmentHash: string };
        error?: { message?: string };
      };
      if (!res.ok) {
        setErrorMsg(json.error?.message || "Failed to submit sealed bid.");
        return;
      }

      setSuccessMsg(
        `Sealed bid ${json.bid?.bidCode} anchored (${json.bid?.commitmentHash.slice(0, 12)}...) and delivered to buyer dashboard.`,
      );
      setSelectedRfq(null);
      setBidNotes("");
      await loadPortal();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Solana signature or bid submission cancelled.",
      );
    } finally {
      setSubmittingBid(false);
    }
  };

  const submittedRequestIds = useMemo(
    () => new Set((data?.bids ?? []).map((b) => b.requestId)),
    [data?.bids],
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="mb-8 flex flex-col justify-between gap-4 border-b border-[#1c2b22] pb-6 lg:flex-row lg:items-end">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-[2px] border border-[#16834B]/60 bg-[#0C442C]/35 px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-[#51B67C]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Zero-Leakage Sealed-Bid Supplier Desk · Solana Mainnet
          </div>
          <h1 className="text-3xl font-semibold tracking-tight text-[#E5E9E4] sm:text-4xl">
            Cryptographic Sealed-Bid Supplier Portal
          </h1>
          <p className="mt-2 max-w-3xl text-sm text-[#8F9D93]">
            Quote dedicated bare-metal clusters and PCIe GPU nodes directly
            against anonymized buyer RFQs. Buyer budget ceilings remain
            client-sealed via{" "}
            <span className="font-mono text-[#E5E9E4]">AES-256-GCM</span> (0
            bytes transmitted to suppliers), eliminating ceiling-anchoring and
            price discrimination.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadPortal()}
            className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#26382D] bg-[#0C120E] px-3 py-2 font-mono text-xs uppercase text-[#E5E9E4] hover:border-[#51B67C]"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
            Refresh Orderbook
          </button>
          <Link
            href="/desk"
            className="rounded-[2px] border border-[#16834B] bg-[#16834B] px-3.5 py-2 font-mono text-xs font-medium uppercase text-[#060907] hover:bg-[#51B67C]"
          >
            Buyer Private Desk
          </Link>
        </div>
      </div>

      {/* Live Network Stats */}
      <div className="mb-8 grid grid-cols-1 gap-3 sm:grid-cols-4">
        <div className="rounded-[2px] border border-[#1c2b22] bg-[#0C120E] p-4">
          <div className="font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]">
            Open Anonymized RFQs
          </div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[#E5E9E4] tabular-nums">
            {data?.stats.open_rfqs ?? 0}
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#51B67C]">
            Live compute requests awaiting bids
          </div>
        </div>

        <div className="rounded-[2px] border border-[#1c2b22] bg-[#0C120E] p-4">
          <div className="font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]">
            Buyer Budget Exposure
          </div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[#51B67C] tabular-nums">
            0 BYTES
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#8F9D93]">
            Client-sealed AES-256-GCM cap
          </div>
        </div>

        <div className="rounded-[2px] border border-[#1c2b22] bg-[#0C120E] p-4">
          <div className="font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]">
            Verified Suppliers
          </div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[#E5E9E4] tabular-nums">
            {data?.stats.active_suppliers ?? 0}
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#8F9D93]">
            Ed25519 SIWS attested
          </div>
        </div>

        <div className="rounded-[2px] border border-[#1c2b22] bg-[#0C120E] p-4">
          <div className="font-mono text-[11px] uppercase tracking-wider text-[#8F9D93]">
            Sealed Bids Anchored
          </div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[#E5E9E4] tabular-nums">
            {data?.stats.total_sealed_bids ?? 0}
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#8F9D93]">
            SHA-256 + Ed25519 signed quotes
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="mb-6 rounded-[2px] border border-[#CB6363]/70 bg-[#1a0d0d] px-4 py-3 font-mono text-xs text-[#E89B9B]">
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="mb-6 flex items-center gap-2 rounded-[2px] border border-[#16834B] bg-[#0C442C]/40 px-4 py-3 font-mono text-xs text-[#51B67C]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          {selectedRfq && (
            <form
              onSubmit={(e) => void handleSubmitSealedBid(e)}
              className="rounded-[2px] border border-[#16834B] bg-[#0C120E] p-5"
            >
              <div className="mb-4 flex items-center justify-between border-b border-[#1c2b22] pb-3">
                <div>
                  <div className="font-mono text-[11px] uppercase tracking-wider text-[#51B67C]">
                    Compose Cryptographic Sealed Bid
                  </div>
                  <h2 className="mt-0.5 font-mono text-base font-semibold text-[#E5E9E4]">
                    Target {selectedRfq.request_code} · {selectedRfq.gpu_count}x{" "}
                    {selectedRfq.preferred_gpu_model} (
                    {selectedRfq.rental_duration_hours}h)
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedRfq(null)}
                  className="font-mono text-xs uppercase text-[#8F9D93] hover:text-[#E5E9E4]"
                >
                  Close
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block font-mono text-[11px] uppercase text-[#8F9D93]">
                    Offered GPU Model
                  </label>
                  <input
                    type="text"
                    required
                    value={bidGpuModel}
                    onChange={(e) => setBidGpuModel(e.target.value)}
                    className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-2 font-mono text-xs text-[#E5E9E4]"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[11px] uppercase text-[#8F9D93]">
                    GPU Count
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={512}
                    required
                    value={bidGpuCount}
                    onChange={(e) => setBidGpuCount(Number(e.target.value))}
                    className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-2 font-mono text-xs text-[#E5E9E4]"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[11px] uppercase text-[#8F9D93]">
                    VRAM / GPU (GB)
                  </label>
                  <input
                    type="number"
                    min={8}
                    max={2048}
                    required
                    value={bidVramGb}
                    onChange={(e) => setBidVramGb(Number(e.target.value))}
                    className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-2 font-mono text-xs text-[#E5E9E4]"
                  />
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block font-mono text-[11px] uppercase text-[#8F9D93]">
                    Cluster Hourly Rate (USD/hr)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.05"
                    required
                    value={bidHourlyUsd}
                    onChange={(e) => setBidHourlyUsd(e.target.value)}
                    className="mt-1 w-full rounded-[2px] border border-[#16834B] bg-[#060907] px-3 py-2 font-mono text-xs text-[#51B67C]"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[11px] uppercase text-[#8F9D93]">
                    Datacenter Region
                  </label>
                  <input
                    type="text"
                    required
                    value={bidRegion}
                    onChange={(e) => setBidRegion(e.target.value)}
                    className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-2 font-mono text-xs text-[#E5E9E4]"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[11px] uppercase text-[#8F9D93]">
                    Uptime SLA (%)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="95"
                    max="100"
                    required
                    value={bidSlaPct}
                    onChange={(e) => setBidSlaPct(Number(e.target.value))}
                    className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-2 font-mono text-xs text-[#E5E9E4]"
                  />
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block font-mono text-[11px] uppercase text-[#8F9D93]">
                    Interconnect Fabric
                  </label>
                  <select
                    value={bidInterconnect}
                    onChange={(e) => setBidInterconnect(e.target.value)}
                    className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-2 font-mono text-xs text-[#E5E9E4]"
                  >
                    {INTERCONNECT_PRESETS.map((ic) => (
                      <option key={ic} value={ic}>
                        {ic}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-mono text-[11px] uppercase text-[#8F9D93]">
                    Provisioning / Console URL
                  </label>
                  <input
                    type="url"
                    required
                    value={bidProvisioningUrl}
                    onChange={(e) => setBidProvisioningUrl(e.target.value)}
                    className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-2 font-mono text-xs text-[#E5E9E4]"
                  />
                </div>
              </div>

              <div className="mt-3">
                <label className="block font-mono text-[11px] uppercase text-[#8F9D93]">
                  Encrypted Delivery Notes (Decrypted Only by Buyer)
                </label>
                <input
                  type="text"
                  maxLength={400}
                  placeholder="Optional: Bare-metal SSH readiness window, BGP/VPC options, storage NVMe layout"
                  value={bidNotes}
                  onChange={(e) => setBidNotes(e.target.value)}
                  className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-2 font-mono text-xs text-[#E5E9E4]"
                />
              </div>

              <div className="mt-4 rounded-[2px] border border-[#1c2b22] bg-[#060907] p-3 font-mono text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[#8F9D93]">
                    Total Sealed Bid ({selectedRfq.rental_duration_hours}h):
                  </span>
                  <span className="font-semibold text-[#51B67C] tabular-nums">
                    ${estimatedTotalUsd.toFixed(2)} USD (
                    {selectedRfq.settlement_asset} rail)
                  </span>
                </div>
                <div className="mt-1.5 break-all text-[11px] text-[#8F9D93]">
                  SHA-256 Commitment:{" "}
                  <span className="text-[#E5E9E4]">{liveCommitment}</span>
                </div>
                <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-[11px] text-[#E5E9E4]">
                  <input
                    type="checkbox"
                    checked={signWithWallet}
                    onChange={(e) => setSignWithWallet(e.target.checked)}
                    className="accent-[#16834B]"
                  />
                  <FileSignature className="h-3.5 w-3.5 text-[#51B67C]" />
                  Co-sign commitment hash with connected Solana wallet (Ed25519
                  attestation)
                </label>
              </div>

              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="submit"
                  disabled={submittingBid || !data?.profile}
                  className="inline-flex items-center gap-2 rounded-[2px] border border-[#16834B] bg-[#16834B] px-4 py-2 font-mono text-xs font-medium uppercase text-[#060907] hover:bg-[#51B67C] disabled:opacity-50"
                >
                  {submittingBid ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Lock className="h-3.5 w-3.5" />
                  )}
                  {data?.profile
                    ? "Anchor & Deliver Sealed Bid"
                    : "Register Supplier Profile First"}
                </button>
              </div>
            </form>
          )}

          {/* Live Anonymized RFQ Feed */}
          <div className="rounded-[2px] border border-[#1c2b22] bg-[#0C120E]">
            <div className="flex items-center justify-between border-b border-[#1c2b22] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Cpu className="h-4 w-4 text-[#51B67C]" />
                <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-[#E5E9E4]">
                  Anonymized Open Compute RFQs
                </h2>
              </div>
              <span className="font-mono text-[11px] text-[#8F9D93]">
                Sorted by newest · Buyer identity &amp; budget stripped
              </span>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-14 font-mono text-xs text-[#8F9D93]">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#51B67C]" />
                Loading zero-leakage RFQ orderbook...
              </div>
            ) : !data?.rfqs.length ? (
              <div className="p-8 text-center font-mono text-xs text-[#8F9D93]">
                No open buyer RFQs at this moment. Submit a test request on{" "}
                <Link href="/desk" className="text-[#51B67C] underline">
                  /desk
                </Link>{" "}
                from another wallet to inspect live matching.
              </div>
            ) : (
              <div className="divide-y divide-[#18241d]">
                {data.rfqs.map((rfq) => {
                  const alreadyBid = submittedRequestIds.has(rfq.id);
                  return (
                    <div
                      key={rfq.id}
                      className="flex flex-col justify-between gap-4 p-4 transition-colors hover:bg-[#101813] sm:flex-row sm:items-center"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-[#51B67C]">
                            {rfq.request_code}
                          </span>
                          <span className="font-medium text-[#E5E9E4]">
                            {rfq.gpu_count}x {rfq.preferred_gpu_model}
                          </span>
                          <span className="rounded-[2px] border border-[#26382D] bg-[#060907] px-2 py-0.5 font-mono text-[10px] text-[#8F9D93]">
                            Min {rfq.min_vram_gb} GB VRAM
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-[2px] border border-[#16834B]/50 bg-[#0C442C]/30 px-2 py-0.5 font-mono text-[10px] uppercase text-[#51B67C]">
                            <EyeOff className="h-3 w-3" />
                            Ceiling Sealed
                          </span>
                          {rfq.zk_solvability_verified &&
                            rfq.zk_floor_usd !== null && (
                              <span className="inline-flex items-center gap-1 rounded-[2px] border border-[#51B67C] bg-[#0C442C]/70 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#E5E9E4]">
                                <ShieldCheck className="h-3 w-3 text-[#51B67C]" />
                                ZK Solvency &gt;= $
                                {Number(rfq.zk_floor_usd).toFixed(0)} USD
                                {rfq.zk_liquidity_attested
                                  ? " · Chain Attested"
                                  : ""}
                              </span>
                            )}
                          {liveToken.isLaunched && rfq.holder_tier !== "open" && (
                            <span className="inline-flex items-center gap-1 rounded-[2px] border border-[#51B67C]/50 bg-[#0C442C]/50 px-2 py-0.5 font-mono text-[10px] uppercase text-[#E5E9E4]">
                              <Sparkles className="h-2.5 w-2.5 text-[#51B67C]" />
                              {rfq.holder_tier} Buyer
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs text-[#8F9D93] tabular-nums">
                          <span>Duration: {rfq.rental_duration_hours}h</span>
                          <span>Rail: {rfq.settlement_asset}</span>
                          <span>
                            Region:{" "}
                            {rfq.region_preference ||
                              "Undisclosed (Min-Spec Mode)"}
                          </span>
                          <span>
                            Quotes: {rfq.total_offer_count} (
                            {rfq.sealed_bid_count} supplier sealed)
                          </span>
                          {rfq.zk_proof !== null && (
                            <button
                              type="button"
                              onClick={() => handleVerifyRfqZkProof(rfq)}
                              className="text-[#51B67C] underline hover:text-[#E5E9E4]"
                            >
                              {(() => {
                                const check = zkVerifyMap[rfq.id];
                                if (!check) return "Verify ZK Proof";
                                return check.valid
                                  ? "ZK Proof Verified in Browser (32/32 Rings)"
                                  : "ZK Verification Failed";
                              })()}
                            </button>
                          )}
                        </div>
                        {(() => {
                          const check = zkVerifyMap[rfq.id];
                          if (!check) return null;
                          return (
                            <div className="mt-2 rounded-[2px] border border-[#16834B]/60 bg-[#060907] p-2.5 font-mono text-[11px] text-[#8F9D93]">
                              <div className="text-[#51B67C]">
                                {check.valid
                                  ? `Mathematically Verified: Buyer ceiling >= $${check.floorUsd.toFixed(2)} USD · 0 ceiling bytes revealed`
                                  : `Invalid Proof: ${check.errorMessage || "Verification failed"}`}
                              </div>
                              <div className="mt-0.5 break-all text-[10px] text-[#65736A]">
                                Pedersen C_B: {check.pedersenCommitmentHex} ·
                                Rings: {check.bitRingsVerified}/32
                              </div>
                            </div>
                          );
                        })()}
                      </div>

                      <div className="shrink-0">
                        {alreadyBid ? (
                          <span className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#16834B]/60 bg-[#0C442C]/30 px-3 py-1.5 font-mono text-[11px] uppercase text-[#51B67C]">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Sealed Bid Sent
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openBidComposer(rfq)}
                            className="rounded-[2px] border border-[#16834B] bg-[#0C442C] px-3.5 py-1.5 font-mono text-xs uppercase text-[#E5E9E4] hover:bg-[#16834B] hover:text-[#060907]"
                          >
                            Submit Sealed Bid
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right 4 cols */}
        <div className="space-y-6 lg:col-span-4">
          <div className="rounded-[2px] border border-[#1c2b22] bg-[#0C120E] p-5">
            <div className="mb-3 flex items-center gap-2">
              <Server className="h-4 w-4 text-[#51B67C]" />
              <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-[#E5E9E4]">
                Supplier Node Attestation
              </h2>
            </div>

            {!wallet.isConnected ? (
              <div className="space-y-3">
                <p className="text-xs text-[#8F9D93]">
                  Connect your operator Solana wallet to register a hardware
                  supplier profile and sign sealed quotes.
                </p>
                <button
                  type="button"
                  onClick={wallet.openConnectModal}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-[2px] border border-[#16834B] bg-[#16834B] px-4 py-2 font-mono text-xs font-medium uppercase text-[#060907] hover:bg-[#51B67C]"
                >
                  <Wallet className="h-3.5 w-3.5" />
                  Connect Solana Wallet
                </button>
              </div>
            ) : !auth.authenticated ? (
              <div className="space-y-3">
                <p className="text-xs text-[#8F9D93]">
                  Verify wallet ownership via Sign-In With Solana (SIWS) to
                  activate your supplier credentials.
                </p>
                <button
                  type="button"
                  onClick={() => void auth.signIn()}
                  disabled={auth.isSigningIn}
                  className="w-full rounded-[2px] border border-[#16834B] bg-[#16834B] px-4 py-2 font-mono text-xs font-medium uppercase text-[#060907] hover:bg-[#51B67C]"
                >
                  {auth.isSigningIn
                    ? "Signing SIWS..."
                    : "Verify Supplier Wallet (SIWS)"}
                </button>
              </div>
            ) : data?.profile && !editingProfile ? (
              <div className="space-y-2.5 font-mono text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-[#E5E9E4]">
                    {data.profile.displayName}
                  </span>
                  <span className="rounded-[2px] border border-[#16834B] bg-[#0C442C]/50 px-2 py-0.5 text-[10px] uppercase text-[#51B67C]">
                    Active · {data.profile.verifiedSplTier}
                  </span>
                </div>
                <div className="text-[#8F9D93]">
                  Handle:{" "}
                  <span className="text-[#E5E9E4]">
                    supplier:{data.profile.supplierSlug}
                  </span>
                </div>
                <div className="text-[#8F9D93]">
                  Type:{" "}
                  <span className="text-[#E5E9E4]">
                    {ORG_TYPE_LABELS[data.profile.organizationType]}
                  </span>
                </div>
                <div className="text-[#8F9D93]">
                  Regions:{" "}
                  <span className="text-[#E5E9E4]">
                    {data.profile.primaryRegions.join(", ")}
                  </span>
                </div>
                <div className="text-[#8F9D93]">
                  Fleet:{" "}
                  <span className="text-[#E5E9E4]">
                    {data.profile.hardwareModels.join(", ")}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingProfile(true)}
                  className="mt-2 w-full rounded-[2px] border border-[#26382D] bg-[#060907] py-1.5 text-[11px] uppercase text-[#E5E9E4] hover:border-[#51B67C]"
                >
                  Edit Fleet Profile
                </button>
              </div>
            ) : (
              <form
                onSubmit={(e) => void handleSaveProfile(e)}
                className="space-y-3"
              >
                <div>
                  <label className="block font-mono text-[11px] uppercase text-[#8F9D93]">
                    Supplier Slug
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="nordic-baremetal"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-1.5 font-mono text-xs text-[#E5E9E4]"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[11px] uppercase text-[#8F9D93]">
                    Organization / Cluster Name
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Nordic H100 Bare-Metal"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-1.5 font-mono text-xs text-[#E5E9E4]"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[11px] uppercase text-[#8F9D93]">
                    Operator Category
                  </label>
                  <select
                    value={orgType}
                    onChange={(e) =>
                      setOrgType(
                        e.target.value as SupplierProfileView["organizationType"],
                      )
                    }
                    className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-1.5 font-mono text-xs text-[#E5E9E4]"
                  >
                    {Object.entries(ORG_TYPE_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-mono text-[11px] uppercase text-[#8F9D93]">
                    Regions (comma-separated)
                  </label>
                  <input
                    type="text"
                    required
                    value={regionsInput}
                    onChange={(e) => setRegionsInput(e.target.value)}
                    className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-1.5 font-mono text-xs text-[#E5E9E4]"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[11px] uppercase text-[#8F9D93]">
                    GPU Fleet Models (comma-separated)
                  </label>
                  <input
                    type="text"
                    required
                    value={hardwareInput}
                    onChange={(e) => setHardwareInput(e.target.value)}
                    className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-1.5 font-mono text-xs text-[#E5E9E4]"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[11px] uppercase text-[#8F9D93]">
                    Provisioning Portal URL
                  </label>
                  <input
                    type="url"
                    required
                    value={endpointUrl}
                    onChange={(e) => setEndpointUrl(e.target.value)}
                    className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-1.5 font-mono text-xs text-[#E5E9E4]"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[11px] uppercase text-[#8F9D93]">
                    Encrypted NOC Contact (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="noc@domain.com or @handle"
                    value={contactHandle}
                    onChange={(e) => setContactHandle(e.target.value)}
                    className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-1.5 font-mono text-xs text-[#E5E9E4]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="w-full rounded-[2px] border border-[#16834B] bg-[#16834B] py-2 font-mono text-xs font-medium uppercase text-[#060907] hover:bg-[#51B67C]"
                >
                  {savingProfile
                    ? "Saving Profile..."
                    : "Activate Supplier Profile"}
                </button>
              </form>
            )}
          </div>

          {auth.authenticated && (data?.bids.length ?? 0) > 0 && (
            <div className="rounded-[2px] border border-[#1c2b22] bg-[#0C120E] p-5">
              <h3 className="mb-3 font-mono text-xs font-semibold uppercase tracking-wider text-[#E5E9E4]">
                Your Anchored Sealed Bids ({data?.bids.length})
              </h3>
              <div className="space-y-2.5">
                {data?.bids.map((b) => (
                  <div
                    key={b.id}
                    className="rounded-[2px] border border-[#1a2820] bg-[#060907] p-3 font-mono text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#51B67C]">
                        {b.bidCode}
                      </span>
                      <span className="rounded-[2px] border border-[#26382D] px-1.5 py-0.5 text-[10px] uppercase text-[#E5E9E4]">
                        {b.offerStatus}
                      </span>
                    </div>
                    <div className="mt-1 text-[#E5E9E4]">
                      {b.requestCode}: {b.gpuCount}x {b.gpuModel} @ $
                      {b.hourlyPriceUsd.toFixed(2)}/hr
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#8F9D93]">
                      Total ${b.totalEstimatedCostUsd.toFixed(2)} · {b.region} ·{" "}
                      {b.walletSigned ? "Ed25519 Signed" : "SHA-256"}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
