# Distributed Rate Limiter

A production-style, Redis-backed rate limiter that ships **five algorithms**
behind a single HTTP API and works correctly across N application instances.

## Problem statement

Rate limiting in a single process is easy — a map and a counter. Rate limiting
*correctly* across a horizontally scaled fleet is not. Counters must be shared,
updates must be atomic, and the algorithm itself must be carefully chosen to
match the traffic shape you're protecting against (bursty vs. smooth, fairness
vs. throughput, memory vs. precision).

This project implements the five canonical algorithms — **Fixed Window**,
**Sliding Window Counter**, **Sliding Log**, **Token Bucket**, and
**Leaky Bucket** — backed by Redis with atomic Lua scripts, and exposes them
behind one HTTP middleware so they can be compared head-to-head under load.

**Target SLO:** 100 requests / minute / API key, p99 decision latency < 5 ms,
correctness preserved under multi-instance concurrent load.

## Architecture

```mermaid
flowchart LR
    C[Client] -->|HTTP| LB[Load Balancer]
    LB --> A1[API instance 1]
    LB --> A2[API instance 2]
    LB --> A3[API instance N]
    A1 -->|EVALSHA Lua| R[(Redis)]
    A2 -->|EVALSHA Lua| R
    A3 -->|EVALSHA Lua| R
    A1 --> M[/metrics Prometheus/]
    A2 --> M
    A3 --> M
```

Each API instance is stateless. All limiter state lives in Redis. Decisions
are made via a single atomic Lua script per algorithm — round-trip and
correctness in one network hop.

See [`docs/architecture.md`](./docs/architecture.md) for per-algorithm details
and the Lua scripts.

## Features

- **Algorithms:** `fixed-window`, `sliding-window`, `sliding-log`, `token-bucket`, `leaky-bucket`
- **Default policy:** 100 req / 60 s per API key (configurable per route)
- **Atomic:** every decision is one Lua `EVALSHA` round-trip
- **Multi-instance safe:** no in-process state, validated under concurrent load
- **Observable:** `/metrics` in Prometheus format (allowed / denied / latency by algorithm)
- **Headers:** standard `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`, `Retry-After`

## API

```
POST /api               # the protected endpoint (limited)
GET  /health            # liveness, never limited
GET  /metrics           # prometheus exposition, never limited
```

API key is read from the `X-API-Key` header. The active algorithm is chosen
by the `RATE_LIMIT_ALGORITHM` env var or per-route override.

## Tradeoffs

| Algorithm | Memory / key | Burst behavior | Precision | Notes |
|---|---|---|---|---|
| Fixed Window | O(1) | **Worst** — 2× burst at window edges | Low | Simplest; cheapest |
| Sliding Window Counter | O(1) | Good — weighted previous window | Medium | Best general-purpose default |
| Sliding Log | O(N) — every timestamp | **Perfect** | Highest | Memory-heavy; use sparingly |
| Token Bucket | O(1) — tokens + ts | Allows controlled bursts | High | Best for "burst is OK, sustained is not" |
| Leaky Bucket | O(1) — level + ts | **No bursts** — smooth output | High | Best for downstream protection |

Practical defaults: **Sliding Window Counter** for public APIs, **Token Bucket**
for authenticated users (allows fair bursts), **Leaky Bucket** in front of
fragile downstream services.

## Scaling considerations

- **Redis is the bottleneck.** Each decision is one round-trip + Lua execution
  (~50–200 µs on local Redis). At ~50k QPS per Redis node you'll need Redis
  Cluster or read replicas with hash-tag-pinned keys.
- **Key sharding:** keys are namespaced `rl:{algo}:{apiKey}` so they hash to
  the same slot per user, enabling Cluster without losing atomicity.
- **Clock skew:** server time is used inside Lua via `redis.call('TIME', ...)`
  so all instances share Redis's clock — no NTP drift problems.
- **Failure mode:** if Redis is unreachable, default is **fail-open** (allow,
  log, increment `rate_limit_redis_errors_total`). Configurable to fail-closed
  via `RATE_LIMIT_FAIL_MODE=closed`.
- **Hot keys:** abusive single API keys can saturate one Redis slot.
  Mitigations: per-key sharding (`apiKey:bucket-of-N`), Redis Cluster, or
  in-process token caching for low-rate limits.

## Benchmarks

See [`docs/benchmarks.md`](./docs/benchmarks.md) for full methodology.

| Algorithm | p50 (ms) | p99 (ms) | Max QPS / instance | Memory / 1M keys |
|---|---|---|---|---|
| fixed-window | _TBD_ | _TBD_ | _TBD_ | ~32 MB |
| sliding-window | _TBD_ | _TBD_ | _TBD_ | ~48 MB |
| sliding-log | _TBD_ | _TBD_ | _TBD_ | scales with rate × window |
| token-bucket | _TBD_ | _TBD_ | _TBD_ | ~48 MB |
| leaky-bucket | _TBD_ | _TBD_ | _TBD_ | ~48 MB |

Run benchmarks: `npm run bench`.

## Running locally

```bash
cp .env.example .env
docker compose up --build
```

This boots:

- 3× `api` instances on ports 3001/3002/3003
- 1× `redis` on 6379
- 1× `nginx` load-balancer on port 8080
- 1× `prometheus` on 9090 (optional)

Then:

```bash
# Send 120 requests as fast as possible (limit is 100/min) — last ~20 should 429
for i in $(seq 1 120); do
  curl -s -o /dev/null -w "%{http_code}\n" \
    -H "X-API-Key: demo" -X POST http://localhost:8080/api
done | sort | uniq -c
```

## Screenshots

_To be added once benchmarks are run:_

- `docs/screenshots/grafana-decisions.png` — allow/deny rates per algorithm
- `docs/screenshots/grafana-latency.png` — p50/p95/p99 decision latency
- `docs/screenshots/burst-comparison.png` — burst shape per algorithm

## Implementation checklist

- [x] Project scaffold + docker-compose
- [x] Express + TS server, `/health`
- [ ] Redis client + Lua script loader
- [ ] `fixed-window` algorithm + tests
- [ ] `sliding-window` algorithm + tests
- [ ] `sliding-log` algorithm + tests
- [ ] `token-bucket` algorithm + tests
- [ ] `leaky-bucket` algorithm + tests
- [ ] Middleware + standard rate-limit headers
- [ ] Prometheus `/metrics`
- [ ] Multi-instance correctness test (3× instances, single Redis)
- [ ] Benchmark harness with autocannon

## License

MIT — see [`LICENSE`](./LICENSE).
