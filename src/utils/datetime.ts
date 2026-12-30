import { DEFAULT_TIMEZONE } from "../config/constants";

export interface ColomboTimeContext {
  timeZone: string;
  isoString: string;
  formattedDate: string;
  dayOfWeek: string;
  timeString: string;
  unixTimestampMs: number;
}

/**
 * Returns exact Asia/Colombo (UTC+5:30) date, day of week, and formatted time
 */
export function getColomboTimeContext(now: Date = new Date()): ColomboTimeContext {
  const timeZone = DEFAULT_TIMEZONE;

  const dateFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const dayFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "long",
  });

  const timeFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  return {
    timeZone,
    isoString: now.toISOString(),
    formattedDate: dateFormatter.format(now),
    dayOfWeek: dayFormatter.format(now),
    timeString: timeFormatter.format(now),
    unixTimestampMs: now.getTime(),
  };
}

/**
 * Parses relative time expressions (English, Singlish, Sinhala) into a Date
 */
export function parseRelativeTimeToColombo(input: string, baseDate: Date = new Date()): Date {
  const text = input.trim().toLowerCase();
  const target = new Date(baseDate.getTime());

  // Singlish & Sinhala keywords:
  // heta = tomorrow, ada = today, anidda = day after tomorrow
  // ude / udheta = morning (9:00 AM)
  // dawal / dawalta = noon (12:30 PM)
  // hawasa / hawasata = evening (5:00 PM)
  // raa / reta = night (8:00 PM)

  if (text.includes("heta") || text.includes("tomorrow")) {
    target.setDate(target.getDate() + 1);
  } else if (text.includes("anidda") || text.includes("day after tomorrow")) {
    target.setDate(target.getDate() + 2);
  }

  // Time-of-day anchors
  if (text.includes("udheta") || text.includes("morning") || text.includes("ude")) {
    target.setHours(9, 0, 0, 0);
  } else if (text.includes("dawalta") || text.includes("noon") || text.includes("dawal")) {
    target.setHours(12, 30, 0, 0);
  } else if (text.includes("hawasata") || text.includes("evening") || text.includes("hawasa")) {
    target.setHours(17, 0, 0, 0);
  } else if (text.includes("reta") || text.includes("night") || text.includes("raa")) {
    target.setHours(20, 0, 0, 0);
  }

  // Specific hour extraction: e.g. "5ta", "hawasa 5ta", "10am", "3pm"
  const hourMatch = text.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm|ta)?/i);
  if (hourMatch && !text.includes("day after")) {
    let hour = parseInt(hourMatch[1], 10);
    const minute = hourMatch[2] ? parseInt(hourMatch[2], 10) : 0;
    const meridian = (hourMatch[3] || "").toLowerCase();

    if (meridian === "pm" && hour < 12) hour += 12;
    if (meridian === "am" && hour === 12) hour = 0;
    if (meridian === "ta" && (text.includes("hawasa") || text.includes("reta")) && hour < 12) {
      hour += 12;
    }

    target.setHours(hour, minute, 0, 0);
  }

  // Relative minutes/hours: e.g. "in 30 mins", "in 1 hour", "30m"
  const inMinMatch = text.match(/in\s+(\d+)\s*(?:m|min|mins|minutes?)/i) || text.match(/^(\d+)\s*m$/i);
  if (inMinMatch) {
    const mins = parseInt(inMinMatch[1], 10);
    return new Date(baseDate.getTime() + mins * 60 * 1000);
  }

  const inHourMatch = text.match(/in\s+(\d+)\s*(?:h|hr|hrs|hours?)/i) || text.match(/^(\d+)\s*h$/i);
  if (inHourMatch) {
    const hrs = parseInt(inHourMatch[1], 10);
    return new Date(baseDate.getTime() + hrs * 60 * 60 * 1000);
  }

  return target;
}
