import { z } from "zod";
import { NextResponse } from "next/server";
import { checkRateLimit, extractClientIdentifier, buildRateLimitHeaders } from "@/lib/rate-limit";
import { jsonError, PUBLIC_AGENT_HEADERS } from "@/lib/http";
import { getGpuPriceHistory } from "@/lib/providers/market-service";

const HistoryQuerySchema = z.object({
  model: z.string().trim().min(1).max(80),
});

export async function GET(request: Request) {
  const clientId = extractClientIdentifier(request.headers);
  const rl = checkRateLimit({
    namespace: "market:history",
    identifier: clientId,
    limit: 60,
    windowMs: 60_000,
  });

  if (!rl.allowed) {
    return jsonError({
      code: "RATE_LIMITED",
      message: "Too many price history requests.",
      status: 429,
      rateLimit: rl,
    });
  }

  const { searchParams } = new URL(request.url);
  const parsed = HistoryQuerySchema.safeParse({
    model: searchParams.get("model") || "",
  });

  if (!parsed.success) {
    return jsonError({
      code: "INVALID_MODEL",
      message: "Provide a valid GPU model query parameter.",
      status: 400,
      rateLimit: rl,
    });
  }

  const history = await getGpuPriceHistory(parsed.data.model);
  return NextResponse.json(history, {
    status: 200,
    headers: {
      ...PUBLIC_AGENT_HEADERS,
      ...buildRateLimitHeaders(rl),
    },
  });
}
