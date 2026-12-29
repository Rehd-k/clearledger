import "server-only";

/**
 * Simple sliding-window rate limiter (in-memory).
 * Fine for single-node / local. For multi-instance production, swap the store
 * for Redis while keeping the same `consume` API.
 */

export type RateLimitResult =
  | { ok: true; remaining: number }
  | { ok: false; retryAfterSec: number };

type Bucket = {
  count: number;
  resetAt: number;
};

const buckets = new Map<string, Bucket>();

const DEFAULT_WINDOW_MS = 60_000;

function pruneExpired(now: number) {
  if (buckets.size < 2_000) return;
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

export function consumeRateLimit(
  key: string,
  limit: number,
  windowMs: number = DEFAULT_WINDOW_MS,
): RateLimitResult {
  const now = Date.now();
  pruneExpired(now);

  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, remaining: Math.max(0, limit - 1) };
  }

  if (existing.count >= limit) {
    return {
      ok: false,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return { ok: true, remaining: Math.max(0, limit - existing.count) };
}

/** Auth endpoints: tight limit per IP / email. */
export function rateLimitAuth(identifier: string): RateLimitResult {
  return consumeRateLimit(`auth:${identifier.toLowerCase()}`, 10, 60_000);
}

/** Heavy mutations (seed demo, backup, bulk). */
export function rateLimitMutation(
  userId: string,
  action: string,
): RateLimitResult {
  return consumeRateLimit(`mut:${userId}:${action}`, 20, 60_000);
}
