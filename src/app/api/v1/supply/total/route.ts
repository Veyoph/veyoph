import {
  buildPlainTextSupplyResponse,
  getLiveTokenSupplySnapshot,
} from "@/lib/supply/service";
import { resolveLiveTokenConfig } from "@/lib/token";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!resolveLiveTokenConfig().isLaunched) {
    return new Response("Not Found", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  try {
    const snapshot = await getLiveTokenSupplySnapshot();
    return buildPlainTextSupplyResponse(snapshot.totalSupply);
  } catch {
    return new Response("Service temporarily unavailable", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}
