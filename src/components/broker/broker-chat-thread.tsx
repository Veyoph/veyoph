"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Bot,
  Check,
  Coins,
  Copy,
  EyeOff,
  Loader2,
  RefreshCw,
  Send,
  Server,
  Trash2,
  User,
} from "lucide-react";
import { useAuthSession } from "@/components/providers/app-providers";
import { BrokerInlineCryptoCard } from "@/components/rentals/broker-inline-crypto-card";
import type { BrokerRecommendationResponse } from "@/lib/broker/service";
import { formatProviderName } from "@/lib/providers/types";
import type { VastRentalView } from "@/lib/rentals/service";
import { isValidSolanaTxSignature } from "@/lib/solana";
import { resolveLiveTokenConfig } from "@/lib/token";

type ChatMessage =
  | {
      id: string;
      role: "user";
      text: string;
      createdAt: string;
    }
  | {
      id: string;
      role: "assistant";
      kind: "recommendation";
      query: string;
      recommendation: BrokerRecommendationResponse;
      selectedOfferId?: string;
      createdAt: string;
    }
  | {
      id: string;
      role: "assistant";
      kind: "rentals_list";
      rentals: VastRentalView[];
      note?: string;
      createdAt: string;
    }
  | {
      id: string;
      role: "assistant";
      kind: "text";
      text: string;
      isError?: boolean;
      createdAt: string;
    };

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function isMyRentalsCommand(text: string): boolean {
  const lower = text.trim().toLowerCase();
  return (
    /^(?:my\s+(?:instances|nodes|rentals)|show\s+(?:my\s+)?(?:instances|rentals|nodes)|active\s+nodes)$/i.test(
      lower
    ) ||
    lower.includes("мои инстанс") ||
    lower.includes("мои нод") ||
    lower.includes("мои аренд") ||
    lower === "статус" ||
    lower === "status"
  );
}

export function BrokerChatThread({ compact = false }: { compact?: boolean }) {
  const auth = useAuthSession();
  const liveToken = resolveLiveTokenConfig();
  const railExample = liveToken.isLaunched ? liveToken.ticker : "USDC";

  const chatStarters = [
    `Rent an Nvidia A100 on Vultr for 2h with ${railExample}`,
    `Rent an RTX 4090 on Vast.ai for 2h with ${railExample}`,
    "Арендуй мне A100 на Vultr на 3 часа за крипту",
    "What GPU do I need for a 32B language model?",
  ];

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [prompt, setPrompt] = useState<string>("");
  const [maxHourlyBudget, setMaxHourlyBudget] = useState<string>("");
  const [privateSession, setPrivateSession] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(false);
  const [quotaNote, setQuotaNote] = useState<string | null>(null);
  const [latestQuote, setLatestQuote] = useState<VastRentalView | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages.length, loading]);

  useEffect(() => {
    return () => {
      setMessages([]);
    };
  }, []);

  const handleClearChat = () => {
    setMessages([]);
    setLatestQuote(null);
    setPrompt("");
  };

  const handleSelectOfferForMessage = (msgId: string, offerId: string) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId && m.role === "assistant" && m.kind === "recommendation"
          ? { ...m, selectedOfferId: offerId }
          : m
      )
    );
  };

  const fetchAndRenderMyRentals = async (note?: string) => {
    if (!auth.authenticated) {
      setMessages((prev) => [
        ...prev,
        {
          id: makeId(),
          role: "assistant",
          kind: "text",
          text: "Connect your Solana wallet and complete gasless SIWS sign-in to view or control your active crypto instances in chat.",
          createdAt: new Date().toISOString(),
        },
      ]);
      return;
    }

    const res = await fetch("/api/rentals", { credentials: "include" });
    const json = await res.json();
    if (!res.ok) {
      setMessages((prev) => [
        ...prev,
        {
          id: makeId(),
          role: "assistant",
          kind: "text",
          text: json?.error?.message || "Unable to fetch active GPU rentals.",
          isError: true,
          createdAt: new Date().toISOString(),
        },
      ]);
      return;
    }

    setMessages((prev) => [
      ...prev,
      {
        id: makeId(),
        role: "assistant",
        kind: "rentals_list",
        rentals: (json.rentals ?? []) as VastRentalView[],
        note,
        createdAt: new Date().toISOString(),
      },
    ]);
  };

  const sendChatMessage = async (overrideText?: string) => {
    const text = (overrideText ?? prompt).trim();
    if (text.length < 2 || loading) return;

    if (!overrideText) {
      setPrompt("");
    }

    const userMsg: ChatMessage = {
      id: makeId(),
      role: "user",
      text,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);

    try {
      if (isMyRentalsCommand(text)) {
        await fetchAndRenderMyRentals();
        return;
      }

      /* Direct Solana Base58 tx signature pasted in chat */
      const tokenCandidate = text.split(/\s+/).find((tok) =>
        isValidSolanaTxSignature(tok)
      );
      if (
        tokenCandidate &&
        latestQuote &&
        latestQuote.status === "quoted" &&
        auth.csrfToken
      ) {
        const confirmRes = await fetch(`/api/rentals/${latestQuote.id}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-veyoph-csrf": auth.csrfToken,
          },
          credentials: "include",
          body: JSON.stringify({
            action: "confirm_payment",
            txHash: tokenCandidate,
          }),
        });
        const confirmJson = await confirmRes.json();
        if (!confirmRes.ok) {
          setMessages((prev) => [
            ...prev,
            {
              id: makeId(),
              role: "assistant",
              kind: "text",
              text:
                confirmJson?.error?.message ||
                "Unable to verify that transaction signature on Solana Mainnet.",
              isError: true,
              createdAt: new Date().toISOString(),
            },
          ]);
          return;
        }
        const updatedRental = confirmJson.rental as VastRentalView;
        setLatestQuote(updatedRental);
        setMessages((prev) => [
          ...prev,
          {
            id: makeId(),
            role: "assistant",
            kind: "rentals_list",
            rentals: [updatedRental],
            note: `Verified Solana transaction for ${updatedRental.rentalCode}. Container status: ${updatedRental.status}.`,
            createdAt: new Date().toISOString(),
          },
        ]);
        return;
      }

      if (text.length < 4) {
        setMessages((prev) => [
          ...prev,
          {
            id: makeId(),
            role: "assistant",
            kind: "text",
            text: `Describe your GPU model, VRAM requirement, or rental duration (for example: Rent RTX 4090 on Vast.ai for 2h with ${railExample}).`,
            createdAt: new Date().toISOString(),
          },
        ]);
        return;
      }

      const budgetNum = maxHourlyBudget ? Number(maxHourlyBudget) : undefined;
      const res = await fetch("/api/broker", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          prompt: text,
          ...(budgetNum && budgetNum > 0
            ? { maxHourlyBudgetUsd: budgetNum }
            : {}),
          privateSession,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          {
            id: makeId(),
            role: "assistant",
            kind: "text",
            text:
              json?.error?.message ||
              "Unable to evaluate GPU recommendation right now.",
            isError: true,
            createdAt: new Date().toISOString(),
          },
        ]);
        return;
      }

      const rec = json.recommendation as BrokerRecommendationResponse;
      setQuotaNote(
        `${json.holderTierLabel || (json.quotaTier === "authenticated" ? "Authenticated" : "Public preview")}: ${json.quotaRemaining}${json.quotaLimit ? `/${json.quotaLimit}` : ""} left`
      );

      setMessages((prev) => [
        ...prev,
        {
          id: makeId(),
          role: "assistant",
          kind: "recommendation",
          query: text,
          recommendation: rec,
          selectedOfferId: rec.vastCryptoOffers[0]?.offerId,
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: makeId(),
          role: "assistant",
          kind: "text",
          text: "Network error while contacting Veyoph AI Compute Broker.",
          isError: true,
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col rounded-[2px] border border-[#26382D] bg-[#0C120E]">
      {/* Chat Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#26382D] bg-[#101B14] px-4 py-2.5 font-mono text-[11px]">
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[#E5E9E4]">
            <input
              type="checkbox"
              checked={privateSession}
              onChange={(e) => {
                setPrivateSession(e.target.checked);
                if (e.target.checked) handleClearChat();
              }}
              className="h-3.5 w-3.5 accent-[#16834B]"
            />
            <EyeOff className="h-3 w-3 text-[#51B67C]" />
            <span>Private Chat (Zero Prompt Logs)</span>
          </label>
          <a
            href="https://runmoth.ai"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#8F9D93] transition-colors hover:text-[#E5E9E4]"
          >
            · Moth Private Inference
          </a>
          {quotaNote && <span className="text-[#65736A]">· {quotaNote}</span>}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchAndRenderMyRentals()}
            className="inline-flex items-center gap-1 rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1 text-[10px] uppercase text-[#51B67C] hover:border-[#51B67C]"
          >
            <Server className="h-3 w-3" />
            My Nodes
          </button>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleClearChat}
              className="inline-flex items-center gap-1 rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1 text-[10px] uppercase text-[#8F9D93] hover:text-[#E5E9E4]"
            >
              <Trash2 className="h-3 w-3" />
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Conversation Area */}
      <div
        className={`space-y-4 overflow-y-auto p-4 ${
          compact ? "max-h-[430px] min-h-[290px]" : "max-h-[680px] min-h-[380px]"
        }`}
      >
        {/* Welcome Assistant Message */}
        <div className="rounded-[2px] border border-[#146B45] bg-[#060907] p-4">
          <div className="flex items-center gap-2 font-mono text-[10px] tracking-widest text-[#51B67C]">
            <Bot className="h-3.5 w-3.5" />
            Veyoph AI Compute Broker · Pure-Crypto Checkout
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[#E5E9E4]">
            Ask for any GPU or AI workload in English or Russian, and rent
            Vast.ai or Vultr GPUs <strong>directly inside this chat</strong>{" "}
            using{" "}
            {liveToken.isLaunched ? (
              <>
                <span className="font-mono text-[#51B67C]">USDC</span>,{" "}
                <span className="font-mono text-[#51B67C]">SOL</span>,{" "}
                <span className="font-mono text-[#51B67C]">NVDAx</span>, or{" "}
                <span className="font-mono text-[#51B67C]">
                  {liveToken.ticker}
                </span>
              </>
            ) : (
              <>
                <span className="font-mono text-[#51B67C]">USDC</span>,{" "}
                <span className="font-mono text-[#51B67C]">SOL</span>, or{" "}
                <span className="font-mono text-[#51B67C]">NVDAx</span>
              </>
            )}{" "}
            on Solana Mainnet. SSH keys (.pem) generate locally in your browser
            and container SSH credentials appear right in the thread.
          </p>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {(compact ? chatStarters.slice(0, 2) : chatStarters).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => void sendChatMessage(s)}
                disabled={loading}
                className="rounded-[2px] border border-[#26382D] bg-[#0C120E] px-2.5 py-1.5 text-left font-mono text-[11px] text-[#E5E9E4] transition-colors hover:border-[#51B67C] hover:bg-[#101B14]"
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {/* Thread Messages */}
        {messages.map((msg) => {
          if (msg.role === "user") {
            return (
              <div key={msg.id} className="flex justify-end">
                <div className="max-w-[85%] rounded-[2px] border border-[#16834B] bg-[#0C442C]/50 px-4 py-2.5 text-xs text-[#E5E9E4]">
                  <div className="mb-1 flex items-center justify-end gap-1.5 font-mono text-[10px] uppercase text-[#51B67C]">
                    <span>You</span>
                    <User className="h-3 w-3" />
                  </div>
                  <div>{msg.text}</div>
                </div>
              </div>
            );
          }

          if (msg.kind === "text") {
            return (
              <div
                key={msg.id}
                className={`rounded-[2px] border p-4 text-xs ${
                  msg.isError
                    ? "border-[#CB6363] bg-[#1A0D0D] text-[#E5A4A4]"
                    : "border-[#26382D] bg-[#060907] text-[#E5E9E4]"
                }`}
              >
                <div className="mb-1 flex items-center gap-1.5 font-mono text-[10px] text-[#51B67C]">
                  <Bot className="h-3.5 w-3.5" />
                  <span>Veyoph Broker</span>
                </div>
                <div>{msg.text}</div>
              </div>
            );
          }

          if (msg.kind === "rentals_list") {
            return (
              <div
                key={msg.id}
                className="rounded-[2px] border border-[#16834B] bg-[#060907] p-4 font-mono text-xs"
              >
                <div className="flex items-center justify-between gap-2 text-[10px] uppercase text-[#51B67C]">
                  <span className="inline-flex items-center gap-1.5">
                    <Server className="h-3.5 w-3.5" />
                    Active Crypto Nodes ({msg.rentals.length})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void fetchAndRenderMyRentals("Refreshed node status.")
                    }
                    className="inline-flex items-center gap-1 text-[#8F9D93] hover:text-[#E5E9E4]"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Refresh
                  </button>
                </div>

                {msg.note && (
                  <p className="mt-1.5 text-[11px] text-[#8F9D93]">{msg.note}</p>
                )}

                {msg.rentals.length === 0 ? (
                  <p className="mt-2 text-[#8F9D93]">
                    No crypto rentals yet. Ask me for any GPU (for example:
                    &ldquo;Rent RTX 4090 on Vast.ai for 2h&rdquo;) to boot one
                    right here in chat.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {msg.rentals.slice(0, 5).map((r) => (
                      <div
                        key={r.id}
                        className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#E5E9E4]">
                            {r.rentalCode} · {r.gpuCount}x {r.gpuModel} (
                            <span className="uppercase text-[#51B67C]">
                              {r.status}
                            </span>
                            )
                          </span>
                          <span className="text-[11px] text-[#8F9D93]">
                            {r.paymentAmountFormatted} {r.paymentSymbol}
                          </span>
                        </div>

                        {r.sshCommand && (
                          <div className="mt-2 flex items-center justify-between gap-2 rounded-[2px] bg-[#060907] px-2.5 py-1.5">
                            <code className="overflow-x-auto text-[11px] text-[#51B67C]">
                              {r.sshCommand}
                            </code>
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard.writeText(
                                  r.sshCommand!
                                );
                                setCopiedId(r.id);
                                setTimeout(() => setCopiedId(null), 1800);
                              }}
                              className="inline-flex items-center gap-1 rounded-[2px] border border-[#16834B] bg-[#0C442C] px-2 py-0.5 text-[10px] uppercase text-[#E5E9E4]"
                            >
                              {copiedId === r.id ? (
                                <Check className="h-3 w-3 text-[#51B67C]" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              {copiedId === r.id ? "Copied" : "SSH"}
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          }

          const rec = msg.recommendation;
          return (
            <div
              key={msg.id}
              className="rounded-[2px] border border-[#26382D] bg-[#060907] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#26382D] pb-2.5 font-mono text-[10px]">
                <span className="inline-flex items-center gap-1.5 text-[#51B67C]">
                  <Bot className="h-3.5 w-3.5" />
                  Veyoph Broker · {rec.recommendedGpu}
                </span>
                <span className="text-[#8F9D93]">
                  Min VRAM {rec.minimumTotalVramGb} GB ·{" "}
                  {rec.estimatedDurationHours}h window
                </span>
              </div>

              <p className="mt-3 text-xs leading-relaxed text-[#E5E9E4]">
                {rec.reasonForRecommendation}
              </p>

              {rec.vastCryptoOffers.length > 0 && (
                <BrokerInlineCryptoCard
                  offers={rec.vastCryptoOffers}
                  initialDurationHours={rec.estimatedDurationHours}
                  initialAsset={rec.preferredPaymentAsset}
                  selectedOfferId={msg.selectedOfferId}
                  onSelectOfferId={(offerId) =>
                    handleSelectOfferForMessage(msg.id, offerId)
                  }
                  onRentalUpdated={(rental) => setLatestQuote(rental)}
                />
              )}

              {!compact && rec.matchingOffers.length > 0 && (
                <div className="mt-4 overflow-x-auto rounded-[2px] border border-[#26382D] bg-[#0C120E]">
                  <table className="w-full border-collapse text-left font-mono text-[11px]">
                    <thead>
                      <tr className="border-b border-[#26382D] bg-[#101B14] text-[10px] uppercase text-[#8F9D93]">
                        <th className="px-3 py-2">GPU</th>
                        <th className="px-3 py-2">Provider</th>
                        <th className="px-3 py-2">Rate</th>
                        <th className="px-3 py-2">
                          {rec.estimatedDurationHours}h Est.
                        </th>
                        <th className="px-3 py-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#26382D]">
                      {rec.matchingOffers.map((o) => (
                        <tr key={o.offerId}>
                          <td className="px-3 py-2 text-[#E5E9E4]">
                            {o.gpuCount}x {o.gpuModel} ({o.totalVramGb} GB)
                          </td>
                          <td className="px-3 py-2 text-[#8F9D93]">
                            {formatProviderName(o.provider)} · {o.region}
                          </td>
                          <td className="px-3 py-2 text-[#51B67C] tabular-nums">
                            ${o.hourlyPriceUsd.toFixed(2)}/h
                          </td>
                          <td className="px-3 py-2 text-[#E5E9E4] tabular-nums">
                            ${o.estimatedRunCostUsd.toFixed(2)}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {o.cryptoCheckoutAvailable ? (
                              <button
                                type="button"
                                onClick={() =>
                                  handleSelectOfferForMessage(msg.id, o.offerId)
                                }
                                className="inline-flex items-center gap-1 rounded-[2px] border border-[#51B67C] bg-[#0C442C] px-2 py-0.5 text-[10px] uppercase text-[#E5E9E4] hover:bg-[#16834B]"
                              >
                                <Coins className="h-3 w-3 text-[#51B67C]" />
                                Select in Chat
                              </button>
                            ) : (
                              <a
                                href={o.sourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[#8F9D93] hover:text-[#E5E9E4]"
                              >
                                Provider
                                <ArrowUpRight className="h-3 w-3" />
                              </a>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })}

        {loading && (
          <div className="flex items-center gap-2 rounded-[2px] border border-[#26382D] bg-[#060907] px-4 py-3 font-mono text-xs text-[#8F9D93]">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#51B67C]" />
            <span>
              Scanning live Vast.ai &amp; multi-cloud supply and preparing
              in-chat Solana checkout...
            </span>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Chat Composer Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendChatMessage();
        }}
        className="border-t border-[#26382D] bg-[#060907] p-3"
      >
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={`Message AI Broker: Rent RTX 4090 on Vast.ai for 2h with ${railExample} (or type 'my instances')`}
            className="flex-1 rounded-[2px] border border-[#26382D] bg-[#0C120E] px-3.5 py-2.5 text-xs text-[#E5E9E4] placeholder:text-[#65736A]"
          />
          {!compact && (
            <input
              type="number"
              min={0.1}
              step="0.25"
              value={maxHourlyBudget}
              onChange={(e) => setMaxHourlyBudget(e.target.value)}
              placeholder="Max $/hr"
              aria-label="Optional maximum hourly budget USD"
              className="w-full rounded-[2px] border border-[#26382D] bg-[#0C120E] px-3 py-2.5 font-mono text-xs text-[#E5E9E4] sm:w-28"
            />
          )}
          <button
            type="submit"
            disabled={loading || prompt.trim().length < 2}
            className="inline-flex items-center justify-center gap-1.5 rounded-[2px] border border-[#51B67C] bg-[#16834B] px-4 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-[#060907] transition-colors hover:bg-[#51B67C] disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            Send
          </button>
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[#65736A]">
          <span>
            Solana Mainnet ·{" "}
            {liveToken.isLaunched
              ? `USDC / SOL / NVDAx / ${liveToken.ticker}`
              : "USDC / SOL / NVDAx"}{" "}
            · Paste Solana tx signature anytime to verify
          </span>
          {liveToken.isLaunched ? (
            <Link
              href="/utility#token-standing"
              className="text-[#51B67C] hover:underline"
            >
              {auth.tokenStanding
                ? `${auth.tokenStanding.tier.shortLabel} (${auth.tokenStanding.tier.brokerLimit15m}/15m)`
                : `${liveToken.ticker} Quotas & Fee Rebates`}
            </Link>
          ) : (
            <span className="text-[#51B67C]">
              Non-custodial Anchor Escrow
            </span>
          )}
        </div>
      </form>
    </div>
  );
}
