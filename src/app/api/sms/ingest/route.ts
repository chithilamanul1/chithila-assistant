import { NextResponse } from "next/server";
import {
  createFamilyExpense,
  createMemory,
  createReminder,
  listPORequests,
} from "@/lib/db";
import { sendEvolutionWhatsApp } from "@/lib/evolution";
import { parseIncomingSms } from "@/lib/smsParser";

const LOW_BALANCE_THRESHOLD = Number(process.env.LOW_BALANCE_THRESHOLD || 5000);
const HIGH_DEBIT_THRESHOLD = Number(process.env.HIGH_DEBIT_THRESHOLD || 25000);

export async function POST(req: Request) {
  const expectedSecret = (process.env.SMS_INGEST_SECRET || "").trim();
  if (expectedSecret) {
    const provided = (
      req.headers.get("x-sms-secret") ||
      req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
      ""
    ).trim();
    if (provided !== expectedSecret) {
      return NextResponse.json({ error: "Unauthorized SMS ingest secret" }, { status: 401 });
    }
  }

  try {
    const body = await req.json();
    const sender = String(body?.sender || "").trim();
    const text = String(body?.body || body?.message || "").trim();
    const profile = String(body?.profile || "CHITHILA").toUpperCase() === "DAD" ? "DAD" : "CHITHILA";

    if (!text) {
      return NextResponse.json({ error: "SMS body is required" }, { status: 400 });
    }

    const parsed = parseIncomingSms(sender, text);
    if (parsed.kind === "IGNORED") {
      return NextResponse.json({ ok: true, ignored: true });
    }

    const isDad = profile === "DAD" || (parsed.kind === "BANK_TX" && parsed.bank === "RDB");
    const ownerId = isDad ? "user_dad_admin" : "env-admin";
    const ownerName = isDad ? "Dad" : "Chithila";
    const targetPhone = isDad
      ? (process.env.DAD_WHATSAPP_NUMBER || "94775220563").replace(/\D/g, "")
      : (process.env.ADMIN_WHATSAPP_NUMBER || "94711770186").replace(/\D/g, "");
    const today = new Date().toISOString().slice(0, 10);

    if (parsed.kind === "BANK_TX") {
      const amtFmt = `Rs. ${parsed.amount.toLocaleString("en-LK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      const balLine =
        parsed.balance !== undefined
          ? `\n💰 *Updated Balance:* Rs. ${parsed.balance.toLocaleString("en-LK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
          : "";

      if (parsed.txType === "EXPENSE") {
        await createFamilyExpense({
          ownerId,
          member: isDad ? "DAD" : "ME",
          amount: parsed.amount,
          category: `${parsed.bank} Bank`,
          description: parsed.merchant ? `${parsed.bank}: ${parsed.merchant}` : `${parsed.bank} Debit SMS`,
          expenseDate: today,
        });
      } else {
        await createMemory({
          owner_id: ownerId,
          source_type: "TEXT",
          content_text: `${parsed.bank} Income: ${amtFmt}${parsed.merchant ? ` from ${parsed.merchant}` : ""}${parsed.balance !== undefined ? ` | Balance: Rs. ${parsed.balance}` : ""}`,
          summary: `${parsed.bank} Income ${amtFmt}`,
          extracted_metadata: {
            kind: "BANK_INCOME",
            bank: parsed.bank,
            amount: parsed.amount,
            balance: parsed.balance ?? null,
            merchant: parsed.merchant ?? null,
            date: today,
          },
          is_shared: false,
          is_archived: false,
        });
      }

      const icon = parsed.txType === "INCOME" ? "📥" : "📤";
      const label = parsed.txType === "INCOME" ? "Income Recorded" : "Expense Recorded";

      const extraAlerts: string[] = [];

      // Low balance warning
      if (parsed.balance !== undefined && parsed.balance < LOW_BALANCE_THRESHOLD) {
        extraAlerts.push(
          `⚠️ *Low Balance Alert:* ${parsed.bank} balance is below Rs. ${LOW_BALANCE_THRESHOLD.toLocaleString("en-LK")}!`
        );
      }

      // High single debit warning
      if (parsed.txType === "EXPENSE" && parsed.amount >= HIGH_DEBIT_THRESHOLD) {
        extraAlerts.push(
          `🚨 *High Spend Alert:* Debit of ${amtFmt} recorded.`
        );
      }

      // Auto-match INCOME SMS against unpaid/invoiced Chithila Transport POs
      let matchedPoNumber: string | null = null;
      if (parsed.txType === "INCOME") {
        try {
          const pos = await listPORequests({ includeDeleted: false });
          const match = pos.find(
            (p) =>
              p.payment_status === "INVOICED" &&
              Number(p.invoice_amount) > 0 &&
              Math.abs(Number(p.invoice_amount) - parsed.amount) <= 10
          );
          if (match) {
            matchedPoNumber = match.po_number;
            extraAlerts.push(
              `🔗 *Possible PO Payment Match:* PO *#${match.po_number}* (Rs. ${Number(match.invoice_amount).toLocaleString("en-LK")}). Reply or mark as PAID in dashboard.`
            );
          }
        } catch {
          // non-blocking
        }
      }

      const waMsg =
        `${icon} *${parsed.bank} ${label} (${ownerName})*\n\n` +
        `💵 *Amount:* ${amtFmt}` +
        (parsed.merchant ? `\n🏷️ *Details:* ${parsed.merchant}` : "") +
        balLine +
        `\n📅 *Date:* ${today}` +
        (extraAlerts.length > 0 ? `\n\n${extraAlerts.join("\n")}` : "");

      if (targetPhone) {
        await sendEvolutionWhatsApp({ to: targetPhone, message: waMsg }).catch(() => undefined);
      }

      return NextResponse.json({
        ok: true,
        kind: parsed.kind,
        bank: parsed.bank,
        txType: parsed.txType,
        amount: parsed.amount,
        balance: parsed.balance ?? null,
        matchedPoNumber,
        alertsCount: extraAlerts.length,
      });
    }

    // DATA_PACKAGE (Dialog / Hutch)
    await createMemory({
      owner_id: ownerId,
      source_type: "TEXT",
      content_text: `${parsed.telco} Data Package: ${parsed.packageName}${parsed.expiryDate ? ` (Expires: ${parsed.expiryDate})` : ""}\n${parsed.rawText}`,
      summary: `${parsed.telco}: ${parsed.packageName}`,
      extracted_metadata: {
        kind: "DATA_PACKAGE",
        telco: parsed.telco,
        packageName: parsed.packageName,
        expiryDate: parsed.expiryDate ?? null,
      },
      is_shared: false,
      is_archived: false,
    });

    let reminderCreated = false;
    if (parsed.expiryDate) {
      const expMs = Date.parse(`${parsed.expiryDate}T09:00:00+05:30`);
      if (Number.isFinite(expMs)) {
        const remindAtMs = expMs - 24 * 60 * 60 * 1000; // 1 day before expiry
        const finalRemindMs = remindAtMs > Date.now() ? remindAtMs : expMs;
        await createReminder({
          creator_id: ownerId,
          creator_name: ownerName,
          target_user_id: ownerId,
          target_phone: targetPhone,
          title: `${parsed.telco} data package expires tomorrow (${parsed.packageName})`,
          remind_at: new Date(finalRemindMs).toISOString(),
          is_critical: false,
          status: "PENDING",
          escalated_to_sms: false,
        });
        reminderCreated = true;
      }
    }

    const waMsg =
      `📶 *${parsed.telco} Data Package Saved*\n\n` +
      `📦 *Package:* ${parsed.packageName}\n` +
      (parsed.expiryDate
        ? `📅 *Expires:* ${parsed.expiryDate}\n⏰ Reminder set 1 day before expiry!`
        : `📅 Expiry date not detected in SMS.`);

    if (targetPhone) {
      await sendEvolutionWhatsApp({ to: targetPhone, message: waMsg }).catch(() => undefined);
    }

    return NextResponse.json({
      ok: true,
      kind: parsed.kind,
      telco: parsed.telco,
      packageName: parsed.packageName,
      expiryDate: parsed.expiryDate ?? null,
      reminderCreated,
    });
  } catch (err) {
    console.error("POST /api/sms/ingest error:", err);
    return NextResponse.json({ error: "Failed to process SMS" }, { status: 500 });
  }
}
