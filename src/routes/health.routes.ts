import { FastifyPluginAsync } from "fastify";
import { query } from "../db/client";
import { getRedisClient } from "../queues/redis";
import { scheduledDigestsQueue } from "../queues/queues";
import { config } from "../config";

export const healthRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/health", async (_request, reply) => {
    let dbStatus = "connected";
    let redisStatus = "connected";

    try {
      await query("SELECT 1");
    } catch {
      dbStatus = "disconnected";
    }

    try {
      const redis = getRedisClient();
      await redis.ping();
    } catch {
      redisStatus = "disconnected";
    }

    const isHealthy = dbStatus === "connected" && redisStatus === "connected";

    return reply.code(isHealthy ? 200 : 503).send({
      status: isHealthy ? "healthy" : "degraded",
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      services: {
        database: dbStatus,
        redis: redisStatus,
      },
    });
  });

  // Admin endpoint to manually trigger a digest run (useful for testing or on-demand dispatch)
  fastify.post("/admin/dispatch-digest", async (request, reply) => {
    const body = (request.body || {}) as { type?: "morning" | "evening"; apiKey?: string };

    if (body.apiKey && body.apiKey !== config.EVOLUTION_API_KEY) {
      return reply.code(401).send({ error: "Unauthorized" });
    }

    const digestType = body.type === "evening" ? "evening" : "morning";
    await scheduledDigestsQueue.add("manual-digest-run", { digestType });

    return reply.code(200).send({
      status: "dispatched",
      digestType,
      message: `Enqueued ${digestType} digest job.`,
    });
  });
};
