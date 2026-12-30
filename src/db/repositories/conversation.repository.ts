import { query } from "../client";

export interface ThreadRecord {
  id: string;
  user_id: string;
  workspace: string;
  last_message_at: Date;
  needs_human: boolean;
  metadata: Record<string, any>;
  created_at: Date;
}

export interface MessageRecord {
  id: string;
  thread_id: string;
  role: "user" | "assistant" | "system" | "tool";
  content: string;
  tool_calls: any | null;
  tool_call_id: string | null;
  tokens_used: number;
  cost_estimate_usd: number;
  created_at: Date;
}

export class ConversationRepository {
  async getOrCreateThread(userId: string, workspace: string = "personal"): Promise<ThreadRecord> {
    const existing = await query<ThreadRecord>(
      `SELECT * FROM conversation_threads WHERE user_id = $1 AND workspace = $2 LIMIT 1`,
      [userId, workspace]
    );

    if (existing.rows[0]) {
      return existing.rows[0];
    }

    const created = await query<ThreadRecord>(
      `INSERT INTO conversation_threads (user_id, workspace) VALUES ($1, $2) RETURNING *`,
      [userId, workspace]
    );
    return created.rows[0];
  }

  async saveMessage(params: {
    threadId: string;
    role: "user" | "assistant" | "system" | "tool";
    content: string;
    toolCalls?: any;
    toolCallId?: string;
    tokensUsed?: number;
    costEstimateUsd?: number;
  }): Promise<MessageRecord> {
    const res = await query<MessageRecord>(
      `INSERT INTO messages (
        thread_id, role, content, tool_calls, tool_call_id, tokens_used, cost_estimate_usd
      ) VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING *`,
      [
        params.threadId,
        params.role,
        params.content,
        params.toolCalls ? JSON.stringify(params.toolCalls) : null,
        params.toolCallId || null,
        params.tokensUsed || 0,
        params.costEstimateUsd || 0,
      ]
    );

    await query(
      `UPDATE conversation_threads SET last_message_at = NOW() WHERE id = $1`,
      [params.threadId]
    );

    return res.rows[0];
  }

  async getRecentMessages(threadId: string, limit: number = 10): Promise<MessageRecord[]> {
    const res = await query<MessageRecord>(
      `SELECT * FROM messages WHERE thread_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [threadId, limit]
    );
    return res.rows.reverse();
  }

  async setNeedsHuman(threadId: string, needsHuman: boolean): Promise<void> {
    await query(
      `UPDATE conversation_threads SET needs_human = $1, last_message_at = NOW() WHERE id = $2`,
      [needsHuman, threadId]
    );
  }

  async getNeedsHumanThreads(): Promise<(ThreadRecord & { wa_jid: string; phone_number: string })[]> {
    const res = await query<ThreadRecord & { wa_jid: string; phone_number: string }>(
      `SELECT t.*, u.wa_jid, u.phone_number
       FROM conversation_threads t
       JOIN users u ON u.id = t.user_id
       WHERE t.needs_human = TRUE
       ORDER BY t.last_message_at DESC`
    );
    return res.rows;
  }

  async getTotalTokensAndCost(): Promise<{ totalTokens: number; totalCostUsd: number; messageCount: number }> {
    const res = await query<{ tokens: string; cost: string; count: string }>(
      `SELECT COALESCE(SUM(tokens_used), 0) as tokens,
              COALESCE(SUM(cost_estimate_usd), 0) as cost,
              COUNT(*) as count
       FROM messages`
    );
    return {
      totalTokens: parseInt(res.rows[0]?.tokens || "0", 10),
      totalCostUsd: parseFloat(res.rows[0]?.cost || "0"),
      messageCount: parseInt(res.rows[0]?.count || "0", 10),
    };
  }
}

export const conversationRepository = new ConversationRepository();
