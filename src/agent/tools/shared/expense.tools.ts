import { z } from "zod";
import { AgentTool } from "../plugin.interface";
import { expenseRepository } from "../../../db/repositories/expense.repository";
import { formatLKR } from "../../../utils/currency";

export const logExpenseLkrTool: AgentTool = {
  name: "log_expense_lkr",
  description: "Logs an expense in Sri Lankan Rupees (LKR) with category, merchant, and optional date.",
  adminOnly: false,
  schema: z.object({
    amount_lkr: z.number().positive().describe("Amount spent in LKR"),
    merchant: z.string().optional().describe("Store, vendor, or merchant name (e.g. 'Keells', 'Dialog', 'Cargills')"),
    category: z.string().optional().default("General").describe("Category e.g. Food, Fuel, Groceries, Transport, Bills, Shopping"),
    date: z.string().optional().describe("Date in YYYY-MM-DD or leave empty for today"),
    description: z.string().optional().describe("Notes on items bought"),
  }),
  execute: async (args, context) => {
    const expense = await expenseRepository.logExpense({
      userId: context.user.id,
      workspace: context.workspace,
      amountLkr: args.amount_lkr,
      merchant: args.merchant,
      category: args.category,
      expenseDate: args.date,
      rawText: args.description,
    });

    return {
      success: true,
      result: {
        id: expense.id,
        amount: formatLKR(Number(expense.amount_lkr)),
        merchant: expense.merchant,
        category: expense.category,
        date: expense.expense_date,
      },
    };
  },
};

export const summarizeExpensesLkrTool: AgentTool = {
  name: "summarize_expenses_lkr",
  description: "Summarizes LKR spending across a given date range or this month.",
  adminOnly: false,
  schema: z.object({
    start_date: z.string().optional().describe("Start date YYYY-MM-DD"),
    end_date: z.string().optional().describe("End date YYYY-MM-DD"),
  }),
  execute: async (args, context) => {
    const summary = await expenseRepository.summarizeExpenses({
      userId: context.user.id,
      workspace: context.user.role === "admin" ? context.workspace : undefined,
      startDate: args.start_date,
      endDate: args.end_date,
    });

    return {
      success: true,
      result: {
        total: formatLKR(summary.total_lkr),
        count: summary.count,
        breakdown: summary.by_category.map((c) => ({
          category: c.category,
          amount: formatLKR(c.amount_lkr),
          count: c.count,
        })),
      },
    };
  },
};
