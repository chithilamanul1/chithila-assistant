import { UserRecord, userRepository } from "../db/repositories/user.repository";
import { conversationRepository } from "../db/repositories/conversation.repository";
import { toolRegistry } from "./registry";
import { buildSystemPrompt } from "./prompts";
import { openRouterService, OpenRouterMessage } from "../services/openrouter";
import { AgentContext } from "./tools/plugin.interface";

export interface AgentRunResult {
  replyText: string;
  toolsExecuted: string[];
  tokensUsed: number;
  costEstimateUsd: number;
}

export class AgentLoop {
  /**
   * Executes one user turn through the OpenRouter tool-calling loop
   */
  async run(
    user: UserRecord,
    userMessage: string,
    mediaUrl?: string
  ): Promise<AgentRunResult> {
    // 1. Quota Verification
    const quota = await userRepository.checkQuota(user);
    if (!quota.allowed) {
      return {
        replyText:
          "⚠️ You have reached your monthly message limit. Please upgrade or wait until your quota resets next month.",
        toolsExecuted: [],
        tokensUsed: 0,
        costEstimateUsd: 0,
      };
    }

    // Increment quota for non-admin
    if (user.role !== "admin") {
      await userRepository.incrementQuotaUsed(user.id);
    }

    const workspace = user.active_workspace || "personal";
    const thread = await conversationRepository.getOrCreateThread(user.id, workspace);

    const context: AgentContext = {
      user,
      thread,
      workspace,
      now: new Date(),
    };

    // 2. Build History & System Prompt
    const systemPrompt = buildSystemPrompt(user, workspace);
    const authorizedTools = toolRegistry.getToolsForUser(user);
    const openRouterToolDefs = toolRegistry.toOpenRouterTools(authorizedTools);

    const recentHistory = await conversationRepository.getRecentMessages(thread.id, 6);

    const messages: OpenRouterMessage[] = [
      { role: "system", content: systemPrompt },
      ...recentHistory.map((m) => ({
        role: m.role,
        content: m.content,
        tool_calls: m.tool_calls || undefined,
        tool_call_id: m.tool_call_id || undefined,
      })),
      { role: "user", content: userMessage },
    ];

    // Record user message in thread
    await conversationRepository.saveMessage({
      threadId: thread.id,
      role: "user",
      content: userMessage,
    });

    let toolsExecuted: string[] = [];
    let totalTokens = 0;
    let totalCost = 0;
    let finalReply = "";

    const MAX_TOOL_TURNS = 5;

    // 3. Multi-Turn Tool Resolution Loop
    for (let turn = 0; turn < MAX_TOOL_TURNS; turn++) {
      const completion = await openRouterService.createChatCompletion({
        messages,
        tools: openRouterToolDefs.length > 0 ? openRouterToolDefs : undefined,
      });

      totalTokens += completion.usage.totalTokens;
      totalCost += completion.costEstimateUsd;

      const assistantMsg = completion.message;

      // If there are tool calls to resolve
      if (assistantMsg.tool_calls && assistantMsg.tool_calls.length > 0) {
        messages.push({
          role: "assistant",
          content: assistantMsg.content || "",
          tool_calls: assistantMsg.tool_calls,
        });

        for (const call of assistantMsg.tool_calls) {
          const toolName = call.function.name;
          toolsExecuted.push(toolName);

          let parsedArgs = {};
          try {
            parsedArgs = JSON.parse(call.function.arguments || "{}");
          } catch {
            parsedArgs = {};
          }

          const execResult = await toolRegistry.executeTool(toolName, parsedArgs, context);

          messages.push({
            role: "tool",
            tool_call_id: call.id,
            content: JSON.stringify(execResult),
          });
        }
      } else {
        // Final assistant response generated
        finalReply = assistantMsg.content || "I've processed your request.";
        break;
      }
    }

    if (!finalReply) {
      finalReply = "I've updated your records.";
    }

    // Save assistant message to thread
    await conversationRepository.saveMessage({
      threadId: thread.id,
      role: "assistant",
      content: finalReply,
      tokensUsed: totalTokens,
      costEstimateUsd: totalCost,
    });

    return {
      replyText: finalReply,
      toolsExecuted,
      tokensUsed: totalTokens,
      costEstimateUsd: totalCost,
    };
  }
}

export const agentLoop = new AgentLoop();
