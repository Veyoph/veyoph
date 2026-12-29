"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";
import {
  useAuthSession,
  useSolanaWallet,
} from "@/components/providers/app-providers";
import { useUiMode } from "@/components/providers/ui-mode-provider";
import {
  shortenSolanaAddress,
  solscanAccountUrl,
  solscanTokenUrl,
  solscanTxUrl,
} from "@/lib/solana";
import {
  OPEN_MARKET_BUYBACK_LEDGER,
  VEYOPH_STAKING_CONTRACT_ADDRESS,
  VEYOPH_STAKING_VAULT_ADDRESS,
} from "@/lib/staking/constants";
import {
  computeMaxStakeAmountWithDustGuard,
  computePercentageAmount,
  formatCountdownDuration,
  safeParseTokenInput,
} from "@/lib/staking/math";
import type { StakingSnapshotResponse } from "@/lib/staking/service";
import { resolveLiveTokenConfig } from "@/lib/token";
import {
  atomicUnitsToTokensNumber,
  formatBpsPercent,
  formatTokenAmount,
  resolveTierForBalance,
} from "@/lib/token-utility";

function formatHeadlineApr(apr: number): string {
  if (!Number.isFinite(apr) || apr <= 0) return "0.0%";
  if (apr >= 100) {
    return `${Math.round(apr)}%`;
  }
  return `${apr.toFixed(1)}%`;
}

export function StakingTerminal({
  initialSnapshot,
}: {
  initialSnapshot: StakingSnapshotResponse;
}) {
  const wallet = useSolanaWallet();
  const auth = useAuthSession();
  const { isLite } = useUiMode();
  const liveToken = resolveLiveTokenConfig();
  const tokenUnit = liveToken.ticker || initialSnapshot.ticker || "SPL";

  const [snapshot, setSnapshot] =
    useState<StakingSnapshotResponse>(initialSnapshot);
  const [refreshing, setRefreshing] = useState(false);

  const [activeTab, setActiveTab] = useState<"stake" | "unstake">("stake");
  const [stakeInput, setStakeInput] = useState("");
  const [dustGuardNoteVisible, setDustGuardNoteVisible] = useState(false);
  const [unstakeInput, setUnstakeInput] = useState("");

  const [txBusyStep, setTxBusyStep] = useState<string | null>(null);
  const [txError, setTxError] = useState<string | null>(null);
  const [lastTxSig, setLastTxSig] = useState<string | null>(null);
  const [lastTxLabel, setLastTxLabel] = useState<string | null>(null);

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const stakingProgramId =
    snapshot.contractAddress || VEYOPH_STAKING_CONTRACT_ADDRESS;
  const vaultAddress = snapshot.vaultAddress || VEYOPH_STAKING_VAULT_ADDRESS;
  const tokenMint = liveToken.ca || snapshot.tokenAddress;
  const activeWallet = wallet.address || auth.walletAddress || "";

  useEffect(() => {
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 500);
    return () => clearInterval(id);
  }, []);

  const copyValue = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const syncAllOnChainState = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/v1/staking?refresh=1", {
        cache: "no-store",
      });
      if (res.ok) {
        const data = (await res.json()) as StakingSnapshotResponse;
        setSnapshot(data);
      }
      if (auth.authenticated) {
        await auth.refreshTokenStanding();
      }
    } catch {
      /* Preserve latest snapshot on transient network hiccup */
    } finally {
      setRefreshing(false);
    }
  }, [auth]);

  useEffect(() => {
    const interval = setInterval(() => {
      void syncAllOnChainState();
    }, 20_000);
    return () => clearInterval(interval);
  }, [syncAllOnChainState]);

  const nowSec = Math.floor(nowMs / 1000);
  const liveRemainingSeconds =
    snapshot.currentEpoch > 0 && snapshot.periodFinish > nowSec
      ? snapshot.periodFinish - nowSec
      : 0;

  const walletBalanceUnits = auth.tokenStanding?.walletBalanceWei
    ? BigInt(auth.tokenStanding.walletBalanceWei)
    : 0n;
  const stakedBalanceUnits = auth.tokenStanding?.stakedBalanceWei
    ? BigInt(auth.tokenStanding.stakedBalanceWei)
    : 0n;
  const combinedStandingUnits = walletBalanceUnits + stakedBalanceUnits;

  const walletBalanceTokens = atomicUnitsToTokensNumber(walletBalanceUnits);
  const stakedBalanceTokens = atomicUnitsToTokensNumber(stakedBalanceUnits);
  const combinedStandingTokens = atomicUnitsToTokensNumber(
    combinedStandingUnits
  );

  const liveTierResolution = useMemo(
    () => resolveTierForBalance(combinedStandingTokens),
    [combinedStandingTokens]
  );

  const parsedStakeUnits = useMemo(
    () => safeParseTokenInput(stakeInput),
    [stakeInput]
  );
  const parsedUnstakeUnits = useMemo(
    () => safeParseTokenInput(unstakeInput),
    [unstakeInput]
  );

  const handleStakeQuickPct = (pct: 25 | 50 | 75 | "MAX") => {
    setTxError(null);
    if (pct === "MAX") {
      const guarded = computeMaxStakeAmountWithDustGuard(walletBalanceUnits);
      setStakeInput(guarded.formattedInput);
      setDustGuardNoteVisible(guarded.dustGuardApplied);
      return;
    }
    const res = computePercentageAmount(walletBalanceUnits, pct);
    setStakeInput(res.formattedInput);
    setDustGuardNoteVisible(false);
  };

  const handleUnstakeQuickPct = (pct: 25 | 50 | 75 | 100) => {
    setTxError(null);
    const res = computePercentageAmount(stakedBalanceUnits, pct);
    setUnstakeInput(res.formattedInput);
  };

  const handleStakeSubmit = async () => {
    if (!wallet.isConnected) {
      wallet.openConnectModal();
      return;
    }
    if (!parsedStakeUnits) return;
    if (parsedStakeUnits > walletBalanceUnits) {
      setTxError(
        `Stake amount exceeds your available wallet ${tokenUnit} balance.`
      );
      return;
    }
    if (!tokenMint) {
      setTxError("SPL token mint is not yet configured.");
      return;
    }

    setTxError(null);
    setTxBusyStep(`Confirming SPL Deposit to Vault PDA...`);
    try {
      const sig = await wallet.sendSolanaPayment({
        asset: "SPL",
        recipient: vaultAddress,
        amountAtomic: parsedStakeUnits,
        tokenMint,
        decimals: 6,
      });
      setLastTxSig(sig);
      setLastTxLabel("Vault Deposit Broadcast on Solana");
      setStakeInput("");
      setDustGuardNoteVisible(false);
      await syncAllOnChainState();
    } catch (err) {
      setTxError(
        err instanceof Error
          ? err.message.split("\n")[0] || "Stake cancelled."
          : "Stake failed."
      );
    } finally {
      setTxBusyStep(null);
    }
  };

  const handleUnstakeNotice = () => {
    if (!wallet.isConnected) {
      wallet.openConnectModal();
      return;
    }
    if (!parsedUnstakeUnits || parsedUnstakeUnits <= 0n) return;
    if (parsedUnstakeUnits > stakedBalanceUnits) {
      setTxError(
        `Unstake amount exceeds your staked ${tokenUnit} vault position.`
      );
      return;
    }
    setTxError(
      snapshot.epochStatus === "awaiting_genesis_seed"
        ? "Genesis staking epoch is awaiting activation. Zero principal is locked."
        : "Sign withdraw instruction in your connected Solana wallet when position PDA is active."
    );
  };

  const radiusCard = isLite ? "rounded-2xl" : "rounded-[2px]";
  const radiusBtn = isLite ? "rounded-xl" : "rounded-[2px]";

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-6 border-b border-[#146B45] pb-8 lg:flex-row lg:items-end">
        <div>
          <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-[#51B67C]">
            <Sparkles className="h-3.5 w-3.5" />
            <span>
              Solana Mainnet · Zero Lockup · 100% Compute Tier Preservation
            </span>
          </div>
          <h1 className="mt-2.5 font-display text-4xl font-semibold tracking-[-0.03em] text-[#E5E9E4] sm:text-5xl">
            {tokenUnit} Staking Vault
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#9AA89E]">
            Stake {tokenUnit} on Solana Mainnet to earn continuous per-second
            epoch rewards funded by open-market treasury buybacks while keeping
            100% of your Desk fee rebates, Agent API quotas, and governance
            voting weight.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void syncAllOnChainState()}
            disabled={refreshing}
            className={`${radiusBtn} inline-flex items-center gap-2 border border-[#26382D] bg-[#0B120E] px-4 py-2.5 font-mono text-xs text-[#E5E9E4] transition hover:border-[#51B67C] disabled:opacity-60`}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-[#51B67C] ${
                refreshing ? "animate-spin" : ""
              }`}
            />
            <span>{refreshing ? "Syncing RPC..." : "Refresh Pool"}</span>
          </button>

          {liveToken.buyUrl && (
            <a
              href={liveToken.buyUrl}
              target="_blank"
              rel="noopener"
              className={`${radiusBtn} inline-flex items-center gap-2 bg-[#51B67C] px-4 py-2.5 font-mono text-xs font-semibold text-[#060907] transition hover:bg-[#62C58C]`}
            >
              <span>{liveToken.buyLabel || `Acquire ${tokenUnit}`}</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      </div>

      {/* Top Metrics Grid */}
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div
          className={`${radiusCard} border border-[#16834B] bg-[#08120C] p-5`}
        >
          <div className="font-mono text-[10px] uppercase tracking-widest text-[#51B67C]">
            {snapshot.aprBasis === "live_onchain"
              ? "Live Pool APR"
              : "Projected Target APR"}
          </div>
          <div className="mt-2 font-display text-3xl font-semibold text-[#5CE898] tabular-nums">
            {formatHeadlineApr(snapshot.headlineAprPct)}
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#8F9D93]">
            {snapshot.epochStatus === "epoch_active"
              ? `Epoch #${snapshot.currentEpoch} · ${formatCountdownDuration(liveRemainingSeconds)} left`
              : "Continuous per-second SPL rewards"}
          </div>
        </div>

        <div
          className={`${radiusCard} border border-[#26382D] bg-[#0B110D] p-5`}
        >
          <div className="font-mono text-[10px] uppercase tracking-widest text-[#8F9D93]">
            Total Vault Staked
          </div>
          <div className="mt-2 font-display text-2xl font-semibold text-[#E5E9E4] tabular-nums">
            {snapshot.totalStakedFormatted} {tokenUnit}
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#65736A]">
            {snapshot.totalStakedUsd !== null
              ? `$${snapshot.totalStakedUsd.toLocaleString()} USD · `
              : ""}
            {snapshot.totalStakedSupplyPct}% of supply
          </div>
        </div>

        <div
          className={`${radiusCard} border border-[#26382D] bg-[#0B110D] p-5`}
        >
          <div className="font-mono text-[10px] uppercase tracking-widest text-[#8F9D93]">
            Vault Reward Reserve
          </div>
          <div className="mt-2 font-display text-2xl font-semibold text-[#E5E9E4] tabular-nums">
            {snapshot.vaultBalanceFormatted} {tokenUnit}
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#65736A]">
            Program Vault PDA ({shortenSolanaAddress(vaultAddress)})
          </div>
        </div>

        <div
          className={`${radiusCard} border border-[#26382D] bg-[#0B110D] p-5`}
        >
          <div className="font-mono text-[10px] uppercase tracking-widest text-[#8F9D93]">
            Your Combined Standing
          </div>
          <div className="mt-2 font-display text-2xl font-semibold text-[#E5E9E4] tabular-nums">
            {formatTokenAmount(combinedStandingTokens)} {tokenUnit}
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#51B67C]">
            {liveTierResolution.tier.shortLabel} ·{" "}
            {formatBpsPercent(liveTierResolution.tier.deskFeeBps)} Desk Fee
          </div>
        </div>
      </div>

      {/* Main Action + Verification Split */}
      <div className="mt-8 grid gap-6 lg:grid-cols-12">
        {/* Left: Stake / Unstake Card */}
        <div
          className={`${radiusCard} border border-[#16834B] bg-[#09110C] p-6 lg:col-span-7`}
        >
          <div className="flex items-center justify-between border-b border-[#1E3125] pb-4">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveTab("stake");
                  setTxError(null);
                }}
                className={`${radiusBtn} px-4 py-2 font-mono text-xs font-semibold uppercase tracking-wider transition ${
                  activeTab === "stake"
                    ? "bg-[#51B67C] text-[#060907]"
                    : "border border-[#26382D] bg-[#060907] text-[#9AA89E] hover:text-[#E5E9E4]"
                }`}
              >
                Stake {tokenUnit}
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab("unstake");
                  setTxError(null);
                }}
                className={`${radiusBtn} px-4 py-2 font-mono text-xs font-semibold uppercase tracking-wider transition ${
                  activeTab === "unstake"
                    ? "bg-[#51B67C] text-[#060907]"
                    : "border border-[#26382D] bg-[#060907] text-[#9AA89E] hover:text-[#E5E9E4]"
                }`}
              >
                Unstake
              </button>
            </div>

            {activeWallet ? (
              <span className="font-mono text-xs text-[#8F9D93]">
                {shortenSolanaAddress(activeWallet, 5)}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => wallet.openConnectModal()}
                className="inline-flex items-center gap-1.5 font-mono text-xs text-[#51B67C] hover:underline"
              >
                <Wallet className="h-3.5 w-3.5" />
                Connect Solana Wallet
              </button>
            )}
          </div>

          {activeTab === "stake" ? (
            <div className="mt-5 space-y-4">
              <div className="flex items-center justify-between font-mono text-xs text-[#8F9D93]">
                <span>Amount to Stake</span>
                <span>
                  Available:{" "}
                  <strong className="text-[#E5E9E4] tabular-nums">
                    {formatTokenAmount(walletBalanceTokens)} {tokenUnit}
                  </strong>
                </span>
              </div>

              <div className="relative">
                <input
                  type="text"
                  inputMode="decimal"
                  value={stakeInput}
                  onChange={(e) => {
                    setStakeInput(e.target.value);
                    setDustGuardNoteVisible(false);
                    setTxError(null);
                  }}
                  placeholder="0.00"
                  className={`${radiusBtn} w-full border border-[#26382D] bg-[#060907] px-4 py-3.5 pr-24 font-mono text-lg text-[#E5E9E4] tabular-nums focus:border-[#51B67C] focus:outline-none`}
                />
                <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 font-mono text-xs font-semibold text-[#51B67C]">
                  {tokenUnit}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {([25, 50, 75, "MAX"] as const).map((pct) => (
                  <button
                    key={String(pct)}
                    type="button"
                    onClick={() => handleStakeQuickPct(pct)}
                    className={`${radiusBtn} border border-[#26382D] bg-[#060907] py-2 font-mono text-xs text-[#9AA89E] transition hover:border-[#51B67C] hover:text-[#E5E9E4]`}
                  >
                    {pct === "MAX" ? "MAX" : `${pct}%`}
                  </button>
                ))}
              </div>

              {dustGuardNoteVisible && (
                <p className="font-mono text-[11px] text-[#51B67C]">
                  Holder-count guard applied: 1 {tokenUnit} stays in your liquid
                  SPL token account so Solana explorers keep your wallet indexed
                  as an active holder.
                </p>
              )}

              <button
                type="button"
                disabled={Boolean(txBusyStep)}
                onClick={() => void handleStakeSubmit()}
                className={`${radiusBtn} inline-flex w-full items-center justify-center gap-2 bg-[#51B67C] px-5 py-3.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#060907] transition hover:bg-[#62C58C] disabled:opacity-60`}
              >
                <Coins className="h-4 w-4" />
                <span>
                  {!wallet.isConnected
                    ? "Connect Solana Wallet"
                    : txBusyStep
                      ? txBusyStep
                      : `Stake ${tokenUnit}`}
                </span>
              </button>
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              <div className="flex items-center justify-between font-mono text-xs text-[#8F9D93]">
                <span>Amount to Unstake</span>
                <span>
                  Staked:{" "}
                  <strong className="text-[#E5E9E4] tabular-nums">
                    {formatTokenAmount(stakedBalanceTokens)} {tokenUnit}
                  </strong>
                </span>
              </div>

              <div className="relative">
                <input
                  type="text"
                  inputMode="decimal"
                  value={unstakeInput}
                  onChange={(e) => {
                    setUnstakeInput(e.target.value);
                    setTxError(null);
                  }}
                  placeholder="0.00"
                  className={`${radiusBtn} w-full border border-[#26382D] bg-[#060907] px-4 py-3.5 pr-24 font-mono text-lg text-[#E5E9E4] tabular-nums focus:border-[#51B67C] focus:outline-none`}
                />
                <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 font-mono text-xs font-semibold text-[#51B67C]">
                  {tokenUnit}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {([25, 50, 75, 100] as const).map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => handleUnstakeQuickPct(pct)}
                    className={`${radiusBtn} border border-[#26382D] bg-[#060907] py-2 font-mono text-xs text-[#9AA89E] transition hover:border-[#51B67C] hover:text-[#E5E9E4]`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleUnstakeNotice}
                className={`${radiusBtn} inline-flex w-full items-center justify-center gap-2 border border-[#51B67C] bg-[#0E2419] px-5 py-3.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#5CE898] transition hover:bg-[#146B45] hover:text-[#E5E9E4]`}
              >
                <span>
                  {!wallet.isConnected
                    ? "Connect Solana Wallet"
                    : `Withdraw Staked ${tokenUnit} (Zero Lockup)`}
                </span>
              </button>
            </div>
          )}

          {txError && (
            <div
              className={`mt-4 flex items-start gap-2 ${radiusBtn} border border-[#CB6363]/60 bg-[#180D0D] px-3.5 py-2.5 font-mono text-xs text-[#F2B8B8]`}
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#CB6363]" />
              <span>{txError}</span>
            </div>
          )}

          {lastTxSig && (
            <div
              className={`mt-4 flex flex-wrap items-center justify-between gap-2 ${radiusBtn} border border-[#16834B] bg-[#0B1C13] px-3.5 py-2.5 font-mono text-xs text-[#B7E4C9]`}
            >
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-[#51B67C]" />
                {lastTxLabel || "Transaction Confirmed"}
              </span>
              <a
                href={solscanTxUrl(lastTxSig)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#5CE898] hover:underline"
              >
                <span>Solscan</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
            </div>
          )}
        </div>

        {/* Right: Program & Vault Custody Verification */}
        <div
          className={`${radiusCard} border border-[#26382D] bg-[#0B110D] p-6 lg:col-span-5`}
        >
          <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-widest text-[#51B67C]">
            <ShieldCheck className="h-4 w-4" />
            <span>Program Custody &amp; Tier Verification</span>
          </div>
          <h2 className="mt-2 font-display text-xl font-semibold text-[#E5E9E4]">
            Solana Anchor Program Addresses
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[#8F9D93]">
            Staked {tokenUnit} resides inside the deterministic Vault PDA on
            Solana Mainnet. Your combined liquid + staked balance counts 100%
            across{" "}
            <Link href="/desk" className="text-[#51B67C] hover:underline">
              Private Desk
            </Link>
            ,{" "}
            <Link href="/vote" className="text-[#51B67C] hover:underline">
              Governance
            </Link>
            , and Agent API rate limits.
          </p>

          <div className="mt-5 space-y-3 font-mono text-xs">
            {[
              {
                key: "program",
                label: "Staking Program ID",
                address: stakingProgramId,
                href: solscanAccountUrl(stakingProgramId),
              },
              {
                key: "vault",
                label: "Staking Vault PDA",
                address: vaultAddress,
                href: solscanAccountUrl(vaultAddress),
              },
              ...(tokenMint
                ? [
                    {
                      key: "mint",
                      label: `${tokenUnit} SPL Mint`,
                      address: tokenMint,
                      href: solscanTokenUrl(tokenMint),
                    },
                  ]
                : []),
            ].map((item) => (
              <div
                key={item.key}
                className="rounded-[2px] border border-[#1E3125] bg-[#060907] p-3"
              >
                <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-[#65736A]">
                  <span>{item.label}</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void copyValue(item.key, item.address)}
                      className="inline-flex items-center gap-1 text-[#9AA89E] hover:text-[#E5E9E4]"
                    >
                      {copiedKey === item.key ? (
                        <Check className="h-3 w-3 text-[#51B67C]" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      <span>{copiedKey === item.key ? "Copied" : "Copy"}</span>
                    </button>
                    <a
                      href={item.href}
                      target="_blank"
                      rel="noopener"
                      className="inline-flex items-center gap-0.5 text-[#51B67C] hover:underline"
                    >
                      <span>Solscan</span>
                      <ArrowUpRight className="h-3 w-3" />
                    </a>
                  </div>
                </div>
                <div className="mt-1.5 break-all text-[11px] text-[#E5E9E4]">
                  {item.address}
                </div>
              </div>
            ))}
          </div>

          {OPEN_MARKET_BUYBACK_LEDGER.length > 0 && (
            <div className="mt-5 border-t border-[#1E3125] pt-4">
              <div className="font-mono text-[10px] uppercase tracking-wider text-[#51B67C]">
                Verified Open-Market Buybacks
              </div>
              <div className="mt-2 space-y-2 font-mono text-xs">
                {OPEN_MARKET_BUYBACK_LEDGER.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between text-[#9AA89E]"
                  >
                    <span>{entry.label}</span>
                    <a
                      href={entry.explorerUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#51B67C] hover:underline"
                    >
                      <span>
                        {entry.amountFormatted} {tokenUnit}
                      </span>
                      <ArrowUpRight className="h-3 w-3" />
                    </a>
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
