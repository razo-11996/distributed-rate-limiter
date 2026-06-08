# Architecture — Distributed Rate Limiter

## Goals

1. **Correctness under concurrency** — N application instances making decisions
   for the same key must agree on whether to allow a request.
2. **Low latency** — p99 decision under 5 ms in the same datacenter as Redis.
3. **Algorithmic flexibility** — switch algorithm via config without code changes.
4. **Observable** — every decision recorded in Prometheus with labels.

## Request flow

```mermaid
sequenceDiagram
    participant C as Client
    participant LB as Nginx LB
    participant A as API instance (1 of N)
    participant R as Redis
    C->>LB: POST /api  (X-API-Key)
    LB->>A: forward
    A->>R: EVALSHA <algoLua> key, now, limit, window
    R-->>A: { allowed, remaining, resetSeconds }
    alt allowed
        A-->>C: 200 OK  + X-RateLimit-* headers
    else denied
        A-->>C: 429     + Retry-After
    end
```

## Per-algorithm design

### Fixed window
- **Key:** `rl:fw:{apiKey}:{windowStartEpochSec}`
- **Op:** `INCR`, `EXPIRE` if first hit.
- **Pros:** O(1) memory, trivially atomic.
- **Cons:** allows up to **2× burst** across window boundary.

### Sliding window counter
- **Keys:** `rl:sw:{apiKey}:{currentWindow}`, previous window
- **Formula:** `weightedCount = previous * ((window - elapsed) / window) + current`
- **Pros:** cheap, smoother than fixed window.
- **Cons:** approximation, not perfect.

### Sliding log
- **Key:** `rl:sl:{apiKey}` — Redis sorted set of timestamps
- **Op:** `ZREMRANGEBYSCORE` to evict, `ZCARD` to count, `ZADD` to record.
- **Pros:** perfectly accurate.
- **Cons:** memory grows with request rate × window.

### Token bucket
- **Key:** `rl:tb:{apiKey}` — hash `{ tokens, lastRefillMs }`
- **Op:** Lua atomically refills based on elapsed time and decrements.
- **Pros:** allows controlled bursts up to bucket size, sustained rate enforced.
- **Cons:** O(1) but two-value state; needs careful Lua.

### Leaky bucket
- **Key:** `rl:lb:{apiKey}` — hash `{ level, lastLeakMs }`
- **Op:** Lua leaks based on elapsed time, then admits if `level + 1 <= capacity`.
- **Pros:** smooths bursty traffic to a constant output rate — protects fragile downstreams.
- **Cons:** no burst allowance; legitimate bursts get throttled.

## Why Lua

All five algorithms require read-modify-write. Doing this from the client with
`GET`/`SET` introduces a race window in which two API instances can both decide
the request is allowed. Redis Lua scripts execute atomically on the server,
collapsing the race window to zero **without** a `WATCH`/`MULTI`/`EXEC` retry
loop.

Scripts are loaded with `SCRIPT LOAD` at startup; subsequent calls use
`EVALSHA` to avoid re-sending the script body — single round-trip per decision.

## Failure modes

| Failure | Behavior (default) | Configurable to |
|---|---|---|
| Redis unreachable | Allow request, increment `rate_limit_redis_errors_total` | Deny with 503 (`RATE_LIMIT_FAIL_MODE=closed`) |
| Lua script missing (NOSCRIPT) | Re-load and retry once | — |
| Clock drift between API and Redis | N/A — Redis is the time source | — |

## Multi-instance correctness test

`test/multi-instance.test.ts` will spawn 3 in-process server instances pointing
to the same Redis, fire 1000 concurrent requests, and assert:

- total `allowed` across all instances == `RATE_LIMIT_MAX`
- no instance under-counts due to a race
- decisions are linearizable (denied requests have a higher logical time than
  the last allowed one)
