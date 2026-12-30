import { dueRemindersQueue, scheduledDigestsQueue } from "./queues";

export async function setupScheduledJobs(): Promise<void> {
  try {
    // 1. Due Reminders Scanner: runs every 60 seconds
    await dueRemindersQueue.upsertJobScheduler(
      "repeat-due-reminders-scanner",
      {
        every: 60000,
      },
      {
        name: "scan-due-reminders",
        data: {},
      }
    );

    // 2. Morning Briefing: runs at 08:00 AM (Asia/Colombo)
    await scheduledDigestsQueue.upsertJobScheduler(
      "repeat-morning-digest",
      {
        pattern: "0 8 * * *",
        tz: "Asia/Colombo",
      },
      {
        name: "morning-digest",
        data: { digestType: "morning" },
      }
    );

    // 3. Evening Wrap-Up: runs at 08:00 PM (Asia/Colombo)
    await scheduledDigestsQueue.upsertJobScheduler(
      "repeat-evening-digest",
      {
        pattern: "0 20 * * *",
        tz: "Asia/Colombo",
      },
      {
        name: "evening-digest",
        data: { digestType: "evening" },
      }
    );

    console.log("[Scheduler] BullMQ repeatable jobs configured successfully.");
  } catch (err: any) {
    console.warn("[Scheduler] Could not configure repeatable jobs (Redis not reachable or test mode):", err?.message);
  }
}
