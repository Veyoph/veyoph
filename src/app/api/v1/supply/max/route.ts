import {
  SPL_MAX_SUPPLY_UNITS,
  buildPlainTextSupplyResponse,
  formatPlainDecimalTokens,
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

  return buildPlainTextSupplyResponse(
    formatPlainDecimalTokens(SPL_MAX_SUPPLY_UNITS)
  );
}
