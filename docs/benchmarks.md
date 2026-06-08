# Benchmarks — Distributed Rate Limiter

## Methodology

- **Hardware:** TBD (record CPU, RAM, disk)
- **Topology:** 1× Redis (local), 3× API instances behind Nginx
- **Tool:** [autocannon](https://github.com/mcollina/autocannon)
- **Workload:** `POST /api` with a rotating pool of 10k API keys to avoid hot-key skew
- **Duration:** 60s per algorithm, 100 concurrent connections, 10s warmup discarded

Run:

```bash
RATE_LIMIT_ALGORITHM=token-bucket npm run bench
```

## Latency target

Internal SLO: **p99 decision latency ≤ 5 ms** when Redis is on the same host.

## Results

_To be populated after first run._

| Algorithm        | RPS    | p50 (ms) | p95 (ms) | p99 (ms) | Errors |
|------------------|--------|----------|----------|----------|--------|
| fixed-window     | _TBD_  | _TBD_    | _TBD_    | _TBD_    | _TBD_  |
| sliding-window   | _TBD_  | _TBD_    | _TBD_    | _TBD_    | _TBD_  |
| sliding-log      | _TBD_  | _TBD_    | _TBD_    | _TBD_    | _TBD_  |
| token-bucket     | _TBD_  | _TBD_    | _TBD_    | _TBD_    | _TBD_  |
| leaky-bucket     | _TBD_  | _TBD_    | _TBD_    | _TBD_    | _TBD_  |

## Correctness

Multi-instance test: 1000 concurrent requests from 3 API instances against
a 100/min limit. Expected: exactly 100 allowed responses, 900 denied.
Reproduce with `npm test -- multi-instance`.
