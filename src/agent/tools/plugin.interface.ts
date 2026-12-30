import { z } from "zod";
import { UserRecord } from "../../db/repositories/user.repository";
import { ThreadRecord } from "../../db/repositories/conversation.repository";

export interface AgentContext {
  user: UserRecord;
  thread: ThreadRecord;
  workspace: string;
  now: Date;
}

export interface ToolExecutionResult {
  success: boolean;
  result?: any;
  error?: string;
}

export interface AgentTool {
  name: string;
  description: string;
  adminOnly: boolean;
  schema: z.ZodObject<any>;
  execute: (args: any, context: AgentContext) => Promise<ToolExecutionResult>;
}
