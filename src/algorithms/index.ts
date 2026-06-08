import type Redis from "ioredis";
import type { Algorithm } from "../config.js";
import type { RateLimitDecision, RateLimiter } from "../types.js";

/**
 * Algorithm factory. Each algorithm will be implemented in its own file
 * under `src/algorithms/<algo>.ts` and registered here.
 *
 * Skeleton-only for now: returns a stub limiter that always allows requests
 * so the server boots and the wiring is exercised end-to-end.
 */
export function createLimiter(
  algorithm: Algorithm,
  _redis: Redis,
  opts: { max: number; windowSeconds: number },
): RateLimiter {
  return {
    algorithm,
    async check(_key: string): Promise<RateLimitDecision> {
      return {
        allowed: true,
        limit: opts.max,
        remaining: opts.max,
        resetSeconds: opts.windowSeconds,
        retryAfterSeconds: 0,
      };
    },
  };
}
