// Shared in-memory rate limiter for Supabase Edge Functions.
// Per-instance only: it is an abuse guard, not a durable global quota.

export type Clock = () => number;

export interface RateDecision {
  readonly allowed: boolean;
  readonly retryAfterSeconds: number;
}

export interface RateLimiter {
  readonly check: (key: string) => RateDecision;
}

const MAX_TRACKED_KEYS = 5_000;

export function createRateLimiter(
  max: number,
  windowMs: number,
  now: Clock = Date.now,
): RateLimiter {
  const hits = new Map<string, number[]>();

  return {
    check(key: string): RateDecision {
      const current = now();
      const recent = (hits.get(key) ?? []).filter(
        (time) => current - time < windowMs,
      );

      if (recent.length >= max) {
        hits.set(key, recent);
        const oldest = recent[0] ?? current;
        return {
          allowed: false,
          retryAfterSeconds: Math.max(1, Math.ceil((oldest + windowMs - current) / 1000)),
        };
      }

      recent.push(current);
      hits.delete(key);
      hits.set(key, recent);

      if (hits.size > MAX_TRACKED_KEYS) {
        const oldestKey = hits.keys().next().value;
        if (oldestKey !== undefined) hits.delete(oldestKey);
      }

      return { allowed: true, retryAfterSeconds: 0 };
    },
  };
}
