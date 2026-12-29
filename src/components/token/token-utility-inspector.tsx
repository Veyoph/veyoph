"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  Check,
  Coins,
  Copy,
  RefreshCw,
  Search,
  ShieldCheck,
} from "lucide-react";
import {
  useAuthSession,
  useSolanaWallet,
} from "@/components/providers/app-providers";
import { isValidSolanaAddress, shortenSolanaAddress } from "@/lib/solana";
import { resolveLiveTokenConfig } from "@/lib/token";
import {
  computeEffectiveDeskFee,
  formatBpsPercent,
  formatTokenAmount,
  SETTLEMENT_ASSET_META,
  SETTLEMENT_ASSETS,
  VEYOPH_TIERS,
  type HolderTierId,
  type SettlementAsset,
  type WalletTokenStanding,
} from "@/lib/token-utility";

export function TokenUtilityInspector({
  buyUrl,
  contractAddress,
}: {
  buyUrl: string;
  contractAddress: string;
}) {
  const wallet = useSolanaWallet();
  const auth = useAuthSession();
  const liveToken = resolveLiveTokenConfig();
  const tokenUnit = liveToken.ticker || "SPL";

  const [lookupInput, setLookupInput] = useState<string>("");
  const [inspectedStanding, setInspectedStanding] =
    useState<WalletTokenStanding | null>(null);
  const [inspecting, setInspecting] = useState<boolean>(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [sampleBudgetUsd, setSampleBudgetUsd] = useState<string>("12000");
  const [settlementAsset, setSettlementAsset] =
    useState<SettlementAsset>("SPL");
  const [simulatedTierOverride, setSimulatedTierOverride] =
    useState<HolderTierId | null>(null);
  const [copiedHeader, setCopiedHeader] = useState<boolean>(false);

  useEffect(() => {
    const activeAddr =
      auth.walletAddress || (wallet.isConnected ? wallet.address : "");
    if (activeAddr && !lookupInput) {
      setLookupInput(activeAddr);
    }
  }, [wallet.address, auth.walletAddress, wallet.isConnected, lookupInput]);

  const displayedStanding = inspectedStanding ?? auth.tokenStanding;
  const activeTierId: HolderTierId =
    simulatedTierOverride ?? displayedStanding?.tier.id ?? "open";
  const activeTierSpec = useMemo(
    () => VEYOPH_TIERS.find((t) => t.id === activeTierId) ?? VEYOPH_TIERS[0]!,
    [activeTierId]
  );

  const feeSim = useMemo(() => {
    const num = Number(sampleBudgetUsd);
    return computeEffectiveDeskFee({
      tierId: activeTierId,
      settlementAsset,
      budgetUsd: Number.isFinite(num) && num > 0 ? num : null,
    });
  }, [activeTierId, sampleBudgetUsd, settlementAsset]);

  const handleInspectAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = lookupInput.trim();
    if (!isValidSolanaAddress(target)) {
      setLookupError("Enter a valid Base58 Solana wallet address.");
      return;
    }

    setInspecting(true);
    setLookupError(null);
    setSimulatedTierOverride(null);

    try {
      const res = await fetch(
        `/api/token/standing?address=${encodeURIComponent(target)}&refresh=1`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok || !json.standing) {
        setLookupError(
          json?.error?.message || "Unable to query Solana Mainnet RPC."
        );
        return;
      }
      setInspectedStanding(json.standing as WalletTokenStanding);
    } catch {
      setLookupError("Network error while querying Solana Mainnet RPC.");
    } finally {
      setInspecting(false);
    }
  };

  const handleCopyAgentHeader = async () => {
    const target =
      displayedStanding?.walletAddress ||
      lookupInput.trim() ||
      "YourSolanaBase58Wallet";
    await navigator.clipboard.writeText(`X-Veyoph-Wallet: ${target}`);
    setCopiedHeader(true);
    setTimeout(() => setCopiedHeader(false), 1800);
  };

  return (
    <div className="mt-8 grid gap-6 lg:grid-cols-12">
      {/* Left: Live On-Chain Balance & Standing Inspector */}
      <div className="plate-corners plate-card-obsidian rounded-[2px] border border-[#146B45] p-6 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#26382D] pb-4">
          <div className="inline-flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#51B67C]">
            <ShieldCheck className="h-4 w-4" />
            Live Solana Mainnet SPL Balance Inspector
          </div>
          {!wallet.isConnected && (
            <button
              type="button"
              onClick={() => wallet.openConnectModal()}
              className="rounded-[2px] border border-[#16834B] bg-[#0C442C] px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider text-[#E5E9E4] hover:bg-[#16834B]"
            >
              Connect Wallet
            </button>
          )}
        </div>

        <form
          onSubmit={handleInspectAddress}
          className="mt-4 flex flex-col gap-2.5 sm:flex-row"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#65736A]" />
            <input
              type="text"
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
              placeholder={`Paste any Solana Base58 wallet to verify ${tokenUnit} balance`}
              aria-label="Solana wallet address"
              className="w-full rounded-[2px] border border-[#26382D] bg-[#060907] py-2.5 pl-9 pr-3 font-mono text-xs text-[#E5E9E4] placeholder:text-[#65736A]"
            />
          </div>
          <button
            type="submit"
            disabled={inspecting}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[2px] border border-[#16834B] bg-[#16834B] px-4 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#060907] hover:bg-[#51B67C] disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${inspecting ? "animate-spin" : ""}`}
            />
            {inspecting ? "Querying RPC..." : "Verify On-Chain"}
          </button>
        </form>

        {lookupError && (
          <div className="mt-3 rounded-[2px] border border-[#CB6363]/60 bg-[#180d0d] px-3 py-2 font-mono text-xs text-[#CB6363]">
            {lookupError}
          </div>
        )}

        <div className="mt-5 rounded-[2px] border border-[#26382D] bg-[#060907] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-widest text-[#65736A]">
                {displayedStanding
                  ? displayedStanding.stakedBalanceTokens > 0
                    ? `Total Standing (${shortenSolanaAddress(displayedStanding.walletAddress)} · Wallet + Staked)`
                    : `Verified Balance (${shortenSolanaAddress(displayedStanding.walletAddress)})`
                  : "On-Chain Standing"}
              </div>
              <div className="mt-1 font-display text-2xl font-semibold text-[#E5E9E4] tabular-nums">
                {displayedStanding
                  ? `${displayedStanding.balanceFormatted} ${tokenUnit}`
                  : `0 ${tokenUnit}`}
              </div>
              {displayedStanding && displayedStanding.stakedBalanceTokens > 0 && (
                <div className="mt-1 font-mono text-[11px] text-[#51B67C] tabular-nums">
                  Wallet: {displayedStanding.walletBalanceFormatted} {tokenUnit}{" "}
                  · Staked: {displayedStanding.stakedBalanceFormatted}{" "}
                  {tokenUnit}
                </div>
              )}
            </div>

            <div className="text-right">
              <div className="font-mono text-[10px] uppercase tracking-widest text-[#65736A]">
                Unlocked Tier
              </div>
              <div className="mt-1 inline-flex items-center gap-1.5 rounded-[2px] border border-[#16834B] bg-[#0C442C]/60 px-2.5 py-1 font-mono text-xs font-semibold uppercase tracking-wider text-[#51B67C]">
                <Coins className="h-3.5 w-3.5" />
                {displayedStanding?.tier.code ?? "TIER 00"} ·{" "}
                {displayedStanding?.tier.label ?? "Open Access"}
              </div>
            </div>
          </div>

          <div className="mt-4">
            <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#8F9D93]">
              <span>Progress to Next Tier</span>
              <span className="tabular-nums">
                {displayedStanding?.nextTier
                  ? `${formatTokenAmount(displayedStanding.tokensToNextTier)} ${tokenUnit} needed for ${displayedStanding.nextTier.label}`
                  : displayedStanding
                    ? "Institutional Clearing Active (Max Tier)"
                    : `100,000 ${tokenUnit} unlocks Verified Holder`}
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-[1px] bg-[#101B14]">
              <div
                className="h-full bg-[#51B67C] transition-all"
                style={{
                  width: `${displayedStanding?.progressToNextPct ?? 0}%`,
                }}
              />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#26382D] pt-3 font-mono text-[11px]">
            <button
              type="button"
              onClick={() => void handleCopyAgentHeader()}
              className="inline-flex items-center gap-1.5 text-[#51B67C] hover:underline"
            >
              {copiedHeader ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedHeader
                ? "Copied X-Veyoph-Wallet Header"
                : "Copy X-Veyoph-Wallet Header for Agent API"}
            </button>
            {contractAddress && (
              <span className="text-[10px] text-[#65736A]">
                Mint: {shortenSolanaAddress(contractAddress, 6)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Right: Interactive OTC Compute Fee Rebate & Throughput Simulator */}
      <div className="plate-corners surface-emerald-deep rounded-[2px] border border-[#146B45] p-6 lg:col-span-5">
        <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#51B67C]">
          Deterministic OTC Fee &amp; Quota Simulator
        </div>
        <h3 className="mt-1.5 font-display text-xl font-semibold text-[#E5E9E4]">
          Model Cluster Savings &amp; Throughput
        </h3>

        <div className="mt-4 space-y-3.5">
          <div>
            <span className="block font-mono text-[10px] uppercase tracking-wider text-[#E5E9E4]/75">
              Preview Tier Standing
            </span>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {VEYOPH_TIERS.map((t) => {
                const selected = activeTierId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSimulatedTierOverride(t.id)}
                    className={`rounded-[2px] border px-2 py-1.5 font-mono text-[10px] uppercase tracking-wider transition-colors ${
                      selected
                        ? "border-[#51B67C] bg-[#16834B] font-semibold text-[#060907]"
                        : "border-[#146B45] bg-[#060907]/80 text-[#E5E9E4] hover:border-[#51B67C]"
                    }`}
                  >
                    {t.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="sim-budget-usd"
                className="block font-mono text-[10px] uppercase tracking-wider text-[#E5E9E4]/75"
              >
                Cluster Allocation (USD)
              </label>
              <input
                id="sim-budget-usd"
                type="number"
                min={100}
                step={100}
                value={sampleBudgetUsd}
                onChange={(e) => setSampleBudgetUsd(e.target.value)}
                className="mt-1 w-full rounded-[2px] border border-[#146B45] bg-[#060907] px-3 py-2 font-mono text-xs text-[#E5E9E4] tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="sim-settlement-rail"
                className="block font-mono text-[10px] uppercase tracking-wider text-[#E5E9E4]/75"
              >
                Settlement Rail
              </label>
              <select
                id="sim-settlement-rail"
                value={settlementAsset}
                onChange={(e) =>
                  setSettlementAsset(e.target.value as SettlementAsset)
                }
                className="mt-1 w-full rounded-[2px] border border-[#146B45] bg-[#060907] px-2.5 py-2 font-mono text-xs text-[#E5E9E4]"
              >
                {SETTLEMENT_ASSETS.map((a) => (
                  <option key={a} value={a}>
                    {a === "SPL"
                      ? `${tokenUnit} (${SETTLEMENT_ASSET_META[a].networkLabel})`
                      : `${SETTLEMENT_ASSET_META[a].shortLabel} (${SETTLEMENT_ASSET_META[a].networkLabel})`}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2 rounded-[2px] border border-[#146B45] bg-[#060907]/90 p-3.5 font-mono text-xs">
            <div className="flex justify-between">
              <span className="text-[#8F9D93]">Minimum Holding</span>
              <span className="text-[#E5E9E4] tabular-nums">
                {formatTokenAmount(activeTierSpec.minTokens)} {tokenUnit}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8F9D93]">Desk Queue Priority</span>
              <span className="text-[#51B67C]">
                {activeTierSpec.deskQueueLabel}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8F9D93]">Effective OTC Fee</span>
              <span className="font-semibold text-[#51B67C] tabular-nums">
                {formatBpsPercent(feeSim.effectiveFeeBps)}
                {feeSim.effectiveFeeUsd !== null
                  ? ` ($${feeSim.effectiveFeeUsd.toFixed(2)})`
                  : ""}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8F9D93]">Fee Rebate Saved</span>
              <span className="text-[#E5E9E4] tabular-nums">
                {feeSim.savedUsd !== null
                  ? `$${feeSim.savedUsd.toFixed(2)} USD`
                  : "$0.00 USD"}
              </span>
            </div>
            <div className="flex justify-between border-t border-[#26382D] pt-2">
              <span className="text-[#8F9D93]">AI Broker / Agent API</span>
              <span className="text-[#E5E9E4] tabular-nums">
                {activeTierSpec.brokerLimit15m}/15m ·{" "}
                {activeTierSpec.agentReadRpm} RPM
              </span>
            </div>
          </div>

          {buyUrl && (
            <a
              href={buyUrl}
              target="_blank"
              rel="noopener"
              className="inline-flex w-full items-center justify-center gap-2 rounded-[2px] border border-[#51B67C] bg-[#16834B] px-4 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#060907] transition-colors hover:bg-[#51B67C]"
            >
              {liveToken.buyLabel || `Acquire ${tokenUnit}`}
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
