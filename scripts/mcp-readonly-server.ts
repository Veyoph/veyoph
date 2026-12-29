/**
 * Veyoph Read-Only Model Context Protocol (MCP) JSON-RPC 2.0 stdio adapter.
 * Exposes read-only GPU discovery, offer filtering, cost calculation, NVDA purchasing power, and status tools
 * for autonomous AI agents without permitting fund expenditure or instance provisioning.
 *
 * Run with: npm run mcp:agent
 */

import * as readline from "node:readline";

const BASE_URL = (process.env.VEYOPH_API_URL || "https://veyoph.fun").replace(/\/+$/, "");

interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

const TOOLS = [
  {
    name: "discover_gpu_models",
    description:
      "List normalized GPU models currently available across connected providers with minimum and median USD/hr rates.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "search_gpu_offers",
    description:
      "Search normalized GPU rental offers filtered by model, minimum VRAM (GB), maximum hourly price per GPU (USD), and provider.",
    inputSchema: {
      type: "object",
      properties: {
        model: { type: "string" },
        min_vram_gb: { type: "number" },
        max_price_per_gpu_usd: { type: "number" },
        provider: {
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
        limit: { type: "integer", minimum: 1, maximum: 50 },
      },
      additionalProperties: false,
    },
  },
  {
    name: "calculate_compute_cost",
    description:
      "Perform deterministic GPU rental cost calculation given an offer_id or hourly_price_per_gpu_usd, gpu_count, and duration_hours.",
    inputSchema: {
      type: "object",
      required: ["duration_hours"],
      properties: {
        offer_id: { type: "string" },
        gpu_model: { type: "string" },
        gpu_count: { type: "integer", minimum: 1 },
        duration_hours: { type: "number", exclusiveMinimum: 0 },
        hourly_price_per_gpu_usd: { type: "number", minimum: 0 },
        storage_gb: { type: "number", minimum: 0 },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_nvda_purchasing_power_index",
    description:
      "Retrieve live Silicon Purchasing Power Index pricing 1 tokenized $NVDAx on Solana Mainnet in dedicated GPU hours across Vast.ai and Vultr.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "get_gpu_arbitrage_spreads",
    description:
      "Retrieve live cross-cloud GPU price spreads (floor, median, and ceiling USD/GPU/hr across 16 clouds), multi-duration dollar arbitrage savings, and cheapest 1-click crypto SSH floor offers.",
    inputSchema: {
      type: "object",
      properties: {
        tier: {
          type: "string",
          description:
            "Optional GPU tier filter such as b200_180gb, h200_141gb, h100_80gb, a100_80gb, l40s_48gb, rtx_5090_32gb, rtx_4090_24gb, or rtx_3090_24gb.",
        },
        hours: {
          type: "integer",
          minimum: 1,
          maximum: 720,
          description: "Duration window in hours (default 24).",
        },
        cryptoOnly: {
          type: "boolean",
          description: "Restrict quotes to Vast.ai and Vultr 1-click crypto SSH hosts.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_provider_status",
    description:
      "Retrieve current synchronization status across all 16 connected GPU clouds (Vast.ai, Runpod, Cudo Compute, Vultr Cloud GPU, Akash Network, Lambda, Crusoe, Scaleway, Hyperstack, Massed Compute, Paperspace, Denvr, Verda, DigitalOcean, Boost Run, and Shadeform Excess).",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
];

function send(payload: Record<string, unknown>): void {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

async function handleToolCall(name: string, args: Record<string, unknown> = {}) {
  if (name === "discover_gpu_models") {
    const res = await fetch(`${BASE_URL}/api/v1/agent/models`);
    return await res.json();
  }
  if (name === "search_gpu_offers") {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(args)) {
      if (v !== undefined && v !== null) qs.set(k, String(v));
    }
    const res = await fetch(`${BASE_URL}/api/v1/agent/offers?${qs.toString()}`);
    return await res.json();
  }
  if (name === "calculate_compute_cost") {
    const res = await fetch(`${BASE_URL}/api/v1/agent/calculate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(args),
    });
    return await res.json();
  }
  if (name === "get_nvda_purchasing_power_index") {
    const res = await fetch(`${BASE_URL}/api/v1/agent/nvda-index`);
    return await res.json();
  }
  if (name === "get_gpu_arbitrage_spreads") {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(args)) {
      if (v !== undefined && v !== null) qs.set(k, String(v));
    }
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    const res = await fetch(`${BASE_URL}/api/v1/agent/spreads${suffix}`);
    return await res.json();
  }
  if (name === "get_provider_status") {
    const res = await fetch(`${BASE_URL}/api/v1/agent/status`);
    return await res.json();
  }
  throw new Error(`Unknown read-only tool: ${name}`);
}

const rl = readline.createInterface({
  input: process.stdin,
  terminal: false,
});

rl.on("line", async (line) => {
  if (!line.trim()) return;
  let req: JsonRpcRequest;
  try {
    req = JSON.parse(line) as JsonRpcRequest;
  } catch {
    send({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32700, message: "Parse error" },
    });
    return;
  }

  if (req.id === undefined) return;

  try {
    if (req.method === "initialize") {
      send({
        jsonrpc: "2.0",
        id: req.id,
        result: {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "veyoph-readonly-mcp", version: "1.0.0" },
        },
      });
      return;
    }

    if (req.method === "tools/list") {
      send({
        jsonrpc: "2.0",
        id: req.id,
        result: { tools: TOOLS },
      });
      return;
    }

    if (req.method === "tools/call") {
      const toolName = String(req.params?.name || "");
      const toolArgs = (req.params?.arguments as Record<string, unknown>) || {};
      const data = await handleToolCall(toolName, toolArgs);
      send({
        jsonrpc: "2.0",
        id: req.id,
        result: {
          content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
        },
      });
      return;
    }

    send({
      jsonrpc: "2.0",
      id: req.id,
      error: { code: -32601, message: `Method not found: ${req.method}` },
    });
  } catch (err) {
    send({
      jsonrpc: "2.0",
      id: req.id,
      error: {
        code: -32000,
        message: err instanceof Error ? err.message : "Tool execution failed",
      },
    });
  }
});
