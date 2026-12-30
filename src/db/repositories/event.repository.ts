import { query } from "../client";

export class EventRepository {
  async isEventProcessed(messageId: string): Promise<boolean> {
    const res = await query(
      `SELECT 1 FROM processed_events WHERE message_id = $1 LIMIT 1`,
      [messageId]
    );
    return (res.rowCount ?? 0) > 0;
  }

  async recordProcessedEvent(
    messageId: string,
    eventType: string,
    senderJid: string
  ): Promise<boolean> {
    try {
      const res = await query(
        `INSERT INTO processed_events (message_id, event_type, sender_jid, processed_at)
         VALUES ($1, $2, $3, NOW())
         ON CONFLICT (message_id) DO NOTHING
         RETURNING message_id`,
        [messageId, eventType, senderJid]
      );
      return (res.rowCount ?? 0) > 0;
    } catch {
      return false;
    }
  }
}

export const eventRepository = new EventRepository();
