import { Worker, Job } from "bullmq";
import { getRedisClient } from "../redis";
import { evolutionService } from "../../services/evolution";

export interface OutboundMessageJobData {
  to: string;
  text?: string;
  delayMs?: number;
  media?: {
    base64: string;
    mimetype: string;
    fileName: string;
    caption?: string;
  };
}

export function createOutboundWorker(): Worker<OutboundMessageJobData> {
  const connection = getRedisClient();

  const worker = new Worker<OutboundMessageJobData>(
    "outbound-messages",
    async (job: Job<OutboundMessageJobData>) => {
      const { to, text, delayMs } = job.data;

      // 1. Calculate humanized typing delay with jitter
      const messageText = text || "";
      const baseDelay = Math.min(2500, Math.max(1000, messageText.length * 15));
      const jitter = Math.floor(Math.random() * 400);
      const effectiveDelay = delayMs ?? baseDelay + jitter;

      // 2. Set typing presence in WhatsApp
      await evolutionService.sendPresence(to, "composing", effectiveDelay);

      // Jitter wait
      await new Promise((resolve) => setTimeout(resolve, Math.min(1000, effectiveDelay)));

      // 3. Dispatch media document if attached
      if (job.data.media) {
        const mediaRes = await evolutionService.sendMedia({
          number: to,
          media: job.data.media.base64,
          mediatype: "document",
          mimetype: job.data.media.mimetype,
          caption: job.data.media.caption || text || "",
          fileName: job.data.media.fileName,
          delay: effectiveDelay,
        });

        if (!mediaRes.ok) {
          throw new Error(`Outbound WhatsApp media dispatch failed: ${mediaRes.error}`);
        }

        return { messageId: mediaRes.messageId };
      }

      // 4. Otherwise dispatch text message
      const res = await evolutionService.sendText({
        number: to,
        text: text || "",
        delay: effectiveDelay,
        presence: "composing",
      });

      if (!res.ok) {
        throw new Error(`Outbound WhatsApp dispatch failed: ${res.error}`);
      }

      return { messageId: res.messageId };
    },
    {
      connection,
      concurrency: 5,
    }
  );

  worker.on("failed", (job, err) => {
    console.error(`[OutboundWorker] Job ${job?.id} failed:`, err.message);
  });

  return worker;
}
