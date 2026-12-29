import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const VAST_ENDPOINTS = [
  "https://cloud.vast.ai/api/v0/bundles/",
  "https://console.vast.ai/api/v0/bundles/",
];

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json",
};

interface CacheEntry {
  expiresAt: number;
  body: string;
}

const memoryCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 45_000;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  let minRamMb = 22000;
  let limit = 45;

  if (req.method === "POST") {
    try {
      const payload = await req.json();
      const rawRam = Number(payload?.gpu_ram?.gte ?? payload?.minRamMb ?? 22000);
      const rawLimit = Number(payload?.limit ?? 45);
      if (Number.isFinite(rawRam) && rawRam >= 4000 && rawRam <= 512000) {
        minRamMb = Math.floor(rawRam);
      }
      if (Number.isFinite(rawLimit) && rawLimit >= 1 && rawLimit <= 60) {
        limit = Math.floor(rawLimit);
      }
    } catch {
      // Use defaults
    }
  } else {
    const url = new URL(req.url);
    const rawRam = Number(url.searchParams.get("minRamMb") || "22000");
    const rawLimit = Number(url.searchParams.get("limit") || "45");
    if (Number.isFinite(rawRam) && rawRam >= 4000 && rawRam <= 512000) {
      minRamMb = Math.floor(rawRam);
    }
    if (Number.isFinite(rawLimit) && rawLimit >= 1 && rawLimit <= 60) {
      limit = Math.floor(rawLimit);
    }
  }

  const cacheKey = `${minRamMb}:${limit}`;
  const now = Date.now();
  const cached = memoryCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return new Response(cached.body, {
      status: 200,
      headers: { ...CORS_HEADERS, "X-Veyoph-Cache": "HIT" },
    });
  }

  const upstreamBody = JSON.stringify({
    limit,
    type: "ondemand",
    verified: { eq: true },
    rentable: { eq: true },
    rented: { eq: false },
    gpu_ram: { gte: minRamMb },
    reliability2: { gte: 0.95 },
    order: [["dph_total", "asc"]],
  });

  let lastStatus = 502;

  for (const endpoint of VAST_ENDPOINTS) {
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "User-Agent": "VeyophComputeAggregator/1.0 (+https://veyoph.fun)",
        },
        body: upstreamBody,
        signal: AbortSignal.timeout(10_000),
      });

      lastStatus = res.status;
      if (!res.ok) continue;

      const json = await res.json();
      if (Array.isArray(json?.offers)) {
        const serialized = JSON.stringify({ offers: json.offers });
        memoryCache.set(cacheKey, {
          expiresAt: Date.now() + CACHE_TTL_MS,
          body: serialized,
        });
        return new Response(serialized, {
          status: 200,
          headers: { ...CORS_HEADERS, "X-Veyoph-Cache": "MISS" },
        });
      }
    } catch {
      continue;
    }
  }

  return new Response(
    JSON.stringify({
      error: "vast_upstream_unavailable",
      upstreamStatus: lastStatus,
    }),
    { status: lastStatus === 429 ? 429 : 502, headers: CORS_HEADERS }
  );
});
