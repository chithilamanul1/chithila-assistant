import test from "node:test";
import assert from "node:assert/strict";
import { getColomboTimeContext, parseRelativeTimeToColombo } from "../utils/datetime";

test("Asia/Colombo Scheduling & Singlish Relative Date Parsing", async () => {
  const baseDate = new Date("2026-12-30T04:30:00.000Z"); // 10:00 AM Colombo time (UTC+5:30)

  // 1. Verify Colombo Time Context
  const context = getColomboTimeContext(baseDate);
  assert.equal(context.timeZone, "Asia/Colombo");
  assert.equal(context.dayOfWeek, "Wednesday");
  assert.match(context.formattedDate, /December 30, 2026/);

  // 2. Singlish "heta udheta" (Tomorrow morning 9:00 AM)
  const tomorrowMorning = parseRelativeTimeToColombo("heta udheta call doctor", baseDate);
  assert.equal(tomorrowMorning.getDate(), 31);
  assert.equal(tomorrowMorning.getHours(), 9);
  assert.equal(tomorrowMorning.getMinutes(), 0);

  // 3. Singlish "ada hawasa 5ta" (Today evening 5:00 PM)
  const todayEvening = parseRelativeTimeToColombo("ada hawasa 5ta gym yanna", baseDate);
  assert.equal(todayEvening.getDate(), 30);
  assert.equal(todayEvening.getHours(), 17);
  assert.equal(todayEvening.getMinutes(), 0);

  // 4. Relative "in 30 mins"
  const in30Mins = parseRelativeTimeToColombo("remind me in 30 mins", baseDate);
  const diffMinutes = Math.round((in30Mins.getTime() - baseDate.getTime()) / (60 * 1000));
  assert.equal(diffMinutes, 30);

  // 5. Relative "in 2 hours"
  const in2Hours = parseRelativeTimeToColombo("remind me in 2 hours", baseDate);
  const diffHours = Math.round((in2Hours.getTime() - baseDate.getTime()) / (60 * 60 * 1000));
  assert.equal(diffHours, 2);
});
