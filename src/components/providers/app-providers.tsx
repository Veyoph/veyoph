"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { UiModeProvider } from "@/components/providers/ui-mode-provider";
import { solanaMainnet, SUPPORTED_SIWS_CHAIN_IDS } from "@/lib/chains";
import {
  buildSiwsMessage,
  encodeBase58,
  shortenSolanaAddress,
  SOLANA_MAINNET_CHAIN_ID,
} from "@/lib/solana";
import {
  buildNativeSolTransferTx,
  buildSplTokenTransferTx,
  type WireVersionedTransaction,
} from "@/lib/solana-tx-builder";
import type { WalletTokenStanding } from "@/lib/token-utility";
import { DEFAULT_UI_MODE, type UiMode } from "@/lib/ui-mode";

export type SolanaWalletId = "phantom" | "solflare" | "backpack" | "injected";

interface InjectedSolanaProvider {
  isPhantom?: boolean;
  isSolflare?: boolean;
  isBackpack?: boolean;
  publicKey?: { toString(): string; toBase58?: () => string } | null;
  isConnected?: boolean;
  connect: (opts?: { onlyIfTrusted?: boolean }) => Promise<{
    publicKey?: { toString(): string; toBase58?: () => string };
  } | void>;
  disconnect: () => Promise<void>;
  signMessage?: (
    message: Uint8Array,
    display?: "utf8" | "hex"
  ) => Promise<{ signature: Uint8Array } | Uint8Array>;
  signAndSendTransaction?: (
    transaction: WireVersionedTransaction,
    options?: { skipPreflight?: boolean }
  ) => Promise<{ signature: string } | string>;
  on?: (event: string, handler: (...args: unknown[]) => void) => void;
  removeListener?: (
    event: string,
    handler: (...args: unknown[]) => void
  ) => void;
}

declare global {
  interface Window {
    phantom?: { solana?: InjectedSolanaProvider };
    solflare?: InjectedSolanaProvider;
    backpack?: { solana?: InjectedSolanaProvider } & InjectedSolanaProvider;
    solana?: InjectedSolanaProvider;
  }
}

interface DetectedWalletOption {
  id: SolanaWalletId;
  name: string;
  installUrl: string;
  installed: boolean;
  getProvider: () => InjectedSolanaProvider | null;
}

const WALLET_STORAGE_KEY = "veyoph_solana_wallet_id";

function getWalletCatalog(): DetectedWalletOption[] {
  const hasWin = typeof window !== "undefined";
  const phantomProvider = hasWin
    ? (window.phantom?.solana ??
      (window.solana?.isPhantom ? window.solana : null))
    : null;
  const solflareProvider = hasWin
    ? (window.solflare ??
      (window.solana?.isSolflare ? window.solana : null))
    : null;
  const backpackProvider = hasWin
    ? (window.backpack?.solana ??
      (window.backpack?.connect ? window.backpack : null) ??
      (window.solana?.isBackpack ? window.solana : null))
    : null;

  const options: DetectedWalletOption[] = [
    {
      id: "phantom",
      name: "Phantom",
      installUrl: "https://phantom.com/download",
      installed: Boolean(phantomProvider),
      getProvider: () => phantomProvider,
    },
    {
      id: "solflare",
      name: "Solflare",
      installUrl: "https://solflare.com/download",
      installed: Boolean(solflareProvider),
      getProvider: () => solflareProvider,
    },
    {
      id: "backpack",
      name: "Backpack",
      installUrl: "https://backpack.app/downloads",
      installed: Boolean(backpackProvider),
      getProvider: () => backpackProvider,
    },
  ];

  if (
    hasWin &&
    window.solana &&
    !phantomProvider &&
    !solflareProvider &&
    !backpackProvider
  ) {
    const generic = window.solana;
    options.push({
      id: "injected",
      name: "Browser Solana Wallet",
      installUrl: "https://phantom.com/download",
      installed: true,
      getProvider: () => generic,
    });
  }

  return options;
}

function extractPubkeyString(
  pk: { toString(): string; toBase58?: () => string } | null | undefined
): string | null {
  if (!pk) return null;
  if (typeof pk.toBase58 === "function") {
    return pk.toBase58();
  }
  const str = pk.toString();
  return str && str !== "[object Object]" ? str : null;
}

export interface SolanaPaymentParams {
  asset: "USDC" | "SOL" | "SPL" | "NVDA";
  recipient: string;
  amountAtomic: bigint;
  tokenMint?: string | null;
  decimals: number;
}

export interface SolanaWalletState {
  address: string | null;
  chainId: number;
  isConnected: boolean;
  isConnecting: boolean;
  walletId: SolanaWalletId | null;
  walletName: string | null;
  connectModalOpen: boolean;
  openConnectModal: () => void;
  closeConnectModal: () => void;
  connectWallet: (id: SolanaWalletId) => Promise<string | null>;
  disconnect: () => Promise<void>;
  signMessageUtf8: (message: string) => Promise<string>;
  sendSolanaPayment: (params: SolanaPaymentParams) => Promise<string>;
}

const SolanaWalletContext = createContext<SolanaWalletState | null>(null);

export function useSolanaWallet(): SolanaWalletState {
  const ctx = useContext(SolanaWalletContext);
  if (!ctx) {
    throw new Error("useSolanaWallet must be used inside AppProviders");
  }
  return ctx;
}

function SolanaWalletModal({
  open,
  onClose,
  onSelect,
  isConnecting,
  error,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (id: SolanaWalletId) => void;
  isConnecting: boolean;
  error: string | null;
}) {
  const [options, setOptions] = useState<DetectedWalletOption[]>([]);

  useEffect(() => {
    if (open) {
      setOptions(getWalletCatalog());
    }
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Connect Solana Wallet"
    >
      <div
        className="w-full max-w-md border border-[#26382D] bg-[#0C120E] p-6 text-[#E5E9E4] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between border-b border-[#1D2B22] pb-3">
          <div>
            <p className="font-mono text-[10px] tracking-[0.2em] text-[#5CE898] uppercase">
              Solana Mainnet
            </p>
            <h2 className="mt-1 text-base font-semibold text-[#E5E9E4]">
              Connect Solana Wallet
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="border border-[#26382D] px-2.5 py-1 font-mono text-xs text-[#9AA89F] transition hover:border-[#5CE898] hover:text-[#E5E9E4]"
          >
            ESC
          </button>
        </div>

        <p className="mb-4 text-xs leading-relaxed text-[#9AA89F]">
          Connect Phantom, Solflare, or Backpack for gasless Ed25519 Sign-In
          With Solana and non-custodial USDC / SOL GPU settlement.
        </p>

        <div className="space-y-2">
          {options.map((opt) => (
            <button
              key={opt.id}
              type="button"
              disabled={isConnecting}
              onClick={() => {
                if (opt.installed) {
                  onSelect(opt.id);
                } else {
                  window.open(opt.installUrl, "_blank", "noopener,noreferrer");
                }
              }}
              className="flex w-full items-center justify-between border border-[#26382D] bg-[#101B14] px-4 py-3 text-left transition hover:border-[#5CE898] hover:bg-[#14231A] disabled:opacity-50"
            >
              <div className="flex items-center gap-3">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#5CE898]" />
                <span className="text-sm font-medium text-[#E5E9E4]">
                  {opt.name}
                </span>
              </div>
              <span className="font-mono text-[11px] tracking-wider text-[#5CE898] uppercase">
                {opt.installed ? "Detected" : "Install"}
              </span>
            </button>
          ))}
        </div>

        {error ? (
          <div className="mt-4 border border-red-500/40 bg-red-950/30 p-3 text-xs text-red-200">
            {error}
          </div>
        ) : null}

        <div className="mt-4 border-t border-[#1D2B22] pt-3 font-mono text-[11px] text-[#78887E]">
          Non-custodial Ed25519 signature verification · Zero gas to sign in
        </div>
      </div>
    </div>
  );
}

function SolanaWalletProvider({ children }: { children: React.ReactNode }) {
  const [address, setAddress] = useState<string | null>(null);
  const [walletId, setWalletId] = useState<SolanaWalletId | null>(null);
  const [walletName, setWalletName] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);

  const activeProviderRef = React.useRef<InjectedSolanaProvider | null>(null);

  const connectWallet = useCallback(
    async (id: SolanaWalletId, silent = false): Promise<string | null> => {
      const catalog = getWalletCatalog();
      const target = catalog.find((w) => w.id === id);
      const provider = target?.getProvider() ?? null;
      if (!provider || !target) {
        if (!silent) {
          setConnectError(
            "Selected Solana wallet extension was not detected in this browser."
          );
        }
        return null;
      }

      if (!silent) {
        setIsConnecting(true);
        setConnectError(null);
      }

      try {
        const res = await provider.connect(
          silent ? { onlyIfTrusted: true } : undefined
        );
        const pubkey =
          extractPubkeyString(res && "publicKey" in res ? res.publicKey : null) ??
          extractPubkeyString(provider.publicKey);
        if (!pubkey) {
          throw new Error("Wallet did not return a Solana public key.");
        }

        activeProviderRef.current = provider;
        setAddress(pubkey);
        setWalletId(target.id);
        setWalletName(target.name);
        setConnectModalOpen(false);
        setConnectError(null);
        try {
          window.localStorage.setItem(WALLET_STORAGE_KEY, target.id);
        } catch {
          // Ignore storage errors in private browsing
        }
        return pubkey;
      } catch (err) {
        if (!silent) {
          setConnectError(
            err instanceof Error
              ? err.message
              : "Wallet connection request was rejected."
          );
        }
        return null;
      } finally {
        if (!silent) {
          setIsConnecting(false);
        }
      }
    },
    []
  );

  /* Auto-reconnect previously trusted Solana wallet on page load */
  useEffect(() => {
    if (typeof window === "undefined") return;
    let saved: SolanaWalletId | null = null;
    try {
      saved = window.localStorage.getItem(
        WALLET_STORAGE_KEY
      ) as SolanaWalletId | null;
    } catch {
      saved = null;
    }
    if (saved) {
      void connectWallet(saved, true);
    }
  }, [connectWallet]);

  /* Listen for accountChanged / disconnect events on the active wallet */
  useEffect(() => {
    const provider = activeProviderRef.current;
    if (!provider?.on) return;

    const handleAccountChanged = (newPk: unknown) => {
      const nextAddr = extractPubkeyString(
        newPk as { toString(): string; toBase58?: () => string } | null
      );
      if (nextAddr) {
        setAddress(nextAddr);
      } else {
        setAddress(null);
        setWalletId(null);
        setWalletName(null);
      }
    };

    const handleDisconnect = () => {
      setAddress(null);
      setWalletId(null);
      setWalletName(null);
      activeProviderRef.current = null;
    };

    provider.on("accountChanged", handleAccountChanged);
    provider.on("disconnect", handleDisconnect);
    return () => {
      provider.removeListener?.("accountChanged", handleAccountChanged);
      provider.removeListener?.("disconnect", handleDisconnect);
    };
  }, [walletId]);

  const disconnect = useCallback(async () => {
    try {
      await activeProviderRef.current?.disconnect();
    } catch {
      // Ignore wallet disconnect errors
    }
    activeProviderRef.current = null;
    setAddress(null);
    setWalletId(null);
    setWalletName(null);
    try {
      window.localStorage.removeItem(WALLET_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const signMessageUtf8 = useCallback(async (message: string): Promise<string> => {
    const provider = activeProviderRef.current;
    if (!provider || typeof provider.signMessage !== "function") {
      throw new Error(
        "Connected Solana wallet does not support off-chain message signing."
      );
    }
    const encoded = new TextEncoder().encode(message);
    const result = await provider.signMessage(encoded, "utf8");
    const sigBytes =
      result instanceof Uint8Array
        ? result
        : result && "signature" in result
          ? result.signature
          : null;
    if (!sigBytes || sigBytes.length !== 64) {
      throw new Error("Invalid Ed25519 signature returned by Solana wallet.");
    }
    return encodeBase58(sigBytes);
  }, []);

  const sendSolanaPayment = useCallback(
    async (params: SolanaPaymentParams): Promise<string> => {
      const provider = activeProviderRef.current;
      if (!provider || !address) {
        throw new Error("Connect Phantom, Solflare, or Backpack first.");
      }
      if (typeof provider.signAndSendTransaction !== "function") {
        throw new Error(
          "Wallet does not expose signAndSendTransaction. Submit the payment manually and paste the Solscan signature."
        );
      }

      const tx =
        params.asset === "SOL" || !params.tokenMint
          ? await buildNativeSolTransferTx({
              payer: address,
              recipient: params.recipient,
              lamports: params.amountAtomic,
            })
          : await buildSplTokenTransferTx({
              payer: address,
              recipientOwner: params.recipient,
              mint: params.tokenMint,
              amountAtomic: params.amountAtomic,
              decimals: params.decimals,
            });

      const response = await provider.signAndSendTransaction(tx, {
        skipPreflight: false,
      });
      const signature =
        typeof response === "string" ? response : response?.signature;
      if (!signature) {
        throw new Error(
          "Wallet did not return a Solana transaction signature."
        );
      }
      return signature;
    },
    [address]
  );

  const value = useMemo<SolanaWalletState>(
    () => ({
      address,
      chainId: solanaMainnet.id,
      isConnected: Boolean(address),
      isConnecting,
      walletId,
      walletName,
      connectModalOpen,
      openConnectModal: () => {
        setConnectError(null);
        setConnectModalOpen(true);
      },
      closeConnectModal: () => setConnectModalOpen(false),
      connectWallet: (id) => connectWallet(id, false),
      disconnect,
      signMessageUtf8,
      sendSolanaPayment,
    }),
    [
      address,
      connectModalOpen,
      connectWallet,
      disconnect,
      isConnecting,
      sendSolanaPayment,
      signMessageUtf8,
      walletId,
      walletName,
    ]
  );

  return (
    <SolanaWalletContext.Provider value={value}>
      {children}
      <SolanaWalletModal
        open={connectModalOpen}
        onClose={() => setConnectModalOpen(false)}
        onSelect={(id) => void connectWallet(id, false)}
        isConnecting={isConnecting}
        error={connectError}
      />
    </SolanaWalletContext.Provider>
  );
}

export function SolanaConnectButton({
  className = "",
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  const { address, isConnected, walletName, openConnectModal } =
    useSolanaWallet();
  const { authenticated, isSigningIn, signIn, signOut } = useAuthSession();

  if (!isConnected || !address) {
    return (
      <button
        type="button"
        onClick={openConnectModal}
        className={
          className ||
          "inline-flex items-center gap-2 border border-[#19A35B]/60 bg-[#101B14] px-3.5 py-1.5 font-mono text-xs font-medium text-[#E5E9E4] transition hover:border-[#5CE898] hover:bg-[#15251B]"
        }
      >
        <span className="h-1.5 w-1.5 rounded-full bg-[#5CE898]" />
        <span>{compact ? "Connect" : "Connect Solana"}</span>
      </button>
    );
  }

  if (!authenticated) {
    return (
      <div className="inline-flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => void signIn()}
          disabled={isSigningIn}
          className="inline-flex items-center gap-2 border border-[#5CE898] bg-[#146B45]/40 px-3 py-1.5 font-mono text-xs font-medium text-[#E5E9E4] transition hover:bg-[#146B45]/70 disabled:opacity-50"
        >
          <span>{isSigningIn ? "Signing..." : "Verify SIWS"}</span>
          <span className="text-[#9AA89F]">{shortenSolanaAddress(address)}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="inline-flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => void signOut()}
        title={`${walletName || "Solana"} · ${address} (Click to sign out)`}
        className={
          className ||
          "inline-flex items-center gap-2 border border-[#26382D] bg-[#101B14] px-3 py-1.5 font-mono text-xs text-[#E5E9E4] transition hover:border-[#5CE898]"
        }
      >
        <span className="h-1.5 w-1.5 rounded-full bg-[#5CE898]" />
        <span>{shortenSolanaAddress(address)}</span>
      </button>
    </div>
  );
}

export interface AuthSessionState {
  authenticated: boolean;
  authConfigured: boolean;
  walletAddress: string | null;
  chainId: number | null;
  isAdmin: boolean;
  csrfToken: string | null;
  expiresAt: string | null;
  privacyDefaults: {
    hideMaxBudget: boolean;
    shareMinimumSpecsOnly: boolean;
  };
  tokenStanding: WalletTokenStanding | null;
  isLoading: boolean;
  isSigningIn: boolean;
  authError: string | null;
  signIn: () => Promise<boolean>;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<void>;
  refreshTokenStanding: () => Promise<void>;
  clearAuthError: () => void;
  switchToSolana: () => Promise<void>;
}

const AuthSessionContext = createContext<AuthSessionState | null>(null);

function AuthSessionManager({ children }: { children: React.ReactNode }) {
  const { address, chainId, isConnected, disconnect, signMessageUtf8 } =
    useSolanaWallet();

  const [sessionData, setSessionData] = useState<{
    authenticated: boolean;
    authConfigured: boolean;
    walletAddress: string | null;
    chainId: number | null;
    isAdmin: boolean;
    csrfToken: string | null;
    expiresAt: string | null;
    privacyDefaults: {
      hideMaxBudget: boolean;
      shareMinimumSpecsOnly: boolean;
    };
    tokenStanding: WalletTokenStanding | null;
  }>({
    authenticated: false,
    authConfigured: true,
    walletAddress: null,
    chainId: null,
    isAdmin: false,
    csrfToken: null,
    expiresAt: null,
    privacyDefaults: {
      hideMaxBudget: true,
      shareMinimumSpecsOnly: true,
    },
    tokenStanding: null,
  });

  const [connectedStanding, setConnectedStanding] =
    useState<WalletTokenStanding | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const prefetchedNonceRef = React.useRef<{
    address: string;
    fetchedAt: number;
    payload: {
      nonce: string;
      domain?: string;
      uri?: string;
      issuedAt: string;
      expiresAt: string;
    };
  } | null>(null);

  const refreshSession = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/session", {
        method: "GET",
        credentials: "include",
        cache: "no-store",
      });
      if (!res.ok) {
        setSessionData((prev) => ({
          ...prev,
          authenticated: false,
          walletAddress: null,
          csrfToken: null,
          isAdmin: false,
          tokenStanding: null,
        }));
        return;
      }
      const data = await res.json();
      setSessionData({
        authenticated: Boolean(data.authenticated),
        authConfigured: data.authConfigured !== false,
        walletAddress: data.walletAddress ?? null,
        chainId: data.chainId ?? null,
        isAdmin: Boolean(data.isAdmin),
        csrfToken: data.csrfToken ?? null,
        expiresAt: data.expiresAt ?? null,
        privacyDefaults: data.privacyDefaults ?? {
          hideMaxBudget: true,
          shareMinimumSpecsOnly: true,
        },
        tokenStanding: data.tokenStanding ?? null,
      });
    } catch {
      setSessionData((prev) => ({
        ...prev,
        authenticated: false,
      }));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  /* Invalidate server session automatically if connected Solana wallet changes */
  useEffect(() => {
    if (
      sessionData.authenticated &&
      sessionData.walletAddress &&
      isConnected &&
      address &&
      address !== sessionData.walletAddress
    ) {
      void (async () => {
        await fetch("/api/auth/logout", {
          method: "POST",
          credentials: "include",
        });
        setAuthError(
          "Active Solana wallet changed. Sign in again to verify ownership of the new address."
        );
        await refreshSession();
      })();
    }
  }, [
    address,
    isConnected,
    refreshSession,
    sessionData.authenticated,
    sessionData.walletAddress,
  ]);

  /* Pre-fetch SIWS nonce when wallet connects */
  useEffect(() => {
    if (!isConnected || !address || sessionData.authenticated) {
      return;
    }
    const cached = prefetchedNonceRef.current;
    if (
      cached &&
      cached.address === address &&
      Date.now() - cached.fetchedAt < 4 * 60_000
    ) {
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/auth/nonce", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ address }),
        });
        if (!res.ok || cancelled) return;
        const json = await res.json();
        if (!cancelled && json?.nonce) {
          prefetchedNonceRef.current = {
            address,
            fetchedAt: Date.now(),
            payload: json,
          };
        }
      } catch {
        // Fallback inside signIn() will fetch on demand
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [address, isConnected, sessionData.authenticated]);

  const signIn = useCallback(async (): Promise<boolean> => {
    if (!isConnected || !address) {
      setAuthError(
        "Connect Phantom, Solflare, or Backpack before signing in."
      );
      return false;
    }

    const activeChainId = chainId ?? solanaMainnet.id;
    if (!SUPPORTED_SIWS_CHAIN_IDS.has(activeChainId)) {
      setAuthError("Switch wallet network to Solana Mainnet.");
      return false;
    }

    setIsSigningIn(true);
    setAuthError(null);

    try {
      const cached = prefetchedNonceRef.current;
      let nonceJson: {
        nonce: string;
        domain?: string;
        uri?: string;
        issuedAt: string;
        expiresAt: string;
      };

      if (
        cached &&
        cached.address === address &&
        Date.now() - cached.fetchedAt < 4 * 60_000
      ) {
        prefetchedNonceRef.current = null;
        nonceJson = cached.payload;
      } else {
        prefetchedNonceRef.current = null;
        const nonceRes = await fetch("/api/auth/nonce", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ address }),
        });

        const parsedNonce = await nonceRes.json();
        if (!nonceRes.ok) {
          setAuthError(
            parsedNonce?.error?.message ||
              "Failed to request authentication nonce."
          );
          return false;
        }
        nonceJson = parsedNonce;
      }

      const siwsMessage = buildSiwsMessage({
        domain: nonceJson.domain || window.location.host,
        address,
        statement:
          "Sign in to Veyoph Private Compute Infrastructure on Solana. This off-chain Ed25519 signature verifies wallet ownership without gas fees, token approvals, or fund transfers.",
        uri: nonceJson.uri || window.location.origin,
        version: "1",
        chainId: SOLANA_MAINNET_CHAIN_ID,
        nonce: nonceJson.nonce,
        issuedAt: nonceJson.issuedAt,
        expirationTime: nonceJson.expiresAt,
      });

      let signature: string;
      try {
        signature = await signMessageUtf8(siwsMessage);
      } catch {
        setAuthError(
          "Signature request was declined in your Solana wallet. Wallet connection remains active, but private features require Sign-In."
        );
        return false;
      }

      const verifyRes = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          message: siwsMessage,
          signature,
        }),
      });

      const verifyJson = await verifyRes.json();
      if (!verifyRes.ok) {
        setAuthError(
          verifyJson?.error?.message || "Ed25519 signature verification failed."
        );
        return false;
      }

      const verifiedWallet =
        (verifyJson.walletAddress as string | undefined) ?? address;
      setSessionData((prev) => ({
        authenticated: true,
        authConfigured: true,
        walletAddress: verifiedWallet,
        chainId: (verifyJson.chainId as number | undefined) ?? activeChainId,
        isAdmin: Boolean(verifyJson.isAdmin),
        csrfToken:
          (verifyJson.csrfToken as string | undefined) ?? prev.csrfToken,
        expiresAt:
          (verifyJson.expiresAt as string | undefined) ?? prev.expiresAt,
        privacyDefaults: verifyJson.privacyDefaults ?? prev.privacyDefaults,
        tokenStanding: connectedStanding ?? prev.tokenStanding,
      }));
      setIsLoading(false);

      void (async () => {
        try {
          const standingRes = await fetch(
            `/api/token/standing?address=${encodeURIComponent(verifiedWallet)}`,
            { credentials: "include", cache: "no-store" }
          );
          if (!standingRes.ok) return;
          const standingJson = await standingRes.json();
          if (standingJson?.standing) {
            setConnectedStanding(standingJson.standing as WalletTokenStanding);
            setSessionData((prev) =>
              prev.authenticated
                ? {
                    ...prev,
                    tokenStanding: standingJson.standing as WalletTokenStanding,
                  }
                : prev
            );
          }
        } catch {
          // Non-blocking standing hydration
        }
      })();

      return true;
    } catch {
      setAuthError("Unable to complete Sign-In With Solana.");
      return false;
    } finally {
      setIsSigningIn(false);
    }
  }, [address, chainId, connectedStanding, isConnected, signMessageUtf8]);

  const signOut = useCallback(async () => {
    setAuthError(null);
    await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "include",
    });
    await disconnect();
    await refreshSession();
  }, [disconnect, refreshSession]);

  const switchToSolana = useCallback(async () => {
    setAuthError(null);
  }, []);

  const refreshTokenStanding = useCallback(async () => {
    const targetWallet =
      sessionData.walletAddress || (isConnected ? address : undefined);
    if (!targetWallet) {
      setConnectedStanding(null);
      return;
    }
    try {
      const res = await fetch(
        `/api/token/standing?address=${encodeURIComponent(targetWallet)}&refresh=1`,
        { credentials: "include", cache: "no-store" }
      );
      if (!res.ok) return;
      const json = await res.json();
      if (json.standing) {
        setConnectedStanding(json.standing as WalletTokenStanding);
        if (sessionData.authenticated) {
          setSessionData((prev) => ({
            ...prev,
            tokenStanding: json.standing as WalletTokenStanding,
          }));
        }
      }
    } catch {
      // Keep last resolved standing
    }
  }, [address, isConnected, sessionData.authenticated, sessionData.walletAddress]);

  useEffect(() => {
    if (sessionData.authenticated) {
      if (sessionData.tokenStanding) {
        setConnectedStanding(sessionData.tokenStanding);
      }
      return;
    }
    if (!isConnected || !address) {
      setConnectedStanding(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(
          `/api/token/standing?address=${encodeURIComponent(address)}`,
          { cache: "no-store" }
        );
        if (!res.ok || cancelled) return;
        const json = await res.json();
        if (!cancelled && json.standing) {
          setConnectedStanding(json.standing as WalletTokenStanding);
        }
      } catch {
        // Ignore transient RPC lookup errors
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [address, isConnected, sessionData.authenticated, sessionData.tokenStanding]);

  const activeTokenStanding = sessionData.authenticated
    ? (sessionData.tokenStanding ?? connectedStanding)
    : connectedStanding;

  const value = useMemo<AuthSessionState>(
    () => ({
      ...sessionData,
      tokenStanding: activeTokenStanding,
      isLoading,
      isSigningIn,
      authError,
      signIn,
      signOut,
      refreshSession,
      refreshTokenStanding,
      clearAuthError: () => setAuthError(null),
      switchToSolana,
    }),
    [
      activeTokenStanding,
      authError,
      isLoading,
      isSigningIn,
      refreshSession,
      refreshTokenStanding,
      sessionData,
      signIn,
      signOut,
      switchToSolana,
    ]
  );

  return (
    <AuthSessionContext.Provider value={value}>
      {children}
    </AuthSessionContext.Provider>
  );
}

export function useAuthSession(): AuthSessionState {
  const ctx = useContext(AuthSessionContext);
  if (!ctx) {
    throw new Error("useAuthSession must be used inside AppProviders");
  }
  return ctx;
}

export function AppProviders({
  initialUiMode = DEFAULT_UI_MODE,
  children,
}: {
  initialUiMode?: UiMode;
  children: React.ReactNode;
}) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: false,
            retry: 1,
          },
        },
      })
  );

  return (
    <UiModeProvider initialMode={initialUiMode}>
      <QueryClientProvider client={queryClient}>
        <SolanaWalletProvider>
          <AuthSessionManager>{children}</AuthSessionManager>
        </SolanaWalletProvider>
      </QueryClientProvider>
    </UiModeProvider>
  );
}
