// supabase/functions/transcribe/usage.ts
// Two small helpers that protect the speech service from waste and abuse.
// Pure code (no network, no Deno), so they are tested directly.
//
// Both keep their state in the memory of the running function instance. That
// is a real limit: the platform may run several instances at once, and every
// instance has its own counters, and they start empty again when an instance
// is replaced. They stop quick repeated use and double work on a warm
// instance, which is the common case; they are not a hard global quota.

import type { Clock } from "../_shared/rateLimit.ts";
export { createRateLimiter } from "../_shared/rateLimit.ts";
export type { RateDecision, RateLimiter } from "../_shared/rateLimit.ts";

// ---------------------------------------------------------------------------
// Rate limit: at most `max` requests per `windowMs` for each key (the user).
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Replay guard: the same request (same key) is worked on once.
//  - while it is running, another request with the same key waits for that
//    same work instead of starting a second one;
//  - after it ended well, the same key gets the same answer for `ttlMs`;
//  - an answer that is not worth keeping (an error) is never kept, so asking
//    again really tries again.
// ---------------------------------------------------------------------------

export interface ReplayGuard<T> {
  readonly run: (key: string, work: () => Promise<T>) => Promise<T>;
}

export function createReplayGuard<T>(
  ttlMs: number,
  maxEntries: number,
  keep: (value: T) => boolean,
  now: Clock = Date.now,
): ReplayGuard<T> {
  const running = new Map<string, Promise<T>>();
  const finished = new Map<string, { readonly value: T; readonly until: number }>();

  function remember(key: string, value: T): void {
    finished.delete(key);
    finished.set(key, { value, until: now() + ttlMs });

    while (finished.size > maxEntries) {
      const oldestKey = finished.keys().next().value;

      if (oldestKey === undefined) {
        break;
      }

      finished.delete(oldestKey);
    }
  }

  return {
    run(key: string, work: () => Promise<T>): Promise<T> {
      const done = finished.get(key);

      if (done) {
        if (done.until > now()) {
          return Promise.resolve(done.value);
        }

        finished.delete(key);
      }

      const active = running.get(key);

      if (active) {
        return active;
      }

      const started = work().then(
        (value) => {
          running.delete(key);

          if (keep(value)) {
            remember(key, value);
          }

          return value;
        },
        (failure: unknown) => {
          running.delete(key);

          throw failure;
        },
      );

      running.set(key, started);

      return started;
    },
  };
}
