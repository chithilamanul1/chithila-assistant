import { query } from "../client";
import { ReminderStatus } from "../../config/constants";

export interface ReminderRecord {
  id: string;
  user_id: string;
  workspace: string;
  title: string;
  remind_at: Date;
  status: ReminderStatus;
  snooze_count: number;
  snoozed_until: Date | null;
  is_critical: boolean;
  created_at: Date;
  updated_at: Date;
}

export class ReminderRepository {
  async createReminder(params: {
    userId: string;
    workspace?: string;
    title: string;
    remindAt: Date;
    isCritical?: boolean;
  }): Promise<ReminderRecord> {
    const res = await query<ReminderRecord>(
      `INSERT INTO reminders (
        user_id, workspace, title, remind_at, status, is_critical
      ) VALUES ($1, $2, $3, $4, 'PENDING', $5)
      RETURNING *`,
      [
        params.userId,
        params.workspace || "personal",
        params.title.trim(),
        params.remindAt,
        params.isCritical || false,
      ]
    );
    return res.rows[0];
  }

  async listReminders(
    userId: string,
    options?: { workspace?: string; status?: ReminderStatus }
  ): Promise<ReminderRecord[]> {
    let sql = `SELECT * FROM reminders WHERE user_id = $1`;
    const params: any[] = [userId];

    if (options?.workspace) {
      params.push(options.workspace);
      sql += ` AND workspace = $${params.length}`;
    }

    if (options?.status) {
      params.push(options.status);
      sql += ` AND status = $${params.length}`;
    } else {
      sql += ` AND status IN ('PENDING', 'SNOOZED', 'NOTIFIED')`;
    }

    sql += ` ORDER BY remind_at ASC`;
    const res = await query<ReminderRecord>(sql, params);
    return res.rows;
  }

  async completeReminder(userId: string, reminderId: string): Promise<ReminderRecord | null> {
    const res = await query<ReminderRecord>(
      `UPDATE reminders
       SET status = 'COMPLETED', updated_at = NOW()
       WHERE id = $1 AND user_id = $2
       RETURNING *`,
      [reminderId, userId]
    );
    return res.rows[0] || null;
  }

  async snoozeReminder(
    userId: string,
    reminderId: string,
    snoozedUntil: Date
  ): Promise<ReminderRecord | null> {
    const res = await query<ReminderRecord>(
      `UPDATE reminders
       SET status = 'SNOOZED',
           snoozed_until = $1,
           remind_at = $1,
           snooze_count = snooze_count + 1,
           updated_at = NOW()
       WHERE id = $2 AND user_id = $3
       RETURNING *`,
      [snoozedUntil, reminderId, userId]
    );
    return res.rows[0] || null;
  }

  async getDueReminders(): Promise<(ReminderRecord & { wa_jid: string; phone_number: string })[]> {
    const res = await query<ReminderRecord & { wa_jid: string; phone_number: string }>(
      `SELECT r.*, u.wa_jid, u.phone_number
       FROM reminders r
       JOIN users u ON u.id = r.user_id
       WHERE r.status IN ('PENDING', 'SNOOZED')
         AND r.remind_at <= NOW()
       ORDER BY r.remind_at ASC
       LIMIT 50`
    );
    return res.rows;
  }

  async markNotified(reminderId: string): Promise<void> {
    await query(
      `UPDATE reminders SET status = 'NOTIFIED', updated_at = NOW() WHERE id = $1`,
      [reminderId]
    );
  }

  async getLatestNotifiedOrPending(userId: string): Promise<ReminderRecord | null> {
    const res = await query<ReminderRecord>(
      `SELECT * FROM reminders
       WHERE user_id = $1 AND status IN ('NOTIFIED', 'PENDING', 'SNOOZED')
       ORDER BY updated_at DESC, remind_at DESC
       LIMIT 1`,
      [userId]
    );
    return res.rows[0] || null;
  }

  async getTodayReminders(userId: string, workspace?: string): Promise<ReminderRecord[]> {
    let sql = `
      SELECT * FROM reminders
      WHERE user_id = $1
        AND remind_at::date = CURRENT_DATE
        AND status != 'CANCELLED'
    `;
    const params: any[] = [userId];
    if (workspace) {
      params.push(workspace);
      sql += ` AND workspace = $${params.length}`;
    }
    sql += ` ORDER BY remind_at ASC`;
    const res = await query<ReminderRecord>(sql, params);
    return res.rows;
  }
}

export const reminderRepository = new ReminderRepository();
