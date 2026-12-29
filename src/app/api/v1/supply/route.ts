import { NextResponse } from "next/server";
import { getLiveTokenSupplySnapshot } from "@/lib/supply/service";
import { resolveLiveTokenConfig } from "@/lib/token";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!resolveLiveTokenConfig().isLaunched) {
    return NextResponse.json(
      { error: { code: "NOT_FOUND", message: "Supply endpoint is not active yet." } },
      { status: 404 }
    );
  }

  try {
    const snapshot = await getLiveTokenSupplySnapshot();
    return NextResponse.json(snapshot, {
      status: 200,
      headers: {
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
        "Access-Control-Allow-Origin": "*",
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: {
          code: "SUPPLY_RPC_UNAVAILABLE",
          message:
            err instanceof Error
              ? err.message
              : "Unable to query Solana Mainnet SPL supply state.",
        },
      },
      { status: 503 }
    );
  }
}
