"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Coins,
  Copy,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  RefreshCw,
  ShieldCheck,
  Vote,
  X,
} from "lucide-react";
import {
  useAuthSession,
  useSolanaWallet,
} from "@/components/providers/app-providers";
import { useUiMode } from "@/components/providers/ui-mode-provider";
import { shortenSolanaAddress } from "@/lib/solana";
import { resolveLiveTokenConfig } from "@/lib/token";
import { formatBpsPercent } from "@/lib/token-utility";

const BASE_PRO_NAV = [
  { href: "/market", label: "Market" },
  { href: "/size", label: "Sizer" },
  { href: "/benchmarks", label: "Benchmarks" },
  { href: "/templates", label: "Templates" },
  { href: "/desk", label: "Desk" },
  { href: "/suppliers", label: "Suppliers" },
  { href: "/verify", label: "Verify" },
  { href: "/broker", label: "Broker" },
  { href: "/docs", label: "Docs" },
];

const BASE_LITE_NAV = [
  { href: "/market", label: "Rent GPUs" },
  { href: "/size", label: "Model Sizer" },
  { href: "/benchmarks", label: "Benchmarks" },
  { href: "/templates", label: "Templates" },
  { href: "/broker", label: "AI Helper" },
];

export function shortenWallet(address: string): string {
  return shortenSolanaAddress(address, 4);
}

function ModeTogglePill() {
  const { isLite, setUiMode } = useUiMode();

  return (
    <div
      role="group"
      aria-label="Interface Mode"
      className="inline-flex items-center rounded-full border border-[#24382C] bg-[#0B120E] p-0.5"
    >
      <button
        type="button"
        onClick={() => setUiMode("lite")}
        aria-pressed={isLite}
        className={`rounded-full px-3 py-1 text-xs font-semibold tracking-wide transition-all ${
          isLite
            ? "bg-[#51B67C] text-[#060907] shadow-sm"
            : "text-[#8F9D93] hover:text-[#E5E9E4]"
        }`}
      >
        Lite
      </button>
      <button
        type="button"
        onClick={() => setUiMode("pro")}
        aria-pressed={!isLite}
        className={`rounded-full px-3 py-1 text-xs font-semibold tracking-wide transition-all ${
          !isLite
            ? "bg-[#16834B] text-[#E5E9E4] shadow-sm"
            : "text-[#8F9D93] hover:text-[#E5E9E4]"
        }`}
      >
        Pro
      </button>
    </div>
  );
}

export function Navbar() {
  const pathname = usePathname();
  const wallet = useSolanaWallet();
  const auth = useAuthSession();
  const { isLite } = useUiMode();
  const liveToken = resolveLiveTokenConfig();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMobileOpen(false);
    setAccountMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const handleCopyAddress = async () => {
    const target = auth.walletAddress || wallet.address;
    if (!target) return;
    await navigator.clipboard.writeText(target);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const proNav = liveToken.isLaunched
    ? [
        ...BASE_PRO_NAV.slice(0, 8),
        { href: "/token", label: "Token" },
        { href: "/stake", label: "Staking" },
        { href: "/vote", label: "Vote" },
        { href: "/utility", label: "Utility" },
        BASE_PRO_NAV[8]!,
      ]
    : BASE_PRO_NAV;

  const liteBase = liveToken.isLaunched
    ? [
        ...BASE_LITE_NAV.slice(0, 4),
        { href: "/token", label: "Token" },
        { href: "/stake", label: "Staking" },
        { href: "/vote", label: "Vote" },
        BASE_LITE_NAV[4]!,
      ]
    : BASE_LITE_NAV;

  const navItems = isLite
    ? auth.authenticated
      ? [...liteBase, { href: "/dashboard", label: "My GPUs" }]
      : liteBase
    : proNav;

  return (
    <header
      className={`sticky top-0 z-40 border-b bg-[#060907]/95 backdrop-blur-md ${
        isLite ? "border-[#16231B]" : "border-[#26382D]"
      }`}
    >
      <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between gap-6 px-4 sm:px-6 lg:gap-10 lg:px-8">
        <Link
          href="/"
          className="group flex shrink-0 items-center gap-3 text-[#E5E9E4] transition-colors hover:text-[#51B67C]"
          aria-label="Veyoph Home"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/logo.svg"
            alt=""
            aria-hidden="true"
            width={30}
            height={30}
            className="h-[30px] w-[30px] rounded-[4px] ring-1 ring-[#26382D] transition-shadow group-hover:ring-[#51B67C]"
          />
          <span className="font-display text-lg font-semibold tracking-[0.06em]">
            Veyoph
          </span>
        </Link>

        <nav
          aria-label="Primary Navigation"
          className={`items-center ${
            isLite
              ? "hidden md:flex md:gap-6"
              : "hidden xl:flex xl:gap-4 2xl:gap-5"
          }`}
        >
          {navItems.map((item) => {
            const active =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  isLite ? "text-[15px] font-medium" : "text-[13px] tracking-wide"
                } ${
                  active
                    ? "text-[#51B67C]"
                    : "text-[#9AA89E] hover:text-[#E5E9E4]"
                }`}
              >
                <span>{item.label}</span>
                {item.href === "/vote" && liveToken.isLaunched && (
                  <span
                    title="Active Governance Ballot"
                    className="h-1.5 w-1.5 rounded-full bg-[#51E08E] shadow-[0_0_8px_#51E08E]"
                  />
                )}
              </Link>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-3 sm:gap-4">
          <ModeTogglePill />

          {liveToken.isLaunched && !isLite && auth.tokenStanding && (
            <Link
              href="/utility"
              className="hidden items-center gap-1.5 rounded-[2px] border border-[#146B45] bg-[#09150F] px-2.5 py-2 font-mono text-[11px] text-[#E5E9E4] transition-colors hover:border-[#51B67C] 2xl:inline-flex"
              title="Inspect on-chain utility tiers and fee rebates"
            >
              <Coins className="h-3.5 w-3.5 text-[#51B67C]" />
              <span className="tabular-nums">
                {auth.tokenStanding.balanceFormatted} {liveToken.ticker}
              </span>
              <span className="rounded-[2px] bg-[#0C442C] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[#51B67C]">
                {auth.tokenStanding.tier.shortLabel}
              </span>
            </Link>
          )}

          {auth.authenticated && auth.walletAddress ? (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setAccountMenuOpen((prev) => !prev)}
                className={`flex items-center gap-2 border border-[#26382D] bg-[#101B14] px-3.5 py-2 font-mono text-xs text-[#E5E9E4] transition-colors hover:border-[#51B67C] ${
                  isLite ? "rounded-lg" : "rounded-[2px]"
                }`}
                aria-expanded={accountMenuOpen}
                aria-haspopup="menu"
              >
                <span
                  className="h-2 w-2 rounded-full bg-[#51B67C]"
                  aria-hidden="true"
                />
                <span>{shortenWallet(auth.walletAddress)}</span>
                {liveToken.isLaunched &&
                  !isLite &&
                  auth.tokenStanding &&
                  auth.tokenStanding.tier.id !== "open" && (
                    <span className="rounded-[2px] border border-[#16834B] bg-[#0C442C]/80 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[#51B67C]">
                      {auth.tokenStanding.tier.shortLabel}
                    </span>
                  )}
                <ChevronDown className="h-3.5 w-3.5 text-[#8F9D93]" />
              </button>

              {accountMenuOpen && (
                <div
                  role="menu"
                  className={`absolute right-0 mt-2 w-72 border border-[#26382D] bg-[#0C120E] p-1.5 shadow-2xl ${
                    isLite ? "rounded-xl" : "rounded-[2px]"
                  }`}
                >
                  <div className="border-b border-[#26382D] px-3 py-2.5">
                    <div className="text-xs font-medium text-[#E5E9E4]">
                      {shortenWallet(auth.walletAddress)}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-[#8F9D93]">
                      Solana Mainnet · {wallet.walletName || "Ed25519 Verified"}
                    </div>
                  </div>

                  {liveToken.isLaunched && auth.tokenStanding && (
                    <div className="border-b border-[#26382D] bg-[#08110C] px-3 py-2.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-[#51B67C]">
                          {liveToken.ticker} Standing
                        </span>
                        <button
                          type="button"
                          onClick={() => void auth.refreshTokenStanding()}
                          className="inline-flex items-center gap-1 text-[11px] text-[#8F9D93] hover:text-[#E5E9E4]"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Sync
                        </button>
                      </div>
                      <div className="mt-1 flex items-baseline justify-between font-mono">
                        <span className="text-xs font-semibold text-[#E5E9E4] tabular-nums">
                          {auth.tokenStanding.balanceFormatted} {liveToken.ticker}
                        </span>
                        <span className="rounded bg-[#0C442C]/60 px-1.5 py-0.5 text-[10px] text-[#51B67C]">
                          {auth.tokenStanding.tier.label}
                        </span>
                      </div>
                      {!isLite && (
                        <div className="mt-1 font-mono text-[10px] text-[#8F9D93]">
                          Desk Queue: {auth.tokenStanding.tier.deskQueueLabel} · Fee:{" "}
                          {formatBpsPercent(auth.tokenStanding.tier.deskFeeBps)}
                        </div>
                      )}
                      {liveToken.buyUrl && (
                        <a
                          href={liveToken.buyUrl}
                          target="_blank"
                          rel="noopener"
                          className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[#51B67C] hover:underline"
                        >
                          {liveToken.buyLabel}
                          <ArrowUpRight className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  )}

                  <div className="py-1">
                    <Link
                      href="/dashboard"
                      role="menuitem"
                      className="flex items-center gap-2.5 rounded-md px-3 py-2 text-xs text-[#E5E9E4] hover:bg-[#101B14]"
                    >
                      <LayoutDashboard className="h-3.5 w-3.5 text-[#51B67C]" />
                      {isLite ? "My GPUs & Activity" : "Dashboard & Requests"}
                    </Link>

                    {liveToken.isLaunched && (
                      <>
                        <Link
                          href="/stake"
                          role="menuitem"
                          className="flex items-center gap-2.5 rounded-md px-3 py-2 text-xs text-[#E5E9E4] hover:bg-[#101B14]"
                        >
                          <Coins className="h-3.5 w-3.5 text-[#51B67C]" />
                          Token Staking
                        </Link>
                        <Link
                          href="/vote"
                          role="menuitem"
                          className="flex items-center gap-2.5 rounded-md px-3 py-2 text-xs text-[#E5E9E4] hover:bg-[#101B14]"
                        >
                          <Vote className="h-3.5 w-3.5 text-[#51B67C]" />
                          Governance Voting
                        </Link>
                      </>
                    )}

                    {auth.isAdmin && (
                      <Link
                        href="/admin"
                        role="menuitem"
                        className="flex items-center gap-2.5 rounded-md px-3 py-2 text-xs text-[#51B67C] hover:bg-[#101B14]"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Provider Sync Admin
                      </Link>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleCopyAddress}
                      className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-xs text-[#8F9D93] hover:bg-[#101B14] hover:text-[#E5E9E4]"
                    >
                      {copied ? (
                        <Check className="h-3.5 w-3.5 text-[#51B67C]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copied ? "Address Copied" : "Copy Solana Address"}
                    </button>
                  </div>

                  <div className="border-t border-[#26382D] pt-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => void auth.signOut()}
                      className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-xs text-[#CB6363] hover:bg-[#101B14]"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign Out
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : !wallet.isConnected || !wallet.address ? (
            <button
              type="button"
              onClick={wallet.openConnectModal}
              className={
                isLite
                  ? "rounded-lg bg-[#51B67C] px-4 py-2 text-sm font-semibold text-[#060907] transition-colors hover:bg-[#62C58C]"
                  : "rounded-[2px] border border-[#16834B] bg-[#0C442C] px-3.5 py-2 font-mono text-xs font-medium uppercase tracking-wider text-[#E5E9E4] transition-colors hover:bg-[#16834B]"
              }
            >
              Connect Solana
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void auth.signIn()}
                disabled={auth.isSigningIn}
                className={`flex items-center gap-1.5 bg-[#51B67C] px-3.5 py-2 text-xs font-semibold text-[#060907] transition-colors hover:bg-[#62C58C] disabled:opacity-60 ${
                  isLite
                    ? "rounded-lg"
                    : "rounded-[2px] font-mono uppercase tracking-wider"
                }`}
              >
                <KeyRound className="h-3.5 w-3.5" />
                {auth.isSigningIn ? "Signing..." : "Sign In"}
              </button>
              {!isLite && (
                <button
                  type="button"
                  onClick={() => void wallet.disconnect()}
                  className="hidden rounded-[2px] border border-[#26382D] bg-[#0C120E] px-2.5 py-2 font-mono text-xs text-[#8F9D93] hover:text-[#E5E9E4] sm:inline-block"
                  title="Connected Solana wallet (click to disconnect)"
                >
                  {shortenWallet(wallet.address)}
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className={`inline-flex items-center justify-center border border-[#26382D] bg-[#0C120E] p-2 text-[#E5E9E4] ${
              isLite ? "rounded-lg md:hidden" : "rounded-[2px] xl:hidden"
            }`}
            aria-expanded={mobileOpen}
            aria-label="Toggle navigation menu"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {auth.authError && (
        <div className="border-t border-[#CB6363]/40 bg-[#180d0d] px-4 py-2">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 text-xs text-[#CB6363]">
            <span>{auth.authError}</span>
            <button
              type="button"
              onClick={auth.clearAuthError}
              className="font-mono uppercase underline"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {mobileOpen && (
        <nav
          aria-label="Mobile Navigation"
          className={`border-t border-[#26382D] bg-[#0C120E] px-4 py-4 ${
            isLite ? "md:hidden" : "xl:hidden"
          }`}
        >
          <div className="flex flex-col space-y-1">
            {navItems.map((item) => {
              const active =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-lg px-3 py-2.5 text-base ${
                    active
                      ? "bg-[#101B14] font-medium text-[#51B67C]"
                      : "text-[#E5E9E4] hover:bg-[#101B14]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            {!isLite && auth.authenticated && (
              <Link
                href="/dashboard"
                className="rounded-lg px-3 py-2.5 text-base text-[#E5E9E4] hover:bg-[#101B14]"
              >
                Dashboard
              </Link>
            )}
            {auth.isAdmin && (
              <Link
                href="/admin"
                className="rounded-lg px-3 py-2.5 text-base text-[#51B67C] hover:bg-[#101B14]"
              >
                Sync Admin
              </Link>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
