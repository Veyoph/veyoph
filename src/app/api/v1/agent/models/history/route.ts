import { z } from "zod";
import { jsonAgent, jsonError } from "@/lib/http";
import { checkAgentTieredRateLimit } from "@/lib/agent-rate-limit";
import { getAgentModelPriceHistory } from "@/lib/providers/market-service";

const ALLOWED_HISTORY_PARAMS = new Set([
  "model",
  "window",
  "interval",
  "category",
]);

const HISTORY_PARAM_HINTS: Record<string, string> = {
  gpu_model: "use model",
  gpu: "use model",
  range: "use window",
  period: "use window",
  timeframe: "use window",
  resolution: "use interval",
  step: "use interval",
  bucket: "use interval",
  product_category: "use category",
};

const HistoryQuerySchema = z.object({
  model: z.string().trim().min(1, "model is required").max(80),
  window: z.enum(["24h", "7d", "30d"]).optional().default("24h"),
  interval: z.enum(["15m", "1h", "1d"]).optional().default("15m"),
  category: z
    .enum([
      "all",
      "dedicated_instance",
      "secure_pod",
      "community_pod",
      "cloud_vm",
      "bare_metal",
      "decentralized_lease",
      "interruptible_spot",
    ])
    .optional()
    .default("all"),
});

export async function GET(request: Request) {
  const { rateLimit: rl, tierHeaders } = await checkAgentTieredRateLimit({
    request,
    namespace: "agent:models:history",
    endpointKind: "read",
  });

  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message:
        "Agent API rate limit exceeded. Pass X-Veyoph-Wallet (Base58 Solana address) for authenticated throughput.",
      status: 429,
      rateLimit: rl,
    });
  }

  const { searchParams } = new URL(request.url);
  const unknownParams: string[] = [];
  const raw: Record<string, string> = {};

  searchParams.forEach((value, key) => {
    if (!ALLOWED_HISTORY_PARAMS.has(key)) {
      if (!unknownParams.includes(key)) {
        unknownParams.push(key);
      }
      return;
    }
    if (value !== "") {
      raw[key] = value;
    }
  });

  if (unknownParams.length > 0) {
    const hints: Record<string, string> = {};
    const hintParts: string[] = [];
    for (const key of unknownParams) {
      const hint = HISTORY_PARAM_HINTS[key];
      if (hint) {
        hints[key] = hint;
        hintParts.push(`${key} (${hint})`);
      } else {
        hintParts.push(key);
      }
    }

    return jsonError({
      code: "UNKNOWN_QUERY_PARAMETER",
      message: `Unknown query parameter(s): ${hintParts.join(", ")}. Allowed parameters: ${Array.from(ALLOWED_HISTORY_PARAMS).join(", ")}.`,
      status: 400,
      rateLimit: rl,
      details: {
        unknown_parameters: unknownParams,
        hints,
        allowed_parameters: Array.from(ALLOWED_HISTORY_PARAMS),
      },
    });
  }

  const parsed = HistoryQuerySchema.safeParse(raw);
  if (!parsed.success) {
    return jsonError({
      code: "VALIDATION_ERROR",
      message: "Invalid query parameters for GPU price history.",
      status: 400,
      rateLimit: rl,
      details: parsed.error.flatten().fieldErrors,
    });
  }

  try {
    const history = await getAgentModelPriceHistory({
      model: parsed.data.model,
      window: parsed.data.window,
      interval: parsed.data.interval,
      category: parsed.data.category,
    });

    return jsonAgent(
      {
        object: "gpu_price_history",
        read_only: true,
        model: parsed.data.model,
        matched_models: history.matched_models,
        window: parsed.data.window,
        interval: parsed.data.interval,
        category: parsed.data.category,
        first_recorded_at: history.first_recorded_at,
        coverage_hours: history.coverage_hours,
        points: history.points,
      },
      200,
      rl,
      {
        ...tierHeaders,
        "Cache-Control": "public, max-age=60, stale-while-revalidate=120",
      }
    );
  } catch {
    return jsonError({
      code: "AGENT_PRICE_HISTORY_UNAVAILABLE",
      message: "Unable to query GPU price history.",
      status: 503,
      rateLimit: rl,
    });
  }
}
