import { getServerConfig } from "@/lib/env";
import { jsonAgent } from "@/lib/http";
import { SOLANA_NVDAX_MINT } from "@/lib/solana";
import { resolveLiveTokenConfig } from "@/lib/token";

export async function GET() {
  const cfg = getServerConfig();
  const liveToken = resolveLiveTokenConfig();
  const paymentAssets = liveToken.isLaunched
    ? ["USDC", "SOL", "NVDA", "SPL"]
    : ["USDC", "SOL", "NVDA"];

  const spec = {
    openapi: "3.1.0",
    info: {
      title:
        "Veyoph Autonomous Agent Discovery, x402 Solana Execution & Cryptographic Verification API",
      version: "1.0.0",
      description:
        "Normalized multi-cloud GPU discovery and real-time cross-cloud arbitrage spreads across 16 providers, genuine 15-minute GPU price history, deterministic compute cost calculation, HTTP 402 (x402) payment-gated autonomous GPU node execution on Solana Mainnet, secp256k1 ZK budget solvability proof verification, and Ed25519 + SHA-256 Merkle compute execution receipts.",
    },
    servers: [
      {
        url: cfg.appUrl,
        description: "Veyoph API Origin",
      },
    ],
    paths: {
      "/api/v1/agent/models": {
        get: {
          operationId: "discoverGpuModels",
          summary: "Discover available normalized GPU models and price floors",
          responses: {
            "200": { description: "Normalized GPU model catalog" },
            "429": { description: "Rate limit exceeded" },
          },
        },
      },
      "/api/v1/agent/models/history": {
        get: {
          operationId: "getGpuPriceHistory",
          summary:
            "Retrieve genuine 15-minute or rolled-up hourly/daily GPU price history with no backfill or interpolation",
          description:
            "Returns recorded historical min, median, and max USD/GPU/hr prices aggregated from live non-stale normalized offers. 15-minute buckets are retained for 35 days; hourly rollups are retained indefinitely. Missing intervals remain gaps.",
          parameters: [
            {
              name: "model",
              in: "query",
              required: true,
              description:
                "Canonical GPU model name or family prefix (e.g. H100, H100 SXM, A100 SXM, RTX 4090).",
              schema: { type: "string", minLength: 1, maxLength: 80 },
            },
            {
              name: "window",
              in: "query",
              required: false,
              description: "Lookback window relative to current UTC time.",
              schema: {
                type: "string",
                enum: ["24h", "7d", "30d"],
                default: "24h",
              },
            },
            {
              name: "interval",
              in: "query",
              required: false,
              description: "Time bucket aggregation interval.",
              schema: {
                type: "string",
                enum: ["15m", "1h", "1d"],
                default: "15m",
              },
            },
            {
              name: "category",
              in: "query",
              required: false,
              description:
                "Optional product category filter. Defaults to 'all' across all product categories.",
              schema: {
                type: "string",
                enum: [
                  "all",
                  "dedicated_instance",
                  "secure_pod",
                  "community_pod",
                  "cloud_vm",
                  "bare_metal",
                  "decentralized_lease",
                  "interruptible_spot",
                ],
                default: "all",
              },
            },
          ],
          responses: {
            "200": {
              description: "Recorded GPU price history series",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      object: { type: "string", const: "gpu_price_history" },
                      read_only: { type: "boolean", const: true },
                      model: { type: "string" },
                      matched_models: {
                        type: "array",
                        items: { type: "string" },
                      },
                      window: { type: "string", enum: ["24h", "7d", "30d"] },
                      interval: { type: "string", enum: ["15m", "1h", "1d"] },
                      category: { type: "string" },
                      first_recorded_at: {
                        type: ["string", "null"],
                        format: "date-time",
                      },
                      coverage_hours: { type: "number" },
                      points: {
                        type: "array",
                        items: {
                          type: "object",
                          properties: {
                            t: { type: "string", format: "date-time" },
                            min: { type: "number" },
                            median: { type: "number" },
                            max: { type: "number" },
                            offers: { type: "integer" },
                            providers: { type: "integer" },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
            "400": {
              description:
                "Missing model or invalid/unknown query parameter (returns allowed parameters and hints)",
            },
            "429": { description: "Rate limit exceeded" },
          },
        },
      },
      "/api/v1/agent/offers": {
        get: {
          operationId: "searchGpuOffers",
          summary:
            "Search and paginate normalized GPU rental offers across 16 live providers",
          description:
            "Returns paginated normalized GPU offers sorted by price_asc (lowest price_per_gpu_usd first, tie-broken deterministically by offer id) by default. Unknown query parameters are rejected with HTTP 400 and parameter hints. Paginating through all pages with default filters (available_only=true) returns exactly status.summary.filteredOffers offers.",
          parameters: [
            { name: "model", in: "query", schema: { type: "string" } },
            { name: "min_vram_gb", in: "query", schema: { type: "number" } },
            {
              name: "max_price_per_gpu_usd",
              in: "query",
              schema: { type: "number" },
            },
            {
              name: "provider",
              in: "query",
              schema: {
                type: "string",
                enum: [
                  "all",
                  "vast",
                  "runpod",
                  "cudo",
                  "vultr",
                  "akash",
                  "lambda",
                  "crusoe",
                  "scaleway",
                  "hyperstack",
                  "massedcompute",
                  "paperspace",
                  "denvr",
                  "verda",
                  "digitalocean",
                  "boostrun",
                  "excesssupply",
                ],
              },
            },
            { name: "region", in: "query", schema: { type: "string" } },
            { name: "gpu_count", in: "query", schema: { type: "integer" } },
            {
              name: "category",
              in: "query",
              schema: {
                type: "string",
                enum: [
                  "all",
                  "all_dedicated",
                  "dedicated_instance",
                  "secure_pod",
                  "community_pod",
                  "cloud_vm",
                  "bare_metal",
                  "decentralized_lease",
                  "interruptible_spot",
                ],
              },
            },
            {
              name: "available_only",
              in: "query",
              description:
                "When 'true' (default), excludes unavailable offers so total matches status.summary.filteredOffers. Set 'false' to include unavailable catalog entries (matching status.summary.totalOffers).",
              schema: {
                type: "string",
                enum: ["true", "false"],
                default: "true",
              },
            },
            {
              name: "sort",
              in: "query",
              description:
                "Deterministic sort order. Default is price_asc (ascending price_per_gpu_usd).",
              schema: {
                type: "string",
                enum: ["price_asc", "price_desc", "vram_desc"],
                default: "price_asc",
              },
            },
            {
              name: "offset",
              in: "query",
              description:
                "Zero-based pagination offset into the sorted matching offers list.",
              schema: { type: "integer", minimum: 0, default: 0 },
            },
            {
              name: "limit",
              in: "query",
              description: "Maximum offers returned per page (1 to 100).",
              schema: {
                type: "integer",
                minimum: 1,
                maximum: 100,
                default: 50,
              },
            },
          ],
          responses: {
            "200": {
              description:
                "Paginated normalized GPU offers with count (page size), total (all matching offers), offset, limit, sort, and next_offset (integer or null).",
            },
            "400": {
              description:
                "Invalid or unknown query parameters (includes allowed_parameters and alias hints)",
            },
            "429": { description: "Rate limit exceeded" },
          },
        },
      },
      "/api/v1/agent/calculate": {
        post: {
          operationId: "calculateRentalCost",
          summary:
            "Deterministically calculate total GPU-hours and estimated rental cost",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["duration_hours"],
                  properties: {
                    offer_id: { type: "string" },
                    gpu_model: { type: "string" },
                    gpu_count: { type: "integer", default: 1 },
                    duration_hours: { type: "number" },
                    hourly_price_per_gpu_usd: { type: "number" },
                    storage_gb: { type: "number", default: 0 },
                    storage_cost_per_gb_month_usd: { type: "number" },
                    egress_gb: { type: "number", default: 0 },
                    egress_cost_per_gb_usd: { type: "number" },
                    additional_flat_fees_usd: { type: "number", default: 0 },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "Deterministic cost breakdown" },
            "400": { description: "Invalid calculation input" },
            "404": { description: "Referenced offer_id not found" },
          },
        },
      },
      "/api/v1/agent/status": {
        get: {
          operationId: "getProviderStatus",
          summary:
            "Retrieve current GPU provider synchronization health, timestamps, and inventory counts",
          description:
            "summary.totalOffers counts all normalized catalog offers across all 16 providers including currently unavailable listings. summary.filteredOffers counts currently available offers (availability_status != 'unavailable').",
          responses: {
            "200": { description: "Provider status summary" },
          },
        },
      },
      "/api/v1/agent/execute": {
        post: {
          operationId: "executeAutonomousGpuLeaseX402",
          summary:
            "HTTP 402 (x402) payment-gated autonomous GPU provisioning on Solana Mainnet (101)",
          description:
            "Step 1 (unpaid): send desired GPU spec, sshPublicKey, paymentAsset (USDC, SOL, or NVDA), and maxSpendUsd ceiling with X-Veyoph-Wallet header; returns HTTP 402 Payment Required with exact Solana Mainnet payment quote and WWW-Authenticate x402 challenge. Step 2 (settled): broadcast on-chain SPL/lamport transfer or VeyophComputeEscrow PDA lock from the agent wallet and retry with X-Payment header containing base64 JSON {quoteId, txHash}; verifies Solana transaction signature and provisions live SSH container, returning HTTP 200 with rentalAccessToken.",
          requestBody: {
            required: false,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    walletAddress: { type: "string" },
                    offerId: { type: "string" },
                    gpuModel: { type: "string" },
                    gpuCount: { type: "integer", default: 1 },
                    durationHours: { type: "integer", default: 2 },
                    diskGb: { type: "integer", default: 80 },
                    dockerImage: {
                      type: "string",
                      description:
                        "1-click template URI (veyoph-tpl:...), Vultr OS preset, or any public Docker Hub / NGC / GHCR image (registry/org/image:tag).",
                    },
                    hfRepo: {
                      type: "string",
                      description:
                        "Optional Hugging Face model repository (owner/repo or huggingface.co URL) auto-staged via Rust hf_transfer into /workspace/models/<owner>/<repo> at boot.",
                    },
                    paymentAsset: {
                      type: "string",
                      enum: paymentAssets,
                      default: "USDC",
                    },
                    sshPublicKey: { type: "string" },
                    maxSpendUsd: { type: "number", default: 25 },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description:
                "Verified on-chain Solana settlement receipt, provisioned container details, and Bearer rentalAccessToken",
            },
            "402": {
              description:
                "x402 Payment Required challenge with quoteId, exact lamport or SPL atomic amount, and Solana settlement instructions",
            },
            "400": {
              description:
                "Validation error, spend cap exceeded, or unverified payment receipt",
            },
          },
        },
      },
      "/api/v1/agent/rentals/{id}": {
        get: {
          operationId: "getAgentRentalStatus",
          summary:
            "Poll live SSH host, port, and container lifecycle status using x402 Bearer rentalAccessToken",
          parameters: [
            {
              name: "id",
              in: "path",
              required: true,
              schema: { type: "string", format: "uuid" },
            },
          ],
          responses: {
            "200": { description: "Hydrated SSH host, port, and lease expiry" },
            "401": { description: "Missing or expired Bearer rentalAccessToken" },
          },
        },
        delete: {
          operationId: "terminateAgentRental",
          summary:
            "Terminate an active autonomous GPU instance using x402 Bearer rentalAccessToken",
          parameters: [
            {
              name: "id",
              in: "path",
              required: true,
              schema: { type: "string", format: "uuid" },
            },
          ],
          responses: {
            "200": { description: "Instance terminated" },
            "401": { description: "Missing or expired Bearer rentalAccessToken" },
          },
        },
      },
      "/api/v1/agent/rentals/{id}/extend": {
        post: {
          operationId: "extendAgentRental",
          summary:
            "HTTP 402 (x402) in-place GPU lease extension (+1h to +168h) on Solana Mainnet without container reboot",
          parameters: [
            {
              name: "id",
              in: "path",
              required: true,
              schema: { type: "string", format: "uuid" },
            },
            {
              name: "X-Payment",
              in: "header",
              required: false,
              schema: { type: "string" },
              description:
                "Step 2 settlement proof: JSON or base64 {\"quoteId\",\"txHash\"} on Solana Mainnet",
            },
          ],
          responses: {
            "200": {
              description:
                "Lease extended in place with updated leaseExpiresAt and refreshed Bearer rentalAccessToken",
            },
            "402": {
              description:
                "x402 Payment Required challenge with extension quoteId, unique escrow leaseId, and atomic token/lamport amount",
            },
            "401": { description: "Missing or expired Bearer rentalAccessToken" },
          },
        },
      },
      "/api/v1/agent/rentals/{id}/receipt": {
        get: {
          operationId: "getAgentRentalComputeReceipt",
          summary:
            "Fetch the Ed25519-signed 8-leaf SHA-256 Merkle Cryptographic Compute Receipt for an x402 agent GPU rental",
          parameters: [
            {
              name: "id",
              in: "path",
              required: true,
              schema: { type: "string", format: "uuid" },
            },
          ],
          responses: {
            "200": {
              description:
                "Signed VeyophComputeReceiptV1 JSON artifact with selective leaf redaction support",
            },
            "401": { description: "Missing or expired Bearer rentalAccessToken" },
          },
        },
      },
      "/api/v1/receipts/verify": {
        get: {
          operationId: "getComputeReceiptAuthorityMetadata",
          summary:
            "Retrieve the public Ed25519 receipt signing key and optional sample receipt (?sample=1)",
          responses: {
            "200": { description: "Ed25519 public key and Merkle leaf specification" },
          },
        },
        post: {
          operationId: "verifyComputeReceipt",
          summary:
            "Statelessly verify an Ed25519 + 8-leaf SHA-256 Merkle compute execution receipt (including selectively redacted receipts)",
          responses: {
            "200": { description: "Deterministic verification result" },
          },
        },
      },
      "/api/v1/zk/verify": {
        get: {
          operationId: "getZkSolvabilitySpec",
          summary:
            "Retrieve secp256k1 Pedersen generator H, Borromean 32-bit range proof specification, and optional sample proof (?sample=1)",
          responses: {
            "200": { description: "ZK solvability protocol parameters" },
          },
        },
        post: {
          operationId: "verifyZkSolvabilityProof",
          summary:
            "Statelessly verify a secp256k1 Pedersen + 32-bit Borromean Schnorr OR-ring budget solvability proof",
          responses: {
            "200": { description: "Deterministic ZK range and homomorphic sum verification result" },
          },
        },
      },
      ...(liveToken.isLaunched
        ? {
            "/api/v1/staking": {
              get: {
                operationId: "getStakingPoolSnapshot",
                summary: `Inspect live on-chain ${liveToken.ticker} staking vault state, APR tiers, and treasury reserve ledger on Solana Mainnet`,
                responses: {
                  "200": {
                    description:
                      "Live Solana SPL staking pool snapshot, epoch history, and buyback ledger",
                  },
                },
              },
            },
          }
        : {}),
      "/api/v1/agent/size": {
        get: {
          operationId: "sizeModelVramAndMatchOffers",
          summary:
            "Calculate deterministic LLM, MoE, and Diffusion VRAM requirements and match live multi-cloud GPU offers",
          responses: {
            "200": {
              description:
                "Deterministic VRAM breakdown and TCO-ranked GPU offers",
            },
          },
        },
      },
      "/api/v1/agent/templates": {
        get: {
          operationId: "listOneClickAiTemplates",
          summary:
            "List 1-click ready-to-run AI GPU stack templates (vLLM, Ollama, ComfyUI, Unsloth, SGLang, PyTorch 2.5)",
          responses: {
            "200": {
              description:
                "Preconfigured AI GPU templates and canonical veyoph-tpl URIs",
            },
          },
        },
      },
      "/api/v1/agent/benchmarks": {
        get: {
          operationId: "getGpuInferenceBenchmarks",
          summary:
            "Calculate roofline LLM tokens/sec throughput and live $/1M token economics across compatible GPU topologies",
          responses: {
            "200": {
              description:
                "Roofline tokens/sec, live $/1M tokens, and 1-click launch links",
            },
          },
        },
      },
      "/api/v1/agent/compare": {
        get: {
          operationId: "compareGpuOffersSideBySide",
          summary:
            "Compare up to 4 live GPU offers side-by-side on $/GB VRAM efficiency, settlement TCO, and open-weight LLM VRAM fit",
          responses: {
            "200": {
              description:
                "Side-by-side GPU comparison matrix, winner badges, and shareable /market?compare= URL",
            },
          },
        },
      },
      "/api/v1/agent/nvda-index": {
        get: {
          operationId: "getNvdaSiliconPurchasingPowerIndex",
          summary: `Live Silicon Purchasing Power Index pricing 1 tokenized NVDAx (${SOLANA_NVDAX_MINT}) in dedicated GPU hours across Vast.ai and Vultr on Solana Mainnet`,
          responses: {
            "200": {
              description:
                "Live NVDAx USD spot price, SPL mint metadata, and GPU-hours purchasing power rows with cheapest direct-checkout offerId per tier",
            },
          },
        },
      },
      "/api/v1/agent/spreads": {
        get: {
          operationId: "getCrossCloudGpuArbitrageSpreads",
          summary:
            "Calculate live cross-cloud GPU price spreads, median cloud benchmarks, multi-duration USD arbitrage savings, and 1-click crypto SSH floors across 16 connected providers",
          parameters: [
            {
              name: "tier",
              in: "query",
              required: false,
              description:
                "Optional GPU tier filter or comma-separated list (e.g. b200_180gb, h200_141gb, h100_80gb, a100_80gb, l40s_48gb, rtx_5090_32gb, rtx_4090_24gb, rtx_3090_24gb).",
              schema: { type: "string" },
            },
            {
              name: "hours",
              in: "query",
              required: false,
              description: "Lease duration window in hours (1 to 720, default 24).",
              schema: { type: "integer", minimum: 1, maximum: 720, default: 24 },
            },
            {
              name: "cryptoOnly",
              in: "query",
              required: false,
              description:
                "When true, restricts quotes to 1-click non-custodial crypto SSH providers (Vast.ai and Vultr Cloud GPU).",
              schema: { type: "boolean", default: false },
            },
          ],
          responses: {
            "200": {
              description:
                "Live 16-cloud floor, median, and ceiling per-GPU USD/hr spreads, dollar arbitrage savings, and direct Solana Mainnet crypto SSH floor offers",
            },
            "400": { description: "Invalid query parameter" },
            "429": { description: "Rate limit exceeded" },
          },
        },
      },
    },
  };

  return jsonAgent(spec, 200);
}
