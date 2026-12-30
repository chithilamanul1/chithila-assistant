import { query } from "../client";

export interface AuditRecord {
  id: string;
  user_id: string | null;
  action: string;
  tool_name: string | null;
  input_payload: Record<string, any>;
  output_payload: Record<string, any>;
  status: string;
  created_at: Date;
}

export class AuditRepository {
  async logAudit(params: {
    userId?: string | null;
    action: string;
    toolName?: string | null;
    inputPayload?: Record<string, any>;
    outputPayload?: Record<string, any>;
    status?: string;
  }): Promise<AuditRecord | null> {
    try {
      const res = await query<AuditRecord>(
        `INSERT INTO audit_logs (
          user_id, action, tool_name, input_payload, output_payload, status
        ) VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING *`,
        [
          params.userId || null,
          params.action,
          params.toolName || null,
          JSON.stringify(params.inputPayload || {}),
          JSON.stringify(params.outputPayload || {}),
          params.status || "SUCCESS",
        ]
      );
      return res.rows[0];
    } catch {
      // In test or offline mode, non-blocking fallback
      return null;
    }
  }
}

export const auditRepository = new AuditRepository();
