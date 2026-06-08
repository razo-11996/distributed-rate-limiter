import pino from "pino";
import Redis from "ioredis";
import express from "express";
import pinoHttp from "pino-http";
import { registry } from "./metrics.js";
import { loadConfig } from "./config.js";
import { createLimiter } from "./algorithms/index.js";
import { rateLimitMiddleware } from "./middleware.js";

const config = loadConfig();
const logger = pino({ level: config.logLevel });
const app = express();

app.use(express.json());
app.use(pinoHttp({ logger }));

const redis = new Redis(config.redisUrl, {
  maxRetriesPerRequest: 1,
  enableReadyCheck: true,
  lazyConnect: false,
});
redis.on("error", (err) => logger.warn({ err }, "redis error"));

const limiter = createLimiter(config.algorithm, redis, {
  max: config.max,
  windowSeconds: config.windowSeconds,
});

app.get("/health", (_req, res) => res.json({ status: "ok", algorithm: config.algorithm }));

app.get("/metrics", async (_req, res) => {
  res.setHeader("Content-Type", registry.contentType);
  res.send(await registry.metrics());
});

app.post(
  "/api",
  rateLimitMiddleware({ limiter, failMode: config.failMode }),
  (_req, res) => {
    res.json({ ok: true, instance: process.env.HOSTNAME ?? "local" });
  },
);

const server = app.listen(config.port, () => {
  logger.info({ port: config.port, algorithm: config.algorithm }, "rate limiter listening");
});

const shutdown = async (signal: string) => {
  logger.info({ signal }, "shutting down");
  server.close();
  await redis.quit().catch(() => undefined);
  process.exit(0);
};
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
