import { VEYOPH_GITHUB_REPO_URL } from "@/lib/repo-links";
import {
  solscanAccountUrl,
  VEYOPH_COMPUTE_ESCROW_PROGRAM_ID,
} from "@/lib/solana";
import { resolveLiveTokenConfig } from "@/lib/token";

export interface ChangelogLink {
  label: string;
  href: string;
  rel?: "alternate" | "related";
}

export interface ChangelogEntry {
  id: string;
  version: string;
  category: "SDK" | "MCP" | "Platform" | "Token" | "Contracts";
  title: string;
  publishedAt: string;
  displayDate: string;
  summary: string;
  highlights: string[];
  primaryUrl: string;
  links: ChangelogLink[];
}

const BASE_CHANGELOG_ENTRIES: readonly ChangelogEntry[] = [
  {
    id: "https://veyoph.fun/changelog#platform-1-0-0",
    version: "v1.0.0",
    category: "Platform",
    title:
      "Veyoph v1.0.0: Private 16-Cloud GPU Infrastructure & Non-Custodial Settlement on Solana Mainnet",
    publishedAt: "2026-12-29T09:00:00.000Z",
    displayDate: "2026-12-29",
    summary:
      "Launched Veyoph on Solana Mainnet, aggregating live dedicated GPU inventory across 16 global clouds with real-time Arbitrage Spread Radar, 1-click AI stack provisioning (vLLM, Ollama, ComfyUI, SGLang, Unsloth), Ed25519 Sign-In With Solana (Phantom, Solflare, Backpack), x402 autonomous agent leases, and verifiable 8-leaf SHA-256 Merkle compute receipts.",
    highlights: [
      "16-Cloud Live GPU Aggregation & Arbitrage Spread Radar: indexes real-time dedicated GPU offers across Vast.ai, Runpod, Cudo Compute, Vultr Cloud GPU, Akash Network, Lambda, Crusoe, Scaleway, Hyperstack, Massed Compute, Paperspace, Denvr, Verda, DigitalOcean, Boost Run, and Shadeform across Nvidia Blackwell (B300, B200, RTX 5090), Hopper (H200, H100), Ada (L40S, RTX 4090), and Ampere silicon.",
      "Solana Mainnet Escrow & Direct SSH Checkout: non-custodial GPU rental settlement in USDC, native SOL, and tokenized NVDAx via the veyoph_compute_escrow Anchor program with 30-minute buyer self-refund protection and zero-downtime in-place lease extensions.",
      "Ed25519 Sign-In With Solana, ZK Solvability & Merkle Receipts: gasless SIWS sessions, client-side Pedersen + Borromean zero-knowledge budget solvability proofs for Private Compute Desk RFQs, and offline-verifiable Ed25519 compute receipts at /verify.",
      "Autonomous Agent x402 & Stdio MCP Server: machine-native HTTP 402 quote-to-SSH lifecycle at POST /api/v1/agent/execute plus OpenAPI 3.1 discovery and MCP tools.",
    ],
    primaryUrl: "https://veyoph.fun/market",
    links: [
      {
        label: "Live 16-Cloud GPU Market (/market)",
        href: "https://veyoph.fun/market",
        rel: "alternate",
      },
      {
        label: "Arbitrage Spreads API (/api/v1/agent/spreads)",
        href: "https://veyoph.fun/api/v1/agent/spreads",
        rel: "related",
      },
      {
        label: "Veyoph Compute Escrow Program (Solscan)",
        href: solscanAccountUrl(VEYOPH_COMPUTE_ESCROW_PROGRAM_ID),
        rel: "related",
      },
      {
        label: "GitHub Repository (Veyoph/veyoph)",
        href: VEYOPH_GITHUB_REPO_URL,
        rel: "related",
      },
    ],
  },
];

function buildActiveChangelogEntries(): readonly ChangelogEntry[] {
  const live = resolveLiveTokenConfig();
  if (!live.isLaunched || !live.ca) {
    return BASE_CHANGELOG_ENTRIES;
  }

  const labelTicker = live.ticker || "Veyoph";
  const tokenEntry: ChangelogEntry = {
    id: "https://veyoph.fun/changelog#token-1-0-1",
    version: "v1.0.1",
    category: "Token",
    title: `Veyoph Ecosystem Token (${labelTicker}) Live on Solana Mainnet`,
    publishedAt: "2026-12-29T10:00:00.000Z",
    displayDate: "2026-12-29",
    summary: `Activated the official ${labelTicker} SPL token (${live.ca}) across Veyoph checkout (-0.15% extra settlement rebate), holder fee tiers, staking, and governance on Solana Mainnet.`,
    highlights: [
      `Official Solana SPL Mint: ${live.ca} verified on Solscan and active across GPU checkout and Desk settlement.`,
      `Deterministic Holder Utility Tiers: automatic OTC fee rebates up to 100% and elevated AI Broker and Agent API throughput via X-Veyoph-Wallet.`,
    ],
    primaryUrl: "https://veyoph.fun/token",
    links: [
      {
        label: `${labelTicker} Token Overview (/token)`,
        href: "https://veyoph.fun/token",
        rel: "alternate",
      },
      {
        label: live.buyLabel,
        href: live.buyUrl,
        rel: "related",
      },
      {
        label: "Solscan Token Mint",
        href: live.explorerUrl,
        rel: "related",
      },
    ],
  };

  return [tokenEntry, ...BASE_CHANGELOG_ENTRIES];
}

export function getChangelogEntries(): readonly ChangelogEntry[] {
  return buildActiveChangelogEntries();
}

export const CHANGELOG_ENTRIES: readonly ChangelogEntry[] =
  buildActiveChangelogEntries();
