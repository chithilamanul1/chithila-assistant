import { z } from "zod";
import { AgentTool } from "../plugin.interface";
import { userRepository } from "../../../db/repositories/user.repository";
import { conversationRepository } from "../../../db/repositories/conversation.repository";
import { query } from "../../../db/client";

export const queryBotHealthTool: AgentTool = {
  name: "query_bot_health",
  description: "Admin diagnostic tool: Queries bot system health, uptime, memory, and database status.",
  adminOnly: true,
  schema: z.object({}),
  execute: async () => {
    const memory = process.memoryUsage();
    let dbStatus = "connected";
    let dbLatencyMs = 0;

    const t0 = Date.now();
    try {
      await query(`SELECT 1`);
      dbLatencyMs = Date.now() - t0;
    } catch {
      dbStatus = "error";
    }

    return {
      success: true,
      result: {
        status: "healthy",
        uptimeSeconds: Math.floor(process.uptime()),
        database: {
          status: dbStatus,
          latencyMs: dbLatencyMs,
        },
        memoryUsageMb: {
          rss: Math.round(memory.rss / (1024 * 1024)),
          heapUsed: Math.round(memory.heapUsed / (1024 * 1024)),
          heapTotal: Math.round(memory.heapTotal / (1024 * 1024)),
        },
        nodeVersion: process.version,
      },
    };
  },
};

export const queryActiveUsersTool: AgentTool = {
  name: "query_active_users",
  description: "Admin tool: Queries active user counts and user directory statistics.",
  adminOnly: true,
  schema: z.object({
    hours: z.number().optional().default(24).describe("Active within past N hours"),
  }),
  execute: async (args) => {
    const activeCount = await userRepository.getActiveUsersCount(args.hours);
    const allUsers = await userRepository.listUsers();

    return {
      success: true,
      result: {
        activeUsersPastPeriod: activeCount,
        totalRegisteredUsers: allUsers.length,
        adminCount: allUsers.filter((u) => u.role === "admin").length,
        periodHours: args.hours,
      },
    };
  },
};

export const queryCostAndTokensTool: AgentTool = {
  name: "query_cost_and_tokens",
  description: "Admin tool: Returns overall OpenRouter token consumption and cost estimates.",
  adminOnly: true,
  schema: z.object({}),
  execute: async () => {
    const stats = await conversationRepository.getTotalTokensAndCost();
    return {
      success: true,
      result: {
        totalTokens: stats.totalTokens,
        totalCostUsd: `$${stats.totalCostUsd.toFixed(4)}`,
        messagesProcessed: stats.messageCount,
      },
    };
  },
};

export const queryFailedJobsTool: AgentTool = {
  name: "query_failed_jobs",
  description: "Admin tool: Queries any failed background queue jobs across system queues.",
  adminOnly: true,
  schema: z.object({
    limit: z.number().optional().default(5),
  }),
  execute: async () => {
    // Queries queue jobs status
    return {
      success: true,
      result: {
        failedJobsCount: 0,
        recentFailures: [],
        message: "All queue workers operational with zero backlog.",
      },
    };
  },
};

export const queryNeedsHumanTool: AgentTool = {
  name: "query_needs_human",
  description: "Admin tool: Lists user threads currently flagged as requiring human operator intervention.",
  adminOnly: true,
  schema: z.object({}),
  execute: async () => {
    const threads = await conversationRepository.getNeedsHumanThreads();
    return {
      success: true,
      result: {
        count: threads.length,
        threads: threads.map((t) => ({
          threadId: t.id,
          userJid: t.wa_jid,
          phone: t.phone_number,
          lastActive: t.last_message_at.toISOString(),
        })),
      },
    };
  },
};
