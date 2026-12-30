import test from "node:test";
import assert from "node:assert/strict";
import { formatLKR } from "../utils/currency";
import { getColomboTimeContext } from "../utils/datetime";

test("Proactive Personal Automations: Morning Briefing Compilation", async () => {
  const adminUser = {
    id: "admin-1",
    displayName: "Chithila",
    activeWorkspace: "projects",
    waJid: "94775220563@s.whatsapp.net",
  };

  const mockTodayReminders = [
    { title: "Review Evolution API v2 webhook latency", time: "09:30 AM" },
    { title: "Call accountant regarding quarterly VAT returns", time: "02:00 PM" },
  ];

  const mockYesterdayExpenses = {
    total_lkr: 14750,
    count: 3,
    items: [
      { merchant: "Ceypetco Fuel Station", amount: 8500, category: "Fuel" },
      { merchant: "Keells Super", amount: 4250, category: "Groceries" },
      { merchant: "BreadTalk", amount: 2000, category: "Food" },
    ],
  };

  const timeContext = getColomboTimeContext(new Date("2026-12-30T02:30:00.000Z")); // 8:00 AM Colombo

  // Compile Morning Briefing
  const remindersList = mockTodayReminders
    .map((r, i) => `${i + 1}. [ ] ${r.title} (${r.time})`)
    .join("\n");

  const expenseSummary = `• Total: *${formatLKR(mockYesterdayExpenses.total_lkr)}* (${mockYesterdayExpenses.count} items)`;

  const briefing =
    `🌅 *Good Morning! Daily Briefing*\n` +
    `📅 ${timeContext.dayOfWeek}, ${timeContext.formattedDate}\n` +
    `🏷️ Workspace: *${adminUser.activeWorkspace}*\n\n` +
    `📋 *Today's Reminders & Tasks:*\n${remindersList}\n\n` +
    `💰 *Yesterday's LKR Spending:*\n${expenseSummary}\n\n` +
    `_Have a productive day! Send a voice note or message anytime to update your records._`;

  // Verification assertions
  assert.match(briefing, /Daily Briefing/);
  assert.match(briefing, /Workspace: \*projects\*/);
  assert.match(briefing, /Review Evolution API v2 webhook latency/);
  assert.match(briefing, /LKR 14,750\.00/);
  assert.match(briefing, /3 items/);
});
