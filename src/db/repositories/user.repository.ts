import { query } from "../client";
import { config } from "../../config";
import { UserRole } from "../../config/constants";

export interface UserRecord {
  id: string;
  wa_jid: string;
  phone_number: string;
  role: UserRole;
  display_name: string | null;
  timezone: string;
  active_workspace: string;
  monthly_quota_limit: number;
  monthly_quota_used: number;
  quota_reset_at: Date;
  created_at: Date;
  updated_at: Date;
}

export class UserRepository {
  async findByJid(waJid: string): Promise<UserRecord | null> {
    const res = await query<UserRecord>(
      `SELECT * FROM users WHERE wa_jid = $1 OR wa_jid = $2 LIMIT 1`,
      [waJid, waJid.replace("@s.whatsapp.net", "")]
    );
    return res.rows[0] || null;
  }

  async findById(id: string): Promise<UserRecord | null> {
    const res = await query<UserRecord>(`SELECT * FROM users WHERE id = $1 LIMIT 1`, [id]);
    return res.rows[0] || null;
  }

  async findOrCreateUser(
    waJid: string,
    phone: string,
    displayName?: string
  ): Promise<{ user: UserRecord; isNew: boolean }> {
    const existing = await this.findByJid(waJid);
    if (existing) {
      return { user: existing, isNew: false };
    }

    const isAdmin = config.isAdminJid(waJid);
    const role: UserRole = isAdmin ? "admin" : "user";
    const quotaLimit = isAdmin ? 999999 : config.MONTHLY_USER_QUOTA;

    const res = await query<UserRecord>(
      `INSERT INTO users (
        wa_jid, phone_number, role, display_name, timezone, active_workspace, monthly_quota_limit
      ) VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (wa_jid) DO UPDATE SET updated_at = NOW()
      RETURNING *`,
      [
        waJid,
        phone,
        role,
        displayName || null,
        config.DEFAULT_TIMEZONE,
        "personal",
        quotaLimit,
      ]
    );

    return { user: res.rows[0], isNew: true };
  }

  async updateWorkspace(userId: string, workspace: string): Promise<UserRecord | null> {
    const res = await query<UserRecord>(
      `UPDATE users SET active_workspace = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
      [workspace, userId]
    );
    return res.rows[0] || null;
  }

  async incrementQuotaUsed(userId: string): Promise<UserRecord | null> {
    const res = await query<UserRecord>(
      `UPDATE users
       SET monthly_quota_used = monthly_quota_used + 1, updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [userId]
    );
    return res.rows[0] || null;
  }

  async checkQuota(user: UserRecord): Promise<{ allowed: boolean; remaining: number }> {
    if (user.role === "admin") {
      return { allowed: true, remaining: 999999 };
    }
    const remaining = Math.max(0, user.monthly_quota_limit - user.monthly_quota_used);
    return {
      allowed: remaining > 0,
      remaining,
    };
  }

  async getActiveUsersCount(sinceHours: number = 24): Promise<number> {
    const res = await query<{ count: string }>(
      `SELECT COUNT(DISTINCT user_id) as count
       FROM conversation_threads
       WHERE last_message_at >= NOW() - ($1 || ' hours')::interval`,
      [sinceHours]
    );
    return parseInt(res.rows[0]?.count || "0", 10);
  }

  async listUsers(): Promise<UserRecord[]> {
    const res = await query<UserRecord>(`SELECT * FROM users ORDER BY created_at DESC`);
    return res.rows;
  }
}

export const userRepository = new UserRepository();
