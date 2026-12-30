import { Queue } from "bullmq";
import { getRedisClient } from "./redis";

const connection = getRedisClient();

export const incomingMessagesQueue = new Queue("incoming-messages", {
  connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: "exponential",
      delay: 2000,
    },
    removeOnComplete: true,
    removeOnFail: false,
  },
});

export const outboundMessagesQueue = new Queue("outbound-messages", {
  connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: "exponential",
      delay: 1500,
    },
    removeOnComplete: true,
    removeOnFail: false,
  },
});

export const dueRemindersQueue = new Queue("due-reminders", {
  connection,
  defaultJobOptions: {
    attempts: 2,
    removeOnComplete: true,
  },
});

export const scheduledDigestsQueue = new Queue("scheduled-digests", {
  connection,
  defaultJobOptions: {
    attempts: 2,
    removeOnComplete: true,
  },
});
