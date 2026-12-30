import { Worker, Job } from "bullmq";
import { getRedisClient } from "../redis";
import { outboundMessagesQueue } from "../queues";
import { userRepository } from "../../db/repositories/user.repository";
import { reminderRepository } from "../../db/repositories/reminder.repository";
import { agentLoop } from "../../agent/loop";
import { parseQuickReply } from "../../utils/quick-reply";
import { multimodalService } from "../../services/multimodal";

export interface IncomingMessageJobData {
  messageId: string;
  senderJid: string;
  senderPhone: string;
  senderName?: string;
  text: string;
  mediaUrl?: string;
  mediaType?: string;
  base64Media?: string;
}

export function createIncomingWorker(): Worker<IncomingMessageJobData> {
  const connection = getRedisClient();

  const worker = new Worker<IncomingMessageJobData>(
    "incoming-messages",
    async (job: Job<IncomingMessageJobData>) => {
      const { senderJid, senderPhone, senderName, text, mediaType, base64Media } = job.data;

      // 1. Auto-Onboard or Find User
      const { user } = await userRepository.findOrCreateUser(senderJid, senderPhone, senderName);

      // 2. Quick-Reply Fast-Path Interceptor (DONE, SNOOZE 30m, SNOOZE 1h)
      const quickReply = parseQuickReply(text);
      if (quickReply.isQuickReply) {
        const latestReminder = await reminderRepository.getLatestNotifiedOrPending(user.id);
        if (latestReminder) {
          if (quickReply.action === "DONE") {
            await reminderRepository.completeReminder(user.id, latestReminder.id);
            await outboundMessagesQueue.add("send-reply", {
              to: senderJid,
              text: `✅ Reminder marked as completed:\n*${latestReminder.title}*`,
            });
            return { handledBy: "quick-reply-done", reminderId: latestReminder.id };
          }

          if (quickReply.action === "SNOOZE") {
            const minutes = quickReply.snoozeDurationMinutes || 30;
            const snoozedUntil = new Date(Date.now() + minutes * 60 * 1000);
            await reminderRepository.snoozeReminder(user.id, latestReminder.id, snoozedUntil);
            await outboundMessagesQueue.add("send-reply", {
              to: senderJid,
              text: `⏳ Snoozed reminder for ${minutes} minutes:\n*${latestReminder.title}*`,
            });
            return { handledBy: "quick-reply-snooze", reminderId: latestReminder.id, minutes };
          }
        }
      }

      // 3. Multimodal Processing (Voice Notes & Receipt OCR)
      let effectiveQuery = text.trim();

      if (base64Media) {
        if (mediaType?.startsWith("image/")) {
          const ocr = await multimodalService.extractReceiptData(base64Media, mediaType);
          effectiveQuery += `\n[Receipt OCR: Merchant: ${ocr.merchant || "N/A"}, Amount LKR: ${ocr.amount_lkr || "N/A"}, Date: ${ocr.date || "N/A"}, Category: ${ocr.category}]`;
        } else if (mediaType?.startsWith("audio/")) {
          const transcript = await multimodalService.transcribeVoiceNote(base64Media, mediaType);
          effectiveQuery = transcript;
        }
      }

      if (!effectiveQuery) {
        return { ignored: "empty-query" };
      }

      // 4. Run OpenRouter Agent Loop
      const agentResult = await agentLoop.run(user, effectiveQuery);

      // 5. Enqueue Outbound Response
      await outboundMessagesQueue.add("send-reply", {
        to: senderJid,
        text: agentResult.replyText,
      });

      return {
        handledBy: "agent-loop",
        toolsExecuted: agentResult.toolsExecuted,
      };
    },
    {
      connection,
      concurrency: 5,
    }
  );

  worker.on("failed", (job, err) => {
    console.error(`[IncomingWorker] Job ${job?.id} failed:`, err.message);
  });

  return worker;
}
