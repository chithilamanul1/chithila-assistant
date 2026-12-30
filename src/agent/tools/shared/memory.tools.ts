import { z } from "zod";
import { AgentTool } from "../plugin.interface";
import { memoryRepository } from "../../../db/repositories/memory.repository";
import { openRouterService } from "../../../services/openrouter";

export const saveMemoryTool: AgentTool = {
  name: "save_memory",
  description: "Saves an important fact, note, contact, preference, or appointment to second-brain memory.",
  adminOnly: false,
  schema: z.object({
    content: z.string().describe("The note, fact, or information to remember"),
    tags: z.array(z.string()).optional().default([]).describe("Relevant tags e.g. ['health', 'client', 'finance']"),
  }),
  execute: async (args, context) => {
    const embedding = await openRouterService.createEmbedding(args.content).catch(() => null);

    const mem = await memoryRepository.saveMemory({
      userId: context.user.id,
      workspace: context.workspace,
      content: args.content,
      tags: args.tags,
      embedding: embedding || undefined,
    });

    return {
      success: true,
      result: {
        id: mem.id,
        content: mem.content,
        tags: mem.tags,
        workspace: mem.workspace,
      },
    };
  },
};

export const searchMemoryTool: AgentTool = {
  name: "search_memory",
  description: "Searches second-brain memory using hybrid vector similarity and keyword search.",
  adminOnly: false,
  schema: z.object({
    query: z.string().describe("Search query or topic to recall"),
    tags: z.array(z.string()).optional().describe("Optional tags to filter by"),
    limit: z.number().optional().default(5).describe("Maximum memories to return"),
  }),
  execute: async (args, context) => {
    const embedding = await openRouterService.createEmbedding(args.query).catch(() => null);

    const memories = await memoryRepository.searchMemories({
      userId: context.user.id,
      workspace: context.user.role === "admin" ? context.workspace : undefined,
      queryText: args.query,
      tags: args.tags,
      embedding: embedding || undefined,
      limit: args.limit,
    });

    return {
      success: true,
      result: memories.map((m) => ({
        id: m.id,
        content: m.content,
        tags: m.tags,
        created_at: m.created_at.toISOString(),
      })),
    };
  },
};

export const supersedeMemoryTool: AgentTool = {
  name: "supersede_memory",
  description: "Updates or supersedes an outdated or conflicting memory with updated facts.",
  adminOnly: false,
  schema: z.object({
    old_memory_id: z.string().describe("UUID of the existing memory that is now obsolete or conflicting"),
    new_content: z.string().describe("The updated fact, appointment, or note"),
    tags: z.array(z.string()).optional().default([]),
  }),
  execute: async (args, context) => {
    const embedding = await openRouterService.createEmbedding(args.new_content).catch(() => null);

    const result = await memoryRepository.supersedeMemory({
      userId: context.user.id,
      oldMemoryId: args.old_memory_id,
      newContent: args.new_content,
      workspace: context.workspace,
      tags: args.tags,
      embedding: embedding || undefined,
    });

    return {
      success: true,
      result: {
        superseded_id: result.supersededId,
        new_memory_id: result.newMemory.id,
        content: result.newMemory.content,
      },
    };
  },
};
