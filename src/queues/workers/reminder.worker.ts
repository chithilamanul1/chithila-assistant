import { Worker, Job } from "bullmq";
import { getRedisClient } from "../redis";
import { reminderRepository } from "../../db/repositories/reminder.repository";
import { outboundMessagesQueue } from "../queues";

export function createReminderWorker(): Worker {
  const connection = getRedisClient();

  const worker = new Worker(
    "due-reminders",
    async (job: Job) => {
      const due = await reminderRepository.getDueReminders();
      if (due.length === 0) {
        return { notifiedCount: 0 };
      }

      for (const reminder of due) {
        await reminderRepository.markNotified(reminder.id);

        const alertText =
          `⏰ *Reminder:* ${reminder.title}\n\n` +
          `Reply with:\n` +
          `• *DONE* (mark completed)\n` +
          `• *SNOOZE 30m* (snooze 30 mins)\n` +
          `• *SNOOZE 1h* (snooze 1 hour)`;

        await outboundMessagesQueue.add("send-reminder-alert", {
          to: reminder.wa_jid,
          text: alertText,
        });
      }

      return { notifiedCount: due.length };
    },
    {
      connection,
      concurrency: 1,
    }
  );

  worker.on("failed", (job, err) => {
    console.error(`[ReminderWorker] Job ${job?.id} failed:`, err.message);
  });

  return worker;
}
