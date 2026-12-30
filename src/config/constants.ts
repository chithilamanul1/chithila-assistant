export const DEFAULT_TIMEZONE = "Asia/Colombo";

export const DEFAULT_WORKSPACES = [
  "personal",
  "projects",
  "work",
  "finance",
] as const;

export type Workspace = (typeof DEFAULT_WORKSPACES)[number] | string;

export const REMINDER_STATUSES = [
  "PENDING",
  "NOTIFIED",
  "COMPLETED",
  "SNOOZED",
  "CANCELLED",
] as const;

export type ReminderStatus = (typeof REMINDER_STATUSES)[number];

export const USER_ROLES = ["admin", "user"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const DEFAULT_MONTHLY_QUOTA = 150;

export const QUICK_REPLY_COMMANDS = {
  DONE: "DONE",
  SNOOZE: "SNOOZE",
  SNOOZE_15M: "SNOOZE 15m",
  SNOOZE_30M: "SNOOZE 30m",
  SNOOZE_1H: "SNOOZE 1h",
} as const;
