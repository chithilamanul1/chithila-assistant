/**
 * Proactive Daily Life Digest for Sera AI (Sri Lanka edition).
 * Fetches real, free, zero-key live data (weather, USD/LKR rate, tech news)
 * and crafts warm, enjoyable WhatsApp updates instead of boring task lists.
 */

export interface LiveSnapshot {
  tempC?: number;
  rainProb?: number;
  rainWarning?: string;
  usdLkr?: number;
  headlines: string[];
}

export async function fetchColomboWeather(): Promise<{
  tempC?: number;
  rainProb?: number;
  rainWarning?: string;
}> {
  try {
    // Katunayake / Colombo area (7.1695, 79.8841)
    const url =
      "https://api.open-meteo.com/v1/forecast?latitude=7.1695&longitude=79.8841&current=temperature_2m&daily=precipitation_probability_max&timezone=Asia%2FColombo&forecast_days=2";
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return {};
    const data = await res.json();
    const tempC =
      typeof data?.current?.temperature_2m === "number"
        ? Math.round(data.current.temperature_2m)
        : undefined;
    const rainProb =
      typeof data?.daily?.precipitation_probability_max?.[0] === "number"
        ? data.daily.precipitation_probability_max[0]
        : undefined;
    const rainWarning =
      rainProb !== undefined && rainProb >= 55
        ? `Ada Katunayake/Colombo paththe wahinna chance *${rainProb}%* — umbrella ekak ganna!`
        : undefined;
    return { tempC, rainProb, rainWarning };
  } catch {
    return {};
  }
}

export async function fetchUsdToLkr(): Promise<number | undefined> {
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/USD", {
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return undefined;
    const data = await res.json();
    const rate = data?.rates?.LKR;
    return typeof rate === "number" ? Math.round(rate * 100) / 100 : undefined;
  } catch {
    return undefined;
  }
}

export async function fetchTopTechHeadlines(limit = 3): Promise<string[]> {
  try {
    const idsRes = await fetch(
      "https://hacker-news.firebaseio.com/v0/topstories.json",
      { signal: AbortSignal.timeout(6000) }
    );
    if (!idsRes.ok) return [];
    const ids = (await idsRes.json()) as number[];
    const top = ids.slice(0, limit);
    const items = await Promise.all(
      top.map(async (id) => {
        try {
          const r = await fetch(
            `https://hacker-news.firebaseio.com/v0/item/${id}.json`,
            { signal: AbortSignal.timeout(5000) }
          );
          if (!r.ok) return null;
          const item = await r.json();
          return typeof item?.title === "string" ? item.title : null;
        } catch {
          return null;
        }
      })
    );
    return items.filter((t): t is string => Boolean(t));
  } catch {
    return [];
  }
}

const NIGHT_TIPS = [
  "Heta aluth start ekak — ada hondata rest karanna.",
  "Podi step ekak wunath hamadama karana eka big win ekak.",
  "Phone eka poddak paththakin thiyala hondata nidaganna.",
  "Ada karapu honda dewal gana poddak hithala sathutu wenna.",
  "Real growth eka enne consistency eken — keep going!",
];

const AI_TIPS = [
  "Tip: Voice note ekak dala dawase wiyadam saha reminders okkoma eka parama kiyanna puluwan.",
  "Tip: Receipt/bill photo ekak WhatsApp eken ewama mama eka Memory eke save karala thiyanawa.",
  "Tip: 'USD rate kiyada' or 'ada weather kohomada' wagema one deyak ahanna puluwan.",
];

function pickByDate<T>(list: T[], dateKey: string): T {
  let sum = 0;
  for (let i = 0; i < dateKey.length; i++) sum += dateKey.charCodeAt(i);
  return list[sum % list.length];
}

export async function buildMorningSnapshot(params: {
  dateKey: string;
  todayRemindersCount: number;
  openTasksCount: number;
  unpaidPOsCount: number;
}): Promise<string> {
  const [weather, usdLkr] = await Promise.all([
    fetchColomboWeather(),
    fetchUsdToLkr(),
  ]);

  const lines: string[] = [
    `☀️ *Good Morning! (${params.dateKey})*`,
    "",
  ];

  if (weather.tempC !== undefined) {
    const rainText =
      weather.rainProb !== undefined ? ` | Rain: ${weather.rainProb}%` : "";
    lines.push(`🌤️ *Weather:* ${weather.tempC}°C (Colombo/Katunayake)${rainText}`);
  }
  if (weather.rainWarning) {
    lines.push(`☔ ${weather.rainWarning}`);
  }
  if (usdLkr !== undefined) {
    lines.push(`💵 *USD → LKR:* Rs. ${usdLkr.toFixed(2)}`);
  }

  lines.push(
    "",
    `⚡ *Quick Pulse:* ${params.todayRemindersCount} reminders • ${params.openTasksCount} tasks • ${params.unpaidPOsCount} unpaid POs`,
    "",
    `💡 ${pickByDate(AI_TIPS, params.dateKey)}`,
    "",
    `Ada honda dawasak wewa! ✨`
  );

  return lines.join("\n");
}

export async function buildMiddayBite(params: {
  dateKey: string;
}): Promise<string> {
  const [weather, headlines] = await Promise.all([
    fetchColomboWeather(),
    fetchTopTechHeadlines(3),
  ]);

  const lines: string[] = [`🔥 *Sera Midday Bite*`, ""];

  if (weather.rainWarning) {
    lines.push(`☔ ${weather.rainWarning}`, "");
  }

  if (headlines.length > 0) {
    lines.push(`*Top Tech / World Headlines:*`);
    headlines.forEach((h, i) => lines.push(`${i + 1}. ${h}`));
    lines.push("");
  }

  lines.push(`Lunch gaththada? _"lunch 650"_ wage dammoth mama track karannam. 😄`);
  return lines.join("\n");
}

export async function buildNightWrap(params: {
  dateKey: string;
  todaySpend: number;
  weeklyAvgSpend: number;
}): Promise<string> {
  const spendLine =
    params.todaySpend === 0
      ? `💸 Ada wiyadam record une na — supiri save ekak da? 😄`
      : params.weeklyAvgSpend > 0 && params.todaySpend < params.weeklyAvgSpend
        ? `💸 Ada wiyadam *Rs. ${params.todaySpend.toLocaleString("en-LK")}* — weekly average ekatath wada shape! 🔥`
        : `💸 Ada wiyadam *Rs. ${params.todaySpend.toLocaleString("en-LK")}*.`;

  const lines: string[] = [
    `🌙 *Night Chill Wrap (${params.dateKey})*`,
    "",
    spendLine,
    "",
    `✨ ${pickByDate(NIGHT_TIPS, params.dateKey)}`,
    "",
    `Good night, heta ude 7ta set wemu!`,
  ];

  return lines.join("\n");
}

// =============================================================
// Cozy, Zero-Pressure Introvert & Comfort Notes (Tashi Mode)
// =============================================================

const TASHI_COMFORT_NOTES = [
  "If today feels heavy or uncomfortable, warm water / tea ekak bonna, poddak rest karanna. No need to push yourself today. 🫖🤍",
  "Gentle reminder: heating pad / warm bottle ekak thiyaganna, water tikak bonna, take it super slow today. 💗",
  "If you're having cramps or feeling low energy, it's totally okay to curl up and do nothing today. 🫶",
  "Soft reminder to hydrate, eat something comforting, and give yourself extra kindness today. 🌷",
];

export async function buildTashiMorningNote(dateKey: string): Promise<string> {
  const weather = await fetchColomboWeather();
  const tempLine =
    weather.tempC !== undefined ? `Ada weather eka *${weather.tempC}°C* wage.` : "";
  const rainLine = weather.rainWarning
    ? `\nElie wahinna chance *${weather.rainProb}%* — cozy tea/coffee ekak hadagena chill wenna. 🌧️`
    : "";

  return (
    `☕ *Good morning Tashi* 🤍\n\n` +
    `${tempLine}${rainLine}\n` +
    `Take your time today, rush karanna ona na.\n` +
    `Reply karanna oni na — just hoping you have a calm, gentle day. ✨`
  );
}

export function isInMonthlyComfortWindow(dateKey: string): boolean {
  const startStr = (process.env.TASHI_CYCLE_START_DATE || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startStr)) return false;

  const cycleLen = Math.max(20, Math.min(40, Number(process.env.TASHI_CYCLE_LENGTH_DAYS) || 28));
  const comfortDays = Math.max(1, Math.min(10, Number(process.env.TASHI_COMFORT_DAYS) || 5));

  const startMs = Date.parse(`${startStr}T00:00:00Z`);
  const todayMs = Date.parse(`${dateKey}T00:00:00Z`);
  if (!Number.isFinite(startMs) || !Number.isFinite(todayMs) || todayMs < startMs) return false;

  const diffDays = Math.floor((todayMs - startMs) / (1000 * 60 * 60 * 24));
  const dayInCycle = diffDays % cycleLen;
  return dayInCycle < comfortDays;
}

export async function buildTashiMiddayPause(dateKey: string): Promise<string> {
  const inComfortWindow = isInMonthlyComfortWindow(dateKey);
  if (inComfortWindow) {
    const comfort = pickByDate(TASHI_COMFORT_NOTES, dateKey);
    return (
      `🎧 *Quiet Midday Pause*\n\n` +
      `Podi break ekak ganna welaawa. Water tikak bonna, eyes poddak rest karanna. 💧\n\n` +
      `${comfort}\n\n` +
      `_No pressure to reply — always here if you feel like talking._`
    );
  }

  return (
    `🎧 *Quiet Midday Pause*\n\n` +
    `Podi break ekak ganna welaawa. Water tikak bonna, eyes poddak rest karanna. 💧\n` +
    `_No pressure to reply — just hoping your afternoon feels calm._`
  );
}

export function buildTashiNightNote(): string {
  return (
    `🌙 *Good night Tashi*\n\n` +
    `Ada social battery eka recharge karaganna. You did enough today.\n` +
    `If you need comfort, grab something warm and rest well. Sweet dreams. 🤍`
  );
}
