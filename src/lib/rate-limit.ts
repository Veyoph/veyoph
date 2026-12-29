import { sha256Hex } from "@/lib/crypto";

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtEpochMs: number;
  retryAfterSeconds: number;
}

interface BucketEntry {
  timestamps: number[];
}

const buckets = new Map<string, BucketEntry>();
let lastSweepMs = 0;

export function checkRateLimit(options: {
  namespace: string;
  identifier: string;
  limit: number;
  windowMs: number;
  nowMs?: number;
}): RateLimitResult {
  const now = options.nowMs ?? Date.now();

  if (now - lastSweepMs > 60_000) {
    lastSweepMs = now;
    for (const [key, entry] of buckets.entries()) {
      if (entry.timestamps.length === 0 || (entry.timestamps[entry.timestamps.length - 1] ?? 0) < now - 3_600_000) {
        buckets.delete(key);
      }
    }
  }

  const hashedKey = `${options.namespace}:${sha256Hex(options.identifier).slice(0, 24)}`;
  const cutoff = now - options.windowMs;
  const existing = buckets.get(hashedKey);
  const active = existing
    ? existing.timestamps.filter((ts) => ts > cutoff)
    : [];

  if (active.length >= options.limit) {
    const oldest = active[0] ?? now;
    const resetAtEpochMs = oldest + options.windowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((resetAtEpochMs - now) / 1000));
    buckets.set(hashedKey, { timestamps: active });
    return {
      allowed: false,
      limit: options.limit,
      remaining: 0,
      resetAtEpochMs,
      retryAfterSeconds,
    };
  }

  active.push(now);
  buckets.set(hashedKey, { timestamps: active });
  const resetAtEpochMs = (active[0] ?? now) + options.windowMs;

  return {
    allowed: true,
    limit: options.limit,
    remaining: Math.max(0, options.limit - active.length),
    resetAtEpochMs,
    retryAfterSeconds: 0,
  };
}

export function extractClientIdentifier(headers: Headers): string {
  const cfIp = headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "local-client";
}

export function buildRateLimitHeaders(rl: RateLimitResult): Record<string, string> {
  const base: Record<string, string> = {
    "X-RateLimit-Limit": String(rl.limit),
    "X-RateLimit-Remaining": String(rl.remaining),
    "X-RateLimit-Reset": String(Math.ceil(rl.resetAtEpochMs / 1000)),
  };
  if (!rl.allowed) {
    base["Retry-After"] = String(rl.retryAfterSeconds);
  }
  return base;
}

export function resetRateLimitsForTesting(): void {
  buckets.clear();
}
