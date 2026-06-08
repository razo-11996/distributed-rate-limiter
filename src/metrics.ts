import client from "prom-client";

export const registry = new client.Registry();
client.collectDefaultMetrics({ register: registry });

export const decisionCounter = new client.Counter({
  name: "rate_limit_decisions_total",
  help: "Total rate limit decisions",
  labelNames: ["algorithm", "result"] as const,
  registers: [registry],
});

export const decisionLatency = new client.Histogram({
  name: "rate_limit_decision_latency_seconds",
  help: "Latency of a rate limit decision",
  labelNames: ["algorithm"] as const,
  buckets: [0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1],
  registers: [registry],
});

export const redisErrorCounter = new client.Counter({
  name: "rate_limit_redis_errors_total",
  help: "Rate limiter Redis errors (decisions fell back to fail-mode)",
  registers: [registry],
});
