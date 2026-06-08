export type Algorithm =
  | "fixed-window"
  | "sliding-window"
  | "sliding-log"
  | "token-bucket"
  | "leaky-bucket";

export type FailMode = "open" | "closed";

export interface Config {
  port: number;
  redisUrl: string;
  algorithm: Algorithm;
  max: number;
  windowSeconds: number;
  failMode: FailMode;
  logLevel: string;
}

const ALGORITHMS: ReadonlySet<Algorithm> = new Set([
  "fixed-window",
  "sliding-window",
  "sliding-log",
  "token-bucket",
  "leaky-bucket",
]);

function asAlgorithm(value: string | undefined, fallback: Algorithm): Algorithm {
  if (value && ALGORITHMS.has(value as Algorithm)) return value as Algorithm;
  return fallback;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    port: Number(env.PORT ?? 3000),
    redisUrl: env.REDIS_URL ?? "redis://127.0.0.1:6379",
    algorithm: asAlgorithm(env.RATE_LIMIT_ALGORITHM, "sliding-window"),
    max: Number(env.RATE_LIMIT_MAX ?? 100),
    windowSeconds: Number(env.RATE_LIMIT_WINDOW_SECONDS ?? 60),
    failMode: (env.RATE_LIMIT_FAIL_MODE as FailMode) === "closed" ? "closed" : "open",
    logLevel: env.LOG_LEVEL ?? "info",
  };
}
