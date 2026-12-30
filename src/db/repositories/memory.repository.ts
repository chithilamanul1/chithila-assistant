import { query } from "../client";

export interface MemoryRecord {
  id: string;
  user_id: string;
  workspace: string;
  content: string;
  tags: string[];
  superseded_by: string | null;
  is_active: boolean;
  metadata: Record<string, any>;
  created_at: Date;
  updated_at: Date;
}

export class MemoryRepository {
  async saveMemory(params: {
    userId: string;
    workspace?: string;
    content: string;
    tags?: string[];
    metadata?: Record<string, any>;
    embedding?: number[];
  }): Promise<MemoryRecord> {
    const tags = params.tags || [];
    const metadata = params.metadata || {};
    const workspace = params.workspace || "personal";

    let res;
    if (params.embedding && params.embedding.length > 0) {
      const vectorStr = `[${params.embedding.join(",")}]`;
      res = await query<MemoryRecord>(
        `INSERT INTO memories (
          user_id, workspace, content, tags, metadata, is_active, embedding
        ) VALUES ($1, $2, $3, $4, $5, TRUE, $6::vector)
        RETURNING id, user_id, workspace, content, tags, superseded_by, is_active, metadata, created_at, updated_at`,
        [params.userId, workspace, params.content.trim(), tags, metadata, vectorStr]
      );
    } else {
      res = await query<MemoryRecord>(
        `INSERT INTO memories (
          user_id, workspace, content, tags, metadata, is_active
        ) VALUES ($1, $2, $3, $4, $5, TRUE)
        RETURNING id, user_id, workspace, content, tags, superseded_by, is_active, metadata, created_at, updated_at`,
        [params.userId, workspace, params.content.trim(), tags, metadata]
      );
    }

    return res.rows[0];
  }

  async searchMemories(params: {
    userId: string;
    workspace?: string;
    queryText?: string;
    tags?: string[];
    embedding?: number[];
    limit?: number;
  }): Promise<MemoryRecord[]> {
    const limit = params.limit || 5;

    // Vector-based similarity search if embedding provided
    if (params.embedding && params.embedding.length > 0) {
      try {
        const vectorStr = `[${params.embedding.join(",")}]`;
        let sql = `
          SELECT id, user_id, workspace, content, tags, superseded_by, is_active, metadata, created_at, updated_at,
                 (1 - (embedding <=> $2::vector)) as similarity
          FROM memories
          WHERE user_id = $1 AND is_active = TRUE
        `;
        const queryParams: any[] = [params.userId, vectorStr];

        if (params.workspace) {
          queryParams.push(params.workspace);
          sql += ` AND workspace = $${queryParams.length}`;
        }

        sql += ` ORDER BY embedding <=> $2::vector ASC LIMIT $${queryParams.length + 1}`;
        queryParams.push(limit);

        const res = await query<MemoryRecord>(sql, queryParams);
        if (res.rows.length > 0) {
          return res.rows;
        }
      } catch (err) {
        // If vector extension or column not active, fallback gracefully to text search
        console.warn("[MemoryRepository] Vector search fallback to text search:", err);
      }
    }

    // Text & Tag search fallback
    let sql = `
      SELECT id, user_id, workspace, content, tags, superseded_by, is_active, metadata, created_at, updated_at
      FROM memories
      WHERE user_id = $1 AND is_active = TRUE
    `;
    const queryParams: any[] = [params.userId];

    if (params.workspace) {
      queryParams.push(params.workspace);
      sql += ` AND workspace = $${queryParams.length}`;
    }

    if (params.queryText) {
      queryParams.push(`%${params.queryText}%`);
      sql += ` AND content ILIKE $${queryParams.length}`;
    }

    if (params.tags && params.tags.length > 0) {
      queryParams.push(params.tags);
      sql += ` AND tags && $${queryParams.length}`;
    }

    sql += ` ORDER BY updated_at DESC LIMIT $${queryParams.length + 1}`;
    queryParams.push(limit);

    const res = await query<MemoryRecord>(sql, queryParams);
    return res.rows;
  }

  async supersedeMemory(params: {
    userId: string;
    oldMemoryId: string;
    newContent: string;
    workspace?: string;
    tags?: string[];
    metadata?: Record<string, any>;
    embedding?: number[];
  }): Promise<{ newMemory: MemoryRecord; supersededId: string }> {
    const newMemory = await this.saveMemory({
      userId: params.userId,
      workspace: params.workspace,
      content: params.newContent,
      tags: params.tags,
      metadata: params.metadata,
      embedding: params.embedding,
    });

    await query(
      `UPDATE memories
       SET is_active = FALSE, superseded_by = $1, updated_at = NOW()
       WHERE id = $2 AND user_id = $3`,
      [newMemory.id, params.oldMemoryId, params.userId]
    );

    return { newMemory, supersededId: params.oldMemoryId };
  }

  async listRecentMemories(userId: string, workspace?: string, limit: number = 10): Promise<MemoryRecord[]> {
    let sql = `
      SELECT id, user_id, workspace, content, tags, superseded_by, is_active, metadata, created_at, updated_at
      FROM memories
      WHERE user_id = $1 AND is_active = TRUE
    `;
    const queryParams: any[] = [userId];

    if (workspace) {
      queryParams.push(workspace);
      sql += ` AND workspace = $${queryParams.length}`;
    }

    sql += ` ORDER BY created_at DESC LIMIT $${queryParams.length + 1}`;
    queryParams.push(limit);

    const res = await query<MemoryRecord>(sql, queryParams);
    return res.rows;
  }
}

export const memoryRepository = new MemoryRepository();
