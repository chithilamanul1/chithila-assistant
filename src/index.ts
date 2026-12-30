import Fastify from "fastify";
import cors from "@fastify/cors";
import sensible from "@fastify/sensible";
import { config } from "./config";
import { webhookRoutes } from "./routes/webhook.routes";
import { healthRoutes } from "./routes/health.routes";
import { runMigrations } from "./db/migrations/runner";
import { closeDbPool } from "./db/client";
import { closeRedisClient } from "./queues/redis";
import { createIncomingWorker } from "./queues/workers/incoming.worker";
import { createOutboundWorker } from "./queues/workers/outbound.worker";
import { createReminderWorker } from "./queues/workers/reminder.worker";
import { createDigestWorker } from "./queues/workers/digest.worker";
import { setupScheduledJobs } from "./queues/schedulers";

export async function buildApp() {
  const fastify = Fastify({
    logger: config.NODE_ENV !== "test",
  });

  await fastify.register(cors, { origin: true });
  await fastify.register(sensible);

  await fastify.register(healthRoutes);
  await fastify.register(webhookRoutes);

  return fastify;
}

export async function startServer() {
  const app = await buildApp();

  // Run database migrations on start
  try {
    await runMigrations();
  } catch (err: any) {
    console.warn("[Startup] Database migration warning:", err?.message);
  }

  // Initialize BullMQ Workers & Repeatable Schedulers
  let incomingWorker: ReturnType<typeof createIncomingWorker> | null = null;
  let outboundWorker: ReturnType<typeof createOutboundWorker> | null = null;
  let reminderWorker: ReturnType<typeof createReminderWorker> | null = null;
  let digestWorker: ReturnType<typeof createDigestWorker> | null = null;

  try {
    incomingWorker = createIncomingWorker();
    outboundWorker = createOutboundWorker();
    reminderWorker = createReminderWorker();
    digestWorker = createDigestWorker();
    await setupScheduledJobs();
    console.log("[Startup] All BullMQ workers and schedulers started successfully.");
  } catch (err: any) {
    console.warn("[Startup] Worker startup warning (Redis offline or test mode):", err?.message);
  }

  try {
    await app.listen({ port: config.PORT, host: config.HOST });
    console.log(`[Fastify] Seraa AI WhatsApp Platform listening on http://${config.HOST}:${config.PORT}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }

  // Graceful Shutdown
  const signals: NodeJS.Signals[] = ["SIGINT", "SIGTERM"];
  for (const signal of signals) {
    process.on(signal, async () => {
      console.log(`[Shutdown] Received ${signal}, closing server and workers...`);
      await app.close();
      if (incomingWorker) await incomingWorker.close();
      if (outboundWorker) await outboundWorker.close();
      if (reminderWorker) await reminderWorker.close();
      if (digestWorker) await digestWorker.close();
      await closeDbPool();
      await closeRedisClient();
      console.log("[Shutdown] Clean shutdown completed.");
      process.exit(0);
    });
  }

  return app;
}

if (require.main === module) {
  startServer();
}
