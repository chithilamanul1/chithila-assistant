import test from "node:test";
import assert from "node:assert/strict";
import { toolRegistry } from "../agent/registry";
import { UserRecord } from "../db/repositories/user.repository";
import { ThreadRecord } from "../db/repositories/conversation.repository";
import { AgentContext } from "../agent/tools/plugin.interface";

test("Role-Based Tool Authorization: Admin vs Regular User Isolation", async () => {
  const regularUser: UserRecord = {
    id: "user-regular",
    wa_jid: "94712345678@s.whatsapp.net",
    phone_number: "94712345678",
    role: "user",
    display_name: "Regular User",
    timezone: "Asia/Colombo",
    active_workspace: "personal",
    monthly_quota_limit: 150,
    monthly_quota_used: 10,
    quota_reset_at: new Date(),
    created_at: new Date(),
    updated_at: new Date(),
  };

  const adminUser: UserRecord = {
    id: "user-admin",
    wa_jid: "94775220563@s.whatsapp.net",
    phone_number: "94775220563",
    role: "admin",
    display_name: "Owner Admin",
    timezone: "Asia/Colombo",
    active_workspace: "projects",
    monthly_quota_limit: 999999,
    monthly_quota_used: 420,
    quota_reset_at: new Date(),
    created_at: new Date(),
    updated_at: new Date(),
  };

  const mockThread: ThreadRecord = {
    id: "thread-1",
    user_id: regularUser.id,
    workspace: "personal",
    last_message_at: new Date(),
    needs_human: false,
    metadata: {},
    created_at: new Date(),
  };

  // 1. Check tools visible to regular user
  const regularTools = toolRegistry.getToolsForUser(regularUser);
  const regularToolNames = regularTools.map((t) => t.name);

  assert.equal(regularToolNames.includes("create_reminder"), true);
  assert.equal(regularToolNames.includes("save_memory"), true);
  assert.equal(regularToolNames.includes("log_expense_lkr"), true);
  assert.equal(regularToolNames.includes("query_bot_health"), false);
  assert.equal(regularToolNames.includes("switch_workspace"), false);
  assert.equal(regularToolNames.includes("query_cost_and_tokens"), false);
  assert.equal(regularToolNames.includes("trigger_custom_webhook"), false);

  // 2. Check tools visible to admin user
  const adminTools = toolRegistry.getToolsForUser(adminUser);
  const adminToolNames = adminTools.map((t) => t.name);

  assert.equal(adminToolNames.includes("create_reminder"), true);
  assert.equal(adminToolNames.includes("query_bot_health"), true);
  assert.equal(adminToolNames.includes("switch_workspace"), true);
  assert.equal(adminToolNames.includes("query_cost_and_tokens"), true);
  assert.equal(adminToolNames.includes("trigger_custom_webhook"), true);

  // 3. Unauthorized tool execution attempt by regular user
  const regularContext: AgentContext = {
    user: regularUser,
    thread: mockThread,
    workspace: "personal",
    now: new Date(),
  };

  const forbiddenExecution = await toolRegistry.executeTool("query_bot_health", {}, regularContext);
  assert.equal(forbiddenExecution.success, false);
  assert.match(forbiddenExecution.error || "", /FORBIDDEN_TOOL_ACCESS/);

  // 4. Authorized execution by admin user
  const adminContext: AgentContext = {
    user: adminUser,
    thread: { ...mockThread, user_id: adminUser.id, workspace: "projects" },
    workspace: "projects",
    now: new Date(),
  };

  const allowedExecution = await toolRegistry.executeTool("query_bot_health", {}, adminContext);
  assert.equal(allowedExecution.success, true);
  assert.equal(allowedExecution.result?.status, "healthy");
});
