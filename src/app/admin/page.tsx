"use client";

import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import { useAuthSession } from "@/components/providers/app-providers";
import type { DecryptedComputeRequestView } from "@/lib/requests/service";
import {
  formatProviderName,
  type ProviderSyncStatus,
} from "@/lib/providers/types";
import { resolveLiveTokenConfig } from "@/lib/token";
import {
  formatBpsPercent,
  formatTokenAmount,
  getTierSpecById,
} from "@/lib/token-utility";

interface AdminDashboardResponse {
  requests: DecryptedComputeRequestView[];
  providers: ProviderSyncStatus[];
}

export default function AdminOperatorPage() {
  const auth = useAuthSession();
  const queryClient = useQueryClient();
  const liveToken = resolveLiveTokenConfig();
  const tokenUnit = liveToken.ticker || "SPL";

  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);
  const [provider, setProvider] = useState("Vast.ai");
  const [gpuModel, setGpuModel] = useState("H100 SXM");
  const [gpuCount, setGpuCount] = useState(4);
  const [vramPerGpuGb, setVramPerGpuGb] = useState(80);
  const [hourlyPriceUsd, setHourlyPriceUsd] = useState("10.80");
  const [totalEstimatedCostUsd, setTotalEstimatedCostUsd] = useState("777.60");
  const [region, setRegion] = useState("US-East");
  const [verifiedSourceUrl, setVerifiedSourceUrl] = useState(
    "https://cloud.vast.ai/create/"
  );
  const [operatorNotes, setOperatorNotes] = useState("");
  const [banner, setBanner] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  const adminQuery = useQuery<AdminDashboardResponse>({
    queryKey: ["admin-requests", auth.walletAddress],
    queryFn: async () => {
      const res = await fetch("/api/admin/requests", { credentials: "include" });
      if (!res.ok) throw new Error("Forbidden");
      return res.json();
    },
    enabled: auth.authenticated && auth.isAdmin,
  });

  if (!auth.authenticated || !auth.isAdmin) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <div className="rounded-[2px] border border-[#CB6363]/50 bg-[#0C120E] p-8">
          <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-[#CB6363]">
            <ShieldAlert className="h-4 w-4" />
            403 RESTRICTED OPERATOR INTERFACE
          </div>
          <h1 className="mt-3 font-display text-2xl font-semibold text-[#E5E9E4]">
            Administrator Authorization Required
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#8F9D93]">
            Operator actions are strictly enforced server-side against{" "}
            <code className="text-[#E5E9E4]">ADMIN_WALLET_ALLOWLIST</code> and the{" "}
            <code className="text-[#E5E9E4]">admin_users</code> table. Regular
            authenticated accounts cannot read or modify other users&apos; compute
            requests.
          </p>
        </div>
      </div>
    );
  }

  const handleSyncNow = async () => {
    if (!auth.csrfToken) return;
    setSyncing(true);
    setBanner(null);
    try {
      const res = await fetch("/api/market/sync", {
        method: "POST",
        headers: { "x-veyoph-csrf": auth.csrfToken },
        credentials: "include",
      });
      const json = await res.json();
      if (res.ok) {
        setBanner(
          `Market synchronization completed across 16 networks (${json.totalCount} total normalized offers): Vast.ai (${json.vastCount}), Runpod (${json.runpodCount}), Cudo (${json.cudoCount}), Vultr (${json.vultrCount}), Akash (${json.akashCount}), Lambda (${json.lambdaCount}), Crusoe (${json.crusoeCount}), Scaleway (${json.scalewayCount}), Hyperstack (${json.hyperstackCount}), Massed Compute (${json.massedcomputeCount}), Paperspace (${json.paperspaceCount}), Denvr (${json.denvrCount}), Verda (${json.verdaCount}), DigitalOcean (${json.digitaloceanCount}), Boost Run (${json.boostrunCount}), Shadeform Excess (${json.excesssupplyCount}).`
        );
        await queryClient.invalidateQueries({ queryKey: ["admin-requests"] });
      } else {
        setBanner(json?.error?.message || "Market refresh rejected.");
      }
    } finally {
      setSyncing(false);
    }
  };

  const handleStatusChange = async (
    requestId: string,
    status: DecryptedComputeRequestView["status"]
  ) => {
    if (!auth.csrfToken) return;
    const res = await fetch(`/api/admin/requests/${requestId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-veyoph-csrf": auth.csrfToken,
      },
      credentials: "include",
      body: JSON.stringify({
        status,
        summary: `Operator transitioned status to ${status}.`,
      }),
    });
    if (res.ok) {
      setBanner(`Updated request status to ${status}.`);
      await queryClient.invalidateQueries({ queryKey: ["admin-requests"] });
    }
  };

  const handleAttachOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRequestId || !auth.csrfToken) return;

    const res = await fetch(`/api/admin/requests/${selectedRequestId}/offers`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-veyoph-csrf": auth.csrfToken,
      },
      credentials: "include",
      body: JSON.stringify({
        provider,
        gpuModel,
        gpuCount: Number(gpuCount),
        vramPerGpuGb: Number(vramPerGpuGb),
        hourlyPriceUsd: Number(hourlyPriceUsd),
        totalEstimatedCostUsd: Number(totalEstimatedCostUsd),
        region,
        verifiedSourceUrl,
        operatorNotes,
      }),
    });

    const json = await res.json();
    if (!res.ok) {
      setBanner(json?.error?.message || "Failed to attach offer.");
      return;
    }

    setBanner("Verified provider offer attached and request marked offer_received.");
    setSelectedRequestId(null);
    setOperatorNotes("");
    await queryClient.invalidateQueries({ queryKey: ["admin-requests"] });
  };

  const requests = adminQuery.data?.requests ?? [];
  const providers = adminQuery.data?.providers ?? [];

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-[#26382D] pb-6 sm:flex-row sm:items-end">
        <div>
          <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-[#51B67C]">
            <ShieldCheck className="h-3.5 w-3.5" />
            AUTHORIZED OPERATOR CONSOLE
          </div>
          <h1 className="mt-2 font-display text-3xl font-semibold text-[#E5E9E4]">
            ADMINISTRATIVE DESK
          </h1>
        </div>

        <button
          type="button"
          onClick={() => void handleSyncNow()}
          disabled={syncing}
          className="inline-flex items-center gap-2 rounded-[2px] border border-[#16834B] bg-[#0C442C] px-4 py-2.5 font-mono text-xs uppercase text-[#E5E9E4] hover:bg-[#16834B] disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
          {syncing ? "Synchronizing..." : "Trigger Market Refresh"}
        </button>
      </div>

      {banner && (
        <div className="mt-4 rounded-[2px] border border-[#16834B] bg-[#101B14] px-4 py-2.5 font-mono text-xs text-[#E5E9E4]">
          {banner}
        </div>
      )}

      {/* Provider Synchronization Health */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {providers.map((p) => (
          <div
            key={p.provider}
            className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-4 font-mono text-xs"
          >
            <div className="flex items-center justify-between">
              <span className="uppercase text-[#E5E9E4]">
                {formatProviderName(p.provider)}
              </span>
              <span
                className={
                  p.status === "healthy" ? "text-[#51B67C]" : "text-[#CB6363]"
                }
              >
                {p.status.toUpperCase()}
              </span>
            </div>
            <div className="mt-2 text-[#8F9D93]">
              Active Offers: {p.offer_count} · Mode: {p.auth_mode}
            </div>
            <div className="mt-1 text-[11px] text-[#65736A]">
              Last Success: {p.last_succeeded_at || "None"}
            </div>
            {p.error_message && (
              <div className="mt-1 text-[11px] text-[#CB6363]">
                {p.error_message}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Submitted Compute Requests Queue */}
      <div className="mt-8 space-y-4">
        <h2 className="font-mono text-xs uppercase tracking-widest text-[#8F9D93]">
          Submitted Private Compute Requests ({requests.length})
        </h2>

        {requests.length === 0 ? (
          <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-8 text-center font-mono text-xs text-[#8F9D93]">
            No submitted requests in queue.
          </div>
        ) : (
          requests.map((req) => (
            <div
              key={req.id}
              className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 font-mono text-sm font-semibold text-[#E5E9E4]">
                    <span>
                      {req.requestCode} ·{" "}
                      <span className="text-[#51B67C] uppercase">{req.status}</span>
                    </span>
                    <span className="rounded-[2px] border border-[#146B45] bg-[#08110C] px-2 py-0.5 text-[10px] uppercase tracking-wider text-[#51B67C]">
                      {getTierSpecById(req.holderTier).code} ·{" "}
                      {getTierSpecById(req.holderTier).deskQueueLabel}
                    </span>
                    <span className="rounded-[2px] border border-[#26382D] bg-[#060907] px-2 py-0.5 text-[10px] uppercase tracking-wider text-[#E5E9E4]">
                      Rail:{" "}
                      {req.settlementAsset === "SPL"
                        ? tokenUnit
                        : req.settlementAsset}{" "}
                      · Fee: {formatBpsPercent(req.deskFeeBps)}
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-xs text-[#65736A]">
                    Requester: {req.ownerWallet} · Verified Snapshot:{" "}
                    {formatTokenAmount(req.verifiedSplBalance)} {tokenUnit}
                  </div>
                  <div className="mt-2 text-sm text-[#E5E9E4]">
                    {req.gpuCount}x {req.preferredGpuModel} · &gt;={req.minVramGb}{" "}
                    GB VRAM · {req.rentalDurationHours}h · Start{" "}
                    {req.preferredStartDate}
                  </div>
                  <div className="mt-1 font-mono text-xs text-[#8F9D93]">
                    {req.budgetMode === "client_sealed" ? (
                      <>
                        Zero-Knowledge Commitment:{" "}
                        <span className="text-[#51B67C]">
                          {req.budgetCommitment
                            ? `${req.budgetCommitment.slice(0, 14)}...${req.budgetCommitment.slice(-8)}`
                            : "cseal:v1"}
                        </span>{" "}
                        (Client-Sealed · Operator &amp; Supplier Blind)
                      </>
                    ) : (
                      <>
                        Disclosed Ceiling:{" "}
                        {req.maxBudgetUsd !== null
                          ? `$${req.maxBudgetUsd.toFixed(2)}`
                          : "Encrypted"}{" "}
                        (
                        {req.hideMaxBudget
                          ? "DO NOT DISCLOSE TO SUPPLIER"
                          : "Supplier disclosable"}
                        )
                      </>
                    )}
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-[#65736A]">
                    Authorized Supplier Fields:{" "}
                    {req.authorizedSupplierFields.join(", ")}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label={`Update status for ${req.requestCode}`}
                    value={req.status}
                    onChange={(e) =>
                      void handleStatusChange(
                        req.id,
                        e.target.value as DecryptedComputeRequestView["status"]
                      )
                    }
                    className="rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1.5 font-mono text-xs text-[#E5E9E4]"
                  >
                    <option value="submitted">submitted</option>
                    <option value="under_review">under_review</option>
                    <option value="offer_received">offer_received</option>
                    <option value="accepted">accepted</option>
                    <option value="closed">closed</option>
                    <option value="cancelled">cancelled</option>
                  </select>

                  <button
                    type="button"
                    onClick={() =>
                      setSelectedRequestId((prev) =>
                        prev === req.id ? null : req.id
                      )
                    }
                    className="rounded-[2px] border border-[#16834B] bg-[#16834B] px-3 py-1.5 font-mono text-xs font-medium uppercase text-[#060907] hover:bg-[#51B67C]"
                  >
                    {selectedRequestId === req.id ? "Cancel" : "Attach Verified Quote"}
                  </button>
                </div>
              </div>

              {selectedRequestId === req.id && (
                <form
                  onSubmit={handleAttachOffer}
                  className="mt-5 grid gap-3 border-t border-[#26382D] pt-4 sm:grid-cols-3"
                >
                  <div>
                    <label className="block font-mono text-[10px] uppercase text-[#8F9D93]">
                      Provider
                    </label>
                    <input
                      type="text"
                      required
                      value={provider}
                      onChange={(e) => setProvider(e.target.value)}
                      className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1.5 font-mono text-xs text-[#E5E9E4]"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-[10px] uppercase text-[#8F9D93]">
                      GPU Model
                    </label>
                    <input
                      type="text"
                      required
                      value={gpuModel}
                      onChange={(e) => setGpuModel(e.target.value)}
                      className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1.5 font-mono text-xs text-[#E5E9E4]"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-[10px] uppercase text-[#8F9D93]">
                      GPU Count / VRAM (GB)
                    </label>
                    <div className="mt-1 flex gap-2">
                      <input
                        type="number"
                        min={1}
                        required
                        value={gpuCount}
                        onChange={(e) => setGpuCount(Number(e.target.value))}
                        className="w-1/2 rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1.5 font-mono text-xs text-[#E5E9E4]"
                      />
                      <input
                        type="number"
                        min={4}
                        required
                        value={vramPerGpuGb}
                        onChange={(e) => setVramPerGpuGb(Number(e.target.value))}
                        className="w-1/2 rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1.5 font-mono text-xs text-[#E5E9E4]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-mono text-[10px] uppercase text-[#8F9D93]">
                      Hourly Total (USD)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={hourlyPriceUsd}
                      onChange={(e) => setHourlyPriceUsd(e.target.value)}
                      className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1.5 font-mono text-xs text-[#E5E9E4]"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-[10px] uppercase text-[#8F9D93]">
                      Estimated Total (USD)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={totalEstimatedCostUsd}
                      onChange={(e) => setTotalEstimatedCostUsd(e.target.value)}
                      className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1.5 font-mono text-xs text-[#E5E9E4]"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-[10px] uppercase text-[#8F9D93]">
                      Region
                    </label>
                    <input
                      type="text"
                      required
                      value={region}
                      onChange={(e) => setRegion(e.target.value)}
                      className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1.5 font-mono text-xs text-[#E5E9E4]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-mono text-[10px] uppercase text-[#8F9D93]">
                      Verified Source URL (HTTPS)
                    </label>
                    <input
                      type="url"
                      required
                      value={verifiedSourceUrl}
                      onChange={(e) => setVerifiedSourceUrl(e.target.value)}
                      className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1.5 font-mono text-xs text-[#E5E9E4]"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-[10px] uppercase text-[#8F9D93]">
                      Operator Notes (Encrypted)
                    </label>
                    <input
                      type="text"
                      value={operatorNotes}
                      onChange={(e) => setOperatorNotes(e.target.value)}
                      className="mt-1 w-full rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1.5 font-mono text-xs text-[#E5E9E4]"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <button
                      type="submit"
                      className="rounded-[2px] border border-[#16834B] bg-[#16834B] px-4 py-2 font-mono text-xs font-medium uppercase text-[#060907] hover:bg-[#51B67C]"
                    >
                      Save & Send Verified Offer to Requester
                    </button>
                  </div>
                </form>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
