import {
  buildPlainTextSupplyResponse,
  getLiveTokenSupplySnapshot,
} from "@/lib/supply/service";
import { resolveLiveTokenConfig } from "@/lib/token";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!resolveLiveTokenConfig().isLaunched) {
    return new Response("Not Found", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  try {
    const url = new URL(request.url);
    const excludeStaked =
      url.searchParams.get("exclude_staked") === "true" ||
      url.searchParams.get("exclude_staked") === "1";

    const snapshot = await getLiveTokenSupplySnapshot();
    return buildPlainTextSupplyResponse(
      excludeStaked
        ? snapshot.circulatingSupplyExcludingUserStaked
        : snapshot.circulatingSupply
    );
  } catch {
    return new Response("Service temporarily unavailable", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}
