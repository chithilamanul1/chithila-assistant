import test from "node:test";
import assert from "node:assert/strict";
import { parseQuickReply } from "../utils/quick-reply";

test("Quick-Reply Fast-Path Interceptor: DONE, SNOOZE 30m, SNOOZE 1h", () => {
  // DONE variations
  assert.deepEqual(parseQuickReply("DONE"), { isQuickReply: true, action: "DONE" });
  assert.deepEqual(parseQuickReply("done"), { isQuickReply: true, action: "DONE" });
  assert.deepEqual(parseQuickReply("COMPLETE"), { isQuickReply: true, action: "DONE" });
  assert.deepEqual(parseQuickReply("HARI"), { isQuickReply: true, action: "DONE" });

  // SNOOZE variations
  assert.deepEqual(parseQuickReply("SNOOZE"), { isQuickReply: true, action: "SNOOZE", snoozeDurationMinutes: 30 });
  assert.deepEqual(parseQuickReply("snooze 15m"), { isQuickReply: true, action: "SNOOZE", snoozeDurationMinutes: 15 });
  assert.deepEqual(parseQuickReply("SNOOZE 30m"), { isQuickReply: true, action: "SNOOZE", snoozeDurationMinutes: 30 });
  assert.deepEqual(parseQuickReply("SNOOZE 1h"), { isQuickReply: true, action: "SNOOZE", snoozeDurationMinutes: 60 });
  assert.deepEqual(parseQuickReply("snooze 2h"), { isQuickReply: true, action: "SNOOZE", snoozeDurationMinutes: 120 });

  // Regular conversational messages should NOT be intercepted
  assert.equal(parseQuickReply("remind me tomorrow to buy milk").isQuickReply, false);
  assert.equal(parseQuickReply("how much did I spend this week?").isQuickReply, false);
  assert.equal(parseQuickReply("hello").isQuickReply, false);
});
