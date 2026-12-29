"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Check,
  Clock,
  Copy,
  FileCheck2,
  Loader2,
  Plus,
  RefreshCw,
  Server,
  Trash2,
} from "lucide-react";
import { useAuthSession } from "@/components/providers/app-providers";
import { ReceiptInspectorModal } from "@/components/receipts/receipt-inspector-modal";
import { ExtendRentalModal } from "@/components/rentals/extend-rental-modal";
import type { VastRentalView } from "@/lib/rentals/service";
import { resolveLiveTokenConfig } from "@/lib/token";

function rentalStatusBadge(status: VastRentalView["status"]): string {
  switch (status) {
    case "running":
      return "border-[#16834B] bg-[#0C442C]/70 text-[#51B67C]";
    case "provisioning":
    case "payment_verified":
      return "border-[#51B67C]/60 bg-[#101B14] text-[#E5E9E4]";
    case "failed_credit_owed":
      return "border-[#CB9A4B] bg-[#171209] text-[#E5C07B]";
    default:
      return "border-[#26382D] bg-[#060907] text-[#65736A]";
  }
}

export function ActiveRentalsPanel() {
  const auth = useAuthSession();
  const queryClient = useQueryClient();
  const liveToken = resolveLiveTokenConfig();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [extendingRental, setExtendingRental] =
    useState<VastRentalView | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const rentalsQuery = useQuery<{ rentals: VastRentalView[] }>({
    queryKey: ["user-vast-rentals", auth.walletAddress],
    queryFn: async () => {
      const res = await fetch("/api/rentals", { credentials: "include" });
      if (!res.ok) throw new Error("Unable to load Vast.ai crypto rentals");
      return res.json();
    },
    enabled: auth.authenticated,
    refetchInterval: (query) => {
      const list = query.state.data?.rentals ?? [];
      const hasBooting = list.some(
        (r) => r.status === "provisioning" || r.status === "payment_verified"
      );
      return hasBooting ? 8_000 : false;
    },
  });

  const rentals = rentalsQuery.data?.rentals ?? [];

  const handleRefreshInstance = async (rentalId: string) => {
    setBusyId(rentalId);
    setBanner(null);
    try {
      const res = await fetch(`/api/rentals/${rentalId}`, {
        credentials: "include",
      });
      if (res.ok) {
        await queryClient.invalidateQueries({
          queryKey: ["user-vast-rentals", auth.walletAddress],
        });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDestroyInstance = async (rentalId: string, rentalCode: string) => {
    if (!auth.csrfToken) return;
    setBusyId(rentalId);
    setBanner(null);
    try {
      const res = await fetch(`/api/rentals/${rentalId}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-veyoph-csrf": auth.csrfToken,
        },
        credentials: "include",
        body: JSON.stringify({ action: "destroy" }),
      });
      const json = await res.json();
      if (!res.ok) {
        setBanner(
          json?.error?.message || "Unable to terminate Vast.ai instance."
        );
        return;
      }
      setBanner(`Terminated GPU rental ${rentalCode}.`);
      await queryClient.invalidateQueries({
        queryKey: ["user-vast-rentals", auth.walletAddress],
      });
    } finally {
      setBusyId(null);
    }
  };

  if (rentalsQuery.isLoading) {
    return (
      <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-8 font-mono text-xs text-[#8F9D93]">
        Loading Vast.ai crypto instances...
      </div>
    );
  }

  if (rentals.length === 0) {
    return (
      <div className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-10 text-center">
        <Server className="mx-auto h-7 w-7 text-[#51B67C]" />
        <p className="mt-3 font-display text-lg font-semibold text-[#E5E9E4]">
          No Active Crypto GPU Rentals Yet
        </p>
        <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[#8F9D93]">
          Select any Vast.ai or Vultr Cloud GPU offer in the Public Market
          terminal and click{" "}
          <strong className="text-[#E5E9E4]">Rent Crypto</strong> to pay in{" "}
          {liveToken.isLaunched
            ? `${liveToken.ticker}, NVDAx, USDC, or SOL`
            : "USDC, SOL, or NVDAx"}{" "}
          on Solana Mainnet with direct SSH access and zero-downtime live lease
          extensions.
        </p>
        <Link
          href="/market"
          className="mt-5 inline-flex items-center gap-1.5 rounded-[2px] border border-[#16834B] bg-[#16834B] px-4 py-2 font-mono text-xs font-semibold uppercase tracking-wider text-[#060907] hover:bg-[#51B67C]"
        >
          Browse Crypto GPUs
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {banner && (
        <div className="rounded-[2px] border border-[#16834B] bg-[#08130D] px-4 py-2.5 font-mono text-xs text-[#E5E9E4]">
          {banner}
        </div>
      )}

      {rentals.map((r) => {
        const isActive =
          r.status === "running" ||
          r.status === "provisioning" ||
          r.status === "payment_verified" ||
          r.status === "stopped";
        const expMs = r.leaseExpiresAt ? Date.parse(r.leaseExpiresAt) : null;
        const remainingMs =
          expMs !== null && Number.isFinite(expMs) ? expMs - nowMs : null;
        const canExtend =
          isActive &&
          Boolean(r.vastInstanceId) &&
          r.durationHours < 720 &&
          (remainingMs === null || remainingMs > 0);
        const remainingMins =
          remainingMs !== null && remainingMs > 0
            ? Math.max(1, Math.floor(remainingMs / 60_000))
            : null;
        const isLowTime = remainingMins !== null && remainingMins <= 20;

        return (
          <div
            key={r.id}
            className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#26382D] pb-3.5">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-[#51B67C]">
                    {r.rentalCode}
                  </span>
                  <span
                    className={`rounded-[2px] border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider ${rentalStatusBadge(
                      r.status
                    )}`}
                  >
                    {r.status}
                  </span>
                  {r.vastInstanceId && (
                    <span className="font-mono text-[11px] text-[#8F9D93]">
                      {r.provider === "vultr" ? "Vultr" : "Vast"} #{r.vastInstanceId}
                    </span>
                  )}
                  {r.extensionsCount > 0 && (
                    <span className="rounded-[2px] border border-[#16834B]/70 bg-[#0B2216] px-2 py-0.5 font-mono text-[10px] text-[#51B67C]">
                      Extended +{r.extendedHours}h ({r.extensionsCount}x)
                    </span>
                  )}
                  {isActive && remainingMins !== null && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-0.5 font-mono text-[10px] ${
                        isLowTime
                          ? "border-[#CB9A4B]/70 bg-[#1B1408] text-[#E5C07B]"
                          : "border-[#26382D] bg-[#060907] text-[#B6C5BC]"
                      }`}
                    >
                      <Clock className="h-2.5 w-2.5" />
                      {remainingMins >= 60
                        ? `${Math.floor(remainingMins / 60)}h ${remainingMins % 60}m left`
                        : `${remainingMins}m left`}
                    </span>
                  )}
                </div>
                <h3 className="mt-1 font-display text-lg font-semibold text-[#E5E9E4]">
                  {r.gpuCount}x {r.gpuModel} · {r.vramPerGpuGb} GB VRAM (
                  {r.region})
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                {canExtend && (
                  <button
                    type="button"
                    onClick={() => {
                      setBanner(null);
                      setExtendingRental(r);
                    }}
                    disabled={busyId === r.id}
                    className="inline-flex items-center gap-1 rounded-[2px] border border-[#16834B] bg-[#51B67C] px-3 py-1.5 text-[11px] font-semibold text-[#060907] hover:bg-[#66CE90]"
                  >
                    <Plus className="h-3 w-3" />
                    {r.isFreeTrial ? "Upgrade / Extend" : "Extend Hours"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setReceiptUrl(`/api/rentals/${r.id}/receipt`)}
                  className="inline-flex items-center gap-1 rounded-[2px] border border-[#16834B] bg-[#0C442C] px-3 py-1.5 text-[11px] text-[#E5E9E4] hover:bg-[#16834B] hover:text-[#060907]"
                >
                  <FileCheck2 className="h-3 w-3" />
                  Signed Receipt
                </button>
                {isActive && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleRefreshInstance(r.id)}
                      disabled={busyId === r.id}
                      className="inline-flex items-center gap-1 rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-1.5 text-[11px] text-[#E5E9E4] hover:border-[#51B67C]"
                    >
                      {busyId === r.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3 w-3" />
                      )}
                      Refresh SSH
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleDestroyInstance(r.id, r.rentalCode)
                      }
                      disabled={busyId === r.id}
                      className="inline-flex items-center gap-1 rounded-[2px] border border-[#CB6363]/60 bg-[#1A0D0D] px-3 py-1.5 text-[11px] text-[#E5A4A4] hover:border-[#CB6363]"
                    >
                      <Trash2 className="h-3 w-3" />
                      Destroy
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="mt-3.5 grid gap-3 font-mono text-xs sm:grid-cols-4">
              <div>
                <span className="text-[10px] uppercase text-[#65736A]">
                  Crypto Settlement
                </span>
                <div className="mt-0.5 text-[#E5E9E4] tabular-nums">
                  {r.isFreeTrial || r.paymentAsset === "FREE" ? (
                    <span className="text-[#7EF0AE]">1h Free Trial ($0.00)</span>
                  ) : (
                    <>
                      {r.paymentAmountFormatted} {r.paymentSymbol} ($
                      {r.totalUsd.toFixed(2)})
                    </>
                  )}
                </div>
              </div>
              <div>
                <span className="text-[10px] tracking-wider text-[#65736A]">
                  {r.templateSession ? "AI Stack & Disk" : "Container & Disk"}
                </span>
                <div className="mt-0.5 truncate text-[#E5E9E4]">
                  {r.templateSession
                    ? `${r.templateSession.shortName} · ${r.diskGb} GB`
                    : `${r.diskGb} GB · ${r.resolvedContainerImage || r.dockerImage}`}
                </div>
              </div>
              <div>
                <span className="text-[10px] uppercase text-[#65736A]">
                  Prepaid Lease Window
                </span>
                <div className="mt-0.5 text-[#E5E9E4]">
                  {r.durationHours}h
                  {r.leaseExpiresAt
                    ? ` (ends ${r.leaseExpiresAt.slice(11, 16)} UTC)`
                    : ""}
                </div>
              </div>
              <div>
                <span className="text-[10px] uppercase text-[#65736A]">
                  Solana Receipt
                </span>
                <div className="mt-0.5">
                  {r.explorerTxUrl ? (
                    <a
                      href={r.explorerTxUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#51B67C] hover:underline"
                    >
                      {r.txHash?.slice(0, 10)}...
                      <ArrowUpRight className="h-3 w-3" />
                    </a>
                  ) : r.isFreeTrial || r.paymentAsset === "FREE" ? (
                    <span className="text-[#51B67C]">Gasless SIWS · Free Trial</span>
                  ) : (
                    <span className="text-[#65736A]">Unpaid Quote</span>
                  )}
                </div>
              </div>
            </div>

            {r.sshCommand && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[#16834B] bg-[#060907] px-3.5 py-2.5 font-mono text-xs">
                <code className="overflow-x-auto text-[#51B67C]">
                  {r.sshCommand}
                </code>
                <div className="flex items-center gap-2">
                  {r.jupyterUrl && (
                    <a
                      href={r.jupyterUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-[2px] border border-[#26382D] bg-[#0C120E] px-2.5 py-1 text-[11px] text-[#E5E9E4] hover:border-[#51B67C]"
                    >
                      JupyterLab
                      <ArrowUpRight className="h-3 w-3" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(r.sshCommand!);
                      setCopiedId(r.id);
                      setTimeout(() => setCopiedId(null), 2000);
                    }}
                    className="inline-flex items-center gap-1 rounded-[2px] border border-[#16834B] bg-[#0C442C] px-2.5 py-1 text-[11px] text-[#E5E9E4] hover:bg-[#16834B]"
                  >
                    {copiedId === r.id ? (
                      <Check className="h-3 w-3 text-[#51B67C]" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copiedId === r.id ? "Copied" : "Copy SSH"}
                  </button>
                </div>
              </div>
            )}

            {r.modelLocalDir && r.hfRepo && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[#1E4530] bg-[#07110B] px-3.5 py-2 font-mono text-xs">
                <span className="text-[#C5CEC8]">
                  <strong className="text-[#51B67C]">Hugging Face Auto-Pull:</strong>{" "}
                  {r.hfRepo} ({r.modelLocalDir})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(r.modelLocalDir!);
                    setCopiedId(`${r.id}:hfdir`);
                    setTimeout(() => setCopiedId(null), 1800);
                  }}
                  className="text-[11px] text-[#51B67C] hover:underline"
                >
                  {copiedId === `${r.id}:hfdir` ? "Copied Path" : "Copy Model Path"}
                </button>
              </div>
            )}

            {r.templateSession && r.templateSession.servicePort && (
              <div className="mt-3 space-y-2 rounded-[2px] border border-[#1E4530] bg-[#07110B] p-3.5 font-mono text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#51B67C]">
                    {r.templateSession.templateName} ({r.templateSession.badge}) ·{" "}
                    <span className="font-normal text-[#C5CEC8]">
                      {r.templateSession.modelLabel}
                    </span>
                  </span>
                  <span className="text-[11px] text-[#8F9D93]">
                    {r.templateSession.logTailCommand}
                  </span>
                </div>

                {r.templateSession.publicServiceUrl && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] bg-[#050806] px-3 py-1.5">
                    <span className="overflow-x-auto text-[#51B67C]">
                      {r.templateSession.publicServiceUrl}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(
                          r.templateSession!.publicServiceUrl!
                        );
                        setCopiedId(`${r.id}:pub`);
                        setTimeout(() => setCopiedId(null), 1800);
                      }}
                      className="text-[11px] text-[#E5E9E4] hover:text-[#51B67C]"
                    >
                      {copiedId === `${r.id}:pub` ? "Copied" : "Copy API URL"}
                    </button>
                  </div>
                )}

                {r.templateSession.sshTunnelCommand && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] bg-[#050806] px-3 py-1.5">
                    <span className="overflow-x-auto text-[#C5CEC8]">
                      {r.templateSession.sshTunnelCommand}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(
                          r.templateSession!.sshTunnelCommand!
                        );
                        setCopiedId(`${r.id}:tun`);
                        setTimeout(() => setCopiedId(null), 1800);
                      }}
                      className="text-[11px] text-[#51B67C] hover:underline"
                    >
                      {copiedId === `${r.id}:tun`
                        ? "Copied Tunnel"
                        : `Copy Tunnel (${r.templateSession.localServiceUrl})`}
                    </button>
                  </div>
                )}

                {r.templateSession.apiKey && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8F9D93]">
                    <span>
                      Bearer / Token Key:{" "}
                      <code className="text-[#E5E9E4]">
                        {r.templateSession.apiKey}
                      </code>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(
                          r.templateSession!.apiKey!
                        );
                        setCopiedId(`${r.id}:key`);
                        setTimeout(() => setCopiedId(null), 1800);
                      }}
                      className="text-[#51B67C] hover:underline"
                    >
                      {copiedId === `${r.id}:key` ? "Copied Key" : "Copy Key"}
                    </button>
                  </div>
                )}
              </div>
            )}

            {r.statusReason && (
              <div className="mt-3 font-mono text-[11px] text-[#8F9D93]">
                {r.statusReason}
              </div>
            )}
          </div>
        );
      })}

      <ReceiptInspectorModal
        endpointUrl={receiptUrl}
        onClose={() => setReceiptUrl(null)}
      />

      <ExtendRentalModal
        rental={extendingRental}
        onClose={() => setExtendingRental(null)}
        onExtended={(updatedRental) => {
          setBanner(
            `Extended ${updatedRental.rentalCode} in place without reboot (${updatedRental.durationHours}h total).`
          );
          void queryClient.invalidateQueries({
            queryKey: ["user-vast-rentals", auth.walletAddress],
          });
        }}
      />
    </div>
  );
}
