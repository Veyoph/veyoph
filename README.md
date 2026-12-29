# Veyoph

**Private 16-Cloud GPU Infrastructure & Non-Custodial Settlement on Solana Mainnet.**

- **Live Platform:** [https://veyoph.fun](https://veyoph.fun)
- **OpenAPI 3.1 Spec:** [https://veyoph.fun/api/v1/openapi.json](https://veyoph.fun/api/v1/openapi.json)
- **Machine-Readable Docs:** [https://veyoph.fun/llms.txt](https://veyoph.fun/llms.txt)
- **X (Updates):** [@Veyoph](https://x.com/Veyoph)

Veyoph aggregates real-time GPU inventory across 16 global clouds, prices true workload Total Cost of Ownership (compute, storage, and egress), sizes open-weight LLMs across quantization levels, and provisions dedicated SSH/Jupyter GPU instances settled non-custodially on **Solana Mainnet**.

## Core Capabilities

1. **16-Cloud Real-Time GPU Aggregator (`/market`):** Live normalized inventory across Vast.ai, Runpod, Vultr, Cudo Compute, Akash Network, Lambda, Crusoe, Scaleway, Hyperstack, Massed Compute, Paperspace, Denvr, Verda, DigitalOcean, Boost Run, and Shadeform, paired with cross-cloud arbitrage spread detection and empirical 15-minute price history.
2. **Direct Solana SSH Provisioning & HTTP 402 (`x402`) Agent Gateway:** Provision dedicated GPUs with `USDC`, native `SOL`, `NVDAx`, or `SPL` tokens via Phantom, Solflare, Backpack, or autonomous HTTP `402 Payment Required` challenges (`POST /api/v1/agent/execute`). Includes a 1-hour `$0.00` Free GPU Trial with multi-layer Sybil protection.
3. **Anchor Non-Custodial Compute Escrow (`programs/veyoph-compute-escrow`):** Solana program (`DQvAhqSVGn2EESR4kKo3EedvQtFUeAGNwxDRVf5t2993`) supporting native `SOL` and `SPL` lease escrows, deterministic pro-rata early-exit refunds, and permissionless timeout recovery.
4. **AI Model VRAM Sizer (`/size`) & Token Economics Benchmarks (`/benchmarks`):** Exact parameter, KV-cache, and activation memory calculator paired with empirical `tok/s` and `$/1M tokens` throughput rankings across Nvidia B300, B200, H200, H100, A100, L40S, RTX 5090, and RTX 4090 hardware.
5. **Private Compute Desk (`/desk`) & Supplier Sealed-Bid Portal (`/suppliers`):** AES-256-GCM encrypted RFQs with secp256k1 Pedersen commitment Zero-Knowledge solvability proofs (`VeyophZkSolvabilityV1`) so suppliers bid competitively without seeing buyer budget ceilings.
6. **Verifiable Ed25519 Compute Receipts (`/verify`):** Deterministic `SHA-256` + Ed25519 signed `VeyophComputeReceiptV1` artifacts for independent offline auditability.
7. **Read-Only Agent API & Stdio MCP Server (`scripts/mcp-readonly-server.ts`):** Zero-auth JSON endpoints under `/api/v1/agent/*` plus a zero-dependency Model Context Protocol server for Claude Desktop, Cursor, and autonomous agents.

## Repository Structure

```text
programs/veyoph-compute-escrow/   Anchor Rust program for non-custodial SOL & SPL compute leases
scripts/mcp-readonly-server.ts    Zero-dependency stdio MCP server wrapping the live Agent API
src/app/                          Next.js 15 App Router pages and REST/x402 API routes
src/components/                   Lite & Pro terminal interfaces, Solana wallet modal, charts
src/lib/                          Solana RPC/tx builders, Ed25519 SIWS, ZK proofs, 16 cloud adapters
supabase/migrations/              Additive Postgres RLS schema and security-definer gateway RPCs
tests/                            Vitest unit & integration suites (Solana, SIWS, x402, ZK, market)
```

## Local Development

1. Copy `.env.example` to `.env.local` and populate your Supabase URL, gateway secret, and optional cloud API keys.
2. Install dependencies and start the development server:

```bash
npm install
npm run dev
```

3. Run static type verification and the test suite:

```bash
npm run typecheck
npm test
```

## Read-Only MCP Server

Connect any MCP-compatible coding assistant or autonomous agent directly to live Veyoph telemetry:

```bash
npm run mcp:agent
```

## License

Released under the [MIT License](./LICENSE).
