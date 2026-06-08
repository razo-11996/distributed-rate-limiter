import type { FailMode } from "./config.js";
import type { RateLimiter } from "./types.js";
import type { Request, RequestHandler } from "express";

export interface MiddlewareOptions {
  limiter: RateLimiter;
  failMode: FailMode;
  keyFromRequest?: (req: Request) => string;
}

const defaultKey = (req: Request): string =>
  (req.header("x-api-key") ?? req.ip ?? "anonymous").toString();

export function rateLimitMiddleware(opts: MiddlewareOptions): RequestHandler {
  const keyFn = opts.keyFromRequest ?? defaultKey;

  return async function rateLimit(req, res, next): Promise<void> {
    const key = keyFn(req);

    try {
      const decision = await opts.limiter.check(key);
      res.setHeader("X-RateLimit-Limit", decision.limit);
      res.setHeader("X-RateLimit-Remaining", decision.remaining);
      res.setHeader("X-RateLimit-Reset", decision.resetSeconds);

      if (!decision.allowed) {
        res.setHeader("Retry-After", decision.retryAfterSeconds);
        res.status(429).json({ error: "rate_limited", retryAfter: decision.retryAfterSeconds });
        return;
      }
      next();
    } catch (err) {
      if (opts.failMode === "closed") {
        res.status(503).json({ error: "rate_limiter_unavailable" });
        return;
      }
      req.log?.warn?.({ err }, "rate limiter unavailable, failing open");
      next();
    }
  };
}
