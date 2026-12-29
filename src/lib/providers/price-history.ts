import type {
  PriceHistoryBucketRow,
  PriceHistoryInterval,
  PriceHistoryPoint,
  PriceHistoryQueryResult,
  PriceHistoryWindow,
} from "@/lib/providers/types";
import { roundUsd } from "@/lib/providers/normalize";

export const WINDOW_HOURS_MAP: Record<PriceHistoryWindow, number> = {
  "24h": 24,
  "7d": 24 * 7,
  "30d": 24 * 30,
};

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid] ?? 0;
  }
  return ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

function toUtcIsoNoMs(ms: number): string {
  return new Date(ms).toISOString().replace(".000Z", "Z");
}

function floorToHourMs(ms: number): number {
  return Math.floor(ms / 3_600_000) * 3_600_000;
}

function floorToDayMs(ms: number): number {
  return Math.floor(ms / 86_400_000) * 86_400_000;
}

/**
 * Pure deterministic in-memory price history aggregator mirroring the
 * Postgres veyoph_query_price_history() RPC. Never backfills or interpolates.
 */
export function queryPriceHistoryFromRows(
  allRows: PriceHistoryBucketRow[],
  params: {
    model: string;
    windowHours: number;
    interval: PriceHistoryInterval;
    category: string;
    nowMs?: number;
  }
): PriceHistoryQueryResult {
  const modelQuery = params.model.trim();
  const category = params.category.trim() || "all";
  if (!modelQuery) {
    return {
      matched_models: [],
      first_recorded_at: null,
      coverage_hours: 0,
      points: [],
    };
  }

  const lowerQuery = modelQuery.toLowerCase();
  const categoryRows = allRows.filter((r) => r.category === category);
  const exactRows = categoryRows.filter(
    (r) => r.gpu_model.toLowerCase() === lowerQuery
  );
  const matchingAllTime =
    exactRows.length > 0
      ? exactRows
      : categoryRows.filter((r) =>
          r.gpu_model.toLowerCase().includes(lowerQuery)
        );

  if (matchingAllTime.length === 0) {
    return {
      matched_models: [],
      first_recorded_at: null,
      coverage_hours: 0,
      points: [],
    };
  }

  const minTs = Math.min(...matchingAllTime.map((r) => Date.parse(r.bucket_at)));
  const firstRecordedAt = Number.isFinite(minTs) ? toUtcIsoNoMs(minTs) : null;

  const nowMs = params.nowMs ?? Date.now();
  const sinceMs = nowMs - Math.max(1, params.windowHours) * 3_600_000;

  const inWindow = matchingAllTime.filter(
    (r) => Date.parse(r.bucket_at) >= sinceMs
  );

  const matchedModels = Array.from(
    new Set(inWindow.map((r) => r.gpu_model))
  ).sort((a, b) => a.localeCompare(b));

  if (inWindow.length === 0) {
    return {
      matched_models: matchedModels,
      first_recorded_at: firstRecordedAt,
      coverage_hours: 0,
      points: [],
    };
  }

  if (params.interval === "15m") {
    const byBucket = new Map<number, PriceHistoryBucketRow[]>();
    for (const row of inWindow) {
      const ts = Date.parse(row.bucket_at);
      const list = byBucket.get(ts) ?? [];
      list.push(row);
      byBucket.set(ts, list);
    }

    const sortedKeys = Array.from(byBucket.keys()).sort((a, b) => a - b);
    const points: PriceHistoryPoint[] = sortedKeys.map((ts) => {
      const rows = byBucket.get(ts) ?? [];
      return {
        t: toUtcIsoNoMs(ts),
        min: roundUsd(Math.min(...rows.map((r) => r.min_price_per_gpu_usd)), 4),
        median: roundUsd(
          computeMedian(rows.map((r) => r.median_price_per_gpu_usd)),
          4
        ),
        max: roundUsd(Math.max(...rows.map((r) => r.max_price_per_gpu_usd)), 4),
        offers: rows.reduce((sum, r) => sum + r.offer_count, 0),
        providers: Math.min(8, Math.max(...rows.map((r) => r.provider_count))),
      };
    });

    return {
      matched_models: matchedModels,
      first_recorded_at: firstRecordedAt,
      coverage_hours: Math.round(points.length * 0.25 * 100) / 100,
      points,
    };
  }

  /* First roll 15m buckets into UTC hours per (gpu_model, vram_per_gpu_gb) */
  const hourlyMap = new Map<string, PriceHistoryBucketRow[]>();
  for (const row of inWindow) {
    const hourMs = floorToHourMs(Date.parse(row.bucket_at));
    const key = `${hourMs}::${row.gpu_model}::${row.vram_per_gpu_gb}`;
    const list = hourlyMap.get(key) ?? [];
    list.push(row);
    hourlyMap.set(key, list);
  }

  const byHour = new Map<
    number,
    Array<{
      min: number;
      median: number;
      max: number;
      offers: number;
      providers: number;
    }>
  >();

  for (const [key, rows] of hourlyMap.entries()) {
    const hourMs = Number(key.split("::")[0]);
    const list = byHour.get(hourMs) ?? [];
    list.push({
      min: Math.min(...rows.map((r) => r.min_price_per_gpu_usd)),
      median: computeMedian(rows.map((r) => r.median_price_per_gpu_usd)),
      max: Math.max(...rows.map((r) => r.max_price_per_gpu_usd)),
      offers: Math.max(...rows.map((r) => r.offer_count)),
      providers: Math.max(...rows.map((r) => r.provider_count)),
    });
    byHour.set(hourMs, list);
  }

  const sortedHours = Array.from(byHour.keys()).sort((a, b) => a - b);
  const hourlyPoints: Array<{ ts: number } & PriceHistoryPoint> =
    sortedHours.map((hourMs) => {
      const items = byHour.get(hourMs) ?? [];
      return {
        ts: hourMs,
        t: toUtcIsoNoMs(hourMs),
        min: roundUsd(Math.min(...items.map((r) => r.min)), 4),
        median: roundUsd(computeMedian(items.map((r) => r.median)), 4),
        max: roundUsd(Math.max(...items.map((r) => r.max)), 4),
        offers: items.reduce((sum, r) => sum + r.offers, 0),
        providers: Math.min(8, Math.max(...items.map((r) => r.providers))),
      };
    });

  if (params.interval === "1h") {
    return {
      matched_models: matchedModels,
      first_recorded_at: firstRecordedAt,
      coverage_hours: hourlyPoints.length,
      points: hourlyPoints.map(({ t, min, median, max, offers, providers }) => ({
        t,
        min,
        median,
        max,
        offers,
        providers,
      })),
    };
  }

  /* 1d rollup from UTC hours */
  const byDay = new Map<number, Array<{ ts: number } & PriceHistoryPoint>>();
  for (const pt of hourlyPoints) {
    const dayMs = floorToDayMs(pt.ts);
    const list = byDay.get(dayMs) ?? [];
    list.push(pt);
    byDay.set(dayMs, list);
  }

  const sortedDays = Array.from(byDay.keys()).sort((a, b) => a - b);
  const dailyPoints: PriceHistoryPoint[] = sortedDays.map((dayMs) => {
    const items = byDay.get(dayMs) ?? [];
    return {
      t: toUtcIsoNoMs(dayMs),
      min: roundUsd(Math.min(...items.map((r) => r.min)), 4),
      median: roundUsd(computeMedian(items.map((r) => r.median)), 4),
      max: roundUsd(Math.max(...items.map((r) => r.max)), 4),
      offers: Math.max(...items.map((r) => r.offers)),
      providers: Math.max(...items.map((r) => r.providers)),
    };
  });

  return {
    matched_models: matchedModels,
    first_recorded_at: firstRecordedAt,
    coverage_hours: hourlyPoints.length,
    points: dailyPoints,
  };
}
