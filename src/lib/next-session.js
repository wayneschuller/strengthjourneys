/**
 * When an athlete's next session usually falls, from their own rhythm. Used
 * once they have trained today, so the dashboard can point at a good day to
 * lift again instead of offering more lifts, and handed to the AI coach as a
 * plain fact.
 *
 * Weekdays first: most athletes train on set days (Monday, Wednesday,
 * Friday), and a gap count alone misreads that. Mon to Wed is two days, Fri
 * to Mon three, so the typical gap says "three" just as often and lands on
 * Thursday. Their usual days over the last twelve weeks decide, with the
 * typical gap as the fallback for an athlete without set days. Twelve, not
 * eight: a few weeks off or a run of Friday sessions done on Saturday was
 * enough to drop Friday from a Monday, Wednesday, Friday athlete.
 *
 * Sessions slip. A Wednesday session not done by Thursday is still there to
 * do on Thursday, and Friday's then moves to Saturday, so each session is
 * matched to the usual day it stands for (see getFilledDays).
 */

import { getDaysBetweenYmd, shiftYmd } from "@/lib/date-utils";

export const RHYTHM_WEEKS = 12;
const LOOKBACK_DAYS = RHYTHM_WEEKS * 7;
// How far back to start matching sessions to usual days.
const MATCH_DAYS = 21;
const DEFAULT_REST_DAYS = 2;
const MAX_REST_DAYS = 4;
const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function recentDates(sessionDates, today) {
  const cutoff = shiftYmd(today, -LOOKBACK_DAYS);
  return [...new Set(sessionDates ?? [])]
    .filter((date) => date >= cutoff && date <= today)
    .sort();
}

function weekdayOf(ymd) {
  return new Date(`${ymd}T12:00:00Z`).getUTCDay();
}

/**
 * The weekdays they usually train on in the last twelve weeks: each one used
 * at least twice and at least half as often as their most used day. Empty
 * when there are too few sessions to tell.
 *
 * A day that falls short may only be sharing its session with the day beside
 * it: five Fridays and three Saturdays are one weekly session that sometimes
 * slips. So a day left out, with no usual day beside it, also counts the
 * sessions on the days either side. Without this, a Monday, Wednesday, Friday
 * athlete whose Fridays slip is told on Wednesday to come back on Monday.
 *
 * @param {string[]} sessionDates YYYY-MM-DD, any order, repeats allowed.
 * @param {string} today YYYY-MM-DD.
 * @returns {number[]} Weekday numbers, Sunday 0, in week order.
 */
export function getUsualTrainingWeekdays(sessionDates, today) {
  const dates = recentDates(sessionDates, today);
  if (dates.length < 4) return [];
  const counts = new Array(7).fill(0);
  for (const date of dates) counts[weekdayOf(date)]++;
  const most = Math.max(...counts);
  const isUsual = counts.map((count) => count >= 2 && count >= most / 2);
  // Most used first, so the day a session mostly falls on is the one named.
  const leftOut = counts
    .map((count, weekday) => ({ count, weekday }))
    .filter(({ count, weekday }) => count >= 2 && !isUsual[weekday])
    .sort((a, b) => b.count - a.count);
  for (const { count, weekday } of leftOut) {
    const before = (weekday + 6) % 7;
    const after = (weekday + 1) % 7;
    if (isUsual[before] || isUsual[after]) continue;
    isUsual[weekday] = count + counts[before] + counts[after] >= most / 2;
  }
  return counts.map((_, weekday) => weekday).filter((day) => isUsual[day]);
}

/**
 * The median number of days between training days in the last twelve weeks,
 * up to today. Two by default, when there are too few sessions to tell.
 *
 * @param {string[]} sessionDates
 * @param {string} today YYYY-MM-DD.
 * @returns {number} Between 1 and 4.
 */
export function getTypicalRestDays(sessionDates, today) {
  const dates = recentDates(sessionDates, today);
  const gaps = [];
  for (let i = 1; i < dates.length; i++) {
    gaps.push(getDaysBetweenYmd(dates[i - 1], dates[i]));
  }
  if (gaps.length < 3) return DEFAULT_REST_DAYS;
  gaps.sort((a, b) => a - b);
  const middle = Math.floor(gaps.length / 2);
  const median =
    gaps.length % 2 ? gaps[middle] : (gaps[middle - 1] + gaps[middle]) / 2;
  return Math.min(MAX_REST_DAYS, Math.max(1, Math.round(median)));
}

// At least a quarter of their recent gaps are a single day.
function trainsBackToBack(sessionDates, today) {
  const dates = recentDates(sessionDates, today);
  let single = 0;
  for (let i = 1; i < dates.length; i++) {
    if (getDaysBetweenYmd(dates[i - 1], dates[i]) === 1) single++;
  }
  return dates.length > 1 && single >= (dates.length - 1) / 4;
}

// The nearest usual weekday before (step -1) or after (step 1) a date.
function nearestUsualDay(usual, ymd, step) {
  for (let i = 1; i <= 7; i++) {
    const date = shiftYmd(ymd, i * step);
    if (usual.includes(weekdayOf(date))) return date;
  }
  return null;
}

/**
 * The usual days already accounted for by a session. One on another day
 * makes up the usual day before it if that was not done, or else is the next
 * one done early. Athletes who often train back to back just train extra
 * days, so for them it never uses up the next one.
 */
function getFilledDays(sessionDates, today, usual) {
  const backToBack = trainsBackToBack(sessionDates, today);
  const cutoff = shiftYmd(today, -MATCH_DAYS);
  const filled = new Set();
  for (const date of recentDates(sessionDates, today)) {
    if (date < cutoff) continue;
    if (usual.includes(weekdayOf(date))) {
      filled.add(date);
      continue;
    }
    const before = nearestUsualDay(usual, date, -1);
    if (!filled.has(before)) filled.add(before);
    else if (!backToBack) filled.add(nearestUsualDay(usual, date, 1));
  }
  return filled;
}

/**
 * The day after today's session that fits the athlete's rhythm: their next
 * usual training weekday after a rest day (unless they often train on
 * consecutive days), or else today plus their typical gap. When today made up
 * a session from earlier in the week and tomorrow is a usual day, tomorrow's
 * moves back a day too.
 *
 * @param {string[]} sessionDates
 * @param {string} today YYYY-MM-DD, a day they trained.
 * @returns {{ date: string, days: number, label: string, usualWeekdays: string[] }}
 *   label is "tomorrow" or a weekday such as "Wednesday"; usualWeekdays
 *   names their set days ("Monday", ...), empty when they have none.
 */
export function getSuggestedNextSession(sessionDates, today) {
  const usual = getUsualTrainingWeekdays(sessionDates, today);
  let days = null;
  if (usual.length) {
    const isUsual = (date) => usual.includes(weekdayOf(date));
    const filled = getFilledDays([...sessionDates, today], today, usual);
    const backToBack = trainsBackToBack(sessionDates, today);
    const tomorrow = shiftYmd(today, 1);
    if (
      !backToBack &&
      !isUsual(today) &&
      isUsual(tomorrow) &&
      !filled.has(tomorrow)
    ) {
      days = 2;
    } else {
      // A rest day first, unless back-to-back days are common for them.
      for (let ahead = backToBack ? 1 : 2; ahead <= 7; ahead++) {
        const date = shiftYmd(today, ahead);
        if (isUsual(date) && !filled.has(date)) {
          days = ahead;
          break;
        }
      }
    }
  }
  days ??= getTypicalRestDays(sessionDates, today);
  const date = shiftYmd(today, days);
  return {
    date,
    days,
    label: days === 1 ? "tomorrow" : WEEKDAYS[weekdayOf(date)],
    usualWeekdays: usual.map((weekday) => WEEKDAYS[weekday]),
  };
}

/**
 * How today sits in the athlete's week, for planning a day they have not
 * trained yet. Null when they have no set days.
 *
 * otherDate is the other day the session could as well be on, null when it
 * is simply today's: on a usual day, or when the last usual day's session is
 * still to do (openDate). On a usual day right after a session, for someone
 * who rarely trains two days running, it is the day to push this one to.
 *
 * @param {string[]} sessionDates Training days before today.
 * @param {string} today YYYY-MM-DD.
 * @returns {{ usualWeekdays: string[], isUsualDay: boolean, openDate: string|null, otherDate: string|null } | null}
 */
export function getTrainingDayFit(sessionDates, today) {
  const usual = getUsualTrainingWeekdays(sessionDates, today);
  if (!usual.length) return null;
  const filled = getFilledDays(sessionDates, today, usual);
  const isUsualDay = usual.includes(weekdayOf(today));
  const tomorrow = shiftYmd(today, 1);
  const nextUsual = nearestUsualDay(usual, today, 1);
  let openDate = null;
  let otherDate = null;
  if (isUsualDay) {
    const needsRest =
      sessionDates.includes(shiftYmd(today, -1)) &&
      !trainsBackToBack(sessionDates, today);
    if (needsRest) otherDate = filled.has(today) ? nextUsual : tomorrow;
  } else {
    const before = nearestUsualDay(usual, today, -1);
    if (!filled.has(before)) openDate = before;
    // Two or more days late with the next usual day tomorrow, either suits.
    const isNearlyNext =
      nextUsual === tomorrow && openDate !== shiftYmd(today, -1);
    if (!openDate || isNearlyNext) otherDate = nextUsual;
  }
  return {
    usualWeekdays: usual.map((weekday) => WEEKDAYS[weekday]),
    isUsualDay,
    openDate,
    otherDate,
  };
}
