export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetSeconds: number;
  retryAfterSeconds: number;
}

export interface RateLimiter {
  readonly algorithm: string;
  check(key: string): Promise<RateLimitDecision>;
}
