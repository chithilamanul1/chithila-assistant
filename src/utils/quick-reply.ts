export interface QuickReplyAction {
  isQuickReply: boolean;
  action?: "DONE" | "SNOOZE";
  snoozeDurationMinutes?: number;
}

/**
 * Checks if incoming message is a quick-reply command for a reminder alert
 */
export function parseQuickReply(text: string): QuickReplyAction {
  const clean = text.trim().toUpperCase();

  if (clean === "DONE" || clean === "COMPLETE" || clean === "HARI" || clean === "OK") {
    return {
      isQuickReply: true,
      action: "DONE",
    };
  }

  if (clean.startsWith("SNOOZE")) {
    const match = clean.match(/SNOOZE\s*(\d+)?\s*([MH])?/i);
    let minutes = 30; // default 30 mins

    if (match && match[1]) {
      const val = parseInt(match[1], 10);
      const unit = (match[2] || "M").toUpperCase();
      if (unit === "H") {
        minutes = val * 60;
      } else {
        minutes = val;
      }
    }

    return {
      isQuickReply: true,
      action: "SNOOZE",
      snoozeDurationMinutes: minutes,
    };
  }

  return { isQuickReply: false };
}
