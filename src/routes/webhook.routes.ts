import { FastifyPluginAsync } from "fastify";
import { config } from "../config";
import { eventRepository } from "../db/repositories/event.repository";
import { incomingMessagesQueue } from "../queues/queues";

export const webhookRoutes: FastifyPluginAsync = async (fastify) => {
  const handleEvolutionWebhook = async (request: any, reply: any) => {
    const payload = request.body as Record<string, any>;

    if (!payload || typeof payload !== "object") {
      return reply.code(400).send({ error: "Invalid JSON payload" });
    }

    const eventType = payload.event || payload.eventType || "MESSAGES_UPSERT";

    // Only process MESSAGES_UPSERT events
    if (
      eventType !== "MESSAGES_UPSERT" &&
      eventType !== "messages.upsert" &&
      !payload.data?.message
    ) {
      return reply.code(200).send({ status: "ignored", eventType });
    }

    const data = payload.data || payload;
    const key = data.key || {};
    const message = data.message || {};

    const messageId = key.id || data.id;
    // Handle LID and phone JID (Evolution v2)
    const remoteJid = key.remoteJidAlt || key.remoteJid || data.remoteJidAlt || data.remoteJid || "";
    const fromMe = Boolean(key.fromMe ?? data.fromMe);
    const senderName = data.pushName || data.senderName;

    if (!messageId || !remoteJid) {
      return reply.code(200).send({ status: "ignored", reason: "missing_key_or_jid" });
    }

    // 1. Guardrail: Ignore messages sent from the bot itself
    if (fromMe && config.IGNORE_FROM_ME) {
      return reply.code(200).send({ status: "ignored", reason: "from_me" });
    }

    // 2. Guardrail: Ignore WhatsApp Group messages by default
    if (remoteJid.endsWith("@g.us") && config.IGNORE_GROUPS) {
      return reply.code(200).send({ status: "ignored", reason: "group_message" });
    }

    // 3. Webhook Deduplication Guard (Idempotency)
    const recorded = await eventRepository.recordProcessedEvent(messageId, eventType, remoteJid);
    if (!recorded) {
      return reply.code(200).send({ status: "ignored", reason: "duplicate_event", messageId });
    }

    // 4. Extract text & media properties
    let text =
      message.conversation ||
      message.extendedTextMessage?.text ||
      message.imageMessage?.caption ||
      message.videoMessage?.caption ||
      data.body ||
      "";

    let mediaType: string | undefined;
    let base64Media: string | undefined;

    if (message.imageMessage) {
      mediaType = "image/jpeg";
    } else if (message.audioMessage) {
      mediaType = "audio/ogg";
    }

    if (data.base64) {
      base64Media = data.base64;
    }

    const senderPhone = remoteJid.replace(/@.*$/, "").replace(/\D/g, "");

    // 5. Enqueue into BullMQ incoming queue
    await incomingMessagesQueue.add("process-message", {
      messageId,
      senderJid: remoteJid,
      senderPhone,
      senderName,
      text,
      mediaType,
      base64Media,
    });

    return reply.code(200).send({ status: "queued", messageId });
  };

  fastify.post("/webhook/evolution", handleEvolutionWebhook);
  fastify.post("/api/whatsapp/webhook", handleEvolutionWebhook);
};
