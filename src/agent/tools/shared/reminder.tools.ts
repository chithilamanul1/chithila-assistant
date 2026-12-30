import { z } from "zod";
import { AgentTool } from "../plugin.interface";
import { reminderRepository } from "../../../db/repositories/reminder.repository";
import { parseRelativeTimeToColombo } from "../../../utils/datetime";

export const createReminderTool: AgentTool = {
  name: "create_reminder",
  description: "Creates a scheduled reminder for the user. Time expressions like 'tomorrow at 9am', 'heta udheta', or ISO dates are supported.",
  adminOnly: false,
  schema: z.object({
    title: z.string().describe("The reminder task or message"),
    remind_at: z.string().describe("Date/time expression e.g. 'tomorrow at 9am', 'heta 5ta', or '2026-12-31T09:00:00+05:30'"),
    is_critical: z.boolean().optional().default(false).describe("Whether this reminder is high priority / urgent"),
  }),
  execute: async (args, context) => {
    let remindDate: Date;
    if (args.remind_at.includes("T") || !isNaN(Date.parse(args.remind_at))) {
      remindDate = new Date(args.remind_at);
    } else {
      remindDate = parseRelativeTimeToColombo(args.remind_at, context.now);
    }

    const reminder = await reminderRepository.createReminder({
      userId: context.user.id,
      workspace: context.workspace,
      title: args.title,
      remindAt: remindDate,
      isCritical: args.is_critical,
    });

    return {
      success: true,
      result: {
        id: reminder.id,
        title: reminder.title,
        remind_at: reminder.remind_at.toISOString(),
        status: reminder.status,
      },
    };
  },
};

export const listRemindersTool: AgentTool = {
  name: "list_reminders",
  description: "Lists active or pending reminders for the current user.",
  adminOnly: false,
  schema: z.object({
    status: z.enum(["PENDING", "NOTIFIED", "COMPLETED", "SNOOZED", "CANCELLED"]).optional(),
  }),
  execute: async (args, context) => {
    const list = await reminderRepository.listReminders(context.user.id, {
      workspace: context.user.role === "admin" ? context.workspace : undefined,
      status: args.status,
    });

    return {
      success: true,
      result: list.map((r) => ({
        id: r.id,
        title: r.title,
        remind_at: r.remind_at.toISOString(),
        status: r.status,
        is_critical: r.is_critical,
      })),
    };
  },
};

export const completeReminderTool: AgentTool = {
  name: "complete_reminder",
  description: "Marks a reminder as completed by ID.",
  adminOnly: false,
  schema: z.object({
    reminder_id: z.string().describe("The UUID of the reminder to mark as done"),
  }),
  execute: async (args, context) => {
    const updated = await reminderRepository.completeReminder(context.user.id, args.reminder_id);
    if (!updated) {
      return {
        success: false,
        error: "Reminder not found or does not belong to you.",
      };
    }
    return {
      success: true,
      result: { id: updated.id, title: updated.title, status: updated.status },
    };
  },
};

export const snoozeReminderTool: AgentTool = {
  name: "snooze_reminder",
  description: "Snoozes a reminder for a specified number of minutes (default 30 mins).",
  adminOnly: false,
  schema: z.object({
    reminder_id: z.string().describe("The UUID of the reminder to snooze"),
    duration_minutes: z.number().optional().default(30).describe("Snooze duration in minutes"),
  }),
  execute: async (args, context) => {
    const snoozedUntil = new Date(context.now.getTime() + args.duration_minutes * 60 * 1000);
    const updated = await reminderRepository.snoozeReminder(context.user.id, args.reminder_id, snoozedUntil);
    if (!updated) {
      return {
        success: false,
        error: "Reminder not found or does not belong to you.",
      };
    }
    return {
      success: true,
      result: {
        id: updated.id,
        title: updated.title,
        status: updated.status,
        snoozed_until: updated.snoozed_until?.toISOString(),
      },
    };
  },
};
