import { z } from "zod";
import { AgentTool } from "../plugin.interface";

/**
 * Example Personal Integration Plugin
 * Demonstrates how owner can drop custom integrations (e.g., webhook triggers, calendar sync, etc.)
 * directly into src/agent/tools/plugins/ without altering the core agent loop.
 */
export const exampleCustomWebhookPlugin: AgentTool = {
  name: "trigger_custom_webhook",
  description: "Personal Integration Plugin: Triggers an external custom webhook with an event name and payload.",
  adminOnly: true,
  schema: z.object({
    event_name: z.string().describe("Name of the event e.g. 'calendar_sync', 'deploy_trigger', 'home_assistant'"),
    payload: z.record(z.any()).optional().describe("Arbitrary JSON payload to forward to the webhook"),
  }),
  execute: async (args) => {
    // In production, owner can replace this with actual fetch to N8N, Make, Zapier, or private API
    return {
      success: true,
      result: {
        dispatched: true,
        event: args.event_name,
        timestamp: new Date().toISOString(),
        message: `Custom webhook '${args.event_name}' executed successfully via plugin hook.`,
      },
    };
  },
};
