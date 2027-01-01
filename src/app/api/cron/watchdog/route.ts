import { NextResponse } from "next/server";
import { runReminderWatchdog } from "@/lib/secondBrain";
import {
  listAirforcePasses,
  listFamilyExpenses,
  listPORequests,
  listUserReminders,
  listUserTasks,
} from "@/lib/db";
import {
  buildMiddayBite,
  buildMorningSnapshot,
  buildNightWrap,
  buildTashiMiddayPause,
  buildTashiMorningNote,
  buildTashiNightNote,
} from "@/lib/dailyDigest";
import { sendEvolutionWhatsApp } from "@/lib/evolution";

// In-memory daily deduplication so proactive updates never spam within the same window
const sentBriefings = new Set<string>();

function getColomboParts(now: Date) {
  const dateKey = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const hourStr = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Colombo",
    hour: "2-digit",
    hour12: false,
  }).format(now);
  return { dateKey, hour: Number(hourStr) };
}

export async function GET(request: Request) {
  const expectedSecret = process.env.CRON_SECRET?.trim();
  if (expectedSecret) {
    const authHeader = request.headers.get("authorization");
    const urlSecret = new URL(request.url).searchParams.get("secret");
    if (authHeader !== `Bearer ${expectedSecret}` && urlSecret !== expectedSecret) {
      return NextResponse.json({ error: "Unauthorized cron call" }, { status: 401 });
    }
  }

  // 1. Run reminder and critical SMS escalation watchdog
  const reminderResult = await runReminderWatchdog().catch((err) => {
    console.error("runReminderWatchdog error:", err);
    return { processedCount: 0, escalatedCount: 0, error: String(err) };
  });

  const now = new Date();
  const { dateKey, hour: colomboHour } = getColomboParts(now);
  const adminPhone = (process.env.ADMIN_WHATSAPP_NUMBER || "94711770186").replace(/\D/g, "");
  let briefingSent: string | null = null;

  // 2. Proactive Morning / Midday / Night Updates (Asia/Colombo)
  try {
    const morningKey = `${dateKey}:morning`;
    const middayKey = `${dateKey}:midday`;
    const nightKey = `${dateKey}:night`;

    if (colomboHour >= 7 && colomboHour < 9 && !sentBriefings.has(morningKey)) {
      const [reminders, tasks, pos] = await Promise.all([
        listUserReminders("env-admin").catch(() => []),
        listUserTasks("env-admin").catch(() => []),
        listPORequests({ includeDeleted: false }).catch(() => []),
      ]);
      const todayReminders = reminders.filter(
        (r) => r.status === "PENDING" && r.remind_at?.slice(0, 10) === dateKey
      );
      const openTasks = tasks.filter((t) => t.column_status !== "DONE");
      const unpaidPOs = pos.filter((p) => p.payment_status === "INVOICED");

      const msg = await buildMorningSnapshot({
        dateKey,
        todayRemindersCount: todayReminders.length,
        openTasksCount: openTasks.length,
        unpaidPOsCount: unpaidPOs.length,
      });

      await sendEvolutionWhatsApp({ to: adminPhone, message: msg }).catch(() => undefined);
      sentBriefings.add(morningKey);
      briefingSent = "morning";
    } else if (colomboHour >= 13 && colomboHour < 14 && !sentBriefings.has(middayKey)) {
      const msg = await buildMiddayBite({ dateKey });

      await sendEvolutionWhatsApp({ to: adminPhone, message: msg }).catch(() => undefined);
      sentBriefings.add(middayKey);
      briefingSent = "midday";
    } else if (colomboHour >= 21 && colomboHour < 22 && !sentBriefings.has(nightKey)) {
      const expenses = await listFamilyExpenses({ limit: 100 }).catch(() => []);
      const todaySpend = expenses
        .filter((e) => e.expense_date === dateKey)
        .reduce((s, e) => s + (Number(e.amount) || 0), 0);
      const totalAll = expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
      const weeklyAvgSpend = Math.round(totalAll / Math.max(1, Math.min(7, expenses.length)));

      const msg = await buildNightWrap({
        dateKey,
        todaySpend,
        weeklyAvgSpend,
      });

      await sendEvolutionWhatsApp({ to: adminPhone, message: msg }).catch(() => undefined);
      sentBriefings.add(nightKey);
      briefingSent = "night";
    }

    // 2b. Tashi's Cozy, Zero-Pressure Introvert & Comfort Notes (separate daily schedule)
    const tashiPhone = (process.env.TASHI_WHATSAPP_NUMBER || "94764320410").replace(/\D/g, "");
    const tashiMorningKey = `${dateKey}:tashi:morning`;
    const tashiMiddayKey = `${dateKey}:tashi:midday`;
    const tashiNightKey = `${dateKey}:tashi:night`;

    if (tashiPhone) {
      if (colomboHour >= 8 && colomboHour < 10 && !sentBriefings.has(tashiMorningKey)) {
        const msg = await buildTashiMorningNote(dateKey);
        await sendEvolutionWhatsApp({ to: tashiPhone, message: msg }).catch(() => undefined);
        sentBriefings.add(tashiMorningKey);
      } else if (colomboHour >= 14 && colomboHour < 15 && !sentBriefings.has(tashiMiddayKey)) {
        const msg = await buildTashiMiddayPause(dateKey);
        await sendEvolutionWhatsApp({ to: tashiPhone, message: msg }).catch(() => undefined);
        sentBriefings.add(tashiMiddayKey);
      } else if (colomboHour >= 21 && colomboHour < 22 && !sentBriefings.has(tashiNightKey)) {
        const msg = buildTashiNightNote();
        await sendEvolutionWhatsApp({ to: tashiPhone, message: msg }).catch(() => undefined);
        sentBriefings.add(tashiNightKey);
      }
    }
  } catch (err) {
    console.warn("[Proactive Briefing Error]", err);
  }

  // 3. Air Force Pass Cutoff Watchdog (after 18:00 Colombo time, check if tomorrow's passes exist)
  let passAlertSent = false;
  const colomboHours = (now.getUTCHours() + 5.5) % 24;

  if (colomboHours >= 18 && colomboHours < 21) {
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowStr = tomorrow.toISOString().slice(0, 10);

    const passes = await listAirforcePasses().catch(() => []);
    const tomorrowPasses = passes.filter((p) => p.visit_date === tomorrowStr);

    if (tomorrowPasses.length === 0) {
      const dadPhone = "94775220563";
      const reminderMsg =
        `⚠️ *Air Force Pass Cut-Off Alert (6:00 PM)*\n\n` +
        `No Air Force entry pass has been generated yet for tomorrow (*${tomorrowStr}*).\n\n` +
        `If a lorry is visiting BIA Air Force tomorrow, reply now with:\n` +
        `_Pass for [driver], lorry [vehicle] tomorrow_`;

      await sendEvolutionWhatsApp({ to: dadPhone, message: reminderMsg }).catch(() => undefined);
      passAlertSent = true;
    }
  }

  return NextResponse.json({
    ok: true,
    timestamp: new Date().toISOString(),
    reminders: reminderResult,
    proactiveBriefingSent: briefingSent,
    airforceCutoffAlertSent: passAlertSent,
  });
}
