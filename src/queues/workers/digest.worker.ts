import { Worker, Job } from "bullmq";
import { getRedisClient } from "../redis";
import { userRepository } from "../../db/repositories/user.repository";
import { reminderRepository } from "../../db/repositories/reminder.repository";
import { expenseRepository } from "../../db/repositories/expense.repository";
import { outboundMessagesQueue } from "../queues";
import { formatLKR } from "../../utils/currency";
import { getColomboTimeContext } from "../../utils/datetime";

export interface DigestJobData {
  digestType: "morning" | "evening";
}

export function createDigestWorker(): Worker<DigestJobData> {
  const connection = getRedisClient();

  const worker = new Worker<DigestJobData>(
    "scheduled-digests",
    async (job: Job<DigestJobData>) => {
      const { digestType } = job.data;
      const allUsers = await userRepository.listUsers();
      const adminUsers = allUsers.filter((u) => u.role === "admin");

      if (adminUsers.length === 0) {
        return { dispatched: 0, message: "No admin users found for digest." };
      }

      const timeContext = getColomboTimeContext();

      for (const admin of adminUsers) {
        if (digestType === "morning") {
          const todayReminders = await reminderRepository.getTodayReminders(admin.id, admin.active_workspace);
          const yesterdayExpenses = await expenseRepository.getYesterdaysExpenses(admin.id);

          const remindersList =
            todayReminders.length > 0
              ? todayReminders.map((r, i) => `${i + 1}. [ ] ${r.title} (${r.remind_at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true })})`).join("\n")
              : "No scheduled reminders for today.";

          const expenseSummary =
            yesterdayExpenses.count > 0
              ? `• Total: *${formatLKR(yesterdayExpenses.total_lkr)}* (${yesterdayExpenses.count} items)`
              : "No expenses recorded yesterday.";

          const message =
            `🌅 *Good Morning! Daily Briefing*\n` +
            `📅 ${timeContext.dayOfWeek}, ${timeContext.formattedDate}\n` +
            `🏷️ Workspace: *${admin.active_workspace}*\n\n` +
            `📋 *Today's Reminders & Tasks:*\n${remindersList}\n\n` +
            `💰 *Yesterday's LKR Spending:*\n${expenseSummary}\n\n` +
            `_Have a productive day! Send a voice note or message anytime to update your records._`;

          await outboundMessagesQueue.add("send-digest", {
            to: admin.wa_jid,
            text: message,
          });
        } else {
          // Evening digest
          const message =
            `🌙 *Evening Wrap-Up*\n` +
            `📅 ${timeContext.formattedDate}\n\n` +
            `Great job today! All active reminders and expenses have been archived into your second brain.\n` +
            `Reply with any thoughts or voice notes to plan for tomorrow.`;

          await outboundMessagesQueue.add("send-digest", {
            to: admin.wa_jid,
            text: message,
          });
        }
      }

      return { dispatched: adminUsers.length };
    },
    {
      connection,
      concurrency: 1,
    }
  );

  worker.on("failed", (job, err) => {
    console.error(`[DigestWorker] Job ${job?.id} failed:`, err.message);
  });

  return worker;
}
