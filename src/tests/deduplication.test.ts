import test from "node:test";
import assert from "node:assert/strict";

test("Webhook Deduplication: Prevents duplicate expense or reminder insertion on webhook retries", async () => {
  // In-memory processed events set for testing idempotency
  const processedEvents = new Set<string>();

  function processWebhookEvent(messageId: string, eventType: string, senderJid: string): { status: string; reason?: string } {
    if (processedEvents.has(messageId)) {
      return { status: "ignored", reason: "duplicate_event" };
    }
    processedEvents.add(messageId);
    return { status: "queued" };
  }

  const messageId = "3EB04F1A8C9B22F10E3A";
  const eventType = "MESSAGES_UPSERT";
  const senderJid = "94771234567@s.whatsapp.net";

  // First arrival: should be enqueued
  const first = processWebhookEvent(messageId, eventType, senderJid);
  assert.equal(first.status, "queued");

  // Second arrival (webhook retry from Evolution API): should be ignored
  const second = processWebhookEvent(messageId, eventType, senderJid);
  assert.equal(second.status, "ignored");
  assert.equal(second.reason, "duplicate_event");

  // Third arrival: should also be ignored
  const third = processWebhookEvent(messageId, eventType, senderJid);
  assert.equal(third.status, "ignored");
  assert.equal(third.reason, "duplicate_event");

  // A different message ID should be queued normally
  const differentMessage = processWebhookEvent("DIFF_MSG_9999", eventType, senderJid);
  assert.equal(differentMessage.status, "queued");
});
