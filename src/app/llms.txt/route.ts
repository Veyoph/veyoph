import {
  SOLANA_NVDAX_MINT,
  SOLANA_USDC_MINT,
  VEYOPH_COMPUTE_ESCROW_PROGRAM_ID,
} from "@/lib/solana";
import { resolveLiveTokenConfig } from "@/lib/token";

export const dynamic = "force-dynamic";

export async function GET() {
  const liveToken = resolveLiveTokenConfig();
  const lines = [
    "# Veyoph",
    "",
    "> Private 16-cloud GPU infrastructure, deterministic VRAM & cost engine, sealed-bid OTC desk, and non-custodial SSH compute escrow on Solana Mainnet.",
    "",
    "- Website: https://veyoph.fun",
    "- X: https://x.com/Veyoph",
    "- GitHub: https://github.com/Veyoph/veyoph",
    "- OpenAPI 3.1: https://veyoph.fun/api/v1/openapi.json",
    `- Compute Escrow Program (Solana Mainnet): ${VEYOPH_COMPUTE_ESCROW_PROGRAM_ID}`,
    `- Settlement Assets: USDC (${SOLANA_USDC_MINT}), Native SOL, NVDAx (${SOLANA_NVDAX_MINT})${
      liveToken.isLaunched && liveToken.ca
        ? `, ${liveToken.ticker} (${liveToken.ca})`
        : ""
    }`,
    "",
    "## Core Surfaces",
    "- /market : Live 16-cloud normalized GPU index, Arbitrage Spread Radar, and 1-click Vast.ai & Vultr Solana checkout",
    "- /size : Deterministic LLM, MoE, and Diffusion GQA VRAM sizer",
    "- /benchmarks : Roofline tokens/sec and $/1M tokens calculator",
    "- /templates : 1-click vLLM, Ollama, ComfyUI, SGLang, and Unsloth templates",
    "- /desk : Client-sealed AES-256-GCM + secp256k1 ZK solvability OTC compute desk",
    "- /suppliers : Ed25519 SIWS sealed-bid supplier portal",
    "- /verify : Browser & API verifier for Ed25519 8-leaf SHA-256 Merkle compute receipts and ZK solvability proofs",
    "- /docs : Full developer & Agent API documentation",
    "",
    "## Autonomous Agent API (v1)",
    "- GET /api/v1/agent/status",
    "- GET /api/v1/agent/models",
    "- GET /api/v1/agent/models/history",
    "- GET /api/v1/agent/offers",
    "- GET /api/v1/agent/spreads",
    "- GET /api/v1/agent/nvda-index",
    "- GET /api/v1/agent/compare",
    "- GET /api/v1/agent/size",
    "- GET /api/v1/agent/benchmarks",
    "- GET /api/v1/agent/templates",
    "- POST /api/v1/agent/calculate",
    "- POST /api/v1/agent/execute (HTTP 402 / x402 Solana settlement)",
    "- POST /api/v1/receipts/verify",
    "- POST /api/v1/zk/verify",
  ];

  if (liveToken.isLaunched && liveToken.ca) {
    lines.push(
      "",
      `## ${liveToken.ticker} Ecosystem Surfaces`,
      `- Official Solana Mint: ${liveToken.ca}`,
      `- Token Overview: https://veyoph.fun/token`,
      `- Holder Utility & Tiers: https://veyoph.fun/utility`,
      `- Staking Vault: https://veyoph.fun/stake`,
      `- Governance: https://veyoph.fun/vote`
    );
  }

  return new Response(`${lines.join("\n")}\n`, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=120, stale-while-revalidate=300",
    },
  });
}
