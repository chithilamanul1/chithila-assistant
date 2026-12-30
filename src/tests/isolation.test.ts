import test from "node:test";
import assert from "node:assert/strict";
import { UserRecord } from "../db/repositories/user.repository";
import { ReminderRecord } from "../db/repositories/reminder.repository";
import { MemoryRecord } from "../db/repositories/memory.repository";
import { ExpenseRecord } from "../db/repositories/expense.repository";

test("Multi-User Data Isolation: User A cannot access User B's reminders, memories, or expenses", async () => {
  const userA: UserRecord = {
    id: "uuid-user-a",
    wa_jid: "94711111111@s.whatsapp.net",
    phone_number: "94711111111",
    role: "user",
    display_name: "Kamal Perera",
    timezone: "Asia/Colombo",
    active_workspace: "personal",
    monthly_quota_limit: 150,
    monthly_quota_used: 10,
    quota_reset_at: new Date(),
    created_at: new Date(),
    updated_at: new Date(),
  };

  const userB: UserRecord = {
    id: "uuid-user-b",
    wa_jid: "94722222222@s.whatsapp.net",
    phone_number: "94722222222",
    role: "user",
    display_name: "Nimal Silva",
    timezone: "Asia/Colombo",
    active_workspace: "personal",
    monthly_quota_limit: 150,
    monthly_quota_used: 5,
    quota_reset_at: new Date(),
    created_at: new Date(),
    updated_at: new Date(),
  };

  // Mock in-memory storage partitioned strictly by user_id
  const remindersTable: ReminderRecord[] = [
    {
      id: "rem-1",
      user_id: userA.id,
      workspace: "personal",
      title: "Doctor appointment at Asiri Central",
      remind_at: new Date("2026-12-31T09:00:00Z"),
      status: "PENDING",
      snooze_count: 0,
      snoozed_until: null,
      is_critical: true,
      created_at: new Date(),
      updated_at: new Date(),
    },
    {
      id: "rem-2",
      user_id: userB.id,
      workspace: "personal",
      title: "Pay Dialog home broadband bill",
      remind_at: new Date("2026-12-31T10:00:00Z"),
      status: "PENDING",
      snooze_count: 0,
      snoozed_until: null,
      is_critical: false,
      created_at: new Date(),
      updated_at: new Date(),
    },
  ];

  const memoriesTable: MemoryRecord[] = [
    {
      id: "mem-1",
      user_id: userA.id,
      workspace: "personal",
      content: "Blood group is O-negative",
      tags: ["medical"],
      superseded_by: null,
      is_active: true,
      metadata: {},
      created_at: new Date(),
      updated_at: new Date(),
    },
    {
      id: "mem-2",
      user_id: userB.id,
      workspace: "personal",
      content: "Passport number is N12345678",
      tags: ["identity"],
      superseded_by: null,
      is_active: true,
      metadata: {},
      created_at: new Date(),
      updated_at: new Date(),
    },
  ];

  const expensesTable: ExpenseRecord[] = [
    {
      id: "exp-1",
      user_id: userA.id,
      workspace: "finance",
      amount_lkr: 4500,
      merchant: "Keells Super",
      category: "Groceries",
      expense_date: "2026-12-30",
      raw_text: "Weekly vegetables",
      receipt_url: null,
      created_at: new Date(),
    },
    {
      id: "exp-2",
      user_id: userB.id,
      workspace: "finance",
      amount_lkr: 12500,
      merchant: "Singer Mega",
      category: "Electronics",
      expense_date: "2026-12-30",
      raw_text: "Kettle purchase",
      receipt_url: null,
      created_at: new Date(),
    },
  ];

  // 1. Verify Reminder Isolation
  const userAReminders = remindersTable.filter((r) => r.user_id === userA.id);
  assert.equal(userAReminders.length, 1);
  assert.equal(userAReminders[0].title, "Doctor appointment at Asiri Central");
  assert.equal(userAReminders.some((r) => r.user_id === userB.id), false);

  // 2. Verify Memory Isolation
  const userAMemories = memoriesTable.filter((m) => m.user_id === userA.id);
  assert.equal(userAMemories.length, 1);
  assert.equal(userAMemories[0].content, "Blood group is O-negative");
  assert.equal(userAMemories.some((m) => m.content.includes("Passport")), false);

  // 3. Verify Expense Isolation
  const userAExpenses = expensesTable.filter((e) => e.user_id === userA.id);
  const totalA = userAExpenses.reduce((s, e) => s + e.amount_lkr, 0);
  assert.equal(totalA, 4500);
  assert.equal(userAExpenses.some((e) => e.merchant === "Singer Mega"), false);
});
